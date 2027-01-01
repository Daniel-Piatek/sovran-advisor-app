// The new Sovran Quest on the computer (2026-11-28, the owner's design: the desktop sketch he approved, after the phone's
// go Sovran design, sketch version 26). Each week has three tabs on light grey (2026-12-26; deep violet before): Lessons (its films on Mux, in chapters,
// carried on where they were left), Every day (the practices, Monday to Friday, ticked in rings) and This week (the
// homework). Group Calls has every call: summary, replay, Ask, and the whole transcript folded under them, searchable,
// where words can be selected to highlight, comment on, save to the Inbox or ask Sovran Advisor about.
//
// The only Quest since the owner switched everyone over in one go (his launch rule of 28 Nov 2026); the Quest before it,
// with its link to Xperiencify, is gone.
//
//   /quest                          this week, Lessons           /quest/week-<n>[/daily|/homework]  a week and its tab
//   /quest/week-<n>/lesson/<film>   a lesson                     /quest/week-<n>/how/<practice>     How to do it
//   /quest/calls                    Group Calls                  /quest/calls/week-<n>              one call
//   /quest/week-<n>/transcript      (an older link) that week's call, with the transcript open
//
// What is kept where: ticks, where each lesson was left and the transcript highlights are kept on this computer
// (PUT /api/quest/ticks, /films/:id; POST, PATCH, DELETE /marks/:key; quest.js on the server); homework Done as before.
// The highlights are shared with go Sovran on the phone (2026-12-04), through its sealed shelf and notes.

import { el, icon, menuDrawing, request } from './ui.js';
import { screen, app, navigate, openAssistantWith, onLeave, questNewsIs } from './shell.js';
import { textIndex, offsetOf, locate, wrap } from './report-marks.js';

const HLS = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDINAL = ['', 'once', 'twice', 'three times', 'four times', 'five times'];
// The label and colour of each kind of homework (the owner, 28 Nov: a stripe on the left and a bold label).
const KINDS = { journal: { label: 'JOURNAL', colour: 'var(--line-journal)', go: 'Write in my Journal' }, report: { label: 'SOVRAN PATTERN REPORT', colour: 'var(--qd-pattern)', go: 'Open my report' }, advisor: { label: 'SOVRAN ADVISOR', colour: 'var(--line-assistant)', go: 'Ask Sovran Advisor' },
  life: { label: 'IN REAL LIFE', colour: 'var(--line-life)', go: '' } }; // In Real Life (D, 2026-11-28): done out in their day, nothing to open

// ---- Small helpers ----
const two = (n) => String(n).padStart(2, '0');
const localDay = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dateOf = (day) => new Date(`${day}T12:00`);
const addDays = (day, n) => { const d = dateOf(day); d.setDate(d.getDate() + n); return localDay(d); };
const today = () => localDay(new Date());
const clock = (s) => { const t = Math.max(0, Math.round(Number(s) || 0)); const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); return h ? `${h}:${two(m)}:${two(t % 60)}` : `${m}:${two(t % 60)}`; };
const minutes = (s) => { const m = Math.round((Number(s) || 0) / 60); return m < 1 ? 'Under a minute' : `${m} min`; };
const callDay = (d) => `${d.toLocaleDateString('en-US', { weekday: 'long' })} ${d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`; // Monday January 4, as the owner writes it
const longDay = (day) => dateOf(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const hourWords = (date) => { const h = date.getHours(); const m = date.getMinutes(); return `${h % 12 || 12}${m ? `:${two(m)}` : ''} ${h < 12 ? 'AM' : 'PM'}`; };
const short = (text, n = 140) => { const t = String(text).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
const safeUrl = (url) => (/^https:\/\/[^\s]+$/i.test(String(url ?? '')) ? url : '');
const safeColour = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c ?? '')) || /^var\(--qd-[a-z]+\)$/.test(String(c ?? '')) ? c : ''); // the week's own colour, or one of ours
const picture = (key) => (/^[a-z-]{1,30}$/.test(String(key ?? '')) ? `/brand/quest/${key}.png` : '');
const filmSrc = (f) => `https://stream.mux.com/${encodeURIComponent(f.playback_id)}.m3u8?token=${encodeURIComponent(f.token)}`;
export const thumbSrc = (f) => (f?.playback_id && f.thumb ? `https://image.mux.com/${encodeURIComponent(f.playback_id)}/thumbnail.jpg?token=${encodeURIComponent(f.thumb)}` : '');
// A lesson's own cover picture (2026-11-29, the owner's wish: "each Quest film should show its own cover picture ... Mux's
// own frame is used only when a film has no cover"): from the cloud's private picture store, through this computer, which
// keeps it once fetched (server.js /api/quest/covers). Shown over Mux's frame, which stays underneath until it comes.
const coverSrc = (f) => (/^[A-Z0-9-]{2,20}\/[A-Za-z0-9_-]{22}\.jpg$/.test(String(f?.cover ?? '')) ? `/api/quest/covers/${f.cover}` : '');
const thumbStyle = (f) => {
  const layers = [coverSrc(f), thumbSrc(f)].filter(Boolean).map((u) => `url("${u}")`);
  return layers.length ? `background-image: ${layers.join(', ')}` : null;
};
export function coverPoster(video, f) {
  const src = coverSrc(f);
  if (!src) return;
  const probe = new Image();
  probe.onload = () => { video.poster = src; };
  probe.src = src;
}
const keyOf = (w) => `${w.group}-${w.number}`;
// What a week is called: "Week 6", or the name Daniel's app sends with it (label): "INTERMISSION" for the weeks between
// the two halves (2026-12-25, the owner: "Instead of calling it Week 7, call it 'INTERMISSION'"), and "Week 7" for the
// week after it, whose own number is 8. The number stays what the links, the ticks and the homework are kept by.
export const weekName = (w) => String(w.label || `Week ${w.number}`);
const WEEK = (w) => weekName(w).toUpperCase();
export const nextName = (list) => { const last = [...list].reverse().find((w) => !w.intermission); return `WEEK ${(last ? Number(weekName(last).match(/\d+/)?.[0] ?? last.number) : -1) + 1}`; };
const calendarIcon = () => { const t = document.createElement('template'); t.innerHTML = '<svg class="qd-cal" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>'; return t.content.firstChild; };

