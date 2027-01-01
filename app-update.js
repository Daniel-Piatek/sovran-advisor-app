// Updating from inside the app (Settings › Updates): look for a newer version, bring it in with one press, and go back to
// the version before. The same steps as INSTALL.md "updating it", done by the app itself:
//   1. a whole copy of the database (data/backups/before-update-<time>.db, checked like the daily copy),
//   2. the owner's own changes to the app's files saved as a step of their own (CUSTOMISING.md),
//   3. a mark (git tag before-update-<day>) to come back to,
//   4. the new version, merged with git (a clash: everything is put back as it was, and Claude Code takes over),
//   5. what the new version needs (npm install), only when that changed,
//   6. a trial start of the new version on a copy of the database, with every background job off (scripts/trial-start.js):
//      only when it opens the copy and shows its page does the update count as done; otherwise the files and what they
//      need go back to the mark by themselves, and the app stays as it was (2026-12-02),
//   7. a restart, after which the new version moves the database forward itself (db.js keeps its own copy too).
// Going back: the files return to the mark, with what they need, and the version before must pass the same trial start
// on the database it will use; if anything fails on the way, the app stays on the update, as it was. When the update moved
// the database forward, the copy from step 1 comes back too (swapped in whole, once the app has let go of it) and the
// database as it is now is kept beside it (data/backups/before-undo-<time>.db). An older version never opens a newer
// database (db.js NewerDatabaseError).
// What it knows is kept in data/update.json: the last look (checked_at, behind, news) and the last update.
// Nothing here ever touches data/ except data/backups/ and data/update.json.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { execFile } from 'node:child_process';
import { FIRST_RECORDED_STEP, unverifiedStep } from './db.js';
import { finishUndo } from './update-recover.js';
import { checkBackup, rowCounts, backupsDir } from './backup.js';

export const REMOTE = 'origin';
export const REPO_URL = 'https://github.com/Daniel-Piatek/sovran-advisor-app.git';
export const BRANCH = 'main';
export const UPDATE_LINE = 'Update Sovran Central by following https://github.com/Daniel-Piatek/sovran-advisor-app/blob/main/INSTALL.md';
export const UNDO_LINE = 'Undo the last Sovran Central update';
export const CHECK_EVERY_MS = 60 * 60 * 1000; // the hourly look (the owner, 2027-01-01: more often than the daily look of 2026-11-14): it only looks, never installs
const KEEP_COPIES = 3; // before-update and before-undo copies kept, newest first

export const STEPS = [
  ['backup', 'A whole copy of your notes and settings'],
  ['own', 'Your own changes to the app, kept'],
  ['mark', 'A mark to come back to'],
  ['bring', 'The new version'],
  ['install', 'What the new version needs'],
  ['trial', 'Checking the new version starts'],
  ['restart', 'Starting it again'],
];

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const day = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fail = (kind, message, extra = {}) => Object.assign(new Error(message), { kind, ...extra });

const stateFile = (dataDir) => path.join(dataDir, 'update.json');
export function readState(dataDir) {
  try { return JSON.parse(fs.readFileSync(stateFile(dataDir), 'utf8')); } catch { return {}; }
}
function writeState(dataDir, change) {
  const next = { ...readState(dataDir), ...change };
  for (const [key, value] of Object.entries(next)) if (value === null) delete next[key];
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(stateFile(dataDir), JSON.stringify(next, null, 2));
  return next;
}

// Runs a program and answers { code, stdout, stderr }; never throws for a non-zero exit.
export function run(command, args, { cwd, env = process.env, timeout = 120_000, shell = false } = {}) {
  return new Promise((resolve) => {
    execFile(command, args, { cwd, env, timeout, shell, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') || (err && typeof err.code !== 'number' ? err.message : '') });
    });
  });
}

