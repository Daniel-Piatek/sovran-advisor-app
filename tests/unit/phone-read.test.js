// Notes and Journal on go Sovran (phone/read-source.js, phone/read-words.js): where the words come from, when the two
// tiles are offered, and the short date and time lines. The real cloud door is never called: a stand-in answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudSource, checkOpen, READ_URL, READ_STATE, ASK_CLOSED_AFTER } from '../../phone/read-source.js';
import { copiedLine, changedLine, dayShort, dayRow, dayLong, monthLabel, entriesLine, notesLine, foundLine, isDay, parseDay } from '../../phone/read-words.js';

const LINK = { box: 'Abc_def-ghi1234567890Z', drop: 'd'.repeat(43), key: 'k'.repeat(43) };
const memory = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), m }; };
function door(answer) {
  const asked = [];
  const fetcher = async (url, init) => {
    asked.push({ url, init, body: JSON.parse(init.body) });
    const [status, body] = typeof answer === 'function' ? answer(JSON.parse(init.body)) : answer;
    if (status === 'offline') throw new TypeError('Failed to fetch');
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { asked, fetcher };
}

test('the cloud source asks the door with the box and its token, never the key', async () => {
  const d = door([200, { notes: 290, days: 1200, copied_at: '2026-12-03T13:30:00Z' }]);
  const source = cloudSource({ link: LINK, fetcher: d.fetcher });
  await source.status();
  await source.notes({ q: 'troll', offset: 60 });
  await source.note('n1');
  await source.days({ at: '2026-11-30' });
  await source.days({ before: '2026-11-01' });
  await source.day('2026-12-02');
  assert.ok(d.asked.every((a) => a.url === READ_URL && a.init.method === 'POST'));
  assert.ok(d.asked.every((a) => a.init.headers['Content-Type'] === 'text/plain'), 'sent as plain text, so no extra question first');
  assert.deepEqual(d.asked.map((a) => a.body), [
    { action: 'status', box: LINK.box, drop: LINK.drop },
    { action: 'notes', box: LINK.box, drop: LINK.drop, q: 'troll', offset: 60 },
    { action: 'note', box: LINK.box, drop: LINK.drop, id: 'n1' },
    { action: 'days', box: LINK.box, drop: LINK.drop, at: '2026-11-30' },
    { action: 'days', box: LINK.box, drop: LINK.drop, before: '2026-11-01' },
    { action: 'day', box: LINK.box, drop: LINK.drop, day: '2026-12-02' },
  ]);
  assert.ok(d.asked.every((a) => !a.init.body.includes(LINK.key)));
});

test('the source says closed, not there, or no connection', async () => {
  for (const [answer, closed, gone] of [[[403, { error: 'closed' }], true, false], [[404, {}], false, true], [['offline'], undefined, undefined]]) {
    const source = cloudSource({ link: LINK, fetcher: door(answer).fetcher });
    const err = await source.status().then(() => null, (e) => e);
    assert.ok(err);
    assert.equal(err.closed, closed);
    assert.equal(err.gone, gone);
  }
});

test('Notes and Journal are offered only where the source answers, and remembered for no signal', async () => {
  const store = memory();
  const now = Date.parse('2026-12-03T14:00:00Z');
  const open = cloudSource({ link: LINK, fetcher: door([200, { notes: 1, days: 1 }]).fetcher });
  assert.equal((await checkOpen({ source: open, store, now })).open, true);
  const offline = cloudSource({ link: LINK, fetcher: door(['offline']).fetcher });
  assert.deepEqual(await checkOpen({ source: offline, store, now: now + 1000 }), { open: true, offline: true });
  const closed = cloudSource({ link: LINK, fetcher: door([403, { error: 'closed' }]).fetcher });
  assert.equal((await checkOpen({ source: closed, store, now: now + 2000 })).open, false);
  assert.deepEqual(JSON.parse(store.get(READ_STATE)), { open: false, at: now + 2000 });
});

test('a student\'s phone (closed) asks again only after six hours', async () => {
  const store = memory();
  const now = Date.parse('2026-12-03T14:00:00Z');
  const d = door([403, { error: 'closed' }]);
  const source = cloudSource({ link: LINK, fetcher: d.fetcher });
  await checkOpen({ source, store, now });
  await checkOpen({ source, store, now: now + ASK_CLOSED_AFTER - 1 });
  assert.equal(d.asked.length, 1);
  await checkOpen({ source, store, now: now + ASK_CLOSED_AFTER });
  assert.equal(d.asked.length, 2);
});

test('before the door exists (not found) and with no signal on a new phone, nothing is offered', async () => {
  const store = memory();
  assert.equal((await checkOpen({ source: cloudSource({ link: LINK, fetcher: door([404, {}]).fetcher }), store })).open, false);
  const fresh = memory();
  assert.equal((await checkOpen({ source: cloudSource({ link: LINK, fetcher: door(['offline']).fetcher }), store: fresh })).open, false);
  store.set(READ_STATE, '{not json');
  assert.equal((await checkOpen({ source: cloudSource({ link: LINK, fetcher: door(['offline']).fetcher }), store })).open, false);
});

test('days read as go Sovran writes them', () => {
  const now = new Date(2026, 11, 3, 15, 0);
  assert.equal(dayShort('2026-12-02', now), '2 Dec');
  assert.equal(dayShort('2025-04-15', now), '15 Apr 2025');
  assert.equal(dayRow('2026-12-02'), 'Wed 2 Dec');
  assert.equal(dayLong('2026-12-02', now), 'Wednesday 2 December');
  assert.equal(dayLong('2015-04-15', now), 'Wednesday 15 April 2015');
  assert.equal(monthLabel('2026-11-30'), 'November 2026');
  assert.equal(dayShort('not a day', now), '');
  assert.equal(isDay('2026-02-30'), false);
  assert.equal(isDay('2026-12-02'), true);
  assert.equal(parseDay('2026-12-02').getHours(), 12, 'a day is read at noon, so no time zone moves it');
});

test('the copy time, the change time and the counts are one short line each', () => {
  const at = (h, m, day = 3) => new Date(2026, 11, day, h, m).toISOString();
  const now = new Date(2026, 11, 3, 16, 45);
  assert.equal(copiedLine(at(15, 30), now, 'en-US'), 'Copied at 3:30 PM');
  assert.equal(copiedLine(at(15, 30, 2), now, 'en-US'), 'Copied yesterday at 3:30 PM');
  assert.equal(copiedLine(at(15, 30, 1), now, 'en-US'), 'Copied 1 Dec at 3:30 PM');
  assert.equal(copiedLine(at(15, 30), now, 'en-GB'), 'Copied at 15:30');
  assert.equal(copiedLine(null, now), '');
  assert.equal(changedLine(at(16, 15, 1), { now }), 'Changed 1 Dec');
  assert.equal(changedLine(at(16, 15, 1), { now, withTime: true, locale: 'en-US' }), 'Changed 1 Dec · 4:15 PM');
  assert.equal(entriesLine(1), '1 entry');
  assert.equal(entriesLine(2), '2 entries');
  assert.equal(notesLine(1290), '1,290 notes');
  assert.equal(foundLine(0, false), 'Nothing found');
  assert.equal(foundLine(12, false), '12 found');
  assert.equal(foundLine(100, true), 'More than 100 found');
});
