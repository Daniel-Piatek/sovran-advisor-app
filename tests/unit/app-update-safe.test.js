// Safe updates (2026-12-02, the owner's wish; audit U2 and U3): an update counts as done only once the new version has
// started on a copy of the notes; anything that fails puts the app back as it was; going back never leaves the older
// files beside newer notes; and an older version never opens a database a newer one moved forward.
// A real git copy of a made-up app, its own "GitHub" (a bare repository in a temporary folder), a stand-in for npm and a
// stand-in trial start. The last tests start the real app once, on a copy, with nothing sent anywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase, SCHEMA_VERSION, NewerDatabaseError } from '../../db.js';
import { makeUpdater, updateStatus, readState, trialStart } from '../../app-update.js';

const appRoot = fileURLToPath(new URL('../../', import.meta.url));
const env = { ...process.env, GIT_AUTHOR_NAME: 'Mentor', GIT_AUTHOR_EMAIL: 'm@x', GIT_COMMITTER_NAME: 'Mentor', GIT_COMMITTER_EMAIL: 'm@x' };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
const write = (dir, file, text) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); };
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8');
const wait = async (updater) => { for (let i = 0; i < 400 && updater.running(); i++) await new Promise((r) => setTimeout(r, 25)); return updater.progress; };
const settle = () => new Promise((r) => setTimeout(r, 400));

// The made-up app's trial start: it falls over when the version has a file broken.txt, else it says it is well.
const TRIAL = `const fs = require('fs'); const path = require('path');
const ok = fs.existsSync(path.join(process.argv[2], 'app.db')) && !fs.existsSync(path.join(__dirname, '..', 'broken.txt'));
console.log(JSON.stringify(ok ? { ok: true, schema: 70 } : { ok: false, problem: 'It fell over on start.' }));
process.exit(ok ? 0 : 1);
`;

