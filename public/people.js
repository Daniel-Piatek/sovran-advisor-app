// People and companies (pkm/2):
//   /people             everyone, by name (n adds a person)
//   /companies          every company
//   /people/:id         a person: card, details, your notes about them, what mentions them
//   /companies/:id      a company: card, website, notes, its people, what mentions it
// A person is told from a company by shape: initials in a circle, or in a square.

import { tagRow, tagFilter } from './tags.js';
import { createEditor, catchPageDrops, showTaskAt } from './editor.js';
import { advisorChatsSection } from './chat-folders.js';
import { api, el, icon, request, makeSaver, undoBar, linkedFromSection } from './ui.js';
import { createTimeline } from './timeline.js';
import { mailRow } from './mail.js';
import { logLine } from './log-line.js';
import { cadenceChip, reconnectSection } from './cadence.js';
import { openImport } from './import.js';
import { duplicatesSection } from './merge.js';
import { moduleOn } from './modules.js';
import { app, screen, navigate, onLeave, setFlash, takeFlash } from './shell.js';
import { clientSection, invitationsLink } from './offering-central-people.js';
import { groupRows, makeGroup, groupsOf } from './people-groups.js';

export const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? '').join('') || '?';

// The person card's face: initials in a circle (a person) or a square (a company).
export function face(kind, name, size = 'small') {
  return el('span', { class: `face face-${kind} face-${size}`, 'aria-hidden': 'true' }, kind === 'company' ? (name.trim()[0] ?? '?').toUpperCase() : initials(name));
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---- The lists ----

// Mail with them (Mail 10): the conversations with this person or company, and the day you were last in touch.
function mailSection(kind, id, item) {
  const place = el('div', { class: 'mail-threads', role: 'list', 'aria-label': `Mail with ${item.name}` });
  const chip = el('span', { class: 'last-touch-chip', role: 'status' });
  const dayWord = (iso) => { const d = new Date(iso); const t = new Date(); const days = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86_400_000); return days === 0 ? 'today' : days === 1 ? 'yesterday' : days < 30 ? `${days} days ago` : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); };
  request('GET', `/api/mail/with?${new URLSearchParams({ kind, id })}`).then(({ threads, last_in_touch: last }) => {
    // Last in touch: the newer of your mail and, for a person, what you logged.
    const logged = item.last_in_touch ? new Date(`${item.last_in_touch}T12:00`).toISOString() : null;
    const newest = [last, logged].filter(Boolean).sort().pop();
    if (newest) chip.textContent = `Last in touch: ${dayWord(newest)}`;
    place.replaceChildren(...(threads.length ? threads.map((t) => el('a', { class: 'mail-with-link', href: `/mail?thread=${t.id}` }, mailRow(t))) : [el('p', { class: 'empty' }, `No mail with ${item.name} yet.`)]));
  }).catch(() => { place.replaceChildren(el('p', { class: 'empty' }, "Their mail couldn't be loaded.")); });
  return el('section', { class: 'contact-mail', 'aria-label': `Mail with ${item.name}` }, el('h2', { class: 'contact-heading' }, `Mail with ${item.name}`, ' ', chip), place);
}

