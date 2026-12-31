import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase, prepareDatabase, SCHEMA_VERSION } from '../../db.js';

for (const failFirst of [false, true]) test(failFirst ? 'a failed upgrade can be tried again' : 'upgrade, restore, upgrade keeps both copies', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upgrade-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'app.db');
  const db = openDatabase(dir);
  db.exec("INSERT INTO notes(id,created_at,updated_at,title) VALUES('n','x','x','first')");
  db.exec('PRAGMA user_version = ' + (SCHEMA_VERSION - 1));
  db.close();
  const first = file + '.before-v' + SCHEMA_VERSION + '.bak';
  if (failFirst) {
    const attempt = new DatabaseSync(file);
    const exec = attempt.exec.bind(attempt);
    attempt.exec = (sql) => { if (sql === 'COMMIT') throw new Error('interrupted'); exec(sql); };
    assert.throws(() => prepareDatabase(attempt, { file }), /interrupted/);
    attempt.close();
  } else {
    openDatabase(dir).close();
    fs.copyFileSync(first, file);
  }
  const original = fs.readFileSync(first);
  const old = new DatabaseSync(file);
  old.exec("UPDATE notes SET title='second'");
  old.close();
  const reopened = openDatabase(dir);
  assert.equal(reopened.prepare('SELECT title FROM notes').get().title, 'second');
  assert.equal(reopened.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
  reopened.close();
  assert.deepEqual(fs.readFileSync(first), original);
  assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith('.bak')).length, 2);
});
