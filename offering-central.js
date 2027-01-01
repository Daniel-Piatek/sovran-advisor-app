// The Destiny Quest and the rest of Sovran Central (the owner, 1 Jan 2027: "build the thought all the way out"). In some steps
// the student does the work with the parts of Sovran Central: the people they'll talk with go into People, a talk into the
// Calendar, ideas into a note, cards onto a board, a reminder into Tasks. So they learn what each part is for by using it once.
//
// What is made here is the real thing, made with the same functions as its own page: this file only remembers which person,
// event, task, note and board belongs to which step (settings, offer.central), and reads everything else from where it is.
// A note is written once and then only added to, so what the student changes in it stays. Nothing of it goes to the cloud.
//
// The page (public/offering-central.js) draws it. The words of the steps are never in this public code: they come
// with the cloud's page row (central.words), and without them nothing of this is shown.
//   GET  /api/offering/central               everything the page needs
//   POST /api/offering/central { op, … }     one thing done (OPS below) → the same, anew
import { randomUUID } from 'node:crypto';
import { createPerson, getPerson, updatePerson } from './people.js';
import { logInteraction } from './interactions.js';
import { createEvent, getEvent, updateEvent } from './events.js';
import { createTask, changeTask, getTask } from './tasks.js';
import { createNote, getNote, updateNote } from './notes.js';
import { createBoard, getBoard, addItem, changeItem, removeItem } from './boards.js';
import { createEntry, searchEntries } from './entries.js';
import { createCapture } from './captures.js';
import { addItemTag } from './tags.js';
import { listModules, setModule } from './modules.js';
import { aboutMe, allChoices, keptPage } from './offering.js';
import { splitTable } from './public/offering-table.js';

