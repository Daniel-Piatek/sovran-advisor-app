import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../db.js';
import { backUp, listBackups, checkBackup, checkAllBackups } from '../../backup.js';
import { writeMoveFile, receiveMoveFile, moveStatus, confirmMove, cancelMove, applyPendingMove } from '../../move.js';
import { setModule } from '../../modules.js';
import { startServer } from '../../server.js';

const temp = (t, name) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), name)); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const note = (db, id, title) => db.prepare("INSERT INTO notes (id, created_at, updated_at, title, body) VALUES (?, 'a', 'a', ?, '')").run(id, title);
const quiet = { port: 0, readCaptures: false, writeTitles: false, readCalendarsEvery: 0, googleCalendarEvery: 0, googleCalendarSendEvery: 0, mailSyncEvery: 0 };

test('a new backup is checked at once: whole, and the same as the app', (t) => {
  const dataDir = temp(t, 'check-');
  const db = openDatabase(dataDir);
  note(db, 'n1', 'One');
  backUp(db, dataDir, { day: '2026-11-01' });
  const [b] = listBackups(dataDir);
  assert.equal(b.check.ok, true);
  assert.equal(b.check.compared, true);
  assert.ok(b.check.rows > 0 && b.check.tables > 10);
  db.close();
});

test('a damaged copy is found, and a copy that differs from the app is named', (t) => {
  const dataDir = temp(t, 'check-bad-');
  const db = openDatabase(dataDir);
  note(db, 'n1', 'One');
  const file = backUp(db, dataDir, { day: '2026-11-01' });
  assert.match(checkBackup(file, { notes: 2 }).problem, /the table notes/);
  fs.writeFileSync(file, Buffer.alloc(8192, 7)); // not a database any more
  const [again] = checkAllBackups(dataDir);
  assert.equal(again.check.ok, false);
  assert.match(again.check.problem, /could not be opened|damage/);
  db.close();
});

test('a moving file takes everything to a new computer, only after a yes, and keeps what was there', async (t) => {
  const oldDir = temp(t, 'move-old-');
  const old = openDatabase(oldDir);
  note(old, 'n1', 'From the old computer');
  fs.mkdirSync(path.join(oldDir, 'files'), { recursive: true });
  const sha = 'a'.repeat(64);
  fs.writeFileSync(path.join(oldDir, 'files', sha), 'a picture');
  const moving = path.join(oldDir, 'move.tar.gz');
  const about = await writeMoveFile(old, oldDir, fs.createWriteStream(moving));
  assert.equal(about.counts.notes, 1);
  old.close();

  const newDir = temp(t, 'move-new-');
  const fresh = openDatabase(newDir);
  note(fresh, 'n2', 'Made on the new one');
  fresh.close();
  const summary = await receiveMoveFile(newDir, fs.createReadStream(moving));
  assert.equal(summary.counts.notes, 1);
  assert.equal(summary.files, 1);
  assert.equal(applyPendingMove(newDir), null); // no yes yet: nothing happens
  assert.equal(moveStatus(newDir).waiting, true);
  confirmMove(newDir);
  const last = applyPendingMove(newDir);
  assert.match(last.kept_at, /^before-move-/);
  const now = new DatabaseSync(path.join(newDir, 'app.db'));
  assert.deepEqual(now.prepare('SELECT title FROM notes').all().map((r) => r.title), ['From the old computer']);
  now.close();
  assert.equal(fs.readFileSync(path.join(newDir, 'files', sha), 'utf8'), 'a picture');
  const kept = new DatabaseSync(path.join(newDir, last.kept_at, 'app.db'));
  assert.deepEqual(kept.prepare('SELECT title FROM notes').all().map((r) => r.title), ['Made on the new one']);
  kept.close();
  assert.equal(moveStatus(newDir).waiting, false);
  assert.equal(moveStatus(newDir).last.kept_at, last.kept_at);
});

test('a file that is not a moving file, or reaches outside its folder, changes nothing', async (t) => {
  const dataDir = temp(t, 'move-bad-');
  await assert.rejects(receiveMoveFile(dataDir, Readable.from([Buffer.from('hello')])), /not a moving file/);
  // A tar with ../evil inside.
  const h = Buffer.alloc(512);
  h.write('../evil', 0); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
  h.write('00000000004\0', 124); h.write('00000000000\0', 136); h.write('        ', 148); h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263);
  let sum = 0; for (const b of h) sum += b; h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  const tar = Buffer.concat([h, Buffer.from('evil'), Buffer.alloc(508), Buffer.alloc(1024)]);
  await assert.rejects(receiveMoveFile(dataDir, Readable.from([zlib.gzipSync(tar)])), /should not/);
  assert.equal(fs.existsSync(path.join(dataDir, '..', 'evil')), false);
  assert.equal(moveStatus(dataDir).waiting, false);
  assert.equal(cancelMove(dataDir).waiting, false);
});

