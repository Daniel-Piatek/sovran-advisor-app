// The real migration loop and updater, with two local git copies and made-up steps after 89.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { backUp } from '../../backup.js';
import { openDatabase, SCHEMA_VERSION } from '../../db.js';

const root = path.resolve(import.meta.dirname, '../..');
const source = fs.readFileSync(path.join(root, 'db.js'), 'utf8').replaceAll('\r\n', '\n');
const first = SCHEMA_VERSION + 1;
const mine = `  ${first}(db) {
    db.exec('CREATE TABLE mine (x)');
  },`;
const theirs = mine.replace('mine', 'theirs');
const next = `  ${first + 1}(db) { db.exec('CREATE TABLE later (x)'); },`;
const version = (...steps) => source.replace(`SCHEMA_VERSION = ${SCHEMA_VERSION}`, `SCHEMA_VERSION = ${SCHEMA_VERSION + steps.length}`)
  + '\nObject.assign(steps, {\n' + steps.join('\n') + '\n});';
const hash = (method) => createHash('sha256').update(method.trim().replace(/,$/, '').replace(/\s+/g, ' ')).digest('hex');
const history = (...methods) => ({ [first]: methods.map(hash) });
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@localhost', ...args], { cwd, encoding: 'utf8' }).trim();
const commit = (dir) => { git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'Test version'); };
const load = (dir, file) => import(pathToFileURL(path.join(dir, file)).href);
const stepRows = (db) => db.prepare("SELECT key, value FROM settings WHERE key GLOB 'db.step.*' ORDER BY key").all();
const schema = (db) => db.prepare('PRAGMA user_version').get().user_version;