// The words of one passage, whole words only, with a little of the text around them (as on Reports and go Sovran).
function wholeWords(text, start, end) {
  while (start < end && /\s/.test(text[start])) start += 1;
  while (end > start && /\s/.test(text[end - 1])) end -= 1;
  const letter = (c) => c != null && /[\p{L}\p{N}’'-]/u.test(c);
  while (start > 0 && letter(text[start - 1]) && letter(text[start])) start -= 1;
  while (end < text.length && letter(text[end]) && letter(text[end - 1])) end += 1;
  const quote = text.slice(start, end);
  if (!quote || quote.length > 2000) return null;
  return { quote, prefix: text.slice(Math.max(0, start - 32), start), suffix: text.slice(end, end + 32) };
}

// ---- The call's time, in the group's place (as go Sovran: phone/quest-new.js) ----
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
export function callAround(call, now = Date.now()) {
  if (!call || !Number.isInteger(call.weekday) || !/^\d{1,2}:\d{2}$/.test(call.time ?? '')) return null;
  const tz = call.tz || 'Europe/Athens';
  // not_before: during the intermission there is no call until the day Daniel's app sends with it.
  for (let back = 1; back >= (call.not_before ? -40 : -8); back -= 1) {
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
const everyWords = (call) => { const next = callAround(call); return next ? `Every ${DAYS[next.start.getDay()]}, ${hourWords(next.start)}` : ''; };

// ---- Sample weeks, to try the screens before the real weeks have films and practices (as on go Sovran) ----
const SAMPLE_LINES = [
  ['40:48', 'Daniel Piatek', 'Before we go on, let’s check in with the Journal homework from last week. Who wants to share one moment?'],
  ['40:57', 'A student', 'I wrote about the morning meeting. I could feel the pressure building before I even said anything.'],
  ['41:05', 'Daniel Piatek', 'Good. So this week I want you to notice the Tyrant. Not to fight it. Just see it arrive.'],
  ['41:22', 'A student', 'Mine came out at work on Tuesday.'],
  ['41:40', 'Daniel Piatek', 'Write that moment down. What did the Tyrant want from you? What was it protecting?'],
  ['42:03', 'A student', 'I think it wanted me to stay in control of the room.'],
  ['42:15', 'Daniel Piatek', 'Yes. And that is exactly where the STOP Training comes in.'],
].map(([at, who, text]) => ({ at, who, text }));
function sampleWeeks() {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const day = (n) => { const d = new Date(monday); d.setDate(d.getDate() + n); return localDay(d); };
  const call = { weekday: 1, day: 'Monday', time: '18:00', tz: 'Europe/Athens', meet_url: 'https://meet.google.com/' };
  const film = (id, title, duration, chapters = []) => ({ id, title, duration, chapters: chapters.length ? chapters : [{ at: 0, title: 'Start' }], sample: true });
  const hw = (text, where, pic) => ({ text, where, picture: pic ?? '', done: false, work: [] });
  return [
    { group: 'SAMPLE', number: 0, title: 'Welcome to the Quest', call_on: day(-14), call, summary: 'We met each other and looked at what the Quest asks of us.', replay_url: '', has_transcript: false, films: [], practices: [], homework: [] },
    { group: 'SAMPLE', number: 1, title: 'The War Inside', call_on: day(-7), call, summary: 'The war inside, and how the STOP Training begins.', replay_url: '', has_transcript: false, films: [], homework: [],
      practices: [{ id: 'sp1', name: 'STOP Training', how: '', per_day: 3, picture: 'stop', colour: 'var(--qd-now)' }] },
    {
      group: 'SAMPLE', number: 2, title: 'Meeting the Tyrant', call_on: day(0), call, has_transcript: true, replay_url: '',
      summary: 'Daniel introduced the Tyrant: where it comes from, how it sounds inside you, and how to meet it with STOP.',
      films: [film('s1', 'Welcome to Week 2', 360), film('s2', 'Meeting the Tyrant', 2520, [{ at: 0, title: 'The War Inside' }, { at: 360, title: 'Where the Tyrant Comes From' }, { at: 780, title: 'How It Sounds in You' }, { at: 1320, title: 'Wholeness Was Never Lost' }, { at: 1770, title: 'Meeting It with STOP' }, { at: 2160, title: 'This Week’s Practice' }]),
        film('s3', 'The STOP Training, Step by Step', 720, [{ at: 0, title: 'Stop' }, { at: 240, title: 'Turn inward' }, { at: 480, title: 'Open' }])],
      practices: [{ id: 'sp1', name: 'STOP Training', how: 'Five minutes, three times a day.', per_day: 3, picture: 'stop', colour: 'var(--qd-now)', how_film: { id: 'sh', title: 'STOP Training with Daniel', duration: 305, sample: true } },
        { id: 'sp2', name: 'Name the Tyrant', how: 'Once a day, give the Tyrant a name when it shows up.', per_day: 1, picture: 'tyrant', colour: 'var(--qd-tyrant)' }],
      homework: [hw('Write in your Journal about one moment the Tyrant showed up this week.', 'journal', 'tyrant'),
        hw('Read your Sovran Pattern Report. Ask Sovran Advisor about anything you don’t understand.', 'report'),
        hw('Walk twenty minutes a day, without your phone.', 'elsewhere')].map((h, i) => ({ ...h, piece: i + 1 })),
    },
  ];
}

// ---- The page's state, read again each time a Quest screen opens ----
let page = null;     // GET /api/quest
let weeks = [];      // the weeks that have opened, Week 0 first
let sample = false;  // the sample weeks are on show
let kept = { ticks: {}, films: {}, tmarks: {} }; // what this student did (lessons and highlights in memory only for the sample weeks)
let rich = (markdown) => [document.createTextNode(String(markdown ?? ''))];
let player = null;   // the film playing, stopped when leaving
let timer = 0;       // redraws the call's box as its time comes
const transcripts = new Map();

const current = () => weeks.at(-1);
const weekOf = (n) => weeks.find((w) => w.number === n) ?? current();
const callOf = () => [...weeks].reverse().find((w) => w.call)?.call ?? null;
const filmState = (f) => kept.films[f.id] ?? { at: 0, max: 0, done: false };
// The student's own Watched tick (D, 27 Dec 2026: "so that they know for their own purposes"): theirs to tick and untick.
// Until they touch it, it follows the film: ticked once it was watched to the end.
const seenByMe = (f) => { const s = filmState(f); return typeof s.mine === 'boolean' ? s.mine : s.done; };
function watchRing(w, f, redraw, { words = false } = {}) {
  const on = seenByMe(f);
  const ring = el('span', { class: 'qd-ring', 'aria-hidden': 'true' }, on ? '✓' : '');
  return el('button', { type: 'button', class: `qd-watch${words ? ' qd-watch-words' : ''}`, 'aria-pressed': String(on),
    'aria-label': `${f.title}: ${on ? 'watched' : 'not watched yet'}`, title: on ? 'Watched. Click to take the tick away.' : 'Tick it once you’ve watched it.',
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); markWatched(w, f, !on).then(redraw); } },
  ring, words ? el('span', {}, 'Watched') : null);
}
async function markWatched(w, f, on) {
  const was = filmState(f);
  kept.films = { ...kept.films, [f.id]: { ...was, mine: on } };
  if (sample) return;
  try { await request('PUT', `/api/quest/films/${encodeURIComponent(f.id)}`, { at: was.at, max: was.max, mine: on }); }
  catch { kept.films = { ...kept.films, [f.id]: was }; }
}
const weekDays = (w) => [0, 1, 2, 3, 4].map((n) => addDays(w.call_on || today(), n));
const ticksOn = (w, day, p) => kept.ticks[keyOf(w)]?.[day]?.[p.id] ?? 0;
function counts(w) {
  const films = w.films ?? [];
  const practices = w.practices ?? [];
  const days = weekDays(w).filter((d) => d <= today());
  const boxes = days.length * practices.reduce((n, p) => n + p.per_day, 0);
  const ticked = days.reduce((n, d) => n + practices.reduce((m, p) => m + Math.min(p.per_day, ticksOn(w, d, p)), 0), 0);
  const hw = w.homework ?? [];
  return { lessons: [films.filter(seenByMe).length, films.length], daily: [ticked, boxes], homework: [hw.filter((h) => h.done).length, hw.length] };
}
const allDone = (c) => c.lessons[0] + c.daily[0] + c.homework[0];
const allOf = (c) => c.lessons[1] + c.daily[1] + c.homework[1];

async function load() {
  ({ renderMarkdown: rich } = await import('./editor.js'));
  page = await request('GET', '/api/quest');
  questNewsIs(page.news);
  const open = page.weeks.filter((w) => !w.opens_at || Date.parse(w.opens_at) <= Date.now()).sort((a, b) => a.number - b.number);
  // Sample weeks only on Daniel's own copy, while no week has films or practices yet: a student always sees the real weeks.
  sample = Boolean(page.guide) && !open.some((w) => (w.films ?? []).length || (w.practices ?? []).length);
  if (sample) {
    weeks = sampleWeeks();
    sampleKept.ticks = page.kept?.ticks ?? {}; // the rings are kept and shared with the phone, the sample weeks' too
    kept = sampleKept;
  } else {
    weeks = open;
    kept = { ticks: page.kept?.ticks ?? {}, films: page.kept?.films ?? {}, tmarks: page.kept?.tmarks ?? {} };
  }
}
const sampleKept = { ticks: {}, films: {}, tmarks: {} };
// While a transcript is open, highlights made on go Sovran meanwhile show on it (2026-12-04), never while words are
// being chosen or a box is open.
async function freshMarks() {
  const lines = document.querySelector('.qd-lines[data-week]');
  if (sample || !lines || document.querySelector('.quest-dialog') || !window.getSelection()?.isCollapsed) return;
  try {
    const got = (await request('GET', '/api/quest')).kept?.tmarks ?? {};
    const k = lines.dataset.week;
    if (JSON.stringify(got[k] ?? []) === JSON.stringify(marksOf(k))) return;
    kept.tmarks = got;
    if (!document.querySelector('.quest-dialog') && window.getSelection()?.isCollapsed) lines.redraw?.();
  } catch { /* offline for a moment: next time */ }
}

// ---- The screens ----
export async function showQuestNew(sub) {
  app.className = 'page page-wide quest-page qd-page';
  document.title = 'Sovran Quest';
  stopPlayer();
  hidePick();
  try { await load(); } catch (err) {
    screen.replaceChildren(title(), el('p', { class: 'empty' }, err.message || 'The Quest could not be read just now.'));
    return;
  }
  draw(String(sub ?? ''));
  clearInterval(timer);
  // The call's box comes and goes by the clock: look again each half minute while a Quest screen is open.
  timer = setInterval(() => {
    if (!location.pathname.startsWith('/quest')) { clearInterval(timer); return; }
    if (document.querySelector('.qd-trbody:not([hidden])')) { freshMarks(); return; }
    if (!/\/lesson\/|\/how\//.test(location.pathname)) draw(location.pathname.replace(/^\/quest\/?/, ''));
  }, 30_000);
  onLeave(() => { stopPlayer(); hidePick(); clearInterval(timer); });
}

function draw(sub) {
  let m;
  if (!weeks.length) { screen.replaceChildren(title(), preview(), el('p', { class: 'empty' }, 'Your Quest weeks appear here once Daniel publishes the first one.')); return; }
  if (sub === 'calls') return drawCalls();
  if ((m = sub.match(/^calls\/week-(\d+)$/))) return drawCall(weekOf(Number(m[1])), false);
  if ((m = sub.match(/^week-(\d+)\/transcript$/))) return drawCall(weekOf(Number(m[1])), true);
  if ((m = sub.match(/^week-(\d+)\/lesson\/([\w.:-]+)$/))) return drawLesson(weekOf(Number(m[1])), m[2]);
  if ((m = sub.match(/^week-(\d+)\/how\/([\w.:-]+)$/))) return drawHow(weekOf(Number(m[1])), m[2]);
  if ((m = sub.match(/^week-(\d+)\/homework\/(\d+)\/how$/))) return drawHow(weekOf(Number(m[1])), Number(m[2]), true);
  m = sub.match(/^week-(\d+)(?:\/(lessons|daily|homework))?$/);
  const w = m ? weekOf(Number(m[1])) : current();
  return drawWeek(w, m?.[2] ?? (w.intermission ? 'homework' : 'lessons'));
}

// The page's title is for a screen reader: the Quest's name stands on top of the weeks (brand). Its "?" (help.js) and the
// link to the page's film (page-video.js) stand together, in the gray under the weeks; on a phone above them.
const title = () => el('header', { class: 'top-bar' }, el('h1', { class: 'top-bar-title quest-title' }, el('span', {}, 'Sovran Quest')));
// The Sovran Quest logo of brand v4 (badge and lettering, 1 Jan 2027, the owner's go-ahead), in charcoal or white letters for the theme.
const brand = () => el('div', { class: 'qx-brand', 'aria-hidden': 'true' }, el('img', { class: 'logo-light', src: '/brand/logo-sovran.svg', alt: '' }), el('img', { class: 'logo-dark', src: '/brand/logo-sovran-dark.svg', alt: '' }));
// The white box on top: where you are, the name, and at the right how far you are or the way back; the week's tabs under a line.
const board = ({ eyebrow, name, prog = null, back = null, tabs = null, withBrand = false }) => el('header', { class: `qx-board${tabs ? ' has-tabs' : ''}${back ? ' has-back' : ''}` },
  withBrand ? brand() : null,
  el('div', { class: 'qx-words' }, eyebrow ? el('p', { class: 'qd-eyebrow' }, eyebrow) : null, name),
  prog, back ? el('a', { class: 'qx-back', href: back[1] }, `‹ ${back[0]}`) : null, tabs);
const livePill = () => { const p = callsPill(); return p.classList.contains('qd-pill-live') ? el('div', { class: 'qd-head' }, p) : null; };
// Only while the sample weeks are on show (Daniel's own copy): says they are samples.
function preview() {
  return sample ? el('div', { class: 'qd-preview' }, el('span', {}, 'Sample weeks: your real weeks show once their films and practices are in.')) : document.createTextNode(''); // never "null" on the page
}
const part = (label, line) => el('p', { class: 'qd-part' }, el('b', {}, label), line ? el('span', {}, line) : null);
const due = (line, by = false) => el('p', { class: by ? 'qd-due qd-due-by' : 'qd-due' }, line); // by when the homework is due, in red so it's seen first (the owner, 2026-12-28); the tab above already says what it is (the owner, 2026-12-26)
const rule = () => el('hr', { class: 'qd-rule' });
function callsPill() {
  const live = liveState(callOf());
  const now = live && live.kind !== 'later';
  return el('a', { class: `qd-pill-gc${now ? ' qd-pill-live' : ''}`, href: '/quest/calls' }, now ? (live.kind === 'live' ? 'Group call: live now ›' : `Group call in ${live.minutes} min ›`) : 'Group Calls ›');
}
// A red dot where something is new (quest.js questNews): by the week and by the call, until it was opened.
const newHere = (kind, w) => (page.news?.[kind]?.includes(w.number) ? el('span', { class: 'new-dot', role: 'img', 'aria-label': 'Something new' }) : null);
async function opened(kind, w) {
  if (!page.news?.[kind]?.includes(w.number)) return;
  page.news[kind] = page.news[kind].filter((n) => n !== w.number);
  try { page.news = await request('PUT', '/api/quest/news', { week: w.number, kind }); } catch { /* it stays new the next time */ }
  questNewsIs(page.news);
}

// The weeks on the left, in order (Week 0 first), then Group Calls.
function sideList(on, calls = on === 'calls') {
  const newest = current();
  const rows = weeks.map((w) => {
    const c = counts(w);
    const done = allOf(c) > 0 && allDone(c) === allOf(c);
    const chosen = on === w.number;
    // In Group Calls a week opens its call; one whose call hasn't been yet stands there quietly, nothing to open.
    const none = calls && !(w.summary || safeUrl(w.replay_url) || w.has_transcript);
    return el(none ? 'span' : 'a', { class: `qd-wl${none ? ' is-quiet' : ''}`, title: none ? 'This week’s call comes here after it' : null, href: none ? null : `/quest/${calls ? 'calls/' : ''}week-${w.number}`, 'aria-current': chosen ? 'page' : 'false' },
      el('span', { class: 'qd-wl-words' }, el('small', {}, `${WEEK(w)}${w === newest ? (w.intermission ? ' · NOW' : ' · THIS WEEK') : ''}`, newHere('weeks', w)), el('span', {}, w.title || weekName(w))),
      el('span', { class: `qd-wl-st${done ? ' qd-ok' : ''}` }, done ? '✓ Done' : '›'));
  });
  return el('nav', { class: 'qd-side', 'aria-label': 'Your weeks' }, brand(), el('p', { class: 'qd-side-h' }, 'YOUR WEEKS'), ...rows);
}
const twoColumns = (on, top, main, calls = on === 'calls') => [preview(), el('div', { class: 'qd-cols one-side' },
  el('div', { class: 'board-help' }, title()), sideList(on, calls), board(top), el('div', { class: 'qd-main' }, ...main.filter(Boolean)))];
// The chosen week in sight where the weeks stand in a row (a phone); today in sight where the days slide.
function inSight() {
  const side = screen.querySelector('.qd-side');
  const week = side?.querySelector('[aria-current="page"]');
  if (week && side.scrollWidth > side.clientWidth) side.scrollLeft = week.offsetLeft - 12;
  const grid = screen.querySelector('.qd-grid');
  const now = grid?.querySelector('.qd-day.qd-today');
  if (now && grid.scrollWidth > grid.clientWidth + 1) grid.scrollLeft = now.offsetLeft - grid.querySelector('.qd-prac-name').offsetWidth;
}

// ---- A week, with its three tabs ----
function drawWeek(w, tab) {
  opened('weeks', w);
  document.title = `Sovran Quest · ${weekName(w)}`;
  const c = counts(w);
  const tabLink = (name, words, [a, b]) => el('a', { role: 'tab', class: 'qd-tab', href: `/quest/week-${w.number}${name === 'lessons' && !w.intermission ? '' : `/${name}`}`, 'aria-selected': String(tab === name),
    onclick: (e) => { e.preventDefault(); navigate(e.currentTarget.getAttribute('href'), { replace: true }); } }, words, b ? el('small', {}, ` ${a}/${b}`) : null);
  const body = { lessons: lessonsTab, daily: dailyTab, homework: homeworkTab }[tab](w);
  const slid = screen.querySelector('.qd-grid')?.scrollLeft;
  screen.replaceChildren(...twoColumns(w.number, {
    eyebrow: w.intermission ? 'YOUR MISSIONS' : `${WEEK(w)} MISSIONS`,
    name: el('h2', { class: 'qd-title' }, w.title || weekName(w)),
    prog: allOf(c) ? el('div', { class: 'qd-prog' }, el('span', { class: 'qd-bar' }, el('i', { style: `width: ${Math.round((allDone(c) / allOf(c)) * 100)}%` })), `${allDone(c)} of ${allOf(c)} done`) : null,
    tabs: el('div', { class: 'qd-tabs', role: 'tablist', 'aria-label': weekName(w) },
      ...tabsOf(w).map((name) => tabLink(name, { lessons: 'Lessons', daily: 'Every day', homework: toDo(w) }[name], c[name]))),
  }, [livePill(), el('div', { class: 'qd-panel qd-under-tabs qd-light', role: 'tabpanel' }, ...body)]));
  inSight();
  if (slid) screen.querySelector('.qd-grid')?.scrollTo({ left: slid }); // a tick doesn't move the days
}

// The tabs of a week. An intermission has only the tabs with something in them, and opens on what there is to do.
const toDo = (w) => (w.intermission ? 'To Do' : 'This week');
const tabsOf = (w) => ['lessons', 'daily', 'homework'].filter((name) => !w.intermission || name === 'homework' || (name === 'lessons' ? w.films : w.practices)?.length);

// Lessons: where you left off, then the week's films in order.
function lessonsTab(w) {
  const list = w.films ?? [];
  if (!list.length) return [part('THE LESSONS', `The films for ${weekName(w)} come here.`)];
  const out = [];
  const last = kept.films.last && kept.films.last.week === keyOf(w) ? list.find((f) => f.id === kept.films.last.film) : null;
  const ls = last ? filmState(last) : null;
  if (last && ls.at > 5 && !ls.done) {
    const ch = chapterAt(last, ls.at);
    out.push(part('PICK UP WHERE YOU LEFT OFF'),
      el('a', { class: 'qd-cont', href: `/quest/week-${w.number}/lesson/${encodeURIComponent(last.id)}?resume=1` },
        el('span', { class: 'qx-cover', style: thumbStyle(last) }, el('span', { class: 'qd-cont-play', 'aria-hidden': 'true' }, '▶')),
        el('span', { class: 'qx-cont-words' }, el('span', { class: 'qx-cont-name' }, last.title),
          el('small', {}, `Lesson ${list.indexOf(last) + 1}${ch ? ` · Chapter ${ch.n}` : ''} · at ${clock(ls.at)}`), howFar(last)),
        el('b', {}, 'Continue where you left off')),
      rule());
  }
  out.push(part(`THE LESSONS FOR ${WEEK(w)}`, 'Watch them in order. Tick each one you’ve watched.'));
  out.push(el('div', { class: 'qd-films' }, ...list.map((f, i) => {
    const s = filmState(f);
    const chapters = (f.chapters ?? []).length > 1 ? ` · ${f.chapters.length} chapters` : '';
    return el('div', { class: 'qd-film-box' },
      el('a', { class: 'qd-film', href: `/quest/week-${w.number}/lesson/${encodeURIComponent(f.id)}` },
        el('span', { class: 'qd-thumb', style: thumbStyle(f) }, el('span', { class: 'qd-thumb-n' }, String(i + 1)), el('span', { class: 'qd-thumb-play', 'aria-hidden': 'true' }, '▶')),
        el('span', { class: 'qd-film-words' }, el('b', {}, f.title), el('small', {}, `${minutes(f.duration)}${chapters}`),
          !seenByMe(f) && !s.done && s.max > 0 ? howFar(f) : null)),
      watchRing(w, f, () => drawWeek(w, 'lessons')));
  })));
  return out;
}
const howFar = (f) => el('span', { class: 'qd-mini' }, el('i', { style: `width: ${Math.min(100, Math.round((filmState(f).max / (f.duration || 1)) * 100))}%` }));
function chapterAt(f, at) {
  let found = null;
  (f.chapters ?? []).forEach((c, i) => { if (c.at <= at) found = { ...c, n: i + 1 }; });
  return found;
}

// Every day: the whole week at once, Monday to Friday; a ring for each time. Days to come can't be ticked yet.
function dailyTab(w) {
  const practices = w.practices ?? [];
  if (!practices.length) return [part('THE DAILY PRACTICE', 'This week’s practice comes here.')];
  const days = weekDays(w);
  const now = today();
  const before = weeks.find((x) => x.number === w.number - 1);
  const isNew = (p) => before && !(before.practices ?? []).some((q) => q.name === p.name);
  const grid = el('div', { class: 'qd-grid', role: 'table', 'aria-label': 'The daily practice', style: `--days: ${days.length}` },
    el('div', { class: 'qd-grid-row qd-grid-head', role: 'row' }, el('span', { role: 'columnheader' }),
      ...days.map((d) => el('span', { role: 'columnheader', class: `qd-day${d === now ? ' qd-today' : ''}${d > now ? ' qd-later' : ''}` },
        el('b', {}, DAYS[dateOf(d).getDay()].slice(0, 3)), el('small', {}, d === now ? 'Today' : dateOf(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))))),
    ...practices.map((p) => el('div', { class: 'qd-grid-row qd-prac', role: 'row', style: safeColour(p.colour) ? `--k: ${safeColour(p.colour)}` : null },
      el('div', { class: 'qd-prac-name', role: 'rowheader' },
        picture(p.picture) ? el('img', { class: p.picture === 'stop' ? 'qd-sign' : 'qd-fig', src: picture(p.picture), alt: '' }) : null,
        el('span', { class: 'qd-prac-words' }, el('b', {}, p.name), el('span', {}, practiceLine(p)), isNew(p) ? el('span', { class: 'qd-new' }, 'New this week') : null,
          p.how_film ? el('a', { class: 'qd-how', href: `/quest/week-${w.number}/how/${encodeURIComponent(p.id)}` }, 'How to do it ›') : null)),
      ...days.map((d) => {
        const n = ticksOn(w, d, p);
        return el('div', { role: 'cell', class: `qd-cell${d === now ? ' qd-today' : ''}` }, ...Array.from({ length: p.per_day }, (_, i) => el('button', {
          type: 'button', class: 'qd-ring', 'aria-pressed': String(i < n), disabled: d > now,
          'aria-label': `${p.name}, ${DAYS[dateOf(d).getDay()]}, time ${i + 1}${i < n ? ', done' : ''}`,
          onclick: () => tick(w, d, p, i + 1 <= n ? i : i + 1),
        }, i < n ? '✓' : p.per_day > 1 ? String(i + 1) : '')));
      }),
      // What the guide wrote under the practice in Quest weeks ("How to do it, in a line or two"), under its row, line
      // breaks kept (D, 15 Dec 2026: "I need that additional information to also be visible").
      p.how ? el('p', { class: `qd-prac-how${picture(p.picture) ? ' qd-prac-how-pic' : ''}` }, p.how) : null)));
  const range = `${DAYS[dateOf(days[0]).getDay()]} to ${DAYS[dateOf(days.at(-1)).getDay()]}`.toUpperCase(); // the days shown, as go Sovran's heading (29 Nov 2026)
  return [part(`THE DAILY PRACTICE, ${range}`, 'Tick each time you do it.'), grid, rule(), el('p', { class: 'qd-foot' }, 'Your ticks show on go Sovran and Sovran Central.')];
}
function practiceLine(p) {
  if (p.per_day === 1) return 'Once a day';
  const mins = p.how_film?.duration ? `${Math.round(p.how_film.duration / 60)} min, ` : '';
  return `${mins}${ORDINAL[p.per_day] ?? `${p.per_day} times`} a day`.replace(/^./, (c) => c.toUpperCase());
}
async function tick(w, day, p, count) {
  if (day > today()) return;
  const k = keyOf(w);
  const value = Math.max(0, Math.min(p.per_day, count));
  const was = ticksOn(w, day, p);
  kept.ticks[k] ??= {}; kept.ticks[k][day] ??= {};
  kept.ticks[k][day][p.id] = value;
  drawWeek(w, 'daily');
  const stop = p.picture === 'stop' || /^stop training$/i.test(String(p.name ?? '').trim());
  try { await request('PUT', '/api/quest/ticks', { week: k, day, practice: p.id, count: value, stop }); } catch { kept.ticks[k][day][p.id] = was; drawWeek(w, 'daily'); }
}

// What a card's button says: a piece with a name of its own that was already started goes on with it (2026-12-26).
const goWords = (kind, h) => (h.name && (h.work ?? []).some((x) => x.kind === (h.where === 'journal' ? 'entry' : 'chat')) ? `Go on with ${h.name}` : kind.go);

// This week: the homework, each card with the colour of what it uses and the character it is about. White cards on light
// grey with dark words (2026-12-26, the owner: "when it's not a wall of purple"): .qd-light in style.css.
function homeworkTab(w) {
  const hw = w.homework ?? [];
  const call = w.call ?? callOf();
  const next = call ? DAYS[call.weekday] : 'Monday';
  const back = w.intermission && call ? callAround(call, dateOf(w.call_on || today()).getTime()) : null; // the first call after the intermission
  if (!hw.length) return [due(`Your homework comes after ${next}’s call`)];
  return [due(back ? `Use the time between now and our call on ${callDay(back.start)}` : `Any time before ${next}’s call`, true), el('div', { class: 'qd-cards' }, ...hw.map((h) => {
    const kind = KINDS[h.where];
    const pic = h.where === 'report' ? 'pattern' : h.picture;
    const done = el('button', { type: 'button', class: 'qd-tk', 'aria-pressed': String(Boolean(h.done)), onclick: () => doneHomework(w, h) }, el('i', { 'aria-hidden': 'true' }, h.done ? '✓' : ''), 'Done');
    return el('div', { class: `qd-card${kind ? ' qd-kind' : ''}`, 'data-kind': kind ? h.where : null, style: kind ? `--k: ${kind.colour}` : null },
      el('div', { class: 'qd-card-words' },
        kind ? el('span', { class: 'qd-kindl' }, kind.label) : null,
        el('div', { class: 'qd-rich' }, ...rich(h.text)),
        // How to do it, as a daily practice has it (D, 20 Dec 2026: "the same fields as the 'Every day'"): the guide's
        // line or two under the words, and its film behind "How to do it".
        h.how ? el('p', { class: 'qd-card-how' }, h.how) : null,
        el('div', { class: 'qd-card-acts' }, done,
          kind?.go ? el('button', { type: 'button', class: 'qd-go', onclick: () => startHomework(w, h) }, `${goWords(kind, h)} ›`) : null,
          h.how_film ? el('a', { class: 'qd-how', href: `/quest/week-${w.number}/homework/${h.piece}/how` }, 'How to do it ›') : null)),
      picture(pic) ? el('img', { class: 'qd-stand', src: picture(pic), alt: '' }) : lineOf(h.where));
  }))];
}
// A piece of homework with no character of its own has a line drawing of its kind in the frame instead.
// Journal, Sovran Advisor and Reports have the drawing they have in the menu.
const LIFE_LINE = '<circle cx="8.5" cy="8" r="3"/><path d="M3 19c.5-3.6 2.6-5.4 5.5-5.400S13.5 15.4 14 19"/><circle cx="16.5" cy="9" r="2.4"/><path d="M16.3 13.800c2.5 0 4.2 1.5 4.7 4.7"/>';
const MENU_NAME = { journal: 'journal', report: 'report', advisor: 'assistant' };
function lineOf(where) {
  if (MENU_NAME[where]) { const line = menuDrawing(MENU_NAME[where]); line.className = 'kind-line'; return line; }
  const t = document.createElement('template');
  t.innerHTML = `<span class="kind-line" aria-hidden="true"><svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${LIFE_LINE}</svg></span>`;
  return t.content.firstChild;
}
async function doneHomework(w, h) {
  const on = !h.done;
  h.done = on;
  drawWeek(w, 'homework');
  if (sample) return;
  try { await request('PUT', `/api/quest/weeks/${w.number}/homework/${h.piece}/done`, { on }); } catch { h.done = !on; drawWeek(w, 'homework'); }
}
// A Journal card starts an entry with the homework in it, a report card opens Reports, a Sovran Advisor card starts a chat.
async function startHomework(w, h) {
  if (h.where === 'report') { navigate('/reports'); return; }
  if (sample) { if (h.where === 'journal') navigate('/journal'); else openAssistantWith(`I'm working on this week's homework: “${short(h.text, 400)}”\n\n`); return; }
  const made = await request('POST', `/api/quest/weeks/${w.number}/homework/${h.piece}/start`, { kind: h.where === 'journal' ? 'entry' : 'chat' });
  if (made.draft) openAssistantWith(made.draft, made.id); else navigate(made.href);
}

// ---- A lesson: the film, carry on where it was left, its chapters, then the next lesson ----
function drawLesson(w, id) {
  opened('weeks', w);
  const list = w.films ?? [];
  const f = list.find((x) => x.id === id) ?? list[0];
  if (!f) return drawWeek(w, 'lessons');
  document.title = `${f.title} · Sovran Quest`;
  const n = list.indexOf(f) + 1;
  const s = filmState(f);
  const video = el('video', { class: 'qd-video', controls: true, playsinline: true, preload: 'metadata', poster: thumbSrc(f) || null });
  coverPoster(video, f);
  const chapters = el('div', { class: 'qd-chapters' });
  const drawChapters = (at) => {
    const cs = f.chapters ?? [];
    chapters.replaceChildren(...cs.map((c, i) => {
      const end = cs[i + 1]?.at ?? f.duration;
      const playing = at >= c.at && at < end && !video.paused;
      const seen = filmState(f).done || filmState(f).max >= end - 2;
      return el('button', { type: 'button', class: `qd-ch${playing ? ' qd-ch-now' : ''}`, onclick: () => seek(c.at) },
        el('span', { class: 'qd-ch-t' }, clock(c.at)), el('span', { class: 'qd-ch-name' }, c.title),
        playing ? el('span', { class: 'qd-ch-s' }, 'Playing') : seen ? el('span', { class: 'qd-ch-s qd-ok' }, '✓') : null);
    }));
  };
  const note = el('p', { class: 'qd-foot', role: 'status' });
  const seek = (at) => { if (f.sample) { note.textContent = 'Sample film: your own films play here.'; return; } video.currentTime = at; video.play().catch(() => {}); };
  const box = f.sample ? el('div', { class: 'qd-video qd-video-sample' }, el('span', { 'aria-hidden': 'true' }, '▶'), el('small', {}, 'Your films play here')) : video;
  if (!f.sample && f.playback_id) {
    const resume = new URLSearchParams(location.search).get('resume') === '1';
    player = attach(video, f, { start: resume ? s.at : 0, progress: (at, duration) => { const was = seenByMe(f); keepFilm(w, f, at, duration); drawChapters(at); if (seenByMe(f) !== was) drawWatch(); } });
  }
  const nextFilm = list[n];
  const watchSlot = el('div', { class: 'qd-watch-line' });
  const drawWatch = () => watchSlot.replaceChildren(watchRing(w, f, drawWatch, { words: true }));
  drawWatch();
  drawChapters(-1);
  screen.replaceChildren(
    preview(),
    board({ withBrand: true, eyebrow: `${WEEK(w)} · LESSON ${n} OF ${list.length}`, name: el('h1', { class: 'qd-title qd-h1' }, f.title), back: [`Back to ${weekName(w)}`, `/quest/week-${w.number}`] }),
    livePill() ?? '',
    el('div', { class: 'qd-panel qd-light qd-lesson' },
      el('div', { class: 'qd-lesson-film' }, box,
        watchSlot,
        s.at > 5 && !s.done ? el('button', { type: 'button', class: 'qd-resume', onclick: () => seek(s.at) }, el('i', { 'aria-hidden': 'true' }, '▶'), ` Carry on from ${clock(s.at)}`) : null,
        nextFilm ? el('a', { class: 'qd-btn-light', href: `/quest/week-${w.number}/lesson/${encodeURIComponent(nextFilm.id)}` }, `Next lesson: ${nextFilm.title} ›`)
          : el('a', { class: 'qd-btn-light', href: `/quest/week-${w.number}/daily` }, 'On to Every day ›'),
        note),
      (f.chapters ?? []).length > 1 ? el('div', { class: 'qd-lesson-side' }, part('THE CHAPTERS', 'Click one to jump to it.'), chapters) : null),
    // The lesson's words (2026-12-04, the owner's wish): Daniel's own script, read and marked like a call's transcript,
    // and a paragraph's time jumps the film there.
    ...(f.has_transcript ? [el('div', { class: 'qd-panel qd-light qd-lesson-words' }, transcriptFold(w, false, { film: f, seek, video: f.sample ? null : video }))] : []), // never null: the page would write the word
  );
}
async function keepFilm(w, f, at, duration) {
  const st = filmState(f);
  const next = { ...st, at, max: Math.max(st.max, at), done: st.done || (duration > 0 && at >= duration - 15) };
  kept.films = { ...kept.films, [f.id]: next, last: { week: keyOf(w), film: f.id } };
  if (!sample) request('PUT', `/api/quest/films/${encodeURIComponent(f.id)}`, { ...next, week: keyOf(w) }).catch(() => { /* kept again at the next moment */ });
}
// A signed Mux film: an iPhone plays it as it is, every other browser through hls.js (loaded only then).
// The Destiny Quest's steps play theirs with it too (public/offering.js).
export function attach(video, f, { start = 0, progress = () => {} } = {}) {
  let hls = null;
  let last = 0;
  const src = filmSrc(f);
  video.addEventListener('loadedmetadata', () => { if (start > 0) { try { video.currentTime = start; } catch { /* set once it can be */ } } }, { once: true });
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
  return { stop() { try { video.pause(); } catch { /* gone */ } hls?.destroy(); } };
}
function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  return new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = HLS; s.onload = () => resolve(window.Hls); s.onerror = reject; document.head.append(s); });
}
function stopPlayer() { player?.stop(); player = null; }