// git: on the PATH, else where a Mac keeps it (the Dock starts the app without a Terminal's PATH).
const GIT_PLACES = ['git', '/usr/bin/git', '/opt/homebrew/bin/git', '/usr/local/bin/git', 'C:\\Program Files\\Git\\cmd\\git.exe'];
let foundGit = null;
export async function findGit() {
  if (foundGit) return foundGit;
  for (const place of GIT_PLACES) {
    if ((await run(place, ['--version'], { timeout: 15_000 })).code === 0) return (foundGit = place);
  }
  return null;
}

// npm: next to the Node.js that runs the app (where its installer puts it), else on the PATH. On Windows npm is a .cmd,
// which Node starts only through the shell; the words given to it are fixed here, never typed by anyone.
export function npmCommand() {
  const win = process.platform === 'win32';
  const beside = path.join(path.dirname(process.execPath), win ? 'npm.cmd' : 'npm');
  const command = fs.existsSync(beside) ? beside : (win ? 'npm.cmd' : 'npm');
  return { command: win ? `"${command}"` : command, shell: win }; // through the shell, a folder with a space needs quotes
}

// The schema number a version of db.js says (export const SCHEMA_VERSION = N).
export const schemaOf = (text) => Number(String(text).match(/export const SCHEMA_VERSION = (\d+)/)?.[1] ?? 0);

// Makes a git runner for the app's folder. A name for its own commits only when the folder has none.
async function gitIn(appDir, gitPath) {
  const git = gitPath ?? await findGit();
  if (!git) throw fail('no_git', 'git is not on this computer, so the app cannot update itself.');
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_MERGE_AUTOEDIT: 'no', LC_ALL: 'C' };
  const g = (args, opts = {}) => run(git, args, { cwd: appDir, env, ...opts });
  const named = (await g(['config', 'user.name'])).stdout.trim();
  g.commit = (args) => g([...(named ? [] : ['-c', 'user.name=Sovran Advisor', '-c', 'user.email=sovran@localhost']), ...args]);
  return g;
}

