// The steps of the Destiny Quest that are done with the other parts of Sovran Central (../offering-central.js says what and
// why). This file is what they share: what is known, the pieces they are drawn from, and what their buttons do. The steps
// themselves are in offering-central-steps.js; the invitations and the page of a client in offering-central-people.js.
//
// Each step shows one thing at a time. What is typed is kept as it is typed. “I’ll do this my own way” closes the whole part
// to one line, and nothing later asks for it. When something lands in another part of Sovran Central for the first time, the
// step says where, its name in the menu is tinted until they've been there, and “Show me” goes there; a line there says what the page is for
// and leads back to the step.

import { menuDrawing, request } from './ui.js';
import { timeLabel } from './due.js';
import { loadModules, moduleOn } from './modules.js';
import { STEPS } from './offering-central-steps.js';
import { PEOPLE } from './offering-central-people.js';

export let C = null; // everything from GET /api/offering/central; null while it isn't there
let host = {}; // given by offering.js: draw, tell, typed, draft, toChoice, advisor, navigate, at, about, answers
export const useCentral = (given) => { host = { ...host, ...given }; };
const redraws = new Set(); // the boxes on other pages (a person's page)
export const alsoDraw = (fn) => { redraws.add(fn); return () => redraws.delete(fn); };
export const redraw = () => { host.draw?.(); for (const fn of redraws) fn(); ring(); };
export const V = { open: {}, show: {}, lead: null }; // what is open on the page now