// ---- How to do it: the practice's audio, then back to Every day to tick it; or a piece of homework's, then back to
// This week to mark it Done (2026-12-20) ----
function drawHow(w, id, homework = false) {
  opened('weeks', w);
  const h = homework ? (w.homework ?? []).find((x) => x.piece === id) : null;
  const p = homework ? h && { ...h, name: short(h.plain ?? h.text, 80), colour: KINDS[h.where]?.colour ?? '', picture: h.where === 'report' ? 'pattern' : h.picture } : (w.practices ?? []).find((x) => x.id === id);
  if (!p?.how_film) return drawWeek(w, homework ? 'homework' : 'daily');
  document.title = `${p.name} · Sovran Quest`;
  const f = p.how_film;
  const audio = el('video', { class: 'qd-hidden-video', playsinline: true, preload: 'metadata' });
  const line = el('span', { class: 'qd-ln' }, el('i'));
  const at = el('span', {}, '0:00');
  const play = el('button', { type: 'button', class: 'qd-pb', 'aria-label': 'Play' }, '▶');
  const note = el('p', { class: 'qd-foot', role: 'status' });
  if (!f.sample && f.playback_id) {
    player = attach(audio, f, { progress: () => {} });
    audio.addEventListener('timeupdate', () => { at.textContent = clock(audio.currentTime); line.firstChild.style.width = `${Math.min(100, (audio.currentTime / (audio.duration || f.duration || 1)) * 100)}%`; });
    audio.addEventListener('play', () => { play.textContent = '❚❚'; play.setAttribute('aria-label', 'Pause'); });
    audio.addEventListener('pause', () => { play.textContent = '▶'; play.setAttribute('aria-label', 'Play'); });
    play.addEventListener('click', () => (audio.paused ? audio.play().catch(() => {}) : audio.pause()));
    line.addEventListener('click', (e) => { const r = line.getBoundingClientRect(); audio.currentTime = ((e.clientX - r.left) / r.width) * (audio.duration || f.duration); });
  } else play.addEventListener('click', () => { note.textContent = 'Sample: your STOP Training audio plays here.'; });
  screen.replaceChildren(
    preview(),
    board({ withBrand: true, eyebrow: homework ? `${WEEK(w)} · ${toDo(w).toUpperCase()} · HOMEWORK ${p.piece}` : `${WEEK(w)} · EVERY DAY · ${practiceLine(p).toUpperCase()}`,
      name: el('h1', { class: 'qd-title qd-h1 qd-howh' }, picture(p.picture) ? el('img', { src: picture(p.picture), alt: '' }) : null, p.name),
      back: [`Back to ${weekName(w)}`, `/quest/week-${w.number}/${homework ? 'homework' : 'daily'}`] }),
    el('div', { class: 'qd-panel qd-light qd-narrow' },
      p.how ? el('section', { class: 'qx-sec' }, el('p', { class: 'qd-how-words' }, p.how)) : null,
      el('section', { class: 'qx-sec' }, part('LISTEN ALONG', 'Daniel leads you through it.'),
        el('div', { class: 'qd-player', style: safeColour(p.colour) ? `--k: ${safeColour(p.colour)}` : null },
          el('div', { class: 'qd-rowp' }, play, el('div', {}, el('b', {}, f.title), el('small', {}, `Audio · ${clock(f.duration)}`))),
          line, el('div', { class: 'qd-ptm' }, at, el('span', {}, clock(f.duration))), audio),
        note),
      el('section', { class: 'qx-sec' },
        homework ? part('MARK YOUR HOMEWORK DONE', `Tick Done on ${toDo(w)}.`) : part('COMPLETE YOUR TRAINING SESSION', 'Tick it on Every day.'),
        el('a', { class: 'qd-btn-light', href: homework ? `/quest/week-${w.number}/homework` : `/quest/week-${w.number}/daily` }, homework ? '‹ Mark it done' : '‹ Complete it'))),
  );
}

