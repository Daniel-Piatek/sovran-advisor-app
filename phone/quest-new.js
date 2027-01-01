// The new Sovran Quest on go Sovran (2026-11-28, the owner's phone design, sketch version 26 in the course-lessons
// project files, and his answers on the Quest Build Plan). The only Quest since everyone was switched over in one go
// (his launch rule of 28 Nov 2026).
//
// The screens (each says where you are, and each block what it is):
//   0  Sovran Quest      the weeks that have opened (never one ahead), and Group Calls
//   1  a week            Week capsule, "WEEK 2 MISSIONS", its name, and three tabs on deep violet:
//                        Lessons (its films), Every day (the practice boxes, Monday to Friday), This week (homework)
//   2  a lesson          the film, "Carry on from 18:20", its chapters
//   8  Group Calls       every call (tap one for its page: summary, replay, Ask, and the transcript folded under them),
//                        the next call at the foot,
//                        and the red box from 15 minutes before the call until it ends
//   11 How to do it      a practice's film or audio, then "Complete it", back to where the student came from
//   6  Training Reminders the days and the 3 to 5 times go Sovran reminds the student to do STOP Training (from
//                        Every day); kept on this phone and in the cloud, which sends the alerts (cloud/quest-remind.sql)
//
// What is kept where:
//   the weeks          the Sovran cloud's Quest shelf, with the phone's own Group Circle key; only weeks that have opened
//                      are ever there (APP Daniel sends each when it opens)
//   films watched      this phone (where each film was left, how far it was watched)
//   practice ticks     this phone, for now (the summary for Daniel comes with its own step); STOP Training's count
//                      for the day also goes to the cloud, so a time already ticked is not reminded
//   homework Done      as before: a sealed note to the student's computer, and the computer's word back on the shelf
//   transcript marks   the student's computer, shared with this phone (2026-12-04, the owner: "ok, build it"): highlights
//                      and comments on a transcript (the owner, 28 Nov: "highlight something in the transcript and make a
//                      comment if they want, and add it to their inbox or ask Sovran Advisor about it"). What is done here
//                      shows at once, travels sealed to the computer (a note, kind quest_tmark) and waits here until the
//                      computer's copy on the shelf shows it; the computer's copy brings back what was done there.
//                      Save to my Inbox sends the words to the computer's Inbox as a note.

import { richText, plainText, transcriptLines, standing, weekKey } from './quest.js';
import { textIndex, offsetOf, locate, wrap, wholeWords } from './anchor.js';
import { alertsHere, allowAlerts, firstKinds } from './push.js';
import { withPending, stillPending } from './reports.js';

const $ = (id) => document.getElementById(id);
const WEEKS = 'sovran.phone.quest-weeks';
const PENDING = 'sovran.phone.quest-pending';
const FILMS = 'sovran.phone.qn-films';   // { filmId: { at, max, done, mine } } and last: { week, film }; mine: the student's own tick
const TICKS = 'sovran.phone.qn-ticks';   // { weekKey: { day: { practiceId: count } } }, shared with the computer (cloud/quest-ticks.sql)
const TICK_WAIT = 'sovran.phone.qn-tick-wait'; // [{ week, day, practice, count, stop }]: rings not yet in the cloud, oldest first,
                                               // and [{ action: 'quest_mark', week, kind, item, done }]: a lesson watched, a homework Done
const TICKS_UP = 'sovran.phone.qn-ticks-up';   // the rings made before they were shared have been sent once
const QMARKS = 'sovran.phone.qn-marks'; // { key: [{ id, quote, prefix, suffix, comment, at, updated_at }] }: transcript highlights,
                                        // as the computer last showed them (before they were shared: the ones made here)
const QMARK_OPS = 'sovran.phone.qn-mark-ops'; // [{ op, k, id, mark?, comment?, at, sent? }]: highlights made, changed or removed
                                              // here that the computer's copy does not show yet, oldest first
const QMARKS_UP = 'sovran.phone.qn-marks-up'; // the highlights made before they were shared have been sent once
const REMIND = 'sovran.phone.qn-remind'; // Training Reminders: { remind, days (0 Sunday to 6 Saturday), times ['08:00', …], sent }
const REMIND_START = { remind: true, days: [1, 2, 3, 4, 5], times: ['08:00', '13:00', '20:00'] };
const NTH = ['1st', '2nd', '3rd', '4th', '5th'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // the days' chips, Monday first
const TRIED = 'sovran.phone.qn-tried';   // Daniel's own Done while he tries the screens: { 'SQ01-2#1': true }, never sent
const HLS = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDINAL = ['', 'once', 'twice', 'three times', 'four times', 'five times'];
// The colour and label of each kind of homework (the owner's choice, 28 Nov: a stripe on the left and a bold label).
const KINDS = { journal: { label: 'JOURNAL', colour: '#ffc400' }, report: { label: 'SOVRAN PATTERN REPORT', colour: '#d9c14b' }, advisor: { label: 'SOVRAN ADVISOR', colour: 'var(--qn-accent)', words: 'var(--qn-accent)' }, life: { label: 'IN REAL LIFE', colour: 'var(--green)', words: 'var(--qn-good)' } }; // In Real Life: D, 2026-11-28

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') for (const [name, value] of Object.entries(v)) { if (name.startsWith('--')) node.style.setProperty(name, value); else node.style[name] = value; } // a "--k" is only taken by setProperty
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}
const svg = (markup) => { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstChild; };
const calendarIcon = () => svg('<svg class="qn-cal" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>');
const safeUrl = (url) => (/^https:\/\/[^\s]+$/i.test(String(url ?? '')) ? url : '');
const two = (n) => String(n).padStart(2, '0');
const localDay = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dateOf = (day) => new Date(`${day}T12:00`);
const addDays = (day, n) => { const d = dateOf(day); d.setDate(d.getDate() + n); return localDay(d); };
const clock = (s) => { const t = Math.max(0, Math.round(Number(s) || 0)); const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); return h ? `${h}:${two(m)}:${two(t % 60)}` : `${m}:${two(t % 60)}`; };
const minutes = (s) => { const m = Math.round((Number(s) || 0) / 60); return m < 1 ? 'Under a minute' : `${m} min`; };
const longDay = (day) => dateOf(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const hourWords = (date) => { const h = date.getHours(); const m = date.getMinutes(); return `${h % 12 || 12}${m ? `:${two(m)}` : ''} ${h < 12 ? 'AM' : 'PM'}`; };
const short = (text, n = 140) => { const t = String(text).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
const titleCase = (s) => String(s ?? '').toUpperCase();
const shortName = (s, n = 80) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const pictureSrc = (key) => (key ? `brand/quest/${key}.png` : '');
// A phone held sideways: the same test as the landscape rule in phone.css.
const SIDEWAYS = '(orientation: landscape) and (max-height: 540px)';
const filmSrc = (f) => `https://stream.mux.com/${encodeURIComponent(f.playback_id)}.m3u8?token=${encodeURIComponent(f.token)}`;
const thumbSrc = (f) => (f?.playback_id && f.thumb ? `https://image.mux.com/${encodeURIComponent(f.playback_id)}/thumbnail.jpg?token=${encodeURIComponent(f.thumb)}` : '');
// A lesson's own cover picture (2026-11-29, the owner's wish: "each Quest film should show its own cover picture ... Mux's
// own frame is used only when a film has no cover"). Daniel puts it in the cloud's private picture store with the week
// (APP Daniel, Quest weeks); the phone fetches it once with its key. Daniel's preview hands it over as cover_src.
const COVER = /^[A-Z0-9-]{2,20}\/[A-Za-z0-9_-]{22}\.jpg$/;
const covers = new Map(); // path → a promise of the picture's object URL ('' when it can't be had)
function coverOf(f, access) {
  if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(f?.cover_src ?? ''))) return Promise.resolve(f.cover_src);
  const path = String(f?.cover ?? '');
  const to = typeof access === 'function' ? access() : access;
  if (!COVER.test(path) || !to?.url || !to?.key) return Promise.resolve('');
  if (!covers.has(path)) {
    covers.set(path, fetch(`${to.url}/picture/${path}`, { headers: { Authorization: `Bearer ${to.key}` } })
      .then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? URL.createObjectURL(b) : '')).catch(() => ''));
  }
  return covers.get(path).then((url) => { if (!url) covers.delete(path); return url; });
}

// ---- Time in the group's place (the call is "Monday, 6 PM" in Athens; a student elsewhere sees their own time) ----
function offsetAt(ms, tz) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms;
  } catch { return 0; }
}
function zoned(day, hhmm, tz) {
  const [y, mo, d] = day.split('-').map(Number);
  const [h, m] = String(hhmm).split(':').map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, m);
  let at = wall;
  for (let i = 0; i < 3; i += 1) at = wall - offsetAt(at, tz);
  return at;
}
// What a week is called: "Week 6", or the name Daniel's app sends with it (label): "INTERMISSION" for the weeks between the two
// halves, and "Week 7" for the week after it, whose own number is 8 (2026-12-25, the owner's word). The number stays what the
// ticks and the homework are kept by.
export const weekName = (w) => String(w.label || `Week ${w.number}`);
const WEEK = (w) => weekName(w).toUpperCase();
export const nextName = (list) => { const last = [...list].reverse().find((w) => !w.intermission); return `WEEK ${(last ? Number(weekName(last).match(/\d+/)?.[0] ?? last.number) : -1) + 1}`; };
const toDo = (w) => (w.intermission ? 'To Do' : 'This week');
// An intermission has only the tabs with something in them, and opens on what there is to do.
const tabsOf = (w) => ['lessons', 'daily', 'homework'].filter((name) => !w.intermission || name === 'homework' || (name === 'lessons' ? w.films : w.practices)?.length);
const firstTab = (w) => (w.intermission ? 'homework' : 'lessons');
// The group's calls around now: the one going on or the next. → { start: Date } or null
export function callAround(call, now = Date.now()) {
  if (!call || !Number.isInteger(call.weekday) || !/^\d{1,2}:\d{2}$/.test(call.time ?? '')) return null;
  const tz = call.tz || 'Europe/Athens';
  // not_before: during the intermission there is no call until the day Daniel's app sends with it.
  for (let back = 1; back >= (call.not_before ? -40 : -8); back -= 1) {
    // Days around today in the group's place, oldest first; the first call that hasn't ended is the one.
    const day = new Date(now - back * 86_400_000 + offsetAt(now, tz)).toISOString().slice(0, 10);
    if (call.not_before && day < call.not_before) continue;
    if (new Date(`${day}T12:00:00Z`).getUTCDay() !== call.weekday) continue;
    const start = zoned(day, call.time, tz);
    if (start + 90 * 60_000 > now) return { start: new Date(start) };
  }
  return null;
}
// The red box (the owner, 28 Nov): from 15 minutes before the call until it ends (an hour and a half).
export function liveState(call, now = Date.now()) {
  const next = callAround(call, now);
  if (!next) return null;
  const until = next.start.getTime() - now;
  if (until > 15 * 60_000) return { kind: 'later', start: next.start };
  if (until > 0) return { kind: 'soon', start: next.start, minutes: Math.max(1, Math.ceil(until / 60_000)) };
  return { kind: 'live', start: next.start };
}

