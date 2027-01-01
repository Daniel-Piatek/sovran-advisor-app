// My invitations (/destiny-quest/invitations): everybody the student could tell about their offering, where each one is, and
// who to talk with today. And what stands on top of a person's own page in People once they have said yes: the welcome, what
// was agreed, the meetings, and what the student learned after each one. (offering-central.js has the pieces; 99 is the place
// where these two keep what is typed, as the steps do under their number.)
import { C, T, V, unpaid, val, set, act, redraw, alsoDraw, listen, loadCentral, readField, e, today, nowAt, addDays, short, weekday, long, onDay, cap, first, clock, numberIn, said, whoFor,
  btn, go, link, chip, chips, p, q, quiet, actions, next, form, stack, field, row, tick, told, say } from './offering-central.js';

const N = 99;
const event = (id) => C.events[id];
export const invited = () => (C?.people ?? []).filter((x) => x.role !== 'friend' && x.tell !== 'no' && (x.in.some((k) => [10, 13, 32, N].includes(k)) || (x.in.includes(6) && x.how)));
export const beginsInvitations = () => set(33, { started: true });
const steps = () => (C.board?.groups ?? []).filter((g) => g.kind === 'step');
const meetings = () => steps().reduce((sum, g) => sum + Number(val(22, `times-${g.id}`, 1)), 0) || 6;
const head = (words) => `<h3 class="sc-hd">${words}</h3>`;

// What they could write, by how far it has come.
function message(x) {
  const topic = val(10, 'topic');
  if (x.status === 'thinking') return T('i.1', x.name, x.again === today() ? 'today' : 'now');
  if (x.kind === 'knows') return T('i.3', x.name, whoFor() ? `for ${whoFor()}` : T('i.2'));
  if (x.heard) return T('i.4', x.name, new Date(event(x.event)?.at ?? x.heard).toLocaleDateString('en-US', { month: 'long' }), topic ? ` about ${topic}` : '');
  return T('i.5', x.name, whoFor() ? `for ${whoFor()}` : 'new');
}
const happened = () => ({ mentioned: T('i.6'), thinking: T('i.7'), yes: T('i.8'), notnow: T('i.9') });
const sub = (x) => (x.status === 'yes' ? T('i.10', short(x.yes)) : x.status === 'thinking' ? T('i.11', onDay(x.since)) : x.status === 'mentioned' ? T('i.12', onDay(x.since)) : x.heard ? T('i.14', short(event(x.event)?.at ?? x.heard), x.tell === 'yes' ? T('i.13') : '') : e(x.how));
const right = (x) => (x.status === 'thinking' && x.again ? (x.again < today() ? T('i.15') : T('i.16', onDay(x.again))) : '');

function card(x) {
  const k = (s) => `${x.id}.${s}`;
  const what = val(N, k('what'));
  const many = x.kind === 'knows';
  return `<div class="sc-open">${row(x.name, sub(x), right(x), { sc: 'who', d: { id: '' } })}${q(T('i.17'))}<textarea class="sc-message" id="sc-inv-${x.id}" rows="3" aria-label="The message">${e(message(x))}</textarea>${actions(btn('Copy the message', 'copy', { from: `sc-inv-${x.id}` }), val(33, 'note') ? link(T('i.18'), 'go', { to: `/notes/${val(33, 'note')}`, place: 'notes' }) : '')}
${next(q(x.status ? T('i.19', e(x.name)) : T('i.20')), chips(Object.entries(happened()).filter(([s]) => s === 'thinking' || (s !== x.status && !(s === 'mentioned' && x.mentioned))).map(([s, t]) => chip(s === 'thinking' ? (x.status === 'thinking' ? T('i.21') : t) : t, what === s, 'choose', { n: N, key: k('what'), value: s }))),
    what ? form(field(N, k('note'), many && what === 'mentioned' ? T('i.22') : what === 'notnow' ? T('i.23') : T('i.24'), { wide: true }), what === 'thinking' ? field(N, k('again'), T('i.25'), { type: 'date', or: addDays(today(), 4) }) : '', go('Keep this', 'happened', { id: x.id })) : '')}</div>`;
}