// ---- Group Calls: the call's box when it is near, every call, and the next one at the foot ----
function drawCalls() {
  document.title = 'Sovran Quest · Group Calls';
  const call = callOf();
  const live = liveState(call);
  const calls = weeks.filter((w) => w.summary || safeUrl(w.replay_url) || w.has_transcript);
  const out = [];
  if (live && live.kind !== 'later') {
    const meet = safeUrl(call?.meet_url);
    out.push(part(live.kind === 'live' ? 'THE CALL IS ON NOW' : 'THE CALL STARTS SOON'),
      el('div', { class: 'qd-joinc' },
        el('div', {},
          el('small', {}, live.kind === 'live' ? `LIVE NOW · STARTED ${hourWords(live.start)}` : `COMING UP IN ${live.minutes} ${live.minutes === 1 ? 'MINUTE' : 'MINUTES'} · ${hourWords(live.start)}`),
          el('b', {}, live.kind === 'live' && current()?.title ? current().title : 'Your group call')),
        meet ? el('a', { class: 'qd-meet', href: meet, target: '_blank', rel: 'noopener' }, 'Join on Google Meet') : el('span', { class: 'qd-jn' }, 'The Join link comes here.')),
      rule());
  }
  out.push(part('THE REPLAYS AND TRANSCRIPTS', 'Click a call for its summary, replay and transcript.'));
  if (!calls.length) out.push(el('p', { class: 'qd-foot' }, 'The first call shows here after it.'));
  calls.forEach((w, i) => {
    const latest = i === calls.length - 1;
    out.push(el('a', { class: 'qd-call', href: `/quest/calls/week-${w.number}` },
      el('span', { class: 'qd-call-words' }, el('small', {}, `${WEEK(w)}${w.call_on ? ` · ${longDay(w.call_on).toUpperCase()}` : ''}`, newHere('calls', w)), el('b', {}, w.title || `${weekName(w)} call`)),
      latest ? el('span', { class: 'qd-tagl' }, 'Latest') : null, el('span', { class: 'qd-call-go', 'aria-hidden': 'true' }, '›')));
  });
  if (live?.kind === 'later') {
    out.push(rule(), el('div', { class: 'qd-nextq' }, calendarIcon(), el('div', {},
      el('small', {}, `NEXT CALL · ${nextName(weeks)}`),
      el('span', {}, `${live.start.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}, ${hourWords(live.start)}`),
      el('span', {}, 'Join opens here 15 minutes before, in Google Meet.'))));
  }
  screen.replaceChildren(...twoColumns('calls', { eyebrow: call ? everyWords(call).toUpperCase() : '', name: el('h2', { class: 'qd-title qd-h1' }, 'Group Calls') },
    [el('div', { class: 'qd-panel qd-light' }, ...out)]));
  inSight();
}

