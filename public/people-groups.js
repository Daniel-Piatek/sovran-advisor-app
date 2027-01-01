// Email groups on the People page (2027-01-01, D: "can we also have the groups show up on the people page?"). A group is the
// same one Mail uses (mail-groups.js, /api/mail/groups): the list under People › Groups, and one group's own page, where you
// name it, add people by name or address, take them out, and choose an address where the group's is not their main one.
// Everyone in a group who is in People gets group emails at their main address (schema 101).

import { el, icon, request } from './ui.js';
import { app, screen, navigate, setFlash } from './shell.js';
import { face } from './people.js';
import { peopleIn } from './mail-people.js';
import { moduleOn } from './modules.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const groupFace = (size = 'small') => el('span', { class: `face face-group face-${size}`, 'aria-hidden': 'true' }, icon('group'));

// The groups someone is in, for the line on their page.
export const groupsOf = (groups, personId) => groups.filter((g) => g.people.some((p) => p.person_id === personId));

// The list, under the tabs of the People page. Returns what showPeople draws.
export async function groupRows(query) {
  const groups = await request('GET', '/api/mail/groups');
  const words = query.trim().toLowerCase();
  const found = words ? groups.filter((g) => g.name.toLowerCase().includes(words) || g.people.some((p) => `${p.name} ${p.email}`.toLowerCase().includes(words))) : groups;
  if (!found.length) return [el('p', { class: 'empty' }, words ? `No group matches “${query.trim()}”.` : 'No groups yet. Press New group to make one, or keep the people of an email as a group in Mail.')];
  return found.map((g) => el('a', { class: 'person-row', href: `/people/groups/${g.id}` },
    groupFace(),
    el('span', { class: 'person-row-text' },
      el('span', { class: 'person-row-name' }, g.name),
      el('span', { class: 'person-row-sub' }, plural(g.people.length, 'person', 'people'))),
    el('span', { class: 'person-row-count' }, '')));
}

export const makeGroup = (name) => request('POST', '/api/mail/groups', { name, people: [], empty: true });

