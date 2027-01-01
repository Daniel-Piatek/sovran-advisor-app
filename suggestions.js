// Sovran Advisor suggests where a capture goes (assistant/3). After a capture is saved,
// the claude command reads it in the background, one at a time: a short title, a one-line
// summary, the notes and people it connects to (it looks those up first, with the app's
// read-only tools), then what it should become (a task with a day, a note, the journal,
// or let it go), which home in My Life it belongs to, and one line of why. The suggestion
// sits on the capture in the Inbox; nothing moves until you accept it (Enter). Saving
// never waits for it: a capture is kept at once, and if the assistant isn't available it
// keeps its raw words and is read later (on the next start, at most three tries).

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getCapture, sortCapture, letGo, updateCapture, homeOf } from './captures.js';
import { findPage } from './assistant-tools.js';
import { localDay } from './entries.js';
import { moduleOn } from './modules.js';
import { cleanName, nameKey, MAX_TAG_NAME } from './tags.js';
import { claudeEnv, DEFAULT_COMMAND } from './assistant.js';
import { codexArgs, codexEnv, lineReader } from './codex.js';

const now = () => new Date().toISOString();
const fail = (status, message) => Object.assign(new Error(message), { status });
const isDay = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text);

export const KINDS = ['task', 'note', 'journal', 'let_go'];
export const READER = 'inbox';     // the tools' name for this reader (read-only, mcp.js)
const MAX_TRIES = 3;
const READ_FOR_MS = 3 * 60_000;
const COLUMNS = 'capture_id, state, title, summary, kind, day, home_id, connects, tags, why, tries, read_at';
const MAX_SUGGESTED_TAGS = 3; // of the owner's own, and as many new ones

export function suggestionOf(db, captureId) {
  const row = db.prepare(`SELECT ${COLUMNS} FROM capture_suggestions WHERE capture_id = ?`).get(captureId);
  if (!row) return null;
  const home = row.home_id ? db.prepare('SELECT id, kind, title FROM life_items WHERE id = ? AND deleted_at IS NULL').get(row.home_id) : null;
  return { ...row, connects: JSON.parse(row.connects), tags: JSON.parse(row.tags || '[]'), tags_asked: tagsAsked(db, row), home: home ? { ...home } : null };
}

// Since 2026-12-26 (the owner's wish) every capture gets tags suggested, your own and new ones. One read before that was
// asked only for tags that clearly fit: its tags are asked for when you open it (reader.readTags), without reading it all again.
const TAGS_SINCE = 'suggestions.tags_since';
const tagsSince = (db) => db.prepare('SELECT value FROM settings WHERE key = ? AND deleted_at IS NULL').get(TAGS_SINCE)?.value?.replaceAll('"', '');
export function rememberTagsSince(db) {
  if (tagsSince(db)) return;
  const time = now();
  db.prepare(`INSERT INTO settings (id, created_at, updated_at, key, value) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted_at = NULL`).run(randomUUID(), time, time, TAGS_SINCE, JSON.stringify(time));
}
const tagsAsked = (db, row) => row.state !== 'ready' || row.kind === 'let_go' || !moduleOn(db, 'tags') || (row.read_at ?? '') >= (tagsSince(db) ?? '');

// Keeping a connection (2026-11-22, the owner's wish): the pages Sovran Advisor found for a capture are only suggested. Accept, for each
// one not taken off, writes a link to that page at the end of the capture's words, so it goes along into the note or entry the capture
// becomes and shows there under "Linked from". The suggestion stays: these are the assistant's own finds, not new words to read.
const linkWords = (text) => text.replace(/[\\\[\]]/g, '\\$&');
export function keepConnection(db, captureId, pageId) {
  const capture = getCapture(db, captureId);
  if (!capture || capture.state !== 'waiting') throw fail(404, 'No such capture');
  const offered = suggestionOf(db, captureId)?.connects.find((c) => c.id === pageId);
  const page = offered ? findPage(db, pageId) : null;
  if (!page) throw fail(400, 'That page is not one Sovran Advisor found for this capture.');
  if (capture.body.includes(`](${page.path})`)) return capture;
  return updateCapture(db, captureId, { body: `${capture.body.trimEnd()}\n\n[${linkWords(page.title)}](${page.path})` });
}