// One call: its summary, the replay, Ask, and the whole transcript folded under them (the owner, 28 Nov: "I want the
// whole transcript to be able to be seen ... hidden behind an accordion ... then there's a search function").
function drawCall(w, open) {
  document.title = `${weekName(w)} call · Sovran Quest`;
  opened('calls', w);
  const replay = safeUrl(w.replay_url);
  const askWords = `About the ${weekName(w)} group call of my Sovran Quest${w.title ? ` (${w.title})` : ''}: `;
  screen.replaceChildren(...twoColumns(w.number, {
    eyebrow: `GROUP CALL${w.call_on ? ` · ${longDay(w.call_on).toUpperCase()}` : ''}`,
    name: el('h1', { class: 'qd-title qd-h1' }, w.title || `${weekName(w)} call`),
    back: ['All group calls', '/quest/calls'],
  }, [
    el('div', { class: 'qd-panel qd-light' },
      el('div', { class: 'qd-call-top' },
        el('div', {}, part('THE SUMMARY'), w.summary ? el('div', { class: 'qd-rich' }, ...rich(w.summary)) : el('p', { class: 'qd-foot' }, 'The summary comes after the call.')),
        el('div', { class: 'qd-call-acts' },
          part('THE REPLAY', 'The whole call.'),
          replay ? el('a', { class: 'qd-btn-light', href: replay, target: '_blank', rel: 'noopener' }, 'Watch the replay ↗') : el('p', { class: 'qd-foot' }, 'No replay yet.'),
          rule(),
          part('ASK ABOUT IT', 'Your Sovran Advisor has read the call.'),
          el('button', { type: 'button', class: 'qd-btn-light', onclick: () => openAssistantWith(askWords) }, 'Ask Sovran Advisor about it ›'))),
      ...(w.has_transcript ? [rule(), transcriptFold(w, open)] : [])),
  ], true));
  inSight();
}

