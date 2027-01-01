// Destiny Quest: Your Offering Unfolds (module offering, 2026-12-25, the owner's wish): the 33 steps of a student's own
// offering, one at a time, in four stages. In each step: the teaching, what their charts say, their own notes, a talk with
// Sovran Advisor (offering-advisor.js), messages with Daniel, and the choice. Every later step knows the choices before it.
//
// The words of the steps, the Advisor's guides and which stage is open come from the Sovran cloud (cloud/offering.sql,
// action offer_page), never from this repository. Until the cloud opens a stage for this student, the page is not there.
//
// What a student does stays on this computer: every version of a choice (offer_choices), what they set aside, their notes
// and words not saved yet (offer_steps), and the talk (a Sovran Advisor chat). Three things go to Daniel: a saved choice
// (unless he switched that off for them), the chart reading their own AI wrote, and messages they write to him. The page
// says so before step 1. Notes, talks, the journal and what was set aside are never sent.
//
// A chart reading: the Sovran Library hands over this student's own readings for one step, each under a question of theirs; the
// student's own AI writes them into one short reading, in one go, with no tools. A second go, which knows nothing of the first,
// checks each line against what it was written from; the words are checked here too, and only then is it shown.
// When the student's readings in the Library are renewed, the page says so on a reading written before, and offers a new one.

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { claudeEnv, createConversation, getConversation, isAnswering, renameConversation } from './assistant.js';
import { codexArgs, codexEnv, lineReader } from './codex.js';
import { moduleOn } from './modules.js';
import { questTag } from './tags.js';
import { libraryKey, LIBRARY_URL } from './sovran-library.js';
import { splitTable } from './public/offering-table.js';

export const MAX_TEXT = 4000;
export const SOURCES = ['journal', 'own', 'notes', 'chats']; // what the Advisor may look in: the journal and their notes on the step are on at first, the rest is the student's to switch on
const READ_FOR_MS = 5 * 60_000;
const now = () => new Date().toISOString();
const fail = (status, message, code) => Object.assign(new Error(message), { status, code });

// cloud: the group's door in the Sovran cloud (group-feed.js askCloud); library: fetches a step's readings; both are
// given at start (server.js) and by the tests.
const where = { cloud: null, library: fetch, everyMs: 60_000 };
export const useOffering = (options) => Object.assign(where, options);
export const offeringOn = (db) => moduleOn(db, 'offering');

// ---- What is kept in settings ----
//   offer.page   what the cloud last gave: { open, send, page, steps, messages }
//   offer.me     { money, answers: { question id: words }, missions: [accepted: 0 the whole Quest, 1… a stage], told, opened, mission, sources, texts: { stage: words }, watched: { step: true }, share: { step: { at: the choice it was asked about, yes } } }
//   offer.wait   what still has to reach the cloud, oldest first
//   offer.marks  { step: mark }: which readings the Library has for each step now (a reading keeps the mark it was written from)
const PAGE = 'offer.page';
const ME = 'offer.me';
const WAIT = 'offer.wait';
const SAID = 'offer.said';
const MARKS = 'offer.marks';
const keptRow = (db, key) => db.prepare('SELECT value, updated_at FROM settings WHERE key = ? AND deleted_at IS NULL').get(key);
const readKept = (db, key, fallback) => {
  try { const v = JSON.parse(keptRow(db, key)?.value ?? 'null'); return v && typeof v === 'object' ? v : fallback; } catch { return fallback; }
};
const writeKept = (db, key, value) => {
  const time = now();
  db.prepare(`INSERT INTO settings (id, created_at, updated_at, key, value) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted_at = NULL`)
    .run(randomUUID(), time, time, key, JSON.stringify(value));
  return value;
};

// ---- The page from the cloud ----
const NOTHING = { open: 0, send: true, page: {}, steps: [], messages: [] };
const list = (value) => (Array.isArray(value) ? value : []);
function cleanPage(answer) {
  const steps = list(answer?.steps).filter((s) => Number.isInteger(s?.n) && s.n > 0 && typeof s.name === 'string');
  return {
    open: Number.isInteger(answer?.open) ? answer.open : 0,
    send: answer?.send !== false,
    page: answer?.page && typeof answer.page === 'object' ? answer.page : {},
    steps: steps.sort((a, b) => a.n - b.n),
    messages: list(answer?.messages).filter((m) => Number.isInteger(m?.step) && typeof m.body === 'string'),
  };
}
export const keptPage = (db) => ({ ...NOTHING, ...readKept(db, PAGE, {}) });

// Asks the cloud, at most once a minute (fresh: now). No key, no group, or a cloud that doesn't know the page yet: nothing
// is open. Offline: what was kept, marked offline.
export async function loadPage(db, { fresh = false } = {}) {
  const row = keptRow(db, PAGE);
  if (row && !fresh && Date.now() - Date.parse(row.updated_at) < where.everyMs) return keptPage(db);
  if (!where.cloud) return keptPage(db);
  let answer;
  try { answer = await where.cloud(db, { action: 'offer_page' }); } catch (err) {
    if (['nolibrary', 'nokey', 'unknown'].includes(err.code) || err.status === 401 || /Unknown action/.test(err.message)) return writeKept(db, PAGE, NOTHING);
    return { ...keptPage(db), offline: true };
  }
  const page = writeKept(db, PAGE, cleanPage(answer));
  // Daniel switched the sending on again: the choices the cloud is missing go up once more.
  for (const n of list(answer.missing)) if (shared(db, n)) waitFor(db, choiceUp(db, n));
  return page;
}

