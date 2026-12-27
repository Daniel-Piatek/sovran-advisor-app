// The Sovran Quest page (module quest, 2026-11-23, the owner's wish): a Quest group's weeks, newest first. Each week has
// the daily practice (a plain link to Xperiencify, which keeps the reminders and points), the homework in the guide's
// words, and the weekly group call (its transcript to read and search, and the replay in Google Drive).
//
// For each piece of homework a student can start a journal entry or a Sovran Advisor chat. The entry lives only in the
// Journal and the chat only in Sovran Advisor: this file keeps links to them (quest_work), never copies, and shows them
// back in the "Your work" column. The entry and the chat are named "Sovran Quest · Week 2 · Homework 1", which is also how
// Sovran Advisor can gather a student's Quest work later. Done is a private tick per piece (quest_marks), kept on this
// computer and sent nowhere.
//
// Where the weeks come from is set at start (useQuest): in APP Daniel, the weeks the guide published (quest-weeks.js);
// in Sovran Central, the group's Quest shelf in the Sovran cloud (cloudWeeks, cloud/quest.sql). A week looks the same from either:
//   { group, number, title, call_on, practice_url, replay_url, homework: [{ text, where }], transcript }
// where is journal, advisor or elsewhere: which start the piece offers.

import { randomUUID } from 'node:crypto';
import { moduleOn } from './modules.js';
import { createEntry, localDay } from './entries.js';
import { createConversation, renameConversation } from './assistant.js';
import { plainWords } from './links.js';
import { questTag } from './tags.js';

export const WHERE = ['journal', 'advisor', 'elsewhere'];
const now = () => new Date().toISOString();
const fail = (status, message) => Object.assign(new Error(message), { status });

// transcript: one week's transcript, asked for only when it is read or searched (Sovran Central keeps no copy of it).
// cloud: the group's door in the Sovran cloud (group-feed.js askCloud), for the rings shared with the student's phone;
// none in APP Daniel and in tests that don't give one.
// lessons: one week's lesson films' words, by film id (APP Daniel sends them in the week; the cloud gives them only when
// one is read, cloud/quest.sql quest_transcript, 2026-12-04).
const where = { weeks: async () => [], transcript: async (db, w) => w.transcript ?? '', lessons: async (db, w) => w.film_transcripts ?? {}, guide: false, cloud: null };
export const useQuest = (options) => Object.assign(where, options);
export const questOn = (db) => moduleOn(db, 'quest');

export const weekKey = (group, number) => `${group}-${number}`;
// What a week is called: "Week 6", or the name APP Daniel sends with it (label): "INTERMISSION" for the weeks between the two
// halves, and "Week 7" for the week after it, whose own number is 8 (2026-12-25, the owner: "Instead of calling it Week 7, call
// it 'INTERMISSION'"). The number stays what everything is kept and linked by.
export const weekName = (w) => String(w?.label || `Week ${w?.number}`).slice(0, 40);
// week: the week, or only its number
export const labelOf = (week, piece) => `Sovran Quest · ${weekName(typeof week === 'object' ? week : { number: week })} · Homework ${piece}`;