// ---- The transcript: shut until opened; then a search box and every line, and words can be selected ----
// lesson: { film, seek } for a lesson film's words (its own highlights, under the week's key ~ the film's id).
function transcriptFold(w, startOpen, lesson = null) {
  const k = lesson ? `${keyOf(w)}~${lesson.film.id}` : keyOf(w);
  if (lesson) lessonOf.set(k, lesson);
  const body = el('div', { class: 'qd-trbody', hidden: !startOpen });
  // The bar: THE TRANSCRIPT and an arrow open and close it, like an accordion; once open, the search sits in the bar too
  // (the owner, 28 Nov: "put it up in the title bar").
  const tools = el('div', { class: 'qd-trtools', hidden: !startOpen });
  const arrow = el('button', { type: 'button', class: 'qd-fold-go', 'aria-label': startOpen ? 'Close the transcript' : 'Open the transcript', 'aria-expanded': String(startOpen) }, chevron());
  const name = el('button', { type: 'button', class: 'qd-fold-name' }, 'THE TRANSCRIPT');
  const head = el('div', { class: 'qd-fold' }, name, tools, arrow);
  let filled = false;
  const openIt = (on) => {
    body.hidden = !on; tools.hidden = !on;
    arrow.setAttribute('aria-expanded', String(on)); arrow.setAttribute('aria-label', on ? 'Close the transcript' : 'Open the transcript');
    head.classList.toggle('qd-fold-open', on);
    if (on && !filled) { filled = true; fillTranscript(w, k, body, tools, lesson); }
    if (!on) hidePick();
  };
  name.addEventListener('click', () => openIt(body.hidden));
  head.addEventListener('click', (e) => { if (body.hidden && e.target === head) openIt(true); }); // shut, the whole bar opens it
  arrow.addEventListener('click', () => openIt(body.hidden));
  if (startOpen) queueMicrotask(() => openIt(true));
  return el('div', { class: 'qd-trfold' }, head, body);
}
function chevron() { const t = document.createElement('template'); t.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'; return t.content.firstChild; }
// Daniel's own lines carry his name in a quiet colour of its own, so the back and forth is easy to follow (the owner, 28 Nov).
const isGuide = (who) => /^daniel( piatek)?$/i.test(String(who ?? '').trim());
const lessonOf = new Map(); // a lesson's key → { film, seek }
function fillTranscript(w, k, body, tools, lesson = null) {
  const lines = el('div', { class: 'qd-lines', 'data-week': k }, el('p', { class: 'qd-foot' }, 'Opening the transcript…'));
  const look = lesson ? 'Search the lesson' : 'Search the call';
  const search = el('input', { type: 'search', class: 'qd-search', placeholder: look, 'aria-label': look, autocomplete: 'off' });
  const found = el('span', { class: 'qd-found', role: 'status' });
  let hits = [];
  let at = 0;
  const show = (i) => { if (!hits.length) return; at = (i + hits.length) % hits.length; hits.forEach((h, j) => h.classList.toggle('qd-hit-now', j === at)); hits[at].scrollIntoView({ block: 'center' }); found.firstChild.textContent = `Found in ${hits.length} ${hits.length === 1 ? 'place' : 'places'} · ${at + 1} of ${hits.length}`; };
  const step = (n, words) => el('button', { type: 'button', class: 'qd-step', 'aria-label': words, onclick: () => show(at + n) }, n < 0 ? '↑' : '↓');
  tools.replaceChildren(search, found);
  body.replaceChildren(
    el('p', { class: 'qd-trhint' }, lesson ? 'Click a time to play the lesson from there. Select any words to highlight them, comment, save them to your Inbox or ask about them.'
      : 'Select any words to highlight them, comment, save them to your Inbox or ask about them.'), lines);
  const fill = (list, look) => {
    const want = look.trim().toLowerCase();
    lines.replaceChildren(...(list.length ? list.flatMap((l) => {
      const words = el('span', { class: 'qd-said' });
      if (want && l.text.toLowerCase().includes(want)) {
        let rest = l.text; let pos;
        while ((pos = rest.toLowerCase().indexOf(want)) >= 0) { words.append(rest.slice(0, pos), el('mark', { class: 'qd-hit' }, rest.slice(pos, pos + want.length))); rest = rest.slice(pos + want.length); }
        words.append(rest);
      } else words.append(l.text);
      // A line break between the name and the words, and after them, so words chosen at a line's edge stay whole words.
      // A lesson: Daniel's script in paragraphs, a chapter's name over the first of its paragraphs, each paragraph's time a
      // button that plays the film from there.
      if (lesson) {
        const from = Number.isFinite(l.at) ? Math.floor(l.at) : null; // a moment early rather than late
        const time = from == null ? '' : clock(from);
        return [l.chapter ? el('h3', { class: 'qd-trch' }, l.chapter) : null,
          el('p', { 'data-who': '', 'data-at': time, 'data-t': Number.isFinite(l.at) ? String(l.at) : '', class: 'qd-lsn' }, time ? el('button', { type: 'button', class: 'qd-at-go', title: `Play from ${time}`, onclick: () => lesson.seek(from) }, time) : null, '\n', words, '\n')].filter(Boolean);
      }
      return [el('p', { 'data-who': l.who || '', 'data-at': l.at || '', class: isGuide(l.who) ? 'qd-guide' : null }, el('b', {}, l.who || ' ', l.at ? el('span', { class: 'qd-at' }, ` ${l.at}`) : null), '\n', words, '\n')];
    }) : [el('p', { class: 'qd-foot' }, lesson ? 'This lesson has no transcript yet.' : 'This call has no transcript.')]));
    drawMarks(lines, k);
    hits = [...lines.querySelectorAll('mark.qd-hit')];
    found.replaceChildren(want ? (hits.length ? '' : 'Not found') : '');
    if (hits.length) { found.replaceChildren(el('span', {}), step(-1, 'The place before'), step(1, 'The next place')); show(0); }
    follower?.mark(!want);
  };
  const follower = lesson?.video ? followFilm(lesson.video, lines, body) : null;
  lines.redraw = () => fill(transcripts.get(k) ?? [], search.value);
  (async () => {
    if (!transcripts.has(k)) {
      try {
        transcripts.set(k, lesson ? (await request('GET', `/api/quest/weeks/${w.number}/lessons/${encodeURIComponent(lesson.film.id)}/transcript`)).lines ?? []
          : w.group === 'SAMPLE' ? SAMPLE_LINES : (await request('GET', `/api/quest/weeks/${w.number}/transcript?words=`)).lines ?? []);
      } catch (err) { lines.replaceChildren(el('p', { class: 'qd-foot' }, err.message || 'The transcript could not be opened just now.')); return; }
    }
    fill(transcripts.get(k), '');
  })();
  let typing = 0;
  search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { if (transcripts.has(k)) fill(transcripts.get(k), search.value); }, 200); });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter' && hits.length) { e.preventDefault(); show(at + (e.shiftKey ? -1 : 1)); } });
}