// ---- Stages and steps ----
export const stagesOf = (kept) => {
  let from = 1;
  return list(kept.page.stages).map((s, i) => { const count = Number(s.count) || 0; const stage = { ...s, number: i + 1, from, to: from + count - 1 }; from += count; return stage; });
};
const stageOf = (kept, n) => stagesOf(kept).find((s) => n >= s.from && n <= s.to);
const settled = (db, n) => Boolean(currentChoice(db, n));
// Steps that take days, like talking with people, never hold the next stage closed (the owner, 1 Jan 2027: "I want to make it
// so that stage 2 does not require step 10 to be completed, but 1 through 9, yes"). The cloud's page names them: waits: [10].
const waits = (kept) => list(kept.page.waits);
// A stage is open once the cloud opened it and every step before it is decided or left out, but for those that may wait.
export function stageOpen(db, kept, number) {
  if (number > kept.open) return false;
  return stagesOf(kept).filter((s) => s.number < number).every((s) => stepsIn(s).every((n) => waits(kept).includes(n) || settled(db, n)));
}
const stepsIn = (s) => Array.from({ length: s.to - s.from + 1 }, (_, i) => s.from + i);
export function openStep(db, value) {
  const n = Number(value);
  const kept = keptPage(db);
  const step = kept.steps.find((s) => s.n === n);
  if (!step) throw fail(404, 'There is no such step.');
  if (!stageOpen(db, kept, stageOf(kept, n)?.number ?? 99)) throw fail(409, 'This step isn’t open yet.', 'closed');
  return { n, step, kept };
}
// A step's words as this student gets them: whether they want to be paid (yes, no, not sure yet) changes a few.
export const wordsOf = (step, me) => ({ ...step, ...(step.money?.[me.money || 'u'] ?? {}) });

// ---- What the student keeps ----
const choiceOf = (row) => ({ text: row.text, left_out: row.left_out === 1, at: row.created_at });
export function currentChoice(db, n) {
  const row = db.prepare('SELECT text, left_out, created_at FROM offer_choices WHERE step = ? AND deleted_at IS NULL ORDER BY created_at DESC, rowid DESC LIMIT 1').get(n);
  return row ? choiceOf(row) : null;
}
export function allChoices(db) {
  const rows = db.prepare('SELECT step, text, left_out, created_at FROM offer_choices WHERE deleted_at IS NULL ORDER BY created_at DESC, rowid DESC').all();
  const out = {};
  for (const row of rows) (out[row.step] ??= []).push(choiceOf(row));
  return out; // { step: [the choice now, then the ones it replaced, newest first] }
}
const parse = (text) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };
const STEP_COLUMNS = 'step, aside, notes, draft, conversation_id, look, reading, reading_state';
const stepRow = (row) => ({ ...row, look: parse(row.look), reading: parse(row.reading) });
export function getStep(db, n) {
  const row = db.prepare(`SELECT ${STEP_COLUMNS} FROM offer_steps WHERE step = ? AND deleted_at IS NULL`).get(n);
  return row ? stepRow(row) : { step: n, aside: '', notes: '', draft: null, conversation_id: null, look: null, reading: null, reading_state: '' };
}
function changeStep(db, n, changes) {
  const time = now();
  db.prepare('INSERT OR IGNORE INTO offer_steps (id, created_at, updated_at, step) VALUES (?, ?, ?, ?)').run(randomUUID(), time, time, n);
  for (const [column, value] of Object.entries(changes)) {
    const kept = ['look', 'reading'].includes(column) ? (value ? JSON.stringify(value) : '') : value;
    db.prepare(`UPDATE offer_steps SET ${column} = ?, updated_at = ? WHERE step = ?`).run(kept, time, n);
  }
  return getStep(db, n);
}
export const aboutMe = (db) => {
  const me = readKept(db, ME, {});
  return { money: '', told: false, mission: null, texts: {}, ...me, missions: list(me.missions), answers: { ...(me.answers ?? {}) }, sources: { journal: true, own: true, notes: false, chats: false, ...(me.sources ?? {}) } };
};

const text = (value, max = MAX_TEXT) => {
  if (typeof value !== 'string') throw fail(400, 'Send words.');
  const words = value.replace(/\r\n/g, '\n');
  if (words.length > max) throw fail(400, `At most ${max.toLocaleString('en')} characters.`);
  return words;
};

