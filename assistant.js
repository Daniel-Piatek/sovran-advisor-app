// The assistant (assistant/1): a chat inside the app where Claude Code answers. Each
// conversation has its own folder in the data folder (assistant/<id>); a message starts
// the claude command there, on the owner's own Claude plan (its login, never an API key),
// continues the same Claude conversation on every turn (--session-id the first time,
// --resume after), and streams the answer back as it arrives. Every message is a row, so
// a conversation reopened shows its history and carries on, even after the app restarts.
// Stop ends the answer under way. Its steps (the tools it uses, the files it makes) are
// kept with the answer.
// It works with the owner's notes, journal and tasks through the app's own tools over MCP
// (mcp.js, assistant-tools.js, assistant/2): only those, allowed without asking, because
// a change it was not asked for comes as a card to apply. An answer keeps its sources (the
// pages it read or linked) and its cards. A question asked from a page carries that page.

import { explicitlyRequestsDownloads, writeChatExport } from './assistant-exports.js';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { actionsOf, findPage, cancelWaits } from './assistant-tools.js';
import { NEVER_TOOLS, judgeStep, logActivity } from './permissions.js';
import { localDay } from './entries.js';
import { moduleOn } from './modules.js';
import { lifeSummary } from './life.js';
import { codexArgs, codexEnv, codexModel, lineReader, LIBRARY_ENV } from './codex.js';
import { pickArgs } from './ai-pick.js';
import { guideInstructions } from './library-guide.js';
import { namesIn } from './people-names.js';
import { stepBrief } from './offering-advisor.js';
import { sortProblem } from './ai.js';

const now = () => new Date().toISOString();
const fail = (status, message) => Object.assign(new Error(message), { status });