// While a lesson plays, the paragraph being said is marked (qd-now) and the words scroll to keep it in sight (2026-12-04, the
// owner's wish). Following stops the moment the student scrolls, clicks or selects in the words; Follow the film brings it
// back. → { mark(jump) }
function followFilm(video, lines, body) {
  let following = true;
  let now = null;
  const again = el('button', { type: 'button', class: 'qd-follow', hidden: true, onclick: () => { following = true; again.hidden = true; mark(true); } }, '▶ Follow the film');
  body.append(again);
  const stop = (e) => { if (!following || video.paused || e?.target?.closest?.('.qd-at-go')) return; following = false; again.hidden = false; };
  const mark = (jump = false) => {
    const t = video.currentTime;
    let at = null;
    for (const p of lines.querySelectorAll('p.qd-lsn[data-t]')) { if (p.dataset.t !== '' && Number(p.dataset.t) < t + 1) at = p; else if (p.dataset.t !== '') break; }
    if (video.paused && t < 0.5) at = null; // not started yet: nothing is being said
    const moved = at !== now;
    if (moved) { now?.classList.remove('qd-now'); at?.classList.add('qd-now'); now = at; }
    if (at && following && !body.hidden && !video.paused && (moved || jump)) {
      const top = lines.scrollTop + at.getBoundingClientRect().top - lines.getBoundingClientRect().top - 12;
      lines.scrollTo({ top, behavior: 'smooth' });
    }
  };
  video.addEventListener('timeupdate', () => mark());
  video.addEventListener('seeked', () => mark(true));
  video.addEventListener('play', () => mark(true));
  for (const e of ['wheel', 'touchmove', 'pointerdown']) lines.addEventListener(e, stop, { passive: true });
  return { mark };
}

