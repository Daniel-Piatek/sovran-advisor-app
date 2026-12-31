import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { openDatabase } from '../../db.js';
import { seal, unseal, randomB64, readLinkPart } from '../../phone/seal.js';
import { setProvider } from '../../ai.js';
import { linkPhone, unlinkPhone, collect, phoneDropState, unreadLine, DROP_URL, PAGE_URL } from '../../phone-drop.js';
import { waitingCaptures } from '../../captures.js';
import { entriesOfDay, generalJournal, localDay } from '../../entries.js';
import { SCHEMA_VERSION } from '../../db.js';
import { startServer } from '../../server.js';
import { fakeBox } from '../fake-drop-box.js';

const temp = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-drop-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

test('a note sealed with the key opens only with that key', async () => {
  const key = randomB64(32);
  const sealed = await seal(key, { body: 'Ask Sam', world: 'inner' });
  assert.match(sealed, /^[A-Za-z0-9_-]+$/);
  assert.ok(!sealed.includes('Sam'));
  assert.deepEqual(await unseal(key, sealed), { body: 'Ask Sam', world: 'inner' });
  await assert.rejects(unseal(randomB64(32), sealed));
});

test('the phone link carries box, drop token and key after "#", and the cloud gets only hashes', async (t) => {
  const db = openDatabase(temp(t));
  const box = fakeBox();
  const state = await linkPhone(db, { fetcher: box.fetcher });
  assert.ok(state.link.startsWith(`${PAGE_URL}#v1.`));
  const link = readLinkPart(state.link.split('#')[1]);
  assert.ok(link);
  const open = box.calls[0];
  assert.equal(open.action, 'open');
  assert.equal(open.drop_hash, sha(link.drop));
  assert.ok(!JSON.stringify(open).includes(link.key) && !JSON.stringify(open).includes(link.drop));
  // asked again: the same box
  assert.equal((await linkPhone(db, { fetcher: box.fetcher })).link, state.link);
  // A student whose assistant is ChatGPT: the same link, telling the phone to open ChatGPT from Ask my AI.
  setProvider(db, 'codex');
  const forChatgpt = phoneDropState(db);
  assert.equal(forChatgpt.link, state.link.replace('#v1.', '?ai=chatgpt#v1.'));
  assert.equal(forChatgpt.ai, 'ChatGPT');
  setProvider(db, 'claude');
  assert.equal(phoneDropState(db).link, state.link);
  db.close();
});

test('what the phone leaves comes into the Inbox and is deleted from the box; one that cannot be opened is dropped, and the Inbox says so once', async (t) => {
  const db = openDatabase(temp(t));
  const box = fakeBox();
  const link = readLinkPart((await linkPhone(db, { fetcher: box.fetcher })).link.split('#')[1]);
  await box.phoneDrops(link, { body: 'Ask Sam about the venue', world: 'inner' });
  await box.phoneDrops(link, { body: 'From Ana: call back', world: 'outer' });
  await box.phoneDrops({ ...link, key: randomB64(32) }, { body: 'not ours', world: 'inner' });
  assert.equal(await collect(db, { fetcher: box.fetcher }), 3);
  const damaged = (c) => c.body.includes('arrived damaged');
  const said = waitingCaptures(db).filter(damaged);
  assert.equal(said.length, 1);
  assert.match(said[0].body, /^Something you sent to Sovran Central from your phone/);
  assert.match(said[0].body, /please do it again\./);
  assert.match(said[0].body, /nothing you need to change/);
  assert.ok(!said[0].body.includes('not ours'));
  assert.deepEqual(waitingCaptures(db).filter((c) => !damaged(c)).map((c) => [c.world, c.body]).sort(), [['inner', 'Ask Sam about the venue'], ['outer', 'From Ana: call back']]);
  assert.equal(box.boxes.get(link.box).notes.length, 0);
  assert.equal(phoneDropState(db).collected, 2);
  // The drop box hands the same item over again (its "done" was lost on the way): no second line.
  box.boxes.get(link.box).notes.push({ id: 3, sealed: 'AAAA' });
  assert.equal(await collect(db, { fetcher: box.fetcher }), 0);
  assert.equal(waitingCaptures(db).filter(damaged).length, 1);
  assert.equal(box.boxes.get(link.box).notes.length, 0);
  db.close();
});

