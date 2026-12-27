// What stands above an email (2026-12-27, the owner: it must not take the room, at any size). One line: From, who; To, who; when.
// The person behind an address is a link to their page, with their role and company; a stranger who wrote can be added to People.

import { el, icon, shortDate, clockTime } from './ui.js';
import { rowDay } from './mail.js';

const lower = (v) => String(v ?? '').toLowerCase();

export function whenLine(iso) {
  if (!iso) return '';
  const today = new Date(iso).toDateString() === new Date().toDateString();
  return `${today ? 'Today' : rowDay(iso)}, ${clockTime(iso)}`;
}

// One person. card: what People knows of the address, { person, company } (mail-people.js).
export function mailPerson(a, card, { strong = false, onAdd = null } = {}) {
  const name = card?.person?.name || a.name || a.email;
  const more = card?.person ? card.person.role : strong && name !== a.email ? a.email : '';
  return el('span', { class: 'mail-person', 'data-email': lower(a.email), title: a.email },
    card?.person ? el('a', { class: 'mail-person-card', href: `/people/${card.person.id}` }, el(strong ? 'strong' : 'span', {}, name), more ? el('small', {}, more) : null)
      : el('span', { class: 'mail-person-card' }, el(strong ? 'strong' : 'span', {}, name), more ? el('small', {}, more) : null),
    card?.company ? el('a', { class: 'mail-company-card', href: `/companies/${card.company.id}` }, card.company.name) : null,
    onAdd && !card?.person ? el('button', { type: 'button', class: 'mail-tool mail-add', 'aria-label': `Add ${a.name || a.email} to People`, title: 'Add to People (⇧P)', onclick: onAdd }, icon('plus')) : null);
}

// Which of the people on an email is you: an address of yours, or else the only one it went to (it did arrive here).
export function yours(m, me) {
  const all = [...m.to, ...m.cc].map((a) => lower(a.email));
  const known = all.filter((e) => me.has(e));
  return new Set(known.length ? known : !me.has(lower(m.from.email)) && all.length === 1 ? all : []);
}

export function messageHead(m, { people = [], me = new Set(), onAdd = null, tools = [] } = {}) {
  const cardOf = (a) => people.find((c) => c.email === lower(a.email));
  const mine = yours(m, me);
  const one = (a) => (mine.has(lower(a.email)) ? el('span', { class: 'mail-you', title: a.email }, m.to.length + m.cc.length === 1 ? `you, at ${a.email}` : 'you') : mailPerson(a, cardOf(a)));
  const line = (label, all) => (all.length ? [el('span', { class: 'mail-to' }, el('span', { class: 'mail-label' }, label), ...all.slice(0, 12).flatMap((a, i) => [i ? ', ' : '', one(a)]), all.length > 12 ? ` and ${all.length - 12} more` : '')] : []);
  const fromMe = me.has(lower(m.from.email));
  return el('header', { class: 'mail-message-head' },
    el('span', { class: 'mail-from' }, el('span', { class: 'mail-label' }, 'From'), fromMe ? el('strong', { title: m.from.email }, m.from.name || 'you') : mailPerson(m.from, cardOf(m.from), { strong: true, onAdd: onAdd && (() => onAdd(cardOf(m.from) ?? { email: lower(m.from.email), name: m.from.name })) })),
    el('span', { class: 'mail-message-to' }, ...line('To', m.to), ...line('Cc', m.cc)),
    el('span', { class: 'mail-message-when', title: m.sent_at ? `${shortDate(m.sent_at)} ${clockTime(m.sent_at)}` : '' }, whenLine(m.sent_at)),
    ...tools);
}