// One group's page.
export async function showGroup(id) {
  const status = el('span', { class: 'save-status', role: 'status' });
  const actions = el('div', { class: 'note-bar-actions' }, status);
  app.className = 'page';
  screen.replaceChildren(el('header', { class: 'note-bar' },
    el('a', { class: 'back-link', href: '/people/groups', 'aria-label': 'Back to Groups' }, icon('back'), 'Groups'),
    actions));

  let group;
  let people = [];
  try {
    [group, people] = await Promise.all([
      request('GET', '/api/mail/groups').then((all) => all.find((g) => g.id === id)),
      request('GET', '/api/people').catch(() => []),
    ]);
  } catch {
    screen.append(el('p', { class: 'empty' }, "This page couldn't be loaded. Is the app still running?"));
    return;
  }
  if (!group) {
    document.title = 'Groups';
    screen.append(el('p', { class: 'empty' }, "This group doesn't exist, or was deleted."));
    return;
  }
  document.title = group.name;

  const problem = el('p', { class: 'capture-problem', role: 'alert' });
  const change = async (input) => {
    try {
      Object.assign(group, await request('PATCH', `/api/mail/groups/${group.id}`, input));
      problem.textContent = '';
      status.textContent = 'Saved';
      draw();
    } catch (err) { problem.textContent = err.message; }
  };

  const deleteButton = el('button', { type: 'button', class: 'button button-quiet', onclick: async () => {
    try { await request('DELETE', `/api/mail/groups/${group.id}`); setFlash({ kind: 'group', id: group.id, name: group.name }); await navigate('/people/groups'); } catch (err) { problem.textContent = err.message; }
  } }, icon('trash'), 'Delete');
  actions.append(deleteButton);

  const name = el('input', { class: 'contact-name', 'aria-label': 'Name of the group', maxlength: 80 });
  name.value = group.name;
  name.addEventListener('change', () => { if (name.value.trim()) change({ name: name.value }); });
  name.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); name.blur(); } });
  const sub = el('p', { class: 'contact-sub' });

  // Add: a person's name (offered as you type) or an address; a line of addresses pasted from an email works too.
  const offers = el('datalist', { id: 'group-people-offers' });
  offers.replaceChildren(...people.flatMap((p) => String(p.emails ?? '').split(/[,;\s]+/).filter((e) => e.includes('@')).slice(0, 1).map((email) => el('option', { value: `${p.name} <${email}>` }))));
  const add = el('input', { class: 'detail-input group-add', 'aria-label': 'Add someone', placeholder: 'Add someone: a name or an address', list: 'group-people-offers', autocomplete: 'off', spellcheck: 'false' });
  const addThem = (list) => { if (!list.length) return false; add.value = ''; change({ people: [...group.people, ...list] }); return true; };
  add.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); if (!addThem(peopleIn(add.value))) problem.textContent = 'Pick a name from the list, or type an address.'; } });
  add.addEventListener('paste', (event) => { const list = peopleIn(event.clipboardData?.getData('text/plain')); if (list.length > 1) { event.preventDefault(); addThem(list); } });
  add.addEventListener('change', () => { if (/<[^>]+@[^>]+>$/.test(add.value)) addThem(peopleIn(add.value)); }); // a name picked from the list

  const useMain = (p) => change({ people: group.people.map((x) => (x === p ? { ...x, keep: false } : x)) });
  const makeMain = async (p) => {
    try {
      const person = await request('GET', `/api/people/${p.person_id}`);
      const lines = String(person.emails ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const at = lines.findIndex((l) => l.toLowerCase() === p.email);
      await request('PATCH', `/api/people/${p.person_id}`, { emails: (at < 0 ? [p.email, ...lines] : [lines[at], ...lines.filter((_, i) => i !== at)]).join('\n') });
      await useMain(p);
    } catch (err) { problem.textContent = err.message; }
  };

  const list = el('div', { class: 'people-list group-people-list' });
  function draw() {
    sub.textContent = plural(group.people.length, 'person', 'people');
    list.replaceChildren(...(group.people.length ? group.people.map((p) => {
      const who = p.name || p.email;
      const differs = p.keep && p.main && p.main !== p.email;
      const row = el('div', { class: 'person-row group-member' },
        face('person', who),
        el('span', { class: 'person-row-text' },
          p.person_id ? el('a', { class: 'person-row-name', href: `/people/${p.person_id}` }, who) : el('span', { class: 'person-row-name' }, who),
          el('span', { class: 'person-row-sub' }, p.name ? p.email : p.person_id ? '' : 'Not in People')),
        el('button', { type: 'button', class: 'email-out', 'aria-label': `Take ${who} out of the group`, title: 'Take out', onclick: () => change({ people: group.people.filter((x) => x !== p) }) }, icon('close')));
      return differs ? el('div', { class: 'group-member-wrap' }, row, el('div', { class: 'group-choose' },
        el('span', {}, `Their main address is ${p.main}`),
        el('button', { type: 'button', class: 'email-make-main', onclick: () => useMain(p) }, 'Use their main'),
        el('button', { type: 'button', class: 'email-make-main', onclick: () => makeMain(p) }, 'Make this their main'))) : row;
    }) : [el('p', { class: 'empty' }, 'Nobody in it yet. Add someone below.')]));
  }
  draw();

  // What happened with the group as a whole: mail written to it, and what carries a tag of its name. A mail to one person
  // in it stays on that person's page.
  const mailsPlace = el('div', { class: 'people-list group-history' });
  const taggedHead = el('h2', { class: 'contact-heading' }, `Tagged ${group.name}`);
  const taggedPlace = el('div', { class: 'people-list group-history' });
  // Without Mail in the app (Sovran Central, 2027-01-02, D's answer to question 178): the email is written in your own Gmail
  // or mail app, filled in from here with everyone's address in Bcc, and listed below. You send it there.
  const writeBox = moduleOn('mail') ? null : writeInGmail(() => group, () => loadHistory());
  const mailRow = (m) => {
    const inner = [el('span', { class: 'group-when' }, dayOf(m.at)), el('span', { class: 'person-row-name' }, m.subject || '(no subject)')];
    if (m.via) { // written in Gmail or a mail app: × takes it off when it was not sent after all
      return el('div', { class: 'person-row' }, icon('mail'), ...inner, el('span', { class: 'person-row-sub' }, m.via === 'gmail' ? 'Gmail' : 'Mail app'),
        el('button', { type: 'button', class: 'email-out', 'aria-label': `Not sent: take “${m.subject || 'no subject'}” off`, title: 'Not sent? Take it off',
          onclick: async () => { await request('DELETE', `/api/mail/groups/${group.id}/writes/${m.id}`); loadHistory(); } }, icon('close')));
    }
    if (m.state !== 'sent') inner.push(el('span', { class: 'person-row-sub' }, 'Waiting to go'));
    return m.thread_id ? el('a', { class: 'person-row', href: `/mail?thread=${m.thread_id}` }, icon('mail'), ...inner) : el('div', { class: 'person-row' }, icon('mail'), ...inner);
  };
  const loadHistory = () => request('GET', `/api/mail/groups/${group.id}/history`).then((h) => {
    mailsPlace.replaceChildren(...(h.mails.length ? h.mails.map(mailRow) : [el('p', { class: 'empty' }, 'No emails to the group yet.')]));
    taggedPlace.replaceChildren(...(h.tagged.length ? h.tagged.map((t) => el('a', { class: 'person-row', href: t.path },
      el('span', { class: 'group-of' }, t.label), el('span', { class: 'person-row-name' }, t.title || 'Untitled'))) : [el('p', { class: 'empty' }, `Give a note, a journal entry or a task the tag ${group.name}, and it shows here.`)]));
  }).catch(() => mailsPlace.replaceChildren(el('p', { class: 'empty' }, "The group's history couldn't be loaded.")));
  loadHistory();

  screen.append(
    el('div', { class: 'contact-card' }, groupFace('large'), el('div', { class: 'contact-card-text' }, name, sub)),
    el('h2', { class: 'contact-heading' }, 'People in the group'),
    el('p', { class: 'capture-hint' }, 'Group emails go to each person’s main address.'),
    list,
    el('div', { class: 'group-add-row' }, icon('plus'), add, offers),
    problem,
    el('h2', { class: 'contact-heading' }, 'Emails to the group'),
    ...(writeBox ? [writeBox] : []),
    mailsPlace,
    taggedHead,
    taggedPlace,
  );
  name.addEventListener('change', () => { taggedHead.textContent = `Tagged ${name.value.trim() || group.name}`; });
}