test('the line for what could not be opened: one thing or several, with the time when the drop box gave one', () => {
  assert.match(unreadLine(['2026-12-31T05:12:00Z']), /^Something you sent to Sovran Central from your phone \(on \d+ Dec, \d\d:\d\d\) arrived damaged\. Sovran Central couldn’t read it, so it isn’t in your Inbox or your Journal\./);
  assert.match(unreadLine(['2026-12-31T05:12:00Z', '2026-12-28T05:12:00Z', null]), /^3 things you sent to Sovran Central from your phone \(the first on 28 Dec, \d\d:\d\d\) arrived damaged\. Sovran Central couldn’t read them, so they aren’t/);
  assert.match(unreadLine([undefined]), /^Something you sent to Sovran Central from your phone arrived damaged\./);
});

for (const [kind, table] of [['thought', 'captures'], ['journal', 'journal_entries']]) {
  const localNotes = (db) => kind === 'journal' ? entriesOfDay(db, localDay()).map((entry) => entry.preview)
    : waitingCaptures(db).map((capture) => capture.body);

  test(`a phone ${kind} stays in the cloud if a local write fails partway through`, async (t) => {
    const db = openDatabase(temp(t));
    t.after(() => db.close());
    const box = fakeBox();
    const link = readLinkPart((await linkPhone(db, { fetcher: box.fetcher })).link.split('#')[1]);
    await box.phoneDrops(link, { kind, day: localDay(), body: 'Retry this note' });
    await box.phoneDrops(link, { kind, day: localDay(), body: 'This note can be saved' });
    const waiting = () => box.boxes.get(link.box).notes;
    const failedId = waiting()[0].id;
    db.exec(`CREATE TEMP TRIGGER fail_phone_save AFTER INSERT ON ${table}
      WHEN NEW.body = 'Retry this note' BEGIN SELECT RAISE(FAIL, 'test write failure'); END`);

    await assert.rejects(collect(db, { fetcher: box.fetcher }), /still waiting in the drop box/);
    assert.deepEqual(waiting().map((note) => note.id), [failedId]);
    assert.deepEqual(localNotes(db), ['This note can be saved']);
    assert.equal(phoneDropState(db).collected, 1);

    db.exec('DROP TRIGGER fail_phone_save');
    assert.equal(await collect(db, { fetcher: box.fetcher }), 1);
    assert.equal(waiting().length, 0);
    assert.deepEqual(localNotes(db).sort(), ['Retry this note', 'This note can be saved']);
    assert.equal(phoneDropState(db).collected, 2);
  });

  test(`a phone ${kind} is saved once when the cloud deletion fails and the app restarts`, async (t) => {
    const dir = temp(t);
    let db = openDatabase(dir);
    t.after(() => db.close());
    const box = fakeBox();
    const link = readLinkPart((await linkPhone(db, { fetcher: box.fetcher })).link.split('#')[1]);
    const note = { kind, day: localDay(), body: 'Keep these words' };
    await box.phoneDrops(link, note);
    const fetcher = async (url, options) => {
      if (JSON.parse(options.body).action === 'done') {
        assert.deepEqual(localNotes(db), [note.body], 'saved before asking the cloud to delete it');
        return { ok: false, status: 503, json: async () => ({ error: 'Test connection lost' }) };
      }
      return box.fetcher(url, options);
    };

    await assert.rejects(collect(db, { fetcher }), /Test connection lost/);
    assert.equal(box.boxes.get(link.box).notes.length, 1);
    assert.deepEqual(localNotes(db), [note.body]);

    db.close();
    db = openDatabase(dir);
    assert.equal(await collect(db, { fetcher: box.fetcher }), 0, 'a retried delivery is not new');
    assert.deepEqual(localNotes(db), [note.body]);
    assert.equal(box.boxes.get(link.box).notes.length, 0);
    assert.equal(phoneDropState(db).collected, 1);

    await box.phoneDrops(link, note);
    assert.equal(await collect(db, { fetcher: box.fetcher }), 1, 'a separate note can have the same words');
    assert.deepEqual(localNotes(db), [note.body, note.body]);
    assert.equal(phoneDropState(db).collected, 2);
  });
}

