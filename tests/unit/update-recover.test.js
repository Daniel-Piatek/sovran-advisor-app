// An update, or a going back, cut off half way (2026-12-04, the owner's wish: "let the app recover if the Mac switches off
// mid-update"): update-recover.js puts things back at the next start. A real git copy of a made-up app, its own "GitHub"
// (a bare repository in a temporary folder) and a stand-in for npm; the cut is made by leaving the files and
// data/update.json as they would be when the power went.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { recoverUpdate, readBusy } from '../../update-recover.js';
import { makeUpdater, readState, updateStatus } from '../../app-update.js';
import { openDatabase } from '../../db.js';

const env = { ...process.env, GIT_AUTHOR_NAME: 'Mentor', GIT_AUTHOR_EMAIL: 'm@x', GIT_COMMITTER_NAME: 'Mentor', GIT_COMMITTER_EMAIL: 'm@x' };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
const write = (dir, file, text) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); };
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8');
const gone = () => spawnSync(process.execPath, ['-e', '']).pid; // a process that has ended: the app that was cut off
const wait = async (updater) => { for (let i = 0; i < 400 && updater.running(); i++) await new Promise((r) => setTimeout(r, 25)); return updater.progress; };

function world(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'update-recover-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const mentor = path.join(root, 'mentor');
  fs.mkdirSync(mentor);
  git(mentor, 'init', '-q', '-b', 'main');
  write(mentor, 'db.js', 'export const SCHEMA_VERSION = 70;\n');
  write(mentor, 'package.json', '{"name":"x"}\n');
  write(mentor, 'page.txt', 'one\n');
  write(mentor, '.gitignore', 'data/\n');
  git(mentor, 'add', '-A'); git(mentor, 'commit', '-q', '-m', 'First version');
  const hub = path.join(root, 'hub.git');
  git(root, 'clone', '-q', '--bare', mentor, hub);
  git(mentor, 'remote', 'add', 'origin', hub);
  const app = path.join(root, 'student');
  git(root, 'clone', '-q', hub, app);
  const dataDir = path.join(app, 'data');
  fs.mkdirSync(dataDir);
  const publish = (file, text) => { write(mentor, file, text); git(mentor, 'add', '-A'); git(mentor, 'commit', '-q', '-m', `Change ${file}`); git(mentor, 'push', '-q', 'origin', 'main'); };
  const ran = path.join(root, 'npm-ran');
  const fakeNpm = path.join(root, 'fake-npm.js');
  // The stand-in npm notes each run, and what data/update.json said while it ran.
  fs.writeFileSync(fakeNpm, `const fs = require('fs');
fs.appendFileSync(${JSON.stringify(ran)}, fs.existsSync('data/update.json') ? fs.readFileSync('data/update.json', 'utf8').replace(/\\s+/g, ' ') + '\\n' : '{}\\n');
`);
  const npm = { command: process.execPath, shell: false, before: [fakeNpm] };
  const npmRuns = () => (fs.existsSync(ran) ? read(root, 'npm-ran').split('\n').filter(Boolean) : []);
  const state = (s) => fs.writeFileSync(path.join(dataDir, 'update.json'), JSON.stringify(s));
  return { root, mentor, app, dataDir, publish, npm, npmRuns, state };
}

test('nothing was cut off: nothing is done', (t) => {
  const w = world(t);
  const head = git(w.app, 'rev-parse', 'HEAD');
  assert.equal(recoverUpdate({ appDir: w.app, dataDir: w.dataDir, npm: w.npm }), null);
  w.state({ check: { behind: 0 } });
  assert.equal(recoverUpdate({ appDir: w.app, dataDir: w.dataDir, npm: w.npm }), null);
  assert.equal(git(w.app, 'rev-parse', 'HEAD'), head);
  assert.deepEqual(w.npmRuns(), []);
});