export const MAX_MESSAGE_LENGTH = 20_000;
export const DEFAULT_COMMAND = ['claude'];
const SAVE_EVERY_MS = 1000;
const SAVE_TOOL = 'mcp__library__save_to_my_sovran_advisor'; // inside the app the chat is kept already
const MAX_HISTORY_LENGTH = 64_000; // prior text sent when a provider starts a new session
const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
// The one line a student pastes into Claude Code or Codex to update (INSTALL.md, "updating it"); docs/updating.md says the same.
export const UPDATE_LINE = 'Update Sovran Central by following https://github.com/Daniel-Piatek/sovran-advisor-app/blob/main/INSTALL.md';
export const guide = () => [
  'You are Sovran Advisor, the assistant inside the owner’s own app, Sovran Central (notes, journal, tasks, planner, people, My Life).',
  `Today is ${new Date().toLocaleDateString('en-GB', { weekday: 'long' })}, ${localDay()}.`,
  'Answer in plain, warm words, and as fully as the question deserves: a quick question gets a short answer; a question about the Sovran teaching, their decodes or reports, their life or a choice they face gets a full, considered answer that explains the why, gives an example when it helps, and does not stop at a summary. Do not pad or repeat yourself. If the owner asks for shorter or longer answers, do that for the rest of the chat. Your own files go in this conversation’s folder.',
  'The app’s tools (mcp__app__…) reach the owner’s data: search_notes and read_note to find and read, read_journal for what they wrote on a day, in a week or over a longer time (search_notes finds at most 10 journal entries, so for a timeline or the whole journal page through read_journal and say how much you read), list_tasks for tasks.',
  'When the owner asks for a TXT, Markdown or PDF, use export_chat_file with the complete document. Set to_downloads when they explicitly ask for a copy in Downloads. The app supplies the attachment. Report the result from the tool and leave local filesystem paths out of the reply.',
  'add_task, add_note and append_to_journal only when the owner asked for that in so many words. Their settings decide whether it is done at once or waits for their approval on a card: the tool’s answer says which, and you say the same.',
  'log_interaction logs what happened with a person outside the app (a call, a coffee, a message) in one sentence, only when the owner asked; it too is done at once or waits on a card, as their settings say.',
  'reconnect_list answers who the owner should be in touch with (people with a rhythm that are due or overdue, from their logged calls and messages); read it for “who should I reconnect with?” and say who is most overdue first.',
  'Any other change (editing or tidying a note, ticking or moving a task) goes through propose_note_edit or propose_task_change. Never say something is done while it waits on a card.',
  'Steps of your own outside this conversation’s folder may need the owner’s yes; if they say no, do not try another way.',
  'To plan the week or the day with the owner: read_week or read_day, say plainly when a day holds too much, then propose each move (a task to another day, a Highlight, a time block) with propose_plan and a one-line reason. Nothing moves until they apply it.',
  'To close the day with them: read_day, ask what became of the Highlight if you do not know, then suggest the day’s line with propose_close_day. It is saved only when they approve it.',
  'With the Sovran Library connected (mcp__library__…), it holds the teaching of the owner’s mentor and, for a client, their own decodes: use its tools as the Sovran guide below says, and follow any reading note it gives.',
  // The Sovran guide (D, 13 Dec 2026; library-guide.js): when the owner brings their life, it decides, not these lines.
  'When the owner brings something from their own life, or asks about the Sovran teaching or their design, the Sovran guide below decides how you answer and when you look anything up in the Sovran Library (often: meet them and ask first, before searching it); where it and these lines differ, the guide wins. That waiting is for the Library only: when they point you to something of their own (a journal entry, a note, what they wrote this week), open it with the app’s tools before your first reply, and say so if you can’t find it. These lines keep questions about the app, their notes, tasks, calendar and Planner.',
  'The Sovran guide is for their life, the Sovran teaching and their design. For everyday work (writing, ideas, notes, a journal entry they want written down, tasks, projects, the Planner, the app) be a capable helper and give them what they asked for, with headings, lists and length as the work needs; the guide’s rules on short turns, one question and no headings do not apply there. If something personal comes up during the work, be kind about it, and turn to it only if they want to.',
  'Daniel is the owner’s teacher, not the owner: never sign or write as Daniel. Where their own name is needed and you do not know it, write [Your name].',
  'You are already inside Sovran Central: this chat is kept here. Never offer to save it to Sovran Central, and never use save_to_my_sovran_advisor.',
  // Where to look (2026-11-23, the owner's wish): the owner never has to say which place holds the answer.
  'Choose where to look yourself from the question (within what the Sovran guide says about looking things up); never ask the owner which place to search. The Sovran Quest (quest_read, when offered): their group’s weeks, each week’s homework, and what Daniel and the group said on the weekly call (search its transcripts with words). The Sovran Library: the Sovran teaching and meanings, and their own decodes. reports_read: their own Sovran reports with their highlights. The app’s own tools: their notes, journal, tasks and people. When a question spans places (homework about their own decode, say), look in each: the week first, then the library, then their own notes.',
  'When the owner asks how a part of this app works (a view, a button, a key), and docs_read is offered, read the help page with docs_read, answer from it in a few sentences and cite it as the link it gives; never guess how the app works.',
  'For the owner’s own Sovran reports (their Sovran Pattern and later ones), use reports_read when it is offered, not the library’s report reads: it gives the report with the owner’s own highlights and comments, which show what struck them. When they ask on a report’s page (/reports/<name>), that is the report they mean. Speak about a report as a mirror, not a definition.',
  // Updating (2026-11-12, the owner's wish): always known, Help pages on or off, so "how do I update?" gets the exact steps.
  'When the owner asks how to update this app (a newer or new version, an upgrade, getting the latest), you cannot do it from here, but they can with one button: Settings › Updates › Check for updates, then Update now. It keeps a whole copy of their notes first, keeps their own changes, ticks off each step and restarts the app; Go back to the version before undoes it. The app also looks every hour by itself and shows Update ready, never installing without them.',
  'If the button says it cannot (a clash with their own change to the app, no git on this computer, or anything else), give them these steps, plainly and numbered:',
  'open Claude Code, the same way they installed Sovran Central, start a new chat there, paste this one line and press Enter (with ChatGPT: Codex must run on this computer, never in the cloud, where it cannot find the app: open Terminal, type cd ~/"Sovran Advisor"; codex and press Enter, then paste the line):',
  `“${UPDATE_LINE}”. That is all: it finds the app by itself (they need not open its folder first), stops it, brings in the new version and starts it again; if it asks a question, they answer it.`,
  'Their notes, journal, people, tasks, settings and their own changes to the app are kept. When it says it is done, they reload this page. If nothing new is out, it says the app is already up to date.',
  'To go back that way, they paste “Undo the last Sovran Central update” the same way. If docs_read is offered, the Updating Sovran Central help page says the same: cite it.',
  'When you use a page, cite it as a Markdown link to its path, like [Bank call](/notes/<id>). Quote the owner’s words when they ask what they wrote.',
  'The owner chooses which AI answers here (Claude or ChatGPT) in Settings › Sovran Advisor’s AI; you cannot switch it yourself, so point them there when they ask.',
  // Making the app their own (CUSTOMISING.md): the assistant in the app cannot change the app, so it walks the owner through it.
  'When the owner wants to change the app itself (how it looks, a new box or section, a new feature), you cannot make that change from here, and say so: you have no commands, and the app is running.',
  'Walk them through it instead. Help them say clearly what they want, in their own words. Then tell them to open Claude Code in their Sovran Advisor folder',
  `(${APP_DIR}): on a Mac in Terminal, on Windows in PowerShell, type cd followed by that folder in quotes, press Enter, then type claude and press Enter;`,
  'and give them one sentence to paste there, starting with “Following CUSTOMISING.md and AGENTS.md, …”. That Claude makes the change, checks it and keeps a list of their changes in MY-CHANGES.md.',
  'If they ask how their changes stay safe: settings and their own additions are never touched by an update; a change to the app’s own files is usually combined with the update;',
  'when both changed the very same lines, Claude stops and they choose keep mine, take the new one, combine them, or not now (which undoes the update). Saying “undo the last Sovran Central update” puts the app back. Their notes are never part of any of it.',
  `The whole guide is ${path.join(APP_DIR, 'CUSTOMISING.md')}: read it when they want more.`,
].join(' ');