test('a journal entry from the phone goes straight into the Journal, on the day and at the time it was written', async (t) => {
  const db = openDatabase(temp(t));
  const box = fakeBox();
  const link = readLinkPart((await linkPhone(db, { fetcher: box.fetcher })).link.split('#')[1]);
  // Written two days ago in the evening (the computer was off since), and one today.
  const then = new Date(Date.now() - 2 * 86400_000);
  then.setHours(21, 40, 0, 0);
  const now = new Date(Date.now() - 60_000);
  await box.phoneDrops(link, { body: 'walked by the sea with the sovereign advisor in mind', world: 'inner', kind: 'journal', at: then.toISOString(), day: localDay(then) });
  await box.phoneDrops(link, { body: 'Today, a second entry', world: 'inner', kind: 'journal', at: now.toISOString(), day: localDay(now) });
  await box.phoneDrops(link, { body: 'A thought, as before', world: 'inner', at: now.toISOString() });
  assert.equal(await collect(db, { fetcher: box.fetcher }), 3);
  assert.deepEqual(waitingCaptures(db).map((c) => c.body), ['A thought, as before'], 'only the thought waits in the Inbox');
  const [old] = entriesOfDay(db, localDay(then));
  assert.equal(old.preview, 'walked by the sea with the Sovran Advisor in mind', 'the glossary fixes a journal entry too');
  assert.equal(old.written_at, then.toISOString());
  assert.equal(old.journal_id, generalJournal(db).id);
  assert.equal(old.origin, 'captured');
  assert.equal(db.prepare('SELECT spoken, state FROM entry_tidy WHERE entry_id = ?').get(old.id).spoken, 'walked by the sea with the sovereign advisor in mind');
  assert.deepEqual(entriesOfDay(db, localDay(now)).map((e) => e.preview), ['Today, a second entry']);
  assert.equal(box.boxes.get(link.box).notes.length, 0);
  assert.equal(phoneDropState(db).collected, 3);
  db.close();
});

test('a journal entry with a wrong day or clock still lands in the Journal; a kind not known yet lands in the Inbox', async (t) => {
  const db = openDatabase(temp(t));
  const box = fakeBox();
  const link = readLinkPart((await linkPhone(db, { fetcher: box.fetcher })).link.split('#')[1]);
  const ahead = new Date(Date.now() + 5 * 86400_000).toISOString();
  await box.phoneDrops(link, { body: 'No day and no time', kind: 'journal' });
  await box.phoneDrops(link, { body: 'A clock five days ahead', kind: 'journal', at: ahead, day: 'next week' });
  await box.phoneDrops(link, { body: 'Something from a newer Sovran Go', world: 'outer', kind: 'not-known-yet', at: new Date().toISOString() });
  assert.equal(await collect(db, { fetcher: box.fetcher }), 3);
  const today = entriesOfDay(db, localDay());
  assert.deepEqual(today.map((e) => e.preview).sort(), ['A clock five days ahead', 'No day and no time']);
  assert.ok(today.every((e) => new Date(e.written_at) <= new Date()), 'never written in the future');
  assert.deepEqual(waitingCaptures(db).map((c) => [c.world, c.body]), [['outer', 'Something from a newer Sovran Go']]);
  db.close();
});

