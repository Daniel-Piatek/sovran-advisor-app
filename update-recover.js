// An update, or a going back, that was cut off half way (2026-12-04, the owner's wish): the computer switched off, the app
// was stopped, or the power went. While one runs, app-update.js keeps a `busy` entry in data/update.json saying where it
// was; it is taken away the moment it ends, well or not. A `busy` entry found when the app starts means it was cut off,
// and this puts things back by itself before the app opens the notes:
//   - an update: the files go back to the version before (git reset to the mark), and what it needs is installed again if
//     the update had started installing; the notes were never touched (the new version only opens them after a restart).
//   - a going back still under way: the files go back to the update, as they were; the notes are as they were.
//   - a going back that had finished but not yet swapped the notes from before the update in: the swap is done now.
// It runs at the start of server.js and when the Mac's icon is clicked (scripts/desktop-server.js), so it uses only Node's
// own modules: it must work even when the app's other files are half way between two versions.
// What it did is kept as `recovered` in data/update.json, and Settings › Updates says it in plain words.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const GIT_PLACES = ['git', '/usr/bin/git', '/opt/homebrew/bin/git', '/usr/local/bin/git', 'C:\\Program Files\\Git\\cmd\\git.exe'];
const LOCK_STALE_MS = 15 * 60_000;

const stateFile = (dataDir) => path.join(dataDir, 'update.json');
export function readBusy(dataDir) {
  try { return JSON.parse(fs.readFileSync(stateFile(dataDir), 'utf8')).busy ?? null; } catch { return null; }
}
function writeState(dataDir, change) {
  let state = {};
  try { state = JSON.parse(fs.readFileSync(stateFile(dataDir), 'utf8')); } catch { /* none yet */ }
  const next = { ...state, ...change };
  for (const [key, value] of Object.entries(next)) if (value === null) delete next[key];
  fs.writeFileSync(stateFile(dataDir), JSON.stringify(next, null, 2));
}

function findGit() {
  for (const place of GIT_PLACES) {
    const done = spawnSync(place, ['--version'], { timeout: 15_000, windowsHide: true });
    if (done.status === 0) return place;
  }
  return null;
}

function npmInstall(appDir, npm) {
  const win = process.platform === 'win32';
  const beside = path.join(path.dirname(process.execPath), win ? 'npm.cmd' : 'npm');
  const found = fs.existsSync(beside) ? beside : (win ? 'npm.cmd' : 'npm');
  const { command, shell, before = [] } = npm ?? { command: win ? `"${found}"` : found, shell: win };
  const env = { ...process.env, PATH: [path.dirname(process.execPath), process.env.PATH].filter(Boolean).join(path.delimiter) };
  const done = spawnSync(command, [...before, 'install', '--omit=dev', '--no-audit', '--no-fund'], { cwd: appDir, env, shell, timeout: 15 * 60_000, windowsHide: true, encoding: 'utf8' });
  return done.status === 0;
}

// Puts the app's files at a commit: an unfinished merge is ended, a lock git left behind is taken away (nothing else runs
// git in this folder while the app is starting), then the files are set to that commit. → true when done.
function filesAt(appDir, gitPath, commit) {
  const g = (...args) => spawnSync(gitPath, ['-C', appDir, ...args], { encoding: 'utf8', timeout: 120_000, windowsHide: true });
  const gitDir = path.join(appDir, '.git');
  fs.rmSync(path.join(gitDir, 'index.lock'), { force: true });
  if (fs.existsSync(path.join(gitDir, 'MERGE_HEAD'))) g('merge', '--abort');
  const head = g('rev-parse', 'HEAD').stdout?.trim();
  const dirty = g('status', '--porcelain', '--untracked-files=no').stdout?.trim();
  if (head === commit && !dirty) return true;
  return g('reset', '--hard', '-q', commit).status === 0;
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (err) { return err.code === 'EPERM'; } };

// One at a time: the icon and the app itself may both start at once.
function takeLock(dataDir) {
  const file = path.join(dataDir, 'update-recover.lock');
  try {
    if (Date.now() - fs.statSync(file).mtimeMs > LOCK_STALE_MS) fs.rmSync(file, { force: true });
  } catch { /* no lock */ }
  try { fs.closeSync(fs.openSync(file, 'wx')); } catch { return null; }
  return () => fs.rmSync(file, { force: true });
}

