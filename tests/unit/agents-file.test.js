// AGENTS.md stays short (the owner, 29 Dec 2026). Codex loads only the first 32 KB of a project's instructions by itself,
// and by December this file was about 110 KB, so most of the rules never reached it. The rules stay in AGENTS.md; notes on
// one part of the app go on its page in docs/agents/.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const text = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8').replace(/\r\n/g, '\n');
const MOST = 24000;

test('AGENTS.md is short enough for every AI tool to read whole', () => {
  const size = Buffer.byteLength(text);
  assert.ok(size <= MOST, `AGENTS.md is ${size} bytes, the most is ${MOST}: move notes on one part of the app to its page in docs/agents/`);
});

test('AGENTS.md names every page in docs/agents, and every page it names exists', () => {
  const named = [...new Set([...text.matchAll(/`docs\/agents\/([\w-]+\.md)`/g)].map((m) => m[1]))].sort();
  const there = fs.readdirSync(path.join(root, 'docs', 'agents')).filter((n) => n.endsWith('.md')).sort();
  assert.deepEqual(named, there);
});
