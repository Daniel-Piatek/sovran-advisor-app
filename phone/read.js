// Notes and Journal on go Sovran (2026-12-03, the owner's design from the sketches the owner approved): read only.
//   Journal: the days, newest first, with Go to a date at the top; tap a day to read its entries, then step to the
//            day before or after.
//   Notes:   a search box, then the notes, the most recently changed first; tap one to read it in full.
// Every screen says where you are ("JOURNAL · 2 DEC"), shows a quiet line with when the copy was made, and has Back.
//
// The words come from a source (read-source.js) and never from anywhere else, so the screens do not care where they
// live. The words arrive drawn as HTML by the source; they are put on the page only after keep() below has let
// through plain text and a short list of harmless tags (no script, style, picture, form or attribute but a safe link).
//
// AN EXCEPTION TO A RULE (docs/agents/go-sovran.md, My reports on Sovran Go): go Sovran draws only HTML that came sealed with the
// link's key. Daniel's own Notes and Journal come unsealed from APP Daniel's door, and the owner allowed them, cleaned
// by keep(), on 3 Dec 2026: "for my own Notes and Journal only". A student's source (or any other unsealed words)
// must not use this exception without asking the owner first.

import { copiedLine, changedLine, dayShort, dayRow, dayLong, monthLabel, clock, entriesLine, notesLine, foundLine, isDay } from './read-words.js';

const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.filter((c) => c != null && c !== ''));
  return node;
}
const svg = (inner, cls) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); s.innerHTML = inner; return s; };
const CLOCK = '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>';
const SEARCH = '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>';
const CALENDAR = '<rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>';
const short = (text, n) => { const t = String(text ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };

// Only these tags reach the page; any other is replaced by its own text. Only a link keeps an attribute: its address,
// when it is a web or mail address, and it opens outside go Sovran.
const TAGS = new Set(['P', 'BR', 'HR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'STRONG', 'EM', 'B', 'I', 'S', 'DEL', 'CODE', 'PRE', 'BLOCKQUOTE', 'A', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'MATH', 'IMG', 'VIDEO', 'AUDIO', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'LINK', 'META']);
export function keep(html) {
  const from = new DOMParser().parseFromString(`<body>${String(html ?? '')}</body>`, 'text/html').body;
  const out = document.createDocumentFragment();
  const walk = (node, into) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) { into.append(document.createTextNode(child.textContent)); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE || DROP.has(child.tagName)) continue;
      if (!TAGS.has(child.tagName)) { walk(child, into); continue; }
      const copy = document.createElement(child.tagName.toLowerCase());
      if (child.tagName === 'A') {
        const href = child.getAttribute('href') ?? '';
        if (/^(https?:|mailto:)/i.test(href)) { copy.setAttribute('href', href); copy.setAttribute('target', '_blank'); copy.setAttribute('rel', 'noopener noreferrer'); }
      }
      if (child.tagName === 'OL' && /^\d{1,6}$/.test(child.getAttribute('start') ?? '')) copy.setAttribute('start', child.getAttribute('start'));
      walk(child, copy);
      into.append(copy);
    }
  };
  walk(from, out);
  return out;
}