// The answers to the questions about them (a step's `start`), what the Advisor may look in, the student's own mission.
export function setAbout(db, input) {
  const me = aboutMe(db);
  const next = { ...me };
  if ('money' in input) { if (!['y', 'n', 'u'].includes(input.money)) throw fail(400, 'Pick one of the three.'); next.money = input.money; }
  if (input.answers && typeof input.answers === 'object') {
    for (const [id, words] of Object.entries(input.answers)) if (/^[a-z][a-z0-9_-]{0,29}$/.test(id)) next.answers = { ...next.answers, [id]: text(words, 4000) };
  }
  if (input.told === true) next.told = true;
  // The student's own Watched tick under a step's film (D, 27 Dec 2026), by step number. Stays on this computer.
  if (input.watched && typeof input.watched === 'object') {
    for (const [n, on] of Object.entries(input.watched)) if (/^\d{1,2}$/.test(n) && typeof on === 'boolean') next.watched = { ...next.watched, [n]: on };
  }
  if (Number.isInteger(input.accepted) && input.accepted >= 0 && input.accepted <= 20) next.missions = [...new Set([...me.missions, input.accepted])];
  if (Number.isInteger(input.opened) && input.opened >= 0 && input.opened <= 20) next.opened = input.opened;
  if ('mission' in input) next.mission = input.mission === null ? null : text(input.mission, 600);
  if (input.sources && typeof input.sources === 'object') {
    for (const key of SOURCES) if (typeof input.sources[key] === 'boolean') next.sources = { ...next.sources, [key]: input.sources[key] };
  }
  writeKept(db, ME, next);
  return aboutMe(db);
}

// Words typed and not saved as the choice yet, the student's own notes, and what they set aside: kept as they type.
export function setStep(db, value, input) {
  const { n } = openStep(db, value);
  const changes = {};
  for (const key of ['notes', 'aside', 'draft']) if (key in input) changes[key] = key === 'draft' && input.draft === null ? null : text(input[key], key === 'notes' ? 20_000 : MAX_TEXT);
  return changeStep(db, n, changes);
}