async function world(t, local, { fresh = false, base = source, ran = local, zip = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'database steps '));
  const publisher = path.join(dir, 'publisher');
  const appDir = path.join(dir, 'student');
  const dataDir = path.join(appDir, 'data');
  let db;
  t.after(() => {
    try { db?.close(); } catch { /* already closed */ }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  fs.mkdirSync(publisher);
  git(publisher, 'init', '-q', '-b', 'main');
  for (const name of ['app-update.js', 'backup.js', 'move.js', 'files.js', 'update-recover.js', 'schema.sql']) {
    fs.copyFileSync(path.join(root, name), path.join(publisher, name));
  }
  const write = (name, text) => fs.writeFileSync(path.join(publisher, name), name === 'db.js' ? text.replaceAll('\n', '\r\n') : text);
  if (fresh) fs.appendFileSync(path.join(publisher, 'schema.sql'), '\nCREATE TABLE IF NOT EXISTS mine (x);\n');
  write('package.json', fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  write('links.js', 'export function syncAllLinks() {}');
  write('tasks.js', 'export function syncAllTasks() {}');
  write('mail-groups.js', 'export function linkGroupsToPeople() {}');
  write('db.js', base);
  write('.gitignore', 'data/\n');
  write('.gitattributes', 'db.js text eol=crlf\n');
  fs.mkdirSync(path.join(publisher, 'scripts'));
  fs.copyFileSync(path.join(root, 'scripts/db-steps.js'), path.join(publisher, 'scripts/db-steps.js'));
  write('scripts/trial-start.js', `import { openDatabase, SCHEMA_VERSION } from '../db.js';
    const copy = openDatabase(process.argv[2]);
    try {
      if (SCHEMA_VERSION > ${first}) {
        const row = copy.prepare("SELECT value FROM settings WHERE key='db.step.${first}'").get();
        if (JSON.parse(row.value) !== '${hash(mine)}') throw Error('Wrong step in trial copy');
      }
    } finally { copy.close(); }
    console.log(JSON.stringify({ok:true, schema:SCHEMA_VERSION}));`);
  commit(publisher);
  git(dir, 'clone', '-q', publisher, appDir);
  if (zip) fs.rmSync(path.join(appDir, '.git'), { recursive: true, force: true });
  if (!fresh) openDatabase(dataDir).close();
  if (ran !== local) {
    fs.writeFileSync(path.join(appDir, 'earlier.js'), ran);
    (await load(appDir, 'earlier.js')).openDatabase(dataDir).close();
    fs.rmSync(path.join(appDir, 'earlier.js'));
  }
  const file = path.join(appDir, 'db.js');
  fs.writeFileSync(file, local.replaceAll('\n', '\r\n'));
  const student = await load(appDir, 'db.js');
  db = student.openDatabase(dataDir);
  const { makeUpdater } = await load(appDir, 'app-update.js');
  const restarts = [];
  const updater = makeUpdater({ appDir, dataDir, db, remoteUrl: publisher, onRestart: (swap) => restarts.push(swap) });
  const run = async (action = 'start') => {
    assert.ok(updater[action]());
    for (let i = 0; i < 400 && updater.running(); i++) await new Promise((r) => setTimeout(r, 25));
    assert.equal(updater.running(), false);
    await new Promise((r) => setTimeout(r, 400));
    return updater.progress.result;
  };
  return { appDir, publisher, dataDir, db, file, student, restarts, run,
    publish(text, published) {
      write('db.js', text);
      if (published) write('db-steps.json', JSON.stringify(published));
      write('page.txt', 'new');
      commit(publisher);
    } };
}

test('a different step under the same number stops a clean merge after local edits are saved', async (t) => {
  // Both files now agree and the app has restarted. Only the database knows which first step ran.
  const w = await world(t, version(theirs, next), { ran: version(mine, next) });
  const code = fs.readFileSync(w.file, 'utf8');
  fs.writeFileSync(path.join(w.appDir, 'own.txt'), 'unsaved');
  w.publish(version(theirs, next), { ...history(theirs), [first + 1]: [hash(next)] });
  const head = git(w.appDir, 'rev-parse', 'HEAD');
  const state = path.join(w.dataDir, 'update.json');
  fs.writeFileSync(state, '{"check":{"behind":1},"last_update":{"backup":"kept.db"}}');
  const before = JSON.parse(fs.readFileSync(state, 'utf8'));
  const snapshot = () => [w.db.prepare('SELECT * FROM sqlite_schema').all(), stepRows(w.db), w.db.prepare('SELECT * FROM mine').all()];
  w.db.exec('INSERT INTO mine VALUES (42)');
  const tables = snapshot();
  const result = await w.run();
  assert.equal(result.kind, 'database_step');
  assert.equal(result.ok, false);
  assert.equal(result.step, first);
  assert.doesNotMatch(result.message, /updated/i);
  assert.equal(git(w.appDir, 'rev-parse', 'HEAD^'), head);
  assert.equal(git(w.appDir, 'show', 'HEAD:own.txt'), 'unsaved');
  assert.equal(git(w.appDir, 'status', '--porcelain'), '');
  assert.equal(fs.existsSync(path.join(w.appDir, 'page.txt')), false);
  assert.equal(git(w.appDir, 'tag'), '');
  assert.equal(fs.readFileSync(w.file, 'utf8'), code);
  assert.deepEqual(JSON.parse(fs.readFileSync(state, 'utf8')), before);
  assert.ok(fs.readdirSync(path.join(w.dataDir, 'backups')).some((name) => /^before-update-.*\.db$/.test(name)));
  assert.deepEqual(snapshot(), tables);
  assert.equal(schema(w.db), first + 1);
  assert.deepEqual(w.restarts, []);
  w.db.close();
  w.student.openDatabase(w.dataDir).close();
});

test('a zip copy uses the same stop and clears the update mark', async (t) => {
  const w = await world(t, version(mine), { zip: true });
  w.publish(version(theirs), history(theirs));
  assert.equal((await w.run()).kind, 'database_step');
  assert.equal(git(w.appDir, 'tag'), '');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w.dataDir, 'update.json'))), {});
});

for (const published of [undefined, {}]) test(`an own step passes untouched with ${published ? 'an empty list' : 'no publisher file'}`, async (t) => {
  const w = await world(t, version(mine));
  w.db.exec('INSERT INTO mine VALUES (42)');
  const rows = stepRows(w.db);
  const code = fs.readFileSync(w.file, 'utf8');
  w.publish(source, published);
  assert.equal((await w.run()).kind, 'updated');
  assert.equal(fs.readFileSync(w.file, 'utf8'), code);
  assert.equal(w.db.prepare('SELECT x FROM mine').get().x, 42);
  assert.deepEqual(stepRows(w.db), rows);
  assert.deepEqual(w.restarts, [undefined]);
});

test('a mended publisher step still accepts the earlier fingerprint, even with different code loaded', async (t) => {
  const mended = theirs.replace('x)', 'x TEXT)');
  const w = await world(t, version(mended), { base: version(theirs), ran: version(theirs) });
  w.publish(version(mended), history(theirs, mended));
  assert.equal((await w.run()).kind, 'updated');
  assert.equal(JSON.parse(stepRows(w.db).find((row) => row.key === 'db.step.' + first).value), hash(theirs));
});

