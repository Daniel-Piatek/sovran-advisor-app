// The Notes page (2026-12-26, the owner's design: "Scrolling is just not a thing"; "ok, I like these. Let's do it").
//   /                       as it opens: the pinned notes, then a box for each tag with its newest three, "No tag yet" last
//   /?tags=<id>[,<id>]      the notes of a tag at the left with their dates, one of them open, large, at the right
//   /?q=words               what was found, each with the sentence the words are in; /?list=pinned|none|all the other lists
//   /notes/:id[?the same]   that note, beside the list it was opened from (or its first tag's)
// The small round arrow between them closes the list, so only the note is there (kept in this browser). Where there is no
// room for both (a phone, a narrow window) the list and the note take turns.
// The note itself, with its editor, is drawn by notes-screens.js (drawNote).

import { api, request, el, icon, titleOf, undoBar, dateOf } from './ui.js';
import { plainText } from './editor.js';
import { app, screen, navigate, onLeave, takeFlash, focusAsk } from './shell.js';
import { addDivider } from './col-divider.js';
import { entryRow } from './journal.js';
import { moduleOn } from './modules.js';
import { loadTags, tagNamed, tagsOn, tagMenu, forgetTags } from './tags.js';

const SEARCH_AFTER_MS = 120;
const OPEN_AFTER_MS = 350; // the first note found opens once the typing rests
const FIRST_LINES = 15; // more behind "Show … more"
const FIRST_TAGS = 11; // boxes on the page as it opens
const FIRST_PINS = 6;
const wide = matchMedia('(min-width: 1000px)');

const LIST_KEY = 'notes.list';
const listClosed = () => { try { return localStorage.getItem(LIST_KEY) === 'closed'; } catch { return false; } };
const keepListClosed = (closed) => { try { localStorage.setItem(LIST_KEY, closed ? 'closed' : 'open'); } catch { /* not kept: fine */ } };