// Saving a choice. A choice replaced stays in the history, and each later step that builds on it (the step's own list,
// from the cloud) is marked to look at again, with the words before and after. Nothing in those steps is changed.
// → { first, marked: [step numbers], finished: the stage this finished (the last one when nothing is left anywhere), or null }
export function saveChoice(db, value, input) {
  const { n, step, kept } = openStep(db, value);
  const leftOut = input?.left_out === true;
  const words = leftOut ? '' : text(input?.text ?? '').trim();
  if (!leftOut && !words) throw fail(400, 'Write your choice first.');
  const was = currentChoice(db, n);
  const stage = stageOf(kept, n);
  const same = was && was.left_out === leftOut && was.text === words;
  const time = now();
  const marked = [];
  db.exec('BEGIN');
  try {
    if (!same) db.prepare('INSERT INTO offer_choices (id, created_at, updated_at, step, text, left_out) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), time, time, n, words, leftOut ? 1 : 0);
    changeStep(db, n, { draft: null, look: null, ...('aside' in (input ?? {}) ? { aside: text(input.aside) } : {}) });
    if (was && !same) {
      for (const m of list(step.touches)) {
        const later = currentChoice(db, m);
        if (!later || later.left_out) continue;
        const before = getStep(db, m).look;
        const first = before?.step === n ? before.was : was.text; // changed twice: what it was when the later choice was made
        if (first === words) changeStep(db, m, { look: null }); // changed back: nothing left to look at
        else { changeStep(db, m, { look: { step: n, was: first, now: words } }); marked.push(m); }
      }
    }
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  waitFor(db, choiceUp(db, n));
  send(db).catch(() => {});
  const all = stagesOf(kept);
  const whole = (s) => stepsIn(s).every((m) => settled(db, m));
  return { first: !was, marked, finished: was || !stage || !whole(stage) ? null : all.every(whole) ? all.length : stage.number };
}
export function stillFits(db, value) {
  const { n } = openStep(db, value);
  return changeStep(db, n, { look: null });
}

// The short text of a stage just finished, in the student's own words once they change it.
export function setShortText(db, stage, words) {
  const me = aboutMe(db);
  writeKept(db, ME, { ...me, texts: { ...me.texts, [stage]: text(words) } });
  return aboutMe(db);
}

// ---- On its way to Daniel ----
// The words of a choice go only when the student said yes to "Send it to Daniel?" about that very choice (the owner, 27 Dec
// 2026); before that, and after a no, only that the step is decided.
export const shared = (db, n) => { const c = currentChoice(db, n); const s = aboutMe(db).share?.[n]; return Boolean(c && !c.left_out && s?.yes && s.at === c.at); };
export function shareChoice(db, value, yes) {
  const { n } = openStep(db, value);
  const c = currentChoice(db, n);
  if (!c || c.left_out) throw fail(400, 'Make your choice first.');
  const me = aboutMe(db);
  writeKept(db, ME, { ...me, share: { ...me.share, [n]: { at: c.at, yes: yes === true } } });
  waitFor(db, choiceUp(db, n));
  send(db).catch(() => {});
}
// A choice or a reading waits in offer.wait until the cloud has it, oldest first, so nothing is lost offline.
const choiceUp = (db, n) => { const c = currentChoice(db, n); return { action: 'offer_save', step: n, text: shared(db, n) ? c.text : null, left_out: c.left_out, at: c.at }; };
const sameThing = (a, b) => a.action === b.action && a.step === b.step;
function waitFor(db, item) {
  if (!where.cloud) return;
  writeKept(db, WAIT, [...readKept(db, WAIT, []).filter((x) => !sameThing(x, item)), item].slice(-200));
}
const sending = new WeakMap(); // one sender at a time
export function send(db) {
  if (!sending.has(db)) sending.set(db, sendWaiting(db).finally(() => sending.delete(db)));
  return sending.get(db);
}
// What was just saved, given a moment to arrive, so the page can say whether it did.
export const sendSoon = (db, ms = 2000) => Promise.race([send(db), new Promise((done) => { setTimeout(done, ms).unref?.(); })]).catch(() => {});
async function sendWaiting(db) {
  if (!where.cloud) return true;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (let wait = readKept(db, WAIT, []); wait.length; wait = readKept(db, WAIT, [])) {
    const [item] = wait;
    // Switched off for this student: only that the step is decided goes, never the words.
    const out = item.action === 'offer_save' && !keptPage(db).send ? { ...item, text: null } : item;
    try { await where.cloud(db, out); } catch (err) {
      if (!(err.status === 400 && err.code === 'bad')) return false; // later; only what the cloud calls wrong is let go
    }
    writeKept(db, WAIT, readKept(db, WAIT, []).filter((x) => !same(x, item)));
  }
  return true;
}
export const stillWaiting = (db) => readKept(db, WAIT, []).length;

// Messages with Daniel, each on its step. A message is sent at once, or the page says it could not be.
export async function writeToDaniel(db, value, input) {
  const { n } = openStep(db, value);
  const body = text(input?.text ?? '').trim();
  if (!body) throw fail(400, 'Write your message first.');
  if (!where.cloud) throw fail(502, 'Messages can’t be sent just now.');
  const { message } = await where.cloud(db, { action: 'offer_write', step: n, body });
  const kept = keptPage(db);
  writeKept(db, PAGE, { ...kept, messages: [...kept.messages, message].filter(Boolean) });
  return keptPage(db).messages.filter((m) => m.step === n);
}
export async function seenMessages(db, value) {
  const n = Number(value);
  const kept = keptPage(db);
  if (!kept.messages.some((m) => m.step === n && m.from_daniel && !m.read_at)) return kept.messages;
  const time = now();
  writeKept(db, PAGE, { ...kept, messages: kept.messages.map((m) => (m.step === n && m.from_daniel && !m.read_at ? { ...m, read_at: time } : m)) });
  waitFor(db, { action: 'offer_seen', step: n });
  send(db).catch(() => {});
  return keptPage(db).messages;
}

// ---- The chart reading ----
const line = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max + 1) : '');
// The AI's answer as a reading, or a problem in words. never: words of the systems, which a student doesn't see (from the
// cloud): a pattern in any case, or { exact } for one that counts only as written ("Mars", not "mars the finish").
// questions: the ones it was given to answer. better: what a second try should do better, when the reading can be used.
export function readReading(answer, never = [], questions = []) {
  const found = String(answer ?? '').match(/\{[\s\S]*\}/);
  let data;
  try { data = JSON.parse(found?.[0] ?? ''); } catch { return { problem: 'The answer was not the JSON that was asked for.' }; }
  data = data?.reading ?? data; // the check answers with what it changed, and the whole reading
  const reading = {
    more: line(data.more, 260), less: line(data.less, 260),
    parts: list(data.parts).map((p) => ({ question: line(p?.question, 120), short: line(p?.short, 280), full: line(p?.full, 1200) })),
    needs: line(data.needs, 320), watch: line(data.watch, 320), try: line(data.try, 320),
  };
  const lines = [['more', 260], ['less', 260], ['needs', 320], ['watch', 320], ['try', 320]];
  for (const [key, max] of lines) {
    if (!reading[key]) return { problem: `"${key}" is missing.` };
    if (reading[key].length > max) return { problem: `"${key}" is too long: at most ${max} characters.` };
  }
  if (reading.parts.length < 2 || reading.parts.length > 8) return { problem: '"parts" needs 2 to 8 questions.' };
  if (reading.parts.some((p) => !p.question || !p.short || !p.full)) return { problem: 'Every part needs a question, a short line and the fuller picture.' };
  if (reading.parts.some((p) => p.question.length > 120 || p.short.length > 280 || p.full.length > 1200)) return { problem: 'A part is too long.' };
  const all = JSON.stringify(reading);
  for (const w of list(never)) {
    let hit = null;
    try { hit = all.match(typeof w === 'string' ? new RegExp(`\\b(?:${w})\\b`, 'i') : new RegExp(`\\b(?:${w.exact})\\b`)); } catch { /* a pattern that can't be read stops nobody */ }
    if (hit?.[0]) return { problem: `It used the word "${hit[0]}", which the reader does not know. Say it in everyday words.` };
  }
  // Worth writing once more, never worth showing nothing for.
  const other = questions.length ? reading.parts.find((p) => !questions.includes(p.question)) : null;
  if (other) return { reading, better: `"${other.question}" is not one of the questions you were given. Use those word for word.` };
  if (/\w\s*[—–]\s*\w|\w - \w/.test(all)) return { reading, better: 'There is a dash in the middle of a sentence. Write two sentences, or use a comma.' };
  return { reading };
}