test('an update cut off while the new files came in and were being installed: the app is put back as it was before', (t) => {
  const w = world(t);
  const before = git(w.app, 'rev-parse', 'HEAD');
  git(w.app, 'tag', 'before-update-2026-12-04');
  w.publish('page.txt', 'two\n');
  w.publish('package.json', '{"name":"x","dependencies":{"y":"1"}}\n');
  git(w.app, 'pull', '-q', 'origin', 'main');
  write(w.app, 'page.txt', 'tw'); // a file half written when the power went
  w.state({ busy: { kind: 'update', pid: gone(), before_commit: before, tag: 'before-update-2026-12-04', installing: true } });

  const done = recoverUpdate({ appDir: w.app, dataDir: w.dataDir, npm: w.npm });
  assert.equal(done.ok, true);
  assert.match(done.message, /put back as it was before\. Your notes were not changed/);
  assert.equal(git(w.app, 'rev-parse', 'HEAD'), before);
  assert.equal(read(w.app, 'page.txt'), 'one\n');
  assert.equal(git(w.app, 'status', '--porcelain', '--untracked-files=no'), '');
  assert.equal(w.npmRuns().length, 1, 'what the version before needs is installed again');
  assert.equal(git(w.app, 'tag', '--list', 'before-update-*'), '', 'the mark is not needed any more');
  const s = readState(w.dataDir);
  assert.equal(s.busy, undefined);
  assert.equal(s.recovered.ok, true);
  assert.equal(recoverUpdate({ appDir: w.app, dataDir: w.dataDir, npm: w.npm }), null, 'only once');
});

test('an update cut off in the middle of bringing the new version in (a merge not finished): it is ended and put back', (t) => {
  const w = world(t);
  write(w.app, 'mine.txt', 'my own\n'); git(w.app, 'add', '-A'); git(w.app, 'commit', '-q', '-m', 'My own change');
  const before = git(w.app, 'rev-parse', 'HEAD');
  w.publish('page.txt', 'two\n');
  git(w.app, 'fetch', '-q', 'origin', 'main');
  execFileSync('git', ['merge', '--no-commit', '--no-ff', 'origin/main'], { cwd: w.app, env });
  assert.ok(fs.existsSync(path.join(w.app, '.git', 'MERGE_HEAD')));
  w.state({ busy: { kind: 'update', pid: gone(), before_commit: before } });

  assert.equal(recoverUpdate({ appDir: w.app, dataDir: w.dataDir, npm: w.npm }).ok, true);
  assert.equal(fs.existsSync(path.join(w.app, '.git', 'MERGE_HEAD')), false);
  assert.equal(git(w.app, 'rev-parse', 'HEAD'), before);
  assert.equal(read(w.app, 'mine.txt'), 'my own\n', 'their own change is kept');
  assert.deepEqual(w.npmRuns(), [], 'nothing to install: it had not got that far');
});

test('an update cut off before it changed anything: a lock git left behind is taken away, and that is all', (t) => {
  const w = world(t);
  const head = git(w.app, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(w.app, '.git', 'index.lock'), '');
  w.state({ busy: { kind: 'update', pid: gone() } });
  const done = recoverUpdate({ appDir: w.app, dataDir: w.dataDir, npm: w.npm });
  assert.match(done.message, /before it changed anything/);
  assert.equal(fs.existsSync(path.join(w.app, '.git', 'index.lock')), false);
  assert.equal(git(w.app, 'rev-parse', 'HEAD'), head);
  assert.equal(readBusy(w.dataDir), null);
});

test('going back cut off half way: the app stays on the update, as it was, and its notes are not touched', (t) => {
  const w = world(t);
  const before = git(w.app, 'rev-parse', 'HEAD');
  w.publish('page.txt', 'two\n');
  git(w.app, 'pull', '-q', 'origin', 'main');
  const after = git(w.app, 'rev-parse', 'HEAD');
  git(w.app, 'reset', '-q', '--hard', before); // the files had gone back when the power went
  write(w.dataDir, 'app.db', 'the notes now');
  write(w.dataDir, 'app.db.undo-ready', 'the notes from before the update');
  w.state({ busy: { kind: 'undo', pid: gone(), before_commit: before, after_commit: after, installing: true } });

  const done = recoverUpdate({ appDir: w.app, dataDir: w.dataDir, npm: w.npm });
  assert.equal(done.ok, true);
  assert.match(done.message, /kept on the update/);
  assert.equal(git(w.app, 'rev-parse', 'HEAD'), after);
  assert.equal(read(w.app, 'page.txt'), 'two\n');
  assert.equal(read(w.dataDir, 'app.db'), 'the notes now');
  assert.equal(fs.existsSync(path.join(w.dataDir, 'app.db.undo-ready')), false);
  assert.equal(w.npmRuns().length, 1);
});

