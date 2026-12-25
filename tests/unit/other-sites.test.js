import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../../server.js';

// A page of another website open in the same browser may send requests to the app (it cannot read the answers).
// Every /api request that names another site as its Origin is refused before it does anything.
test('requests from another website are refused; the app\'s own pages and tools are not', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'other-sites-'));
  const app = await startServer({ port: 0, dataDir, readCaptures: false, writeTitles: false, readCalendarsEvery: 0, googleCalendarEvery: 0, googleCalendarSendEvery: 0 });
  t.after(async () => { await app.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const post = (url, origin) => fetch(app.url + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify({ title: 'From a test', body: '' }) });

  assert.equal((await post('/api/notes', 'https://elsewhere.example')).status, 403);
  assert.equal((await post('/api/notes', 'null')).status, 403);
  assert.equal((await post('/api/notes', app.url)).status, 201);
  assert.equal((await post('/api/notes')).status, 201);
  const notes = await (await fetch(app.url + '/api/notes')).json();
  assert.equal((Array.isArray(notes) ? notes : notes.notes ?? []).length, 2);
});
