// The Check button (ai.js): one plain result from the real steps, run against the stand-in programs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAssistant, sortProblem } from '../../ai.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fakeClaude = [process.execPath, path.join(here, '..', 'fake-claude.js')];
const fakeCodex = [process.execPath, path.join(here, '..', 'fake-codex.js')];

function setUp(auth) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-check-'));
  if (auth) fs.writeFileSync(path.join(dir, 'fake-claude-auth.json'), JSON.stringify(auth));
  return { folder: path.join(dir, 'check'), env: { ...process.env, DATA_DIR: dir } };
}

test('signed in on Pro and answering: works, with the plan', async () => {
  const state = await checkAssistant({ provider: 'claude', command: fakeClaude, ...setUp(), platform: 'darwin' });
  assert.equal(state.result, 'working');
  assert.equal(state.plan, 'pro');
  assert.equal(state.program, 'Claude Code');
  assert.equal(state.platform, 'darwin');
});

test('no program: missing', async () => {
  const state = await checkAssistant({ provider: 'claude', command: ['sovran-no-such-program'], ...setUp() });
  assert.equal(state.result, 'missing');
});

test('not signed in: signed_out, without asking anything', async () => {
  const state = await checkAssistant({ provider: 'claude', command: fakeClaude, ...setUp({ loggedIn: false, authMethod: 'none' }) });
  assert.equal(state.result, 'signed_out');
});

test('a Free plan: free', async () => {
  const state = await checkAssistant({ provider: 'claude', command: fakeClaude, ...setUp({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'free' }) });
  assert.equal(state.result, 'free');
});

test('signed in but the sign-in expired when asked: signed_out', async () => {
  const state = await checkAssistant({ provider: 'claude', command: fakeClaude, ...setUp({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'pro', fails: 'OAuth token has expired · Please run /login' }) });
  assert.equal(state.result, 'signed_out');
});

test('anything else: other, with what it said', async () => {
  const state = await checkAssistant({ provider: 'claude', command: fakeClaude, ...setUp({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'max', fails: 'You’ve hit your limit · resets 3pm' }) });
  assert.equal(state.result, 'other');
  assert.match(state.detail, /hit your limit/);
});

test('ChatGPT (Codex) signed in and answering: works', async () => {
  const state = await checkAssistant({ provider: 'codex', command: fakeCodex, ...setUp() });
  assert.equal(state.result, 'working');
  assert.equal(state.program, 'Codex');
});

test('sorts what a failure says', () => {
  assert.equal(sortProblem('Not logged in · Please run /login'), 'signed_out');
  assert.equal(sortProblem('Invalid API key · Please run /login'), 'signed_out');
  assert.equal(sortProblem('You are not signed in to ChatGPT. Run codex and sign in.', 'codex'), 'signed_out');
  assert.equal(sortProblem('Your account does not have access to Claude Code. Upgrade to Pro.'), 'free');
  assert.equal(sortProblem('Please upgrade your plan', 'codex'), 'other');
  assert.equal(sortProblem('Unable to connect to API (ECONNREFUSED)'), 'other');
});

// Sign in again from Settings (2026-12-30): the program's own sign-in, started here, waited for, passed a code.
import { startSignIn, signInState, sendSignInCode, stopSignIn } from '../../ai.js';
const waitFor = async (want, ms = 5000) => {
  const until = Date.now() + ms;
  while (Date.now() < until) { const now = signInState(); if (want(now)) return now; await new Promise((r) => setTimeout(r, 50)); }
  return signInState();
};

test('Claude sign-in: waits with the page address, then done when Authorize is pressed', async () => {
  const { env } = setUp({ loggedIn: false, authMethod: 'none' });
  startSignIn({ provider: 'claude', command: fakeClaude, env });
  const waiting = await waitFor((s) => s.url);
  assert.equal(waiting.state, 'waiting');
  assert.equal(waiting.url, 'https://claude.ai/oauth/authorize?fake=1');
  assert.equal(waiting.can_paste, true);
  fs.writeFileSync(path.join(env.DATA_DIR, 'fake-claude-authorize'), '');
  assert.equal((await waitFor((s) => s.state !== 'waiting')).state, 'done');
  const check = await checkAssistant({ provider: 'claude', command: fakeClaude, folder: path.join(env.DATA_DIR, 'check'), env });
  assert.equal(check.result, 'working');
});

test('Claude sign-in: a pasted code is passed on; a wrong one fails with what it said', async () => {
  const { env } = setUp({ loggedIn: false, authMethod: 'none' });
  startSignIn({ provider: 'claude', command: fakeClaude, env });
  await waitFor((s) => s.url);
  assert.throws(() => sendSignInCode('two words'), /Paste the code/);
  sendSignInCode('good-code');
  assert.equal((await waitFor((s) => s.state !== 'waiting')).state, 'done');
  startSignIn({ provider: 'claude', command: fakeClaude, env });
  await waitFor((s) => s.url);
  sendSignInCode('bad-code');
  const failed = await waitFor((s) => s.state !== 'waiting');
  assert.equal(failed.state, 'failed');
  assert.match(failed.detail, /Invalid code/);
});

test('ChatGPT sign-in: no code box, done when Continue is pressed', async () => {
  const { env } = setUp();
  fs.writeFileSync(path.join(env.DATA_DIR, 'fake-codex-auth.json'), JSON.stringify({ loggedIn: false }));
  startSignIn({ provider: 'codex', command: fakeCodex, env });
  const waiting = await waitFor((s) => s.url);
  assert.equal(waiting.url, 'https://auth.openai.com/oauth/authorize?fake=1');
  assert.equal(waiting.can_paste, false);
  assert.throws(() => sendSignInCode('good-code'), /No Claude sign-in/);
  fs.writeFileSync(path.join(env.DATA_DIR, 'fake-codex-authorize'), '');
  assert.equal((await waitFor((s) => s.state !== 'waiting')).state, 'done');
});

test('sign-in: a second press stops the first; it gives up after its time; no program says missing', async () => {
  const { env } = setUp({ loggedIn: false, authMethod: 'none' });
  startSignIn({ provider: 'claude', command: fakeClaude, env });
  await waitFor((s) => s.url);
  startSignIn({ provider: 'claude', command: fakeClaude, env, timeout: 300 });
  assert.equal((await waitFor((s) => s.state !== 'waiting')).detail, 'timed_out');
  startSignIn({ provider: 'claude', command: ['sovran-no-such-program'], env });
  assert.equal((await waitFor((s) => s.state !== 'waiting')).detail, 'missing');
  startSignIn({ provider: 'claude', command: fakeClaude, env });
  await waitFor((s) => s.url);
  assert.equal(stopSignIn().detail, 'stopped');
});
