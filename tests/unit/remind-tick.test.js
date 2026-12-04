// Training Reminders' every-minute call (audit S5, 2026-12): it carries a key from the database's Vault, and the web
// function takes it only with that key once the Vault has it. The cloud itself can't run here, so the files are read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(`../../cloud/${file}`, import.meta.url), 'utf8');

test('remind_tick: the web function checks the key against the Vault entry once there is one', () => {
  const fn = read('group-feed/index.ts');
  assert.match(fn, /FROM vault\.decrypted_secrets WHERE name = 'quest_remind_tick_key'/);
  assert.match(fn, /return !tick\.hash \|\| h === tick\.hash;/);
  assert.match(fn, /if \(msg\.action === 'remind_tick'\) \{\s*if \(!\(await tickKeyOk\(h\)\)\) return json\(401/);
});

test('remind_tick: the every-minute call reads its key from the Vault, and no new key is written in the file', () => {
  const cron = read('quest-remind-cron.sql');
  assert.match(cron, /FROM vault\.decrypted_secrets WHERE name = 'quest_remind_tick_key'/);
  const words = [...cron.matchAll(/sovran_[A-Za-z0-9_-]{20,}/g)].map((m) => m[0]);
  assert.deepEqual([...new Set(words)], ['sovran_every_minute_reminders_tick'], 'only the old public word, as the fallback');
});
