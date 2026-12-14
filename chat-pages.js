// Pointing Sovran Advisor to your own pages from the box you ask in (D, 14 Dec 2026): typing
// [[ opens a list that narrows as you type. Pages whose name fits come first, then notes and
// journal entries that have the words inside them, each with a few words around the match.
// The list's last line, "Ask Sovran Advisor to find it", puts [[find: what you typed]] in the
// question instead: Sovran Advisor then searches by meaning itself.
//
// When the question is sent, each [[Name]] in it is told to Sovran Advisor as a line it reads
// with the question (not shown as something the owner wrote): which page it is, by id, and to
// read it before answering. The ids of the pages picked from the list come with the question,
// so two notes with one name stay apart; a [[Name]] typed by hand is found by its exact name.

import { searchQuery } from './notes.js';
import { findPage } from './assistant-tools.js';

const TITLE_LIMIT = 8;
const BODY_LIMIT = 6;
export const MAX_PAGES = 20;
const NAMED = /\[\[([^\]\n]{1,200})\]\]/g;
const FIND = /^find:\s*(.+)$/i;

const fitsAll = (words, name) => {
  const lower = name.toLowerCase();
  return words.every((word) => lower.includes(word));
};

// Pages for what was typed after [[: { titles, bodies }. titles: pages whose name holds every
// word typed (names that start with it first); bodies: notes and journal entries with the
// words inside, not already among the titles, each with a short piece around the match.
export function chatPages(db, typed) {
  const text = String(typed ?? '').trim().slice(0, 200);
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const titles = [];
  if (!words.length) {
    for (const n of db.prepare('SELECT id, title FROM notes WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT ?').all(TITLE_LIMIT)) {
      titles.push({ kind: 'note', id: n.id, title: n.title.trim() || 'Untitled' });
    }
    return { titles, bodies: [] };
  }
  const candidates = [
    ...db.prepare(`SELECT id, title AS name, updated_at, 'note' AS kind FROM notes WHERE deleted_at IS NULL AND title <> ''`).all(),
    ...db.prepare(`SELECT id, title AS name, updated_at, 'entry' AS kind FROM journal_entries WHERE deleted_at IS NULL AND title <> ''`).all(),
    ...db.prepare(`SELECT id, name, updated_at, 'person' AS kind FROM people WHERE deleted_at IS NULL`).all(),
    ...db.prepare(`SELECT id, name, updated_at, 'company' AS kind FROM companies WHERE deleted_at IS NULL`).all(),
    ...db.prepare(`SELECT id, title AS name, updated_at, 'life' AS kind, kind AS life_kind FROM life_items WHERE deleted_at IS NULL`).all(),
  ].filter((row) => fitsAll(words, row.name));
  const lowered = text.toLowerCase();
  const rank = (row) => {
    const name = row.name.toLowerCase();
    if (name === lowered) return 0;
    if (name.startsWith(lowered)) return 1;
    if (name.split(/[\s.-]+/).some((part) => part.startsWith(words[0]))) return 2;
    return 3;
  };
  candidates.sort((a, b) => rank(a) - rank(b) || (b.updated_at ?? '').localeCompare(a.updated_at ?? ''));
  for (const row of candidates.slice(0, TITLE_LIMIT)) titles.push({ kind: row.kind, id: row.id, title: row.name.trim(), ...(row.life_kind ? { life_kind: row.life_kind } : {}) });

  const bodies = [];
  const query = searchQuery(text);
  if (query) {
    const taken = new Set(titles.map((t) => t.id));
    const inBody = `{body} : (${query})`;
    const notes = db.prepare(`SELECT n.id, n.title, snippet(notes_search, 2, '', '', '…', 12) AS piece FROM notes_search s
      JOIN notes n ON n.id = s.id WHERE notes_search MATCH ? AND n.deleted_at IS NULL
      ORDER BY bm25(notes_search), n.updated_at DESC LIMIT ?`).all(inBody, BODY_LIMIT + TITLE_LIMIT);
    const entries = db.prepare(`SELECT e.id, e.title, e.day, snippet(entries_search, 2, '', '', '…', 12) AS piece FROM entries_search s
      JOIN journal_entries e ON e.id = s.id WHERE entries_search MATCH ? AND e.deleted_at IS NULL
      ORDER BY bm25(entries_search), e.day DESC LIMIT ?`).all(inBody, BODY_LIMIT);
    for (const n of notes) if (!taken.has(n.id)) bodies.push({ kind: 'note', id: n.id, title: n.title.trim() || 'Untitled', piece: tidy(n.piece) });
    for (const e of entries) if (!taken.has(e.id)) bodies.push({ kind: 'entry', id: e.id, title: e.title.trim() || `Journal, ${e.day}`, piece: tidy(e.piece) });
  }
  return { titles, bodies: bodies.slice(0, BODY_LIMIT) };
}

// A piece of a body as plain words on one line: no markdown marks, links shown by their words.
function tidy(piece) {
  return String(piece ?? '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_>`~=|]+/g, ' ')
    .replace(/\{\.[\w-]+\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Lines for Sovran Advisor about the [[ ]] in a question. ids: the pages picked from the list.
export function pagesNamed(db, text, ids = []) {
  const picked = new Map();
  for (const id of ids.slice(0, MAX_PAGES)) {
    const page = findPage(db, String(id));
    if (page) picked.set(page.title.toLowerCase(), page);
  }
  const lines = [];
  const seen = new Set();
  for (const [, inner] of String(text).matchAll(NAMED)) {
    const name = inner.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const find = FIND.exec(name);
    if (find) {
      lines.push(`The owner wrote “[[${name}]]”: find their own page that fits “${find[1].trim()}”. Search by its meaning, not only those words: try search_notes with several different words and phrasings, read the best fits with read_note, and say which page you used. If none fits, say so.`);
      continue;
    }
    const page = picked.get(name.toLowerCase()) ?? byName(db, name);
    lines.push(page
      ? `The owner pointed to “[[${name}]]”: their ${page.kind} “${page.title}”, id ${page.id} (${page.path}). Read it with read_note before you answer.`
      : `The owner wrote “[[${name}]]”, but no page has that exact name. Look for it with search_notes.`);
  }
  return lines.slice(0, MAX_PAGES);
}

// A page by its exact name (any case), most recently changed first: notes, journal entries, then the rest.
function byName(db, name) {
  const row = db.prepare(`SELECT id FROM notes WHERE deleted_at IS NULL AND title = ? COLLATE NOCASE ORDER BY updated_at DESC LIMIT 1`).get(name)
    ?? db.prepare(`SELECT id FROM journal_entries WHERE deleted_at IS NULL AND title = ? COLLATE NOCASE ORDER BY updated_at DESC LIMIT 1`).get(name)
    ?? db.prepare(`SELECT id FROM people WHERE deleted_at IS NULL AND name = ? COLLATE NOCASE LIMIT 1`).get(name)
    ?? db.prepare(`SELECT id FROM companies WHERE deleted_at IS NULL AND name = ? COLLATE NOCASE LIMIT 1`).get(name)
    ?? db.prepare(`SELECT id FROM life_items WHERE deleted_at IS NULL AND title = ? COLLATE NOCASE LIMIT 1`).get(name);
  return row ? findPage(db, row.id) : null;
}