// 2027-01-01 as "1 Jan 2027".
const dayOf = (at) => (at ? new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// "Write in Gmail": a subject (it names the email on this page), then Gmail opens in a new tab with everyone in Bcc, so nobody
// sees the others' addresses. "Your mail app" does the same in the computer's own mail app. The page opens first, inside the
// click, so the browser lets it through; the note that it was written follows.
function writeInGmail(currentGroup, onWritten) {
  const subject = el('input', { class: 'detail-input group-subject', 'aria-label': 'Subject of the email', placeholder: 'Subject', maxlength: 300 });
  const problem = el('p', { class: 'capture-problem', role: 'alert', hidden: true });
  const open = (via) => {
    const group = currentGroup();
    const addresses = [...new Set(group.people.map((p) => p.email).filter(Boolean))];
    problem.hidden = Boolean(addresses.length);
    if (!addresses.length) { problem.textContent = 'Add someone to the group first.'; return; }
    const words = subject.value.trim();
    const url = via === 'gmail'
      ? `https://mail.google.com/mail/?${new URLSearchParams({ view: 'cm', fs: '1', bcc: addresses.join(','), su: words })}`
      : `mailto:?${new URLSearchParams({ bcc: addresses.join(','), subject: words }).toString().replace(/\+/g, '%20')}`;
    if (via === 'gmail') window.open(url, '_blank', 'noopener'); else location.href = url;
    request('POST', `/api/mail/groups/${group.id}/writes`, { subject: words, via }).then(() => { subject.value = ''; onWritten(); }).catch(() => {});
  };
  return el('div', { class: 'group-write' },
    el('div', { class: 'group-write-row' }, subject,
      el('button', { type: 'button', class: 'button', onclick: () => open('gmail') }, icon('mail'), 'Write in Gmail'),
      el('button', { type: 'button', class: 'email-make-main', onclick: () => open('mail-app') }, 'Your mail app')),
    el('p', { class: 'capture-hint' }, 'Everyone gets it in Bcc. You send it from there.'),
    problem);
}