const askAgain = (problem) => (problem ? `\nYour answer before this one could not be used. ${problem} Write the whole JSON again.` : '');
const readingPrompt = (sheet, step, parts, problem) => [
  sheet,
  '',
  `The step: ${step.name}`,
  step.ask ? `What the reader decides in it: ${step.ask}` : '',
  step.job ? `What this reading must help with: ${step.job}` : '',
  '',
  'The readings to work from, each under the question it answers (the same question may have more than one):',
  ...parts.map((p) => `\nQuestion: ${p.question}\n"""\n${p.text}\n"""`),
  '',
  'Answer with this JSON alone, nothing around it:',
  '{"more": "...", "less": "...", "parts": [{"question": "...", "short": "...", "full": "..."}], "needs": "...", "watch": "...", "try": "..."}',
  askAgain(problem),
].filter((x) => x !== '').join('\n');
const checkPrompt = (check, written, reading, problem) => [check, '=====', '# The instructions the writer followed, the step, and the readings about the person', '', written,
  '=====', '# The finished reading, for you to check', '', JSON.stringify(reading), askAgain(problem)].join('\n');

// One question to the student's own AI with no tools at all, and its whole answer.
export function askOnce({ ai, dataDir, prompt, folder = 'offering' }) {
  return new Promise((resolve, reject) => {
    const cwd = path.join(dataDir, 'assistant', folder);
    fs.mkdirSync(cwd, { recursive: true });
    const { provider, command } = ai();
    const args = provider === 'codex' ? codexArgs(command) : [...command.slice(1), '-p', '--output-format', 'stream-json', '--verbose', '--setting-sources', 'user', '--tools=', '--disable-slash-commands',
      '--strict-mcp-config', '--disallowedTools', 'Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebFetch', 'WebSearch'];
    let out = '';
    let result = null;
    const reader = lineReader(provider, (event) => { if (event.type === 'result') result = event; });
    const no = () => reject(fail(502, 'Sovran Advisor couldn’t answer just now.', 'noai'));
    let child;
    try { child = spawn(command[0], args, { cwd, env: provider === 'codex' ? codexEnv() : claudeEnv(), stdio: ['pipe', 'pipe', 'ignore'] }); } catch { no(); return; }
    const timer = setTimeout(() => child.kill('SIGTERM'), READ_FOR_MS);
    child.stdout.on('data', (chunk) => { const lines = (out + chunk).split('\n'); out = lines.pop(); for (const l of lines) reader.line(l); });
    child.on('error', () => {});
    child.on('close', () => { clearTimeout(timer); if (out.trim()) reader.line(out); if (!result || result.is_error) no(); else resolve({ text: String(result.result ?? ''), ai: provider }); });
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
  });
}

// This student's own readings for one step, from the Library: { parts: [{ question, text }], mark }. The Library decides which;
// this app is never told how they were chosen. They have a door of their own, beside the Library's. No parts when their charts
// have nothing on it. The mark changes only when the parts do.
const askLibrary = (key, what) => where.library((process.env.SOVRAN_LIBRARY_URL || LIBRARY_URL).replace(/[^/]+$/, `offering-readings/${what}`), { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) });
async function stepReadings(db, n) {
  const key = libraryKey(db);
  if (!key) throw fail(409, 'Your charts need your Sovran Library key (Settings › Sovran Library).', 'nolibrary');
  let res;
  try { res = await askLibrary(key, n); } catch { throw fail(502, 'The Sovran Library can’t be reached just now.', 'offline'); }
  if (res.status === 404) return { parts: [] };
  if (res.status === 409) throw fail(502, 'The Sovran Library is updating the readings of your charts right now. Try again in a few minutes.');
  if (!res.ok) throw fail(502, 'The Sovran Library couldn’t open your readings just now.');
  const body = await res.json().catch(() => ({}));
  return { parts: list(body.parts).filter((p) => typeof p?.question === 'string' && typeof p.text === 'string' && p.text.trim()), mark: typeof body.mark === 'string' ? body.mark : '' };
}
// Which readings the Library has now, asked when the page is opened and a step has its reading, or had nothing to write it from. No
// answer changes nothing.
async function lookAtMarks(db) {
  const key = libraryKey(db);
  if (!key || !db.prepare("SELECT 1 FROM offer_steps WHERE (reading != '' OR reading_state = 'none') AND deleted_at IS NULL").get()) return;
  try {
    const res = await askLibrary(key, 'marks');
    const { marks } = res.ok ? await res.json() : {};
    if (!marks || typeof marks !== 'object') return;
    writeKept(db, MARKS, marks);
    // The Library has something for a step it had nothing for: its reading is written when the step is opened again.
    for (const { step } of db.prepare("SELECT step FROM offer_steps WHERE reading_state = 'none' AND deleted_at IS NULL").all()) if (marks[step]) changeStep(db, step, { reading_state: '' });
  } catch { /* asked again the next time */ }
}

