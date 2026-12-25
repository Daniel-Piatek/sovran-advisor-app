// ChatGPT as the assistant (ai.js, codex.js): chosen in Settings, answered by the stand-in codex
// command, the same way the stand-in claude answers for Claude.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, SCHEMA_VERSION } from '../../db.js';
import { createConversation, getConversation, sendMessage } from '../../assistant.js';
import { asClaudeEvents, codexArgs, codexEnv, TOKEN_ENV, LIBRARY_ENV } from '../../codex.js';
import { getProvider, setProvider } from '../../ai.js';
import { startServer } from '../../server.js';
import { saveChatPart } from '../../chat-saves.js';

const fakeCodex = [process.execPath, fileURLToPath(new URL('../fake-codex.js', import.meta.url))];
const fakeClaude = [process.execPath, fileURLToPath(new URL('../fake-claude.js', import.meta.url))];
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'codex-'));
const lastRun = (dataDir, conversation) => JSON.parse(fs.readFileSync(path.join(dataDir, conversation.folder, '.fake-codex-last-run.json'), 'utf8'));

test('the choice: Claude unless ChatGPT was chosen; nothing else is taken', () => {
  const db = openDatabase(scratch());
  assert.equal(getProvider(db), 'claude');
  setProvider(db, 'codex');
  assert.equal(getProvider(db), 'codex');
  assert.throws(() => setProvider(db, 'gemini'), /claude or codex/);
  assert.equal(getProvider(db), 'codex');
  db.close();
});

test('Codex’s events read as Claude Code’s: the thread, each step, the words, the end', () => {
  const state = {};
  const all = [
    { type: 'thread.started', thread_id: 't1' },
    { type: 'item.started', item: { id: 'i1', type: 'mcp_tool_call', server: 'app', tool: 'search_notes', arguments: { query: 'bank' }, status: 'in_progress' } },
    { type: 'item.completed', item: { id: 'i1', type: 'mcp_tool_call', server: 'app', tool: 'search_notes', arguments: { query: 'bank' }, status: 'completed' } },
    { type: 'item.completed', item: { id: 'i2', type: 'agent_message', text: 'One.' } },
    { type: 'item.completed', item: { id: 'i3', type: 'command_execution', command: 'ls', exit_code: 1, status: 'failed' } },
    { type: 'error', message: 'Reconnecting... 1/5' },
    { type: 'item.completed', item: { id: 'i4', type: 'agent_message', text: 'Two.' } },
    { type: 'turn.completed', usage: {} },
  ].flatMap((e) => asClaudeEvents(e, state));
  assert.deepEqual(all[0], { type: 'system', subtype: 'init', session_id: 't1' });
  assert.equal(all[1].message.content[0].name, 'mcp__app__search_notes');
  assert.equal(all.filter((e) => e.type === 'user')[0].message.content[0].is_error, false);
  assert.equal(all.filter((e) => e.type === 'user')[1].message.content[0].is_error, true, 'a failed command is a failed step');
  assert.deepEqual(all.filter((e) => e.type === 'stream_event').map((e) => e.event.delta.text), ['One.', '\n\nTwo.']);
  assert.deepEqual(all.at(-1), { type: 'result', subtype: 'success', is_error: false, result: 'One.\n\nTwo.' });
  assert.equal(state.problem, 'Reconnecting... 1/5', 'kept only as a reason, if no answer comes');
  assert.deepEqual(asClaudeEvents({ type: 'turn.failed', error: { message: 'Not signed in' } }, {}).at(-1).result, 'Not signed in');
});