// "Sat 21 Nov" from a day or a time.
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDay(text) {
  const day = String(text ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  const d = new Date(`${day}T12:00:00Z`);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

// Which lesson films of a week have words to read: the cloud names them (lesson_transcripts), APP Daniel's week holds them.
const lessonIds = (w) => (Array.isArray(w.lesson_transcripts) ? w.lesson_transcripts.filter((x) => typeof x === 'string')
  : w.film_transcripts && typeof w.film_transcripts === 'object' ? Object.keys(w.film_transcripts) : []);

// Sovran Central: the weeks from the group's Quest shelf in the Sovran cloud (group-feed.js questWeeks), asked at most
// once a minute and kept here, so the page and Sovran Advisor still have them when this computer is offline. A key in
// no group, or no key: no weeks. → [week]
const CACHE = 'quest.weeks';
export async function cloudWeeks(db, ask, { everyMs = 60_000 } = {}) {
  const row = db.prepare('SELECT value, updated_at FROM settings WHERE key = ? AND deleted_at IS NULL').get(CACHE);
  let kept = null;
  try { kept = row ? JSON.parse(row.value) : null; } catch { kept = null; }
  if (Array.isArray(kept) && Date.now() - Date.parse(row.updated_at) < everyMs) return kept;
  let weeks;
  let own = ''; // the student's own daily practice link, which Daniel added for them alone (2026-11-24)
  try { ({ weeks, practice_url: own = '' } = await ask(db)); } catch (err) {
    if (err.status === 401 || err.code === 'nolibrary') weeks = [];
    else return Array.isArray(kept) ? kept : [];
  }
  // Never a transcript here: it stays in the cloud and is asked for when read or searched.
  // Their own practice link, when Daniel added one, stands in for the week's: Open today's practice opens it.
  weeks = Array.isArray(weeks) ? weeks.filter((w) => w && typeof w === 'object').map(({ transcript, film_transcripts: lessons, ...w }) => ({
    ...w, has_transcript: Boolean(w.has_transcript || transcript), lesson_transcripts: lessonIds({ ...w, film_transcripts: lessons }), ...(typeof own === 'string' && /^https:\/\//.test(own) ? { practice_url: own } : {}) })) : [];
  const time = now();
  db.prepare(`INSERT INTO settings (id, created_at, updated_at, key, value) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted_at = NULL`)
    .run(randomUUID(), time, time, CACHE, JSON.stringify(weeks));
  return weeks;
}

async function allWeeks(db) {
  const weeks = await where.weeks(db);
  return (Array.isArray(weeks) ? weeks : []).filter((w) => w && Number.isInteger(w.number)).sort((a, b) => b.number - a.number);
}
async function oneWeek(db, number) {
  const week = (await allWeeks(db)).find((w) => w.number === Number(number));
  if (!week) throw fail(404, 'There is no such week.');
  return week;
}
function onePiece(week, piece) {
  const n = Number(piece);
  const homework = week.homework?.[n - 1];
  if (!Number.isInteger(n) || !homework) throw fail(404, 'There is no such piece of homework.');
  return { n, homework };
}

// The name the guide gave a piece ("My Life Story", 2026-12-26, the owner's wish: a chat's name says what is in it), or none.
const nameOf = (h) => (typeof h?.name === 'string' ? h.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '');

// The links to what was started from one piece: entries and chats still there, oldest first.
export function workOf(db, key, piece) {
  const rows = db.prepare('SELECT kind, item_id, created_at FROM quest_work WHERE week_key = ? AND piece = ? AND deleted_at IS NULL ORDER BY created_at, rowid').all(key, piece);
  const out = [];
  for (const row of rows) {
    if (row.kind === 'entry') {
      const entry = db.prepare('SELECT id, day FROM journal_entries WHERE id = ? AND deleted_at IS NULL').get(row.item_id);
      if (entry) out.push({ kind: 'entry', id: entry.id, href: `/journal/entries/${entry.id}`, label: `Journal · ${shortDay(entry.day)}` });
    } else {
      const chat = db.prepare('SELECT id, created_at FROM conversations WHERE id = ? AND deleted_at IS NULL').get(row.item_id);
      if (chat) out.push({ kind: 'chat', id: chat.id, href: `/assistant/${chat.id}`, label: `Advisor chat · ${shortDay(chat.created_at)}` });
    }
  }
  return out;
}
const isDone = (db, key, piece) => Boolean(db.prepare('SELECT 1 FROM quest_marks WHERE week_key = ? AND piece = ? AND deleted_at IS NULL').get(key, piece));

// Where a piece stands, as the "Your work" marker says it.
function standing(done, work) {
  if (done) return { state: 'done', words: 'Done' };
  if (!work.length) return { state: 'new', words: 'Not started' };
  const entries = work.filter((w) => w.kind === 'entry').length;
  const chats = work.length - entries;
  const parts = [entries ? `${entries} ${entries === 1 ? 'entry' : 'entries'}` : '', chats ? `${chats} ${chats === 1 ? 'chat' : 'chats'}` : ''].filter(Boolean);
  return { state: 'progress', words: `In progress · ${parts.join(', ')}` };
}

// ---- The new Quest on the computer (2026-11-28, the owner's design: Lessons, Every day, This week, Group Calls) ----
// What this student did is kept on this computer, in settings, like the phone keeps its own:
//   quest.ticks   { weekKey: { day: { practiceId: count } } }      the rings on Every day (shared with the phone: syncTicks)
//   quest.films   { filmId: { at, max, done, mine }, last: { week, film } }  where each lesson was left, which was last,
//                 and the student's own Watched tick (mine)
//   quest.tmarks  { key: [{ id, quote, prefix, suffix, comment, at, updated_at }] }  highlights on a transcript (shared
//                 with the phone: changeTranscriptMark, takePhoneTmark, questShelf)
const readKept = (db, key, fallback) => {
  const row = db.prepare('SELECT value FROM settings WHERE key = ? AND deleted_at IS NULL').get(key);
  try { const v = row ? JSON.parse(row.value) : null; return v && typeof v === 'object' ? v : fallback; } catch { return fallback; }
};
const writeKept = (db, key, value) => {
  const time = now();
  db.prepare(`INSERT INTO settings (id, created_at, updated_at, key, value) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted_at = NULL`)
    .run(randomUUID(), time, time, key, JSON.stringify(value));
  return value;
};
const KEY_RE = /^[A-Za-z0-9_-]{1,20}-\d{1,3}$/;
const ID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const questKept = (db) => ({ ticks: readKept(db, 'quest.ticks', {}), films: readKept(db, 'quest.films', {}), tmarks: readKept(db, 'quest.tmarks', {}) });

// The rings are shared with the student's phone through the cloud (cloud/quest-ticks.sql, 2026-11-28, the owner's wish).
// A ring changed here waits in quest.ticks-wait until the cloud has it (sent in order, oldest first); when nothing waits,
// the cloud's rings are read and kept here, so a tick made on go Sovran shows on this computer too.
// The same line carries a lesson watched to the end and a homework marked Done (or not Done again), for Daniel's
// summary of each student (cloud/quest-summary.sql): only the mark, never what the student wrote.
const WAIT = 'quest.ticks-wait';
const MARKS_UP = 'quest.marks-up'; // the homework Done before the summary was there has been sent once
const sameThing = (a, b) => (a.action === 'quest_mark'
  ? b.action === 'quest_mark' && a.week === b.week && a.kind === b.kind && a.item === b.item
  : b.action !== 'quest_mark' && a.week === b.week && a.day === b.day && a.practice === b.practice);
function waitFor(db, item) {
  const wait = readKept(db, WAIT, []);
  writeKept(db, WAIT, [...(Array.isArray(wait) ? wait : []).filter((x) => !sameThing(x, item)), item].slice(-500));
}
const sending = new WeakMap(); // one sender at a time: a second ask waits for the one already on its way
export function sendTicks(db) {
  if (!sending.has(db)) sending.set(db, sendWaiting(db).finally(() => sending.delete(db)));
  return sending.get(db);
}
async function sendWaiting(db) {
  if (!where.cloud) return true;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (let wait = readKept(db, WAIT, []); Array.isArray(wait) && wait.length; wait = readKept(db, WAIT, [])) {
    const t = wait[0];
    try { await where.cloud(db, { action: 'quest_tick', ...t }); } catch (err) {
      // Offline, no key yet, or a cloud that doesn't keep rings yet: tried again later. Refused as wrong: let go
      // (and a mark the cloud refuses for any reason, so it never holds up the rings behind it).
      if (!(err.status === 400 && (err.code === 'bad' || t.action === 'quest_mark'))) return false;
    }
    writeKept(db, WAIT, readKept(db, WAIT, []).filter((x) => !same(x, t))); // a newer count for the same ring stays
  }
  return true;
}
// A lesson watched or a homework Done, on its way to the cloud.
function waitMark(db, week, kind, item, done) {
  if (!where.cloud || !KEY_RE.test(String(week))) return;
  waitFor(db, { action: 'quest_mark', week, kind, item: String(item), done: Boolean(done) });
  sendTicks(db).catch(() => {});
}
export async function syncTicks(db) {
  if (!where.cloud) return false;
  if (!readKept(db, MARKS_UP, null)) {
    for (const m of db.prepare('SELECT week_key, piece FROM quest_marks WHERE deleted_at IS NULL').all()) {
      if (KEY_RE.test(m.week_key)) waitFor(db, { action: 'quest_mark', week: m.week_key, kind: 'homework', item: String(m.piece), done: true });
    }
    writeKept(db, MARKS_UP, { at: now() });
  }
  if (!(await sendTicks(db))) return false;
  try {
    const got = await where.cloud(db, { action: 'quest_ticks' });
    if (got && got.ticks && typeof got.ticks === 'object' && !Array.isArray(got.ticks)) { writeKept(db, 'quest.ticks', got.ticks); return true; }
  } catch { /* offline: the rings kept here */ }
  return false;
}

// A ring on Every day: how many times today's (or an earlier day's) practice was done. → { week, day, practice, count }
// stop: it is the week's STOP Training (so the phone's reminder for that time is skipped).
export function setTick(db, { week, day, practice, count, stop } = {}) {
  if (!KEY_RE.test(String(week)) || !DAY_RE.test(String(day)) || !ID_RE.test(String(practice))) throw fail(400, 'Which practice, which day?');
  const n = Number(count);
  if (!Number.isInteger(n) || n < 0 || n > 9) throw fail(400, 'A count from 0 to 9.');
  if (day > localDay()) throw fail(400, 'A day to come can’t be ticked yet.');
  const ticks = readKept(db, 'quest.ticks', {});
  const w = { ...(ticks[week] ?? {}) };
  w[day] = { ...(w[day] ?? {}), [practice]: n };
  writeKept(db, 'quest.ticks', { ...ticks, [week]: w });
  if (where.cloud) {
    waitFor(db, { week, day, practice, count: n, stop: stop === true });
    sendTicks(db).catch(() => {});
  }
  return { week, day, practice, count: n };
}
// Where a lesson was left: the furthest point, and watched once nearly all of it was seen. → the film's state
// mine: the student's own tick, "I've watched it" (D, 27 Dec 2026: "so that they know for their own purposes"). true or
// false once they have ticked or unticked it; until then the tick follows done. It stays on this computer: never sent to
// the cloud, so it changes nothing on Daniel's summary, which goes by done alone.
export function setFilm(db, id, { at, max, done, week, mine } = {}) {
  if (!ID_RE.test(String(id))) throw fail(400, 'Which lesson?');
  const films = readKept(db, 'quest.films', {});
  const was = films[id] ?? { at: 0, max: 0, done: false };
  const num = (x, d) => (Number.isFinite(Number(x)) && Number(x) >= 0 ? Math.min(Number(x), 36000) : d);
  const next = { at: num(at, was.at), max: Math.max(was.max, num(max, 0), num(at, 0)), done: Boolean(was.done || done) };
  if (typeof mine === 'boolean') next.mine = mine; else if (typeof was.mine === 'boolean') next.mine = was.mine;
  writeKept(db, 'quest.films', { ...films, [id]: next, ...(KEY_RE.test(String(week)) ? { last: { week, film: id } } : {}) });
  if (next.done && !was.done) waitMark(db, week, 'film', id, true); // watched to the end: Daniel sees it on his summary
  return next;
}
// The highlights on one transcript (2026-12-04, the owner's "ok, build it": they follow the student between this computer
// and go Sovran). Kept here, under quest.tmarks, by the transcript's key: a call's is its week key ("SQ01-2"); a lesson's,
// once lessons have transcripts, is the week key, "~" and the film's id ("SQ01-2~abc"). Each mark: { id, quote, prefix,
// suffix, comment, at (made), updated_at (last changed) }. The phone sends what it did as sealed notes (takePhoneTmark)
// and reads the whole list back from its sealed shelf (questShelf); nothing of it is ever kept in the cloud unsealed.
// A removed highlight's id is remembered (quest.tmarks-gone), so a late note from the phone never brings it back.
export const TKEY_RE = /^[A-Za-z0-9_-]{1,20}-\d{1,3}(?:~[A-Za-z0-9_.:-]{1,80})?$/;
const GONE = 'quest.tmarks-gone';
const cleanMark = (m, time = now()) => ({
  id: String(m?.id ?? '').slice(0, 80), quote: String(m?.quote ?? '').slice(0, 2000), prefix: String(m?.prefix ?? '').slice(0, 64),
  suffix: String(m?.suffix ?? '').slice(0, 64), comment: String(m?.comment ?? '').trim().slice(0, 4000),
  at: String(m?.at ?? time).slice(0, 40), updated_at: String(m?.updated_at ?? m?.at ?? time).slice(0, 40),
});
const marksAll = (db) => readKept(db, 'quest.tmarks', {});
const keepWeekMarks = (db, k, list) => { writeKept(db, 'quest.tmarks', { ...marksAll(db), [k]: list }); return list; };
function forget(db, id, time) {
  const gone = readKept(db, GONE, {});
  const next = Object.entries({ ...gone, [id]: time }).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, 3000);
  writeKept(db, GONE, Object.fromEntries(next));
}
const checkKey = (k) => { if (!TKEY_RE.test(String(k))) throw fail(400, 'Which transcript?'); };

// All the highlights on one transcript at once (the older way, kept for a page not yet reloaded). → the list kept
export function setTranscriptMarks(db, week, marks) {
  checkKey(week);
  if (!Array.isArray(marks) || marks.length > 500) throw fail(400, 'A list of highlights.');
  const time = now();
  const had = new Map((marksAll(db)[week] ?? []).map((m) => [m.id, m]));
  const clean = marks.map((m) => cleanMark(m, time)).filter((m) => m.id && m.quote)
    .map((m) => { const was = had.get(m.id); return was && was.comment === m.comment ? { ...m, updated_at: was.updated_at ?? was.at ?? m.updated_at } : { ...m, updated_at: was ? time : m.updated_at }; });
  for (const id of had.keys()) if (!clean.some((m) => m.id === id)) forget(db, id, time);
  return keepWeekMarks(db, week, clean);
}
// One highlight added, its comment changed, or removed: on this page (server.js) and from the phone alike.
// op: { op: 'add', mark } | { op: 'comment', id, comment } | { op: 'remove', id }; at: when it was done. → the transcript's list
export function changeTranscriptMark(db, k, op, at = now()) {
  checkKey(k);
  const time = String(at).slice(0, 40);
  const list = [...(marksAll(db)[k] ?? [])];
  if (op?.op === 'add') {
    const m = cleanMark({ ...op.mark, updated_at: time }, time);
    if (!m.id || !ID_RE.test(m.id) || !m.quote.trim()) throw fail(400, 'A highlight is some words of the transcript.');
    if (list.length >= 500) throw fail(400, 'That transcript has 500 highlights already.');
    if (list.some((x) => x.id === m.id) || readKept(db, GONE, {})[m.id]) return list; // already here, or removed since
    return keepWeekMarks(db, k, [...list, m]);
  }
  const i = list.findIndex((x) => x.id === String(op?.id ?? ''));
  if (op?.op === 'comment') {
    if (typeof op.comment !== 'string') throw fail(400, 'A comment is words.');
    if (i < 0) return list;
    if (String(list[i].updated_at ?? list[i].at ?? '') > time) return list; // changed again since, elsewhere: the later word stands
    list[i] = { ...list[i], comment: op.comment.trim().slice(0, 4000), updated_at: time };
    return keepWeekMarks(db, k, list);
  }
  if (op?.op === 'remove') {
    forget(db, String(op.id ?? '').slice(0, 80), time);
    return i < 0 ? list : keepWeekMarks(db, k, list.filter((_, n) => n !== i));
  }
  throw fail(400, 'Add, comment or remove.');
}
// A highlight made, changed or removed on go Sovran (a sealed note, kind quest_tmark, phone-drop.js).
// note: { k, op, id, quote?, prefix?, suffix?, comment?, at }
export function takePhoneTmark(db, note) {
  if (!note || !TKEY_RE.test(String(note.k ?? ''))) return false;
  const when = new Date(note.at);
  const at = Number.isNaN(when.getTime()) || when > new Date(Date.now() + 60_000) ? now() : when.toISOString(); // a phone's clock can be wrong
  const op = note.op === 'add' ? { op: 'add', mark: { id: note.id, quote: note.quote, prefix: note.prefix, suffix: note.suffix, comment: note.comment ?? '', at } }
    : { op: note.op, id: note.id, comment: note.comment };
  try { changeTranscriptMark(db, note.k, op, at); return true; } catch { return false; }
}

// ---- What is new (2026-12-25, the owner: "just to say, Hey, there's something new here") ----
// A red dot by Sovran Quest, for a new week, or a film, a practice or a piece of homework added to one, and by Group Calls, for
// a replay, a summary or a transcript. It goes once that week, or that call, was opened. What was opened is kept here, item
// by item; the first time, everything counts as seen but the newest week. → the numbers of the weeks: { weeks: [], calls: [] }
const SEEN = 'quest.seen';
const partsOf = (w) => ({
  weeks: ['week', ...(w.films ?? []).map((f) => `film:${f.id}`), ...(w.practices ?? []).map((p) => `practice:${p.id || p.name}`), ...(w.homework ?? []).map((_, i) => `homework:${i + 1}`)],
  calls: [w.replay_url ? 'replay' : '', w.summary ? 'summary' : '', w.transcript || w.has_transcript ? 'transcript' : ''].filter(Boolean),
});
const isOpen = (w) => !w.opens_at || Date.parse(w.opens_at) <= Date.now();
export async function questNews(db) {
  if (!questOn(db)) return { weeks: [], calls: [] };
  const weeks = (await allWeeks(db)).filter(isOpen);
  let seen = readKept(db, SEEN, null);
  if (!seen && weeks.length) {
    seen = Object.fromEntries(weeks.slice(1).map((w) => [weekKey(w.group, w.number), Object.values(partsOf(w)).flat()]));
    writeKept(db, SEEN, seen);
  }
  const fresh = (kind) => weeks.filter((w) => partsOf(w)[kind].some((x) => !(seen[weekKey(w.group, w.number)] ?? []).includes(x))).map((w) => w.number).sort((a, b) => a - b);
  return { weeks: fresh('weeks'), calls: fresh('calls') };
}
// A week, or its call, was opened. kind: 'weeks' | 'calls' → what is still new
export async function markSeen(db, number, kind) {
  if (!['weeks', 'calls'].includes(kind)) throw fail(400, 'A week or a call.');
  const w = await oneWeek(db, number);
  await questNews(db); // the first time: what counts as seen already
  const key = weekKey(w.group, w.number);
  const seen = readKept(db, SEEN, {}) ?? {};
  writeKept(db, SEEN, { ...seen, [key]: [...new Set([...(seen[key] ?? []), ...partsOf(w)[kind]])] });
  return questNews(db);
}

// The page: every week, newest first, with this student's own marks and links. Never a week before it opens.
export async function questPage(db) {
  await Promise.race([syncTicks(db), new Promise((done) => setTimeout(done, 3000).unref?.())]); // never keeps the page waiting long
  const weeks = (await allWeeks(db)).filter(isOpen);
  return {
    news: await questNews(db),
    guide: Boolean(where.guide),
    kept: questKept(db),
    weeks: weeks.map((w) => {
      const key = weekKey(w.group, w.number);
      return {
        group: w.group, number: w.number, ...(typeof w.label === 'string' && w.label ? { label: weekName(w) } : {}), ...(w.intermission === true ? { intermission: true } : {}), title: w.title || '', call_on: w.call_on || '',
        practice_url: w.practice_url || '', replay_url: w.replay_url || '', has_transcript: Boolean(w.transcript || w.has_transcript), summary: w.summary || '',
        // The new Quest's parts, as APP Daniel sends them with the week (quest-plan.js there): the lessons on Mux, the
        // practices for Every day, and the group's call (day, time, place, Google Meet link).
        films: Array.isArray(w.films) ? w.films.map((f) => ({ ...f, has_transcript: lessonIds(w).includes(f.id) })) : [], practices: Array.isArray(w.practices) ? w.practices : [], call: w.call && typeof w.call === 'object' ? w.call : null,
        homework: (w.homework ?? []).map((h, i) => {
          const work = workOf(db, key, i + 1);
          const done = isDone(db, key, i + 1);
          return { piece: i + 1, text: h.text, plain: plainWords(String(h.text ?? '')), where: [...WHERE, 'report', 'life'].includes(h.where) ? h.where : 'elsewhere', picture: typeof h.picture === 'string' ? h.picture : '',
            // A line or two on how to do it, and its "How to do it" film, as a daily practice has them (2026-12-20).
            how: typeof h.how === 'string' ? h.how : '', ...(h.how_film && typeof h.how_film === 'object' ? { how_film: h.how_film } : {}),
            label: labelOf(w, i + 1), name: nameOf(h), done, work, ...standing(done, work) };
        }),
      };
    }),
  };
}

// "Start in my journal" or "Start with Sovran Advisor": an ordinary journal entry (today, the homework at the top) or a
// new chat, named with the piece's label, and the link kept here. A piece with a name of its own names its entry or chat
// so, and has only one: started again, the one already there opens, with the words to send only while the chat is still
// empty (2026-12-26). → { kind, id, href, draft? }
export async function startWork(db, number, piece, kind, { dataDir } = {}) {
  const week = await oneWeek(db, number);
  const { n, homework } = onePiece(week, piece);
  if (kind !== 'entry' && kind !== 'chat') throw fail(400, 'Start in the journal or with Sovran Advisor.');
  const name = nameOf(homework);
  const label = name || labelOf(week, n);
  const draft = `I'm working on this week's homework (${label}): “${plainWords(String(homework.text)).replace(/\s*\n\s*/g, ' ')}”\n\n`;
  const before = name ? workOf(db, weekKey(week.group, week.number), n).filter((x) => x.kind === kind).at(-1) : null;
  if (before) {
    const empty = kind === 'chat' && !db.prepare('SELECT 1 FROM chat_messages WHERE conversation_id = ?').get(before.id);
    return { kind, id: before.id, href: before.href, ...(empty ? { draft } : {}) };
  }
  let item;
  if (kind === 'entry') {
    const quoted = String(homework.text).split('\n').map((line) => `> ${line}`).join('\n');
    item = createEntry(db, { day: localDay(), title: label, body: `${quoted}\n\n` });
  } else {
    item = createConversation(db, dataDir);
    renameConversation(db, item.id, label);
  }
  const time = now();
  db.prepare('INSERT INTO quest_work (id, created_at, updated_at, week_key, piece, kind, item_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), time, time, weekKey(week.group, week.number), n, kind, item.id);
  questTag(db, tagOfWeek(week), kind, item.id);
  return kind === 'entry'
    ? { kind, id: item.id, href: `/journal/entries/${item.id}` }
    : { kind, id: item.id, href: `/assistant/${item.id}`, draft };
}

// The private Done on one piece.
export async function setDone(db, number, piece, on) {
  const week = await oneWeek(db, number);
  const { n } = onePiece(week, piece);
  const key = weekKey(week.group, week.number);
  const time = now();
  if (on) {
    if (!isDone(db, key, n)) db.prepare('INSERT INTO quest_marks (id, created_at, updated_at, week_key, piece) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), time, time, key, n);
  } else {
    db.prepare('UPDATE quest_marks SET deleted_at = ?, updated_at = ? WHERE week_key = ? AND piece = ? AND deleted_at IS NULL').run(time, time, key, n);
  }
  waitMark(db, key, 'homework', n, on);
  return { piece: n, done: Boolean(on) };
}

// A transcript as Google's Gemini notes write it: "### **00:12:04**" headings for the time, then one paragraph per turn,
// "**Name Surname:** what was said". Lines that are neither go on with the turn before. → [{ at, who, text }]
export function transcriptLines(text) {
  const lines = [];
  let at = '';
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const time = line.match(/^#{1,4}\s*\**\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*\**\s*$/);
    if (time) { at = time[1]; continue; }
    if (/^#/.test(line)) continue;
    const turn = line.match(/^\*\*([^*:]{1,60}):\*\*\s*(.*)$/) || line.match(/^\*\*([^*]{1,60})\*\*:\s*(.*)$/);
    if (turn) lines.push({ at, who: turn[1].trim(), text: turn[2].trim() });
    else if (lines.length) lines[lines.length - 1].text += ` ${line}`;
    else lines.push({ at, who: '', text: line });
  }
  return lines;
}

// A week's transcript text: from the week itself (APP Daniel) or asked for from the cloud (Sovran Central).
async function textOf(db, week) {
  if (week.transcript) return week.transcript;
  if (week.has_transcript === false) return '';
  try { return String((await where.transcript(db, week)) ?? ''); } catch { return ''; }
}

// One week's transcript, with the lines that hold the words looked for (any case).
export async function readTranscript(db, number, { words = '' } = {}) {
  const week = await oneWeek(db, number);
  const lines = transcriptLines(await textOf(db, week));
  const look = String(words ?? '').trim().toLowerCase();
  const found = look ? lines.map((l, i) => (l.text.toLowerCase().includes(look) ? i : -1)).filter((i) => i >= 0) : [];
  return { number: week.number, title: week.title || '', call_on: week.call_on || '', replay_url: week.replay_url || '', lines, found };
}

// The words of one lesson film (2026-12-04): its script's paragraphs, each with where it starts in the film (seconds, or
// null) and a chapter heading where one starts. → { number, film: { id, title }, lines: [{ at, text, chapter? }] }
async function lessonsOf(db, week) {
  if (week.film_transcripts) return week.film_transcripts;
  if (!lessonIds(week).length) return {};
  try { const all = await where.lessons(db, week); return all && typeof all === 'object' ? all : {}; } catch { return {}; }
}
export async function readLesson(db, number, filmId) {
  const week = await oneWeek(db, number);
  const film = (week.films ?? []).find((f) => f.id === filmId);
  if (!film) throw fail(404, 'That lesson is not in this week.');
  const lines = (await lessonsOf(db, week))[filmId];
  return { number: week.number, film: { id: film.id, title: film.title || '' }, lines: Array.isArray(lines) ? lines.filter((l) => l && typeof l.text === 'string')
    .map((l) => ({ at: Number.isFinite(l.at) ? l.at : null, text: l.text, ...(typeof l.chapter === 'string' && l.chapter ? { chapter: l.chapter } : {}) })) : [] };
}
const mmss = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');
async function lessonLines(db, w) {
  const all = await lessonsOf(db, w);
  return (w.films ?? []).filter((f) => Array.isArray(all[f.id])).map((f) => ({ film: f, lines: all[f.id] }));
}

// For Sovran Advisor (the quest_read tool): with no week, every week with its homework; with a week, its homework and
// the whole transcript; with words, the lines in every transcript that hold them, each with its week and time.
export async function questText(db, { week = null, words = '' } = {}) {
  const weeks = await allWeeks(db);
  if (!weeks.length) return 'No Quest weeks are here yet.';
  const homeworkText = (w) => (w.homework ?? []).map((h, i) => `  ${labelOf(w, i + 1)}: ${plainWords(String(h.text ?? ''))}`).join('\n') || '  (no homework)';
  const head = (w) => `${weekName(w)}${w.title ? ` · ${w.title}` : ''}${w.call_on ? ` (call ${w.call_on})` : ''} — /quest/week-${w.number}`;
  const look = String(words ?? '').trim().toLowerCase();
  if (look) {
    const hits = [];
    for (const w of weeks) {
      for (const l of transcriptLines(await textOf(db, w))) {
        if (l.text.toLowerCase().includes(look)) hits.push(`${weekName(w)} ${l.at} ${l.who}: ${l.text}`);
        if (hits.length >= 60) break;
      }
      for (const { film, lines } of await lessonLines(db, w)) {
        for (const l of lines) if (hits.length < 60 && String(l.text).toLowerCase().includes(look)) hits.push(`${weekName(w)} lesson “${film.title}” ${mmss(l.at)}: ${l.text}`);
      }
    }
    return hits.length ? `Lines that say “${words}” (week, time, speaker), link to a week's transcript: /quest/week-<n>/transcript\n${hits.join('\n')}` : `No transcript says “${words}”.`;
  }
  if (week != null && week !== '') {
    const w = weeks.find((x) => x.number === Number(week));
    if (!w) return `There is no Week ${week}.`;
    const transcript = transcriptLines(await textOf(db, w)).map((l) => `${l.at} ${l.who}: ${l.text}`).join('\n');
    const lessons = (await lessonLines(db, w)).map(({ film, lines }) => `Lesson film “${film.title}” (Daniel's own words, /quest/week-${w.number}/lesson/${film.id}):\n${lines.map((l) => `${l.chapter ? `[${l.chapter}]\n` : ''}${mmss(l.at)} ${l.text}`).join('\n')}`).join('\n\n');
    return `${head(w)}\nHomework:\n${homeworkText(w)}\n\n${w.summary ? `Summary of the group call:\n${plainWords(w.summary)}\n\n` : ''}Transcript of the group call (/quest/week-${w.number}/transcript):\n${transcript || '(none yet)'}${lessons ? `\n\n${lessons}` : ''}`;
  }
  return `Sovran Quest weeks, newest first:\n${weeks.map((w) => `${head(w)}\n${homeworkText(w)}${w.summary ? `\n  The call, in short: ${plainWords(w.summary).replace(/\s+/g, ' ').slice(0, 600)}` : ''}`).join('\n\n')}`;
}

// ---- go Sovran (phone/quest.js) ----
// The phone shows the same Done and "Your work" as this page. This computer leaves them on the phone's sealed shelf
// (phone-shelf.js, item "quest"): for each piece with something on it, whether it is Done and how many journal entries
// were started from it, and the transcript highlights.
// → { marks: [{ week, piece, done, entries, last }], tmarks: { key: [mark] } }   week: the week key, e.g. "SQ01-2"
export function questShelf(db) {
  const marks = new Map();
  const at = (week, piece) => {
    const k = `${week}#${piece}`;
    if (!marks.has(k)) marks.set(k, { week, piece, done: false, entries: 0, last: '' });
    return marks.get(k);
  };
  for (const m of db.prepare('SELECT week_key, piece FROM quest_marks WHERE deleted_at IS NULL').all()) at(m.week_key, m.piece).done = true;
  const work = db.prepare(`SELECT w.week_key, w.piece, e.day FROM quest_work w JOIN journal_entries e ON e.id = w.item_id AND e.deleted_at IS NULL
    WHERE w.kind = 'entry' AND w.deleted_at IS NULL ORDER BY e.day`).all();
  for (const w of work) { const m = at(w.week_key, w.piece); m.entries++; m.last = w.day; }
  // The transcript highlights too (2026-12-04), so a highlight made on this computer shows on the phone.
  const tmarks = Object.fromEntries(Object.entries(marksAll(db)).filter(([k, list]) => TKEY_RE.test(k) && Array.isArray(list) && list.length)
    .map(([k, list]) => [k, list.map((m) => cleanMark(m))]));
  return { marks: [...marks.values()].sort((a, b) => a.week.localeCompare(b.week) || a.piece - b.piece), tmarks };
}

const GROUP_CODE = /^[A-Za-z0-9_-]{1,20}$/;
const phoneWeek = (q) => (q && GROUP_CODE.test(String(q.group ?? '')) && Number.isInteger(q.number) && q.number >= 0 && q.number <= 200
  && Number.isInteger(q.piece) && q.piece >= 1 && q.piece <= 50 ? { key: weekKey(q.group, q.number), number: q.number, piece: q.piece } : null);

// Done ticked or unticked on the phone (a sealed note, phone-drop.js): the same private tick as on this page.
export function takePhoneDone(db, note) {
  const w = phoneWeek(note);
  if (!w) return false;
  const time = now();
  if (note.on === false) {
    db.prepare('UPDATE quest_marks SET deleted_at = ?, updated_at = ? WHERE week_key = ? AND piece = ? AND deleted_at IS NULL').run(time, time, w.key, w.piece);
  } else if (!isDone(db, w.key, w.piece)) {
    db.prepare('INSERT INTO quest_marks (id, created_at, updated_at, week_key, piece) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), time, time, w.key, w.piece);
  }
  waitMark(db, w.key, 'homework', w.piece, note.on !== false);
  return true;
}

// A week as it was last read from the cloud, for its name; null when this computer has none yet.
function keptWeek(db, key) {
  try { return JSON.parse(db.prepare('SELECT value FROM settings WHERE key = ? AND deleted_at IS NULL').get(CACHE)?.value ?? '[]').find((w) => weekKey(w?.group, w?.number) === key) ?? null; } catch { return null; }
}

// The tag of what is begun for a piece (2026-12-27, the owner's wish; tags.js): Sovran Quest, or Destiny Quest during the
// intermission, whose homework prepares it.
const tagOfWeek = (week) => (week?.intermission || /^intermission$/i.test(week?.label ?? '') ? 'Destiny Quest' : 'Sovran Quest');
// Everything begun so far, with its tag: for the first time the tags are made (addFirstTags).
export const questBegun = (db) => db.prepare('SELECT week_key, kind, item_id FROM quest_work WHERE deleted_at IS NULL').all()
  .map((row) => ({ name: tagOfWeek(keptWeek(db, row.week_key)), kind: row.kind, id: row.item_id }));

// A journal entry written on the phone for a piece ("Start in my Journal" there): named and begun as on this page, the
// phone's words under the homework, and linked to the piece. quest: { group, number, piece, text }. → the entry, or null.
export function takePhoneEntry(db, quest, { day, body, written_at } = {}) {
  const w = phoneWeek(quest);
  if (!w) return null;
  const homework = String(quest.text ?? '').trim().slice(0, 4000);
  const quoted = homework ? `${homework.split('\n').map((line) => `> ${line}`).join('\n')}\n\n` : '';
  const entry = createEntry(db, { day, title: labelOf(keptWeek(db, w.key) ?? w.number, w.piece), body: `${quoted}${body}`, origin: 'captured', ...(written_at ? { written_at } : {}) });
  const time = now();
  db.prepare('INSERT INTO quest_work (id, created_at, updated_at, week_key, piece, kind, item_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), time, time, w.key, w.piece, 'entry', entry.id);
  questTag(db, tagOfWeek(keptWeek(db, w.key)), 'entry', entry.id);
  return entry;
}