// A made-up transcript for the sample Week 2, so the transcript can be tried before a real one is there.
export const SAMPLE_TRANSCRIPT = [
  '## 40:48', '**Daniel Piatek:** Before we go on, let’s check in with the Journal homework from last week. Who wants to share one moment?',
  '## 40:57', '**A student:** I wrote about the morning meeting. I could feel the pressure building before I even said anything.',
  '## 41:05', '**Daniel Piatek:** Good. So this week I want you to notice the Tyrant. Not to fight it. Just see it arrive.',
  '## 41:22', '**A student:** Mine came out at work on Tuesday.',
  '## 41:40', '**Daniel Piatek:** Write that moment down. What did the Tyrant want from you? What was it protecting?',
  '## 42:03', '**A student:** I think it wanted me to stay in control of the room.',
  '## 42:15', '**Daniel Piatek:** Yes. And that is exactly where the STOP Training comes in.',
].join('\n');

// ---- Sample weeks, for Daniel's preview before the real weeks have films and practices ----
function sampleWeeks() {
  const today = new Date();
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  const day = (n) => { const d = new Date(monday); d.setDate(d.getDate() + n); return localDay(d); };
  const call = { weekday: 1, day: 'Monday', time: '18:00', tz: 'Europe/Athens', meet_url: 'https://meet.google.com/' };
  const film = (id, title, duration, chapters = []) => ({ id, title, duration, chapters: chapters.length ? chapters : [{ at: 0, title: 'Start' }], sample: true });
  return [
    { group: 'SAMPLE', number: 0, title: 'Welcome to the Quest', call_on: day(-14), call, summary: 'We met each other and looked at what the Quest asks of us.', replay_url: '', films: [], practices: [], homework: [] },
    { group: 'SAMPLE', number: 1, title: 'The War Inside', call_on: day(-7), call, summary: 'The war inside, and how the STOP Training begins.', replay_url: '', films: [], homework: [],
      practices: [{ id: 'sp1', name: 'STOP Training', how: '', per_day: 3, picture: 'stop', colour: '#cd1f4a' }] },
    {
      group: 'SAMPLE', number: 2, title: 'Meeting the Tyrant', call_on: day(0), call,
      summary: 'Daniel introduced the Tyrant: where it comes from, how it sounds inside you, and how to meet it with STOP.', replay_url: '', has_transcript: true,
      films: [film('s1', 'Welcome to Week 2', 360), film('s2', 'Meeting the Tyrant', 2520, [{ at: 0, title: 'The War Inside' }, { at: 360, title: 'Where the Tyrant Comes From' }, { at: 780, title: 'How It Sounds in You' }, { at: 1320, title: 'Wholeness Was Never Lost' }, { at: 1770, title: 'Meeting It with STOP' }, { at: 2160, title: 'This Week’s Practice' }]),
        film('s3', 'The STOP Training, Step by Step', 720, [{ at: 0, title: 'Stop' }, { at: 240, title: 'Turn inward' }, { at: 480, title: 'Open' }])],
      practices: [{ id: 'sp1', name: 'STOP Training', how: 'Five minutes, three times a day.', per_day: 3, picture: 'stop', colour: '#cd1f4a', how_film: { id: 'sh', title: 'STOP Training with Daniel', duration: 305, sample: true } },
        { id: 'sp2', name: 'Name the Tyrant', how: 'Once a day, give the Tyrant a name when it shows up.', per_day: 1, picture: 'tyrant', colour: '#343038' }],
      homework: [{ text: 'Write in your Journal about one moment the Tyrant showed up this week.', where: 'journal', picture: 'tyrant' },
        { text: 'Read your Sovran Pattern Report. Ask Sovran Advisor about anything you don’t understand.', where: 'report' },
        { text: 'Walk twenty minutes a day, without your phone.', where: 'elsewhere' }],
    },
  ];
}