// ---- Selected words: Highlight, Comment, Save to my Inbox, Ask Sovran Advisor ----
const marksOf = (k) => kept.tmarks[k] ?? [];
// One change at a time (2026-12-04): the computer answers with the transcript's whole list, which also brings in what
// was done on go Sovran meanwhile (quest.js changeTranscriptMark).
async function saveMarks(k, list, change) {
  const was = marksOf(k);
  kept.tmarks = { ...kept.tmarks, [k]: list };
  if (sample) return;
  const path = `/api/quest/marks/${encodeURIComponent(k)}`;
  try {
    const answer = change.op === 'add' ? await request('POST', path, { mark: change.mark })
      : change.op === 'comment' ? await request('PATCH', `${path}/${encodeURIComponent(change.id)}`, { comment: change.comment })
        : await request('DELETE', `${path}/${encodeURIComponent(change.id)}`);
    if (Array.isArray(answer?.marks)) kept.tmarks = { ...kept.tmarks, [k]: answer.marks };
  } catch { kept.tmarks = { ...kept.tmarks, [k]: was }; }
  document.querySelector('.qd-lines[data-week]')?.redraw?.();
}
function drawMarks(lines, k) {
  for (const m of marksOf(k)) {
    const at = locate(textIndex(lines).text, m);
    if (!at) continue;
    const made = wrap(textIndex(lines), at.start, at.end, { class: 'qd-hl', 'data-qmark': m.id, tabindex: '0', title: m.comment || 'Your highlight: click to comment or remove it' });
    if (m.comment) made.at(-1)?.classList.add('qd-hl-note'); // the ✎ once, at the end of the words
  }
}
let pick = null;
let chosen = null;
function pickBar() {
  if (pick) return pick;
  pick = el('div', { class: 'qd-pick', role: 'toolbar', 'aria-label': 'The words you selected', hidden: true },
    el('button', { type: 'button', onclick: () => keepMark('') }, 'Highlight'),
    el('button', { type: 'button', onclick: () => { const held = chosen; if (held) markDialog({ quote: held.quote, save: (words) => { chosen = held; keepMark(words); } }); } }, 'Comment'),
    el('button', { type: 'button', onclick: () => { const held = chosen; if (held) inboxDialog(held); } }, 'Save to my Inbox'),
    el('button', { type: 'button', onclick: () => {
      const held = chosen;
      if (!held) return;
      window.getSelection()?.removeAllRanges(); hidePick();
      openAssistantWith(`${callWords(held)}: “${held.quote.replace(/\s+/g, ' ')}”\n\nMy question: `);
    } }, 'Ask Sovran Advisor'));
  pick.addEventListener('mousedown', (e) => e.preventDefault()); // the words stay selected while the bar is pressed
  document.body.append(pick);
  return pick;
}
function hidePick() { if (pick) pick.hidden = true; chosen = null; }
function callWords(c) {
  const w = weekOf(Number(String(c.k).match(/-(\d+)(?:~|$)/)?.[1]));
  const lesson = lessonOf.get(c.k);
  if (lesson) return `From the ${weekName(w)} lesson “${lesson.film.title}” of my Sovran Quest${c.at ? `, at ${c.at}` : ''}`;
  return `From the ${weekName(w)} group call of my Sovran Quest${w.title ? ` (${w.title})` : ''}${c.who ? `, ${c.who}` : ''}${c.at ? ` at ${c.at}` : ''}`;
}
function selectionInfo() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const lines = document.querySelector('.qd-lines[data-week]');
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
  return { lines, k: lines.dataset.week, who: line?.dataset.who ?? '', at: line?.dataset.at ?? '', rect: range.getBoundingClientRect(), ...words };
}
// The bar shows over the words once they are let go, and stays until nothing is selected any more.
document.addEventListener('mouseup', () => setTimeout(() => {
  if (!document.querySelector('.qd-lines[data-week]') || document.querySelector('.quest-dialog')) return;
  const info = selectionInfo();
  if (!info) return;
  chosen = info;
  const bar = pickBar();
  bar.hidden = false;
  const r = info.rect;
  const width = bar.offsetWidth;
  bar.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, r.left + r.width / 2 - width / 2))}px`;
  bar.style.top = `${r.top > 64 ? r.top - bar.offsetHeight - 8 : r.bottom + 8}px`;
}, 10));
document.addEventListener('selectionchange', () => { if (pick && !pick.hidden && window.getSelection()?.isCollapsed) hidePick(); });
window.addEventListener('scroll', () => { if (pick && !pick.hidden) hidePick(); }, true);
function keepMark(comment) {
  if (!chosen) return;
  const { k, quote, prefix, suffix, lines } = chosen;
  const mark = { id: newId(), quote, prefix, suffix, comment: comment.trim(), at: new Date().toISOString() };
  saveMarks(k, [...marksOf(k), mark], { op: 'add', mark });
  window.getSelection()?.removeAllRanges();
  closeDialog(); hidePick();
  lines.redraw?.();
}

// The small boxes: a comment on a highlight (new, or changed, or the highlight removed), and Save to my Inbox.
let dialog = null;
function closeDialog() { dialog?.remove(); dialog = null; }
function openDialog(heading, ...kids) {
  closeDialog();
  if (pick) pick.hidden = true;
  dialog = el('div', { class: 'quest-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': heading, onclick: (e) => { if (e.target === dialog) { closeDialog(); hidePick(); } } },
    el('div', { class: 'quest-dialog-box' }, el('h2', { class: 'quest-dialog-title' }, heading), ...kids));
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeDialog(); hidePick(); } });
  document.body.append(dialog);
  return dialog;
}
function markDialog({ quote, comment = '', save, mark = null, k = null }) {
  const box = el('textarea', { class: 'quest-ask-words', rows: 4, placeholder: 'Your comment…', 'aria-label': 'Your comment', maxlength: '4000' });
  box.value = comment;
  let sure = false;
  const remove = mark ? el('button', { type: 'button', class: 'button', onclick: () => {
    if (!sure) { sure = true; remove.textContent = 'Click again to remove'; return; }
    saveMarks(k, marksOf(k).filter((m) => m.id !== mark.id), { op: 'remove', id: mark.id });
    closeDialog();
    document.querySelector('.qd-lines[data-week]')?.redraw?.();
  } }, 'Remove highlight') : null;
  openDialog(mark ? 'Your highlight' : 'Comment',
    el('p', { class: 'quest-context' }, `“${short(quote, 200)}”`), box,
    el('div', { class: 'quest-row' }, el('button', { type: 'button', class: 'button button-primary', onclick: () => save(box.value) }, mark ? 'Save' : 'Save comment'),
      el('button', { type: 'button', class: 'button', onclick: () => { closeDialog(); hidePick(); } }, 'Cancel'), remove));
  box.focus();
}
function inboxDialog(held) {
  const box = el('textarea', { class: 'quest-ask-words', rows: 3, placeholder: 'Add a thought of your own (you can leave this empty)', 'aria-label': 'Your thought', maxlength: '4000' });
  const status = el('p', { class: 'quest-faint', role: 'status' });
  const send = el('button', { type: 'button', class: 'button button-primary', onclick: async () => {
    send.disabled = true;
    const thought = box.value.trim();
    const body = `“${held.quote.replace(/\s+/g, ' ')}”\n\n${callWords(held)}.${thought ? `\n\n${thought}` : ''}`;
    try {
      await request('POST', '/api/captures', { body, world: 'inner' });
      window.getSelection()?.removeAllRanges();
      closeDialog(); hidePick();
      const { refreshInboxCount } = await import('./shell.js');
      refreshInboxCount();
      flashLine('Saved to your Inbox.');
    } catch (err) { status.textContent = err.message || 'That didn’t go. Try again in a minute.'; send.disabled = false; }
  } }, 'Save to my Inbox');
  openDialog('Save to my Inbox', el('p', { class: 'quest-context' }, `“${short(held.quote, 200)}”`), box, status,
    el('div', { class: 'quest-row' }, send, el('button', { type: 'button', class: 'button', onclick: () => { closeDialog(); hidePick(); } }, 'Cancel')));
  box.focus();
}
function flashLine(words) {
  const line = el('p', { class: 'qd-flash', role: 'status' }, words);
  document.body.append(line);
  setTimeout(() => line.remove(), 3000);
}
// Clicking a highlight opens its comment.
document.addEventListener('click', (event) => {
  const hit = event.target.closest?.('mark.qd-hl');
  if (!hit || window.getSelection()?.isCollapsed === false) return;
  const lines = hit.closest('.qd-lines[data-week]');
  const k = lines?.dataset.week;
  const m = marksOf(k).find((x) => x.id === hit.dataset.qmark);
  if (!m) return;
  markDialog({ quote: m.quote, comment: m.comment, mark: m, k, save: (words) => {
    saveMarks(k, marksOf(k).map((x) => (x.id === m.id ? { ...x, comment: words.trim() } : x)), { op: 'comment', id: m.id, comment: words.trim() });
    closeDialog();
    lines.redraw?.();
  } });
});