test('editing a method after the publisher step ran does not stop the next update', async (t) => {
  const w = await world(t, version(mine), { base: version(theirs), ran: version(theirs) });
  const code = fs.readFileSync(w.file, 'utf8');
  w.publish(version(theirs), history(theirs));
  assert.equal((await w.run()).kind, 'updated');
  assert.equal(fs.readFileSync(w.file, 'utf8'), code);
});

test('a database with no history through 89 can update, and undo restores its old database', async (t) => {
  const w = await world(t, source);
  assert.equal(schema(w.db), SCHEMA_VERSION);
  w.publish(version(mine), history(mine));
  assert.equal((await w.run()).kind, 'updated');
  assert.deepEqual(w.restarts, [undefined]);
  const updated = await load(w.publisher, 'db.js');
  updated.prepareDatabase(w.db);
  assert.equal(schema(w.db), first);
  assert.equal(stepRows(w.db).length, first - 89);
  assert.equal((await w.run('startUndo')).kind, 'undone');
  w.db.close();
  w.restarts[1]();
  const restored = openDatabase(w.dataDir);
  try {
    assert.equal(schema(restored), SCHEMA_VERSION);
    assert.equal(stepRows(restored).length, SCHEMA_VERSION - 89);
    assert.equal(restored.prepare("SELECT 1 FROM sqlite_schema WHERE name='mine'").get(), undefined);
  } finally { restored.close(); }
});

for (const fresh of [false, true]) test(`matching steps pass across tabs, repeated spaces and Windows line endings (${fresh ? 'new database' : 'upgrade'})`, async (t) => {
  const formatted = version(mine.replace('    db.exec', '\t  db.exec'));
  const w = await world(t, formatted, { fresh, base: formatted });
  w.publish(version(mine, next), { ...history(mine), [first + 1]: [hash(next)] });
  const rows = stepRows(w.db);
  assert.equal(rows.length, first - 89);
  assert.equal(JSON.parse(rows.find((row) => row.key === 'db.step.' + first).value), hash(mine));
  assert.equal((await w.run()).kind, 'updated');
  assert.deepEqual(w.restarts, [undefined]);
  assert.deepEqual(stepRows(w.db), rows);
});

test('a missing record above 89 is never guessed from the file on reopening', async (t) => {
  const w = await world(t, version(mine), { base: version(mine) });
  w.db.prepare("UPDATE settings SET deleted_at='gone' WHERE key=?").run('db.step.' + first);
  w.student.prepareDatabase(w.db);
  w.publish(version(mine, next), { ...history(mine), [first + 1]: [hash(next)] });
  assert.equal((await w.run()).kind, 'database_step');
});