const many = (n) => `${n} ${n === 1 ? 'note' : 'notes'}`;
const shortDay = (iso) => {
  const day = new Date(iso);
  return day.toLocaleDateString(undefined, day.getFullYear() === new Date().getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', year: 'numeric' });
};

// ---- Which list, and its address ----

function listInAddress() {
  const params = new URLSearchParams(location.search);
  const tags = tagsOn() ? (params.get('tags') ?? '').split(',').filter((t) => /^[0-9a-f-]{36}$/.test(t)) : [];
  const q = params.get('q') ?? '';
  const only = ['pinned', 'none', 'all'].includes(params.get('list')) ? params.get('list') : null;
  return tags.length || q.trim() || only ? { tags, q, only } : null;
}
export function listAddress({ tags = [], q = '', only = null } = {}) {
  const parts = [...(q.trim() ? [`q=${encodeURIComponent(q)}`] : []), ...(tags.length ? [`tags=${tags.join(',')}`] : []), ...(only ? [`list=${only}`] : [])];
  return parts.length ? `?${parts.join('&')}` : '';
}
const tagList = (id) => ({ tags: [id], q: '', only: null });
const onlyList = (only) => ({ tags: [], q: '', only });

// ---- The page as it opens ----

function newNoteButton(problem) {
  const button = el('button', {
    type: 'button', class: 'button button-primary page-add',
    onclick: async () => {
      button.disabled = true;
      try {
        const note = await api.createNote();
        await navigate(`/notes/${note.id}`);
      } catch {
        button.disabled = false;
        problem("The note couldn't be made. Is the app still running?");
      }
    },
  }, icon('plus'), 'New note');
  return button;
}

const searchBox = (attributes) => {
  const input = el('input', { type: 'search', class: 'search-input', 'aria-label': 'Search notes', autocomplete: 'off', spellcheck: 'false', ...attributes });
  return { input, element: el('label', { class: 'search' }, icon('search'), input) };
};

let typing = false; // the first letters were typed on the opening page: the list's own box goes on with them

async function showOverview() {
  document.title = 'Notes';
  app.className = 'page page-wide notes-page notes-home';
  const content = el('div', { class: 'notes-all' });
  const search = searchBox({ placeholder: 'Search notes', oninput: (event) => {
    if (event.isComposing || !search.input.value.trim()) return;
    typing = true;
    void navigate(`/${listAddress({ q: search.input.value })}`);
  }, oncompositionend: () => search.input.dispatchEvent(new Event('input')) });
  const link = (name, href) => el('a', { class: 'notes-link', href }, name);
  screen.replaceChildren(
    el('header', { class: 'top-bar notes-top' },
      el('h1', { class: 'top-bar-title' }, 'Notes'),
      newNoteButton((words) => content.prepend(el('p', { class: 'empty' }, words))),
      ...(moduleOn('writing') && moduleOn('boards') ? [link('Boards', '/boards')] : []),
      ...(tagsOn() ? [link('Tags', '/tags')] : []),
      search.element),
    content,
    undoDelete(() => draw()),
  );

  let allTags = false;
  let allPins = false;
  async function draw() {
    let page;
    try { page = await request('GET', '/api/notes/overview'); } catch {
      content.replaceChildren(el('p', { class: 'empty' }, "Your notes couldn't be loaded. Is the app still running?"));
      return;
    }
    search.input.placeholder = `Search ${many(page.total)}`;
    if (!page.total) { content.replaceChildren(el('p', { class: 'empty' }, 'No notes yet.')); return; }
    const line = (note, list) => el('a', { class: `notes-title${note.title.trim() ? '' : ' untitled'}`, href: `/notes/${note.id}${listAddress(list)}`, 'data-note-id': note.id }, titleOf(note));
    const box = (name, count, notes, list, more = {}) => el('section', { class: 'notes-box', ...more },
      el('a', { class: 'notes-box-head', href: `/${listAddress(list)}` }, el('h2', {}, name), el('small', {}, String(count))),
      ...notes.map((note) => line(note, list)));
    const paint = () => {
      const tags = allTags || page.tags.length <= FIRST_TAGS + 1 ? page.tags : page.tags.slice(0, FIRST_TAGS);
      const pins = allPins ? page.pinned : page.pinned.slice(0, FIRST_PINS);
      const more = (words, open) => el('button', { type: 'button', class: 'notes-more', onclick: () => { open(); paint(); } }, words);
      const plain = !page.tags.length; // no tags: one wide box with the newest titles in columns
      content.replaceChildren(
        ...(pins.length ? [el('section', { class: 'notes-pins', 'aria-label': 'Pinned' },
          el('h2', {}, icon('pin'), 'Pinned'),
          el('div', {}, ...pins.map((note) => line(note, onlyList('pinned'))),
            ...(pins.length < page.pinned.length ? [more(`Show ${page.pinned.length - pins.length} more`, () => { allPins = true; })] : [])))] : []),
        el('div', { class: 'notes-boxes' },
          ...tags.map((tag) => box(tag.name, tag.count, tag.newest, tagList(tag.id), { 'data-tag-id': tag.id })),
          ...(page.untagged.count ? [box(plain ? 'All notes' : 'No tag yet', page.untagged.count, page.untagged.newest, onlyList(plain ? 'all' : 'none'), { class: `notes-box${plain ? ' is-wide' : ''}` })] : [])),
        el('p', { class: 'notes-foot' },
          ...(tags.length < page.tags.length ? [more(`Show ${page.tags.length - tags.length} more tags`, () => { allTags = true; })] : []),
          ...(plain ? [] : [link('All notes, newest first', `/${listAddress(onlyList('all'))}`)])),
      );
    };
    paint();
  }
  await draw();
}

// After a delete: "… deleted. Undo" brings the note straight back.
function undoDelete(redraw) {
  const deleted = takeFlash();
  if (deleted?.kind !== 'note') return '';
  return undoBar(`“${titleOf(deleted)}” deleted.`, async () => { await api.restoreNote(deleted.id); await redraw(); });
}

// ---- The list at the left ----

// The words around what was found; the server marks them with two control characters (FOUND in notes.js).
function foundWords(text) {
  return plainText(text ?? '').replace(/\s+/g, ' ').trim().split('\u0001').flatMap((piece, i) => {
    if (!i) return [piece];
    const [hit, ...rest] = piece.split('\u0002');
    return [el('mark', {}, hit), rest.join('')];
  });
}

let kept = null; // the list last shown: it stays as it is, scrolled where it was, while you go from note to note in it

function makeList(first) {
  let list = first;
  let notes = [];
  let entries = [];
  let current = null;
  let names = '';
  let shown = FIRST_LINES;
  let run = 0;
  let timer = null;
  let changed = () => {}; // the page this list stands on now: told when another list is looked for
  const back = el('a', { class: 'notes-back', href: '/' });
  const heading = el('h1', { class: 'notes-name' });
  const count = el('small', {});
  const head = el('header', { class: 'notes-head' }, heading, el('span', { class: 'notes-head-end' }, count));
  const search = searchBox({
    oninput: () => { clearTimeout(timer); timer = setTimeout(() => look(search.input.value), SEARCH_AFTER_MS); },
    onkeydown: (event) => { if (event.key === 'Escape' && search.input.value) { event.preventDefault(); search.input.value = ''; clearTimeout(timer); void look(''); } },
  });
  const lines = el('div', { class: 'notes-lines' });

  // Choosing many notes to tag at once (2026-12-29, D: "assign the same tag to a bunch of notes at the same time"). Select
  // turns the lines into tick boxes (Shift-click ticks a run of them); Tag these puts one tag on every ticked note, Take a
  // tag off takes one off them, each with Undo. Done (or Escape) goes back to opening notes.
  let choosing = false;
  const chosen = new Set();
  let lastTicked = null;
  const selectButton = el('button', { type: 'button', class: 'notes-select-toggle', onclick: () => setChoosing(!choosing) }, 'Select');
  const tagButton = el('button', { type: 'button', class: 'button notes-select-tag', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' }, icon('tag'), 'Tag these');
  const offButton = el('button', { type: 'button', class: 'button button-quiet notes-select-off', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' }, 'Take a tag off');
  const allButton = el('button', { type: 'button', class: 'notes-select-all' });
  const said = el('div', { class: 'notes-select-said', role: 'status' });
  const bar = el('div', { class: 'notes-select-bar', hidden: true }, el('div', { class: 'notes-select-actions' }, tagButton, offButton), allButton, said);
  let menu = null;
  const closeMenu = () => { menu?.close({ focus: false }); menu = null; };
  function setChoosing(on) {
    choosing = on;
    chosen.clear();
    lastTicked = null;
    closeMenu();
    said.replaceChildren();
    bar.hidden = !on;
    selectButton.textContent = on ? 'Done' : 'Select';
    selectButton.setAttribute('aria-pressed', String(on));
    element.classList.toggle('is-choosing', on);
    draw();
  }
  const tick = (id, event) => {
    if (event?.shiftKey && lastTicked) {
      const a = notes.findIndex((n) => n.id === lastTicked);
      const b = notes.findIndex((n) => n.id === id);
      const on = !chosen.has(id);
      if (a >= 0 && b >= 0) for (const n of notes.slice(Math.min(a, b), Math.max(a, b) + 1)) { if (on) chosen.add(n.id); else chosen.delete(n.id); }
    } else if (chosen.has(id)) chosen.delete(id); else chosen.add(id);
    lastTicked = id;
    draw();
  };
  allButton.addEventListener('click', () => {
    if (notes.length && notes.every((n) => chosen.has(n.id))) chosen.clear(); else notes.forEach((n) => chosen.add(n.id));
    draw();
  });
  // Puts the tag on (or takes it off) every ticked note, then offers Undo for exactly the notes that changed.
  async function apply(what, tag) {
    const ids = [...chosen];
    const did = await request('POST', '/api/item-tags/many', { kind: 'note', ids, what, ...(tag.id ? { tag_id: tag.id } : { name: tag.name }) });
    forgetTags();
    const n = did.changed.length;
    const words = what === 'add'
      ? (n ? `Put “${did.tag.name}” on ${many(n)}.` : `They all had “${did.tag.name}” already.`)
      : (n ? `Took “${did.tag.name}” off ${many(n)}.` : `None of them had “${did.tag.name}”.`);
    chosen.clear();
    lastTicked = null;
    window.dispatchEvent(new CustomEvent('notes-tagged', { detail: { ids: did.changed } }));
    said.replaceChildren(n ? undoBar(words, async () => {
      await request('POST', '/api/item-tags/many', { kind: 'note', ids: did.changed, what: what === 'add' ? 'remove' : 'add', tag_id: did.tag.id });
      forgetTags();
      window.dispatchEvent(new CustomEvent('notes-tagged', { detail: { ids: did.changed } }));
      said.replaceChildren();
      await load();
    }) : el('span', {}, words));
    await load();
  }
  const failed = (words) => said.replaceChildren(el('span', {}, words));
  tagButton.addEventListener('click', () => {
    if (menu) { closeMenu(); return; }
    if (!chosen.size) return;
    menu = tagMenu(bar, tagButton, { allowNew: true, placeholder: 'Find or make a tag', counts: 'note', choose: async (tag) => {
      menu = null;
      try { await apply('add', tag); } catch { failed("The tag couldn't be put on. Is the app still running?"); }
    } });
  });
  offButton.addEventListener('click', async () => {
    if (menu) { closeMenu(); return; }
    if (!chosen.size) return;
    let carried;
    try { carried = (await request('POST', '/api/item-tags/many', { kind: 'note', ids: [...chosen], what: 'look' })).tags; } catch { failed("Their tags couldn't be read. Is the app still running?"); return; }
    if (!carried.length) { failed('None of these notes has a tag.'); return; }
    menu = tagMenu(bar, offButton, { only: carried, placeholder: 'Which tag?', choose: async (tag) => {
      menu = null;
      try { await apply('remove', tag); } catch { failed("The tag couldn't be taken off. Is the app still running?"); }
    } });
  });

  const element = el('aside', { class: 'notes-list', 'aria-label': 'Notes' }, back, head, search.element, bar, lines);
  element.addEventListener('keydown', (event) => { if (event.key === 'Escape' && choosing && !menu && event.target !== search.input) { event.preventDefault(); setChoosing(false); } });

  // Typing goes on looking in this same list: a tag's notes, or all of them. "#garden" goes to that tag.
  async function look(text) {
    const named = await tagNamed(text);
    if (named) { search.input.value = ''; list = { tags: [...new Set([...(list.q || list.only ? [] : list.tags), named.id])], q: '', only: null }; }
    else list = { ...list, q: text, only: text.trim() || list.tags.length ? (list.only === 'all' ? null : list.only) : list.only ?? 'all' };
    shown = FIRST_LINES;
    await load();
    changed();
  }

  async function load() {
    const mine = ++run;
    try {
      const everywhere = list.q.trim() && !list.tags.length && !list.only;
      const [found, days, tags] = await Promise.all([
        request('GET', `/api/notes${listAddress(list)}`), everywhere ? api.searchEntries(list.q) : [], list.tags.length ? loadTags().catch(() => null) : null]);
      if (mine !== run) return; // a newer search has started: show that one
      notes = found;
      entries = days;
      if (tags) names = list.tags.map((id) => tags.tags.find((t) => t.id === id)?.name).filter(Boolean).join(' + ') || 'This tag';
    } catch {
      if (mine === run) lines.replaceChildren(el('p', { class: 'empty' }, "Your notes couldn't be loaded. Is the app still running?"));
      return;
    }
    draw();
  }

  const name = () => (list.tags.length ? names : list.only === 'pinned' ? 'Pinned' : list.only === 'none' ? 'No tag yet' : 'All notes');
  function draw() {
    const words = list.q.trim();
    back.textContent = !words && name() === 'All notes' ? '‹ Notes' : '‹ All notes';
    heading.textContent = name();
    for (const id of chosen) if (!notes.some((n) => n.id === id)) chosen.delete(id); // a ticked note no longer in this list
    count.textContent = choosing ? `${chosen.size} of ${notes.length} ticked` : words ? '' : many(notes.length);
    if (tagsOn() && (notes.length || choosing)) count.parentElement.append(selectButton); else selectButton.remove();
    allButton.textContent = notes.length && notes.every((n) => chosen.has(n.id)) ? 'Untick all' : `Tick all ${notes.length}`;
    tagButton.disabled = offButton.disabled = !chosen.size;
    head.hidden = Boolean(words) && name() === 'All notes' && !choosing;
    search.input.placeholder = name() === 'All notes' ? 'Search notes' : `Search in ${name()}`;
    const at = notes.findIndex((n) => n.id === current);
    if (at >= shown) shown = at + 1;
    const here = (note) => (note.id === current ? { 'aria-current': 'page' } : {});
    const title = (note) => el('b', { class: note.title.trim() ? '' : 'untitled' }, titleOf(note));
    const href = (note) => `/notes/${note.id}${listAddress(list)}`;
    const tickLine = (note) => el('button', { type: 'button', class: 'notes-line is-tick', role: 'checkbox', 'aria-checked': String(chosen.has(note.id)), 'data-note-id': note.id,
      onclick: (event) => tick(note.id, event) }, el('span', { class: 'notes-tick', 'aria-hidden': 'true' }, icon('check')), title(note), el('small', {}, shortDay(note.updated_at)));
    const line = (note) => (choosing ? tickLine(note) : el('a', { class: 'notes-line', href: href(note), 'data-note-id': note.id, ...here(note) }, title(note), el('small', {}, shortDay(note.updated_at))));
    const foundLine = (note) => el('a', { class: 'notes-line is-found', href: href(note), 'data-note-id': note.id, ...here(note) }, title(note),
      el('small', {}, list.tags.length ? shortDay(note.updated_at) : note.tag || ''), el('span', {}, ...foundWords(note.found)));
    lines.replaceChildren(
      ...(words ? [el('p', { class: 'notes-found' }, `${notes.length ? many(notes.length) : 'No notes'} with “${words}”`)] : notes.length ? [] : [el('p', { class: 'empty' }, 'No notes here.')]),
      ...notes.slice(0, shown).map(words && !choosing ? foundLine : line),
      ...(notes.length > shown ? [el('button', { type: 'button', class: 'notes-more', onclick: () => { shown += 50; draw(); } }, `Show ${Math.min(50, notes.length - shown)} more`)] : []),
      ...(entries.length ? [el('section', { class: 'search-journal', 'aria-label': 'Journal results' }, el('h2', {}, 'Journal'),
        ...entries.map((entry) => entryRow(entry, { when: dateOf(entry.day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), href: `/journal/${entry.day}` })))] : []),
      ...(words && moduleOn('assistant') ? [el('div', { class: 'notes-ask' }, el('p', {}, 'Not here? Tell your Advisor what you remember about it.'),
        el('button', { type: 'button', class: 'button', onclick: () => focusAsk('I’m looking for a note. What I remember about it: ') }, 'Ask your Advisor'))] : []),
      ...(!words && list.tags.length === 1 ? [el('a', { class: 'notes-link', href: `/tags/${list.tags[0]}` }, `Everything with the tag ${names}`)] : []),
    );
  }

  search.input.value = list.q;
  draw();
  return {
    element, load, search: search.input,
    list: () => list,
    name,
    first: () => notes[0]?.id ?? null,
    onChange: (tell) => { changed = tell; },
    mark(id) { current = id; draw(); },
    rename(id, title) { const note = notes.find((n) => n.id === id); if (note) { note.title = title; draw(); } },
  };
}

// ---- The list and the open note ----

// drawNote(place, id, { … }) draws the note and answers { close }.
export async function showNotes(drawNote, id = null) {
  let list = listInAddress();
  if (!id && !list) return showOverview();
  document.title = 'Notes';
  app.className = 'page page-wide notes-page notes-home';
  if (id && !list) {
    // Opened from somewhere else: its first tag's notes beside it.
    const tags = tagsOn() ? await request('GET', `/api/item-tags?kind=note&id=${id}`).catch(() => []) : [];
    // With no tag on any note yet, the list is all notes, as on the Notes page.
    const used = tagsOn() && !tags.length ? (await loadTags().catch(() => null))?.tags.some((t) => t.counts?.note) : false;
    list = tags.length ? tagList(tags[0].id) : onlyList(used ? 'none' : 'all');
  }
  const named = list.q ? await tagNamed(list.q).catch(() => null) : null; // "#garden", typed or pasted at once
  if (named) {
    list = tagList(named.id);
    if (!id) history.replaceState(null, '', `/${listAddress(list)}`);
  }
  const key = listAddress(list);
  const pane = kept && listAddress(kept.pane.list()) === key ? kept.pane : makeList(list);
  const scrolled = kept?.pane === pane ? kept.scrolled : 0;
  kept = { pane, scrolled };

  const place = el('article', { class: 'notes-open' });
  const toggle = el('button', { type: 'button', class: 'notes-toggle', onclick: () => { keepListClosed(!listClosed()); setToggle(); } });
  const both = el('div', { class: 'notes-two', 'data-view': id ? 'note' : 'list' }, pane.element, toggle, place);
  const setToggle = () => {
    const closed = listClosed();
    both.dataset.list = closed ? 'closed' : 'open';
    toggle.setAttribute('aria-expanded', String(!closed));
    toggle.setAttribute('aria-label', closed ? 'Show the list' : 'Hide the list');
    toggle.replaceChildren(icon('chevron'), el('span', { class: 'tip', 'aria-hidden': 'true' }, closed ? 'Show the list' : 'Hide the list'));
  };
  setToggle();
  screen.replaceChildren(both, undoDelete(() => pane.load()));
  addDivider(both, pane.element, { key: 'notes.listWidth', cssVar: '--notes-list-width', gap: '16px' });
  pane.element.scrollTop = scrolled;
  if (typing) { typing = false; pane.search.focus(); pane.search.setSelectionRange(pane.search.value.length, pane.search.value.length); }

  // One note at a time: the one that was open is saved and closed before the next one opens.
  let open = null;
  let gone = false;
  let wanted = null;
  let turn = Promise.resolve();
  const show = (noteId, how = {}) => {
    wanted = noteId;
    turn = turn.then(async () => {
      if (gone || wanted !== noteId) return;
      await open?.close();
      open = null;
      if (gone || wanted !== noteId) return;
      pane.mark(noteId);
      place.replaceChildren();
      if (!noteId) { place.append(el('p', { class: 'empty' }, pane.list().q.trim() ? 'Nothing found with these words.' : 'No notes here.')); return; }
      open = await drawNote(place, noteId, { list: pane.list(), listName: pane.name(), onTitle: (title) => pane.rename(noteId, title), ...how });
      if (gone) await open?.close();
    });
    return turn;
  };
  let settle = null;
  pane.onChange(() => {
    // Another list was looked for. Its address, and on a wide screen its first note, once the typing rests.
    history.replaceState(null, '', `/${listAddress(pane.list())}`);
    both.dataset.view = 'list';
    clearTimeout(settle);
    if (wide.matches) settle = setTimeout(() => { if (!gone && pane.first() !== wanted) void show(pane.first(), { quiet: true }); }, OPEN_AFTER_MS);
  });
  const onWide = () => { if (wide.matches && !wanted && pane.first()) void show(pane.first(), { quiet: true }); };
  wide.addEventListener('change', onWide);
  onLeave(async () => {
    gone = true;
    clearTimeout(settle);
    wide.removeEventListener('change', onWide);
    if (kept) kept.scrolled = pane.element.scrollTop;
    pane.onChange(() => {});
    await turn;
    await open?.close();
  });

  const loaded = pane.load();
  if (id) await show(id);
  await loaded;
  if (!id && wide.matches && !gone) await show(pane.first(), { quiet: true });
}