// kind: person, company, or group (your email groups, 2027-01-02: each group's page writes to it in Gmail).
export async function showPeople(kind = 'person') {
  const isPeople = kind === 'person';
  const isGroups = kind === 'group';
  const words = { person: ['People', 'people', 'New person', '/people'], company: ['Companies', 'companies', 'New company', '/companies'], group: ['Groups', 'groups', 'New group', '/people/groups'] }[kind];
  document.title = words[0];
  let items = [];
  let query = new URLSearchParams(location.search).get('q') ?? '';

  const list = el('div', { class: 'people-list' });
  // The Tags button (module tags): only the people (or companies) that carry every tag picked.
  let tagged = null;
  const byTag = isGroups ? null : tagFilter(kind, async () => { tagged = await byTag.ids().catch(() => null); load(); });
  const search = el('input', {
    type: 'search', class: 'search-input', placeholder: `Search ${words[1]}`,
    'aria-label': `Search ${words[1]}`, autocomplete: 'off',
    oninput: () => { query = search.value; load(); },
  });
  search.value = query;
  const tabs = el('div', { class: 'journal-filters', role: 'group', 'aria-label': 'Show' },
    el('a', { class: 'chip', href: '/people', 'aria-pressed': String(isPeople) }, 'People'),
    el('a', { class: 'chip', href: '/companies', 'aria-pressed': String(kind === 'company') }, 'Companies'),
    el('a', { class: 'chip', href: '/people/groups', 'aria-pressed': String(isGroups) }, 'Groups'));

  // Adding: a name, then Enter; the new page opens.
  const adding = el('div', { class: 'people-adding' });
  function startAdding() {
    const name = el('input', {
      class: 'search-input', placeholder: isPeople ? 'Name, e.g. Lena Fischer' : isGroups ? 'Name, e.g. SQ02' : 'Name, e.g. Nordlicht Studio',
      'aria-label': isPeople ? 'New person’s name' : isGroups ? 'New group’s name' : 'New company’s name', maxlength: 200,
      onkeydown: async (event) => {
        if (event.key === 'Escape') { adding.replaceChildren(); return; }
        if (event.key !== 'Enter' || !name.value.trim()) return;
        try {
          if (isGroups) { const made = await makeGroup(name.value); await navigate(`/people/groups/${made.id}`); return; }
          const made = isPeople ? await api.createPerson({ name: name.value }) : await api.createCompany({ name: name.value });
          await navigate(isPeople ? `/people/${made.id}` : `/companies/${made.id}`);
        } catch (err) {
          message.textContent = err.message;
        }
      },
    });
    const message = el('span', { class: 'journal-tools-message', role: 'alert' });
    adding.replaceChildren(el('label', { class: 'search' }, icon('plus'), name),
      el('span', { class: 'capture-hint' }, 'Enter adds · Esc cancels'), message);
    name.focus();
  }
  const newButton = el('button', { type: 'button', class: 'button button-primary page-add', onclick: startAdding },
    icon('plus'), words[2]);

  // n adds one, while not typing somewhere.
  const onKey = (event) => {
    if (event.key !== 'n' || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.closest?.('input, textarea, [contenteditable="true"], dialog')) return;
    event.preventDefault();
    startAdding();
  };
  document.addEventListener('keydown', onKey);
  onLeave(() => document.removeEventListener('keydown', onKey));

  const deleted = takeFlash();
  app.className = 'page page-wide people-page';
  // With People in depth on, the people who are due come first: Reconnect.
  const reconnectPlace = el('div', {});
  const duplicatesPlace = el('div', {});
  const invitedPlace = el('div', {});
  if (isPeople) invitationsLink().then((link) => { if (link) invitedPlace.replaceChildren(link); }, () => {});
  if (isPeople && moduleOn('people-plus')) {
    reconnectSection().then((section) => reconnectPlace.replaceChildren(section));
    duplicatesSection({ onChanged: () => { load(); reconnectSection().then((section) => reconnectPlace.replaceChildren(section)); } }).then((section) => duplicatesPlace.replaceChildren(section));
  }
  screen.replaceChildren(
    el('header', { class: 'top-bar' },
      el('h1', { class: 'top-bar-title' }, words[0]),
      newButton,
      el('label', { class: 'search' }, icon('search'), search),
      ...(isPeople && moduleOn('people-plus') ? [el('button', { type: 'button', class: 'button', onclick: () => openImport({ onDone: () => navigate('/people', { replace: true }) }) }, 'Import')] : [])),
    tabs,
    invitedPlace,
    ...(byTag ? [byTag.element] : []),
    adding,
    duplicatesPlace,
    reconnectPlace,
    ...(isPeople && moduleOn('people-plus') ? [el('h2', { class: 'contact-heading' }, 'Everyone')] : []),
    list,
    ...(deleted && (deleted.kind === 'person' || deleted.kind === 'company')
      ? [undoBar(`“${deleted.name}” deleted.`, async () => {
        await (deleted.kind === 'person' ? api.restorePerson(deleted.id) : api.restoreCompany(deleted.id));
        await load();
      })]
      : []),
    ...(deleted?.kind === 'group' && isGroups
      ? [undoBar(`“${deleted.name}” deleted.`, async () => { await request('POST', `/api/mail/groups/${deleted.id}/restore`); await load(); })]
      : []),
  );

  let run = 0;
  async function load() {
    const mine = ++run;
    const keep = [...(query.trim() ? [`q=${encodeURIComponent(query)}`] : []), ...(byTag?.picked().length ? [`tags=${byTag.picked().join(',')}`] : [])];
    history.replaceState(null, '', `${words[3]}${keep.length ? `?${keep.join('&')}` : ''}`);
    if (isGroups) {
      try { const rows = await groupRows(query); if (mine === run) list.replaceChildren(...rows); } catch { list.replaceChildren(el('p', { class: 'empty' }, "These couldn't be loaded. Is the app still running?")); }
      return;
    }
    try {
      const found = isPeople ? await api.listPeople(query) : await api.listCompanies(query);
      if (mine !== run) return;
      items = tagged ? found.filter((item) => tagged.has(item.id)) : found;
    } catch {
      list.replaceChildren(el('p', { class: 'empty' }, "These couldn't be loaded. Is the app still running?"));
      return;
    }
    if (!items.length) {
      list.replaceChildren(el('p', { class: 'empty' }, tagged ? (isPeople ? 'Nobody has these tags.' : 'No company has these tags.') : query.trim()
        ? `Nobody matches “${query.trim()}”.`
        : isPeople ? 'No people yet. Press n or New person to add someone.' : 'No companies yet. Press n or New company to add one.'));
      return;
    }
    list.replaceChildren(...items.map((item) => el('a', {
      class: 'person-row', href: isPeople ? `/people/${item.id}` : `/companies/${item.id}`,
    },
    face(kind, item.name),
    el('span', { class: 'person-row-text' },
      el('span', { class: 'person-row-name' }, item.name),
      el('span', { class: 'person-row-sub' }, isPeople
        ? [item.role, item.company_name].filter(Boolean).join(' · ') || 'No company'
        : plural(item.people_count, 'person', 'people'))),
    el('span', { class: 'person-row-count' }, item.mention_count ? plural(item.mention_count, 'mention', 'mentions') : ''))));
  }
  if (byTag?.picked().length) tagged = await byTag.ids().catch(() => null);
  await load();
}