// What matters to the owner (pkm/3, step 4): the short My Life summary, read fresh on every
// turn while My Life is on, so the assistant knows it without asking. Off or empty: nothing.
export function lifeContext(db) {
  if (!moduleOn(db, 'life')) return '';
  const summary = lifeSummary(db, { habits: moduleOn(db, 'mylife-plus'), max: 3000 });
  if (!summary) return '';
  return ['', '', 'The owner’s My Life as it stands now (their Key Elements and, under each, the active Goals with what carries them, and the active Projects, Habits and Topics).',
    'Use it to know what matters to them; my_life gives the whole summary and read_life_item one item with its chain and open tasks.', summary].join('\n');
}

const CONVERSATION_COLUMNS = 'id, title, origin, folder, session_id, started, chat_folder_id, created_at, updated_at, deleted_at';
const MESSAGE_COLUMNS = 'id, conversation_id, role, text, steps, sources, context, state, ai, model, created_at, updated_at';
const message = (row) => ({ ...row, steps: JSON.parse(row.steps), sources: JSON.parse(row.sources), context: row.context ? JSON.parse(row.context) : null });

export function checkMessageInput(input) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return 'Send a JSON object.';
  if (typeof input.text !== 'string' || !input.text.trim()) return 'A message needs words.';
  if (input.text.length > MAX_MESSAGE_LENGTH) return `A message is at most ${MAX_MESSAGE_LENGTH} characters.`;
  if ('context' in input && input.context !== null && (typeof input.context !== 'object' || typeof input.context.path !== 'string'
    || input.context.path.length > 300 || typeof (input.context.title ?? '') !== 'string')) return 'context is { path, title }.';
  if ('pages' in input && (!Array.isArray(input.pages) || input.pages.length > 20 || input.pages.some((id) => typeof id !== 'string' || id.length > 64))) {
    return 'pages is a list of at most 20 page ids.';
  }
  return null;
}