test('schema 76 adds the table for tidying journal entries to an older database and keeps everything else', async (t) => {
  const dir = temp(t);
  let db = openDatabase(dir);
  const box = fakeBox();
  const link = readLinkPart((await linkPhone(db, { fetcher: box.fetcher })).link.split('#')[1]);
  await box.phoneDrops(link, { body: 'Kept from before', world: 'inner' });
  await collect(db, { fetcher: box.fetcher });
  db.exec('DROP TABLE entry_tidy; PRAGMA user_version = 75;');
  db.close();
  db = openDatabase(dir);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
  assert.deepEqual(waitingCaptures(db).map((c) => c.body), ['Kept from before']);
  await box.phoneDrops(link, { body: 'A journal entry after the update', kind: 'journal', at: new Date().toISOString(), day: localDay() });
  assert.equal(await collect(db, { fetcher: box.fetcher }), 1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM entry_tidy').get().n, 1);
  db.close();
});

test('a new link stops the old one; switching off closes the box', async (t) => {
  const db = openDatabase(temp(t));
  const box = fakeBox();
  const first = readLinkPart((await linkPhone(db, { fetcher: box.fetcher })).link.split('#')[1]);
  const second = readLinkPart((await linkPhone(db, { fetcher: box.fetcher, fresh: true })).link.split('#')[1]);
  assert.notEqual(first.box, second.box);
  assert.equal((await box.phoneDrops(first, { body: 'x' })).status, 404);
  assert.equal((await box.phoneDrops(second, { body: 'y' })).status, 200);
  await unlinkPhone(db, { fetcher: box.fetcher });
  assert.equal(box.boxes.size, 0);
  assert.equal(phoneDropState(db).linked, false);
  db.close();
});

// Audit S13 (2026-12): closing a box deletes what waits in it, so a new link and switching off collect it first.
test('a new link and switching off save what is still waiting first; if that fails, the old link is kept', async (t) => {
  const db = openDatabase(temp(t));
  const box = fakeBox();
  const first = readLinkPart((await linkPhone(db, { fetcher: box.fetcher })).link.split('#')[1]);
  await box.phoneDrops(first, { body: 'Left before the new link', world: 'inner' });
  const second = readLinkPart((await linkPhone(db, { fetcher: box.fetcher, fresh: true })).link.split('#')[1]);
  assert.deepEqual(waitingCaptures(db).map((c) => c.body), ['Left before the new link'], 'kept, not deleted with the old box');
  const actions = box.calls.map((c) => c.action);
  assert.ok(actions.lastIndexOf('open') < actions.lastIndexOf('close'), 'the old box closes only after the new one is open');

  // The drop box can't be reached: no new link, and the old one still works.
  const offline = async () => { throw new Error('offline'); };
  await assert.rejects(linkPhone(db, { fetcher: offline, fresh: true }), /old link still works/);
  assert.equal((await box.phoneDrops(second, { body: 'Still reaches the computer' })).status, 200);
  assert.equal(phoneDropState(db).link.split('#')[1], (await linkPhone(db, { fetcher: box.fetcher })).link.split('#')[1]);

  // Switching off: what waits comes in first, then the box goes.
  await unlinkPhone(db, { fetcher: box.fetcher });
  assert.ok(waitingCaptures(db).some((c) => c.body === 'Still reaches the computer'));
  assert.equal(box.boxes.size, 0);
  db.close();
});

test('the server: on by default but not linked, then link, code and check; off closes the box', async (t) => {
  const box = fakeBox();
  const app = await startServer({ dataDir: temp(t), port: 0, readCaptures: false, writeTitles: false, readCalendarsEvery: 0, googleCalendarEvery: 0, googleCalendarSendEvery: 0, mailSyncEvery: 0, phoneDropEvery: 0, phoneDropFetch: box.fetcher });
  t.after(() => app.close());
  const api = (method, p, body) => fetch(app.url + p, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const first = await api('GET', '/api/phone-drop');
  assert.equal(first.status, 200, 'on in a new install (the owner, 2026-11-30)');
  assert.equal((await first.json()).linked, false, 'nothing reaches the cloud until a phone is linked');
  assert.equal(box.boxes.size, 0);
  const state = await (await api('POST', '/api/phone-drop/link', {})).json();
  assert.equal(state.linked, true);
  const qr = await api('GET', '/api/phone-drop/qr.svg');
  assert.equal(qr.headers.get('content-type'), 'image/svg+xml');
  assert.match(await qr.text(), /^<svg/);
  await box.phoneDrops(readLinkPart(state.link.split('#')[1]), { body: 'From the phone', world: 'inner' });
  const firstCheck = await (await api('POST', '/api/phone-drop/check', {})).json();
  assert.equal(firstCheck.collected, 1);
  assert.equal(firstCheck.new_collected, 1);
  const secondCheck = await (await api('POST', '/api/phone-drop/check', {})).json();
  assert.equal(secondCheck.collected, 1);
  assert.equal(secondCheck.new_collected, 0);
  assert.equal((await api('PATCH', '/api/modules', { id: 'phone-drop', on: false })).status, 200);
  await new Promise((done) => setTimeout(done, 50));
  assert.equal(box.boxes.size, 0);
  assert.equal((await api('GET', '/api/phone-drop')).status, 409);
});

test('a 20,000-character thought, of the widest characters, still fits the drop box once sealed', async () => {
  const key = randomB64(32);
  const { MAX_PHONE_TEXT } = await import('../../phone-drop.js');
  assert.equal(MAX_PHONE_TEXT, 20000);
  const SEALED = /^[A-Za-z0-9_-]{30,170000}$/; // cloud/phone-drop/index.ts and phone-drop.sql
  for (const body of ['a'.repeat(20000), 'é'.repeat(20000), '€'.repeat(20000), '😀'.repeat(10000), '\u0001'.repeat(20000)]) {
    const sealed = await seal(key, { body, world: 'inner', at: new Date().toISOString() });
    assert.ok(SEALED.test(sealed), `sealed length ${sealed.length}`);
    assert.equal((await unseal(key, sealed)).body, body);
  }
  const fn = fs.readFileSync(new URL('../../cloud/phone-drop/index.ts', import.meta.url), 'utf8');
  assert.match(fn, /\{30,170000\}/);
});

// Group Circle on Sovran Go (2026-11-22): the phone gets its own Group Circle key, sealed on the shelf; the cloud gets
// only its SHA-256, registered with the library key. A new link makes a new key; Group Circle off takes it away.
test('the phone gets its own Group Circle key on the shelf; a new link replaces it; switching Group Circle off takes it away', async (t) => {
  const { setLibraryKey } = await import('../../sovran-library.js');
  const { useGroup } = await import('../../group-feed.js');
  const { setModule } = await import('../../modules.js');
  const { fakeGroupCloud } = await import('../fake-group-cloud.js');
  const KEY = 'sovran_madeupmadeupmadeupmadeup';
  const db = openDatabase(temp(t));
  setLibraryKey(db, KEY);
  const cloud = fakeGroupCloud({ students: { [KEY]: { id: 'client-aaaaaaaaaaaa', name: 'Maya' } } });
  useGroup({ fetch: cloud.fetcher, url: 'https://cloud.test/group-feed' });
  const box = fakeBox();
  const link = readLinkPart((await linkPhone(db, { fetcher: box.fetcher })).link.split('#')[1]);
  await collect(db, { fetcher: box.fetcher });
  const shelfItem = () => box.calls.filter((c) => c.action === 'shelf_put' && c.name === 'group').at(-1);
  const { group } = await unseal(link.key, shelfItem().sealed);
  assert.match(group.key, /^phone_[A-Za-z0-9_-]{43}$/);
  assert.equal(cloud.state.phones.get(sha(group.key)), 'client-aaaaaaaaaaaa', 'the cloud knows only its fingerprint, as Maya’s phone');
  assert.ok(!JSON.stringify(cloud.state.asked).includes(group.key), 'the key itself never goes to the cloud');
  // The phone, with that key, reads Group Circle as Maya.
  const latest = await cloud.fetcher('https://cloud.test/group-feed', { method: 'POST', headers: { authorization: `Bearer ${group.key}` }, body: JSON.stringify({ action: 'latest' }) });
  assert.equal((await latest.json()).me.name, 'Maya');
  // asked again: the same key, nothing new on the shelf
  const puts = box.calls.length;
  await collect(db, { fetcher: box.fetcher });
  assert.equal(box.calls.filter((c, i) => i >= puts && c.action === 'shelf_put').length, 0);
  // A new link: a new key, and the old one stops.
  const fresh = readLinkPart((await linkPhone(db, { fetcher: box.fetcher, fresh: true })).link.split('#')[1]);
  await collect(db, { fetcher: box.fetcher });
  const second = (await unseal(fresh.key, shelfItem().sealed)).group.key;
  assert.notEqual(second, group.key);
  assert.deepEqual([...cloud.state.phones.keys()], [sha(second)]);
  // Group Circle switched off: the key comes off the shelf and the cloud forgets the phone.
  setModule(db, 'group', false);
  await collect(db, { fetcher: box.fetcher });
  assert.equal(shelfItem().sealed, '');
  assert.equal(cloud.state.phones.size, 0);
  db.close();
});