for (const fresh of [false, true]) test(`an interruption rolls back the tables, version and records (${fresh ? 'new database' : 'upgrade'})`, async (t) => {
  const w = await world(t, version(mine));
  const db = new DatabaseSync(':memory:');
  try {
    if (!fresh) db.exec("CREATE TABLE old (x); PRAGMA user_version = " + SCHEMA_VERSION);
    const exec = db.exec.bind(db);
    db.exec = (sql) => {
      if (sql === 'COMMIT') { assert.equal(stepRows(db).length, fresh ? first - 89 : 1); throw new Error('interrupted'); }
      exec(sql);
    };
    assert.throws(() => w.student.prepareDatabase(db), /interrupted/);
    assert.equal(schema(db), fresh ? 0 : SCHEMA_VERSION);
    assert.equal(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='settings'").get(), undefined);
    assert.equal(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='mine'").get(), undefined);
  } finally { db.close(); }
});

test('undo restores the earlier fingerprint and the trial start sees it on its copy', async (t) => {
  const w = await world(t, version(mine), { base: version(mine) });
  const before = stepRows(w.db);
  w.publish(version(mine, next), { ...history(mine), [first + 1]: [hash(next)] });
  assert.equal((await w.run()).kind, 'updated');
  (await load(w.publisher, 'db.js')).prepareDatabase(w.db);
  assert.equal(stepRows(w.db).length, before.length + 1);
  assert.equal((await w.run('startUndo')).kind, 'undone');
  w.db.close();
  w.restarts[1]();
  const restored = w.student.openDatabase(w.dataDir);
  try { assert.deepEqual(stepRows(restored), before); } finally { restored.close(); }
});

test('daily copies and the moving file keep the saved fingerprints', async (t) => {
  const w = await world(t, version(mine));
  const rows = stepRows(w.db);
  const daily = new DatabaseSync(backUp(w.db, w.dataDir), { readOnly: true });
  try { assert.deepEqual(stepRows(daily), rows); } finally { daily.close(); }
  const move = await load(w.appDir, 'move.js');
  const file = path.join(w.dataDir, 'move.tar.gz');
  await move.writeMoveFile(w.db, w.dataDir, fs.createWriteStream(file));
  const to = path.join(w.appDir, 'new');
  await move.receiveMoveFile(to, fs.createReadStream(file));
  move.confirmMove(to);
  move.applyPendingMove(to);
  const moved = new DatabaseSync(path.join(to, 'app.db'), { readOnly: true });
  try { assert.deepEqual(stepRows(moved), rows); } finally { moved.close(); }
});

test('the manual command sees a step recorded only in the write-ahead log', async (t) => {
  const w = await world(t, version(mine));
  // The main file still has the old schema number. Keep the log in place for this check.
  assert.ok(fs.statSync(path.join(w.dataDir, 'app.db-wal')).size > 0);
  fs.writeFileSync(path.join(w.appDir, 'db-steps.json'), JSON.stringify(history(theirs)));
  const result = spawnSync(process.execPath, ['scripts/db-steps.js'], { cwd: w.appDir, encoding: 'utf8' });
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout.trim(), `Stopped at database step ${first}.`);
});

test('the manual command names the first clash, accepts a known step and never writes in data/', async (t) => {
  const w = await world(t, version(mine, next));
  w.db.close();
  const contents = () => fs.readdirSync(w.dataDir).map((f) => [f, fs.readFileSync(path.join(w.dataDir, f))]);
  const before = contents();
  const laterClash = { [first + 1]: [hash(theirs)] };
  for (const [published, stop] of [[{ ...laterClash, ...history(theirs) }, first], [laterClash, first + 1], [history(mine), null], [{}, null]]) {
    fs.writeFileSync(path.join(w.appDir, 'db-steps.json'), JSON.stringify(published));
    const result = spawnSync('npm', ['run', '--silent', 'db-steps'], {
      cwd: w.appDir, encoding: 'utf8', shell: process.platform === 'win32',
      env: { ...process.env, npm_config_cache: path.join(w.appDir, 'cache'), npm_config_offline: 'true' },
    });
    assert.equal(result.status, stop ? 1 : 0, result.stderr);
    assert.equal(result.stdout.trim(), stop ? `Stopped at database step ${stop}.` : 'Database steps are OK.');
    assert.deepEqual(contents(), before);
  }
});

test('the manual command reads the folder the app uses, and passes when there is no database yet', async (t) => {
  const w = await world(t, version(mine));
  w.db.close();
  fs.writeFileSync(path.join(w.appDir, 'db-steps.json'), JSON.stringify(history(theirs)));
  const elsewhere = path.join(w.appDir, 'notes elsewhere');
  fs.renameSync(w.dataDir, elsewhere);
  const run = (env) => spawnSync(process.execPath, ['scripts/db-steps.js'], { cwd: w.appDir, encoding: 'utf8', env: { ...process.env, ...env } });
  const none = run({});
  assert.equal(none.status, 0, none.stderr);
  assert.equal(none.stdout.trim(), 'Database steps are OK.');
  const found = run({ DATA_DIR: elsewhere });
  assert.equal(found.status, 1, found.stderr);
  assert.equal(found.stdout.trim(), `Stopped at database step ${first}.`);
});

test('Settings shows the stop like any other, with the line for the student’s AI that names the step', async (t) => {
  const { updatesSection } = await import('../../public/update-settings.js');
  const result = { kind: 'database_step', step: first, ok: false, message: 'The update stopped before it changed anything, and you can keep using your app as it is.' };
  const state = { can: true, update_line: 'Update Sovran Central', progress: { steps: [], result }, last: { at: new Date().toISOString(), news: [] } };
  t.mock.method(globalThis, 'fetch', async () => Response.json(state));
  globalThis.document = { createElement: (tag) => ({
    tag, children: [], setAttribute() {}, addEventListener() {},
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
  }) };
  t.after(() => { delete globalThis.document; });
  const section = updatesSection();
  await new Promise((resolve) => setImmediate(resolve));
  const words = (node) => typeof node === 'string' ? node : node.children.map(words).join(' ');
  const shown = words(section);
  assert.match(shown, /The update stopped before it changed anything, and you can keep using your app as it is\./);
  assert.match(shown, /both change how your notes are stored/);
  assert.match(shown, /use Codex on this computer, not in the cloud/);
  assert.ok(shown.includes(`stopped its update at database step ${first}. Follow “If an update stops at a database step” in docs/agents/database.md.`));
  assert.match(shown, /Show me both changes before you change anything\. Copy/);
  assert.doesNotMatch(shown, /Update Sovran Central/); // the general line would send their AI to the ordinary update steps
});