test('Codex runs locked down: no shell, no web, not the owner’s own settings; the secret only in its environment', () => {
  const args = codexArgs(fakeCodex, { instructions: 'Be “brief”.', servers: { app: { url: 'http://127.0.0.1:1/api/mcp?conversation=c', token: true }, library: { url: 'https://library.example/library-mcp?in_app=1', token: LIBRARY_ENV } }, sandbox: 'workspace-write', resume: 't9' });
  const config = args.flatMap((a, i) => (args[i - 1] === '-c' ? [a] : []));
  assert.ok(args.includes('--ignore-user-config') && args.includes('--skip-git-repo-check') && args.includes('--json'));
  assert.deepEqual(args.slice(args.indexOf('--sandbox'), args.indexOf('--sandbox') + 2), ['--sandbox', 'workspace-write']);
  assert.ok(config.includes('approval_policy="never"') && config.includes('web_search="disabled"'));
  assert.ok(config.includes('developer_instructions="Be “brief”."'));
  assert.ok(config.includes(`mcp_servers.app.bearer_token_env_var="${TOKEN_ENV}"`));
  assert.ok(config.includes(`mcp_servers.library.bearer_token_env_var="${LIBRARY_ENV}"`), 'the Library key also comes from the environment, never the web address');
  assert.ok(!args.join(' ').includes('Bearer'), 'the secret never goes in the arguments');
  assert.deepEqual(args.slice(args.indexOf('--disable'), args.indexOf('--disable') + 4), ['--disable', 'shell_tool', '--disable', 'apps'], 'only the parts this Codex has');
  assert.deepEqual(args.slice(-3), ['resume', 't9', '-']);
  process.env.OPENAI_API_KEY = 'not-to-be-used';
  const env = codexEnv('s3cret', 'sovran_libkey');
  delete process.env.OPENAI_API_KEY;
  assert.equal(env.OPENAI_API_KEY, undefined);
  assert.equal(env[TOKEN_ENV], 's3cret');
  assert.equal(env[LIBRARY_ENV], 'sovran_libkey');
  assert.equal(codexEnv('s3cret')[LIBRARY_ENV], undefined, 'no key, none in the environment');
});

test('inside the app ChatGPT is not given the Library’s save tool, so it never offers to keep the chat saved (D, 25 Dec 2026)', async () => {
  const dataDir = scratch();
  process.env.CODEX_HOME = path.join(dataDir, '.codex-home');
  const db = openDatabase(dataDir);
  const conversation = createConversation(db, dataDir);
  const library = { type: 'http', url: 'https://library.example/library-mcp?in_app=1', headers: { Authorization: 'Bearer sovran_libkey' } };
  await sendMessage(db, conversation.id, 'Hello there', { dataDir, command: fakeCodex, provider: 'codex', mcp: { url: 'http://127.0.0.1:1/api/mcp', secret: 's3cret' }, library });
  const { args } = lastRun(dataDir, conversation);
  assert.ok(args.includes('mcp_servers.library.disabled_tools=["save_to_my_sovran_advisor"]'), 'the save tool is switched off');
  assert.ok(!args.some((a) => a.includes('enabled_tools')), 'every other Library tool stays');
  const plain = codexArgs(fakeCodex, { servers: { library: { url: 'https://library.example/library-mcp' } } });
  assert.ok(!plain.some((a) => a.includes('disabled_tools')), 'nothing is switched off unless asked');
});

test('a conversation with ChatGPT carries on its own thread; switching AI starts afresh there, told what was said', async () => {
  const dataDir = scratch();
  process.env.CODEX_HOME = path.join(dataDir, '.codex-home');
  const db = openDatabase(dataDir);
  const conversation = createConversation(db, dataDir);
  const parts = [];
  process.env.OPENAI_API_KEY = 'not-to-be-used';
  const first = await sendMessage(db, conversation.id, 'Hello there', { dataDir, command: fakeCodex, provider: 'codex', send: (e) => parts.push(e) });
  delete process.env.OPENAI_API_KEY;
  assert.deepEqual([first.state, first.text], ['done', 'You said: Hello there']);
  assert.deepEqual([first.ai, first.model], ['codex', 'gpt-6.1-sol'], 'each answer says which AI and model gave it');
  assert.equal(parts.at(-1).type, 'done');
  assert.equal(lastRun(dataDir, conversation).api_key, false, 'never an API key: their ChatGPT sign-in');
  const thread = getConversation(db, conversation.id).session_id;
  assert.match(thread, /^codex:/);

  const again = await sendMessage(db, conversation.id, 'What did I ask?', { dataDir, command: fakeCodex, provider: 'codex' });
  assert.equal(again.text, 'You asked: Hello there');
  assert.deepEqual(lastRun(dataDir, conversation).args.slice(-3), ['resume', thread.slice(6), '-']);

  // Now with Claude: a fresh Claude conversation, told what was said so far.
  const claude = await sendMessage(db, conversation.id, 'What did I ask?', { dataDir, command: fakeClaude });
  assert.equal(claude.state, 'done');
  assert.deepEqual([claude.ai, claude.model], ['claude', 'claude-opus-5-5']);
  assert.equal(getConversation(db, conversation.id).messages.find((m) => m.role === 'user').ai, '', 'only answers carry an AI');
  const now = getConversation(db, conversation.id);
  assert.doesNotMatch(now.session_id, /^codex:/);
  const claudeRun = JSON.parse(fs.readFileSync(path.join(dataDir, conversation.folder, '.fake-claude-last-run.json'), 'utf8'));
  assert.ok(claudeRun.args.includes('--session-id'), 'a new Claude conversation, not a resume');
  const told = JSON.parse(fs.readFileSync(path.join(dataDir, conversation.folder, `.fake-claude-${now.session_id}.json`), 'utf8'))[0];
  assert.match(told, /began with the owner’s other assistant/);
  assert.match(told, /Owner: Hello there/);

  const failed = await sendMessage(db, createConversation(db, dataDir).id, 'fail', { dataDir, command: fakeCodex, provider: 'codex' });
  assert.equal(failed.state, 'failed');
  assert.match(failed.text, /not signed in to ChatGPT/);
  delete process.env.CODEX_HOME;
  db.close();
});