export function invitationsView() {
  const all = invited();
  const want = { mention: numberIn(val(31, 'mention')), talks: numberIn(val(31, 'talks')), places: numberIn(val(31, 'places')) };
  const have = { mention: all.filter((x) => x.mentioned).length, talks: all.filter((x) => x.talked).length, places: all.filter((x) => x.yes).length };
  const number = (k, words) => `<div><b>${have[k]}${want[k] ? ` <small>of ${want[k]}</small>` : ''}</b><span>${words}</span>${want[k] ? `<div class="sc-bar"><i style="width:${Math.min(100, Math.round((have[k] / want[k]) * 100))}%"></i></div>` : ''}</div>`;
  const call = val(32, 'reminders', {}).call;
  const firstOne = all.find((x) => x.id === val(32, 'first') && !x.status);
  const due = [...all.filter((x) => x.status === 'thinking' && x.again && x.again <= today()), ...(firstOne && (!call || call.day <= today()) ? [firstOne] : [])];
  const open = V.open[N] === undefined ? due[0]?.id : V.open[N];
  const line = (x) => (x.id === open ? card(x) : row(x.name, sub(x), x.status === 'yes' ? link(T('i.26'), 'go', { to: `/people/${x.id}`, place: 'people' }) : right(x), x.status === 'yes' ? {} : { sc: 'who', d: { id: x.id } }));
  const group = (title, them, none = '') => (them.length || none ? `<div>${head(title)}<div class="sc-rows">${them.map(line).join('') || quiet(none)}</div></div>` : '');
  const rest = all.filter((x) => !due.includes(x));
  const order = (a, b) => (b.tell === 'yes') - (a.tell === 'yes') || (a.kind === 'knows') - (b.kind === 'knows');
  const waitingUntil = firstOne && call && call.day > today() ? T('i.27', e(firstOne.name), onDay(call.day), clock(call.time)) : T('i.28');
  const adding = form(field(N, 'name', 'First name'), field(N, 'how', 'How do you know each other?'), btn('Add', 'addInvited'));
  return `<section class="of-panel of-one sc-page" id="of-one"><div class="of-in sc" id="sc"><div class="of-head"><h2>${T('i.38')}</h2><button type="button" class="of-btn" data-go="/step-33">${T('i.39')}</button></div>
<div class="sc-three">${number('mention', T('i.29'))}${number('talks', T('i.30'))}${number('places', T('i.31'))}</div>
${group(T('i.32'), due, waitingUntil)}
<div class="sc-cols">${group(T('i.33'), rest.filter((x) => !x.status).sort(order), all.length ? '' : T('i.34'))}${group(T('i.7'), rest.filter((x) => x.status === 'thinking'))}${group(T('i.8'), rest.filter((x) => x.status === 'yes'))}${group(T('i.35'), rest.filter((x) => x.status === 'mentioned'))}${group(T('i.9'), rest.filter((x) => x.status === 'notnow'))}</div>
${head(T('i.36'))}${V.show.new99 || !all.length ? adding : actions(link(T('i.37'), 'show', { key: 'new99' }))}</div></section>`;
}

// ---- Somebody who said yes: the top of their page in People ----
const when = () => ({ hour: [0, T('i.40')], day: [1, T('i.41')], week: [6, T('i.42')] });
const plan = () => val(28, 'welcome', []).map((x) => ({ text: x.text, day: addDays(today(), when()[x.when][0]) }));
function days(x) { // the days from step 30: every week from the first one, without the free weeks
  const begin = readField(N, `${x.id}.begin`) || val(30, 'begin') || addDays(today(), 7);
  const skip = val(30, 'skip', []);
  const many = Math.max(1, Math.min(40, numberIn(readField(N, `${x.id}.many`)) || numberIn(val(30, 'many')) || meetings()));
  const out = [];
  for (let k = 0; out.length < many && k < 80; k += 1) { const d = addDays(begin, 7 * k); if (!skip.includes(d)) out.push(d); }
  return out;
}
function clientView(x) {
  const name = e(x.name);
  const k = (s) => `${x.id}.${s}`;
  const all = (x.meetings ?? []).map((m, i) => ({ ...m, i, at: event(m.event)?.at, end: event(m.event)?.end })).filter((m) => m.at);
  const ask = all.find((m) => !m.kept && m.end <= nowAt());
  const finished = all.length && all.every((m) => m.kept);
  const box = (title, from, inner) => `<div>${head(title)}${from ? quiet(from) : ''}${inner}</div>`;
  const welcome = (x.welcome ?? []).map((id) => [id, C.tasks[id]]).filter(([, t]) => t);
  const list = welcome.length ? `<div class="sc-list">${welcome.map(([id, t]) => tick(t.done, e(t.text.replace(/ \([^)]*\)$/, '')), t.due ? cap(long(t.due)) : '', 'tick', { id })).join('')}</div>` : p(T('i.43'));
  const top = ask ? `<div class="sc-open"><p class="sc-lead">${T('i.46', ask.i + 1, name)}</p>${stack(field(N, k(`helped-${ask.i}`), T('i.44'), { rows: 2 }), field(N, k(`not-${ask.i}`), T('i.45'), { rows: 2 }))}${actions(go('Keep this', 'learned', { id: x.id, at: ask.i }))}</div>` : '';
  const words = V.show[k('asked')];
  const done = finished ? `<div class="sc-open"><p class="sc-lead">${T('i.55', name)}</p>${x.words ? p(T('i.47')) : `<p>${T('i.50', name, name)}</p><textarea class="sc-message" id="sc-end" rows="4" aria-label="The message">${T('i.51', name)}</textarea>${actions(btn('Copy the message', 'copy', { from: 'sc-end' }), link(T('i.48', name), 'show', { key: k('asked') }))}${words ? next(field(N, k('words'), T('i.49', name), { rows: 3 }), actions(go('Keep this', 'words', { id: x.id }))) : ''}`}
${next(q(T('i.52', name)), val(N, 'reminders', {})[x.id] ? p(T('i.53', name, short(val(N, 'reminders', {})[x.id].day))) : actions(btn(T('i.54'), 'later', { id: x.id })))}</div>` : '';
  const learned = all.filter((m) => m.kept);
  const meets = all.length ? `<div class="sc-dates">${all.map((m) => `<span class="${m.kept ? 'is-done' : ''}">${m.kept ? '✓ ' : ''}${short(m.at)}</span>`).join('')}</div>${p(T('i.57', all[0] ? T('i.56', weekday(all[0].at), clock(all[0].at)) : ''))}`
    : `${form(field(N, k('begin'), T('i.58'), { type: 'date', or: val(30, 'begin') || addDays(today(), 7) }), field(N, k('time'), 'At', { type: 'time', or: val(30, 'time') || '10:00' }), field(N, k('many'), T('i.59'), { type: 'number', or: String(numberIn(val(30, 'many')) || meetings()) }))}<div class="sc-dates">${days(x).map((d) => `<span>${short(d)}</span>`).join('')}</div>${actions(go(T('i.60', name), 'meetings', { id: x.id }))}`;
  return `${top}${done}<div class="sc-cols">${box(T('i.61', name), welcome.length ? T('i.62') : '', list)}${box(T('i.63'), said(19) || said(20) ? T('i.64') : '', stack(field(N, k('price'), unpaid() ? T('i.65') : T('i.66'), { or: said(19) ? first(said(19)) : '' }), field(N, k('promise'), T('i.67'), { rows: 2, or: said(20) })))}</div>
${box(all.length ? T('i.68', all.length === 1 ? 'meeting' : `${all.length} meetings`) : T('i.69'), '', meets)}${learned.length ? told('notes', T('i.70'), { to: `/notes/${val(24, 'learned')}`, show: 'Open the note' }) : ''}`;
}