// Read it again: after its words changed.
export function forgetSuggestion(db, captureId) {
  db.prepare('DELETE FROM capture_suggestions WHERE capture_id = ?').run(captureId);
}

function keep(db, captureId, fields) {
  const time = now();
  const row = { state: 'reading', title: '', summary: '', kind: '', day: '', home_id: null, connects: '[]', tags: '[]', why: '', ...fields };
  db.prepare(`INSERT INTO capture_suggestions (id, created_at, updated_at, origin, capture_id, state, title, summary, kind, day, home_id, connects, tags, why, tries, read_at)
      VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (capture_id) DO UPDATE SET updated_at = excluded.updated_at, state = excluded.state, title = excluded.title,
      summary = excluded.summary, kind = excluded.kind, day = excluded.day, home_id = excluded.home_id,
      connects = excluded.connects, tags = excluded.tags, why = excluded.why, tries = excluded.tries, read_at = excluded.read_at`)
    .run(captureId, time, time, captureId, row.state, row.title, row.summary, row.kind, row.day, row.home_id, row.connects, row.tags, row.why,
      row.tries ?? 0, row.read_at ?? null);
}

// The tags part of what is asked: the owner's own tags, the most used first, and the new names suggested before, so that the
// same idea keeps the same name.
function tagsAsk(db) {
  const own = db.prepare(`SELECT t.name, t.description FROM tags t LEFT JOIN item_tags i ON i.tag_id = t.id AND i.deleted_at IS NULL
    WHERE t.deleted_at IS NULL GROUP BY t.id ORDER BY COUNT(i.id) DESC, t.name COLLATE NOCASE LIMIT 120`).all();
  const taken = new Set(own.map((t) => nameKey(t.name)));
  const before = new Map(); // key → { name, times }
  for (const { tags } of db.prepare("SELECT tags FROM capture_suggestions WHERE tags <> '[]' ORDER BY read_at DESC LIMIT 400").all()) {
    for (const name of JSON.parse(tags)) {
      const key = nameKey(name);
      if (!taken.has(key)) before.set(key, { name: before.get(key)?.name ?? name, times: (before.get(key)?.times ?? 0) + 1 });
    }
  }
  const ideas = [...before.values()].sort((a, b) => b.times - a.times).slice(0, 40).map((t) => t.name);
  return [
    `Tags: always suggest some, unless the capture is one to let go. Up to ${MAX_SUGGESTED_TAGS} of the owner’s own tags below that fit, spelled the same, and one to ${MAX_SUGGESTED_TAGS} new ones that are not in the list.`,
    'A new tag is one to three words for a theme or a kind of thing that will come back in other captures (such as leadership, pricing or video ideas). Not a word for this capture alone, not a person’s name, and not an own tag in other words. Nothing is put on by itself: the owner chooses.',
    ...(ideas.length ? [`New tags suggested before; when one fits, use it again, spelled the same: ${ideas.join(', ')}.`] : []),
    'The owner’s tags:',
    own.map((t) => `- ${t.name}${t.description ? ` · ${t.description.replace(/\s+/g, ' ').slice(0, 140)}` : ''}`).join('\n') || '(none yet)',
  ];
}

// Only the tags of a capture that was read before (see tags_asked).
const tagsPromptFor = (db, capture) => [
  'You suggest tags for one capture from the owner’s Inbox. Do not change anything and look nothing up: only answer.',
  'Answer with one JSON object and nothing else: {"tags": ["tag names"]}',
  ...tagsAsk(db),
  'The capture:',
  '"""',
  capture.body,
  '"""',
].join('\n');