const KEY = 'offer.central';
const KNOWS = 'Can tell others'; // the tag of people who know many others
const COLOURS = ['notes', 'people', 'life', 'tasks', 'goal'];
const LATER = 'For later';
const UNSORTED = 'Not sorted yet';
const now = () => new Date().toISOString();
const fail = (status, message) => Object.assign(new Error(message), { status });
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const minuteOf = (d) => `${dayOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const plus = (at, minutes) => minuteOf(new Date(new Date(at).getTime() + minutes * 60_000));
const text = (value, most = 4000) => String(value ?? '').trim().slice(0, most);
const aDay = (v) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''))) throw fail(400, 'Please choose a day.'); return v; };
const aTime = (v) => { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v ?? ''))) throw fail(400, 'Please choose a time.'); return v; };
const need = (v, message) => { const words = text(v); if (!words) throw fail(400, message); return words; };

function read(db) {
  let kept = {};
  try { kept = JSON.parse(db.prepare('SELECT value FROM settings WHERE key = ? AND deleted_at IS NULL').get(KEY)?.value ?? '{}') ?? {}; } catch { /* begins empty */ }
  return { steps: {}, people: [], met: {}, ...kept };
}
function write(db, doc) {
  const time = now();
  db.prepare(`INSERT INTO settings (id, created_at, updated_at, key, value) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted_at = NULL`).run(randomUUID(), time, time, KEY, JSON.stringify(doc));
}
const stepOf = (doc, n) => (doc.steps[Number(n)] ??= {});
// A part that the app doesn't list as a module is always there (Tasks and the Calendar in APP Daniel).
const isOn = (db, id) => listModules(db).find((m) => m.id === id)?.on ?? true;
const on = (db, ...ids) => { for (const id of ids) if (!isOn(db, id)) setModule(db, id, true); };
const who = (doc, id) => { const p = doc.people.find((x) => x.id === id); if (!p) throw fail(404, 'This person isn’t on the list any more.'); return p; };

// ---- The board “My offering” ----
const inside = (g, c) => c.x + c.w / 2 >= g.x && c.x + c.w / 2 <= g.x + g.w && c.y + c.h / 2 >= g.y && c.y + c.h / 2 <= g.y + g.h;
function boardOf(db, doc) {
  const board = doc.board && getBoard(db, doc.board);
  if (!board) return null;
  const groups = board.items.filter((i) => i.kind === 'group').sort((a, b) => a.x - b.x || a.y - b.y);
  const cards = board.items.filter((i) => i.kind === 'card' && i.text).map((c) => ({ id: c.id, text: c.text, x: c.x, y: c.y, w: c.w, h: c.h, group: groups.find((g) => inside(g, c))?.id ?? null })).sort((a, b) => a.y - b.y || a.x - b.x);
  return { id: board.id, groups: groups.map((g) => ({ id: g.id, name: g.text, x: g.x, y: g.y, w: g.w, h: g.h, kind: g.id === doc.later ? 'later' : g.id === doc.unsorted ? 'unsorted' : 'step' })), cards };
}
function openBoard(db, doc) {
  on(db, 'boards');
  if (!boardOf(db, doc)) { doc.board = createBoard(db, { title: 'My offering', endless: true }).id; doc.later = null; doc.unsorted = null; }
  return boardOf(db, doc);
}
function addGroup(db, doc, name, color, w = 320) {
  const { groups } = openBoard(db, doc);
  const x = Math.max(20, ...groups.map((g) => g.x + g.w)) + 20;
  return addItem(db, doc.board, { kind: 'group', text: name, x, y: 60, w, h: 460, color }).id;
}
function addStepGroup(db, doc, name) {
  const steps = openBoard(db, doc).groups.filter((g) => g.kind === 'step');
  const id = addGroup(db, doc, name, COLOURS[steps.length % COLOURS.length]);
  // The groups for cards without a step stay at the right end.
  for (const key of ['later', 'unsorted']) if (doc[key]) { const g = boardOf(db, doc).groups.find((x) => x.id === doc[key]); if (g) changeItem(db, g.id, { x: Math.max(...boardOf(db, doc).groups.filter((o) => o.id !== g.id).map((o) => o.x + o.w)) + 20 }); }
  return id;
}
function extraGroup(db, doc, key) {
  const there = openBoard(db, doc).groups.find((g) => g.id === doc[key]);
  if (!there) doc[key] = addGroup(db, doc, key === 'later' ? LATER : UNSORTED, 'plain', key === 'later' ? 320 : 620);
  return doc[key];
}
// The first free place for a card in a group; the group grows when it is full.
function placeIn(db, doc, groupId, without) {
  const { groups, cards } = boardOf(db, doc);
  const g = groups.find((x) => x.id === groupId);
  if (!g) throw fail(404, 'This step isn’t on the board any more.');
  const there = cards.filter((c) => c.id !== without);
  const columns = Math.max(1, Math.floor((g.w - 20) / 300));
  for (let k = 0; k < 400; k += 1) {
    const at = { x: g.x + 20 + (k % columns) * 300, y: g.y + 52 + Math.floor(k / columns) * 112 };
    if (there.some((c) => Math.abs(c.x - at.x) < 200 && Math.abs(c.y - at.y) < 90)) continue;
    if (at.y + 112 > g.y + g.h) changeItem(db, g.id, { h: at.y + 124 - g.y, carry: false });
    return at;
  }
  return { x: g.x + 20, y: g.y + 52 };
}

// ---- What can be done ----
const remind = (db, doc, { step, key = 'later', text: words, day, time = '09:00' }) => {
  on(db, 'tasks', 'tasks-plus');
  const s = stepOf(doc, step);
  const old = s.reminders?.[key];
  if (old?.task && getTask(db, old.task) && !getTask(db, old.task).done) changeTask(db, old.task, { done: true });
  const task = createTask(db, { text: need(words, 'What shall I remind you of?'), due: aDay(day), remind_time: aTime(time) });
  (s.reminders ??= {})[key] = { task: task.id, day, time };
};
const addPerson = (db, doc, { id, name, how = '', from, kind = 'need' }) => {
  let person = id ? getPerson(db, id) : null;
  if (!person) person = createPerson(db, { name: need(name, 'Please write a first name.').slice(0, 120), how_met: text(how, 300) });
  const there = doc.people.find((p) => p.id === person.id);
  if (there) { there.in = [...new Set([...(there.in ?? []), Number(from)])]; if (kind === 'knows') there.kind = kind; } else doc.people.push({ id: person.id, in: [Number(from)], kind, added: now() });
  if (kind === 'knows') addItemTag(db, 'person', person.id, { name: KNOWS });
  return person;
};
const log = (db, id, note, when = '') => logInteraction(db, { about: { kind: 'person', id }, kind: 'other', note: text(note, 1900), when });
const addTo = (db, note, more) => updateNote(db, note.id, { body: `${note.body.trimEnd()}${note.body.trim() ? '\n' : ''}${more}` });

const OPS = {
  keep(db, doc, { step, values }) { for (const [k, v] of Object.entries(values ?? {})) if (/^[a-z][\w.-]{0,80}$/i.test(k)) stepOf(doc, step)[k] = typeof v === 'string' ? v.slice(0, 8000) : v; },
  met(db, doc, { place }) { doc.met[text(place, 30)] = now(); },
  person(db, doc, input) { doc.last = addPerson(db, doc, input).id; },
  unlist(db, doc, { id, from }) { const p = who(doc, id); p.in = (p.in ?? []).filter((n) => n !== Number(from)); if (!p.in.length) doc.people = doc.people.filter((x) => x !== p); },
  change(db, doc, { id, values }) { Object.assign(who(doc, id), values); },
  asked(db, doc, { id }) { who(doc, id).asked = now(); },
  // A talk: an event in the Calendar with this person.
  talk(db, doc, { id, day, time, title, key = 'event' }) {
    on(db, 'calendar', 'calendar-plus');
    const p = who(doc, id);
    const person = getPerson(db, id);
    const at = `${aDay(day)}T${aTime(time)}`;
    const old = p[key] && getEvent(db, p[key]);
    p[key] = old ? updateEvent(db, old.id, { starts_at: at, ends_at: plus(at, 60) }).id : createEvent(db, { title: text(title, 200) || `Talk with ${person.name}`, starts_at: at, ends_at: plus(at, 60), people: [id] }).id;
    if (key === 'event') p.asked ??= now();
  },
  // What somebody said: a line on their own page in People, at the time of the talk.
  heard(db, doc, { id, parts, tell }) {
    const p = who(doc, id);
    const said = (parts ?? []).filter(([, words]) => text(words)).map(([question, words]) => `${question} ${text(words, 900)}`);
    if (!said.length) throw fail(400, 'Write down at least one thing that was said.');
    const at = p.event && getEvent(db, p.event)?.starts_at;
    log(db, id, said.join('\n'), at && at <= minuteOf(new Date()) ? at : '');
    Object.assign(p, { heard: now(), tell: ['yes', 'no'].includes(tell) ? tell : 'unasked' });
  },
  remind,
  unremind(db, doc, { step, key }) { const r = stepOf(doc, step).reminders?.[key]; if (r?.task && getTask(db, r.task)) changeTask(db, r.task, { done: true }); delete stepOf(doc, step).reminders?.[key]; },
  // They came back to the step: a reminder that only brought them here has done its work.
  came(db, doc, { step }) { for (const key of ['look', 'day', 'calm']) { const r = stepOf(doc, step).reminders?.[key]; if (r?.task && `${r.day}T${r.time}` <= minuteOf(new Date())) { const t = getTask(db, r.task); if (t && !t.done) changeTask(db, r.task, { done: true }); } } },
  task(db, doc, { step, text: words, due }) {
    on(db, 'tasks');
    const task = createTask(db, { text: need(words, 'Write a few words first.'), due: due ? aDay(due) : '' });
    (stepOf(doc, step).tasks ??= []).push(task.id);
  },
  tick(db, doc, { id, done }) { changeTask(db, id, { done: done !== false }); },
  // Times in the calendar: [{ title, day, time, minutes }]
  events(db, doc, { step, key = 'events', list, people = [], anew = false }) {
    on(db, 'calendar', 'calendar-plus');
    const s = stepOf(doc, step);
    const made = (list ?? []).slice(0, 60).map((x) => { const at = `${aDay(x.day)}T${aTime(x.time)}`; return createEvent(db, { title: need(x.title, 'Write down what you’ll do.').slice(0, 200), starts_at: at, ends_at: plus(at, Math.max(15, Number(x.minutes) || 60)), people }).id; });
    s[key] = anew ? made : [...(s[key] ?? []), ...made];
  },
  // A note: made once, and then only added to.
  note(db, doc, { step, key = 'note', title, body = '', add = '' }) {
    const s = stepOf(doc, step);
    const there = s[key] && getNote(db, s[key]);
    if (!there) s[key] = createNote(db, { title: text(title, 200), body: `${String(body)}${body && add ? '\n' : ''}${String(add)}` }).id;
    else if (add) addTo(db, there, String(add));
  },
  capture(db, doc, { step, text: words, about }) { const said = need(words, 'Write a few words first.'); const c = createCapture(db, { body: [text(about, 200), said].filter(Boolean).join(' ') }); (stepOf(doc, step).captures ??= []).push({ id: c.id, text: said }); },
  entry(db, doc, { step, title, body }) { stepOf(doc, step).entry = createEntry(db, { title: text(title, 200), body: need(body, 'Write a few words first.') }).id; },
  find(db, doc, { step, words }) {
    const s = stepOf(doc, step);
    s.looked = text(words, 200);
    s.found = searchEntries(db, s.looked).slice(0, 6).map((x) => ({ id: x.id, day: x.day, title: x.title, line: String(x.body ?? '').replace(/\s+/g, ' ').slice(0, 160) }));
  },
  // The board: a group for each step of the journey, and the cards in them.
  group(db, doc, { text: words }) { addStepGroup(db, doc, need(words, 'Write a name first.').slice(0, 120)); },
  rename(db, doc, { id, text: words }) { changeItem(db, id, { text: need(words, 'A step needs a name.').slice(0, 120) }); },
  ungroup(db, doc, { id }) { removeItem(db, id); },
  // Two steps change places: the cards inside go with them.
  earlier(db, doc, { id }) {
    const steps = boardOf(db, doc).groups.filter((g) => g.kind === 'step');
    const k = steps.findIndex((g) => g.id === id);
    if (k < 1) return;
    const [a, b] = [steps[k - 1], steps[k]];
    const [xa, xb] = [a.x, b.x];
    changeItem(db, b.id, { y: b.y + 5000 }); // out of the way first, so that the cards of one aren't taken for the other's
    changeItem(db, a.id, { x: xb });
    changeItem(db, b.id, { x: xa });
    changeItem(db, b.id, { y: b.y });
  },
  card(db, doc, { text: words, group, missing = false }) {
    const into = group || extraGroup(db, doc, 'unsorted');
    const id = addItem(db, openBoard(db, doc).id, { kind: 'card', text: need(words, 'Write something on the card first.').slice(0, 300), ...placeIn(db, doc, into) }).id;
    if (missing) (doc.missing ??= []).push(id);
  },
  sort(db, doc, { id, group }) { changeItem(db, id, placeIn(db, doc, group === 'later' ? extraGroup(db, doc, 'later') : group, id)); },
  uncard(db, doc, { id }) { removeItem(db, id); },
  // The invitations: where each person is. status: '' (not told yet), mentioned, thinking, yes, notnow.
  invite(db, doc, { id, status, note = '', again = '' }) {
    const p = who(doc, id);
    const words = { mentioned: 'I mentioned my offering.', thinking: 'We talked about my offering. They’re thinking about it.', yes: 'Said yes to my offering.', notnow: 'Not now.' }[status];
    if (!words) throw fail(400, 'Choose what happened.');
    log(db, id, text(note) ? `${words} ${text(note, 1500)}` : words);
    const today = now();
    p.status = status;
    p.mentioned ??= today;
    if (['thinking', 'yes'].includes(status)) p.talked ??= today;
    p.since = today;
    p.again = '';
    if (again) { p.again = aDay(again); remind(db, doc, { step: 32, key: `again-${id}`, text: `Ask ${getPerson(db, id)?.name ?? 'them'} again about my offering`, day: again }); } else OPS.unremind(db, doc, { step: 32, key: `again-${id}` });
    if (status === 'yes') p.yes ??= today;
  },
  // Somebody is a client: the welcome list from step 28 becomes tasks with dates.
  welcome(db, doc, { id, items }) {
    on(db, 'tasks');
    const p = who(doc, id);
    const person = getPerson(db, id);
    const mentions = [{ kind: 'person', id }];
    p.welcome = (items ?? []).slice(0, 20).map((x) => createTask(db, { text: `${text(x.text, 300)} (${person.name})`, due: aDay(x.day), mentions }).id);
  },
  meetings(db, doc, { id, list }) {
    on(db, 'calendar', 'calendar-plus');
    const p = who(doc, id);
    const person = getPerson(db, id);
    p.meetings = (list ?? []).slice(0, 60).map((x, k) => { const at = `${aDay(x.day)}T${aTime(x.time)}`; return { event: createEvent(db, { title: `${person.name}, meeting ${k + 1} of ${list.length}`, starts_at: at, ends_at: plus(at, Number(x.minutes) || 60), people: [id] }).id, helped: '', not: '', kept: false }; });
  },
  learned(db, doc, { id, at, helped, not }) {
    const m = who(doc, id).meetings?.[at];
    if (!m) throw fail(404, 'This meeting isn’t there any more.');
    if (!text(helped) && !text(not)) throw fail(400, 'Write down one thing, even a small one.');
    Object.assign(m, { helped: text(helped), not: text(not), kept: true });
    const person = getPerson(db, id);
    OPS.note(db, doc, { step: 24, key: 'learned', title: 'What I learned in my sessions', add: `**${person.name}, meeting ${at + 1}**\n${m.helped ? `- What helped: ${m.helped}\n` : ''}${m.not ? `- What didn’t: ${m.not}\n` : ''}` });
  },
};

// ---- What the page needs ----
// The words of the steps, safe to put on a page: only <b> may stand in them.
const wordsOf = (central) => Object.fromEntries(Object.entries(central?.words ?? {}).filter(([, t]) => typeof t === 'string')
  .map(([key, t]) => [key, t.replace(/<(?!\/?b>)/g, '').replaceAll('&', 'and').replaceAll('"', '”')]));
export function centralState(db) {
  const doc = read(db);
  const tasks = new Set();
  const notes = new Set();
  const events = new Set();
  for (const s of Object.values(doc.steps)) {
    for (const id of s.tasks ?? []) tasks.add(id);
    for (const r of Object.values(s.reminders ?? {})) tasks.add(r.task);
    for (const id of [s.note, s.learned, ...Object.values(s.pages ?? {}), ...Object.keys(s).filter((k) => k.startsWith('page-')).map((k) => s[k])]) if (id) notes.add(id);
    for (const key of ['events', 'plan']) for (const id of s[key] ?? []) events.add(id);
  }
  for (const p of doc.people) { for (const id of p.welcome ?? []) tasks.add(id); for (const id of [p.event, p.call, ...(p.meetings ?? []).map((m) => m.event)]) if (id) events.add(id); }
  const from = (ids, get, pick) => Object.fromEntries([...ids].filter(Boolean).map((id) => [id, get(db, id)]).filter(([, x]) => x).map(([id, x]) => [id, pick(x)]));
  const page = keptPage(db);
  const said = Object.fromEntries(Object.entries(allChoices(db)).filter(([, all]) => all[0] && !all[0].left_out).map(([n, [c]]) => [n, splitTable(page.steps.find((s) => s.n === Number(n)) ?? {}, c.text).words]));
  const words = wordsOf(page.page.central);
  return {
    ...doc,
    words,
    open: Object.keys(words).length > 0 && page.open > 0,
    said,
    money: aboutMe(db).money,
    people: doc.people.map((p) => { const x = getPerson(db, p.id); return x ? { ...p, name: x.name, how: x.how_met } : null; }).filter(Boolean),
    board: boardOf(db, doc),
    tasks: from(tasks, getTask, (t) => ({ text: t.text, done: Boolean(t.done), due: t.due })),
    notes: from(notes, getNote, (t) => ({ title: t.title, body: t.body })),
    events: from(events, getEvent, (t) => ({ title: t.title, at: t.starts_at, end: t.ends_at })),
    on: Object.fromEntries(['tasks', 'calendar', 'boards'].map((id) => [id, isOn(db, id)])),
  };
}
export function centralDo(db, { op, ...input }) {
  if (!Object.hasOwn(OPS, op)) throw fail(400, 'That can’t be done here.');
  const doc = read(db);
  OPS[op](db, doc, input);
  write(db, doc);
  return centralState(db);
}
// Where a reminder that was set in a step leads back to: { to, name }, for its notice.
export function centralPlaces(db, reminders) {
  const { steps } = read(db);
  return reminders.map((x) => {
    const [n] = Object.entries(steps).find(([, s]) => Object.values(s.reminders ?? {}).some((r) => r.task === x.task_id)) ?? [];
    return n ? { ...x, place: Number(n) === 32 || Number(n) === 99 ? { to: '/destiny-quest/invitations', name: 'Open My invitations' } : { to: `/destiny-quest/step-${n}`, name: `Go to step ${n}` } } : x;
  });
}