// → the part for their page in People, or null while they aren't a client
export async function clientSection(id) {
  if (!(await loadCentral())) return null;
  const find = () => C?.people.find((x) => x.id === id);
  if (find()?.status !== 'yes') return null;
  const box = document.createElement('section');
  box.className = 'sc sc-client';
  const draw = () => { if (!box.isConnected && box.childElementCount) { stop(); return; } const x = find(); const at = document.activeElement?.id; box.innerHTML = x ? clientView(x) : ''; if (at && box.contains(document.getElementById(at))) document.getElementById(at).focus({ preventScroll: true }); };
  const stop = alsoDraw(draw);
  draw();
  listen(box);
  box.addEventListener('change', (event) => { if (/\.(begin|many)$/.test(event.target.dataset.sk ?? '')) draw(); });
  return box;
}
export async function invitationsLink() {
  if (!(await loadCentral()) || !(val(33, 'started') || invited().some((x) => x.status))) return null;
  const a = Object.assign(document.createElement('a'), { href: '/destiny-quest/invitations', className: 'button button-quiet sc-invitations', textContent: T('i.38') });
  return a;
}

export const PEOPLE = {
  who(d) { V.open[N] = d.id || null; redraw(); },
  async addInvited() { if (await act('person', { name: readField(N, 'name'), how: readField(N, 'how'), from: N })) set(N, { name: '', how: '' }); redraw(); },
  async happened(d) {
    const k = (s) => `${d.id}.${s}`;
    const what = val(N, k('what'));
    if (!(await act('invite', { id: d.id, status: what, note: readField(N, k('note')), again: what === 'thinking' ? readField(N, k('again')) : '' }))) return;
    if (d.id === val(32, 'first')) await act('unremind', { step: 32, key: 'call' });
    set(N, { [k('what')]: '', [k('note')]: '', [k('again')]: '' });
    V.open[N] = undefined;
    if (what === 'yes') {
      if (val(28, 'welcome', []).length) await act('welcome', { id: d.id, items: plan() });
      try { sessionStorage.setItem('sc.from', String(N)); } catch { /* without a way back */ }
      document.dispatchEvent(new CustomEvent('app-navigate', { detail: `/people/${d.id}` }));
      return;
    }
    redraw();
  },
  async meetings(d) { const x = C.people.find((y) => y.id === d.id); const time = readField(N, `${d.id}.time`) || val(30, 'time') || '10:00'; await act('meetings', { id: d.id, list: days(x).map((day) => ({ day, time, minutes: 90 })) }); redraw(); },
  async learned(d) { await act('learned', { id: d.id, at: Number(d.at), helped: readField(N, `${d.id}.helped-${d.at}`), not: readField(N, `${d.id}.not-${d.at}`) }); redraw(); },
  async words(d) { const words = readField(N, `${d.id}.words`); if (!words) { say(T('i.71')); return; } const x = C.people.find((y) => y.id === d.id); await act('change', { id: d.id, values: { words } }); await act('note', { step: 11, title: T('i.72'), add: `**${x.name}, ${short(today())}**\n> ${words.replace(/\n+/g, '\n> ')}\n` }); redraw(); },
  async later(d) { const x = C.people.find((y) => y.id === d.id); await act('remind', { step: N, key: d.id, day: addDays(today(), 60), text: T('i.73', x.name) }); redraw(); },
};