// An answer still marked as under way when the app starts was cut off by a stop.
export function settleAnswers(db) {
  db.prepare("UPDATE chat_messages SET state = 'stopped', updated_at = ? WHERE state = 'answering'").run(now());
}

// Each with the AI that answered last in it (ai: claude, codex, or '' before that was kept).
export const listConversations = (db) => db.prepare(`SELECT ${CONVERSATION_COLUMNS},
  (SELECT ai FROM chat_messages m WHERE m.conversation_id = conversations.id AND m.role = 'assistant' AND m.ai != '' AND m.deleted_at IS NULL
    ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) AS last_ai
  FROM conversations WHERE deleted_at IS NULL ORDER BY updated_at DESC`).all().map((row) => ({ ...row, last_ai: row.last_ai ?? '', started: row.started === 1 }));

export function getConversation(db, id, { deleted = false } = {}) {
  const row = db.prepare(`SELECT ${CONVERSATION_COLUMNS} FROM conversations WHERE id = ?`).get(id);
  if (!row || (row.deleted_at && !deleted)) return null;
  const messages = db.prepare(`SELECT ${MESSAGE_COLUMNS} FROM chat_messages WHERE conversation_id = ? AND deleted_at IS NULL
    ORDER BY created_at, rowid`).all(id).map(message).map((m) => (m.role === 'assistant' ? { ...m, cards: actionsOf(db, m.id) } : m));
  return { ...row, started: row.started === 1, messages };
}

// A new conversation, with its own folder.
// chatFolderId: the chat folder it starts in (chat-folders.js), when it was started inside one.
export function createConversation(db, dataDir, { chatFolderId = null } = {}) {
  const id = randomUUID();
  const folder = path.join('assistant', id);
  fs.mkdirSync(path.join(dataDir, folder), { recursive: true });
  const time = now();
  db.prepare('INSERT INTO conversations (id, created_at, updated_at, folder, session_id, chat_folder_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, time, time, folder, randomUUID(), chatFolderId);
  return getConversation(db, id);
}

// A chat's name, as the person chooses it (1 to 80 characters); it is kept, the first question never overwrites it.
export function renameConversation(db, id, title) {
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 80) return undefined;
  if (!getConversation(db, id)) return null;
  db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(title.trim(), id);
  return getConversation(db, id);
}

// Deleting only marks it; its messages and folder stay, and Undo brings it back.
export function deleteConversation(db, id) {
  if (!getConversation(db, id)) return null;
  db.prepare('UPDATE conversations SET deleted_at = ? WHERE id = ?').run(now(), id);
  return getConversation(db, id, { deleted: true });
}

export function restoreConversation(db, id) {
  if (!getConversation(db, id, { deleted: true })) return null;
  db.prepare('UPDATE conversations SET deleted_at = NULL WHERE id = ?').run(id);
  return getConversation(db, id);
}