// ---- One person, or one company ----

// A labelled field of the details, saved as you type. Several-line fields take one
// email or phone number per line.
function field(label, value, onInput, { lines = false, placeholder = '' } = {}) {
  const input = el(lines ? 'textarea' : 'input', {
    class: lines ? 'detail-input detail-lines' : 'detail-input', 'aria-label': label, placeholder,
    rows: lines ? 2 : false, oninput: () => onInput(input.value),
  });
  input.value = value;
  return [el('label', { class: 'detail-label' }, label), input];
}

// The email groups they are in (People › Groups): a line only when they are in one; each name opens the group.
function groupsLine(item) {
  const label = el('span', { class: 'detail-label', hidden: true }, 'Groups');
  const place = el('div', { class: 'group-links', hidden: true });
  request('GET', '/api/mail/groups').then((groups) => {
    const mine = groupsOf(groups, item.id);
    if (!mine.length) return;
    place.replaceChildren(...mine.flatMap((g, i) => [...(i ? [', '] : []), el('a', { href: `/people/groups/${g.id}` }, g.name)]));
    label.hidden = place.hidden = false;
  }).catch(() => {});
  return [label, place];
}

// Emails (schema 91, 2027-01-01, D's answer to question 140): one address on each line, each with a label you may give it.
// With two or more, the first is marked Main: group emails and calendar invitations use it. Make main moves another to the top.
const EMAIL_LABELS = ['Work', 'Personal', 'School', 'Other'];
const AN_ADDRESS = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
function emailsField(item, saver) {
  let labels = {};
  try { labels = JSON.parse(item.email_labels || '{}'); } catch { labels = {}; }
  let rows = String(item.emails ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((email) => ({ email, label: labels[email.toLowerCase()] ?? '' }));
  const list = el('div', { class: 'email-list' });
  const save = () => {
    const kept = rows.filter((r) => r.email.trim());
    const emails = kept.map((r) => r.email.trim()).join('\n');
    const map = Object.fromEntries(kept.filter((r) => r.label).map((r) => [r.email.trim().toLowerCase(), r.label]));
    item.emails = emails;
    item.email_labels = JSON.stringify(map);
    saver.change('emails', emails);
    saver.change('email_labels', item.email_labels);
  };
  const add = el('input', { class: 'detail-input email-add', 'aria-label': 'Add an address', placeholder: rows.length ? 'Add another address' : 'name@example.com', autocomplete: 'off', spellcheck: 'false' });
  const takeNew = () => {
    const email = add.value.trim().replace(/[,;]+$/, '');
    if (!AN_ADDRESS.test(email) || rows.some((r) => r.email.toLowerCase() === email.toLowerCase())) return false;
    rows.push({ email, label: '' });
    add.value = '';
    save();
    draw();
    return true;
  };
  add.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); if (takeNew()) add.focus(); } });
  add.addEventListener('blur', takeNew);
  function rowOf(r, i) {
    const address = el('input', { class: 'detail-input email-address', 'aria-label': i === 0 && rows.length > 1 ? 'Main address' : 'Address', autocomplete: 'off', spellcheck: 'false' });
    address.value = r.email;
    address.addEventListener('input', () => { r.email = address.value; save(); });
    address.addEventListener('blur', () => { if (!r.email.trim()) { rows = rows.filter((x) => x !== r); draw(); } });
    const label = el('select', { class: 'email-label', 'aria-label': `Label for ${r.email}`, onchange: () => { r.label = label.value; save(); } },
      el('option', { value: '' }, 'No label'),
      ...[...new Set([...EMAIL_LABELS, ...(r.label ? [r.label] : [])])].map((l) => el('option', { value: l, selected: l === r.label }, l)));
    const main = rows.length < 2 ? null : i === 0
      ? el('span', { class: 'email-main' }, 'Main')
      : el('button', { type: 'button', class: 'email-make-main', onclick: () => { rows = [r, ...rows.filter((x) => x !== r)]; save(); draw(); } }, 'Make main');
    const out = el('button', { type: 'button', class: 'icon-button email-out', 'aria-label': `Take ${r.email} away`, title: 'Take away', onclick: () => { rows = rows.filter((x) => x !== r); save(); draw(); } }, icon('close'));
    return el('div', { class: 'email-row' }, address, label, main ?? el('span', { class: 'email-main-place' }), out);
  }
  function draw() {
    list.replaceChildren(...rows.map(rowOf), add);
    add.placeholder = rows.length ? 'Add another address' : 'name@example.com';
  }
  draw();
  return [el('label', { class: 'detail-label' }, 'Emails'), list];
}

