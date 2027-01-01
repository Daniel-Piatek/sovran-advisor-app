// Shapes that come in with notes from elsewhere (saved chats brought in from Obsidian, 2026-12-29), shown as what they
// are and kept in the text exactly as they were written:
//   a table               | Left | Right |  then  |---|---|  then rows
//   a turn mark           <a id="turn-49"></a> on a line of its own: a place a link can jump to, not shown
//   an expandable part    <details><summary>Its title</summary> … </details>: opens and closes
// The editor holds each one as one piece that keeps its own Markdown (public/editor.js, kept_table, kept_anchor,
// kept_details), so saving the note writes those lines back unchanged. A link to #turn-49 (or to a heading's name, as
// GitHub makes it) moves to that place (jumpTo).
// Other HTML stays plain text, as before.

import markdownit from '/vendor/markdown-it/index.mjs';
import { markdownSpans } from './markdown-spans.js';

const ANCHOR = /^<a\s+(?:id|name)\s*=\s*"([^"<>]+)"\s*>\s*<\/a>\s*$/i;
const DETAILS_OPEN = /<details\b[^>]*>/gi;
const DETAILS_CLOSE = /<\/details\s*>/gi;
const count = (pattern, text) => (text.match(pattern) ?? []).length;
const lineAt = (state, line) => state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);

// A markdown-it plugin. With collapse (the editor), a table becomes one kept_table token that holds its lines.
export function keptShapes(md, { collapse = false } = {}) {
  md.block.ruler.before('table', 'kept_anchor', (state, start, _end, silent) => {
    if (state.sCount[start] - state.blkIndent >= 4) return false;
    const match = ANCHOR.exec(lineAt(state, start));
    if (!match) return false;
    if (silent) return true;
    const token = state.push('kept_anchor', '', 0);
    token.map = [start, start + 1];
    token.meta = { id: match[1] };
    token.content = state.getLines(start, start + 1, state.blkIndent, false);
    state.line = start + 1;
    return true;
  }, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });

  md.block.ruler.before('table', 'kept_details', (state, start, end, silent) => {
    if (state.sCount[start] - state.blkIndent >= 4) return false;
    if (!/^<details\b[^>]*>/i.test(lineAt(state, start))) return false;
    // To the line that closes it (one inside it closes first). With no closing line it is not one.
    let open = 0;
    let last = -1;
    for (let line = start; line < end; line++) {
      if (line > start && state.sCount[line] < state.blkIndent && state.isEmpty(line) === false) break; // left the list or quote it is in
      const text = lineAt(state, line);
      open += count(DETAILS_OPEN, text) - count(DETAILS_CLOSE, text);
      if (open <= 0) { last = line; break; }
    }
    if (last < 0) return false;
    if (silent) return true;
    const token = state.push('kept_details', '', 0);
    token.map = [start, last + 1];
    token.content = state.getLines(start, last + 1, state.blkIndent, false);
    state.line = last + 1;
    return true;
  }, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });

  md.enable('table');
  if (collapse) {
    const table = md.block.ruler.__rules__.find((rule) => rule.name === 'table').fn;
    md.block.ruler.at('table', (state, start, end, silent) => {
      if (silent) return table(state, start, end, true);
      const before = state.tokens.length;
      if (!table(state, start, end, false)) return false;
      state.tokens.length = before;
      const token = state.push('kept_table', '', 0);
      token.map = [start, state.line];
      token.content = state.getLines(start, state.line, state.blkIndent, false);
      return true;
    }, { alt: ['paragraph', 'reference'] });
  }
  return md;
}

// ---- Showing them ----

// What a kept piece shows: Markdown made into HTML, with HTML in it shown as text (as everywhere in the app).
const shower = keptShapes(markdownSpans(markdownit('commonmark', { html: false }).enable('strikethrough')));
shower.renderer.rules.kept_anchor = (tokens, i) => `<span class="kept-anchor" data-anchor="${shower.utils.escapeHtml(tokens[i].meta.id)}"></span>`;
shower.renderer.rules.kept_details = (tokens, i) => detailsHTML(tokens[i].content);
shower.renderer.rules.table_open = () => '<div class="kept-table-scroll"><table>\n';
shower.renderer.rules.table_close = () => '</table></div>\n';
// The words in brackets with a class ([words]{.c-red}) are shown as plain words here.
for (const kind of ['underline', 'colour', 'highlight', 'font', 'size']) {
  shower.renderer.rules[`${kind}_open`] = () => '';
  shower.renderer.rules[`${kind}_close`] = () => '';
}

// Its title (the summary) and what is inside, from the kept lines.
export function detailsParts(source) {
  let inside = source.replace(/^\s*<details\b[^>]*>/i, '').replace(/<\/details\s*>\s*$/i, '');
  let title = 'Details';
  const summary = /^\s*<summary\b[^>]*>([\s\S]*?)<\/summary\s*>/i.exec(inside);
  if (summary) {
    title = summary[1].replace(/\s+/g, ' ').trim() || title;
    inside = inside.slice(summary.index + summary[0].length);
  }
  return { title, inside: inside.replace(/^\n+|\s+$/g, '') };
}

function detailsHTML(source) {
  const { title, inside } = detailsParts(source);
  return `<details class="kept-details"><summary>${shower.renderInline(title)}</summary><div class="kept-details-inside">${shower.render(inside)}</div></details>`;
}

const fromHTML = (html) => {
  const box = document.createElement('template');
  box.innerHTML = html;
  return box.content;
};

export const tableDOM = (source) => fromHTML(shower.render(source));
export const detailsDOM = (source) => fromHTML(detailsHTML(source));

// ---- Jumping to a place ----

// A heading's name as GitHub makes it for links: small letters, spaces as -, signs left out.
export const slugOf = (words) => words.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');

// Where #name points inside `box`: a turn mark first, then a heading of that name. Opens an expandable part it is in.
export function findPlace(box, name) {
  let id = name;
  try { id = decodeURIComponent(name); } catch { /* as written */ }
  const mark = [...box.querySelectorAll('[data-anchor]')].find((el) => el.dataset.anchor === id);
  const place = mark ?? [...box.querySelectorAll('h1, h2, h3, h4, h5, h6')].find((h) => slugOf(h.textContent) === slugOf(id) || h.id === id);
  if (!place) return null;
  for (let up = place.parentElement; up && up !== box; up = up.parentElement) if (up.tagName === 'DETAILS') up.open = true;
  // A mark is not seen: the place is what comes after it (the turn's heading).
  const kept = place.closest('.kept-anchor-block') ?? place;
  return mark ? (kept.nextElementSibling ?? kept) : place;
}

// Moves to the place a #link points at. Says whether it found it.
export function jumpTo(box, href) {
  const place = findPlace(box, href.replace(/^#/, ''));
  if (!place) return false;
  place.scrollIntoView({ block: 'start' });
  return true;
}