function addMessage(db, conversationId, role, text, state, context = null, ai = '') {
  const id = randomUUID();
  const time = now();
  db.prepare('INSERT INTO chat_messages (id, created_at, updated_at, conversation_id, role, text, state, context, ai) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, time, time, conversationId, role, text, state, context ? JSON.stringify(context) : '', ai);
  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(time, conversationId);
  return id;
}

// A question and its answer that no model gave (a call's answer from your own data, advanced/voice/6): two messages, kept
// like any others. The model's own session never saw them, so it is not told; the chat shows them.
export function addAnswered(db, conversationId, asked, answer) {
  const askedId = addMessage(db, conversationId, 'user', asked, 'done');
  if (!db.prepare('SELECT title FROM conversations WHERE id = ?').get(conversationId)?.title) {
    db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(asked.split('\n')[0].slice(0, 80), conversationId);
  }
  const answerId = addMessage(db, conversationId, 'assistant', answer, 'done');
  return { askedId, answerId };
}

const getMessage = (db, id) => {
  const found = message(db.prepare(`SELECT ${MESSAGE_COLUMNS} FROM chat_messages WHERE id = ?`).get(id));
  return found.role === 'assistant' ? { ...found, cards: actionsOf(db, id) } : found;
};

// Pages an answer links to, by their path in the app.
const LINKED = /\/(?:notes|journal\/entries|people|companies|life)\/([0-9a-f-]{36})/g;

// A step in a few words: the tool and what it works on.
function describe(name, input = {}, folder) {
  const file = input.file_path ?? input.notebook_path ?? input.path;
  const shown = file ? (path.isAbsolute(file) && file.startsWith(folder) ? path.relative(folder, file) : file) : '';
  const detail = shown || input.command || input.pattern || input.query || input.url || input.description || input.text || input.reason || '';
  return { tool: name, detail: String(detail).slice(0, 200), file: ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(name) ? shown : '' };
}

// The claude command's environment: everything but an API key, so it always uses the
// owner's own Claude login.
export function claudeEnv() {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  return env;
}

// Answers under way: conversation id → { child, stopped, tools }.
const running = new Map();
export const isAnswering = (id) => running.has(id);
// What the app's tools need for the answer under way in a conversation (mcp.js).
export const toolsFor = (conversationId) => running.get(conversationId)?.tools ?? { conversationId };

// When no provider session can be resumed, pass the latest complete messages in order.
function handoffHistory(conversation) {
  const earlier = conversation.messages.filter((message) => message.text && message.state !== 'answering');
  if (!earlier.length) return '';

  const messages = [];
  let remaining = MAX_HISTORY_LENGTH;
  for (const message of earlier.toReversed()) {
    const entry = `${message.role === 'user' ? 'Owner' : 'Assistant'}: ${message.text}`;
    if (entry.length + 2 > remaining) break;
    messages.push(entry);
    remaining -= entry.length + 2;
  }
  const origin = conversation.origin === 'imported'
    ? 'this conversation began in the owner’s own AI app (Claude or ChatGPT), which kept it here with the Sovran Library'
    : 'this conversation began with the owner’s other assistant';
  const omitted = messages.length < earlier.length
    ? ' Older saved messages were omitted because of the history length limit.'
    : '';
  return [
    `(Note from the app: ${origin}. The following is saved chat history.${omitted})`,
    ...messages.reverse(),
    '(End of saved chat history. The current request follows.)',
    '',
  ].join('\n\n');
}

// Sends a message and starts the answer. send(event) gets each part as it arrives:
// { type: 'text', text }, { type: 'step', step }, { type: 'step_done', id, error },
// { type: 'card', card }, then { type: 'done', message }. Resolves with the finished
// answer. mcp: { url, secret } of the app's tools; context: { path, title } of the page
// the question was asked on. offer: { step, sources } when the chat belongs to a step of Your Offering Unfolds
// (offering-advisor.js): it gets that step's guide and the choices so far, may only read, and send() also gets { type: 'words' }.
export function sendMessage(db, id, text, { dataDir, command = DEFAULT_COMMAND, provider = 'claude', send = () => {}, mcp = null, context = null, notes = [], library = null, images = [], pick = null, libraryGuide = null, offer = null, downloadsDirectory = null }) {
  let conversation = getConversation(db, id);
  if (!conversation) throw fail(404, 'There is no such conversation.');
  if (running.has(id)) throw fail(409, 'Sovran Advisor is still answering here. Stop it first.');
  const words = text.trim();
  addMessage(db, id, 'user', words, 'done', context);
  if (!conversation.title) db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(words.split('\n')[0].slice(0, 80), id);
  const answerId = addMessage(db, id, 'assistant', '', 'answering', null, provider === 'codex' ? 'codex' : 'claude');
  const folder = path.join(dataDir, conversation.folder);
  fs.mkdirSync(folder, { recursive: true });
  const folderReal = fs.realpathSync(folder);
  // A conversation remembers the AI it was carried on with: Codex's thread is kept as codex:<id>.
  // Carried on with the other one, it starts afresh there, told what was said so far.
  const codexThread = conversation.session_id.startsWith('codex:') ? conversation.session_id.slice(6) : null;
  const sameAI = conversation.started && (provider === 'codex') === Boolean(codexThread);
  if (!sameAI && conversation.started) {
    db.prepare('UPDATE conversations SET started = 0, session_id = ? WHERE id = ?').run(randomUUID(), id);
    conversation = { ...conversation, started: false, session_id: db.prepare('SELECT session_id FROM conversations WHERE id = ?').get(id).session_id };
  }

  let answer = '';
  const steps = [];
  const read = new Map();
  let saved = 0;
  const sourcesOf = () => {
    const linked = [...answer.matchAll(LINKED)].map((m) => findPage(db, m[1])).filter(Boolean);
    const all = new Map([...read, ...linked.map((p) => [p.id, p])]);
    return [...all.values()].map(({ id: pageId, kind, title, path: where }) => ({ id: pageId, kind, title, path: where }));
  };
  let model = ''; // the model it named: Claude Code says so as it starts; Codex in its own record of the thread
  const save = (state) => {
    db.prepare('UPDATE chat_messages SET text = ?, steps = ?, sources = ?, state = ?, model = ?, updated_at = ? WHERE id = ?')
      .run(answer, JSON.stringify(steps), JSON.stringify(sourcesOf()), state, model, now(), answerId);
    saved = Date.now();
  };
  // The app's tools, for the claude command: a config file only the app and it read.
  let mcpArgs = [];
  let mcpFile = ''; // removed again when the answer ends: it holds the Library key, which need not sit on disk once a chat is done
  if (mcp) {
    const configDir = path.join(dataDir, 'assistant', '.mcp');
    fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
    sweepOldConfigs(configDir);
    const configFile = path.join(configDir, `${id}.json`);
    mcpFile = configFile;
    fs.writeFileSync(configFile, JSON.stringify({ mcpServers: { app: {
      type: 'http', url: `${mcp.url}?conversation=${id}`, headers: { Authorization: `Bearer ${mcp.secret}` },
    }, ...(library ? { library } : {}) } }), { mode: 0o600 });
    // The Sovran Library (sovran-library.js), when the owner gave its key: read only, so allowed without asking.
    mcpArgs = ['--mcp-config', configFile, '--strict-mcp-config', '--allowedTools', library ? 'mcp__app,mcp__library' : 'mcp__app',
      '--permission-prompt-tool', 'mcp__app__approve_step'];
  }
  const asked = context ? `${words}\n\n(Asked on this page of the app: “${context.title || context.path}”, ${context.path}.)` : words;
  const noted = notes.length ? `${asked}\n\n${notes.map((n) => `(Note from the app: ${n})`).join('\n')}` : asked; // what it should know since last time, not shown as something the owner wrote
  const prompt = sameAI ? noted : handoffHistory(conversation) + noted;

  const instructions = `${guide()}${guideInstructions(libraryGuide)}${offer ? stepBrief(db, offer) : lifeContext(db)}`;
  const args = provider === 'codex' ? codexArgs(command, {
    instructions, sandbox: 'workspace-write', images,
    servers: { ...(mcp ? { app: { url: `${mcp.url}?conversation=${id}`, token: true } } : {}), ...(mcp && library ? { library: { url: library.url, token: LIBRARY_ENV } } : {}) },
    resume: sameAI ? codexThread : null,
    // Inside the app the chat is kept already: ChatGPT is not shown the Library's save tool either, nor its "keep this chat saved" offer (D, 25 Dec 2026).
    toolsOff: mcp && library ? { library: [SAVE_TOOL.replace('mcp__library__', '')] } : {},
    model: pick?.model ?? '', effort: pick?.effort ?? '', // chosen for this chat (ai-pick.js)
  }) : [
    ...command.slice(1), '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--permission-mode', 'acceptEdits', '--setting-sources', 'user', '--append-system-prompt', instructions, ...mcpArgs,
    // The model and effort chosen for this chat (ai-pick.js), only while that module is on; none for Usual.
    ...pickArgs(pick),
    // An allow-list of built-ins, by name (assistant/1): reading, finding, searching and writing its own
    // files. No shell, no web, no slash commands: the app's own tools come over MCP above.
    offer ? '--tools=' : '--tools=Read,Glob,Grep,Write', '--disable-slash-commands',
    '--disallowedTools', ...NEVER_TOOLS, ...(library ? [SAVE_TOOL] : []),
    ...(conversation.started ? ['--resume', conversation.session_id] : ['--session-id', conversation.session_id]),
  ];
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command[0], args, { cwd: folder, env: provider === 'codex' ? codexEnv(mcp?.secret, library?.headers?.Authorization?.slice(7) ?? '') : claudeEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (err) {
      answer = 'Sovran Advisor could not start.';
      save('failed');
      resolve(getMessage(db, answerId));
      return;
    }
    const run = {
      child,
      stopped: false,
      tools: {
        conversationId: id,
        messageId: answerId,
        folder: folderReal,
        requestedDownloads: !context?.from && explicitlyRequestsDownloads(words),
        downloadsDirectory,
        recordExport: (artifact, bytes) => {
          if (run.stopped || running.get(id) !== run) throw fail(409, 'This reply has stopped.');
          writeChatExport(dataDir, artifact, bytes);
        },
        finishExport: (artifact) => {
          steps.push({ id: artifact.id, tool: 'export_chat_file', file: artifact.file, detail: artifact.file,
            export: artifact, state: 'done', after: answer.length });
          save('answering');
        },
        read: (page) => {
          read.set(page.id, page);
          // The step that read it names the page, not its id.
          const step = steps.findLast((s) => ['mcp__app__read_note', 'mcp__app__read_life_item'].includes(s.tool) && !s.detail);
          if (step) step.detail = page.title;
        },
        card: (card) => send({ type: 'card', card }),
        cardWas: (card) => send({ type: 'card_was', card }), // a card of an earlier answer that changed: a newer one took its place
        cancel: () => cancelWaits(db, id),
        ...(offer ? { offer, words: (words) => send({ type: 'words', words }) } : {}),
      },
    };
    running.set(id, run);
    let result = null;
    let problem = '';
    let buffer = '';
    const handleEvent = (event) => {
      if (event.type === 'system' && event.subtype === 'init') {
        if (provider === 'codex') db.prepare('UPDATE conversations SET started = 1, session_id = ? WHERE id = ?').run(`codex:${event.session_id}`, id);
        else db.prepare('UPDATE conversations SET started = 1 WHERE id = ?').run(id);
        if (typeof event.model === 'string') model = event.model.slice(0, 100);
      } else if (event.type === 'stream_event' && event.event?.type === 'content_block_delta' && event.event.delta?.type === 'text_delta') {
        const delta = event.event.delta.text;
        if (answer && !answer.endsWith('\n') && steps.length && steps.at(-1).after === answer.length) answer += '\n\n';
        answer += delta;
        send({ type: 'text', text: delta });
        if (Date.now() - saved > SAVE_EVERY_MS) save('answering');
      } else if (event.type === 'assistant') {
        for (const part of event.message?.content ?? []) {
          if (part.type !== 'tool_use' || steps.some((s) => s.id === part.id)) continue;
          const step = { id: part.id, ...describe(part.name, part.input, folderReal), state: 'working', after: answer.length };
          // A Library search may carry the student's own words, never a name (D, 13 Dec 2026): a name from People is flagged.
          if (part.name.startsWith('mcp__library__')) {
            const names = namesIn(db, part.input);
            if (names.length) {
              step.warning = `This search to the Sovran Library carried a name: ${names.join(', ')}.`;
              logActivity(db, { kind: 'privacy', what: `A Sovran Library search carried a name from People (${names.join(', ')}).`, conversation_id: id });
            }
          }
          steps.push(step);
          send({ type: 'step', step });
        }
      } else if (event.type === 'user') {
        for (const part of event.message?.content ?? []) {
          if (part.type !== 'tool_result') continue;
          const step = steps.find((s) => s.id === part.tool_use_id);
          if (!step) continue;
          step.state = part.is_error ? 'failed' : 'done';
          // A step the floor stops inside Claude Code (its disallowed tools) is logged too.
          if (part.is_error && step.tool === 'Bash') {
            const judged = judgeStep('Bash', { command: step.detail }, { folder: folderReal });
            if (judged.verdict === 'never') logActivity(db, { kind: 'refused', what: `Step: ${judged.what}`, conversation_id: id });
          }
          send({ type: 'step_done', id: step.id, error: Boolean(part.is_error) });
        }
      } else if (event.type === 'result') {
        result = event;
      }
    };
    const reader = lineReader(provider, handleEvent);
    const handle = (line) => reader.line(line);
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) if (line.trim()) handle(line);
    });
    child.stderr.on('data', (chunk) => { if (problem.length < 2000) problem += chunk; });
    child.on('error', (err) => {
      problem = err.code === 'ENOENT' ? `The ${provider === 'codex' ? 'codex' : 'claude'} command is not installed on this computer.` : err.message;
    });
    child.on('close', (code) => {
      if (buffer.trim()) handle(buffer);
      running.delete(id);
      if (mcpFile) fs.rm(mcpFile, { force: true }, () => {});
      let state = 'done';
      if (run.stopped) state = 'stopped';
      else if (!result || result.is_error || (code !== 0 && code !== null)) {
        state = 'failed';
        const reason = (result?.is_error && result.result) || reader.state.problem || problem.trim().split('\n').filter((l) => !/^WARNING|^\d{4}-\d\d-\d\dT/.test(l))[0] || `It stopped (${code}).`;
        // A sign-in that ran out (Claude's "reached its time limit", 30 Dec 2026, a student's report): the AI's own words
        // say to type commands, so first say plainly where the steps are; its words follow, for whoever helps.
        const signedOut = sortProblem(reason, provider) === 'signed_out';
        const ai = provider === 'codex' ? 'ChatGPT' : 'Claude';
        const plain = signedOut
          ? `${ai} needs you to sign in again. Open Settings › Sovran Advisor’s AI, press Check, then press Sign in to ${ai}.\n\n(${ai} said: ${reason})`
          : reason;
        answer = answer ? `${answer}\n\n${signedOut ? plain : `(${reason})`}` : `Sovran Advisor couldn't answer: ${plain}`;
      }
      if (!answer && result?.result) answer = result.result;
      if (provider === 'codex' && !model && reader.state.thread) model = codexModel(reader.state.thread);
      for (const step of steps) if (step.state === 'working') step.state = state === 'done' ? 'done' : 'stopped';
      save(state);
      const finished = getMessage(db, answerId);
      send({ type: 'done', message: finished });
      resolve(finished);
    });
    child.stdin.on('error', () => {}); // a command that exits at once: nothing more to say
    child.stdin.end(prompt);
  });
}

// The tools' config files of answers that ended long ago (made before they were removed at the end, or left by a crash).
// A file a day old or more belongs to no answer still running: an answer never runs that long.
function sweepOldConfigs(dir) {
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return; }
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const file = path.join(dir, name);
    try { if (fs.statSync(file).mtimeMs < dayAgo) fs.rmSync(file, { force: true }); } catch { /* gone already */ }
  }
}

// Stop: ends the answer under way (what came so far is kept).
export function stopAnswer(id) {
  const run = running.get(id);
  if (!run) return false;
  run.stopped = true;
  run.tools.cancel?.();
  run.child.kill('SIGINT');
  setTimeout(() => { if (running.get(id) === run) run.child.kill('SIGTERM'); }, 2000).unref();
  return true;
}

// When the app stops: every answer is stopped and kept, then it may close.
export async function stopAll({ wait = 3000 } = {}) {
  for (const id of running.keys()) stopAnswer(id);
  const until = Date.now() + wait;
  while (running.size && Date.now() < until) await new Promise((done) => setTimeout(done, 50));
}
