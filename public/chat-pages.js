// [[ in Sovran Advisor's box (D, 14 Dec 2026; chat-pages.js on the server): typing [[ opens a
// list above the box that narrows with every letter. First the pages whose name fits ("In the
// name"), then notes and journal entries with the words inside them ("In the words", with a
// few words around the match), and last "Ask Sovran Advisor to find it", which puts
// [[find: what you typed]] in the question so it searches by meaning itself.
// Picking a page writes [[Its name]] in the box; the ids of the pages picked go with the
// question, so Sovran Advisor reads exactly that page.

import { el, icon, request } from './ui.js';

const TRIGGER = /\[\[([^\]\n]{0,80})$/;
const LOOK_AFTER_MS = 80;
const KIND_WORDS = { note: 'note', entry: 'journal entry', person: 'person', company: 'company', life: 'My Life' };

const face = (item) => {
  const words = item.title.trim().split(/\s+/);
  if (item.kind === 'life') return icon(item.life_kind ?? 'life');
  if (item.kind === 'person') return words.slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
  if (item.kind === 'company') return (words[0]?.[0] ?? '?').toUpperCase();
  if (item.kind === 'entry') return '31';
  return '▭';
};

// Makes `input` (a textarea) take [[. Returns { pages(), clear(), close() }.
export function pageField(input) {
  let chosen = []; // { id, title }
  let rows = []; // what the list shows: { head } or an item
  let items = []; // the rows that can be picked, in order
  let index = 0;
  let open = null; // { at, query }
  let dismissed = null; // where the [[ stands that Escape closed: it stays closed until a new [[ is typed
  let timer = null;
  let inflight = Promise.resolve();
  let run = 0;
  const box = el('div', { class: 'slash-menu link-menu chat-pages-menu', role: 'listbox', 'aria-label': 'Your pages', hidden: true });
  box.addEventListener('mousedown', (event) => event.preventDefault());

  function hide() {
    open = null;
    clearTimeout(timer);
    timer = null;
    box.hidden = true;
    rows = [];
    items = [];
  }

  // Above the box, since the box sits at the foot of the chat; below it when there is no room above.
  function place() {
    if (box.parentElement !== document.body) document.body.append(box);
    const at = input.getBoundingClientRect();
    const left = Math.max(8, Math.min(at.left, document.documentElement.clientWidth - box.offsetWidth - 8));
    const above = at.top - box.offsetHeight - 4;
    box.style.left = `${left + window.scrollX}px`;
    box.style.top = `${(above >= 8 ? above : at.bottom + 4) + window.scrollY}px`;
  }

  function paint() {
    box.replaceChildren();
    if (!rows.length) {
      box.append(el('div', { class: 'slash-menu-empty' }, 'Type to find a note, an entry or a person'));
      return;
    }
    for (const row of rows) {
      if (row.head) { box.append(el('div', { class: 'chat-pages-head' }, row.head)); continue; }
      const i = items.indexOf(row);
      const node = row.kind === 'find'
        ? el('div', { class: 'slash-menu-item chat-pages-find', role: 'option', 'aria-selected': String(i === index) },
          el('span', { class: 'slash-menu-icon', 'aria-hidden': 'true' }, icon('assistant')),
          el('span', { class: 'slash-menu-label' }, 'Ask Sovran Advisor to find it'),
          el('span', { class: 'slash-menu-later' }, 'by meaning'))
        : el('div', { class: 'slash-menu-item', role: 'option', 'aria-selected': String(i === index) },
          el('span', { class: `slash-menu-icon link-menu-${row.kind}`, 'aria-hidden': 'true' }, face(row)),
          el('span', { class: 'slash-menu-label' }, row.title,
            ...(row.piece ? [el('span', { class: 'chat-pages-piece' }, row.piece)] : [])),
          el('span', { class: 'slash-menu-later' }, KIND_WORDS[row.kind] ?? ''));
      node.addEventListener('mousemove', () => { if (index !== i) { index = i; paint(); } });
      node.addEventListener('click', () => choose(row));
      box.append(node);
    }
  }

  async function look(query) {
    const mine = ++run;
    let found = { titles: [], bodies: [] };
    try { found = await request('GET', `/api/links/chat?q=${encodeURIComponent(query)}`); } catch { /* nothing to show */ }
    if (mine !== run || !open) return;
    const typed = query.trim();
    const find = typed ? [{ kind: 'find' }] : [];
    rows = [
      ...(found.titles.length ? [{ head: typed ? 'In the name' : 'Recent notes' }, ...found.titles] : []),
      ...(found.bodies.length ? [{ head: 'In the words' }, ...found.bodies] : []),
      ...(typed && !found.titles.length && !found.bodies.length ? [{ head: 'No page has these words' }] : []),
      ...find,
    ];
    items = rows.filter((row) => !row.head);
    index = 0;
    box.hidden = false;
    paint();
    place();
  }

  function watch() {
    const before = input.value.slice(0, input.selectionStart ?? input.value.length);
    const match = TRIGGER.exec(before);
    if (!match) { dismissed = null; hide(); return; }
    const next = { at: before.length - match[0].length, query: match[1] };
    if (next.at === dismissed) return;
    if (open && open.at === next.at && open.query === next.query) return;
    open = next;
    clearTimeout(timer);
    if (!rows.length) { box.hidden = false; paint(); place(); }
    timer = setTimeout(() => { timer = null; inflight = look(next.query); }, LOOK_AFTER_MS);
  }

  // What was typed last, found: Enter right after typing waits for it, never takes a stale row.
  async function settled() {
    if (timer) { clearTimeout(timer); timer = null; inflight = look(open.query); }
    await inflight;
  }

  function choose(item = items[index]) {
    if (!open || !item) { hide(); return; }
    const { at, query } = open;
    const end = input.selectionStart ?? input.value.length;
    const words = item.kind === 'find' ? `[[find: ${query.trim()}]]` : `[[${item.title}]]`;
    const tail = input.value.slice(end).replace(/^\]\]/, '');
    input.value = `${input.value.slice(0, at)}${words}${tail.startsWith(' ') ? '' : ' '}${tail}`;
    const caret = at + words.length + 1;
    input.setSelectionRange(caret, caret);
    if (item.kind !== 'find' && !chosen.some((c) => c.id === item.id)) chosen = [...chosen, { id: item.id, title: item.title }];
    hide();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  }

  // With the list open, the arrows, Enter, Tab and Escape are the list's, so Enter doesn't send.
  input.addEventListener('keydown', (event) => {
    if (!open || box.hidden) return;
    const take = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!items.length) return;
      take();
      index = (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      paint();
      box.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      take();
      const asked = open;
      settled().then(() => { if (open === asked) { if (items.length) choose(); else hide(); } });
    } else if (event.key === 'Escape') { take(); dismissed = open.at; hide(); }
  }, true);
  input.addEventListener('input', watch);
  input.addEventListener('click', watch);
  input.addEventListener('keyup', (event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') watch(); });
  input.addEventListener('blur', () => setTimeout(hide, 100));
  window.addEventListener('resize', () => { if (!box.hidden) place(); });

  return {
    // The ids of the pages picked whose [[name]] is still in the box.
    pages: () => chosen.filter((c) => input.value.includes(`[[${c.title}]]`)).map((c) => c.id),
    clear() { chosen = []; hide(); },
    close: hide,
    menu: box,
  };
}