// The Client code field (client-codes.js): saved when it is a whole code or empty (on Enter or leaving the field); a code
// another person has is refused with a line under it. Older codes are listed under it, read only.
function clientCodeField(item) {
  const note = el('span', { class: 'capture-hint', 'aria-live': 'polite' });
  const older = item.older_codes?.length ? el('span', { class: 'capture-hint' }, `Older: ${item.older_codes.join(', ')}`) : null;
  const input = el('input', {
    class: 'detail-input', 'aria-label': 'Client code', placeholder: 'client- and 12 letters or numbers', autocomplete: 'off', spellcheck: 'false',
    onkeydown: (event) => { if (event.key === 'Enter') { event.preventDefault(); save(); } },
    onblur: () => save(),
  });
  input.value = item.client_code ?? '';
  async function save() {
    const code = input.value.trim();
    if (code === (item.client_code ?? '')) { note.textContent = ''; return; }
    if (code && !/^client-[A-Za-z0-9]{12}$/.test(code)) { note.textContent = 'A client code is client- and 12 letters or numbers.'; return; }
    try {
      const saved = await api.updatePerson(item.id, { client_code: code });
      item.client_code = saved.client_code;
      note.textContent = 'Saved';
    } catch (err) { note.textContent = err.message; }
  }
  // Beside the code, from the Sovran Machine's list (never typed): Decodes? yes or no, In force since, and Current? (run
  // under the most current instructions), a box that is ticked for yes and stays empty while the list does not say.
  const cell = (label, ...value) => el('div', { class: 'client-cell' }, el('span', { class: 'client-cell-label' }, label), ...value);
  const has = Boolean(item.client_code);
  const current = el('input', { type: 'checkbox', disabled: true, 'aria-label': 'Current?', checked: item.decodes_current === 1,
    title: item.decodes_current === null || !has ? 'The Sovran Machine does not say yet.' : item.decodes_current ? 'Run under the most current instructions.' : 'Not run under the most current instructions.' });
  return [el('span', { class: 'detail-label' }, 'Client'), el('div', { class: 'client-line' },
    cell('Client code', el('div', { class: 'client-code' }, input, note, ...(older ? [older] : []))),
    cell('Decodes?', el('span', { class: 'client-cell-value', 'data-field': 'decodes' }, !has ? '—' : item.decodes_since ? 'Yes' : 'No')),
    cell('In force since', el('span', { class: 'client-cell-value', 'data-field': 'since' }, item.decodes_since ? shortDay(item.decodes_since) : '—')),
    cell('Current?', current))];
}