function world(t, { packageJson = '{"name":"x"}\n' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-update-safe-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const mentor = path.join(root, 'mentor');
  fs.mkdirSync(mentor);
  git(mentor, 'init', '-q', '-b', 'main');
  write(mentor, 'db.js', 'export const SCHEMA_VERSION = 70;\n');
  write(mentor, 'package.json', packageJson);
  write(mentor, 'page.txt', 'one\n');
  write(mentor, 'scripts/trial-start.js', TRIAL);
  write(mentor, '.gitignore', 'data/\nMY-CHANGES.md\n');
  git(mentor, 'add', '-A'); git(mentor, 'commit', '-q', '-m', 'First version (#1)');
  const hub = path.join(root, 'hub.git');
  git(root, 'clone', '-q', '--bare', mentor, hub);
  git(mentor, 'remote', 'add', 'origin', hub);
  const app = path.join(root, 'student');
  git(root, 'clone', '-q', hub, app);
  const dataDir = path.join(app, 'data');
  const db = openDatabase(dataDir);
  t.after(() => { try { db.close(); } catch { /* closed by the test */ } });
  db.prepare("INSERT INTO notes (id, created_at, updated_at, title, body) VALUES ('n1', 'x', 'x', 'Mine', 'kept')").run();
  const publish = (file, text, message) => { write(mentor, file, text); git(mentor, 'add', '-A'); git(mentor, 'commit', '-q', '-m', message); git(mentor, 'push', '-q', 'origin', 'main'); };
  // A stand-in for npm: it notes each run, and fails when the version's package.json asks for "broken-dep", or always
  // while the file npm-fails is there.
  const ran = path.join(root, 'npm-ran');
  const fakeNpm = path.join(root, 'fake-npm.js');
  fs.writeFileSync(fakeNpm, `const fs = require('fs');
fs.appendFileSync(${JSON.stringify(ran)}, 'install\\n');
if (fs.existsSync(${JSON.stringify(path.join(root, 'npm-fails'))}) || fs.readFileSync('package.json', 'utf8').includes('broken-dep')) { console.error('npm: it could not be installed'); process.exit(1); }
`);
  const npm = { command: process.execPath, shell: false, before: [fakeNpm] };
  const npmRuns = () => (fs.existsSync(ran) ? read(root, 'npm-ran').split('\n').filter(Boolean).length : 0);
  return { root, mentor, app, dataDir, db, publish, npm, npmRuns };
}

test('an older version never opens a database a newer one moved forward, and writes nothing to it', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'newer-db-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'app.db');
  const newer = new DatabaseSync(file);
  newer.exec(`CREATE TABLE future (x); PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
  newer.close();
  const before = fs.readFileSync(file);
  assert.throws(() => openDatabase(dir), (err) => err instanceof NewerDatabaseError && err.kind === 'newer_database' && /newer version of Sovran Central/.test(err.message));
  assert.deepEqual(fs.readFileSync(file), before, 'not a byte changed');
  assert.equal(fs.existsSync(`${file}-wal`), false, 'not even switched to its journal');
});

test('updating: the new version is started on a copy of the notes before it counts as done', async (t) => {
  const w = world(t);
  w.publish('page.txt', 'two\n', 'Notes: pin a note (#32)');
  let restarted = 0;
  const updater = makeUpdater({ appDir: w.app, dataDir: w.dataDir, db: w.db, npm: w.npm, onRestart: () => restarted++ });
  updater.start();
  const progress = await wait(updater);
  assert.equal(progress.result.kind, 'updated', JSON.stringify(progress));
  assert.equal(progress.steps.find((s) => s.id === 'trial').state, 'done');
  assert.match(progress.result.message, /started on a copy of your notes/);
  await settle();
  assert.equal(restarted, 1);
});

test('updating: a new version that does not start is taken out again; the app stays as it was and never restarts', async (t) => {
  const w = world(t);
  const head = git(w.app, 'rev-parse', 'HEAD');
  w.publish('package.json', '{"name":"x","dependencies":{"y":"1"}}\n', 'Needs a new piece (#40)');
  w.publish('broken.txt', 'oops\n', 'A version that falls over (#41)');
  let restarted = 0;
  const updater = makeUpdater({ appDir: w.app, dataDir: w.dataDir, db: w.db, npm: w.npm, onRestart: () => restarted++ });
  updater.start();
  const progress = await wait(updater);
  assert.equal(progress.result.ok, false);
  assert.equal(progress.result.kind, 'trial', JSON.stringify(progress));
  assert.match(progress.result.message, /did not start on a copy of your notes/);
  assert.equal(progress.result.detail, 'It fell over on start.');
  assert.equal(progress.steps.find((s) => s.id === 'trial').state, 'failed');
  await settle();
  assert.equal(restarted, 0, 'no restart into a version that does not start');
  assert.equal(git(w.app, 'rev-parse', 'HEAD'), head, 'the files are as they were');
  assert.equal(git(w.app, 'status', '--porcelain'), '');
  assert.equal(fs.existsSync(path.join(w.app, 'broken.txt')), false);
  assert.equal(w.npmRuns(), 2, 'what the new version needed, then what the version before needs again');
  assert.equal(git(w.app, 'tag'), '', 'everything was put back: no mark left');
  assert.equal(readState(w.dataDir).last_update, undefined, 'it does not count as an update');
  assert.equal(w.db.prepare("SELECT body FROM notes WHERE id = 'n1'").get().body, 'kept');
});

test('updating: when what the version before needs cannot be put back either, it says so, keeps the mark and notes where it stopped', async (t) => {
  const w = world(t);
  w.publish('package.json', '{"name":"x","dependencies":{"y":"1"}}\n', 'Needs a new piece (#42)');
  fs.writeFileSync(path.join(w.root, 'npm-fails'), '');
  let restarted = 0;
  const updater = makeUpdater({ appDir: w.app, dataDir: w.dataDir, db: w.db, npm: w.npm, onRestart: () => restarted++ });
  updater.start();
  const progress = await wait(updater);
  assert.equal(progress.result.kind, 'stuck', JSON.stringify(progress));
  assert.match(progress.result.message, /could not be put back fully/);
  assert.match(progress.result.detail, /could not be installed again/);
  await settle();
  assert.equal(restarted, 0);
  const stuck = readState(w.dataDir).stuck;
  assert.equal(stuck.kind, 'update');
  assert.match(git(w.app, 'tag'), new RegExp(`^${stuck.before_tag}$`), 'the mark to come back to is kept');
  assert.deepEqual((await updateStatus({ appDir: w.app, dataDir: w.dataDir, canRestart: true })).stuck.kind, 'update', 'Settings knows');
});

test('going back: the older files get their packages and must start on the notes they will open, or nothing changes', async (t) => {
  // The version before asks for a package that cannot be installed now: going back must stay on the update.
  const w = world(t, { packageJson: '{"name":"x","dependencies":{"broken-dep":"1"}}\n' });
  w.publish('package.json', '{"name":"x"}\n', 'A lighter app (#43)');
  w.publish('db.js', 'export const SCHEMA_VERSION = 71;\n', 'Database: a new table (#44)');
  let restarted = [];
  const updater = makeUpdater({ appDir: w.app, dataDir: w.dataDir, db: w.db, npm: w.npm, onRestart: (swap) => restarted.push(swap) });
  updater.start();
  assert.equal((await wait(updater)).result.kind, 'updated');
  await settle();
  const after = git(w.app, 'rev-parse', 'HEAD');
  const copy = new DatabaseSync(path.join(w.dataDir, 'backups', readState(w.dataDir).last_update.backup)); copy.exec('PRAGMA user_version = 70'); copy.close(); // the made-up app counts 70
  restarted = [];
  updater.startUndo();
  const back = await wait(updater);
  assert.equal(back.result.ok, false);
  assert.equal(back.result.kind, 'files', JSON.stringify(back));
  assert.match(back.result.message, /stays on the update/);
  await settle();
  assert.deepEqual(restarted, [], 'no restart');
  assert.equal(git(w.app, 'rev-parse', 'HEAD'), after, 'the files are the update\'s again, never the older ones beside the newer notes');
  assert.equal(read(w.app, 'db.js'), 'export const SCHEMA_VERSION = 71;\n');
  assert.equal(fs.existsSync(path.join(w.dataDir, 'app.db.undo-ready')), false, 'the notes made ready are cleared away');
  assert.equal(readState(w.dataDir).stuck, undefined);
  const status = await updateStatus({ appDir: w.app, dataDir: w.dataDir, canRestart: true });
  assert.equal(status.undo.can, true, 'it can still go back later, once the package can be installed');
});

test('going back: a version before that does not start on the notes it would open is not gone back to', async (t) => {
  const w = world(t);
  // The version before falls over; the update mends it (so the update itself starts fine).
  w.publish('broken.txt', 'oops\n', 'A version that falls over (#45)');
  git(w.app, 'pull', '-q', 'origin', 'main');
  git(w.mentor, 'rm', '-q', 'broken.txt'); git(w.mentor, 'commit', '-q', '-m', 'Mended (#46)'); git(w.mentor, 'push', '-q', 'origin', 'main');
  let restarted = [];
  const updater = makeUpdater({ appDir: w.app, dataDir: w.dataDir, db: w.db, npm: w.npm, onRestart: (swap) => restarted.push(swap) });
  updater.start();
  assert.equal((await wait(updater)).result.kind, 'updated');
  await settle();
  const after = git(w.app, 'rev-parse', 'HEAD');
  restarted = [];
  updater.startUndo();
  const back = await wait(updater);
  assert.equal(back.result.kind, 'trial', JSON.stringify(back));
  assert.equal(back.steps.find((s) => s.id === 'trial').state, 'failed');
  await settle();
  assert.deepEqual(restarted, []);
  assert.equal(git(w.app, 'rev-parse', 'HEAD'), after);
  assert.equal(fs.existsSync(path.join(w.app, 'broken.txt')), false);
});

test('going back after a database move: the copy from before is made ready and checked first, then swapped in whole', async (t) => {
  const w = world(t);
  w.publish('db.js', 'export const SCHEMA_VERSION = 71;\n', 'Database: a new table (#48)');
  let restarted = [];
  const updater = makeUpdater({ appDir: w.app, dataDir: w.dataDir, db: w.db, npm: w.npm, onRestart: (swap) => restarted.push(swap) });
  updater.start();
  assert.equal((await wait(updater)).result.kind, 'updated');
  await settle();
  // In the student's real app the new version moves the database forward; here the made-up version numbers stand in.
  const last = readState(w.dataDir).last_update;
  assert.equal(last.schema_after, 71);
  w.db.prepare("INSERT INTO notes (id, created_at, updated_at, title, body) VALUES ('n2', 'x', 'x', 'After', 'new')").run();
  // The copy from before carries the version it was made at; the made-up app counts it as 70.
  const backupFile = path.join(w.dataDir, 'backups', last.backup);
  const copy = new DatabaseSync(backupFile); copy.exec('PRAGMA user_version = 70'); copy.close();
  restarted = [];
  updater.startUndo();
  const back = await wait(updater);
  assert.equal(back.result.kind, 'undone', JSON.stringify(back));
  assert.deepEqual(back.steps.map((s) => s.state), ['done', 'done', 'done', 'done', 'done']);
  assert.ok(fs.existsSync(path.join(w.dataDir, 'app.db.undo-ready')), 'ready beside the database, not yet in its place');
  await settle();
  w.db.close();
  restarted[0]();
  assert.equal(fs.existsSync(path.join(w.dataDir, 'app.db.undo-ready')), false, 'moved into place in one go');
  const reopened = new DatabaseSync(path.join(w.dataDir, 'app.db'), { readOnly: true });
  t.after(() => reopened.close());
  assert.deepEqual(reopened.prepare('SELECT id FROM notes ORDER BY id').all().map((r) => r.id), ['n1'], 'the notes from before the update');
});

test('going back refuses a copy newer than the version the app goes back to, and changes nothing', async (t) => {
  const w = world(t);
  w.publish('db.js', 'export const SCHEMA_VERSION = 71;\n', 'Database: a new table (#49)');
  const updater = makeUpdater({ appDir: w.app, dataDir: w.dataDir, db: w.db, npm: w.npm, onRestart: () => {} });
  updater.start();
  assert.equal((await wait(updater)).result.kind, 'updated');
  await settle();
  const after = git(w.app, 'rev-parse', 'HEAD');
  // The copy says a newer version than the app before knows (here: the real app's, above the made-up 70).
  updater.startUndo();
  const back = await wait(updater);
  assert.equal(back.result.kind, 'no_copy', JSON.stringify(back));
  assert.equal(git(w.app, 'rev-parse', 'HEAD'), after, 'the files were not touched');
  assert.equal(fs.existsSync(path.join(w.dataDir, 'app.db.undo-ready')), false);
});

test('the real trial start: this version opens a copy of the notes and shows its page, with nothing sent anywhere', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trial-real-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = openDatabase(dir);
  db.prepare("INSERT INTO notes (id, created_at, updated_at, title, body) VALUES ('n1', 'x', 'x', 'Mine', 'kept')").run();
  db.exec(`VACUUM INTO '${path.join(dir, 'copy.db').replaceAll("'", "''")}'`);
  db.close();
  const answer = await trialStart({ appDir: appRoot, dbFile: path.join(dir, 'copy.db') });
  assert.deepEqual(answer, { ok: true, schema: SCHEMA_VERSION });
});

test('the real trial start says no, in plain words, to notes a newer version made', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trial-newer-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'copy.db');
  const newer = new DatabaseSync(file);
  newer.exec(`CREATE TABLE future (x); PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
  newer.close();
  const answer = await trialStart({ appDir: appRoot, dbFile: file });
  assert.equal(answer.ok, false);
  assert.match(answer.problem, /newer version of Sovran Central/);
});

test('undo keeps the last save after the first copy and before close', async (t) => {
  const w = world(t);
  w.publish('db.js', 'export const SCHEMA_VERSION = 71;\n', 'New version');
  let swap;
  const updater = makeUpdater({ appDir: w.app, dataDir: w.dataDir, db: w.db, onRestart: (fn) => { swap = fn; } });
  updater.start();
  assert.equal((await wait(updater)).result.kind, 'updated');
  await settle();
  const copy = new DatabaseSync(path.join(w.dataDir, 'backups', readState(w.dataDir).last_update.backup));
  copy.exec('PRAGMA user_version=70');
  copy.close();
  updater.startUndo();
  assert.equal((await wait(updater)).result.kind, 'undone');
  await settle();
  w.db.exec("INSERT INTO notes(id,created_at,updated_at,title) VALUES('late','a','a','Late')");
  w.db.close();
  swap();
  const kept = new DatabaseSync(path.join(w.dataDir, 'backups', readState(w.dataDir).last_undo.kept), { readOnly: true });
  try { assert.equal(kept.prepare("SELECT count(*) n FROM notes WHERE id='late'").get().n, 1); }
  finally { kept.close(); }
});

for (const missing of ['/missing.css', '/missing.js', '/nested/missing.js']) {
  test('the trial stops at a missing page file ' + missing, async (t) => {
    const { trialStart: run } = await import('../../scripts/trial-start.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trial-page-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const request = fetch;
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      const file = new URL(url).pathname;
      if (file === '/') return new Response('<html>' + (missing.endsWith('css')
        ? '<link href="/missing.css" rel="stylesheet">'
        : '<script src="' + (missing.includes('nested') ? '/nested/start.js' : missing) + '"></script>'));
      if (file === '/nested/start.js') return new Response("import { thing } from './missing.js';");
      return request(url, opts); // the real trial server gives the 404
    });
    await assert.rejects(run(dir), (err) => err.message.includes(missing));
  });
}

test('the hand undo stops on a mismatch and its SQLite copy includes the WAL', (t) => {
  const section = fs.readFileSync(path.join(appRoot, 'INSTALL.md'), 'utf8').split('**To undo an update**')[1].split('**If an update stopped')[0];
  assert.match(section, /Stop.*last_update[^.]*missing/is);
  assert.match(section, /HEAD[^.]*after_commit/);
  assert.ok(section.includes('git stash') && section.indexOf('git stash') < section.indexOf('git reset --hard'));
  const code = section.match(/node -e "([^"]+)"/)[1];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hand-undo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'data/backups'), { recursive: true });
  const live = new DatabaseSync(path.join(dir, 'data/app.db'));
  try { // closed here, before the folder is removed: Windows cannot remove a database that is still open
    live.exec('PRAGMA journal_mode=WAL; CREATE TABLE notes(id); INSERT INTO notes VALUES(42)');
    execFileSync(process.execPath, ['-e', code], { cwd: dir });
    const saved = new DatabaseSync(path.join(dir, 'data/backups/before-undo.db'), { readOnly: true });
    assert.equal(saved.prepare('SELECT id FROM notes').get().id, 42);
    saved.close();
    assert.throws(() => execFileSync(process.execPath, ['-e', code], { cwd: dir, stdio: 'pipe' }));
  } finally { live.close(); }
});