// What the assistant is asked, with what it needs to choose a home.
function promptFor(db, capture) {
  const homes = db.prepare(`SELECT id, kind, title FROM life_items WHERE deleted_at IS NULL AND state = 'active'
    ORDER BY kind = 'project' DESC, kind = 'goal' DESC, title COLLATE NOCASE LIMIT 80`).all()
    .map((h) => `- ${h.id} (${h.kind.replace('_', ' ')}) ${h.title}`).join('\n') || '(none yet)';
  const tagsOn = moduleOn(db, 'tags');
  return [
    'You sort one capture from the owner’s Inbox. Do not change anything: only read, then answer.',
    `Today is ${new Date().toLocaleDateString('en-GB', { weekday: 'long' })}, ${localDay()}.`,
    'First look up what it connects to with mcp__app__search_notes (people, notes, projects it names). Then decide.',
    'Answer with one JSON object and nothing else:',
    '{"title": "a short title", "summary": "one line", "kind": "task" | "note" | "journal" | "let_go",',
    ' "day": "YYYY-MM-DD for a task that has a day, else empty", "home_id": "an id from the homes below, or empty",',
    ` "connects": ["ids of the notes, entries or people it connects to"],${tagsOn ? ' "tags": ["tag names"],' : ''} "why": "one short line of why"}`,
    'A task is something to do; a note is something to keep and think with; the journal is how a day went; let it go when it needs nothing.',
    ...(capture.world === 'outer' && moduleOn(db, 'tasks-plus')
      ? ['This capture is from the Outer World: something someone else made (an article, a newsletter, a link). Suggest a note to keep, or let it go; do not make it a task of the owner’s.'] : []),
    'Homes in My Life:',
    homes,
    ...(tagsOn ? tagsAsk(db) : []),
    'The capture:',
    '"""',
    capture.body,
    '"""',
  ].join('\n');
}

// The answer, checked: only what fits is kept.
// world: the capture's own. Something from the Outer World (what someone else made) is never suggested as a task of the
// owner's (Tasks in depth 7): it is a note to keep, or let go.
export function readAnswer(db, text, { world = 'inner' } = {}) {
  const match = /\{[\s\S]*\}/.exec(text ?? '');
  if (!match) return null;
  let answer;
  try { answer = JSON.parse(match[0]); } catch { return null; }
  if (!KINDS.includes(answer.kind)) return null;
  if (world === 'outer' && moduleOn(db, 'tasks-plus') && answer.kind === 'task') answer = { ...answer, kind: 'note', day: '' };
  const home = typeof answer.home_id === 'string' && answer.home_id
    ? db.prepare("SELECT id FROM life_items WHERE id = ? AND deleted_at IS NULL AND state = 'active'").get(answer.home_id) : null;
  const connects = (Array.isArray(answer.connects) ? answer.connects : []).filter((id) => typeof id === 'string').slice(0, 5)
    .map((id) => findPage(db, id)).filter(Boolean).map(({ id, kind, title, path: where }) => ({ id, kind, title, path: where }));
  return {
    title: String(answer.title ?? '').trim().slice(0, 120),
    summary: String(answer.summary ?? '').trim().slice(0, 300),
    kind: answer.kind,
    day: answer.kind === 'task' && isDay(String(answer.day ?? '')) ? answer.day : '',
    home_id: answer.kind === 'task' || answer.kind === 'note' ? home?.id ?? null : null,
    connects: JSON.stringify(connects),
    tags: JSON.stringify(suggestedTags(db, answer.tags)),
    why: String(answer.why ?? '').trim().slice(0, 200),
  };
}