// 2026-12-15 as 15 Dec 2026.
const shortDay = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export async function showContact(kind, id) {
  const isPerson = kind === 'person';
  const listHref = isPerson ? '/people' : '/companies';
  const status = el('span', { class: 'save-status', role: 'status' });
  const actions = el('div', { class: 'note-bar-actions' }, status);
  app.className = 'page';
  screen.replaceChildren(el('header', { class: 'note-bar' },
    el('a', { class: 'back-link', href: listHref, 'aria-label': isPerson ? 'Back to People' : 'Back to Companies' },
      icon('back'), isPerson ? 'People' : 'Companies'),
    actions));

  let item;
  try {
    item = isPerson ? await api.getPerson(id) : await api.getCompany(id);
  } catch (err) {
    document.title = isPerson ? 'People' : 'Companies';
    screen.append(el('p', { class: 'empty' }, err.status === 404
      ? `This ${isPerson ? 'person' : 'company'} doesn't exist, or was deleted. Recently deleted can bring them back.`
      : "This page couldn't be loaded. Is the app still running?"));
    return;
  }
  document.title = item.name;

  // Their tags (module tags): under the name. A #word in their notes puts one on too.
  const tagsRow = tagRow(kind, id);
  const saver = makeSaver((changes, options) => (isPerson ? api.updatePerson(id, changes, options) : api.updateCompany(id, changes, options)), { status, onSaved: (saved) => { if ('body' in saved) void tagsRow.refresh(); } });

  const deleteButton = el('button', {
    type: 'button', class: 'button button-quiet',
    onclick: async () => {
      deleteButton.disabled = true;
      try {
        if (!(await saver.settled())) throw new Error('not saved');
        setFlash({ kind, ...(await (isPerson ? api.deletePerson(id) : api.deleteCompany(id))) });
        await navigate(listHref);
      } catch {
        deleteButton.disabled = false;
        status.textContent = "Couldn't delete. Is the app still running?";
      }
    },
  }, icon('trash'), 'Delete');
  actions.append(deleteButton);

  // The person card: face, name (to type in), and who they are.
  const bigFace = face(kind, item.name, 'large');
  const name = el('input', {
    class: 'contact-name', 'aria-label': 'Name', value: item.name, maxlength: 200,
    oninput: () => {
      if (!name.value.trim()) return; // a name is needed: an empty one is not saved
      bigFace.textContent = isPerson ? initials(name.value) : name.value.trim()[0].toUpperCase();
      document.title = name.value;
      saver.change('name', name.value);
    },
  });
  name.value = item.name;
  const sub = el('p', { class: 'contact-sub' });
  const drawSub = () => {
    const companyName = companies.find((c) => c.id === item.company_id)?.name ?? item.company_name;
    sub.replaceChildren(...(isPerson
      ? [item.role, item.company_id && companyName ? el('a', { href: `/companies/${item.company_id}` }, companyName) : null]
        .filter(Boolean).flatMap((part, i) => (i ? [' · ', part] : [part]))
      : [plural(item.people.length, 'person', 'people')]));
  };

  // The details.
  let companies = [];
  const details = el('div', { class: 'contact-details' });
  if (isPerson) {
    try { companies = await api.listCompanies(''); } catch { companies = []; }
    const pick = el('select', {
      class: 'detail-input', 'aria-label': 'Company',
      onchange: () => {
        if (pick.value === '__new__') { askCompanyName(); return; }
        item.company_id = pick.value || null;
        saver.change('company_id', item.company_id);
        drawSub();
      },
    },
    el('option', { value: '' }, 'No company'),
    ...companies.map((c) => el('option', { value: c.id, selected: c.id === item.company_id }, c.name)),
    el('option', { value: '__new__' }, 'New company…'));
    // New company…: its name in a small field under the choice; Enter adds it.
    const newCompany = el('div', { class: 'detail-new' });
    const askCompanyName = () => {
      const input = el('input', {
        class: 'detail-input', 'aria-label': 'New company’s name', placeholder: 'Name of the new company',
        onkeydown: async (event) => {
          if (event.key === 'Escape') { newCompany.replaceChildren(); pick.value = item.company_id ?? ''; return; }
          if (event.key !== 'Enter' || !input.value.trim()) return;
          event.preventDefault();
          const made = await api.createCompany({ name: input.value });
          companies = [...companies, made];
          pick.insertBefore(el('option', { value: made.id }, made.name), pick.lastChild);
          pick.value = made.id;
          newCompany.replaceChildren();
          item.company_id = made.id;
          saver.change('company_id', made.id);
          drawSub();
        },
      });
      newCompany.replaceChildren(input, el('span', { class: 'capture-hint' }, 'Enter adds · Esc cancels'));
      input.focus();
    };
    details.append(
      el('label', { class: 'detail-label' }, 'Company'), el('div', {}, pick, newCompany),
      ...field('Role', item.role, (v) => { item.role = v; saver.change('role', v); drawSub(); }),
      ...emailsField(item, saver),
      ...groupsLine(item),
      ...field('Phones', item.phones, (v) => saver.change('phones', v), { lines: true, placeholder: 'one per line' }),
      ...field('How we met', item.how_met, (v) => saver.change('how_met', v), { lines: true }),
    );
  } else {
    details.append(...field('Website', item.website, (v) => saver.change('website', v), { placeholder: 'https://…' }));
  }
  drawSub();

  // Your notes about them, with formatting, links and mentions like any note.
  const notesPlace = el('div', { class: 'note-body-place' });
  const editor = createEditor(notesPlace, item.body, {
    onChange: (markdown) => saver.change('body', markdown),
    onFileProblem: (message) => { status.textContent = message; },
    label: 'Notes about them',
    placeholderText: isPerson ? 'What you know about them' : 'What you know about this company',
  });
  const stopDrops = catchPageDrops(editor);
  onLeave(async () => { tagsRow.close(); await saver.close(); stopDrops(); editor.destroy(); });

  // People in depth: how often you want to be in touch, under their name.
  const rhythm = isPerson && moduleOn('people-plus') ? cadenceChip(item) : null;

  // The page as it is: the details, their notes and where they are mentioned. With People in
  // depth on, a Timeline tab sits beside it: the stream for them alone.
  const pagePart = el('div', { class: 'contact-page' },
    details,
    el('h2', { class: 'contact-heading' }, 'Notes'),
    notesPlace,
    ...(isPerson ? [] : [
      el('h2', { class: 'contact-heading' }, 'People here'),
      item.people.length
        ? el('div', { class: 'people-list' }, ...item.people.map((person) => el('a', { class: 'person-row', href: `/people/${person.id}` },
          face('person', person.name), el('span', { class: 'person-row-text' },
            el('span', { class: 'person-row-name' }, person.name), el('span', { class: 'person-row-sub' }, person.role || '')))))
        : el('p', { class: 'empty' }, 'Nobody yet. A person’s page can put them here.'),
    ]),
    ...(moduleOn('mail') ? [mailSection(kind, id, item)] : []),
    advisorChatsSection(kind, id),
    linkedFromSection(kind, id, { without: 'event', title: 'Mentioned in', none: `Nothing mentions ${isPerson ? 'them' : 'it'} yet. Type ${isPerson ? '@' : '@@'} and the name in a note or journal entry.` }),
    ...(isPerson && moduleOn('calendar-plus') ? [linkedFromSection(kind, id, { only: 'event', title: `Events with ${item.name.split(' ')[0]}`, none: `No events with ${item.name.split(' ')[0]} yet. Press ⌘K in the Calendar and type, for example, “lunch with ${item.name.split(' ')[0]} thu 12:30 1h”.` })] : []),
  );
  const tabsPart = [];
  if (moduleOn('people-plus')) {
    const view = createTimeline({ about: { kind, id }, kinds: ['note', 'entry', 'task', 'interaction'] });
    const log = logLine({ about: { kind, id }, name: item.name, onLogged: () => { view.load(); if (rhythm) api.getPerson(id).then((fresh) => rhythm.refresh(fresh)).catch(() => {}); } });
    const timelinePart = el('div', { class: 'contact-timeline', role: 'tabpanel', 'aria-label': 'Timeline', hidden: true },
      log.element,
      el('label', { class: 'search contact-timeline-search' }, icon('search'), view.search), view.body);
    const tabButtons = [['page', 'Page'], ['timeline', 'Timeline']].map(([key, label]) => el('button', {
      type: 'button', class: 'tab', role: 'tab', 'aria-selected': 'false', onclick: () => choose(key, { remember: true }),
    }, label));
    let loadedTimeline = false;
    const choose = (key, { remember = false } = {}) => {
      tabButtons.forEach((b, i) => b.setAttribute('aria-selected', String(i === (key === 'page' ? 0 : 1))));
      pagePart.hidden = key !== 'page';
      timelinePart.hidden = key !== 'timeline';
      // The address keeps the tab the person chose (other parts of it, like ?task=, are left alone).
      if (remember) {
        const next = new URLSearchParams(location.search);
        if (key === 'timeline') next.set('tab', 'timeline'); else next.delete('tab');
        history.replaceState(null, '', `${location.pathname}${next.size ? `?${next}` : ''}`);
      }
      if (key === 'timeline' && !loadedTimeline) { loadedTimeline = true; view.load(); }
    };
    tabsPart.push(el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Page or Timeline' }, ...tabButtons), timelinePart);
    choose(new URLSearchParams(location.search).get('tab') === 'timeline' ? 'timeline' : 'page');
  }
  // Somebody who said yes to the student's offering (Destiny Quest): their welcome, what was agreed and the meetings.
  const clientPlace = el('div', {});
  if (isPerson) clientSection(id).then((section) => { if (section) clientPlace.replaceChildren(section); }, () => {});
  screen.append(
    el('div', { class: 'contact-card' }, bigFace, el('div', { class: 'contact-card-text' }, name, sub, ...(rhythm ? [rhythm.element] : []), tagsRow.element)),
    clientPlace,
    ...tabsPart.slice(0, 1),
    pagePart,
    ...tabsPart.slice(1),
  );
  showTaskAt(editor);
}