test('going back cut off just before the notes from before the update were swapped in: the swap is finished', (t) => {
  const w = world(t);
  write(w.dataDir, 'app.db', 'the newer notes');
  write(w.dataDir, 'app.db-wal', 'their journal');
  write(w.dataDir, 'app.db.undo-ready', 'the notes from before the update');
  const head = git(w.app, 'rev-parse', 'HEAD');
  w.state({ busy: { kind: 'undo', stage: 'swap', pid: gone() }, last_undo: { restored_db: true } });

  const done = recoverUpdate({ appDir: w.app, dataDir: w.dataDir, npm: w.npm });
  assert.equal(done.ok, true);
  assert.equal(read(w.dataDir, 'app.db'), 'the notes from before the update');
  assert.equal(fs.existsSync(path.join(w.dataDir, 'app.db-wal')), false);
  assert.equal(fs.existsSync(path.join(w.dataDir, 'app.db.undo-ready')), false);
  assert.equal(git(w.app, 'rev-parse', 'HEAD'), head, 'the files are not touched');
  assert.ok(readState(w.dataDir).last_undo, 'the rest of what it knows is kept');
});

test('an update still under way in the app that runs it is left alone', (t) => {
  const w = world(t);
  w.publish('page.txt', 'two\n');
  const before = git(w.app, 'rev-parse', 'HEAD');
  w.state({ busy: { kind: 'update', pid: process.ppid, before_commit: before } }); // a process that is running
  git(w.app, 'pull', '-q', 'origin', 'main');
  assert.equal(recoverUpdate({ appDir: w.app, dataDir: w.dataDir, npm: w.npm }), null);
  assert.equal(read(w.app, 'page.txt'), 'two\n');
  assert.ok(readBusy(w.dataDir));
});

test('updating says it is under way while it runs, and says nothing once it has ended, well or not', async (t) => {
  const w = world(t);
  const db = openDatabase(w.dataDir);
  t.after(() => { try { db.close(); } catch { /* closed */ } });
  w.publish('package.json', '{"name":"x","dependencies":{"y":"1"}}\n');
  let restarted = 0;
  const updater = makeUpdater({ appDir: w.app, dataDir: w.dataDir, db, npm: w.npm, onRestart: () => { restarted++; } });
  updater.start();
  const progress = await wait(updater);
  assert.equal(progress.result.ok, true, progress.result.message);
  const during = JSON.parse(w.npmRuns()[0]).busy;
  assert.equal(during.kind, 'update');
  assert.equal(during.pid, process.pid);
  assert.equal(during.installing, true);
  assert.ok(during.before_commit && during.tag);
  assert.equal(readState(w.dataDir).busy, undefined);

  // Going back: under way while it runs, and nothing left once the swap is done.
  await new Promise((r) => setTimeout(r, 400));
  const undo = makeUpdater({ appDir: w.app, dataDir: w.dataDir, db, npm: w.npm, onRestart: (swap) => { swap?.(); } });
  undo.startUndo();
  const back = await wait(undo);
  assert.equal(back.result.ok, true, back.result.message);
  assert.equal(JSON.parse(w.npmRuns()[1]).busy.kind, 'undo');
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(readState(w.dataDir).busy, undefined);

  // An update that fails on the way: nothing is left to put back at the next start.
  const ended = makeUpdater({ appDir: w.app, dataDir: w.dataDir, db, npm: w.npm, gitPath: path.join(w.root, 'no-git'), onRestart: () => {} });
  ended.start();
  await wait(ended);
  assert.equal(readState(w.dataDir).busy, undefined);
});

test('Settings › Updates says what was put back', async (t) => {
  const w = world(t);
  w.state({ busy: { kind: 'update', pid: gone() } });
  recoverUpdate({ appDir: w.app, dataDir: w.dataDir, npm: w.npm });
  const status = await updateStatus({ appDir: w.app, dataDir: w.dataDir, canRestart: true });
  assert.equal(status.recovered.ok, true);
  assert.match(status.recovered.message, /cut off/);
});