// Suggested tags: at most three of the owner's own, spelled as theirs, and at most three new names. Only names are kept: an
// own one is put on when the owner accepts the suggestion in the Inbox (unless taken off there), a new one when tapped.
function suggestedTags(db, names) {
  if (!moduleOn(db, 'tags') || !Array.isArray(names)) return [];
  const seen = new Set();
  const own = [];
  const fresh = [];
  for (const raw of names) {
    if (typeof raw !== 'string') continue;
    const name = cleanName(raw.replace(/^#/, ''));
    const key = nameKey(name);
    if (!name || name.length > MAX_TAG_NAME || seen.has(key)) continue;
    seen.add(key);
    const mine = db.prepare('SELECT name FROM tags WHERE name_key = ? AND deleted_at IS NULL').get(key);
    if (mine) own.push(mine.name); else fresh.push(name);
  }
  return [...own.slice(0, MAX_SUGGESTED_TAGS), ...fresh.slice(0, MAX_SUGGESTED_TAGS)];
}

const readTagsAnswer = (db, text) => {
  try { return suggestedTags(db, JSON.parse(/\{[\s\S]*\}/.exec(text ?? '')?.[0]).tags); } catch { return null; }
};

// The reader: one capture at a time, in the background.
export function startReader({ db, dataDir, command = DEFAULT_COMMAND, ai = null, mcp, quietMs = 3000 }) {
  rememberTagsSince(db);
  const queue = [];
  const onlyTags = new Set(); // captures whose tags alone are asked for, until they are there
  const tagsFailed = new Set(); // not asked again until the app starts anew
  const later = new Map(); // capture id → timer, while its words are still being typed
  let busy = false;
  let stopped = false;
  let child = null;
  const folder = path.join(dataDir, 'assistant', READER);

  function readOne(captureId) {
    return new Promise((resolve) => {
      const capture = getCapture(db, captureId);
      if (!capture || capture.state !== 'waiting') { resolve(); return; }
      const before = suggestionOf(db, captureId);
      const tagsOnly = onlyTags.has(captureId) && before?.state === 'ready';
      if (!tagsOnly) onlyTags.delete(captureId);
      const tries = (before?.tries ?? 0) + (tagsOnly ? 0 : 1);
      if (!tagsOnly) keep(db, captureId, { state: 'reading', tries });
      fs.mkdirSync(folder, { recursive: true });
      const configDir = path.join(dataDir, 'assistant', '.mcp');
      fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
      const configFile = path.join(configDir, `${READER}.json`);
      fs.writeFileSync(configFile, JSON.stringify({ mcpServers: { app: {
        type: 'http', url: `${mcp().url}?conversation=${READER}`, headers: { Authorization: `Bearer ${mcp().secret}` },
      } } }), { mode: 0o600 });
      // The AI chosen in Settings (ai.js): Claude Code, or ChatGPT's Codex with the same two tools.
      const { provider, command: run } = ai ? ai() : { provider: 'claude', command };
      const args = provider === 'codex' ? codexArgs(run, {
        servers: { app: { url: `${mcp().url}?conversation=${READER}`, token: true } }, tools: { app: ['search_notes', 'read_note'] },
      }) : [...run.slice(1), '-p', '--output-format', 'stream-json', '--verbose', '--setting-sources', 'user', '--tools=Read,Glob,Grep', '--disable-slash-commands',
        '--mcp-config', configFile, '--strict-mcp-config', '--allowedTools', 'mcp__app__search_notes', 'mcp__app__read_note'];
      let out = '';
      let result = null;
      const reader = lineReader(provider, (event) => { if (event.type === 'result') result = event; });
      try {
        child = spawn(run[0], args, { cwd: folder, env: provider === 'codex' ? codexEnv(mcp().secret) : claudeEnv(), stdio: ['pipe', 'pipe', 'ignore'] });
      } catch {
        onlyTags.delete(captureId);
        if (tagsOnly) tagsFailed.add(captureId); else keep(db, captureId, { state: 'failed', tries });
        resolve();
        return;
      }
      const timer = setTimeout(() => child?.kill('SIGTERM'), READ_FOR_MS);
      child.stdout.on('data', (chunk) => {
        out += chunk;
        const lines = out.split('\n');
        out = lines.pop();
        for (const line of lines) reader.line(line);
      });
      child.on('error', () => {});
      child.on('close', () => {
        clearTimeout(timer);
        child = null;
        try {
          if (tagsOnly) {
            onlyTags.delete(captureId);
            const tags = result && !result.is_error ? readTagsAnswer(db, result.result) : null;
            if (!tags) tagsFailed.add(captureId);
            else if (getCapture(db, captureId)?.body === capture.body) {
              db.prepare("UPDATE capture_suggestions SET tags = ?, read_at = ?, updated_at = ? WHERE capture_id = ? AND state = 'ready'").run(JSON.stringify(tags), now(), now(), captureId);
            }
            return;
          }
          const read = result && !result.is_error ? readAnswer(db, result.result, { world: capture.world }) : null;
          const still = getCapture(db, captureId);
          if (!still || still.body !== capture.body) { /* let go, or changed meanwhile: read again */ } else if (read) {
            keep(db, captureId, { ...read, state: 'ready', tries, read_at: now() });
            // Its home starts at the one suggested, unless one was chosen already.
            if (read.home_id && !still.home_id) updateCapture(db, captureId, { home_id: read.home_id });
          } else keep(db, captureId, { state: 'failed', tries });
        } catch { /* the app is closing */ } finally { resolve(); }
      });
      child.stdin.on('error', () => {});
      child.stdin.end(tagsOnly ? tagsPromptFor(db, capture) : promptFor(db, capture));
    });
  }

  async function work() {
    if (busy) return;
    busy = true;
    while (queue.length && !stopped) await readOne(queue.shift());
    busy = false;
  }

  const add = (captureId) => {
    if (stopped || queue.includes(captureId)) return;
    queue.push(captureId);
    work();
  };

  return {
    // A capture just saved: read it now. Changed: read it once the typing has paused.
    read: (captureId, { quiet = false } = {}) => {
      onlyTags.delete(captureId);
      forgetSuggestion(db, captureId);
      clearTimeout(later.get(captureId));
      if (!quiet) { add(captureId); return; }
      later.set(captureId, setTimeout(() => { later.delete(captureId); add(captureId); }, quietMs));
    },
    // The tags of a capture read before 26 December 2026, asked for when it is opened. Answers whether they are on their way.
    readTags: (captureId) => {
      const s = suggestionOf(db, captureId);
      if (stopped || !s || s.tags_asked || tagsFailed.has(captureId)) return false;
      if (onlyTags.has(captureId) || queue.includes(captureId)) return true;
      onlyTags.add(captureId);
      add(captureId);
      return true;
    },
    // Every capture still waiting with nothing read yet, or not read after a failure.
    catchUp: () => {
      const waiting = db.prepare(`SELECT c.id FROM captures c LEFT JOIN capture_suggestions s ON s.capture_id = c.id
        WHERE c.state = 'waiting' AND c.deleted_at IS NULL AND (s.capture_id IS NULL OR s.state = 'reading' OR (s.state = 'failed' AND s.tries < ?))
        ORDER BY c.captured_at`).all(MAX_TRIES);
      for (const { id } of waiting) add(id);
    },
    idle: async () => { while (busy || queue.length) await new Promise((done) => setTimeout(done, 20)); },
    stop: () => { stopped = true; for (const timer of later.values()) clearTimeout(timer); child?.kill('SIGTERM'); },
  };
}

// Accept: the capture becomes what was suggested (as if you had chosen it), with its home.
export function acceptSuggestion(db, captureId) {
  const suggestion = suggestionOf(db, captureId);
  if (!suggestion || suggestion.state !== 'ready') throw fail(409, 'There is no suggestion to accept yet.');
  const capture = getCapture(db, captureId);
  if (!capture || capture.state !== 'waiting') throw fail(409, 'That capture is not waiting any more.');
  if (suggestion.kind === 'let_go') return { capture: letGo(db, captureId), made: null, kind: 'let_go' };
  const home = homeOf(db, capture); // the one chosen in the Inbox, which started as the suggested one
  if (suggestion.kind === 'task') {
    const text = suggestion.title || capture.body.split('\n').find((line) => line.trim())?.trim() || capture.body.trim();
    return { ...sortCapture(db, captureId, { to: 'task', task: { text: text.slice(0, 500), due: suggestion.day, home_id: home?.id ?? null } }), kind: 'task' };
  }
  if (suggestion.kind === 'note') {
    return { ...sortCapture(db, captureId, { to: 'note' }), kind: 'note' };
  }
  return { ...sortCapture(db, captureId, { to: 'journal' }), kind: 'journal' };
}