// source: read-source.js; show(name): the page's screens.
export function setupRead({ source, show }) {
  const root = $('read');
  let copiedAt = null;
  const notes = { q: '', list: [], more: false, total: null, offset: 0 };
  const journal = { at: null, list: [], more: false };
  let asking = 0; // the newest question: an older answer that comes late is not drawn

  const top = (here, dot) => {
    const copied = el('span', { class: 'read-copied', id: 'read-copied' });
    const line = copiedLine(copiedAt);
    if (line) copied.append(svg(CLOCK), line); else copied.hidden = true;
    return [
      el('div', { class: 'top read-top' },
        el('button', { type: 'button', class: 'back', 'aria-label': 'Back', onclick: () => history.back() }, '‹'),
        el('div', { class: 'read-where' },
          el('h1', { class: 'read-here' }, el('span', { class: `read-dot read-dot-${dot}`, 'aria-hidden': 'true' }), here),
          copied)),
      el('div', { class: 'read-rule', role: 'separator' }),
    ];
  };
  const noted = (answer) => { if (answer?.copied_at) copiedAt = answer.copied_at; return answer; };
  const say = (words, again) => el('div', { class: 'read-say' }, el('p', { class: 'read-status', role: 'status' }, words),
    again ? el('button', { type: 'button', class: 'read-quiet', onclick: again }, 'Try again') : null);
  const trouble = (err, again) => say(err?.gone ? 'This is no longer in the copy.' : err?.closed ? 'This phone can’t read Notes and Journal.' : 'No connection. Your Notes and Journal need signal.', err?.gone || err?.closed ? null : again);
  const draw = (...nodes) => { root.replaceChildren(...nodes.flat()); };
  const open = (name) => { show('read'); root.dataset.screen = name; };

  // ---- Notes ----
  const noteRow = (n) => el('button', { type: 'button', class: 'read-item', 'data-note': n.id, onclick: () => { history.pushState({ view: 'note', id: n.id }, ''); showNote(n.id); } },
    el('span', { class: 'read-item-words' }, el('strong', {}, n.title), el('small', {}, changedLine(n.changed))),
    el('span', { class: 'read-go', 'aria-hidden': 'true' }, '›'));
  function drawNotes(focus) {
    const field = el('input', { type: 'search', class: 'read-input', id: 'notes-search', placeholder: 'Search your notes', 'aria-label': 'Search your notes', value: notes.q, enterkeyhint: 'search', autocomplete: 'off' });
    let waiting = 0;
    field.addEventListener('input', () => { clearTimeout(waiting); waiting = setTimeout(() => loadNotes(field.value.trim(), true), 350); });
    field.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(waiting); loadNotes(field.value.trim(), true); field.blur(); } });
    const searching = !!notes.q;
    const count = searching ? foundLine(notes.list.length, notes.more) : notes.total != null ? notesLine(notes.total) : '';
    draw(top('Notes', 'notes'),
      el('label', { class: 'read-field' }, svg(SEARCH), field),
      count ? el('p', { class: 'read-count', id: 'notes-count' }, count) : null,
      notes.list.length ? el('p', { class: 'read-label' }, searching ? 'Best matches, newest change first' : 'Recently changed') : null,
      notes.list.length ? el('div', { class: 'read-list', id: 'notes-list' }, ...notes.list.map(noteRow)) : null,
      notes.more && !searching ? el('button', { type: 'button', class: 'read-quiet read-more', onclick: () => loadNotes(notes.q, false) }, 'Show more') : null);
    if (focus) { field.focus(); field.setSelectionRange(field.value.length, field.value.length); }
  }
  async function loadNotes(q, fresh) {
    const mine = ++asking;
    const offset = fresh ? 0 : notes.list.length;
    try {
      const answer = noted(await source.notes({ q, offset }));
      if (mine !== asking) return;
      notes.q = q;
      notes.list = fresh ? answer.notes : [...notes.list, ...answer.notes];
      notes.more = !!answer.more;
      if (!q && answer.total != null) notes.total = answer.total;
      drawNotes(document.activeElement?.id === 'notes-search');
    } catch (err) {
      if (mine !== asking) return;
      draw(top('Notes', 'notes'), trouble(err, () => loadNotes(q, fresh)));
    }
  }
  function showNotes() {
    open('notes');
    if (notes.list.length) drawNotes(false); else draw(top('Notes', 'notes'), say('Opening your notes…'));
    loadNotes(notes.q, true);
  }
  async function showNote(id) {
    open('note');
    const mine = ++asking;
    draw(top('Notes', 'notes'), say('Opening…'));
    try {
      const { note } = noted(await source.note(id));
      if (mine !== asking) return;
      draw(top(`Notes · ${short(note.title, 26)}`, 'notes'),
        el('h2', { class: 'read-title' }, note.title),
        el('p', { class: 'read-meta' }, changedLine(note.changed, { withTime: true })),
        el('div', { class: 'read-rule', role: 'separator' }),
        el('article', { class: 'read-words', id: 'note-words' }, keep(note.html)));
    } catch (err) {
      if (mine === asking) draw(top('Notes', 'notes'), trouble(err, () => showNote(id)));
    }
  }

  // ---- Journal ----
  function drawJournal() {
    const date = el('input', { type: 'date', class: 'read-input', id: 'journal-date', 'aria-label': 'Go to a date', value: journal.at ?? '' });
    const go = (e) => { e.preventDefault(); const d = date.value; if (isDay(d)) { history.replaceState({ view: 'journal', at: d }, ''); loadDays(d, true); } };
    const rows = [];
    let month = '';
    for (const d of journal.list) {
      const m = monthLabel(d.day);
      if (m !== month) { month = m; rows.push(el('p', { class: 'read-label read-month' }, m)); }
      rows.push(el('button', { type: 'button', class: 'read-item', 'data-day': d.day, onclick: () => { history.pushState({ view: 'day', day: d.day }, ''); showDay(d.day); } },
        el('span', { class: 'read-item-words' }, el('strong', {}, dayRow(d.day)), d.preview ? el('span', {}, d.preview) : null),
        el('span', { class: 'read-go', 'aria-hidden': 'true' }, '›')));
    }
    draw(top('Journal', 'journal'),
      el('form', { class: 'read-field read-date', onsubmit: go }, svg(CALENDAR), date, el('button', { type: 'submit', class: 'read-go-button' }, 'Go')),
      journal.at ? el('button', { type: 'button', class: 'read-quiet read-newest', onclick: () => { history.replaceState({ view: 'journal' }, ''); loadDays(null, true); } }, 'Back to the newest day') : null,
      rows.length ? el('div', { class: 'read-list read-days', id: 'journal-list' }, ...rows) : say(journal.at ? 'No entries on or before that day.' : 'No journal entries yet.'),
      journal.more ? el('button', { type: 'button', class: 'read-quiet read-more', onclick: () => loadDays(journal.at, false) }, 'Show older days') : null);
  }
  async function loadDays(at, fresh) {
    const mine = ++asking;
    const before = fresh ? null : journal.list.at(-1)?.day;
    try {
      const answer = noted(await source.days(before ? { before } : { at }));
      if (mine !== asking) return;
      journal.at = at;
      journal.list = fresh ? answer.days : [...journal.list, ...answer.days];
      journal.more = !!answer.more;
      drawJournal();
    } catch (err) {
      if (mine === asking) draw(top('Journal', 'journal'), trouble(err, () => loadDays(at, fresh)));
    }
  }
  function showJournal(at = null) {
    open('journal');
    if (journal.list.length && journal.at === at) drawJournal(); else draw(top('Journal', 'journal'), say('Opening your journal…'));
    loadDays(at, true);
  }
  async function showDay(day) {
    open('day');
    const mine = ++asking;
    draw(top(`Journal · ${dayShort(day)}`, 'journal'), say('Opening…'));
    try {
      const answer = noted(await source.day(day));
      if (mine !== asking) return;
      const step = (to, words) => el('button', { type: 'button', class: 'read-quiet', disabled: !to, onclick: () => { history.replaceState({ view: 'day', day: to }, ''); showDay(to); } }, words);
      const entries = [];
      answer.entries.forEach((e, i) => {
        if (i) entries.push(el('div', { class: 'read-rule', role: 'separator' }));
        entries.push(el('article', { class: 'read-entry' },
          el('p', { class: 'read-time' }, clock(e.written_at)),
          e.title ? el('h3', { class: 'read-entry-title' }, e.title) : null,
          el('div', { class: 'read-words' }, keep(e.html))));
      });
      draw(top(`Journal · ${dayShort(day)}`, 'journal'),
        el('h2', { class: 'read-title' }, dayLong(day)),
        el('p', { class: 'read-meta' }, entriesLine(answer.entries.length)),
        el('div', { class: 'read-rule', role: 'separator' }),
        ...entries,
        el('nav', { class: 'read-daynav', 'aria-label': 'Other days' },
          step(answer.prev, answer.prev ? `‹ ${dayShort(answer.prev)}` : '‹ Earlier'),
          step(answer.next, answer.next ? `${dayShort(answer.next)} ›` : 'Later ›')));
    } catch (err) {
      if (mine === asking) draw(top(`Journal · ${dayShort(day)}`, 'journal'), trouble(err, () => showDay(day)));
    }
  }

  // The view a step back (or forward) in history lands on.
  const render = (state) => {
    if (state.view === 'notes') showNotes();
    else if (state.view === 'note') showNote(state.id);
    else if (state.view === 'journal') showJournal(state.at ?? null);
    else if (state.view === 'day') showDay(state.day);
  };
  const leaving = () => { asking++; };
  return { showNotes, showJournal, render, leaving, views: ['notes', 'note', 'journal', 'day'] };
}