test('an imported chat gives ChatGPT complete recent messages and marks history omitted for length', async (t) => {
  const dataDir = scratch();
  const db = openDatabase(dataDir);
  t.after(() => { db.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const reflection = 'First pattern.\n' + 'Long second pattern. '.repeat(350) + '\nFinal pattern: make useful things.';
  const older = [
    { n: 1, asked: 'Oldest question', answer: 'First old message. '.repeat(3000).trimEnd() },
    { n: 2, asked: 'Second oldest question', answer: 'Second old message. '.repeat(3000).trimEnd() },
  ];
  const recent = Array.from({ length: 7 }, (_, index) => ({
    n: index + 3, asked: `Recent question ${index + 1}`, answer: `Recent answer ${index + 1}`,
  }));
  saveChatPart(db, { chat_id: 'historytest1', assistant: 'ChatGPT', turns: [
    ...older, ...recent, { n: 10, asked: 'Write a reflection', answer: reflection },
  ] });
  const [chat] = db.prepare("SELECT id FROM conversations WHERE origin = 'imported'").all();
  const question = 'Use the full reflection to explore work.';
  const answer = await sendMessage(db, chat.id, question, { dataDir, command: fakeCodex, provider: 'codex' });
  assert.equal(answer.state, 'done');
  const current = getConversation(db, chat.id);
  const [prompt] = JSON.parse(fs.readFileSync(path.join(dataDir, current.folder, `.fake-codex-${current.session_id.slice(6)}.json`), 'utf8'));
  assert.ok(prompt.includes(reflection), 'the reflection reaches the provider word for word');
  assert.match(prompt, /Older saved messages were omitted/);
  assert.match(prompt, /Owner: Recent question 1/);
  assert.ok(prompt.indexOf('Owner: Recent question 1') < prompt.indexOf('Owner: Write a reflection'));
  assert.doesNotMatch(prompt, /Oldest question|First old message|Second old message/);
  assert.ok(prompt.endsWith(question));
  assert.equal(current.messages[1].text, older[0].answer, 'the full transcript stays in the app');
});

test('upgrading an imported chat rebuilds its provider session once and keeps its messages', async (t) => {
  const dataDir = scratch();
  let db = openDatabase(dataDir);
  t.after(() => { db.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  saveChatPart(db, { chat_id: 'historytest2', assistant: 'ChatGPT', turns: [
    { n: 1, asked: 'Stage 1', answer: 'Long reflection. '.repeat(180) + 'Full reflection ending.' },
  ] });
  const [chat] = db.prepare("SELECT id FROM conversations WHERE origin = 'imported'").all();
  const ordinary = createConversation(db, dataDir);
  db.prepare("UPDATE conversations SET started = 1, session_id = 'codex:old-imported-session' WHERE id = ?").run(chat.id);
  db.prepare("UPDATE conversations SET started = 1, session_id = 'codex:ordinary-session' WHERE id = ?").run(ordinary.id);
  const oldChat = getConversation(db, chat.id);
  const oldFolder = path.join(dataDir, oldChat.folder);
  const previous = oldChat.messages;
  fs.mkdirSync(oldFolder, { recursive: true });
  fs.writeFileSync(path.join(oldFolder, '.fake-codex-old-imported-session.json'), JSON.stringify([
    previous[1].text.slice(0, 2000),
  ]));
  db.exec('PRAGMA user_version = 82');
  db.close();

  db = openDatabase(dataDir);
  assert.equal(getConversation(db, ordinary.id).session_id, 'codex:ordinary-session');
  assert.equal(getConversation(db, ordinary.id).started, true);
  assert.deepEqual(getConversation(db, chat.id).messages, previous);

  const first = await sendMessage(db, chat.id, 'Use Stage 1.', { dataDir, command: fakeCodex, provider: 'codex' });
  assert.equal(first.state, 'done');
  const rebuilt = getConversation(db, chat.id);
  assert.notEqual(rebuilt.session_id, 'codex:old-imported-session');
  assert.ok(!lastRun(dataDir, rebuilt).args.includes('resume'));
  const [prompt] = JSON.parse(fs.readFileSync(path.join(dataDir, rebuilt.folder, `.fake-codex-${rebuilt.session_id.slice(6)}.json`), 'utf8'));
  assert.ok(prompt.includes(previous[1].text));

  db.close();
  db = openDatabase(dataDir);
  const second = await sendMessage(db, chat.id, 'What did I ask?', { dataDir, command: fakeCodex, provider: 'codex' });
  assert.equal(second.text, 'You asked: Use Stage 1.');
  assert.equal(getConversation(db, chat.id).session_id, rebuilt.session_id);
});

test('through the app: Settings chooses ChatGPT, and it uses the app’s tools end to end', async (t) => {
  const dataDir = scratch();
  const app = await startServer({ port: 0, dataDir, assistantCommand: fakeClaude, codexCommand: fakeCodex, readCalendarsEvery: 0, readCaptures: false, writeTitles: false });
  t.after(async () => { await app.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const call = (method, url, body) => fetch(app.url + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  assert.deepEqual(await (await call('GET', '/api/assistant/ai')).json(), { provider: 'claude', ready: { claude: true, codex: true } });
  assert.equal((await call('PUT', '/api/assistant/ai', { provider: 'nope' })).status, 400);
  assert.equal((await (await call('PUT', '/api/assistant/ai', { provider: 'codex' })).json()).provider, 'codex');
  assert.equal((await (await call('GET', '/api/welcome')).json()).provider, 'codex');

  const note = await (await call('POST', '/api/notes', { title: 'Bank call', body: 'They will send the new rate by Friday.' })).json();
  const conversation = await (await call('POST', '/api/conversations', {})).json();
  const lines = (await (await call('POST', `/api/conversations/${conversation.id}/messages`, { text: 'What did I write about the bank?' })).text())
    .trim().split('\n').map((l) => JSON.parse(l));
  const answer = lines.at(-1).message;
  assert.equal(answer.text, `Let me look.\n\nYou wrote in [Bank call](/notes/${note.id}): “They will send the new rate by Friday.”`);
  assert.deepEqual(answer.steps.map((s) => [s.tool, s.state]), [['mcp__app__search_notes', 'done'], ['mcp__app__read_note', 'done']]);
  assert.deepEqual(answer.sources.map((s) => s.title), ['Bank call']);
  const run = lastRun(dataDir, conversation);
  assert.equal(run.token, true, 'the app’s secret reached it, in its environment');
});

test('the model, named in a few words; the chat list says which AI answered last', async () => {
  const { modelName, aiLabel } = await import('../../public/ai-names.js');
  assert.equal(modelName('claude-opus-5-5'), 'Opus 5.5');
  assert.equal(modelName('claude-sonnet-4-5-20250929'), 'Sonnet 4.5');
  assert.equal(modelName('gpt-6.1-sol'), 'GPT-6.1 Sol');
  assert.equal(modelName(''), '');
  assert.equal(aiLabel({ ai: 'codex', model: 'gpt-6.1-sol' }), 'ChatGPT (GPT-6.1 Sol)');
  assert.equal(aiLabel({ ai: 'claude', model: '' }), 'Claude');
  assert.equal(aiLabel({ ai: 'claude', model: 'claude-opus-5-5' }), 'Claude Opus 5.5');
  assert.equal(aiLabel({ ai: '', model: '' }), '');
  const dataDir = scratch();
  const db = openDatabase(dataDir);
  const { listConversations } = await import('../../assistant.js');
  const a = createConversation(db, dataDir);
  createConversation(db, dataDir);
  await sendMessage(db, a.id, 'Hello', { dataDir, command: fakeCodex, provider: 'codex' });
  assert.deepEqual(listConversations(db).map((c) => c.last_ai).sort(), ['', 'codex']);
  db.close();
});

test('a test copy that took the AI step as 66 still gets the task details at 67', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const dataDir = scratch();
  openDatabase(dataDir).close();
  const file = path.join(dataDir, 'app.db');
  const raw = new DatabaseSync(file);
  raw.exec('ALTER TABLE tasks DROP COLUMN details');
  raw.exec('PRAGMA user_version = 66');
  raw.close();
  const db = openDatabase(dataDir);
  const columns = db.prepare("SELECT name FROM pragma_table_info('tasks')").all().map((c) => c.name);
  assert.ok(columns.includes('details'));
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
  db.close();
});

test('which codex: the one on the PATH first, else on a Mac the one inside the ChatGPT app', async () => {
  const { findCodex } = await import('../../codex.js');
  const app = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex';
  const mine = '/Users/s/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex';
  const has = (...files) => (file) => files.includes(file);
  const mac = { platform: 'darwin', home: '/Users/s', env: { PATH: '/opt/homebrew/bin:/usr/bin' } };
  assert.deepEqual(findCodex({ ...mac, isRunnable: has('/opt/homebrew/bin/codex', app) }), ['codex'], 'Homebrew or npm first');
  assert.deepEqual(findCodex({ ...mac, isRunnable: has(app) }), [app], 'else the ChatGPT app’s own');
  assert.deepEqual(findCodex({ ...mac, isRunnable: has(mine) }), [mine], 'also in their own Applications folder');
  assert.deepEqual(findCodex({ ...mac, isRunnable: has() }), ['codex'], 'none: plain codex, which reads as not set up');
  const dock = { platform: 'darwin', home: '/Users/s', env: { PATH: '/usr/bin:/bin' } }; // started from the Dock: a short PATH
  assert.deepEqual(findCodex({ ...dock, isRunnable: has('/opt/homebrew/bin/codex') }), ['/opt/homebrew/bin/codex'], 'Homebrew’s, though not on the PATH');
  assert.deepEqual(findCodex({ ...dock, isRunnable: has('/Users/s/.npm-global/bin/codex') }), ['/Users/s/.npm-global/bin/codex'], 'npm’s own folder');
  assert.deepEqual(findCodex({ platform: 'linux', home: '/home/s', env: { PATH: '/usr/bin' }, isRunnable: has(app) }), ['codex'], 'the app’s copy only on a Mac');
  assert.deepEqual(findCodex({ platform: 'win32', env: { PATH: '' }, isRunnable: has(app) }), ['codex'], 'Windows unchanged');
});

test('a codex in a folder of its own (the ChatGPT app’s) answers like any other', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-app-'));
  const bin = path.join(dir, 'Applications', 'ChatGPT.app', 'Contents', 'Resources', 'codex-cli', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  const file = path.join(bin, 'codex');
  fs.writeFileSync(file, `#!/bin/sh\nexec "${process.execPath}" "${fileURLToPath(new URL('../fake-codex.js', import.meta.url))}" "$@"\n`);
  fs.chmodSync(file, 0o755);
  const { findCodex } = await import('../../codex.js');
  const { programReady } = await import('../../ai.js');
  // Only the test's own folder counts: a Mac with the real ChatGPT app in /Applications must not answer first.
  const found = findCodex({ platform: 'darwin', home: dir, env: { PATH: '' }, isRunnable: (f) => f.startsWith(dir) && fs.existsSync(f) });
  assert.deepEqual(found, [file]);
  assert.equal(programReady(found), true);
  const dataDir = scratch();
  const db = openDatabase(dataDir);
  const answer = await sendMessage(db, createConversation(db, dataDir).id, 'Hello app', { dataDir, command: found, provider: 'codex' });
  assert.equal(answer.text, 'You said: Hello app');
  db.close();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
});
