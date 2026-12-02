// No real group-call invitation in the app's files (2026-12-02, the owner's wish). The Quest's Join link comes with each
// week from the Quest shelf in the Sovran cloud (APP Daniel publishes it: `call.meet_url` in the week), never from the
// code, the docs or the tests: this repository is public, and a meeting code here lets anyone try to join the call.
// Tests use made-up addresses such as https://meet.example/sample-quest-call.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const SKIP = new Set(['.git', 'node_modules', 'data', 'demo-data', 'test-results', 'playwright-report']);
const TEXT = /\.(js|mjs|cjs|ts|json|md|html|css|sql|cmd|ps1|sh|txt|yml|yaml|swift)$/i;
// A Google Meet meeting code (abc-defg-hij) or a meet.google.com link with any code after it; also the phone dial-in page.
const MEET_CODE = /(?:meet\.google\.com|tel\.meet)\/[a-z]{3}-[a-z]{4}-[a-z]{3}\b/i;

function* files(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(full);
    else if (TEXT.test(entry.name)) yield full;
  }
}

test('no Google Meet invitation is written into the app, its docs or its tests', () => {
  const found = [];
  for (const file of files(root)) {
    const text = fs.readFileSync(file, 'utf8');
    if (MEET_CODE.test(text)) found.push(path.relative(root, file)); // only the file name: the link itself is never printed
  }
  assert.deepEqual(found, [], `a Google Meet invitation is written into: ${found.join(', ')}. The call link comes with the Quest week, from the cloud.`);
});

test('the check itself finds a meeting code, and lets made-up addresses through', () => {
  assert.ok(MEET_CODE.test(`meet_url: 'https://meet.google.com/${'abc'}-${'defg'}-${'hij'}'`));
  assert.ok(MEET_CODE.test(`https://tel.meet/${'abc'}-${'defg'}-${'hij'}?pin=1`));
  assert.ok(!MEET_CODE.test("meet_url: 'https://meet.example/sample-quest-call'"));
  assert.ok(!MEET_CODE.test("meet_url: 'https://meet.google.com/'"));
});
