// Run in the publisher's repository. A student's own steps need no entries in this file.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FIRST_RECORDED_STEP, SCHEMA_VERSION, steps, stepFingerprint } from '../../db.js';

function checkStep(n, method, history = []) {
  assert.doesNotMatch(method.toString(), /\{\s*\}$/, `Database step ${n} is empty. Describe its change inside the braces.`);
  const hash = stepFingerprint(method);
  if (history.at(-1) !== hash) {
    assert.fail(`Use this line in db-steps.json, keeping the earlier fingerprints:\n"${n}": ${JSON.stringify([...history, hash])}`);
  }
}

test('each publisher step from 90 on has its newest fingerprint last in db-steps.json', () => {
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
