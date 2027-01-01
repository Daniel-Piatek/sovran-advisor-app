// Who an email goes to (the To, Cc and Bcc of public/mail-window.js, 2026-12-27). Each person, and each group, is one small chip.
// Type a few letters of a name, of an address or of a group; or paste a whole line of addresses, as Gmail gives it.

import { el, icon, request } from './ui.js';

const ADDRESS = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

// "Ana Ruiz" <ana@example.com>, tom@example.com; …  → [{ name, email }]. Words that are no address are left out.
const PERSON = /(?:"([^"]*)"|([^<>,;\n"]*))\s*<\s*([^<>\s]+@[^<>\s]+)\s*>|([^\s<>,;"']+@[^\s<>,;"']+)/g;
export function peopleIn(text) {
  const found = [];
  for (const [, quoted, plain, inside, alone] of String(text ?? '').matchAll(PERSON)) {
    const email = (inside ?? alone).toLowerCase();
    if (ADDRESS.test(email)) found.push({ name: (quoted ?? plain ?? '').trim(), email });
  }
  return found;
}

// book: { people: [{ name, email }], groups: [{ id, name, people }] }, shared by the three lines and the group's own box.
// value: what a draft or a reply starts with: addresses and group:<id>s.
export function peopleLine({ label, value = [], book, onChange = () => {}, onGroup = () => {}, onEnter = () => {} }) {
  let chips = [];
  let found = [];
  let at = 0;
  const nameOf = (email) => book.people.find((p) => p.email.toLowerCase() === email)?.name ?? '';
  const input = el('input', { class: 'l-input', 'aria-label': label, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', role: 'combobox', 'aria-expanded': 'false' });
  const place = el('div', { class: 'l-people' }, input);
  const finder = el('ul', { class: 'l-find', role: 'listbox', 'aria-label': 'People and groups', hidden: true });
  const node = el('div', { class: 'l-line' }, el('span', { class: 'l-label', 'aria-hidden': 'true' }, label), place, finder);
  const key = (c) => c.group ?? c.email;

  function chipOf(c) {
    const group = c.group ? book.groups.find((g) => g.id === c.group) : null;
    const words = c.group ? group?.name ?? 'A group that is gone' : c.name || nameOf(c.email) || c.email;
    return el('span', { class: 'l-chip', 'data-to': c.group ? `group:${c.group}` : c.email, title: c.group ? '' : c.email },
      group ? el('button', { type: 'button', class: 'l-chip-name', title: 'See who is in it', onclick: () => onGroup(group) }, words, el('small', {}, `${group.people.length} ${group.people.length === 1 ? 'person' : 'people'}`)) : el('span', { class: 'l-chip-name' }, words),
      el('button', { type: 'button', class: 'l-chip-out', 'aria-label': `Take ${words} out`, onclick: () => { chips = chips.filter((x) => x !== c); draw(); onChange(); input.focus(); } }, icon('close')));
  }
  function draw() { place.replaceChildren(...chips.map(chipOf), input); input.placeholder = chips.length || label !== 'To' ? '' : 'A name, an address or a group'; }
  function add(list) {
    const have = new Set(chips.map(key));
    for (const c of list) if (!have.has(key(c))) { chips.push(c); have.add(key(c)); }
    input.value = '';
    look();
    draw();
    onChange();
  }
  // What stands typed becomes a chip when it is an address (Enter, a comma, a space, or going on to the next line).
  const take = () => { const people = peopleIn(input.value); if (!people.length) return false; add(people); return true; };
  const pick = (f) => add([f.group ? { group: f.group } : { name: f.name, email: f.email.toLowerCase() }]);

  function look() {
    const words = input.value.trim().toLowerCase();
    const have = new Set(chips.map(key));
    const all = words ? [...book.groups.map((g) => ({ group: g.id, name: g.name, under: `Group · ${g.people.length} people` })), ...book.people.map((p) => ({ ...p, under: [p.email, p.label, p.main ? 'Main' : ''].filter(Boolean).join(' · ') }))] : [];
    const starts = (f) => (f.name.toLowerCase().startsWith(words) ? 0 : 1);
    found = all.filter((f) => !have.has(f.group ?? f.email.toLowerCase()) && `${f.name} ${f.email ?? ''}`.toLowerCase().includes(words)).sort((a, b) => starts(a) - starts(b)).slice(0, 6);
    if (found.some((f) => f.email?.toLowerCase() === words)) found = []; // the whole address stands there: nothing left to offer
    at = 0;
    drawFound();
  }
  function drawFound() {
    finder.hidden = !found.length;
    input.setAttribute('aria-expanded', String(Boolean(found.length)));
    finder.replaceChildren(...found.map((f, i) => el('li', {
      role: 'option', 'aria-selected': String(i === at), 'data-email': f.email ?? '', onmousedown: (event) => { event.preventDefault(); pick(f); input.focus(); },
    }, el('b', {}, f.name || f.email), el('small', {}, f.under))));
  }

  input.addEventListener('input', () => { if (/[,;\s]$/.test(input.value) && ADDRESS.test(input.value.replace(/[,;\s]+$/, ''))) take(); else { look(); onChange(); } });
  input.addEventListener('paste', (event) => {
    const people = peopleIn(event.clipboardData?.getData('text/plain'));
    if (!people.length) return;
    event.preventDefault();
    add(people);
  });
  input.addEventListener('blur', () => { take(); found = []; drawFound(); });
  input.addEventListener('keydown', (event) => {
    if (found.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); at = (at + (event.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length; drawFound(); } else if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey && !event.metaKey && !event.ctrlKey && input.value.trim()) {
      if (!peopleIn(input.value).length && !found.length) { if (event.key === 'Enter') event.preventDefault(); return; }
      event.preventDefault();
      if (found.length) pick(found[at]); else take();
    } else if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) { event.preventDefault(); onEnter(); } else if (event.key === 'Escape' && found.length) { event.preventDefault(); event.stopPropagation(); found = []; drawFound(); } else if (event.key === 'Backspace' && !input.value && chips.length) { chips.pop(); draw(); onChange(); }
  });
  place.addEventListener('mousedown', (event) => { if (event.target === place) { event.preventDefault(); input.focus(); } });

  chips = value.filter(Boolean).map((v) => (/^group:/i.test(v) ? { group: v.slice(6) } : { name: '', email: String(v).toLowerCase() }));
  draw();
  return {
    node,
    // As sent: addresses and groups, and what is still being typed, so nothing you wrote is dropped without a word.
    value: () => [...chips.map((c) => (c.group ? `group:${c.group}` : c.email)), input.value.trim()].filter(Boolean).join(', '),
    // Said in words: "SQ01", "Ana Ruiz and Tom".
    words: () => { const all = chips.map((c) => (c.group ? book.groups.find((g) => g.id === c.group)?.name ?? 'a group' : c.name || nameOf(c.email) || c.email)); return all.length > 3 ? `${all.slice(0, 2).join(', ')} and ${all.length - 2} more` : all.join(', '); },
    people: () => chips.flatMap((c) => (c.group ? book.groups.find((g) => g.id === c.group)?.people ?? [] : [{ name: c.name || nameOf(c.email), email: c.email }])),
    groups: () => chips.filter((c) => c.group).length,
    become: (list) => { chips = list; draw(); onChange(); },
    redraw: draw,
    focus: () => input.focus(),
    isEmpty: () => !chips.length && !input.value.trim(),
  };
}

// The box of one group: its name, its people, and one more. Every change is kept at once.
export function groupBox(group, { book, onChange = () => {}, onClose = () => {} }) {
  const problem = el('p', { class: 'capture-problem', role: 'alert' });
  const change = async (input) => {
    try { Object.assign(group, await request('PATCH', `/api/mail/groups/${group.id}`, input)); problem.textContent = ''; onChange(); draw(); } catch (err) { problem.textContent = err.message; }
  };
  const name = el('input', { class: 'l-group-name', 'aria-label': 'Name of the group', value: group.name, onchange: () => change({ name: name.value }) });
  const people = el('ul', { class: 'l-group-people', 'aria-label': `People in ${group.name}` });
  const more = el('input', { class: 'l-group-add', 'aria-label': 'Add to the group', placeholder: 'Add an address, or paste several', autocomplete: 'off', spellcheck: 'false' });
  const addThem = (list) => { if (!list.length) return; more.value = ''; change({ people: [...group.people, ...list] }); };
  more.addEventListener('paste', (event) => { const list = peopleIn(event.clipboardData?.getData('text/plain')); if (list.length) { event.preventDefault(); addThem(list); } });
  more.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); addThem(peopleIn(more.value)); } });
  const box = el('div', { class: 'l-group', role: 'group', 'aria-label': `The group ${group.name}` },
    el('div', { class: 'l-group-head' }, name, el('button', { type: 'button', class: 'l-icon', 'aria-label': 'Close the group', onclick: onClose }, icon('close'))),
    people, more, problem,
    el('button', { type: 'button', class: 'l-word', onclick: async () => {
      try { await request('DELETE', `/api/mail/groups/${group.id}`); book.groups = book.groups.filter((g) => g.id !== group.id); onChange(group.people); onClose(); } catch (err) { problem.textContent = err.message; }
    } }, 'Let the group go'));
  box.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); } });
  // Someone whose group address is not the main one on their contact page (schema 91): you choose which is used.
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
  function draw() {
    people.replaceChildren(...group.people.map((p) => {
      const words = p.name || book.people.find((x) => x.email.toLowerCase() === p.email)?.name || '';
      const differs = p.keep && p.main && p.main !== p.email;
      return el('li', { class: differs ? 'l-group-differs' : null }, el('span', {}, words || p.email), words ? el('small', {}, p.email) : null,
        el('button', { type: 'button', class: 'l-icon', 'aria-label': `Take ${words || p.email} out of the group`, onclick: () => change({ people: group.people.filter((x) => x !== p) }) }, icon('close')),
        differs ? el('div', { class: 'l-group-choose' },
          el('span', {}, `Their main address is ${p.main}`),
          el('button', { type: 'button', class: 'l-word', onclick: () => useMain(p) }, 'Use their main'),
          el('button', { type: 'button', class: 'l-word', onclick: () => makeMain(p) }, 'Make this their main')) : null);
    }));
  }
  draw();
  return box;
}
