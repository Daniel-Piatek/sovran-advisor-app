// For the repository every student gets. A person's own steps are never listed in db-steps.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FIRST_RECORDED_STEP, SCHEMA_VERSION, steps, stepFingerprint } from '../../db.js';

// A copy somebody uses has its database or its list of own changes. There this check would push the person's AI
// to write their own step into db-steps.json, which belongs to the publisher alone: so it is skipped.
const inUse = (root) => ['data/app.db', 'MY-CHANGES.md'].some((name) => fs.existsSync(new URL(name, root)));
const here = new URL('../../', import.meta.url);

function checkStep(n, method, history = []) {
  assert.doesNotMatch(method.toString(), /\{\s*\}$/, `Database step ${n} is empty. Describe its change inside the braces.`);
  const hash = stepFingerprint(method);
  if (history.at(-1) !== hash) {
    assert.fail(`Database step ${n} is new or changed. Use this line in db-steps.json, keeping the earlier fingerprints:\n"${n}": ${JSON.stringify([...history, hash])}`);
  }
}

test('each publisher step from 90 on has its newest fingerprint last in db-steps.json', { skip: inUse(here) && 'This copy is in use: a person’s own steps are never listed in db-steps.json.' }, () => {
  const published = JSON.parse(fs.readFileSync(new URL('../../db-steps.json', import.meta.url), 'utf8'));
  for (const [n, method] of Object.entries(steps)) {
    if (+n >= FIRST_RECORDED_STEP) checkStep(n, method, published[n]);
  }
  for (let n = FIRST_RECORDED_STEP; n <= SCHEMA_VERSION; n++) assert.ok(steps[n], `Missing database step ${n}`);
});

test('the publisher check rejects a blank step and prints the full line for a new or mended step', () => {
  const example = { 90() {}, 91(db) { db.exec('SELECT 1'); } };
  assert.throws(() => checkStep(90, example[90]), /step 90 is empty/);
  const hash = stepFingerprint(example[91]);
  for (const history of [[], [hash, 'earlier']]) {
    const line = `"91": ${JSON.stringify([...history, hash])}`;
    assert.throws(() => checkStep(91, example[91], history), (err) => err.message.endsWith(line));
    checkStep(91, example[91], [...history, hash]);
  }
});

test('a copy somebody uses is told apart by its database or its list of own changes', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whose copy '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = pathToFileURL(dir + path.sep);
  assert.equal(inUse(root), false);
  fs.writeFileSync(path.join(dir, 'MY-CHANGES.md'), 'x');
  assert.equal(inUse(root), true);
  fs.rmSync(path.join(dir, 'MY-CHANGES.md'));
  fs.mkdirSync(path.join(dir, 'data'));
  fs.writeFileSync(path.join(dir, 'data', 'app.db'), '');
  assert.equal(inUse(root), true);
});