// Can this copy update itself? It must be a git copy of its own (installed with git clone), on main, with a remote.
export async function whereAmI({ appDir, gitPath }) {
  let g;
  try { g = await gitIn(appDir, gitPath); } catch (err) { return { can: false, why: err.kind, message: err.message }; }
  const top = await g(['rev-parse', '--show-toplevel']);
  const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b); // C: or c:
  // realpathSync.native: on Windows a folder can be named the short way too (C:\Users\RUNNER~1\…); only the native
  // one gives the same long name git does, so the same folder is not taken for a copy without git (Windows test, Dec 2026).
  if (top.code !== 0 || !same(fs.realpathSync.native(top.stdout.trim()), fs.realpathSync.native(appDir))) {
    // A copy from a zip (no .git of its own): it can still update, by becoming a git copy first (adoptZipCopy).
    const zip = !fs.existsSync(path.join(appDir, '.git')) && fs.existsSync(path.join(appDir, 'app-update.js')) && fs.existsSync(path.join(appDir, '.gitignore'));
    return { can: false, why: 'no_git_copy', zip, message: 'This copy was installed without git (from a zip), so it cannot update itself.' };
  }
  const branch = (await g(['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim();
  if (branch !== BRANCH) return { can: false, why: 'other_branch', message: `This copy is on its own branch (${branch}), so it does not update itself.` };
  const remote = await g(['remote', 'get-url', REMOTE]);
  if (remote.code !== 0) return { can: false, why: 'no_remote', message: 'This copy does not know where new versions come from.' };
  return { can: true, g };
}

// A copy installed from a zip becomes a git copy of its own, in place, without changing any of its files (2026-11-18: a
// student's zip copy sent her to Codex, which ran in the cloud and never found it). It is given a .git folder, the
// versions from GitHub, and the version its files came from: the one they match exactly, else the nearest one, so that
// whatever differs is the owner's own change and is kept as such by the update. data/ and the app's packages stay out.
// If anything fails on the way, the .git folder it made is taken away again, so the copy is as it was.
export async function adoptZipCopy({ appDir, gitPath, remoteUrl = REPO_URL }) {
  const where = await whereAmI({ appDir, gitPath });
  if (where.can) return where;
  if (!where.zip) throw fail(where.why, where.message);
  const g = await gitIn(appDir, gitPath);
  const dotGit = path.join(appDir, '.git');
  try {
    const steps = [['init', '-q'], ['symbolic-ref', 'HEAD', `refs/heads/${BRANCH}`], ['config', 'core.fileMode', 'false'], ['remote', 'add', REMOTE, remoteUrl]];
    for (const args of steps) if ((await g(args)).code !== 0) throw fail('adopt', 'This copy could not be made ready to update itself. Nothing was changed.');
    fs.mkdirSync(path.join(dotGit, 'info'), { recursive: true });
    fs.writeFileSync(path.join(dotGit, 'info', 'exclude'), 'data/\nnode_modules/\nbuild/\nMY-CHANGES.md\n');
    const fetched = await g(['fetch', '--quiet', REMOTE, BRANCH], { timeout: 180_000 });
    if (fetched.code !== 0) throw fail('offline', 'The newest version could not be reached. Is this computer online? Nothing was changed.', { detail: fetched.stderr.trim() });
    await g(['add', '-A']);
    const tree = (await g(['write-tree'])).stdout.trim();
    const versions = (await g(['log', '--first-parent', '--format=%H %T', '-n', '500', `${REMOTE}/${BRANCH}`])).stdout.trim().split('\n')
      .map((line) => line.split(' ')).filter(([commit, t]) => commit && t);
    let base = versions.find(([, t]) => t === tree)?.[0];
    if (!base) {
      // The nearest: the fewest lines apart. On a tie the older one, so a newer version is never taken as there already.
      let fewest = Infinity;
      for (const [commit] of versions) {
        const differ = (await g(['diff', '--numstat', tree, commit])).stdout.split('\n').filter(Boolean)
          .reduce((sum, line) => { const [added, gone] = line.split('\t'); return sum + (Number(added) || 1) + (Number(gone) || 0); }, 0);
        if (differ <= fewest) { fewest = differ; base = commit; }
      }
    }
    if (!base) throw fail('adopt', 'The version this copy came from could not be found. Nothing was changed.');
    if ((await g(['update-ref', `refs/heads/${BRANCH}`, base])).code !== 0 || (await g(['reset', '-q'])).code !== 0) {
      throw fail('adopt', 'This copy could not be made ready to update itself. Nothing was changed.');
    }
    const now = await whereAmI({ appDir, gitPath });
    if (!now.can) throw fail(now.why, now.message);
    return now;
  } catch (err) {
    fs.rmSync(dotGit, { recursive: true, force: true });
    throw err;
  }
}

// A git copy ready to update: a zip copy is made one first.
async function readyCopy({ appDir, gitPath, remoteUrl }) {
  const where = await whereAmI({ appDir, gitPath });
  if (where.can) return where;
  if (where.zip) return adoptZipCopy({ appDir, gitPath, remoteUrl });
  throw fail(where.why, where.message);
}

// Looks for a newer version: { checked_at, behind, news: [what is new, newest first], db_upgrade }.
export async function checkForUpdate({ appDir, dataDir, gitPath, remoteUrl }) {
  const { g } = await readyCopy({ appDir, gitPath, remoteUrl });
  const fetched = await g(['fetch', '--quiet', REMOTE, BRANCH], { timeout: 90_000 });
  if (fetched.code !== 0) throw fail('offline', 'The newest version could not be reached. Is this computer online?', { detail: fetched.stderr.trim() });
  const upstream = `${REMOTE}/${BRANCH}`;
  const behind = Number((await g(['rev-list', '--count', `HEAD..${upstream}`])).stdout.trim() || 0);
  const news = behind ? (await g(['log', '--no-merges', '--format=%s', '-n', '30', `HEAD..${upstream}`])).stdout.split('\n')
    .map((line) => line.replace(/\s*\(#\d+\)\s*$/, '').trim()).filter(Boolean) : [];
  const schemaNow = schemaOf((await g(['show', 'HEAD:db.js'])).stdout);
  const schemaNew = behind ? schemaOf((await g(['show', `${upstream}:db.js`])).stdout) : schemaNow;
  const check = { checked_at: new Date().toISOString(), behind, news, db_upgrade: schemaNew > schemaNow };
  writeState(dataDir, { check });
  return check;
}

// What Settings › Updates shows.
export async function updateStatus({ appDir, dataDir, gitPath, canRestart }) {
  const where = await whereAmI({ appDir, gitPath });
  const state = readState(dataDir);
  let last = state.last_update ?? null;
  let undo = null;
  if (where.can && last) {
    const head = (await where.g(['rev-parse', 'HEAD'])).stdout.trim();
    undo = head === last.after_commit ? { can: true, db: last.schema_after !== last.schema_before, since: last.at } : { can: false };
    last = { at: last.at, news: last.news ?? [] };
  }
  const able = where.can || Boolean(where.zip); // a zip copy becomes a git copy at its first look or update
  return {
    can: able && Boolean(canRestart),
    ...(where.zip ? { zip: true } : {}),
    ...(!able ? { why: where.why, message: where.message } : !canRestart ? { why: 'no_restart', message: 'This copy was not started from its icon, so it cannot restart itself after an update.' } : {}),
    update_line: UPDATE_LINE, undo_line: UNDO_LINE,
    check: state.check ?? null, last, undo,
    ...(state.stuck ? { stuck: state.stuck } : {}),
    ...(state.recovered ? { recovered: state.recovered } : {}), // an update or going back cut off, and put back at the next start (update-recover.js) // an update or going back that could not put things back fully
  };
}

function keepNewest(dataDir, prefix) {
  const dir = backupsDir(dataDir);
  const copies = fs.readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith('.db')).sort().reverse();
  const protectedCopy = readState(dataDir).last_update?.backup;
  for (const old of copies.slice(KEEP_COPIES)) {
    if (old === protectedCopy) continue;
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(path.join(dir, old + suffix), { force: true });
    fs.rmSync(path.join(dir, old.replace(/\.db$/, '.check.json')), { force: true });
  }
}

// A whole copy of the database, checked against the app's own counts. Answers its file.
export function copyDatabase(db, dataDir, prefix, prune = true) {
  const dir = backupsDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${prefix}${stamp()}.db`);
  db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
  const check = checkBackup(file, rowCounts(db));
  if (!check.ok) throw fail('backup', `The copy of your notes did not check out (${check.problem}). Nothing was changed.`);
  if (prune) keepNewest(dataDir, prefix);
  return file;
}

// Did what the app needs (its packages) change between two versions?
async function needsInstall(g, from, to) {
  return (await g(['diff', '--quiet', from, to, '--', 'package.json', 'package-lock.json', 'scripts/vendor.js'])).code !== 0;
}

async function npmInstall(appDir, npm) {
  const { command, shell, before = [] } = npm ?? npmCommand(); // before: tests run a stand-in script
  const env = { ...process.env, PATH: [path.dirname(process.execPath), process.env.PATH].filter(Boolean).join(path.delimiter) };
  const done = await run(command, [...before, 'install', '--omit=dev', '--no-audit', '--no-fund'], { cwd: appDir, env, shell, timeout: 15 * 60_000 });
  if (done.code !== 0) throw fail('install', 'What the new version needs could not be installed.', { detail: (done.stderr || done.stdout).trim().split('\n').slice(-5).join('\n') });
}

// A trial start of the version now in appDir (its scripts/trial-start.js) on a copy of dbFile, in a folder of its own that
// is thrown away after. → { ok: true, schema } | { ok: true, skipped: true } (a version without a trial start: one from
// before 2 Dec 2026) | { ok: false, problem }
export async function trialStart({ appDir, dbFile, timeout = 120_000 }) {
  const script = path.join(appDir, 'scripts', 'trial-start.js');
  if (!fs.existsSync(script)) return { ok: true, skipped: true };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sovran-trial-'));
  try {
    fs.copyFileSync(dbFile, path.join(dir, 'app.db'));
    const env = { ...process.env, PATH: [path.dirname(process.execPath), process.env.PATH].filter(Boolean).join(path.delimiter) };
    for (const name of ['PORT', 'DATA_DIR', 'SOVRAN_AGENT', 'RESTART_WAIT', 'HOSTS']) delete env[name];
    const done = await run(process.execPath, [script, dir], { cwd: appDir, env, timeout });
    let answer = null;
    const line = done.stdout.trim().split('\n').reverse().find((l) => l.trim().startsWith('{'));
    try { answer = JSON.parse(line); } catch { /* no answer: it fell over before it could say */ }
    if (done.code === 0 && answer?.ok === true) return { ok: true, schema: answer.schema };
    const said = answer?.problem || (done.stderr || done.stdout).trim().split('\n').slice(-5).join('\n');
    return { ok: false, problem: said || 'It did not start.' };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// The schema number a database file says it has (read only). → number, or -1 when it can't be read.
export function schemaOfFile(file) {
  try {
    const db = new DatabaseSync(file, { readOnly: true });
    try { return db.prepare('PRAGMA user_version').get().user_version; } finally { db.close(); }
  } catch { return -1; }
}

// Puts the app's files back at a version and, when they need it, what that version needs. → '' when done, else what failed.
async function putBack(g, appDir, npm, commit, needs) {
  if ((await g(['reset', '--hard', '-q', commit])).code !== 0) return 'The app’s files could not be put back.';
  if (needs) {
    try { await npmInstall(appDir, npm); } catch (err) { return ['What the app needs could not be installed again.', err.detail].filter(Boolean).join('\n'); }
  }
  return '';
}

const STUCK = 'The update could not finish, and the app could not be put back fully by itself, so it may not open. Your notes are safe: a whole copy was made first.';

// One update at a time. progress: { steps: [{ id, label, state: waiting|doing|done|skipped|failed }], result }.
export function makeUpdater({ appDir, dataDir, db, gitPath, npm, onRestart, remoteUrl }) {
  let progress = null;
  const set = (id, state) => { const step = progress.steps.find((s) => s.id === id); if (step) step.state = state; };
  const begin = (steps) => { progress = { running: true, steps: steps.map(([id, label]) => ({ id, label, state: 'waiting' })), result: null }; };
  const finish = (result) => { progress.running = false; progress.result = result; };

  async function update() {
    let g;
    let tag = null;
    let before = null;
    let current = null;
    const doing = (id) => { current = id; set(id, 'doing'); };
    try {
      doing('backup');
      let where = await whereAmI({ appDir, gitPath });
      // From here until it ends, data/update.json says an update is under way: if it is cut off (the computer switches
      // off), update-recover.js puts things back at the next start.
      writeState(dataDir, { busy: { kind: 'update', pid: process.pid, at: new Date().toISOString() } });
      if (!where.can && !where.zip) throw fail(where.why, where.message);
      const backup = copyDatabase(db, dataDir, 'before-update-', false);
      set('backup', 'done');

      doing('own');
      if (!where.can) where = await adoptZipCopy({ appDir, gitPath, remoteUrl }); // a zip copy: a git copy first
      g = where.g;
      const changed = (await g(['status', '--porcelain'])).stdout.trim();
      if (changed) {
        await g(['add', '-A', '--', '.', ':!MY-CHANGES.md']);
        const saved = await g.commit(['commit', '-q', '-m', `My own changes before the update of ${day()}`]);
        if (saved.code !== 0 && (await g(['status', '--porcelain'])).stdout.trim()) throw fail('own', 'Your own changes to the app could not be saved first. Nothing was changed.', { detail: saved.stderr.trim() });
        set('own', 'done');
      } else set('own', 'skipped');

      doing('mark');
      before = (await g(['rev-parse', 'HEAD'])).stdout.trim();
      const schemaBefore = schemaOf((await g(['show', 'HEAD:db.js'])).stdout);
      const tags = new Set((await g(['tag', '--list', `before-update-${day()}*`])).stdout.split('\n').map((t) => t.trim()));
      tag = `before-update-${day()}`;
      for (let n = 2; tags.has(tag); n++) tag = `before-update-${day()}-${n}`;
      if ((await g(['tag', tag])).code !== 0) { tag = null; throw fail('mark', 'A mark to come back to could not be made. Nothing was changed.'); }
      writeState(dataDir, { busy: { kind: 'update', pid: process.pid, at: new Date().toISOString(), before_commit: before, tag } });
      set('mark', 'done');

      doing('bring');
      const fetched = await g(['fetch', '--quiet', REMOTE, BRANCH], { timeout: 90_000 });
      if (fetched.code !== 0) throw fail('offline', 'The newest version could not be reached. Is this computer online? Nothing was changed.');
      let upstream = `${REMOTE}/${BRANCH}`;
      if (db.prepare('PRAGMA user_version').get().user_version >= FIRST_RECORDED_STEP) {
        // Merge exactly the commit we checked, even if another fetch moves origin/main.
        const commit = await g(['rev-parse', '--verify', upstream]);
        if (commit.code !== 0) throw fail('problem', 'Could not read the new version.');
        upstream = commit.stdout.trim();
        const file = await g(['show', `${upstream}:db-steps.json`]);
        if (file.code !== 0) {
          // A version from before the list existed is fine. A failed read is different.
          const entry = await g(['ls-tree', '--name-only', upstream, '--', 'db-steps.json']);
          if (entry.code !== 0 || entry.stdout) throw fail('problem', 'Could not read the database steps.');
        } else {
          const step = unverifiedStep(db, JSON.parse(file.stdout));
          if (step) throw fail('database_step', 'The update stopped before it changed anything, and you can keep using your app as it is.', { step });
        }
      }
      const news = (await g(['log', '--no-merges', '--format=%s', '-n', '30', `HEAD..${upstream}`])).stdout.split('\n')
        .map((line) => line.replace(/\s*\(#\d+\)\s*$/, '').trim()).filter(Boolean);
      if (!news.length && Number((await g(['rev-list', '--count', `HEAD..${upstream}`])).stdout.trim() || 0) === 0) {
        fs.rmSync(backup, { force: true });
        fs.rmSync(backup.replace(/\.db$/, '.check.json'), { force: true });
        await g(['tag', '-d', tag]); tag = null;
        for (const s of progress.steps) if (s.state === 'waiting') s.state = 'skipped';
        set('bring', 'done');
        writeState(dataDir, { busy: null, check: { checked_at: new Date().toISOString(), behind: 0, news: [], db_upgrade: false } });
        return finish({ ok: true, kind: 'up_to_date', message: 'You already have the newest version.' });
      }
      const merged = await g.commit(['merge', '--no-edit', upstream]);
      if (merged.code !== 0) {
        const files = (await g(['diff', '--name-only', '--diff-filter=U'])).stdout.split('\n').map((f) => f.trim()).filter(Boolean);
        await g(['merge', '--abort']);
        throw fail('clash', 'The new version changes the same lines as a change you made to the app yourself, so it stopped and put everything back as it was.', { files });
      }
      const after = (await g(['rev-parse', 'HEAD'])).stdout.trim();
      set('bring', 'done');

      doing('install');
      const needs = await needsInstall(g, before, after);
      if (needs) {
        writeState(dataDir, { busy: { ...readState(dataDir).busy, installing: true } });
        try { await npmInstall(appDir, npm); } catch (err) {
          const left = await putBack(g, appDir, npm, before, true);
          if (left) throw fail('stuck', STUCK, { keepMark: true, detail: [err.detail, left].filter(Boolean).join('\n'), before, after });
          throw err;
        }
        set('install', 'done');
      } else set('install', 'skipped');

      // The new version must really start, on a copy of the notes, before this counts as done.
      doing('trial');
      const trial = await trialStart({ appDir, dbFile: backup });
      if (!trial.ok) {
        const left = await putBack(g, appDir, npm, before, needs);
        if (left) throw fail('stuck', STUCK, { keepMark: true, detail: [trial.problem, left].filter(Boolean).join('\n'), before, after });
        throw fail('trial', 'The new version did not start on a copy of your notes, so it was taken out again. The app is as it was before, and nothing you wrote was changed.', { detail: trial.problem });
      }
      set('trial', trial.skipped ? 'skipped' : 'done');

      doing('restart');
      const schemaAfter = schemaOf((await g(['show', 'HEAD:db.js'])).stdout);
      writeState(dataDir, {
        check: { checked_at: new Date().toISOString(), behind: 0, news: [], db_upgrade: false },
        stuck: null, busy: null, recovered: null,
        last_update: { at: new Date().toISOString(), before_tag: tag, before_commit: before, after_commit: after, backup: path.basename(backup), schema_before: schemaBefore, schema_after: schemaAfter, news },
      });
      set('restart', 'done');
      finish({ ok: true, kind: 'updated', restarting: true, message: trial.skipped ? 'Updated. The app is starting again.' : 'Updated, and the new version started on a copy of your notes. The app is starting again.' });
      setTimeout(() => onRestart(), 300);
    } catch (err) {
      if (current) set(current, 'failed');
      writeState(dataDir, { busy: null }); // it ended: anything left is said below, never put back again at the next start
      if (err.keepMark) {
        // Not all put back: the mark stays, and data/update.json says where things stand, for Claude, Codex or a person.
        writeState(dataDir, { stuck: { at: new Date().toISOString(), kind: 'update', before_tag: tag, before_commit: err.before, after_commit: err.after } });
      } else if (tag && g) await g(['tag', '-d', tag]); // nothing changed (or it was all put back): no mark needed
      finish({ ok: false, kind: err.kind ?? 'problem', message: err.kind ? err.message : `Something went wrong: ${err.message}`, ...(err.step ? { step: err.step } : {}), ...(err.files ? { files: err.files } : {}), ...(err.detail ? { detail: err.detail } : {}) });
    } finally {
      try { keepNewest(dataDir, 'before-update-'); } catch { /* try again next update */ }
    }
  }

  async function undo() {
    let current = null;
    const doing = (id) => { current = id; set(id, 'doing'); };
    try {
      doing('check');
      const where = await whereAmI({ appDir, gitPath });
      if (!where.can) throw fail(where.why, where.message);
      const { g } = where;
      const last = readState(dataDir).last_update;
      if (!last) throw fail('nothing', 'There is no update to go back from.');
      const head = (await g(['rev-parse', 'HEAD'])).stdout.trim();
      if (head !== last.after_commit || (await g(['status', '--porcelain', '--untracked-files=no'])).stdout.trim()) {
        throw fail('changed', 'The app was changed after the update, so it cannot go back by itself.');
      }
      const restoreDb = last.schema_after !== last.schema_before;
      const backup = path.join(backupsDir(dataDir), last.backup ?? '');
      if (restoreDb && !fs.existsSync(backup)) throw fail('no_copy', 'The copy of your notes from before the update is not there any more.');
      set('check', 'done');

      doing('keep');
      const kept = copyDatabase(db, dataDir, 'before-undo-');
      // The notes from before the update, made ready beside the database now (never in its place while the app has it
      // open), and checked to be readable and never newer than the version the app goes back to.
      const ready = path.join(dataDir, 'app.db.undo-ready');
      fs.rmSync(ready, { force: true });
      if (restoreDb) {
        fs.copyFileSync(backup, ready);
        const copyAt = schemaOfFile(ready);
        if (copyAt < 0 || copyAt > last.schema_before) {
          fs.rmSync(ready, { force: true });
          throw fail('no_copy', 'The copy of your notes from before the update could not be read, or is newer than that version can open, so nothing was changed.');
        }
      }
      set('keep', 'done');

      // From here on, anything that fails puts the update back as it was: the old files never stay beside the newer notes.
      // If it is cut off instead (the computer switches off), update-recover.js does the same at the next start.
      const needs = await needsInstall(g, last.after_commit, last.before_commit);
      writeState(dataDir, { busy: { kind: 'undo', pid: process.pid, at: new Date().toISOString(), before_commit: last.before_commit, after_commit: last.after_commit, before_tag: last.before_tag } });
      const stayOnUpdate = async (message, detail) => {
        fs.rmSync(ready, { force: true });
        const left = await putBack(g, appDir, npm, last.after_commit, needs);
        if (left) {
          writeState(dataDir, { stuck: { at: new Date().toISOString(), kind: 'undo', before_tag: last.before_tag, before_commit: last.before_commit, after_commit: last.after_commit } });
          return fail('stuck', 'Going back could not finish, and the app could not be put back fully by itself, so it may not open. Your notes are safe: a whole copy was made first.', { detail: [detail, left].filter(Boolean).join('\n') });
        }
        return fail(current === 'trial' ? 'trial' : 'files', message, { detail });
      };

      doing('files');
      if ((await g(['reset', '--hard', '-q', last.before_commit])).code !== 0) throw await stayOnUpdate('The version before could not be put back, so the app stays on the update, as it was. Nothing was changed.');
      if (needs) {
        writeState(dataDir, { busy: { ...readState(dataDir).busy, installing: true } });
        try { await npmInstall(appDir, npm); } catch (err) { throw await stayOnUpdate('What the version before needs could not be installed, so the app stays on the update, as it was. Nothing was changed.', err.detail); }
      }
      set('files', 'done');

      // The version before must really start, on the notes it will open, before going back counts as done.
      doing('trial');
      const trial = await trialStart({ appDir, dbFile: restoreDb ? ready : kept });
      if (!trial.ok) throw await stayOnUpdate('The version before did not start on a copy of your notes, so the app stays on the update, as it was. Nothing was changed.', trial.problem);
      set('trial', trial.skipped ? 'skipped' : 'done');

      doing('restart');
      // Done, but for the notes from before the update, which are swapped in at the restart: until then, a start that finds
      // this busy entry finishes the swap (update-recover.js).
      writeState(dataDir, { busy: restoreDb ? { kind: 'undo', stage: 'swap', pid: process.pid, at: new Date().toISOString() } : null, recovered: null, last_update: null, check: null, stuck: null, last_undo: { at: new Date().toISOString(), kept: path.basename(kept), restored_db: restoreDb } });
      set('restart', 'done');
      finish({ ok: true, kind: 'undone', restarting: true, restored_db: restoreDb, message: 'Going back to the version before. The app is starting again.' });
      // The database is swapped only once this app has let go of it, just before the version before starts: the checked
      // copy made ready above takes its place in one move.
      const swap = restoreDb ? () => {
        finishUndo(dataDir, path.basename(kept));
        writeState(dataDir, { busy: null });
      } : null;
      setTimeout(() => onRestart(swap), 300);
    } catch (err) {
      if (current) set(current, 'failed');
      writeState(dataDir, { busy: null }); // it ended: what was left is said, never put back again at the next start
      finish({ ok: false, kind: err.kind ?? 'problem', message: err.kind ? err.message : `Something went wrong: ${err.message}`, ...(err.detail ? { detail: err.detail } : {}) });
    }
  }

  return {
    get progress() { return progress; },
    running: () => Boolean(progress?.running),
    start() {
      if (progress?.running) return false;
      begin(STEPS);
      update();
      return true;
    },
    startUndo() {
      if (progress?.running) return false;
      begin([['check', 'Checking it can go back'], ['keep', 'A whole copy of your notes as they are now'], ['files', 'The version before'], ['trial', 'Checking the version before starts'], ['restart', 'Starting it again']]);
      undo();
      return true;
    },
  };
}