test('the module is off in a new install: its addresses say so; the old Capture page and its address are gone', async (t) => {
  const dataDir = temp(t, 'everywhere-app-');
  let app = await startServer({ ...quiet, dataDir });
  t.after(() => app.close());
  assert.equal((await fetch(`${app.url}/api/backups`)).status, 409);
  const db = openDatabase(dataDir);
  setModule(db, 'everywhere', true);
  db.close();
  assert.doesNotMatch(await (await fetch(`${app.url}/quick`)).text(), /Keep in Inbox/);
  const backups = await (await fetch(`${app.url}/api/backups`)).json();
  assert.equal(backups.length, 1);
  assert.equal(backups[0].check.ok, true);
  assert.notEqual((await fetch(`${app.url}/api/phone`)).status, 200);
  // Another website can't send a moving file (its type needs asking first).
  assert.equal((await fetch(`${app.url}/api/move`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' })).status, 415);
  const file = await fetch(`${app.url}/api/move/file`);
  assert.equal(file.status, 200);
  const upload = await fetch(`${app.url}/api/move`, { method: 'POST', headers: { 'Content-Type': 'application/x-sovran-move' }, body: Buffer.from(await file.arrayBuffer()) });
  assert.equal(upload.status, 200);
  assert.equal((await upload.json()).waiting, true);
  assert.equal((await (await fetch(`${app.url}/api/move/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).restarting, false);
  // The next start brings it in.
  await app.close();
  app = await startServer({ ...quiet, dataDir });
  const status = await (await fetch(`${app.url}/api/move`)).json();
  assert.equal(status.waiting, false);
  assert.match(status.last.kept_at, /^before-move-/);
  assert.ok(fs.existsSync(path.join(dataDir, status.last.kept_at, 'app.db')));
});

test('daily copies recover from damage and only verified days count toward retention', (t) => {
  const dir = temp(t, 'daily-');
  const db = openDatabase(dir);
  try { // closed here, before the folder is removed: Windows cannot remove a database that is still open
    const first = backUp(db, dir, { day: '2026-01-01' });
    const today = () => backUp(db, dir, { day: '2026-01-02', keep: 2 });
    const file = today();
    for (const bad of ['', 'broken']) {
      fs.writeFileSync(file, bad);
      assert.equal(checkBackup(today()).ok, true);
    }
    note(db, 'n', 'Later');
    checkBackup(file, { notes: 99 });
    assert.equal(checkBackup(today(), { notes: 1 }).ok, true);
    fs.writeFileSync(path.join(dir, 'backups', 'app-2026-01-03.db'), '');
    today();
    assert.ok(fs.existsSync(first));
  } finally { db.close(); }
});

test('a move interrupted at a kept file resumes before replacing the database', (t) => {
  const dir = temp(t, 'resume-');
  const pending = path.join(dir, 'move-pending');
  const incoming = path.join(pending, 'files');
  fs.mkdirSync(incoming, { recursive: true });
  for (const f of ['confirmed', 'app.db']) fs.writeFileSync(path.join(pending, f), 'new');
  fs.writeFileSync(path.join(incoming, 'a'), 'picture');
  fs.writeFileSync(path.join(dir, 'files'), 'blocking file');
  const file = path.join(dir, 'app.db');
  fs.writeFileSync(file, 'original');
  assert.throws(() => applyPendingMove(dir));
  assert.equal(fs.readFileSync(file, 'utf8'), 'original');
  fs.unlinkSync(path.join(dir, 'files'));
  const last = applyPendingMove(dir);
  assert.equal(fs.readFileSync(path.join(dir, 'files', 'a'), 'utf8'), 'picture');
  assert.equal(fs.readFileSync(path.join(dir, last.kept_at, 'app.db'), 'utf8'), 'original');
  assert.equal(fs.readFileSync(file, 'utf8'), 'new');
  assert.equal(applyPendingMove(dir), null);
});

test('packing a move recovers a missing attachment from the spare copy', async (t) => {
  const dir = temp(t, 'pack-');
  const db = openDatabase(dir);
  const sha = 'b'.repeat(64);
  db.prepare("INSERT INTO files(id,created_at,updated_at,sha256,name,type,size) VALUES('f','a','a',?,'a.txt','text/plain',4)").run(sha);
  fs.mkdirSync(path.join(dir, 'backups', 'files'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'backups', 'files', sha), 'kept');
  const file = path.join(dir, 'move.gz');
  await writeMoveFile(db, dir, fs.createWriteStream(file));
  db.close();
  await receiveMoveFile(dir, fs.createReadStream(file));
  assert.equal(fs.readFileSync(path.join(dir, 'move-pending', 'files', sha), 'utf8'), 'kept');
});

test('only the moving copy loses phone and capture setup, and the Library setting travels', async (t) => {
  const dir = temp(t, 'connections-');
  const db = openDatabase(dir);
  let copy = null;
  try { // both closed here, before the folder is removed: Windows cannot remove a database that is still open
    for (const key of ['phone.drop', 'library.key']) {
      db.prepare("INSERT INTO settings(id,created_at,updated_at,key,value) VALUES(?,'a','a',?,'null')").run(key, key);
    }
    db.exec("INSERT INTO capture_devices(id,created_at,updated_at,name) VALUES('d','a','a','test')");
    const file = path.join(dir, 'move.gz');
    await writeMoveFile(db, dir, fs.createWriteStream(file));
    await receiveMoveFile(dir, fs.createReadStream(file));
    copy = new DatabaseSync(path.join(dir, 'move-pending', 'app.db'), { readOnly: true });
    for (const base of [db, copy]) {
      const count = (sql) => base.prepare('SELECT count(*) AS n FROM ' + sql).get().n;
      assert.equal(count("settings WHERE key='library.key'"), 1);
      assert.equal(count("settings WHERE key='phone.drop'"), base === db ? 1 : 0);
      assert.equal(count('capture_devices'), base === db ? 1 : 0);
    }
  } finally { copy?.close(); db.close(); }
});

test('a confirmed move clears only the earlier database’s undo record', (t) => {
  const dir = temp(t, 'old-undo-');
  const pending = path.join(dir, 'move-pending');
  fs.mkdirSync(pending);
  for (const f of ['confirmed', 'app.db']) fs.writeFileSync(path.join(pending, f), 'new');
  const state = path.join(dir, 'update.json');
  fs.writeFileSync(state, JSON.stringify({ last_update: { backup: 'old.db' }, check: { behind: 1 } }));
  applyPendingMove(dir);
  assert.deepEqual(JSON.parse(fs.readFileSync(state)), { check: { behind: 1 } });
});

test('a move goes on when the update record cannot be read', (t) => {
  const dir = temp(t, 'bad-record-');
  const pending = path.join(dir, 'move-pending');
  fs.mkdirSync(pending);
  for (const f of ['confirmed', 'app.db']) fs.writeFileSync(path.join(pending, f), 'new');
  fs.writeFileSync(path.join(dir, 'update.json'), '{ cut off');
  applyPendingMove(dir);
  assert.equal(fs.readFileSync(path.join(dir, 'app.db'), 'utf8'), 'new');
});

test('a move never writes over notes it has already kept', (t) => {
  const dir = temp(t, 'kept-twice-');
  const pending = path.join(dir, 'move-pending');
  const kept = path.join(dir, 'before-move-earlier');
  for (const d of [pending, kept]) fs.mkdirSync(d);
  for (const f of ['confirmed', 'app.db']) fs.writeFileSync(path.join(pending, f), 'new');
  fs.writeFileSync(path.join(pending, 'kept-at'), 'before-move-earlier');
  fs.writeFileSync(path.join(kept, 'app.db'), 'original');
  fs.writeFileSync(path.join(dir, 'app.db'), 'made in between');
  applyPendingMove(dir);
  assert.equal(fs.readFileSync(path.join(kept, 'app.db'), 'utf8'), 'original');
  assert.equal(fs.readFileSync(path.join(kept, 'app.db.2'), 'utf8'), 'made in between');
  assert.equal(fs.readFileSync(path.join(dir, 'app.db'), 'utf8'), 'new');
});

test('a move that fails before the swap leaves the app open on its own notes; one cut off in the swap stops the start', async (t) => {
  const dir = temp(t, 'move-fails-');
  const db = openDatabase(dir);
  note(db, 'n1', 'Mine');
  db.close();
  const pending = path.join(dir, 'move-pending');
  // A kept file that cannot be brought in: the same name is a folder in the moving file and a file here.
  fs.mkdirSync(path.join(pending, 'files', 'a'), { recursive: true });
  fs.writeFileSync(path.join(pending, 'files', 'a', 'inside'), 'x');
  fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'files', 'a'), 'here already');
  for (const f of ['confirmed', 'app.db']) fs.writeFileSync(path.join(pending, f), 'new');
  const app = await startServer({ ...quiet, dataDir: dir });
  try {
    const notes = await (await fetch(`${app.url}/api/notes`)).json();
    assert.ok(JSON.stringify(notes).includes('Mine'));
    assert.ok(fs.existsSync(path.join(pending, 'app.db')), 'the move still waits');
  } finally { await app.close(); }
  // The swap had begun: the record names where the notes were being kept, and that place cannot be written.
  fs.rmSync(path.join(pending, 'files'), { recursive: true });
  fs.writeFileSync(path.join(pending, 'kept-at'), 'before-move-gone');
  await assert.rejects(startServer({ ...quiet, dataDir: dir }), /could not be brought in/);
  const mine = new DatabaseSync(path.join(dir, 'app.db'), { readOnly: true });
  assert.equal(mine.prepare("SELECT title FROM notes WHERE id = 'n1'").get().title, 'Mine');
  mine.close();
});