// store, show, ask, available, isGuide, openShelf, leave, ai, say: as for quest.js (phone.js passes the same).
export function setupQuestNew({ store, show, ask, access, available, isGuide, openShelf, leave, ai, say, ios, installed, openGroup, groupNew }) {
  const read = (key, fallback) => { try { return JSON.parse(store.get(key) ?? '') ?? fallback; } catch { return fallback; } };
  const write = (key, value) => store.set(key, JSON.stringify(value));
  let weeks = [];
  let sample = false;
  let shelf = null;
  let pending = read(PENDING, []);
  let films = read(FILMS, {});
  let ticks = read(TICKS, {});
  let tickWait = read(TICK_WAIT, []);
  let tried = read(TRIED, {});
  let qmarks = read(QMARKS, {});
  let markOps = read(QMARK_OPS, []);
  let remind = { ...REMIND_START, ...read(REMIND, {}) };
  let where = { s: 'week' };   // the screen on show
  let dayChosen = null;        // the day picked on Every day
  let player = null;           // the film or audio playing, to stop when leaving
  const transcripts = new Map();
  const guide = () => Boolean(isGuide());
  const keepPending = () => { if (shelf?.at) pending = pending.filter((p) => p.at > shelf.at); write(PENDING, pending.slice(-200)); };

  async function check() {
    shelf = await openShelf('quest').catch(() => null);
    if (shelf && !Array.isArray(shelf.marks)) shelf = null;
    keepPending();
    if (shelf?.tmarks && typeof shelf.tmarks === 'object') takeComputerMarks(shelf);
    let list = read(WEEKS, []);
    if (available()) {
      try {
        const answer = await ask({ action: 'quest_weeks' });
        if (Array.isArray(answer.weeks)) {
          list = answer.weeks.filter((w) => w && Number.isInteger(w.number));
          if (guide() && list.length) list = list.filter((w) => w.group === list[0].group);
          list = list.map(({ transcript: _t, ...w }) => w);
        }
      } catch { /* no signal: the weeks read last time */ }
    }
    // Never a week ahead: only what has opened (APP Daniel only sends a week when it opens; this is the second lock).
    weeks = list.filter((w) => !w.opens_at || Date.parse(w.opens_at) <= Date.now()).sort((a, b) => a.number - b.number);
    sample = guide() && !weeks.some((w) => (w.films ?? []).length || (w.practices ?? []).length);
    if (sample) weeks = sampleWeeks();
    // The reminders are on for everyone in a Quest group, to begin with. Sent again when the phone's clock moved to
    // another time zone (a student travelling), so the times stay the phone's own.
    if ((!remind.sent || remind.tz !== zone()) && weeks.length) sendRemind();
    await syncTicks();
  }

  // ---- The rings, shared with the computer through the cloud (2026-11-28, the owner's wish) ----
  // A ring changed here waits in TICK_WAIT until the cloud has it; once nothing waits, the cloud's rings are read and
  // kept here, so a tick made on Sovran Central shows on the phone too. Rings made before they were shared go up once.
  // The same line carries a lesson watched to the end and a homework marked Done, for Daniel's summary of each student
  // (cloud/quest-summary.sql): only the mark, never what the student wrote.
  const sameRing = (a, b) => (a.action === 'quest_mark'
    ? b.action === 'quest_mark' && a.week === b.week && a.kind === b.kind && a.item === b.item
    : b.action !== 'quest_mark' && a.week === b.week && a.day === b.day && a.practice === b.practice);
  function waitTick(t) {
    tickWait = [...tickWait.filter((x) => !sameRing(x, t)), t].slice(-500);
    write(TICK_WAIT, tickWait);
  }
  let sendingNow = null; // one sender at a time: a second ask waits for the one already on its way
  function sendTicks() {
    sendingNow ??= sendWaiting().finally(() => { sendingNow = null; });
    return sendingNow;
  }
  async function sendWaiting() {
    while (tickWait.length) {
      if (!available()) return false;
      const t = tickWait[0];
      try { await ask({ action: 'quest_tick', ...t }); } catch (err) {
        // no signal, or a cloud that doesn't keep rings yet: tried again later (a mark the cloud refuses is let go,
        // so it never holds up the rings behind it)
        if (err.code !== 'bad' && !(t.action === 'quest_mark' && err.status === 400)) return false;
      }
      tickWait = tickWait.filter((x) => JSON.stringify(x) !== JSON.stringify(t)); // a newer count for the same ring stays
      write(TICK_WAIT, tickWait);
    }
    return true;
  }
  async function syncTicks() {
    if (!available() || !weeks.length) return;
    if (!read(TICKS_UP, false)) {
      const since = addDays(today(), -60);
      for (const [week, days] of Object.entries(ticks)) for (const [day, prs] of Object.entries(days ?? {})) {
        if (day < since || day > today()) continue;
        for (const [practice, count] of Object.entries(prs ?? {})) if (Number.isInteger(count)) waitTick({ week, day, practice, count, stop: false });
      }
      write(TICKS_UP, true);
    }
    if (!(await sendTicks())) return;
    try {
      const got = await ask({ action: 'quest_ticks' });
      if (got?.ticks && typeof got.ticks === 'object' && !Array.isArray(got.ticks)) { ticks = got.ticks; write(TICKS, ticks); }
    } catch { /* no signal: the rings kept here */ }
  }

  const current = () => weeks.at(-1);
  const weekOf = (n) => weeks.find((w) => w.number === n) ?? current();
  const keyOf = (w) => weekKey(w.group, w.number);
  const callOf = () => [...weeks].reverse().find((w) => w.call)?.call ?? null;

  // ---- Progress ----
  const filmState = (f) => films[f.id] ?? { at: 0, max: 0, done: false };
  const watched = (f) => seenByMe(f); // the counts follow the student's own tick
  // The student's own Watched tick (D, 27 Dec 2026: "so that they know for their own purposes"): theirs to tick and untick,
  // kept on this phone only and never sent (Daniel's summary goes by done). Until it is touched it follows the film.
  const seenByMe = (f) => { const st = filmState(f); return typeof st.mine === 'boolean' ? st.mine : st.done; };
  function watchRing(f, { words = false } = {}) {
    const button = el('button', { type: 'button', class: `qn-watch${words ? ' qn-watch-words' : ''}` });
    const paint = () => {
      const on = seenByMe(f);
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', `${f.title}: ${on ? 'watched' : 'not watched yet'}`);
      button.replaceChildren(el('span', { class: 'qn-ring', 'aria-hidden': 'true' }, on ? '✓' : ''), words ? el('span', {}, 'Watched') : '');
    };
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      films[f.id] = { ...filmState(f), mine: !seenByMe(f) };
      if (!sample) write(FILMS, films);
      if (where.s === 'week') { const y = scrollY; render(); scrollTo(0, y); return; } // the week's counts follow the tick
      paint();
    });
    button.paint = paint;
    paint();
    return button;
  }
  // Monday to Friday, and the weekend days the student is reminded on (Training Reminders), which have STOP Training only.
  const weekDays = (w) => [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(w.call_on || localDay(new Date()), n))
    .filter((d, n) => n < 5 || ([0, 6].includes(dateOf(d).getDay()) && remind.remind && remind.days.includes(dateOf(d).getDay()) && stopOf(w)));
  const isWeekend = (w, d) => weekDays(w).indexOf(d) >= 5;
  const stopOf = (w) => (w.practices ?? []).find((p) => p.picture === 'stop' || /^stop training$/i.test(p.name ?? ''));
  const practicesOn = (w, d) => (isWeekend(w, d) ? [stopOf(w)] : (w.practices ?? []));
  // A 4th or 5th training the student added has its own ring.
  const perDay = (w, p) => (p === stopOf(w) ? Math.max(p.per_day, remind.times.length) : p.per_day);
  const today = () => localDay(new Date());
  const ticksOn = (w, day, p) => ticks[keyOf(w)]?.[day]?.[p.id] ?? 0;
  const homeworkDone = (w, i) => {
    if (guide() || sample) return Boolean(tried[`${keyOf(w)}#${i + 1}`]);
    return standing(shelf, pending, keyOf(w), i + 1).done;
  };
  function counts(w) {
    const fl = w.films ?? [];
    const days = weekDays(w).filter((d) => d <= today());
    const boxes = days.reduce((n, d) => n + practicesOn(w, d).reduce((m, p) => m + perDay(w, p), 0), 0);
    const ticked = days.reduce((n, d) => n + practicesOn(w, d).reduce((m, p) => m + Math.min(perDay(w, p), ticksOn(w, d, p)), 0), 0);
    const hw = w.homework ?? [];
    return {
      lessons: [fl.filter(watched).length, fl.length], daily: [ticked, boxes], homework: [hw.filter((_, i) => homeworkDone(w, i)).length, hw.length],
    };
  }
  const allDone = (c) => c.lessons[0] + c.daily[0] + c.homework[0];
  const allOf = (c) => c.lessons[1] + c.daily[1] + c.homework[1];

  // ---- Moving between screens ----
  function go(next, replace = false) {
    stopPlayer();
    where = next;
    history[replace ? 'replaceState' : 'pushState']({ view: 'qn', ...next }, '');
    render();
  }
  function render(state) {
    if (state) { stopPlayer(); where = state; }
    show('qn');
    document.body.classList.add('in-qn');
    const draw = { home: drawHome, week: drawWeek, lesson: drawLesson, calls: drawCalls, call: drawCall, how: drawHow, transcript: drawTranscript, remind: drawRemind }[where.s] ?? drawWeek;
    hidePick();
    $('qn').replaceChildren(...draw().filter((x) => x != null)); // a part a screen leaves out is null, never the word
    if (where.s === 'remind') fillAlerts();
    scrollTo(0, 0);
  }
  const back = (words) => el('button', { type: 'button', class: 'qn-back', 'aria-label': `Back${words ? ` to ${words}` : ''}`, onclick: () => history.back() }, '‹');
  const top = (...rest) => el('div', { class: 'qn-top' }, ...rest);
  const crumb = (words) => el('span', { class: 'qn-crumb' }, words);
  const capsule = (w) => el('span', { class: 'qn-wk' }, weekName(w));
  const callsLink = () => {
    const live = liveState(callOf());
    return el('button', { type: 'button', class: `qn-gc${live && live.kind !== 'later' ? ' qn-gc-live' : ''}`, onclick: () => go({ s: 'calls' }) }, 'Group Calls ›');
  };
  const eyebrow = (words) => el('p', { class: 'qn-eyebrow' }, words);
  const questLogo = () => { const pic = document.createElement('picture'); pic.innerHTML = '<source srcset="brand/logo-sovran-dark.svg" media="(prefers-color-scheme: dark)"><img src="brand/logo-sovran.svg" alt="" height="50">'; return pic; };
  const heading = (words, cls = '') => el('h1', { class: `qn-title ${cls}` }, words);
  const part = (label, line) => el('div', { class: 'qn-ph' }, label ? el('b', {}, label) : null, line ? el('span', {}, line) : null);
  const due = (line) => el('div', { class: 'qn-ph qn-by' }, el('span', {}, line)); // by when, in red so it's seen first (the owner, 28 Dec 2026)
  const sampleNote = () => (sample ? el('p', { class: 'qn-sample' }, 'Sample content, to try the screens. Your real weeks show here once their films and practices are in.') : null);
  const panel = (...kids) => el('div', { class: 'qn-panel' }, ...kids);

  // ---- 0: Sovran Quest, the weeks ----
  function drawHome() {
    const first = weeks[0];
    const rows = weeks.map((w) => {
      const c = counts(w);
      const now = w === current();
      const done = allOf(c) > 0 && allDone(c) === allOf(c);
      return el('button', { type: 'button', class: `qn-wl${now ? ' qn-now' : ''}`, onclick: () => go({ s: 'week', week: w.number, tab: firstTab(w) }) },
        el('span', { class: 'qn-wl-words' }, el('span', { class: 'qn-n' }, `${WEEK(w)}${now ? (w.intermission ? ' · NOW' : ' · THIS WEEK') : ''}`), el('b', {}, w.title || weekName(w)),
          now && allOf(c) ? el('span', { class: 'qn-mini' }, el('i', { style: { width: `${Math.round((allDone(c) / allOf(c)) * 100)}%` } })) : null),
        el('span', { class: `qn-st${done ? ' qn-ok' : ''}` }, now ? 'Open ›' : done ? '✓ Done' : '›'));
    });
    const call = callOf();
    return [
      top(back('go Sovran'), crumb('go Sovran')),
      // The Sovran Quest logo of brand v4, badge and lettering, in place of the picture and the name (the owner, 1 Jan 2027);
      // white letters when the phone is dark.
      el('div', { class: 'qn-home-head' },
        el('div', {}, el('h1', { class: 'qn-title qn-quest qn-logo' }, el('span', { class: 'qn-vh' }, 'Sovran Quest'), questLogo()),
          first?.call_on ? eyebrow(`${first.group === 'SAMPLE' ? 'SQ01' : first.group} · FROM ${titleCase(dateOf(first.call_on).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }))}`) : null)),
      sampleNote(),
      panel(
        part('YOUR WEEKS', 'Tap a week to open it.'), ...rows,
        part('GROUP CALLS', 'Replays and transcripts of every call.'),
        el('button', { type: 'button', class: 'qn-wl', onclick: () => go({ s: 'calls' }) },
          el('span', { class: 'qn-wl-words' }, el('b', {}, 'Group Calls'), call ? el('span', { class: 'qn-every' }, everyWords(call)) : null), el('span', { class: 'qn-st' }, '›')),
        // Group Circle from here too (the owner, 30 Nov 2026: keep the square on go Sovran and add a row here). Only on
        // go Sovran itself (openGroup); Daniel's preview page has no Group Circle.
        ...(openGroup ? [part('GROUP CIRCLE', 'Posts and replies from your group.'),
          el('button', { type: 'button', class: 'qn-wl qn-circle', onclick: () => openGroup() },
            el('span', { class: 'qn-wl-words' }, el('b', {}, 'Group Circle'), groupNew?.() ? el('span', { class: 'qn-every' }, `${groupNew()} NEW`) : null), el('span', { class: 'qn-st' }, '›'))] : [])),
    ];
  }
  function everyWords(call) {
    const next = callAround(call);
    if (!next) return '';
    return `EVERY ${DAYS[next.start.getDay()].toUpperCase()}, ${hourWords(next.start)}`;
  }

  // ---- 1: a week, with its three tabs ----
  function drawWeek() {
    const w = weekOf(where.week);
    const tab = tabsOf(w).includes(where.tab) ? where.tab : firstTab(w);
    const c = counts(w);
    const tabButton = (name, words, [a, b]) => el('button', { type: 'button', role: 'tab', class: 'qn-tab', 'aria-selected': String(tab === name),
      onclick: () => go({ s: 'week', week: w.number, tab: name }, true) }, words, b ? el('small', {}, ` ${a}/${b}`) : null);
    const body = { lessons: lessonsTab, daily: dailyTab, homework: homeworkTab }[tab](w);
    return [
      top(back('Sovran Quest'), capsule(w), callsLink()),
      eyebrow(w.intermission ? 'YOUR MISSIONS' : `${WEEK(w)} MISSIONS`), heading(w.title || weekName(w)),
      allOf(c) ? el('div', { class: 'qn-prog' }, el('span', { class: 'qn-bar' }, el('i', { style: { width: `${Math.round((allDone(c) / allOf(c)) * 100)}%` } })), `${allDone(c)} of ${allOf(c)} done`) : null,
      sampleNote(),
      el('div', { class: 'qn-tabs', role: 'tablist' }, ...tabsOf(w).map((name) => tabButton(name, { lessons: 'Lessons', daily: 'Every day', homework: toDo(w) }[name], c[name]))),
      el('div', { class: 'qn-panel qn-under-tabs', role: 'tabpanel' }, ...body),
    ];
  }

  // Lessons: where you left off, then the week's films in order.
  function lessonsTab(w) {
    const list = w.films ?? [];
    if (!list.length) return [part('THE LESSONS', `The films for ${weekName(w)} come here.`)];
    const out = [];
    const last = films.last && films.last.week === keyOf(w) ? list.find((f) => f.id === films.last.film) : null;
    const ls = last ? filmState(last) : null;
    if (last && ls.at > 5 && !ls.done) {
      const n = list.indexOf(last) + 1;
      const ch = chapterAt(last, ls.at);
      out.push(part('PICK UP WHERE YOU LEFT OFF'),
        el('button', { type: 'button', class: 'qn-cont', onclick: () => go({ s: 'lesson', week: w.number, film: last.id, resume: true }) },
          el('span', { class: 'qn-pl', 'aria-hidden': 'true' }, '▶'),
          el('span', {}, el('b', {}, 'Continue where you left off'), el('small', {}, `Lesson ${n}${ch ? ` · Chapter ${ch.n}` : ''} · at ${clock(ls.at)}`))));
    }
    out.push(part(`THE LESSONS FOR ${WEEK(w)}`, 'Watch them in order. Tick each one you’ve watched.'));
    list.forEach((f, i) => {
      const s = filmState(f);
      const chapters = (f.chapters ?? []).length > 1 ? ` · ${f.chapters.length} chapters` : '';
      const thumb = thumbSrc(f);
      const pic = el('span', { class: 'qn-thumb', style: thumb ? { backgroundImage: `url("${thumb}")` } : null }, el('span', { class: 'qn-thumb-n' }, String(i + 1)), el('span', { 'aria-hidden': 'true' }, '▶'));
      coverOf(f, access).then((url) => { if (url) pic.style.backgroundImage = `url("${url}")`; });
      out.push(el('div', { class: 'qn-film-row' },
        el('button', { type: 'button', class: 'qn-film', onclick: () => go({ s: 'lesson', week: w.number, film: f.id }) },
          pic,
          el('span', { class: 'qn-film-words' }, el('b', {}, f.title), el('small', {}, `${minutes(f.duration)}${chapters}`),
            !seenByMe(f) && !s.done && s.max > 0 ? el('span', { class: 'qn-mini' }, el('i', { style: { width: `${Math.min(100, Math.round((s.max / (f.duration || 1)) * 100))}%` } })) : null)),
        watchRing(f)));
    });
    return out;
  }
  function chapterAt(f, at) {
    const list = f.chapters ?? [];
    let found = null;
    list.forEach((c, i) => { if (c.at <= at) found = { ...c, n: i + 1 }; });
    return found;
  }

  // Every day: pick a day, then tick each time. Earlier days of the week can be ticked; days to come can't.
  function dailyTab(w) {
    const practices = w.practices ?? [];
    if (!practices.length) return [part('THE DAILY PRACTICE', `This week’s practice comes here.`)];
    const days = weekDays(w);
    const now = today();
    if (!dayChosen || !days.includes(dayChosen)) dayChosen = days.includes(now) ? now : days.filter((d) => d <= now).at(-1) ?? days[0];
    const before = weeks.find((x) => x.number === w.number - 1);
    const isNew = (p) => before && !(before.practices ?? []).some((q) => q.name === p.name);
    const chips = days.map((d) => {
      const dots = practicesOn(w, d).flatMap((p) => Array.from({ length: perDay(w, p) }, (_, i) => el('i', { style: i < ticksOn(w, d, p) ? { background: p.colour || '#059e30' } : null })));
      return el('button', { type: 'button', class: 'qn-d', 'aria-pressed': String(d === dayChosen), disabled: d > now ? true : null,
        onclick: () => { dayChosen = d; render(); } }, DAYS[dateOf(d).getDay()].slice(0, 3), el('span', { class: 'qn-dots' }, ...dots));
    });
    const key = el('div', { class: 'qn-key' }, ...practices.map((p) => el('span', {}, el('i', { style: { background: p.colour || '#059e30' } }), p.name)));
    const rows = practicesOn(w, dayChosen).map((p) => {
      const n = ticksOn(w, dayChosen, p);
      const many = perDay(w, p);
      const rings = Array.from({ length: many }, (_, i) => el('button', { type: 'button', class: 'qn-ring', 'aria-pressed': String(i < n), 'aria-label': `${p.name}: time ${i + 1}${i < n ? ', done' : ''}`,
        onclick: () => tick(w, dayChosen, p, i + 1 <= n ? i : i + 1) }, i < n ? '✓' : many > 1 ? String(i + 1) : ''));
      const how = p.how_film ? el('button', { type: 'button', class: 'qn-how', onclick: () => go({ s: 'how', week: w.number, practice: p.id, tab: 'daily' }) }, 'How to do it ›') : null;
      return el('div', { class: 'qn-prac', style: { '--k': p.colour || '#059e30' } },
        p.picture ? el('img', { class: p.picture === 'stop' ? 'qn-ico' : 'qn-fig', src: pictureSrc(p.picture), alt: '' }) : null,
        el('div', { class: 'qn-prac-words' }, el('span', { class: 'qn-kl' }, titleCase(p.name)),
          el('span', { class: 'qn-sub' }, practiceLine({ ...p, per_day: perDay(w, p) }, true), isNew(p) ? el('span', { class: 'qn-new' }, 'New this week') : null), how),
        el('div', { class: 'qn-rings' }, ...rings),
        // What the guide wrote under the practice, full width under the name and rings (D, 15 Dec 2026).
        p.how ? el('p', { class: 'qn-prac-how' }, p.how) : null);
    });
    // The heading names the first and the last day shown, as the computer's does (29 Nov 2026).
    const first = DAYS[dateOf(days[0]).getDay()].toUpperCase(), last = DAYS[dateOf(days.at(-1)).getDay()].toUpperCase();
    const stop = stopOf(w);
    return [
      part(`THE DAILY PRACTICE, ${first} TO ${last}`, 'Pick a day, then tick each time you do it.'),
      el('div', { class: 'qn-days' }, ...chips), key,
      el('p', { class: 'qn-dayname' }, titleCase(DAYS[dateOf(dayChosen).getDay()])),
      ...rows,
      stop ? part('TRAINING REMINDERS', 'When go Sovran reminds you to train.') : null,
      stop ? el('button', { type: 'button', class: 'qn-wl qn-remrow', onclick: () => go({ s: 'remind' }) },
        el('span', { class: 'qn-wl-words' }, el('b', {}, 'Training Reminders'), el('span', { class: 'qn-remwhen' }, remindWords())), el('span', { class: 'qn-st' }, '›')) : null,
      el('p', { class: 'qn-foot' }, 'Your ticks show on go Sovran and Sovran Central.'),
    ];
  }
  // "8:00 AM · 1:00 PM · 8:00 PM", or Off.
  function remindWords() {
    if (!remind.remind || !remind.days.length) return 'Off';
    return remind.times.map((t) => hourWords(new Date(`2000-01-01T${t}`))).join(' · ');
  }
  function practiceLine(p, today) {
    const mins = p.how_film?.duration ? `${Math.round(p.how_film.duration / 60)} minutes, ` : '';
    if (p.per_day === 1) return today ? 'Once today' : 'Once a day';
    return `${mins}${ORDINAL[p.per_day] ?? `${p.per_day} times`}${today ? '' : ' a day'}`.replace(/^./, (c) => c.toUpperCase());
  }
  function tick(w, day, p, count) {
    if (day > today()) return;
    const k = keyOf(w);
    ticks[k] ??= {}; ticks[k][day] ??= {};
    ticks[k][day][p.id] = Math.max(0, Math.min(perDay(w, p), count));
    write(TICKS, ticks);
    // To the cloud, for the computer; STOP Training's count also tells the reminders, so a time already ticked is not reminded.
    waitTick({ week: k, day, practice: p.id, count: ticks[k][day][p.id], stop: p === stopOf(w) });
    sendTicks();
    render();
  }

  // ---- 6: Training Reminders ----
  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
  async function sendRemind() {
    if (!available()) return false;
    try {
      const tz = zone();
      await ask({ action: 'quest_remind', remind: remind.remind, days: remind.days, times: remind.times, tz });
      remind.sent = true; remind.tz = tz;
    } catch { remind.sent = false; } // no signal, or the cloud doesn't keep reminders yet: sent again next time
    write(REMIND, remind);
    return remind.sent;
  }
  function changeRemind(next) {
    remind = { ...remind, ...next, sent: false };
    write(REMIND, remind);
    render();
    sendRemind().then(() => { if (where.s === 'remind') fillAlerts(); });
  }
  function drawRemind() {
    const row = (label, ...right) => el('div', { class: 'qn-setline' }, el('span', { class: 'qn-setlabel' }, label), ...right);
    const toggle = el('button', { type: 'button', role: 'switch', class: 'qn-switch', 'aria-checked': String(remind.remind), 'aria-label': 'Remind me',
      onclick: () => changeRemind({ remind: !remind.remind }) });
    const chips = el('span', { class: 'qn-daychips' }, ...WEEK_ORDER.map((d) => el('button', { type: 'button', class: 'qn-daychip', 'aria-pressed': String(remind.days.includes(d)),
      'aria-label': DAYS[d], onclick: () => changeRemind({ days: remind.days.includes(d) ? remind.days.filter((x) => x !== d) : [...remind.days, d].sort() }) }, DAYS[d][0])));
    const times = remind.times.map((t, i) => {
      const input = el('input', { type: 'time', class: 'qn-time', value: t, 'aria-label': `${NTH[i]} training`, required: true });
      input.addEventListener('change', () => { if (/^\d{2}:\d{2}$/.test(input.value)) changeRemind({ times: remind.times.map((x, j) => (j === i ? input.value : x)) }); });
      const away = i >= 3 ? el('button', { type: 'button', class: 'qn-away', 'aria-label': `Take away the ${NTH[i]} training`,
        onclick: () => changeRemind({ times: remind.times.filter((_, j) => j !== i) }) }, '×') : null;
      return row(`${NTH[i]} training`, el('span', { class: 'qn-timeplus' }, away, input));
    });
    const add = remind.times.length < 5 ? el('button', { type: 'button', class: 'qn-setline qn-addt', onclick: () => {
      const lastAt = remind.times.at(-1) ?? '20:00';
      const h = Math.min(23, Number(lastAt.slice(0, 2)) + 1);
      changeRemind({ times: [...remind.times, `${two(h)}:${lastAt.slice(3)}`] });
    } }, el('i', { 'aria-hidden': 'true' }, '+'), 'Add a training', el('small', {}, 'up to 5')) : null;
    return [
      top(back('Every day'), crumb('Sovran Quest')),
      el('h1', { class: 'qn-stoph qn-remh' }, el('img', { src: pictureSrc('stop'), alt: '' }), 'Training Reminders'),
      el('p', { class: 'qn-remhint' }, 'Choose which 3 times of the day you want to be reminded to do your STOP Training.', el('br'), 'Monday through Friday.'),
      el('div', { class: `qn-setbox${remind.remind ? '' : ' qn-setoff'}` }, row('Remind me', toggle), row('Days', chips), ...times, add),
      el('div', { id: 'qn-alerts', class: 'qn-alerts' }),
    ];
  }
  // Under the times: what this phone still needs before reminders can come (nothing, once alerts are on).
  async function fillAlerts() {
    const here = document.getElementById('qn-alerts');
    if (!here) return;
    const state = await alertsHere();
    const line = (...words) => el('p', { class: 'qn-remhint' }, ...words);
    if (!remind.remind) { here.replaceChildren(); return; }
    if (state === 'cannot') { here.replaceChildren(line(ios && !installed ? 'To get reminders, add go Sovran to your Home Screen, then open it from there.' : 'This phone’s browser can’t show reminders from go Sovran.')); return; }
    if (state === 'denied') { here.replaceChildren(line('Alerts are switched off for go Sovran in this phone’s Settings. Switch them on there to get your reminders.')); return; }
    if (state === 'off') {
      const allow = el('button', { type: 'button', class: 'qn-backbtn qn-allow' }, 'Allow alerts');
      allow.addEventListener('click', async () => {
        allow.disabled = true;
        try { await allowAlerts({ ask, access, kinds: firstKinds(guide()) }); } catch { say('Alerts couldn’t be switched on. Try again in a minute.'); }
        await sendRemind();
        fillAlerts();
      });
      here.replaceChildren(line('Reminders come as alerts on this phone.'), allow);
      return;
    }
    // Alerts allowed (the owner, 28 Nov: say so, never a blank or a stray word).
    here.replaceChildren(remind.sent ? line(el('b', { class: 'qn-alerts-on' }, '✓ Alerts on.'), ' Reminders come at your times.') : line('Your times are kept on this phone. The reminders start soon.'));
  }

  // This week: the homework, each card in the colour of what it uses, with the character it is about.
  function homeworkTab(w) {
    const hw = w.homework ?? [];
    const call = w.call ?? callOf();
    const next = call ? DAYS[call.weekday] : 'Monday';
    const after = w.intermission && call ? callAround(call, dateOf(w.call_on || today()).getTime()) : null; // the first call after the intermission
    if (!hw.length) return [part('', `Your homework comes after ${next}’s call.`)];
    return [
      due(after ? `Use the time between now and our call on ${after.start.toLocaleDateString('en-US', { weekday: 'long' })} ${after.start.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.` : `Any time before ${next}’s call.`),
      ...hw.map((h, i) => {
        const kind = KINDS[h.where];
        const done = homeworkDone(w, i);
        const pic = h.where === 'report' ? 'pattern' : h.picture;
        return el('div', { class: `qn-card${kind ? ' qn-kind' : ''}${pic ? ' qn-has-fig' : ''}`, style: kind ? { '--k': kind.colour, '--kw': kind.words ?? 'var(--qn-on)' } : null },
          el('span', { class: 'qn-num' }, String(i + 1)),
          el('div', { class: 'qn-card-words' }, kind ? el('span', { class: 'qn-kindl' }, kind.label) : null, el('div', { class: 'qn-rich' }, ...richText(h.text)),
            // How to do it, as a daily practice has it (D, 20 Dec 2026: "the same fields as the 'Every day'").
            h.how ? el('p', { class: 'qn-card-how' }, h.how) : null,
            h.how_film ? el('button', { type: 'button', class: 'qn-how qn-card-howlink', onclick: () => go({ s: 'how', week: w.number, homework: i + 1, tab: 'homework' }) }, 'How to do it ›') : null,
            el('button', { type: 'button', class: 'qn-tk', 'aria-pressed': String(done), onclick: () => doneHomework(w, i + 1, !done) }, el('i', {}, done ? '✓' : ''), 'Done')),
          pic ? el('img', { class: 'qn-stand', src: pictureSrc(pic), alt: '' }) : null);
      }),
    ];
  }
  function doneHomework(w, piece, on) {
    const at = new Date().toISOString();
    if (guide() || sample) { tried[`${keyOf(w)}#${piece}`] = on; write(TRIED, tried); } else {
      pending.push({ week: keyOf(w), piece, done: on, at });
      keepPending();
      leave({ kind: 'quest_done', group: w.group, number: w.number, piece, on, at });
      waitTick({ action: 'quest_mark', week: keyOf(w), kind: 'homework', item: String(piece), done: Boolean(on) });
      sendTicks();
    }
    render();
  }

  // ---- 2: a lesson ----
  function drawLesson() {
    const w = weekOf(where.week);
    const list = w.films ?? [];
    const f = list.find((x) => x.id === where.film) ?? list[0];
    if (!f) return drawWeek();
    const s = filmState(f);
    const n = list.indexOf(f) + 1;
    // No full-screen mode (2026-12-09, the owner's wish): on Android, Chrome's full screen lays its own notice over the film
    // ("Drag from top and swipe from the left or right edge to exit full screen"), which no page can reword. controlslist
    // nofullscreen takes the player's full-screen button away and also stops Chrome going full screen when the phone is
    // turned sideways. Turned sideways, the film fills the screen by the page's own layout instead (phone.css, qn-lesson).
    const video = el('video', { class: 'qn-video', controls: true, controlslist: 'nofullscreen', playsinline: true, preload: 'metadata', poster: thumbSrc(f) || null });
    coverOf(f, access).then((url) => { if (url) video.poster = url; });
    const chapters = el('div', { class: 'qn-chapters' });
    const drawChapters = (at) => {
      const list2 = f.chapters ?? [];
      chapters.replaceChildren(...list2.map((c, i) => {
        const end = list2[i + 1]?.at ?? f.duration;
        const playing = at >= c.at && at < end && !video.paused;
        const seen = filmState(f).max >= end - 2 || filmState(f).done;
        return el('button', { type: 'button', class: `qn-ch${playing ? ' qn-ch-now' : ''}`, onclick: () => { seek(c.at); } },
          el('span', { class: 't' }, clock(c.at)), el('span', { class: 'qn-ch-name' }, c.title), playing ? el('span', { class: 's' }, 'Playing') : seen ? el('span', { class: 's qn-ok' }, '✓') : null);
      }));
    };
    const seek = (at) => { if (f.sample) { say('Sample film: your own films play here.'); return; } video.currentTime = at; video.play().catch(() => {}); };
    const box = el('div', { class: 'qn-videobox' }, f.sample ? el('div', { class: 'qn-video qn-video-sample' }, el('span', {}, '▶'), el('small', {}, 'Your films play here')) : video);
    if (!f.sample && f.playback_id) {
      player = attach(video, f, {
        start: where.resume ? s.at : 0,
        progress: (at, duration) => {
          const st = filmState(f);
          films[f.id] = { ...st, at, max: Math.max(st.max, at), done: st.done || (duration > 0 && at >= duration - 15) };
          if (seenByMe(f) !== (typeof st.mine === 'boolean' ? st.mine : st.done)) tickBox.paint();
          if (films[f.id].done && !st.done) { waitTick({ action: 'quest_mark', week: keyOf(w), kind: 'film', item: f.id, done: true }); sendTicks(); }
          films.last = { week: keyOf(w), film: f.id };
          write(FILMS, films);
          drawChapters(at);
        },
      });
    }
    const tickBox = watchRing(f, { words: true });
    const resume = s.at > 5 && !s.done ? el('button', { type: 'button', class: 'qn-resume', onclick: () => seek(s.at) }, el('i', { 'aria-hidden': 'true' }, '▶'), `Carry on from ${clock(s.at)}`) : null;
    drawChapters(-1);
    // Under the film (2026-12-04, the owner's wish): the chapters and the transcript, each a fold that starts shut. With the
    // transcript open the film stays pinned at the top of the screen and the words follow it (qn-lesson-reading).
    const panel = el('div', { class: 'qn-panel qn-flat qn-lesson' }, box, el('div', { class: 'qn-watch-line' }, resume ?? el('span'), tickBox),
      (f.chapters ?? []).length > 1 ? fold('THE CHAPTERS OF THIS LESSON', 'Tap one to jump to it. ✓ means watched.', chapters) : null,
      hasWords(w, f) ? transcriptFold(w, false, { film: f, seek, video: f.sample ? null : video, box }, (on) => panel.classList.toggle('qn-lesson-reading', on)) : null);
    return [
      top(back(weekName(w)), capsule(w)),
      eyebrow(`LESSON ${n} OF ${list.length}`), heading(f.title),
      panel,
    ];
  }
  // A fold that starts shut: its name and line on a bar; tap to open what it holds, tap again to shut it.
  function fold(name, line, body) {
    const inside = el('div', { class: 'qn-foldbody', hidden: true }, body);
    const head = el('button', { type: 'button', class: 'qn-fold', 'aria-expanded': 'false' }, part(name, line), el('span', { class: 'qn-fold-go' }, 'Open'));
    head.addEventListener('click', () => {
      const on = inside.hidden;
      inside.hidden = !on; head.setAttribute('aria-expanded', String(on)); head.lastChild.textContent = on ? 'Close' : 'Open';
      head.classList.toggle('qn-fold-open', on);
    });
    return el('div', { class: 'qn-trfold' }, head, inside);
  }
  const hasWords = (w, f) => (Array.isArray(w.lesson_transcripts) ? w.lesson_transcripts : Object.keys(w.film_transcripts ?? {})).includes(f.id);

  // Turned sideways while a lesson's film plays, the page brings the film to the top so it fills the screen (2026-12-09).
  if (!window.__qnSideways && window.matchMedia) {
    window.__qnSideways = true;
    window.matchMedia(SIDEWAYS).addEventListener?.('change', (e) => {
      const v = document.querySelector('.qn-lesson .qn-videobox video');
      if (e.matches && v && !v.paused) setTimeout(() => v.closest('.qn-videobox')?.scrollIntoView({ block: 'start' }), 250);
    });
  }

  // A signed Mux film in a video element: an iPhone plays it as it is, every other browser through hls.js (loaded only then).
  function attach(video, f, { start = 0, progress }) {
    let hls = null;
    let last = 0;
    const src = filmSrc(f);
    const begin = () => { if (start > 0) { try { video.currentTime = start; } catch { /* set once it can be */ } } };
    video.addEventListener('loadedmetadata', begin, { once: true });
    video.addEventListener('timeupdate', () => { const now = Date.now(); if (now - last > 4000) { last = now; progress(video.currentTime, video.duration || f.duration); } });
    for (const e of ['pause', 'ended', 'seeked', 'play']) video.addEventListener(e, () => progress(video.currentTime, video.duration || f.duration));
    // The phone's own player only where there is no other way (an iPhone: no MediaSource). An Android phone says it can play
    // HLS but shows a broken film for a signed Mux stream (the owner's phone, 29 Nov 2026), so it goes through hls.js too.
    if (!window.MediaSource && video.canPlayType('application/vnd.apple.mpegurl')) video.src = src;
    else {
      loadHls().then((Hls) => {
        if (!Hls?.isSupported()) { video.src = src; return; }
        hls = new Hls(); hls.loadSource(src); hls.attachMedia(video);
      }).catch(() => { video.src = src; });
    }
    return { video, stop() { try { video.pause(); } catch { /* gone */ } hls?.destroy(); } };
  }
  function loadHls() {
    if (window.Hls) return Promise.resolve(window.Hls);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = HLS; s.onload = () => resolve(window.Hls); s.onerror = reject;
      document.head.append(s);
    });
  }
  function stopPlayer() { player?.stop(); player = null; }

  // ---- 11: How to do it (a practice's, or a piece of homework's, 2026-12-20) ----
  function drawHow() {
    const w = weekOf(where.week);
    const homework = Number.isInteger(where.homework);
    const h = homework ? (w.homework ?? [])[where.homework - 1] : null;
    const p = homework ? h && { ...h, name: shortName(plainText(h.text)), colour: KINDS[h.where]?.colour ?? '', picture: h.where === 'report' ? 'pattern' : h.picture }
      : (w.practices ?? []).find((x) => x.id === where.practice);
    if (!p?.how_film) return drawWeek();
    const f = p.how_film;
    const audio = el('video', { class: 'qn-hidden-video', playsinline: true, preload: 'metadata' });
    const line = el('span', { class: 'qn-ln' }, el('i'));
    const at = el('span', {}, '0:00');
    const play = el('button', { type: 'button', class: 'qn-pb', 'aria-label': 'Play' }, '▶');
    const length = el('span', {}, clock(f.duration));
    if (!f.sample && f.playback_id) {
      player = attach(audio, f, { progress: () => {} });
      audio.addEventListener('timeupdate', () => {
        at.textContent = clock(audio.currentTime);
        line.firstChild.style.width = `${Math.min(100, (audio.currentTime / (audio.duration || f.duration || 1)) * 100)}%`;
      });
      audio.addEventListener('play', () => { play.textContent = '❚❚'; play.setAttribute('aria-label', 'Pause'); });
      audio.addEventListener('pause', () => { play.textContent = '▶'; play.setAttribute('aria-label', 'Play'); });
      play.addEventListener('click', () => (audio.paused ? audio.play().catch(() => {}) : audio.pause()));
      line.addEventListener('click', (e) => { const r = line.getBoundingClientRect(); audio.currentTime = ((e.clientX - r.left) / r.width) * (audio.duration || f.duration); });
    } else play.addEventListener('click', () => say('Sample: your STOP Training audio plays here.'));
    return [
      top(back(homework ? toDo(w) : 'Every day'), crumb(homework ? `Sovran Quest · ${toDo(w)}` : 'Sovran Quest · Every day')),
      el('h1', { class: 'qn-stoph' }, p.picture ? el('img', { src: pictureSrc(p.picture), alt: '' }) : null, p.name),
      el('p', { class: 'qn-detail' }, homework ? `HOMEWORK ${where.homework}` : titleCase(practiceLine(p, false))),
      p.how ? el('p', { class: 'qn-how-words' }, p.how) : null,
      el('div', { class: 'qn-panel qn-flat' },
        part('LISTEN ALONG', 'Daniel leads you through it.'),
        el('div', { class: 'qn-player', style: { '--k': p.colour || '#cd1f4a' } },
          el('div', { class: 'qn-rowp' }, play, el('div', {}, el('b', {}, f.title), el('small', {}, `Audio · ${clock(f.duration)}`))),
          line, el('div', { class: 'qn-ptm' }, at, length), audio),
        homework ? part('MARK YOUR HOMEWORK DONE', `Tick Done on ${toDo(w)}.`) : part('COMPLETE YOUR TRAINING SESSION', 'Make sure to mark your practice complete.'),
        el('button', { type: 'button', class: 'qn-backbtn', onclick: () => history.back() }, homework ? '‹ Mark it done' : '‹ Complete it')),
    ];
  }

  // ---- 8: Group Calls ----
  function drawCalls() {
    const call = callOf();
    const live = liveState(call);
    const calls = weeks.filter((w) => w.summary || safeUrl(w.replay_url) || w.has_transcript);
    const out = [];
    if (live && live.kind !== 'later') {
      const name = current()?.title && live.kind === 'live' ? current().title : 'Your group call';
      const meet = safeUrl(call?.meet_url);
      out.push(el('div', { class: 'qn-ph qn-ph-line' }, el('b', {}, live.kind === 'live' ? 'THE CALL IS ON NOW' : 'THE CALL STARTS SOON')),
        el('div', { class: 'qn-joinc' },
          el('small', {}, live.kind === 'live' ? [el('span', { class: 'qn-dot' }), `LIVE NOW · STARTED ${hourWords(live.start)}`] : `COMING UP IN ${live.minutes} ${live.minutes === 1 ? 'MINUTE' : 'MINUTES'} · ${hourWords(live.start)}`),
          el('b', {}, name),
          meet ? el('a', { class: 'qn-meet', href: meet, target: '_blank', rel: 'noopener' }, el('span', { class: 'qn-cam', 'aria-hidden': 'true' }), 'Join on Google Meet') : el('p', { class: 'qn-jn' }, 'The Join link comes here.')));
    }
    out.push(part('THE REPLAYS AND TRANSCRIPTS', 'Tap a call for its summary, replay and transcript.'));
    if (!calls.length) out.push(el('p', { class: 'qn-foot' }, 'The first call shows here after it.'));
    calls.forEach((w, i) => {
      const latest = i === calls.length - 1;
      out.push(el('button', { type: 'button', class: `qn-call${latest ? ' qn-latest' : ''}`, onclick: () => go({ s: 'call', week: w.number }) },
        el('small', {}, `${WEEK(w)}${w.call_on ? ` · ${titleCase(longDay(w.call_on))}` : ''}`),
        el('b', {}, w.title || `${weekName(w)} call`), latest ? el('span', { class: 'qn-tagl' }, 'Latest') : null, el('span', { class: 'qn-go', 'aria-hidden': 'true' }, '›')));
    });
    if (live?.kind === 'later') {
      out.push(el('div', { class: 'qn-nextq' }, calendarIcon(), el('div', {},
        el('small', {}, `NEXT CALL · ${nextName(weeks)}`),
        el('span', {}, `${live.start.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}, ${hourWords(live.start)}`),
        el('span', {}, 'Join opens here 15 minutes before, in Google Meet.'))));
    }
    return [top(back('Sovran Quest'), crumb('Sovran Quest')), heading('Group Calls', 'qn-gct'), call ? el('p', { class: 'qn-detail' }, everyWords(call)) : null, sampleNote(),
      el('div', { class: 'qn-panel qn-flat' }, ...out)];
  }

  // One call: its summary, the replay, Ask Sovran Advisor about it, and the transcript folded shut under them (the owner,
  // 28 Nov: "I want the whole transcript to be able to be seen ... hidden behind an accordion ... then there's a search
  // function").
  function drawCall(open = false) {
    const w = weekOf(where.week);
    const replay = safeUrl(w.replay_url);
    const words = `About the ${weekName(w)} group call of my Sovran Quest${w.title ? ` (${w.title})` : ''}: `;
    const fills = Boolean(ai.fill);
    return [
      top(back('Group Calls'), crumb('Group Calls')),
      eyebrow(`${WEEK(w)}${w.call_on ? ` · ${titleCase(longDay(w.call_on))}` : ''}`), heading(w.title || `${weekName(w)} call`),
      el('div', { class: 'qn-panel qn-flat' },
        w.summary ? part('THE SUMMARY') : null, w.summary ? el('div', { class: 'qn-rich qn-summary' }, ...richText(w.summary)) : null,
        part('THE REPLAY'),
        el('div', { class: 'qn-acts' },
          replay ? el('a', { class: 'qn-pill', href: replay, target: '_blank', rel: 'noopener' }, 'Watch the replay ↗') : el('span', { class: 'qn-pill qn-pill-off' }, 'No replay yet')),
        part('ASK ABOUT IT', 'Your Sovran Advisor has read the call.'),
        el('a', { class: 'qn-pill qn-pill-solid', href: fills ? ai.fill + encodeURIComponent(words) : ai.href, target: '_blank', rel: 'noopener',
          onclick: () => { try { navigator.clipboard?.writeText(words).catch(() => {}); } catch { /* the words are still on the page */ } } }, 'Ask my Sovran Advisor ↗'),
        w.has_transcript ? transcriptFold(w, open) : null),
    ];
  }
  // An older link to the transcript's own screen opens the call with the transcript unfolded.
  const drawTranscript = () => drawCall(true);

  // The transcript: shut until it is opened; then a search box and every line, and words can be selected.
  // lesson: { film, seek } for a lesson film's words (its own highlights, under the week's key ~ the film's id).
  const lessonOf = new Map();
  function transcriptFold(w, startOpen, lesson = null, onToggle = null) {
    const k = lesson ? `${keyOf(w)}~${lesson.film.id}` : keyOf(w);
    if (lesson) lessonOf.set(k, lesson);
    const body = el('div', { class: 'qn-trbody', hidden: !startOpen });
    const head = el('button', { type: 'button', class: 'qn-fold', 'aria-expanded': String(startOpen) },
      el('span', { class: 'qn-ph' }, el('b', {}, 'THE TRANSCRIPT'), el('span', {}, lesson ? 'The whole lesson in words.' : 'The whole call in words.')),
      el('span', { class: 'qn-fold-go' }, startOpen ? 'Close' : 'Open'));
    let filled = false;
    const openIt = (on) => {
      body.hidden = !on; head.setAttribute('aria-expanded', String(on)); head.lastChild.textContent = on ? 'Close' : 'Open';
      head.classList.toggle('qn-fold-open', on);
      if (on && !filled) { filled = true; fillTranscript(w, k, body, lesson); }
      if (!on) hidePick();
      onToggle?.(on);
    };
    head.addEventListener('click', () => openIt(body.hidden));
    const out = el('div', { class: 'qn-trfold' }, head, body);
    if (startOpen) queueMicrotask(() => openIt(true));
    return out;
  }
  function fillTranscript(w, k, body, lesson = null) {
    const lines = el('div', { class: 'qn-lines', 'data-week': k }, el('p', { class: 'qn-foot' }, 'Opening the transcript…'));
    const look = lesson ? 'Search the lesson' : 'Search the call';
    const search = el('input', { type: 'search', class: 'qn-search', placeholder: look, 'aria-label': look, autocomplete: 'off' });
    const found = el('p', { class: 'qn-found', role: 'status' });
    body.replaceChildren(search, found, el('p', { class: 'qn-trhint' }, lesson ? 'Tap a time to play the lesson from there. Select any words to highlight them, comment, save them to your Inbox or ask about them.'
      : 'Select any words to highlight them, comment, save them to your Inbox or ask about them.'), lines);
    const fill = (list, look) => {
      const want = look.trim().toLowerCase();
      let hits = 0;
      lines.replaceChildren(...(list.length ? list.flatMap((l) => {
        // A lesson: Daniel's script in paragraphs, a chapter's name over the first of its paragraphs, each paragraph's
        // time a button that plays the film from there.
        const from = lesson && Number.isFinite(l.at) ? Math.floor(l.at) : null;
        const p = lesson ? el('p', { 'data-who': '', 'data-at': from == null ? '' : clock(from), 'data-t': Number.isFinite(l.at) ? String(l.at) : '', class: 'qn-lsn' },
          from == null ? null : el('button', { type: 'button', class: 'qn-at-go', onclick: () => lesson.seek(from) }, clock(from)))
          : el('p', { 'data-who': l.who || '', 'data-at': l.at || '' }, el('b', {}, l.who || ' ', l.at ? el('span', { class: 'qn-at' }, l.at) : null));
        const words = el('span', { class: 'qn-said' });
        if (want && l.text.toLowerCase().includes(want)) {
          hits += 1;
          let rest = l.text; let pos;
          while ((pos = rest.toLowerCase().indexOf(want)) >= 0) { words.append(rest.slice(0, pos), el('mark', { class: 'qn-hit' }, rest.slice(pos, pos + want.length))); rest = rest.slice(pos + want.length); }
          words.append(rest);
        } else words.append(l.text);
        p.append('\n', words, '\n'); // a line break around the words, so words chosen at a line's edge stay whole words (not "40Mine")
        return lesson && l.chapter ? [el('h3', { class: 'qn-trch' }, l.chapter), p] : [p];
      }) : [el('p', { class: 'qn-foot' }, lesson ? 'This lesson has no transcript yet.' : 'This call has no transcript.')]));
      found.textContent = want ? (hits ? `Found in ${hits} ${hits === 1 ? 'place' : 'places'}` : 'Not found') : '';
      drawMarks(lines, k);
      if (want) lines.querySelector('mark.qn-hit')?.scrollIntoView({ block: 'center' });
      follower?.mark(true);
    };
    const follower = lesson?.video ? followFilm(lesson, lines, body) : null;
    lines.redraw = () => fill(transcripts.get(k) ?? [], search.value);
    (async () => {
      if (!transcripts.has(k)) {
        try {
          if (lesson) {
            const all = w.film_transcripts ?? (await ask({ action: 'quest_transcript', number: w.number, ...(guide() ? { group: w.group } : {}) })).films ?? {};
            transcripts.set(k, (Array.isArray(all[lesson.film.id]) ? all[lesson.film.id] : []).filter((l) => l && typeof l.text === 'string'));
          } else {
            const text = w.group === 'SAMPLE' ? SAMPLE_TRANSCRIPT : (await ask({ action: 'quest_transcript', number: w.number, ...(guide() ? { group: w.group } : {}) })).transcript ?? '';
            transcripts.set(k, transcriptLines(text));
          }
        } catch (err) {
          lines.replaceChildren(el('p', { class: 'qn-foot' }, err.message || 'The transcript could not be opened. Try again when you have signal.'));
          return;
        }
      }
      fill(transcripts.get(k), '');
    })();
    let typing = 0;
    search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { if (transcripts.has(k)) fill(transcripts.get(k), search.value); }, 200); });
  }

  // While a lesson plays, the paragraph being said is marked (qn-now) and the words keep it in sight, just under the pinned film.
  // Following stops the moment the student touches, scrolls or selects in the words, and a Follow the film button brings it
  // back. → { mark(jump) }
  function followFilm(lesson, lines, body) {
    const { video, box } = lesson;
    let following = true;
    let now = null;
    const again = el('button', { type: 'button', class: 'qn-follow', hidden: true, onclick: () => { following = true; again.hidden = true; mark(true); } }, '▶ Follow the film');
    body.append(again);
    const stop = (e) => { if (!following || video.paused || e?.target?.closest?.('.qn-at-go, .qn-follow')) return; following = false; again.hidden = false; };
    const mark = (jump = false) => {
      const t = video.currentTime;
      let at = null;
      for (const p of lines.querySelectorAll('p.qn-lsn[data-t]')) { if (p.dataset.t !== '' && Number(p.dataset.t) < t + 1) at = p; else if (p.dataset.t !== '') break; }
      if (video.paused && t < 0.5) at = null; // not started yet: nothing is being said
      const moved = at !== now;
      if (moved) { now?.classList.remove('qn-now'); at?.classList.add('qn-now'); now = at; }
      if (at && following && !body.hidden && !video.paused && (moved || jump)) {
        at.style.scrollMarginTop = `${(box?.offsetHeight ?? 0) + 16}px`;
        at.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    };
    video.addEventListener('timeupdate', () => mark());
    video.addEventListener('seeked', () => mark(true));
    video.addEventListener('play', () => mark(true));
    for (const e of ['touchmove', 'wheel', 'pointerdown']) lines.addEventListener(e, stop, { passive: true });
    // Scrolling the page anywhere but on the film stops following too.
    const page = (e) => { if (!lines.isConnected) { for (const n of ['touchmove', 'wheel']) document.removeEventListener(n, page); return; } if (!box?.contains(e.target)) stop(e); };
    for (const n of ['touchmove', 'wheel']) document.addEventListener(n, page, { passive: true });
    return { mark };
  }

  // ---- Selecting words in a transcript: Highlight, Comment, Save to my Inbox, Ask my Sovran Advisor ----
  // The highlights as they stand: the computer's copy, with what was done here since laid over it (as My reports does).
  const marksOf = (k) => withPending(qmarks[k] ?? [], markOps.filter((o) => o.k === k));
  const sendOp = (o) => {
    if (/^SAMPLE-/.test(o.k)) return; // the sample weeks' highlights stay on this phone
    const { mark, sent: _s, ...rest } = o;
    leave({ kind: 'quest_tmark', ...rest, ...(mark ?? {}), id: o.id, at: o.at }); // sealed, to the computer; kept here until there is signal
  };
  function didMark(op) {
    const o = { ...op, at: new Date().toISOString() };
    o.sent = o.at;
    markOps = [...markOps, o];
    write(QMARK_OPS, markOps);
    sendOp(o);
  }
  // The computer's copy came (the quest shelf): what it shows is let go here, and what it still lacks long after it was
  // sent is sent again (a computer that was not yet up to date when the note came). The highlights made here before
  // they were shared go up once.
  function takeComputerMarks(s) {
    const base = s.tmarks;
    if (!read(QMARKS_UP, null)) {
      const time = new Date().toISOString();
      for (const [k, list] of Object.entries(qmarks)) {
        for (const m of Array.isArray(list) ? list : []) {
          if (!m?.id || (base[k] ?? []).some((x) => x.id === m.id) || markOps.some((o) => o.id === m.id)) continue;
          markOps.push({ op: 'add', k, id: m.id, mark: { quote: m.quote, prefix: m.prefix ?? '', suffix: m.suffix ?? '', comment: m.comment ?? '', at: m.at ?? time }, at: time, sent: '' });
        }
      }
      write(QMARKS_UP, { at: time });
    }
    const left = new Set();
    for (const k of new Set(markOps.map((o) => o.k))) for (const o of stillPending(base[k] ?? [], markOps.filter((x) => x.k === k))) left.add(o);
    markOps = markOps.filter((o) => left.has(o));
    const shelfAt = Date.parse(s.at ?? '') || 0;
    for (const o of markOps) {
      if (shelfAt - (Date.parse(o.sent || '') || 0) > 10 * 60_000) { o.sent = new Date().toISOString(); sendOp(o); }
    }
    qmarks = base;
    write(QMARKS, qmarks);
    write(QMARK_OPS, markOps);
  }
  // The highlights drawn on their words, over what the search marked.
  function drawMarks(lines, k) {
    const index = textIndex(lines);
    for (const m of marksOf(k)) {
      const at = locate(index.text, m);
      if (!at) continue;
      wrap(textIndex(lines), at.start, at.end, { class: `qn-hl${m.comment ? ' qn-hl-note' : ''}`, 'data-qmark': m.id, tabindex: '0' });
    }
  }
  let pick = null;
  let chosen = null;
  let barTouched = 0;
  function pickBar() {
    if (pick) return pick;
    const robot = svg('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6v2.4"/><rect x="5.5" y="6" width="13" height="11.4" rx="2.8"/><path d="M9.4 10.8v.8M14.6 10.8v.8M9.6 14.4h4.8"/></svg>');
    const askLink = el('a', { class: 'qn-pick-ask', href: ai.href, target: '_blank', rel: 'noopener' }, robot, el('span', {}, 'Ask my Sovran Advisor'));
    pick = el('div', { class: 'pick qn-pick', role: 'toolbar', 'aria-label': 'The words you selected', hidden: true },
      el('button', { type: 'button', onclick: () => keepMark('') }, 'Highlight'),
      el('button', { type: 'button', onclick: () => { const held = chosen; if (held) markSheet({ quote: held.quote, save: (words) => { chosen = held; keepMark(words); } }); } }, 'Comment'),
      el('button', { type: 'button', class: 'qn-pick-two', onclick: () => { const held = chosen; if (held) inboxSheet(held); } }, el('span', {}, 'Save to my Inbox')),
      askLink);
    pick.addEventListener('pointerdown', () => { barTouched = Date.now(); });
    pick.addEventListener('mousedown', (e) => e.preventDefault()); // the words stay selected while the bar is pressed
    askLink.addEventListener('click', () => {
      if (!chosen) return;
      const words = `${callWords(chosen)}: “${chosen.quote.replace(/\s+/g, ' ')}”\n\n${ai.ask ? `${ai.ask}\n\n` : ''}My question: `;
      try { navigator.clipboard?.writeText(words).catch(() => {}); } catch { /* the words are still on the page */ }
      const fills = Boolean(ai.fill) && words.length <= 1800;
      askLink.href = fills ? ai.fill + encodeURIComponent(words) : ai.href;
      say(fills ? `Opening ${ai.name ?? 'your AI'} with your words in the box. Add your question.` : `Copied. Paste it into ${ai.name ?? 'your AI'} and add your question.`);
      window.getSelection()?.removeAllRanges();
      hidePick();
    });
    document.body.append(pick);
    return pick;
  }
  function hidePick() { if (pick) pick.hidden = true; chosen = null; }
  // "From the Week 2 group call of my Sovran Quest (Meeting the Tyrant), Daniel Piatek at 41:40"
  function callWords(c) {
    const w = weekOf(where.week);
    const lesson = lessonOf.get(c.k);
    if (lesson) return `From the ${weekName(w)} lesson “${lesson.film.title}” of my Sovran Quest${c.at ? `, at ${c.at}` : ''}`;
    return `From the ${weekName(w)} group call of my Sovran Quest${w.title ? ` (${w.title})` : ''}${c.who ? `, ${c.who}` : ''}${c.at ? ` at ${c.at}` : ''}`;
  }
  // The selected words, the part of them inside the transcript (a handle pulled past its edge keeps the words inside).
  function selectionInfo() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const lines = document.querySelector('#qn .qn-lines[data-week]');
    const range = sel.getRangeAt(0).cloneRange();
    if (!lines || !range.intersectsNode(lines)) return null;
    if (!lines.contains(range.startContainer)) range.setStart(lines, 0);
    if (!lines.contains(range.endContainer)) range.setEnd(lines, lines.childNodes.length);
    const index = textIndex(lines);
    const start = offsetOf(lines, range.startContainer, range.startOffset);
    const end = offsetOf(lines, range.endContainer, range.endOffset);
    if (start == null || end == null || end <= start) return null;
    const words = wholeWords(index.text, start, end);
    if (!words) return null;
    const line = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest('p');
    return { lines, k: lines.dataset.week, who: line?.dataset.who ?? '', at: line?.dataset.at ?? '', ...words };
  }
  // The bar stays while words are selected, also while the handles are pulled (the owner, 28 Nov: "how to make it so
  // that it's reliable?"): it goes only when nothing is selected any more, and it keeps its place once shown.
  let settling = 0;
  document.addEventListener('selectionchange', () => {
    clearTimeout(settling);
    settling = setTimeout(() => {
      if ($('qn').hidden || !$('sheet').hidden) return;
      const info = selectionInfo();
      if (info) {
        chosen = info;
        const bar = pickBar();
        if (bar.hidden) {
          const box = window.getSelection().getRangeAt(0).getBoundingClientRect();
          bar.classList.toggle('is-top', box.bottom > window.innerHeight - 230);
          bar.hidden = false;
        }
      } else if (window.getSelection()?.isCollapsed !== false && Date.now() - barTouched > 700) hidePick();
    }, 150);
  });
  function keepMark(comment) {
    if (!chosen) return;
    const { k, quote, prefix, suffix, lines } = chosen;
    didMark({ op: 'add', k, id: newId(), mark: { quote, prefix, suffix, comment: comment.trim() } });
    window.getSelection()?.removeAllRanges();
    closeSheet();
    hidePick();
    lines.redraw?.();
  }
  const closeSheet = () => { $('sheet').hidden = true; $('sheet').replaceChildren(); };
  // The comment on a highlight: written when it is made, or changed (or the highlight removed) by tapping it.
  function markSheet({ quote, comment = '', save, mark = null, k = null }) {
    if (pick) pick.hidden = true;
    const sheet = $('sheet');
    const box = el('textarea', { class: 'sheet-text', rows: '4', placeholder: 'Your comment…', 'aria-label': 'Your comment', maxlength: '4000' });
    box.value = comment;
    let sure = false;
    const remove = mark ? el('button', { type: 'button', class: 'sheet-quiet', onclick: () => {
      if (!sure) { sure = true; remove.textContent = 'Tap again to remove'; return; }
      didMark({ op: 'remove', k, id: mark.id });
      closeSheet();
      document.querySelector('#qn .qn-lines[data-week]')?.redraw?.();
    } }, 'Remove highlight') : el('button', { type: 'button', class: 'sheet-quiet', onclick: () => { closeSheet(); hidePick(); } }, 'Cancel');
    sheet.replaceChildren(
      el('button', { type: 'button', class: 'sheet-close', 'aria-label': 'Close', onclick: () => { closeSheet(); hidePick(); } }, '×'),
      el('p', { class: 'sheet-quote' }, `“${short(quote, 160)}”`), box,
      el('div', { class: 'sheet-actions' }, remove, el('button', { type: 'button', class: 'sheet-save', onclick: () => save(box.value) }, mark ? 'Save' : 'Save comment')));
    sheet.hidden = false;
    if (!mark) box.focus();
  }
  // Save to my Inbox: the words, where they were said, and a thought of the student's own if they add one.
  function inboxSheet(held) {
    if (pick) pick.hidden = true;
    const sheet = $('sheet');
    const box = el('textarea', { class: 'sheet-text', rows: '3', placeholder: 'Add a thought of your own (you can leave this empty)', 'aria-label': 'Your thought', maxlength: '4000' });
    const status = el('p', { class: 'status', role: 'status' });
    const send = el('button', { type: 'button', class: 'sheet-save' }, 'Save to my Inbox');
    send.addEventListener('click', async () => {
      send.disabled = true;
      const thought = box.value.trim();
      const body = `“${held.quote.replace(/\s+/g, ' ')}”\n\n${callWords(held)}.${thought ? `\n\n${thought}` : ''}`;
      try {
        await leave({ body, world: 'inner', at: new Date().toISOString() });
        window.getSelection()?.removeAllRanges();
        closeSheet(); hidePick();
        say('Saved. It will be in your Inbox when your computer is on.');
      } catch { status.textContent = 'That didn’t go. Try again in a minute.'; send.disabled = false; }
    });
    sheet.replaceChildren(
      el('button', { type: 'button', class: 'sheet-close', 'aria-label': 'Close', onclick: () => { closeSheet(); hidePick(); } }, '×'),
      el('p', { class: 'sheet-quote' }, `“${short(held.quote, 160)}”`), box, status,
      el('div', { class: 'sheet-actions' }, el('button', { type: 'button', class: 'sheet-quiet', onclick: () => { closeSheet(); hidePick(); } }, 'Cancel'), send));
    sheet.hidden = false;
  }
  // Tapping a highlight opens its comment.
  document.addEventListener('click', (event) => {
    const hit = event.target.closest?.('#qn mark.qn-hl');
    if (!hit) return;
    const lines = hit.closest('.qn-lines[data-week]');
    const k = lines?.dataset.week;
    const m = marksOf(k).find((x) => x.id === hit.dataset.qmark);
    if (!m) return;
    markSheet({ quote: m.quote, comment: m.comment, mark: m, k, save: (words) => {
      didMark({ op: 'comment', k, id: m.id, comment: words.trim() });
      closeSheet();
      lines.redraw?.();
    } });
  });

  // ---- Stuck? Ask Daniel, from go Sovran's first screen (the owner, 28 Nov: separate from the Quest) ----
  function openStuck() {
    const sheet = $('sheet');
    const words = el('textarea', { class: 'sheet-text', rows: '4', placeholder: 'What would you like to ask Daniel?', 'aria-label': 'Your question for Daniel' });
    const status = el('p', { class: 'status', role: 'status' });
    const send = el('button', { type: 'button', class: 'sheet-save', disabled: true }, 'Send to Daniel');
    words.addEventListener('input', () => { send.disabled = !words.value.trim(); });
    send.addEventListener('click', async () => {
      send.disabled = true; status.textContent = '';
      // Daniel's own phone shows the same box, to see what students see; his question would come to himself, so it stays here.
      if (guide()) { sheet.hidden = true; say('This is what a student sees. Yours wasn’t sent: it would come to you.'); return; }
      try {
        const w = current();
        const answer = await ask({ action: 'tell', kind: 'question', why: words.value.trim(), place: 'app', context: { from: 'go Sovran', ...(w ? { quest: `Sovran Quest · ${weekName(w)}` } : {}) } });
        if (answer.error) throw new Error(answer.error === 'toomany' ? 'That is a lot of questions for one day. Try again tomorrow.' : 'That didn’t go. Try again in a minute.');
        sheet.hidden = true;
        say('Sent to Daniel. His answer comes to your Sovran Central.');
      } catch (err) { status.textContent = err.message; send.disabled = false; }
    });
    sheet.replaceChildren(
      el('button', { type: 'button', class: 'sheet-close', 'aria-label': 'Close', onclick: () => { sheet.hidden = true; } }, '×'),
      el('p', { class: 'sheet-quote' }, 'Ask Daniel'), words, status,
      el('div', { class: 'sheet-actions' }, el('button', { type: 'button', class: 'sheet-quiet', onclick: () => { sheet.hidden = true; } }, 'Cancel'), send));
    sheet.hidden = false;
    words.focus();
  }

  // From the Sovran Quest square: the first screen, Your Weeks and Group Calls (the owner, 30 Nov 2026: "I would like
  // for it to open to the main screen"). Daniel's preview of a week being made still opens on that week ({ week: true }).
  async function open({ week = false } = {}) {
    if (!weeks.length) await check();
    if (!weeks.length) return;
    if (!week) { go({ s: 'home' }); return; }
    history.pushState({ view: 'qn', s: 'home' }, '');
    go({ s: 'week', week: current().number, tab: firstTab(current()) });
  }
  function leaving() { stopPlayer(); hidePick(); document.body.classList.remove('in-qn'); }
  const has = () => weeks.length > 0;
  // The line under Sovran Quest on the first screen: this week, and how much of its homework is Done.
  const line = () => {
    if (!weeks.length) return '';
    const w = current();
    const hw = w.homework ?? [];
    if (sample || !hw.length) return weekName(w); // Daniel's phone too, from his own Done (29 Nov 2026)
    return `${weekName(w)} · ${hw.filter((_, i) => homeworkDone(w, i)).length} of ${hw.length} done`;
  };
  // From a Training Reminder (sw.js, ?open=quest&tab=daily): this week's Every day, on today.
  async function openToday() {
    if (!weeks.length) await check();
    if (!weeks.length) return;
    dayChosen = today();
    history.pushState({ view: 'qn', s: 'home' }, '');
    go({ s: 'week', week: current().number, tab: 'daily' });
  }
  document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && !$('qn').hidden && where.s !== 'lesson' && where.s !== 'how') { await check(); render(); } });

  return { check, open, openToday, render, leaving, openStuck, has, line };
}