// ---- Words and days ----
// The words of the steps come with the course (C.words); they are never in this public code. {1}, {2} … are filled in.
export const T = (key, ...given) => (C?.words?.[key] ?? '').replace(/\{(\d+)\}/g, (_, k) => String(given[k - 1] ?? ''));
// Nobody pays: a gift, or something else than money for somebody who hadn't decided (chosen in step 19).
export const unpaid = () => C.money === 'n' || (C.money === 'u' && val(19, 'way') === 'else');
export const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
export const today = () => dayOf(new Date());
export const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const nowAt = () => { const d = new Date(); return `${dayOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const addDays = (day, n) => { const d = new Date(`${day}T12:00`); d.setDate(d.getDate() + n); return dayOf(d); };
export const daysFrom = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 86_400_000);
const dated = (day, options) => new Date(`${day.slice(0, 10)}T12:00`).toLocaleDateString('en-US', options);
export const short = (day) => dated(day, { month: 'long', day: 'numeric' });
export const weekday = (day) => dated(day, { weekday: 'long' });
export const long = (day) => { const n = daysFrom(today(), day.slice(0, 10)); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : dated(day, { weekday: 'long', month: 'long', day: 'numeric' }); };
export const clock = (at) => timeLabel(at.slice(-5));
export const onDay = (day) => { const words = long(day); return /^(today|tomorrow|yesterday)$/.test(words) ? words : `on ${words}`; };
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const first = (s) => String(s ?? '').trim().split(/(?<=[.!?])\s|\n/)[0].replace(/[.\s]+$/, '');
export const low = (s) => (/^(I|I’.*)\b/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
export const count = (n, one, many = `${one}s`) => `${['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][n] ?? n} ${n === 1 ? one : many}`;
export const numberIn = (s) => { const m = String(s ?? '').match(/\d[\d.,]*/); if (m) return Number(m[0].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.')) || 0; const w = String(s ?? '').toLowerCase().match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve)\b/); return w ? { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 }[w[1]] : 0; };
export const said = (n) => C?.said?.[n] ?? '';
// Who the offering is for, as it goes into a sentence, without a capital and a full stop.
export const whoFor = () => { const s = first(said(6)); return s && s.length < 140 ? low(s) : ''; };

// ---- What is typed into a step's own fields ----
let dirty = {};
let timer = null;
const S = (n) => ((C.steps ??= {})[n] ??= {});
export const val = (n, key, or = '') => C?.steps?.[n]?.[key] ?? or;
export function set(n, values) { Object.assign(S(n), values); Object.assign((dirty[n] ??= {}), values); clearTimeout(timer); timer = setTimeout(flush, 500); }
let sending = Promise.resolve();
function flush() {
  clearTimeout(timer);
  const now = dirty;
  dirty = {};
  for (const [step, values] of Object.entries(now)) sending = sending.then(() => request('POST', '/api/offering/central', { op: 'keep', step, values }, { keepalive: true })).catch(() => { dirty[step] = { ...values, ...dirty[step] }; });
  return sending;
}
export const flushCentral = () => flush();
function take(state) { C = state?.open ? state : null; for (const [n, values] of Object.entries(dirty)) if (C) Object.assign(S(n), values); }
// A part that was switched on by a step (Tasks, Calendar, Boards) comes into the menu at once.
const inMenu = async () => { if (C && Object.entries(C.on).some(([id, there]) => there && !moduleOn(id))) await loadModules(); };
export async function loadCentral() { await flush(); try { take(await request('GET', '/api/offering/central')); } catch { C = null; } await inMenu(); return C; }
export async function cameTo(n) { const r = val(n, 'reminders', {}); if (C && ['look', 'day', 'calm'].some((k) => r[k] && waited(n, k) && C.tasks[r[k].task] && !C.tasks[r[k].task].done) && await act('came', { step: n })) document.dispatchEvent(new CustomEvent('tasks-changed')); }
// One thing done. → true when it worked; otherwise what went wrong is said.
export async function act(op, input = {}) {
  await flush();
  try { take(await request('POST', '/api/offering/central', { op, ...input })); } catch (err) { host.tell?.(err.message); return false; }
  await inMenu();
  if (['person', 'talk', 'remind', 'events', 'note', 'capture', 'entry', 'card', 'task', 'group', 'welcome', 'meetings'].includes(op)) document.dispatchEvent(new CustomEvent('tasks-changed'));
  return true;
}

// ---- The pieces a step is drawn from ----
export const ico = (name) => `<i class="sc-ico">${menuDrawing(name).innerHTML}</i>`;
const data = (d) => Object.entries(d).map(([k, v]) => ` data-${k}="${e(v)}"`).join('');
export const btn = (words, sc, d = {}, cls = '') => `<button type="button" class="of-btn ${cls}" data-sc="${sc}"${data(d)}>${words}</button>`;
export const go = (words, sc, d) => btn(words, sc, d, 'of-go');
export const gold = (words, sc, d = {}) => `<button type="button" class="of-btn of-adv" data-sc="${sc}"${data(d)}>${menuDrawing('assistant').outerHTML}<span>${words}</span></button>`;
export const link = (words, sc, d = {}) => `<button type="button" class="of-lk sc-lk" data-sc="${sc}"${data(d)}>${words}</button>`;
export const chip = (words, on, sc, d = {}) => `<button type="button" class="sc-chip${on ? ' is-on' : ''}" aria-pressed="${Boolean(on)}" data-sc="${sc}"${data(d)}>${on ? '✓ ' : ''}${words}</button>`;
export const chips = (...all) => `<div class="sc-chips">${all.flat().join('')}</div>`;
export const lead = (words) => `<p class="sc-lead">${words}</p>`;
export const p = (words) => `<p>${words}</p>`;
export const q = (words) => `<p class="sc-q">${words}</p>`;
export const quiet = (words) => `<p class="sc-quiet">${words}</p>`;
export const actions = (...all) => `<div class="sc-act">${all.join('')}</div>`;
export const next = (...all) => `<div class="sc-next">${all.join('')}</div>`;
export const form = (...all) => `<div class="sc-form">${all.join('')}</div>`;
export const stack = (...all) => `<div class="sc-stack">${all.join('')}</div>`;
// A field: its words are kept under step n, key k. rows: a larger one. type: text, date, time or number.
export function field(n, k, label, { ph = '', rows = 0, type = 'text', or = '', wide = false } = {}) {
  const id = `sc-${n}-${k}`.replace(/[^\w-]/g, '_');
  const value = val(n, k) === '' && !(C.steps[n] && k in C.steps[n]) ? or : val(n, k, or);
  const at = `id="${id}" data-sk="${n}|${e(k)}"${label ? '' : ` aria-label="${e(ph)}"`}`;
  const min = type === 'date' ? ` min="${addDays(today(), -60)}"` : type === 'number' ? ' min="0" inputmode="numeric"' : '';
  return `<label class="sc-lab${wide ? ' is-wide' : ''}">${label ? `<b>${label}</b>` : ''}${rows ? `<textarea ${at} rows="${rows}" maxlength="8000" placeholder="${e(ph)}">${e(value)}</textarea>` : `<input ${at} type="${type}"${min} value="${e(value)}" placeholder="${e(ph)}" maxlength="400" autocomplete="off">`}</label>`;
}
export const readField = (n, k) => { const box = document.querySelector(`[data-sk="${CSS.escape(`${n}|${k}`)}"]`); return (box ? box.value : val(n, k)).trim(); };
export const av = (name) => `<span class="sc-av" aria-hidden="true">${e(String(name).replace(/^Dr\.? /, '').charAt(0).toUpperCase())}</span>`;
export const ok = (words) => `<span class="sc-ok">${ico('check')}${words}</span>`;
export const row = (name, sub, right = '', { sc = '', d = {}, mark = av(name) } = {}) => { const inner = `${mark}<span class="sc-who"><b>${e(name)}</b><span>${sub}</span></span><span class="sc-st">${right}</span>`; return sc ? `<button type="button" class="sc-row is-button" data-sc="${sc}"${data(d)}>${inner}</button>` : `<div class="sc-row">${inner}</div>`; };
export const ringMark = (on) => `<span class="sc-ring${on ? ' is-on' : ''}" aria-hidden="true">${on ? ico('check') : ''}</span>`;
export const tick = (on, words, small, sc, d) => `<button type="button" class="sc-li" role="checkbox" aria-checked="${Boolean(on)}" data-sc="${sc}"${data(d)}>${ringMark(on)}<span><b>${words}</b>${small ? `<small>${small}</small>` : ''}</span></button>`;
export const item = (words, sc, d, name) => `<li><span>${e(words)}</span>${sc ? `<button type="button" class="sc-x" data-sc="${sc}"${data(d)} aria-label="Take “${e(name ?? words)}” away" title="Take it away">×</button>` : ''}</li>`;
export const items = (all) => (all.length ? `<ul class="sc-items">${all.join('')}</ul>` : '');
export const mic = () => `<p class="sc-mic">${ico('mic') || ''}<span>Would you rather say it? Hold down the <kbd>right Option</kbd> key and talk, and Sovran Central writes it down.</span></p>`;

// The other parts of Sovran Central, by the names in the menu. `first` is said on that page, the first time they come from a step.
export const PLACES = {
  people: { name: 'People', section: 'People', icon: 'person', href: '/people', first: 'This is <b>People</b>. Everybody you add in the Destiny Quest is here, with what they told you. You can add other people from your life here, too.' },
  calendar: { name: 'Calendar', section: 'Calendar', icon: 'calendar', href: '/calendar', first: 'This is your <b>Calendar</b>. What you plan in the Destiny Quest is here. Click on any day to add something of your own.' },
  tasks: { name: 'Tasks', section: 'Tasks', icon: 'task', href: '/tasks', first: 'These are your <b>Tasks</b>. Your reminders are here, and you can write down other things that you don’t want to forget.' },
  notes: { name: 'Notes', section: 'Notes', icon: 'notes', href: '/', first: 'These are your <b>Notes</b>. What you write in the Destiny Quest is kept here, and you can go on writing in any note.' },
  board: { name: 'Notes', section: 'Notes', icon: 'notes', href: '/boards', first: 'This is your <b>board</b>. Drag a card to move it. When you move a card into another step here, the Destiny Quest knows it, too.' },
  inbox: { name: 'Inbox', section: 'Inbox', icon: 'inbox', href: '/inbox', first: 'This is your <b>Inbox</b>. Anything that comes to mind can wait here until you know where it belongs.' },
  journal: { name: 'Journal', section: 'Journal', icon: 'journal', href: '/journal', first: 'This is your <b>Journal</b>. What you’ve just written is here, under today’s date.' },
};
export const home = (place, extra = '') => `<span class="sc-home">Kept in <b class="k-${place}">${ico(PLACES[place].icon)}${PLACES[place].name}${extra}</b></span>`;
// “It is there now”: where something went, with the way to it.
export const told = (place, words, { to = PLACES[place].href, show = 'Show me' } = {}) => `<div class="sc-told k-${place}" data-told="${place}">${ico(PLACES[place].icon)}<span>${words} ${link(show, 'go', { to, place })}</span></div>`;

// Waiting a day: a reminder, or going on now. → '' once the day has come or they went on.
export const waited = (n, key) => { const r = val(n, 'reminders', {})[key]; return Boolean(val(n, `went-${key}`, false) || (r && `${r.day}T${r.time}` <= nowAt())); };
export function wait(n, key, { question, words, days = 1, what }) {
  const r = val(n, 'reminders', {})[key];
  const on = link('I’d like to go on now', 'goOn', { n, key });
  if (r) return next(told('tasks', `Sovran Central will remind you ${onDay(r.day)} at ${clock(r.time)}. You’ll find the reminder in your <b>Tasks</b>.`), actions(on));
  return next(q(question), words ? p(words) : '', actions(go(days === 1 ? `Remind me tomorrow at ${timeLabel('09:00')}` : `Remind me in ${count(days, 'day').toLowerCase()}`, 'remind', { n, key, days, what }), on));
}

// ---- One step's part ----
export function centralView(n) {
  const s = C && STEPS[n];
  if (!s) return '';
  if (val(n, 'own', false)) return `<section class="of-box sc is-own" id="sc"><p class="sc-quiet">You’re doing this part your own way. ${link('Open it again', 'own', { n })}</p></section>`;
  const title = s.title();
  return `<section class="of-box sc" id="sc" aria-label="${e(title)}"><div class="sc-top"><h3 class="of-hd">${title}</h3>${s.home()}</div>${s.view(n)}<div class="sc-own">${s.extra?.(n) ?? ''}${link('I’ll do this my own way', 'own', { n })}</div></section>`;
}

// ---- What the buttons do ---- (each step adds its own: STEPS[n].act)
const copyOf = async (words, button) => {
  let done = false;
  try { await navigator.clipboard.writeText(words); done = true; } catch { const t = Object.assign(document.createElement('textarea'), { value: words }); document.body.append(t); t.select(); try { done = document.execCommand('copy'); } catch { /* said below */ } t.remove(); }
  const was = button.innerHTML;
  button.textContent = done ? '✓ Copied' : 'Please select the words and copy them';
  setTimeout(() => { if (button.isConnected) button.innerHTML = was; }, 2200);
};
export const putChoice = (n, words) => { host.typed?.(n, 'draft', words); set(n, { made: words }); redraw(); host.toChoice?.(); };
export const askAdvisor = (words) => host.advisor?.(words);
export const say = (words) => host.tell?.(words);
export const about = (id, words) => host.about?.(id, words);
export const tableWords = (n) => host.table?.(n) ?? [];
const DO = {
  own(d) { set(Number(d.n), { own: !val(d.n, 'own', false) }); redraw(); },
  show(d) { V.show[d.key] = !V.show[d.key]; redraw(); },
  async go(d) { if (host.at?.()) try { sessionStorage.setItem('sc.from', host.at()); } catch { /* without a way back */ } await flush(); host.navigate(d.to); },
  copy(d, b) { const box = d.from ? document.getElementById(d.from) : null; return copyOf(box ? box.value : d.words, b); },
  async remind(d) { const n = Number(d.n); await act('remind', { step: n, key: d.key, day: addDays(today(), Number(d.days)), text: d.what }); redraw(); },
  goOn(d) { set(Number(d.n), { [`went-${d.key}`]: true }); redraw(); },
  async tick(d, b) { await act('tick', { id: d.id, done: b.getAttribute('aria-checked') !== 'true' }); redraw(); },
  choose(d) { set(Number(d.n), { [d.key]: d.value }); redraw(); },
  advisor(d) { askAdvisor(d.words); },
};
export async function centralClick(button) {
  const d = { ...button.dataset };
  const fn = STEPS[host.at?.()]?.act?.[d.sc] ?? PEOPLE[d.sc] ?? DO[d.sc];
  if (!fn || button.disabled) return;
  button.disabled = true;
  try { await fn(d, button); } finally { if (button.isConnected) button.disabled = false; }
}
export const centralInput = (t) => { const at = t.dataset.sk.indexOf('|'); set(Number(t.dataset.sk.slice(0, at)), { [t.dataset.sk.slice(at + 1)]: t.value }); STEPS[host.at?.()]?.typed?.(); };
// Enter in a one-line field presses the button beside it.
export const centralKey = (event) => { if (event.key !== 'Enter' || event.isComposing || event.target.tagName !== 'INPUT') return false; event.preventDefault(); event.target.closest('.sc-form')?.querySelector('button[data-sc]')?.click(); return true; };
export const listen = (box) => {
  box.addEventListener('click', (event) => { const b = event.target.closest('[data-sc]'); if (b) centralClick(b); });
  box.addEventListener('input', (event) => { if (event.target.dataset.sk) centralInput(event.target); });
  box.addEventListener('keydown', (event) => { if (event.target.dataset.sk) centralKey(event); });
};
// After something was added, the cursor goes back into the field, so the next one can be typed at once.
export const again = (n, k) => document.querySelector(`[data-sk="${CSS.escape(`${n}|${k}`)}"]`)?.focus({ preventScroll: true });

// ---- The tint in the menu, and the line on the page they come to ----
export function ring() {
  for (const a of document.querySelectorAll('.sc-glow')) a.classList.remove('sc-glow');
  const place = [...document.querySelectorAll('[data-told]')].map((x) => x.dataset.told).find((x) => C && !C.met[x]);
  if (place) document.querySelector(`#sidebar [data-section="${PLACES[place].section}"]`)?.classList.add('sc-glow');
}
const placeOf = (path) => (/^\/boards/.test(path) ? 'board' : /^\/(people|companies)/.test(path) ? 'people' : path === '/' || path.startsWith('/notes/') ? 'notes' : Object.keys(PLACES).find((k) => path.startsWith(PLACES[k].href) && PLACES[k].href !== '/'));
let bar = null;
export async function backBar(path) {
  let n = 0;
  try { n = Number(sessionStorage.getItem('sc.from')); } catch { /* no way back then */ }
  const place = placeOf(path);
  if (!n || /^\/destiny-quest/.test(path) || !place) { bar?.remove(); bar = null; document.body.classList.remove('has-sc-back'); if (/^\/(destiny-quest|quests)/.test(path)) try { sessionStorage.removeItem('sc.from'); } catch { /* fine */ } return; }
  if (!C) await loadCentral();
  if (!C || location.pathname !== path) return;
  const firstTime = !C.met[place];
  bar?.remove();
  bar = document.createElement('div');
  bar.className = `sc-back k-${place}`;
  bar.innerHTML = `<button type="button" class="of-btn of-go">‹ Back to ${n === 99 ? 'My invitations' : `step ${n}`}</button>${firstTime ? `<span>${PLACES[place].first}</span>` : ''}`;
  bar.firstElementChild.addEventListener('click', () => document.dispatchEvent(new CustomEvent('app-navigate', { detail: n === 99 ? '/destiny-quest/invitations' : `/destiny-quest/step-${n}` })));
  document.body.append(bar);
  document.body.classList.add('has-sc-back');
  if (firstTime) act('met', { place });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