test('the app puts back a cut-off update before it opens the notes, and so does the Mac icon', () => {
  const server = fs.readFileSync(new URL('../../server.js', import.meta.url), 'utf8');
  const main = server.slice(server.indexOf('if (process.argv[1] && path.resolve(process.argv[1])'));
  assert.ok(main.indexOf('recoverUpdate(') > 0 && main.indexOf('recoverUpdate(') < main.indexOf('await startServer('));
  const icon = fs.readFileSync(new URL('../../scripts/desktop-server.js', import.meta.url), 'utf8');
  assert.match(icon, /recoverUpdate\(/);
  const own = fs.readFileSync(new URL('../../update-recover.js', import.meta.url), 'utf8');
  assert.deepEqual([...own.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]).filter((from) => !from.startsWith('node:')), [], 'only Node’s own modules');
});

test('recovery keeps the database and its WAL under the same backup name', (t) => {
  const w = world(t);
  const kept = 'before-undo-test.db';
  write(w.dataDir, 'backups/' + kept, 'early');
  write(w.dataDir, 'app.db', 'late');
  write(w.dataDir, 'app.db-wal', 'last writes');
  write(w.dataDir, 'app.db.undo-ready', 'original');
  w.state({ busy: { kind: 'undo', stage: 'swap' }, last_undo: { kept, restored_db: true } });
  recoverUpdate({ appDir: w.app, dataDir: w.dataDir });
  const name = readState(w.dataDir).last_undo.kept;
  assert.equal(read(w.dataDir, 'backups/' + name), 'late');
  assert.equal(read(w.dataDir, 'backups/' + name + '-wal'), 'last writes');
  assert.equal(read(w.dataDir, 'app.db'), 'original');
});

async function startOnce(root, dataDir, port = 0, agent = 'test') {
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true,
    env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), UPDATE_CHECK: 'off', READ_CALENDARS: 'off',
      SOVRAN_AGENT: agent, SOVRAN_LAUNCHER: '', RESTART_WAIT: '' } });
  let output = '';
  const timer = setTimeout(() => child.kill(), 15_000);
  child.stderr.on('data', (s) => { output += s; });
  child.stdout.on('data', (s) => { output += s; if (output.includes('Listening on')) child.kill(); });
  const code = await new Promise((resolve) => child.on('close', resolve));
  clearTimeout(timer);
  return { code, output };
}

test('recovery restarts before opening the notes, then the restored server starts once', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'two-starts-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const here = path.resolve(import.meta.dirname, '../..');
  for (const name of fs.readdirSync(here).filter((n) => n.endsWith('.js')).concat(
    'schema.sql', 'package.json', 'scripts', 'phone/seal.js', 'cloud/library-save/sealing.js', 'public')) {
    fs.cpSync(path.join(here, name), path.join(root, name), { recursive: true });
  }
  fs.symlinkSync(path.join(here, 'node_modules'), path.join(root, 'node_modules'), 'junction');
  git(root, 'init', '-q');
  git(root, 'add', 'db.js');
  git(root, 'commit', '-qm', 'Earlier version');
  const data = path.join(root, 'data');
  write(data, 'update.json', JSON.stringify({ busy: { kind: 'update', pid: gone(), before_commit: git(root, 'rev-parse', 'HEAD') } }));
  const original = read(root, 'db.js');
  write(root, 'db.js', original.replace(/SCHEMA_VERSION = (\d+)/, (_, n) => 'SCHEMA_VERSION = ' + (+n + 1)));
  const first = await startOnce(root, data);
  assert.equal(first.code, 75, first.output);
  // Git for Windows may write the file back with Windows line ends: the words are what must match.
  const lines = (text) => text.replaceAll('\r\n', '\n');
  assert.equal(lines(read(root, 'db.js')), lines(original));
  assert.equal(readBusy(data), null);
  assert.ok(!fs.existsSync(path.join(data, 'app.db')));
  assert.match((await startOnce(root, data)).output, /Listening on/);
  openDatabase(data).close();
});

test('an occupied address leaves even a confirmed move alone', async (t) => {
  const { createServer } = await import('node:http');
  const other = createServer((req, res) => res.end());
  await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));
  t.after(() => other.close());
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'busy-port-'));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  const pending = path.join(data, 'move-pending');
  fs.mkdirSync(pending);
  openDatabase(pending).close();
  write(pending, 'confirmed', 'yes');
  const result = await startOnce(path.resolve(import.meta.dirname, '../..'), data, other.address().port, '');
  assert.deepEqual(fs.readdirSync(data), ['move-pending']);
  assert.ok(fs.existsSync(path.join(pending, 'app.db')));
  assert.equal(result.code, 1);
  assert.match(result.output, /address is already in use/);
});
