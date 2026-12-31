// The Sovran guide (library-guide.js): fresh from the Library at the start of a chat, the last good copy as a backup,
// the short guide built in when there is neither or no key, and what the AI is told each time.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { libraryGuide, guideInstructions, SHORT_GUIDE, BACKUP_FILE, dayWords } from '../../library-guide.js';

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'guide-'));
const answer = (status, body) => async () => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const KEY = 'sovran_abcdefghijklmnopqrstuvwxyz0123';

test('fresh: asked with the key at <library>/guide, kept as the backup with the day its words last changed', async () => {
  const dataDir = scratch();
  let asked;
  const found = await libraryGuide({ key: KEY, dataDir, url: 'https://library.test/library-mcp', fetchGuide: async (url, init) => {
    asked = { url, auth: init.headers.Authorization };
    return answer(200, { changed: '2026-12-12', guide: 'HOW THE SOVRAN ADVISOR ANSWERS\n\nMeet them first.' })();
  } });
  assert.deepEqual(asked, { url: 'https://library.test/library-mcp/guide', auth: `Bearer ${KEY}` });
  assert.equal(found.kind, 'fresh');
  assert.equal(found.changed, '2026-12-12');
  const kept = JSON.parse(fs.readFileSync(path.join(dataDir, BACKUP_FILE), 'utf8'));
  assert.equal(kept.changed, '2026-12-12');
  assert.match(kept.guide, /Meet them first/);
  const told = guideInstructions(found);
  assert.match(told, /THE SOVRAN GUIDE, from the Sovran Library \(its words as they stood on 12 December\)/);
  assert.match(told, /Meet them first\./);
});

test('not reached: the backup, and the AI is told the day the guide’s words last changed, not the day the copy came', async () => {
  const dataDir = scratch();
  fs.writeFileSync(path.join(dataDir, BACKUP_FILE), JSON.stringify({ changed: '2026-12-12', guide: 'The kept guide.', fetched_at: '2026-12-20T10:00:00Z' }));
  for (const fetchGuide of [async () => { throw new Error('offline'); }, answer(503, {}), answer(200, { guide: 'no day' }), answer(200, { changed: '2026-12-13', guide: '' })]) {
    const found = await libraryGuide({ key: KEY, dataDir, fetchGuide });
    assert.deepEqual(found, { kind: 'backup', changed: '2026-12-12', guide: 'The kept guide.' });
  }
  const told = guideInstructions(await libraryGuide({ key: KEY, dataDir, fetchGuide: answer(500, {}) }));
  assert.match(told, /The Library couldn't be reached\. This is the guide as it stood on 12 December\./);
  assert.ok(!told.includes('20 December'));
  assert.match(told, /The kept guide\./);
});

test('too slow counts as not reached', async () => {
  const dataDir = scratch();
  const found = await libraryGuide({ key: KEY, dataDir, waitMs: 50, fetchGuide: (url, init) => new Promise((_, fail) => init.signal.addEventListener('abort', () => fail(new Error('aborted')))) });
  assert.equal(found.kind, 'built-in');
});

test('no backup or no key: the short guide built into the app, which says so itself; a wrong key the same', async () => {
  const dataDir = scratch();
  const offline = await libraryGuide({ key: KEY, dataDir, fetchGuide: async () => { throw new Error('offline'); } });
  assert.deepEqual(offline, { kind: 'built-in', changed: '', guide: SHORT_GUIDE });
  let called = false;
  const noKey = await libraryGuide({ key: '', dataDir, fetchGuide: async () => { called = true; } });
  assert.equal(noKey.kind, 'built-in');
  assert.equal(called, false, 'without a key nothing is sent');
  fs.writeFileSync(path.join(dataDir, BACKUP_FILE), JSON.stringify({ changed: '2026-12-12', guide: 'The kept guide.' }));
  assert.equal((await libraryGuide({ key: KEY, dataDir, fetchGuide: answer(401, { error: 'This key is not valid or has been switched off.' }) })).kind, 'built-in');
  const told = guideInstructions(offline);
  assert.match(told, /the short version built into Sovran Central/);
  assert.match(told, /This is the short guide built into Sovran Central\./);
  assert.ok(SHORT_GUIDE.length < 2000);
});

test('a Library with no guide yet (404) changes nothing; with a backup it keeps using the backup', async () => {
  const dataDir = scratch();
  const found = await libraryGuide({ key: KEY, dataDir, fetchGuide: answer(404, {}) });
  assert.equal(found.kind, 'none');
  assert.equal(guideInstructions(found), '');
  fs.writeFileSync(path.join(dataDir, BACKUP_FILE), JSON.stringify({ changed: '2026-12-12', guide: 'The kept guide.' }));
  assert.equal((await libraryGuide({ key: KEY, dataDir, fetchGuide: answer(404, {}) })).kind, 'backup');
});

test('a day in words', () => {
  assert.equal(dayWords('2026-12-12'), '12 December');
  assert.equal(dayWords('2027-01-03'), '3 January');
});

test('the wait ends even if the body stalls after the headers', async (t) => {
  const dataDir = scratch();
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const kept = { guide: 'Already here', changed: '2026-12-10' };
  fs.writeFileSync(path.join(dataDir, BACKUP_FILE), JSON.stringify(kept));
  const fetchGuide = async (_, { signal }) => ({ ok: true, status: 200, json: () => new Promise((resolve, reject) => {
    const late = setTimeout(() => resolve({ ...kept, guide: 'Too late' }), 150);
    signal.addEventListener('abort', () => { clearTimeout(late); reject(signal.reason); }, { once: true });
  }) });
  assert.deepEqual(await libraryGuide({ key: KEY, dataDir, fetchGuide, waitMs: 10 }), { kind: 'backup', ...kept });
});