const writing = new Map(); // step → the reading being written now, so two windows never write it twice
const unchecked = new Map(); // step → { mark, written }: a reading written but not yet checked, never shown
export function chartReading(db, value, { ai, dataDir, again = false }) {
  const { n, step, kept } = openStep(db, value);
  const have = getStep(db, n);
  if (step.no_charts) return Promise.resolve(changeStep(db, n, { reading_state: 'none' }));
  if (have.reading && !again) return Promise.resolve(have);
  if (!writing.has(n)) {
    writing.set(n, (async () => {
      const { parts, mark } = await stepReadings(db, n);
      if (!parts.length) return changeStep(db, n, { reading_state: 'none' });
      const { sheet, check, never } = kept.page;
      if (!sheet) throw fail(409, 'The reading for this step isn’t ready yet.', 'nosheet');
      // Asked, and once more when the answer can't be used or could be better. → the last one that can be shown, or null.
      const write = async (prompt) => {
        let ready = null;
        let problem = '';
        for (let turn = 0; turn < 2; turn++) {
          const answer = await askOnce({ ai, dataDir, prompt: prompt(problem) });
          const read = readReading(answer.text, never, parts.map((p) => p.question));
          if (read.reading) ready = { reading: read.reading, ai: answer.ai };
          problem = read.problem ?? read.better ?? '';
          if (!problem) break;
        }
        return ready;
      };
      const words = wordsOf(step, {});
      // A reading whose check broke down is kept here (not shown), so trying again redoes only the check (D, 25 Dec 2026, question 137).
      const held = unchecked.get(n);
      const written = held && held.mark === mark ? held.written : await write((problem) => readingPrompt(sheet, words, parts, problem));
      let ready = written;
      if (written && check) {
        // Never shown unchecked: the check is asked twice more if it breaks down, and the reading waits until one passes.
        const checkIt = () => write((problem) => checkPrompt(check, readingPrompt(sheet, words, parts, ''), written.reading, problem)).catch(() => null);
        ready = (await checkIt()) ?? (await checkIt());
        if (!ready) {
          unchecked.set(n, { mark, written });
          if (!have.reading) changeStep(db, n, { reading_state: 'failed' });
          throw fail(502, 'Your reading is still being prepared: its check didn’t finish this time. Try again in a few minutes.', 'checking');
        }
      }
      unchecked.delete(n);
      if (ready) {
        if (mark) writeKept(db, MARKS, { ...readKept(db, MARKS, {}), [n]: mark });
        const saved = changeStep(db, n, { reading: { ...ready.reading, mark }, reading_state: 'ready' });
        waitFor(db, { action: 'offer_reading', step: n, reading: ready.reading, ai: ready.ai });
        send(db).catch(() => {});
        return saved;
      }
      if (!have.reading) changeStep(db, n, { reading_state: 'failed' });
      throw fail(502, 'Your reading couldn’t be written this time. Try again in a minute.', 'reading');
    })().finally(() => writing.delete(n)));
  }
  return writing.get(n);
}

// ---- The talk in a step ----
// The step's own Sovran Advisor chat, made with the first question (or again, if it was deleted there).
export function stepChat(db, value, dataDir) {
  const { n, step } = openStep(db, value);
  const have = getStep(db, n);
  if (have.conversation_id && getConversation(db, have.conversation_id)) return have.conversation_id;
  const chat = createConversation(db, dataDir);
  renameConversation(db, chat.id, `Your Offering · ${n}. ${wordsOf(step, aboutMe(db)).name}`.slice(0, 80));
  changeStep(db, n, { conversation_id: chat.id });
  questTag(db, 'Destiny Quest', 'chat', chat.id); // and what it saves for the student gets the tag too (tags.js carryChatTags)
  return chat.id;
}
// The steps' chats so far, with their tag: for the first time the tags are made (addFirstTags).
export const stepChats = (db) => db.prepare("SELECT conversation_id AS id FROM offer_steps WHERE conversation_id != '' AND deleted_at IS NULL").all().map(({ id }) => ({ name: 'Destiny Quest', kind: 'chat', id }));
export const stepOfChat = (db, conversationId) => db.prepare('SELECT step FROM offer_steps WHERE conversation_id = ? AND deleted_at IS NULL').get(conversationId)?.step ?? null;
const WORDS = 'id, step, message_id, words, aside, used_at, created_at';
const wordsRow = (row) => ({ ...row, aside: parse(row.aside) ?? [] });
export const offeredWords = (db, n) => db.prepare(`SELECT ${WORDS} FROM offer_words WHERE step = ? AND deleted_at IS NULL ORDER BY created_at, rowid`).all(n).map(wordsRow);
export function addWords(db, n, messageId, { words, aside }) {
  const id = randomUUID();
  const time = now();
  db.prepare("INSERT INTO offer_words (id, created_at, updated_at, origin, step, message_id, words, aside) VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)").run(id, time, time, n, messageId ?? null, words, JSON.stringify(aside));
  return wordsRow(db.prepare(`SELECT ${WORDS} FROM offer_words WHERE id = ?`).get(id));
}
// "Use these words": they go into the choice's box, not saved yet; what came up and wasn't used is added under What I set
// aside. Only lines are added there: nothing the student typed is changed.
export function useWords(db, value, id) {
  const { n, step } = openStep(db, value);
  const row = offeredWords(db, n).find((w) => w.id === id);
  if (!row) throw fail(404, 'Those words are no longer there.');
  const { aside } = getStep(db, n);
  const more = row.aside.filter((idea) => !aside.includes(idea));
  db.prepare('UPDATE offer_words SET used_at = ?, updated_at = ? WHERE id = ?').run(now(), now(), id);
  const { words, answers } = splitTable(step, row.words); // what belongs in the step's table goes into its fields
  if (answers) setAbout(db, { answers: Object.fromEntries(Object.entries(answers).filter(([, said]) => said)) });
  return changeStep(db, n, { draft: words, aside: [aside.trimEnd(), ...more].filter(Boolean).join('\n').slice(0, MAX_TEXT) });
}
export function stepTalk(db, value) {
  const { n } = openStep(db, value);
  const { conversation_id: id } = getStep(db, n);
  const chat = id ? getConversation(db, id) : null;
  return {
    conversation_id: chat?.id ?? null, answering: chat ? isAnswering(chat.id) : false, words: offeredWords(db, n),
    messages: (chat?.messages ?? []).map(({ id: messageId, role, text: said, state }) => ({ id: messageId, role, text: said, state })),
  };
}