// The server has closed SQLite. Replace the early snapshot with the last saved work.
// If interrupted, the ready file remains until all three names have moved.
export function finishUndo(dataDir, kept) {
  const ready = path.join(dataDir, 'app.db.undo-ready');
  if (!fs.existsSync(ready)) return;
  const file = path.join(dataDir, 'app.db');
  const dir = path.join(dataDir, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, path.basename(kept));
  fs.rmSync(target.replace(/\.db$/, '.check.json'), { force: true });
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(file + suffix)) fs.renameSync(file + suffix, target + suffix);
  }
  fs.renameSync(ready, file);
}

// → null when nothing was cut off (or another start is already putting it back); else { ok, kind, message }.
export function recoverUpdate({ appDir, dataDir, gitPath, npm } = {}) {
  const busy = readBusy(dataDir);
  if (!busy) return null;
  if (busy.pid && busy.pid !== process.pid && alive(busy.pid)) return null; // still under way, in the app that runs it
  const release = takeLock(dataDir);
  if (!release) return null;
  try {
    const at = new Date().toISOString();
    const done = (ok, message) => {
      writeState(dataDir, { busy: null, recovered: { at, kind: busy.kind, ok, message } });
      return { ok, kind: busy.kind, message };
    };

    // Going back had finished; only the notes from before the update were still to be put in place.
    if (busy.kind === 'undo' && busy.stage === 'swap') {
      let last_undo = {};
      try { last_undo = JSON.parse(fs.readFileSync(stateFile(dataDir), 'utf8')).last_undo ?? {}; } catch { /* no record: the copy gets a fresh name */ }
      const kept = last_undo.kept ?? `before-undo-${Date.now()}.db`;
      if (!last_undo.kept) writeState(dataDir, { last_undo: { ...last_undo, kept } });
      finishUndo(dataDir, kept);
      return done(true, 'Going back to the version before was cut off just before the end. It has now been finished: your notes are as they were just before the update, and what you wrote since is kept in a copy in your backups folder.');
    }

    const git = gitPath ?? findGit();
    // Cut off before anything in the app's files was changed: there is nothing to put back.
    const target = busy.kind === 'undo' ? busy.after_commit : busy.before_commit;
    if (!target) {
      fs.rmSync(path.join(appDir, '.git', 'index.lock'), { force: true }); // a lock git may have left, saving your own changes
      return done(true, 'An update was cut off before it changed anything. The app is as it was.');
    }
    if (!git) return done(false, 'An update was cut off half way, and git could not be found to put the app back. Your notes are safe. Ask Claude or Codex to "put Sovran Central back after an update that was cut off".');

    if (busy.kind === 'undo') fs.rmSync(path.join(dataDir, 'app.db.undo-ready'), { force: true });
    const filesOk = filesAt(appDir, git, target);
    const needsOk = !filesOk || !busy.installing || npmInstall(appDir, npm);
    if (busy.kind === 'update' && filesOk && busy.tag) spawnSync(git, ['-C', appDir, 'tag', '-d', busy.tag], { timeout: 30_000, windowsHide: true });
    if (!filesOk || !needsOk) {
      writeState(dataDir, { stuck: { at, kind: busy.kind, before_tag: busy.tag ?? busy.before_tag ?? null, before_commit: busy.before_commit ?? null, after_commit: busy.after_commit ?? null } });
      return done(false, 'An update was cut off half way and could not be put back fully by itself, so the app may not open. Your notes are safe. Ask Claude or Codex to "put Sovran Central back after an update that was cut off".');
    }
    return { restart: true, ...done(true, busy.kind === 'undo'
      ? 'Going back to the version before was cut off half way, so the app was kept on the update, as it was. Your notes were not changed. You can try going back again.'
      : 'An update was cut off half way, so the app was put back as it was before. Your notes were not changed. You can try the update again.') };
  } finally {
    release();
  }
}

// By hand, from the app's folder, with the app stopped (INSTALL.md, "If the computer switched off during an update"):
//   node update-recover.js            prints what it did, or that nothing was cut off
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const appDir = path.dirname(fileURLToPath(import.meta.url));
  const done = recoverUpdate({ appDir, dataDir: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(appDir, 'data') });
  console.log(done ? done.message : 'Nothing to put back: no update was cut off.');
  process.exitCode = done && !done.ok ? 1 : 0;
}