// The short text that opens a finished stage: the student's own AI puts the choices into a few sentences to read aloud.
const shortening = new Map();
export function shortText(db, stage, { ai, dataDir }) {
  const number = Number(stage);
  const kept = keptPage(db);
  if (!stageOpen(db, kept, number)) throw fail(409, 'This stage isn’t open yet.');
  const me = aboutMe(db);
  if (me.texts[number]) return Promise.resolve(me);
  const choices = kept.steps.map((s) => [s, currentChoice(db, s.n)]).filter(([, c]) => c && !c.left_out);
  if (!choices.length) throw fail(409, 'There are no choices to put together yet.');
  if (!shortening.has(number)) {
    shortening.set(number, askOnce({ ai, dataDir, prompt: [
      'A student is creating their own offering, step by step. These are the choices they saved, in their own words:', '',
      ...choices.map(([s, c]) => `${s.n}. ${wordsOf(s, me).name}: ${c.text}`), '',
      'Put them together as one short text of 3 to 5 sentences that the student can read aloud to say what their offering is. Use "I" and "we" as the choices do.',
      'Keep their words. Add nothing that is not in the choices: no praise, no selling, no promises. Answer with the text alone.',
    ].join('\n') }).then((answer) => {
      const words = answer.text.trim().replace(/^["“]+|["”]+$/g, '').slice(0, MAX_TEXT);
      if (!words) throw fail(502, 'The short text couldn’t be written just now.');
      return setShortText(db, number, words);
    }).finally(() => shortening.delete(number)));
  }
  return shortening.get(number);
}

// ---- What the page shows ----
// The page asks the cloud first; what comes back after a change the student makes is what this computer has (keptOffering).
export async function offeringPage(db) {
  await sendSoon(db, 3000);
  const [{ offline = false }] = await Promise.all([loadPage(db, { fresh: true }), lookAtMarks(db)]);
  return keptOffering(db, { offline });
}
export function keptOffering(db, { offline = false } = {}) {
  const kept = keptPage(db);
  if (!kept.open) return { open: 0, offline };
  const steps = {};
  const marks = readKept(db, MARKS, {});
  const older = (n, reading) => Boolean(reading?.mark && marks[n] && marks[n] !== reading.mark); // written before the Library's were renewed
  for (const row of db.prepare(`SELECT ${STEP_COLUMNS} FROM offer_steps WHERE deleted_at IS NULL`).all()) { const { step, conversation_id: chat, ...rest } = stepRow(row); steps[step] = { ...rest, talked: Boolean(chat), older: older(step, rest.reading) }; }
  // The Advisor's guides, the reading sheet with its words and each reading's job are for the AI, never for the page.
  const { sheet, check, never, shared, ...page } = kept.page;
  return {
    open: kept.open, send: kept.send, offline, page, stages: stagesOf(kept).map((s) => ({ ...s, open: stageOpen(db, kept, s.number), here: s.number <= kept.open })), words: kept.steps.map(({ guide, job, ...s }) => s),
    choices: allChoices(db), steps, me: aboutMe(db), messages: kept.messages, waiting: stillWaiting(db),
  };
}
// ---- The Destiny Quest on go Sovran (the owner, 1 Jan 2027: "We're not building a phone app. We're just trying to give people
// access that can help them"; his answer to question 162, "small companion", and the sketch he approved) ----
// A copy for the phone's shelf (phone-shelf.js), sealed there with the key only this computer and the phone have, as the
// reports are: where the student is, each open step's film and Your Turn, their own choices, the chart readings already
// written, and Daniel's messages. Read only. Choosing, the tables, the talk with Sovran Advisor and the notes stay here:
// the Advisor is the student's own AI on this computer, and notes are not for go Sovran (his answer to question 131).
// null: the module is off, or nothing is open yet.
export function offeringShelf(db) {
  if (!offeringOn(db)) return null;
  const kept = keptPage(db);
  if (!kept.open) return null;
  const me = aboutMe(db);
  const choices = allChoices(db);
  const rows = Object.fromEntries(db.prepare(`SELECT ${STEP_COLUMNS} FROM offer_steps WHERE deleted_at IS NULL`).all().map((row) => [row.step, stepRow(row)]));
  const stages = stagesOf(kept).map((s) => ({ title: String(s.title ?? ''), target: s.target ?? null, from: s.from, to: s.to, open: stageOpen(db, kept, s.number) }));
  const isOpen = (n) => Boolean(stages.find((s) => n >= s.from && n <= s.to)?.open);
  const steps = kept.steps.map((raw) => {
    const s = wordsOf(raw, me);
    if (!isOpen(s.n)) return { n: s.n, name: s.name };
    const c = choices[s.n]?.[0];
    const f = s.film?.playback_id && s.film.token ? { playback_id: s.film.playback_id, token: s.film.token, thumb: s.film.thumb ?? null, duration: s.film.duration ?? null } : null;
    const r = rows[s.n]?.reading;
    return { n: s.n, name: s.name, ...(f ? { film: f } : {}), ...(s.turn ? { turn: s.turn } : { teach: list(s.teach) }),
      no_charts: Boolean(s.agree || s.no_charts || rows[s.n]?.reading_state === 'none'),
      ...(r ? { reading: { more: r.more, less: r.less, needs: r.needs, watch: r.watch, try: r.try, parts: list(r.parts).map((x) => ({ question: x.question, short: x.short, full: x.full })) } } : {}),
      ...(c ? { choice: { text: c.left_out ? '' : splitTable(s, c.text).words, whole: c.left_out ? '' : c.text, left_out: c.left_out, at: c.at, sent: shared(db, s.n) } } : {}) };
  });
  return { open: kept.open, stages, steps, ...howFar(db, kept), waits: waits(kept), card: list(kept.page.card),
    messages: kept.messages.map((m) => ({ id: m.id, step: m.step, from_daniel: Boolean(m.from_daniel), body: m.body, at: m.at, read_at: m.read_at ?? null })) };
}
// Daniel's messages on a step were read on the phone (a sealed note, kind offer_seen): as read here.
export const takePhoneSeen = (db, note) => { const n = Number(note.step); if (offeringOn(db) && Number.isInteger(n) && n > 0) return seenMessages(db, n); return null; };

// Daniel's messages this computer hasn't said yet, as alerts (server.js, GET /api/alerts): each is said once.
export function newMessageAlerts(db) {
  const unread = offeringOn(db) ? keptPage(db).messages.filter((m) => m.from_daniel && !m.read_at) : [];
  const said = new Set(readKept(db, SAID, []));
  const fresh = unread.filter((m) => !said.has(m.id));
  if (fresh.length) writeKept(db, SAID, unread.map((m) => m.id));
  return fresh.map((m) => ({ id: `offering-${m.id}`, kind: 'offering', title: `Daniel wrote to you on step ${m.step}`,
    body: m.body.length > 140 ? `${m.body.slice(0, 139).trimEnd()}…` : m.body, path: `/destiny-quest/step-${m.step}?messages`, action: m.wants_answer ? 'Read and answer' : 'Read' }));
}
// How far they are, for Your Quests: { decided, total, next (the step to go on with, 0: none open), stage_title (its stage) }.
function howFar(db, kept) {
  if (!kept.open) return {};
  const choices = allChoices(db);
  const steps = kept.steps.map((s) => s.n);
  const open = steps.filter((n) => !choices[n] && stageOpen(db, kept, stageOf(kept, n)?.number));
  const next = open.find((n) => !waits(kept).includes(n) || !steps.some((m) => m > n && choices[m])) ?? open[0]; // as nextStep on the page
  const at = stageOf(kept, next ?? steps.find((n) => !choices[n]) ?? steps.at(-1));
  return { decided: steps.filter((n) => choices[n]).length, total: steps.length, next: next ?? 0, stage_title: at?.title ?? '' };
}
// For the sidebar and Your Quests: is the page there, how many steps have a message from Daniel not read yet, and has a stage opened that
// they haven't been in (me.opened: the last one the page showed them).
export async function offeringState(db) {
  if (!offeringOn(db)) return { open: 0, unread: 0, stage: false };
  const kept = await loadPage(db);
  return { open: kept.open, unread: kept.open ? new Set(kept.messages.filter((m) => m.from_daniel && !m.read_at).map((m) => m.step)).size : 0,
    stage: stagesOf(kept).filter((s) => stageOpen(db, kept, s.number)).length > (aboutMe(db).opened ?? 0), ...howFar(db, kept) };
}
