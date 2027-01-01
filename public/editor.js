// The note editor: formatting shows as you type, like Heptabase. The text is kept as
// Markdown, so what is saved stays plain, readable text.
//   **bold** or Cmd-B      *italic* or Cmd-I      Cmd-U underline      ~~strikethrough~~ or Cmd-Shift-S
//   select words: a small bar for how they look, with a link, text colour and highlight (public/format-bar.js)
//   # , ## , ###  at the start of a line: a heading
//   - or *  at the start of a line: a bullet list      1.  a numbered list
//   >  a quote          Backspace right after: takes the formatting back
//   /  opens the slash menu of formatting (public/slash-menu.js)
//   [[ links to a note, an entry, a day, a person, a company or a My Life item (public/link-menu.js)
//   @  mentions a person, @@ a company (the same list, narrowed)
// Built on ProseMirror (public/vendor/, copied there by `npm run vendor`).

import {
  schema as markdownSchema, defaultMarkdownParser, defaultMarkdownSerializer, MarkdownParser, MarkdownSerializer,
} from '/vendor/prosemirror-markdown/dist/index.js';
import { Schema, Fragment, Slice, DOMSerializer } from '/vendor/prosemirror-model/dist/index.js';
import { EditorState, Plugin, PluginKey, TextSelection } from '/vendor/prosemirror-state/dist/index.js';
import { EditorView, Decoration, DecorationSet } from '/vendor/prosemirror-view/dist/index.js';
import { keymap } from '/vendor/prosemirror-keymap/dist/index.js';
import { baseKeymap, toggleMark, chainCommands, exitCode } from '/vendor/prosemirror-commands/dist/index.js';
import { history, undo, redo } from '/vendor/prosemirror-history/dist/index.js';
import {
  inputRules, InputRule, wrappingInputRule, textblockTypeInputRule, undoInputRule,
} from '/vendor/prosemirror-inputrules/dist/index.js';
import { outlinePlugins } from './outline.js';
import { commentPlugin } from './comment-marks.js';
import { mountBoard } from './board.js';
import { moduleOn } from './modules.js';
import { wrapInList, splitListItem, liftListItem, sinkListItem } from '/vendor/prosemirror-schema-list/dist/index.js';
import { findWrapping } from '/vendor/prosemirror-transform/dist/index.js';
import markdownit from '/vendor/markdown-it/index.mjs';
import { slashMenu } from './slash-menu.js';
import { formatBar, openPalette } from './format-bar.js';
import { FONTS, SIZES, isColour, isExact, markdownSpans } from './markdown-spans.js';
import { linkMenu } from './link-menu.js';
import { api, icon, request } from './ui.js';
import { askAboutFile, canReadWords, readingLine } from './file-choice.js';
import { parseDue, dueLabel } from './due.js';
import { keptShapes, tableDOM, detailsDOM, jumpTo } from './kept-shapes.js';

// The kinds of thing a note's text can hold: Markdown's, plus a file card. A file card
// is a kept file that isn't a picture (a PDF, a zip…), shown as a card with its name,
// size and Open. In the Markdown it is a link to the file on a line of its own.
// One of the twelve colours by its name, or an exact one (tokens.css, .fc-own and .hl-own: lighter on the dark theme, so it can be read).
const inColour = (kind, name) => (isExact(name) ? { class: `${kind}-own`, style: `--own: #${name}` } : { class: `${kind}-${name}` });
const isFileHref = (href) => /^\/files\/[0-9a-f]{64}$/.test(href ?? '');

// A link to another page of the app (pkm/1): a note, a journal entry or a journal day.
// In the Markdown it is [words](/notes/<id>), [words](/journal/entries/<id>) or
// [words](/journal/YYYY-MM-DD); in the editor it is one piece that shows the page's
// current name.
export function pageOf(href) {
  const match = /^\/(?:notes\/([0-9a-f-]{36})|journal\/entries\/([0-9a-f-]{36})|journal\/(\d{4}-\d{2}-\d{2})|people\/([0-9a-f-]{36})|companies\/([0-9a-f-]{36})|life\/([0-9a-f-]{36})|calendar\/events\/([0-9a-f-]{36}))$/.exec(href ?? '');
  if (!match) return null;
  const [, note, entry, day, person, company, life, event] = match;
  if (note) return { kind: 'note', id: note };
  if (entry) return { kind: 'entry', id: entry };
  if (day) return { kind: 'day', id: day };
  if (life) return { kind: 'life', id: life };
  if (event) return { kind: 'event', id: event };
  return person ? { kind: 'person', id: person } : { kind: 'company', id: company };
}
const PAGE_PATHS = { note: '/notes/', entry: '/journal/entries/', day: '/journal/', person: '/people/', company: '/companies/', life: '/life/', event: '/calendar/events/' };
export const hrefOf = ({ kind, id }) => `${PAGE_PATHS[kind]}${id}`;

// The small shape in front of a link: what it points at, told apart by shape.
//   ▭ a note   31 the journal   ◷ an event   initials in a circle: a person   a letter in a square: a company
//   a My Life item: its kind's shape (a pillar, a target, a flag, a #), once known
export function linkShape(kind, name = '', lifeKind = null) {
  const shape = make('span', `page-link-kind page-link-${kind}`);
  shape.setAttribute('aria-hidden', 'true');
  if (kind === 'life') {
    if (lifeKind) shape.append(icon(lifeKind));
    return shape;
  }
  const words = name.trim().split(/\s+/);
  shape.textContent = kind === 'note' ? '▭' : kind === 'event' ? '◷' : kind === 'person' ? words.slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
    : kind === 'company' ? (name.trim()[0] ?? '?').toUpperCase() : '31';
  return shape;
}

// A kept piece as it is shown: a box holding its lines (for copying and pasting) and what they show.
function keptDOM(className, source, show) {
  const box = document.createElement('div');
  box.className = className;
  box.dataset.source = source;
  box.append(show(source));
  return box;
}

export const schema = new Schema({
  nodes: markdownSchema.spec.nodes
    // A list item can be a task (tasks/1): checked is false (open) or true (done), and
    // null for a plain item. In the Markdown: - [ ] words, or - [x] words.
    .update('list_item', {
      ...markdownSchema.spec.nodes.get('list_item'),
      // folded: its bullets under it are put away (Writing and thinking). It is never written to the Markdown, so folding is not an edit.
      attrs: { checked: { default: null }, folded: { default: false } },
      parseDOM: [{
        tag: 'li',
        getAttrs: (dom) => ({ checked: dom.hasAttribute('data-checked') ? dom.getAttribute('data-checked') === 'true' : null }),
      }],
      toDOM: (node) => ['li', node.attrs.checked === null ? {} : { class: 'task-line', 'data-checked': String(node.attrs.checked) }, 0],
    })
    // A board of the note (Writing and thinking): in the Markdown a line that is a link to /boards/<id>.
    .addBefore('image', 'board_block', {
      group: 'block',
      atom: true,
      selectable: true,
      attrs: { id: {}, title: { default: 'Board' } },
      toDOM: (node) => ['div', { class: 'board-block', 'data-board': node.attrs.id }, node.attrs.title],
      parseDOM: [{ tag: 'div.board-block[data-board]', getAttrs: (dom) => ({ id: dom.getAttribute('data-board'), title: dom.textContent }) }],
    })
    .addBefore('image', 'file_card', {
      group: 'block',
      atom: true,
      selectable: true,
      attrs: { href: {}, name: { default: 'file' } },
      toDOM: (node) => ['div', { class: 'file-card', 'data-href': node.attrs.href }, node.attrs.name],
      parseDOM: [{ tag: 'div.file-card', getAttrs: (dom) => ({ href: dom.getAttribute('data-href'), name: dom.textContent }) }],
    })
    // A task's due date (tasks/1): @2026-10-30 in the Markdown, a chip in the editor.
    .addBefore('image', 'due_date', {
      inline: true,
      group: 'inline',
      atom: true,
      selectable: true,
      attrs: { day: {} },
      toDOM: (node) => ['span', { class: 'due-chip', 'data-day': node.attrs.day }, node.attrs.day],
      parseDOM: [{ tag: 'span.due-chip[data-day]', getAttrs: (dom) => ({ day: dom.getAttribute('data-day') }) }],
    })
    // A link to one bullet of a note (Writing and thinking): ((bullet id)). It shows the bullet's words, live; alone in its line it shows
    // the bullet with its bullets under it, framed (an embed).
    .addBefore('image', 'block_ref', {
      inline: true,
      group: 'inline',
      atom: true,
      selectable: true,
      attrs: { id: {} },
      toDOM: (node) => ['span', { class: 'block-ref', 'data-block': node.attrs.id }, '((…))'],
      parseDOM: [{ tag: 'span.block-ref[data-block]', getAttrs: (dom) => ({ id: dom.getAttribute('data-block') }) }],
    })
    // Shapes from notes brought in from elsewhere (public/kept-shapes.js, 2026-12-29): a table, a turn mark and an
    // expandable part. Each is one piece that keeps its own lines of Markdown, written back exactly as they came.
    .addBefore('image', 'kept_table', {
      group: 'block',
      atom: true,
      selectable: true,
      attrs: { source: {} },
      toDOM: (node) => keptDOM('kept-table', node.attrs.source, tableDOM),
      parseDOM: [{ tag: 'div.kept-table[data-source]', getAttrs: (dom) => ({ source: dom.dataset.source }) }],
    })
    .addBefore('image', 'kept_details', {
      group: 'block',
      atom: true,
      selectable: true,
      attrs: { source: {} },
      toDOM: (node) => keptDOM('kept-details-block', node.attrs.source, detailsDOM),
      parseDOM: [{ tag: 'div.kept-details-block[data-source]', getAttrs: (dom) => ({ source: dom.dataset.source }) }],
    })
    .addBefore('image', 'kept_anchor', {
      group: 'block',
      atom: true,
      selectable: false,
      attrs: { id: {}, source: {} },
      toDOM: (node) => ['div', { class: 'kept-anchor-block', 'data-anchor': node.attrs.id, 'data-source': node.attrs.source }],
      parseDOM: [{ tag: 'div.kept-anchor-block[data-source]', getAttrs: (dom) => ({ id: dom.dataset.anchor, source: dom.dataset.source }) }],
    })
    .addBefore('image', 'page_link', {
      inline: true,
      group: 'inline',
      atom: true,
      selectable: true,
      attrs: { kind: {}, id: {}, label: { default: '' } },
      toDOM: (node) => ['a', { class: 'page-link', href: hrefOf(node.attrs) }, node.attrs.label],
      parseDOM: [{
        tag: 'a.page-link[href]',
        getAttrs: (dom) => {
          const page = pageOf(dom.getAttribute('href'));
          return page ? { ...page, label: dom.textContent } : false;
        },
      }],
    }),
  // How words look (2026-11-24, the owner's wish): underline, strikethrough, a text colour and a highlight, beside
  // Markdown's bold, italic, link and code. Code stays the innermost, so the signs around it are never read as code.
  marks: markdownSchema.spec.marks
    .addBefore('code', 'underline', { parseDOM: [{ tag: 'u' }, { style: 'text-decoration=underline' }], toDOM: () => ['u', 0] })
    .addBefore('code', 'strike', { parseDOM: [{ tag: 's' }, { tag: 'del' }, { tag: 'strike' }], toDOM: () => ['s', 0] })
    .addBefore('code', 'colour', {
      attrs: { name: {} },
      parseDOM: [{ tag: 'span[data-colour]', getAttrs: (dom) => (isColour(dom.dataset.colour) ? { name: dom.dataset.colour } : false) }],
      toDOM: (mark) => ['span', { ...inColour('fc', mark.attrs.name), 'data-colour': mark.attrs.name }, 0],
    })
    .addBefore('code', 'font', {
      attrs: { name: {} },
      parseDOM: [{ tag: 'span[data-font]', getAttrs: (dom) => (Object.hasOwn(FONTS, dom.dataset.font) ? { name: dom.dataset.font } : false) }],
      toDOM: (mark) => ['span', { style: `font-family: ${FONTS[mark.attrs.name]}`, 'data-font': mark.attrs.name }, 0],
    })
    .addBefore('code', 'size', {
      attrs: { name: {} },
      parseDOM: [{ tag: 'span[data-size]', getAttrs: (dom) => (Object.hasOwn(SIZES, dom.dataset.size) ? { name: dom.dataset.size } : false) }],
      toDOM: (mark) => ['span', { style: `font-size: ${SIZES[mark.attrs.name]}`, 'data-size': mark.attrs.name }, 0],
    })
    .addBefore('code', 'highlight', {
      attrs: { name: {} },
      parseDOM: [{ tag: 'mark[data-highlight]', getAttrs: (dom) => (isColour(dom.dataset.highlight) ? { name: dom.dataset.highlight } : false) }],
      toDOM: (mark) => ['mark', { ...inColour('hl', mark.attrs.name), 'data-highlight': mark.attrs.name }, 0],
    }),
});

// How words look is kept as [words]{.underline}, [words]{.c-red} and [words]{.hl-red} (public/markdown-spans.js).
// Tables, turn marks and expandable parts are read as kept pieces (public/kept-shapes.js).
export const markdownReader = () => keptShapes(markdownSpans(markdownit('commonmark', { html: false }).enable('strikethrough')), { collapse: true });

// A line break inside a paragraph stays a line break (notes typed before the editor
// were plain text, one thought per line).
const colourAttrs = (token) => ({ name: token.attrGet('name') });
const parser = new MarkdownParser(schema, markdownReader(), {
  ...defaultMarkdownParser.tokens,
  softbreak: { node: 'hard_break' },
  s: { mark: 'strike' },
  underline: { mark: 'underline' },
  colour: { mark: 'colour', getAttrs: colourAttrs },
  highlight: { mark: 'highlight', getAttrs: colourAttrs },
  font: { mark: 'font', getAttrs: colourAttrs },
  size: { mark: 'size', getAttrs: colourAttrs },
  kept_table: { node: 'kept_table', getAttrs: (token) => ({ source: token.content }) },
  kept_details: { node: 'kept_details', getAttrs: (token) => ({ source: token.content }) },
  kept_anchor: { node: 'kept_anchor', getAttrs: (token) => ({ id: token.meta.id, source: token.content }) },
});

function keptLines(state, node) {
  state.text(node.attrs.source, false);
  state.closeBlock(node);
}

// The signs around words for the new marks: ~~strike~~, and [words]{.class} for the rest.
const span = (classOf) => ({ open: '[', close: (_state, mark) => `]{.${classOf(mark)}}`, expelEnclosingWhitespace: true });
const markSigns = {
  ...defaultMarkdownSerializer.marks,
  strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
  underline: span(() => 'underline'),
  colour: span((mark) => `c-${mark.attrs.name}`),
  highlight: span((mark) => `hl-${mark.attrs.name}`),
  font: span((mark) => `f-${mark.attrs.name}`),
  size: span((mark) => `s-${mark.attrs.name}`),
};

const serializer = new MarkdownSerializer({
  ...defaultMarkdownSerializer.nodes,
  bullet_list(state, node) {
    // A list whose items are single lines (with lists under them) is written tight: a plain indented list, with no blank lines.
    let plain = true;
    node.forEach((item) => item.forEach((child, _o, i) => { if (i > 0 && !['bullet_list', 'ordered_list'].includes(child.type.name)) plain = false; }));
    state.renderList(plain ? node.type.create({ ...node.attrs, tight: true }, node.content) : node, '  ', () => (node.firstChild?.attrs.checked !== null ? '- ' : '* '));
  },
  list_item(state, node) {
    if (node.attrs.checked !== null) state.write(node.attrs.checked ? '[x] ' : '[ ] ');
    state.renderContent(node);
  },
  file_card(state, node) {
    state.write(`[${state.esc(node.attrs.name)}](${node.attrs.href})`);
    state.closeBlock(node);
  },
  page_link(state, node) {
    state.write(`[${state.esc(node.attrs.label || 'link')}](${hrefOf(node.attrs)})`);
  },
  due_date(state, node) {
    state.write(`@${node.attrs.day}`);
  },
  block_ref(state, node) {
    state.write(`((${node.attrs.id}))`);
  },
  board_block(state, node) {
    state.write(`[${state.esc(node.attrs.title || 'Board')}](/boards/${node.attrs.id})`);
    state.closeBlock(node);
  },
  // A kept piece writes its own lines back, unchanged.
  kept_table: keptLines,
  kept_details: keptLines,
  kept_anchor: keptLines,
}, markSigns);

// Links read from Markdown become what the editor shows: a line that is nothing but a
// link to a kept file becomes a file card, and a link to a page of the app becomes a
// page link.
function withFileCards(node) {
  if (node.type === schema.nodes.paragraph && node.childCount === 1) {
    const only = node.firstChild;
    const link = only.isText && only.marks.find((mark) => mark.type === schema.marks.link);
    if (link && isFileHref(link.attrs.href)) return schema.nodes.file_card.create({ href: link.attrs.href, name: only.text });
    const board = link && /^\/boards\/([0-9a-f-]{36})$/.exec(link.attrs.href ?? '');
    if (board && moduleOn('writing')) return schema.nodes.board_block.create({ id: board[1], title: only.text });
  }
  if (node.isLeaf) return node;
  if (node.isTextblock) return moduleOn('writing') ? withBlockRefs(withPageLinks(node)) : withPageLinks(node);
  const children = [];
  node.forEach((child) => children.push(withFileCards(child)));
  const copy = node.copy(Fragment.fromArray(children));
  return copy.type === schema.nodes.list_item ? asTask(copy) : copy;
}

// A list item whose words start with [ ] or [x] is a task: the signs become its checkbox.
const TASK_START = /^\[( |x|X)\](?: |$)/;
function asTask(item) {
  const paragraph = item.firstChild;
  const first = paragraph?.type === schema.nodes.paragraph ? paragraph.firstChild : null;
  const match = first?.isText ? TASK_START.exec(first.text) : null;
  if (!match) return item;
  const rest = first.text.slice(match[0].length);
  const words = rest ? paragraph.content.replaceChild(0, schema.text(rest, first.marks)) : paragraph.content.cut(first.nodeSize);
  return item.type.create({ checked: match[1] !== ' ' }, item.content.replaceChild(0, withDueDates(paragraph.copy(words))));
}

// In a task's words, @2026-10-30 is its due date: a chip.
const DUE_IN_TEXT = /(^|\s)@(\d{4}-\d{2}-\d{2})(?=\s|$)/g;
function withDueDates(block) {
  const children = [];
  block.forEach((child) => {
    if (!child.isText) { children.push(child); return; }
    let at = 0;
    for (const match of child.text.matchAll(DUE_IN_TEXT)) {
      const start = match.index + match[1].length;
      if (start > at) children.push(schema.text(child.text.slice(at, start), child.marks));
      children.push(schema.nodes.due_date.create({ day: match[2] }));
      at = start + match[2].length + 1;
    }
    if (at < child.text.length) children.push(at ? schema.text(child.text.slice(at), child.marks) : child);
  });
  return block.copy(Fragment.fromArray(children));
}

// Whether the cursor is in a task's words.
function inTaskLine(state) {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type === schema.nodes.list_item) return node.attrs.checked !== null;
  }
  return false;
}

// In a task, @ and a date with a space after it (@friday , @12 oct ) becomes its due date.
const dueRule = new InputRule(/(?:^|\s)@([a-zA-Z0-9 -]{1,24})\s$/, (state, match, start, end) => {
  if (!inTaskLine(state)) return null;
  const day = parseDue(match[1]);
  if (!day) return null;
  const at = start + match[0].indexOf('@');
  return state.tr.replaceWith(at, end, [schema.nodes.due_date.create({ day }), schema.text(' ')]);
});

// In the words, ((bullet id)) is a link to a bullet.
const BLOCK_REF_IN_TEXT = /\(\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)\)/g;
function withBlockRefs(block) {
  const children = [];
  block.forEach((child) => {
    if (!child.isText || !BLOCK_REF_IN_TEXT.test(child.text)) { BLOCK_REF_IN_TEXT.lastIndex = 0; children.push(child); return; }
    BLOCK_REF_IN_TEXT.lastIndex = 0;
    let at = 0;
    for (const match of child.text.matchAll(BLOCK_REF_IN_TEXT)) {
      if (match.index > at) children.push(schema.text(child.text.slice(at, match.index), child.marks));
      children.push(schema.nodes.block_ref.create({ id: match[1] }));
      at = match.index + match[0].length;
    }
    if (at < child.text.length) children.push(schema.text(child.text.slice(at), child.marks));
  });
  return block.copy(Fragment.fromArray(children));
}

function withPageLinks(block) {
  const children = [];
  let open = null; // a page link being gathered from text pieces that share its link
  block.forEach((child) => {
    const link = child.isText && child.marks.find((mark) => mark.type === schema.marks.link);
    const page = link && pageOf(link.attrs.href);
    if (page && open && open.href === link.attrs.href) { open.label += child.text; return; }
    if (open) { children.push(schema.nodes.page_link.create({ ...open.page, label: open.label })); open = null; }
    if (page) open = { href: link.attrs.href, page, label: child.text };
    else children.push(child);
  });
  if (open) children.push(schema.nodes.page_link.create({ ...open.page, label: open.label }));
  return block.copy(Fragment.fromArray(children));
}

export const toMarkdown = (doc) => serializer.serialize(doc);
// A file card can't hold the cursor, so the text never ends with one: there is always
// a line after it to go on writing.
const lineAfterLastCard = (doc) => (doc.lastChild?.type === schema.nodes.file_card
  ? doc.copy(doc.content.append(Fragment.from(schema.nodes.paragraph.create())))
  : doc);

export const fromMarkdown = (text) => lineAfterLastCard(withFileCards(parser.parse(text)));

// **text** and *text*: the signs go, the formatting stays.
function markRule(pattern, markType) {
  return new InputRule(pattern, (state, match, start, end) => {
    const tr = state.tr.replaceWith(start, end, schema.text(match[1], [...state.storedMarks ?? [], markType.create()]));
    return tr.removeStoredMark(markType);
  });
}

// Makes the line at `pos` a task: a list item gets a checkbox, any other line becomes a
// one-line task list. Returns the transaction, or null when it can't be done there.
function taskAt(tr, pos, checked = false) {
  const $pos = tr.doc.resolve(pos);
  const item = $pos.depth > 1 ? $pos.node(-1) : null;
  if (item?.type === schema.nodes.list_item && $pos.index(-1) === 0) {
    return tr.setNodeMarkup($pos.before(-1), null, { ...item.attrs, checked: item.attrs.checked ?? checked });
  }
  const range = $pos.blockRange();
  const wrapping = range && findWrapping(range, schema.nodes.bullet_list, { tight: true });
  if (!wrapping) return null;
  return tr.wrap(range, wrapping.map((w) => (w.type === schema.nodes.list_item ? { type: w.type, attrs: { checked } } : w)));
}

// The slash menu's Todo list.
export function makeTask(state, dispatch) {
  const tr = taskAt(state.tr, state.selection.from);
  if (!tr) return false;
  dispatch?.(tr.scrollIntoView());
  return true;
}

// [] or [ ] (or [x]) and a space at the start of a line make it a task.
const taskRule = new InputRule(/^\s*\[( |x|X)?\]\s$/, (state, match, start, end) => taskAt(state.tr.delete(start, end), start, Boolean(match[1]?.trim())));

// Enter in a task starts a new open task (in a done one too); in a plain list, a plain item.
function splitItem(state, dispatch) {
  const { $from } = state.selection;
  let item = null;
  for (let depth = $from.depth; depth > 0 && !item; depth--) if ($from.node(depth).type === schema.nodes.list_item) item = $from.node(depth);
  return splitListItem(schema.nodes.list_item, item && item.attrs.checked !== null ? { checked: false } : undefined)(state, dispatch);
}

// Backspace at the very start of a task takes its checkbox away (the line stays).
function uncheckAtStart(state, dispatch) {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset > 0 || $from.depth < 2) return false;
  const item = $from.node(-1);
  if (item.type !== schema.nodes.list_item || item.attrs.checked === null || $from.index(-1) !== 0) return false;
  dispatch?.(state.tr.setNodeMarkup($from.before(-1), null, { ...item.attrs, checked: null }));
  return true;
}

const baseRules = [
    textblockTypeInputRule(/^(#{1,3})\s$/, schema.nodes.heading, (match) => ({ level: match[1].length })),
    wrappingInputRule(/^\s*([-+*])\s$/, schema.nodes.bullet_list),
    wrappingInputRule(/^(\d+)\.\s$/, schema.nodes.ordered_list, (match) => ({ order: Number(match[1]) }),
      (match, node) => node.childCount + node.attrs.order === Number(match[1])),
    wrappingInputRule(/^\s*>\s$/, schema.nodes.blockquote),
    markRule(/(?:\*\*|__)([^*_\s](?:[^*_]*[^*_\s])?)(?:\*\*|__)$/, schema.marks.strong),
    markRule(/(?<![*\w])\*([^*\s](?:[^*]*[^*\s])?)\*$/, schema.marks.em),
    markRule(/(?<![_\w])_([^_\s](?:[^_]*[^_\s])?)_$/, schema.marks.em),
    markRule(/~~([^~\s](?:[^~]*[^~\s])?)~~$/, schema.marks.strike),
];

const keys = keymap({
  'Mod-z': undo,
  'Shift-Mod-z': redo,
  'Mod-y': redo,
  'Mod-b': toggleMark(schema.marks.strong),
  'Mod-i': toggleMark(schema.marks.em),
  'Mod-u': toggleMark(schema.marks.underline),
  'Mod-Shift-s': toggleMark(schema.marks.strike),
  Backspace: chainCommands(undoInputRule, uncheckAtStart),
  Enter: splitItem,
  Tab: sinkListItem(schema.nodes.list_item),
  'Shift-Tab': liftListItem(schema.nodes.list_item),
  'Shift-Enter': chainCommands(exitCode, (state, dispatch) => {
    dispatch?.(state.tr.replaceSelectionWith(schema.nodes.hard_break.create()).scrollIntoView());
    return true;
  }),
});

// "Start writing" while the note has nothing in it. A line holding only a link, picture or chip has no text but is not
// empty: the hint was drawn over it (D, 14 Dec 2026: a link to the note of a PDF's words, alone in a new note).
const isEmptyDoc = (state) => state.doc.childCount <= 1 && state.doc.firstChild?.type === schema.nodes.paragraph && state.doc.firstChild.childCount === 0;
const placeholder = new Plugin({
  props: {
    attributes: (state) => (isEmptyDoc(state) ? { class: 'is-empty' } : {}),
  },
});

// Files pasted, dropped or picked into the text: each is sent to the server (which keeps
// it once, by its fingerprint) and then put where it was dropped, as a picture for images
// and a file card for anything else. The spot is followed while the file is on its way, so
// typing meanwhile doesn't move it to the wrong place. With no spot (a file let go
// outside the text), it goes at the end.
const filesKey = new PluginKey('files');
let nextFile = 0;

const hasFiles = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');

// A PDF or a picture asks first what to do with it (public/file-choice.js; D, 14 Dec 2026): keep it, keep it and make a
// note of its words, or make a note of its words only. A note of the words goes in as a link to it, on its own line after
// the file (or where the file would have gone). One file is asked about at a time.
// A blank new note (no title, no text; fillPage, given by the note page) takes the words itself instead, and the file's
// name as its title, so there is no second note (D, 14 Dec 2026: "I clicked New Note… and dragged a PDF onto it").
async function insertFiles(view, files, pos) {
  const { onProblem, fillPage } = filesKey.get(view.state).spec;
  const blank = () => Boolean(fillPage?.canFill()) && isEmptyDoc(view.state);
  for (const file of files) {
    const id = nextFile++;
    view.dispatch(view.state.tr.setMeta(filesKey, { add: id, pos }));
    const forget = () => { if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(filesKey, { remove: id })); };
    const choice = await askAboutFile(file);
    if (view.isDestroyed) return;
    if (!choice) { forget(); continue; }
    let kept = null;
    if (choice !== 'words') {
      try {
        kept = await api.uploadFile(file);
      } catch (err) {
        forget();
        onProblem?.(`“${file.name}” couldn't be added: ${err.message}`);
        continue;
      }
    }
    let note = null;
    if (choice !== 'keep') {
      const done = readingLine(file.name || 'the file');
      try {
        if (blank()) {
          const got = await api.fileWords(file, kept?.url ?? null, { make: false });
          if (view.isDestroyed) { done(); return; }
          if (blank()) {
            done();
            fillWith(view, id, kept, got);
            fillPage.fill(got.title);
            continue;
          }
          note = await request('POST', '/api/notes', { title: got.title, body: got.body }); // written in meanwhile: a note of its own
        } else {
          note = (await api.fileWords(file, kept?.url ?? null)).note;
        }
      } catch (err) { onProblem?.(`The words of “${file.name}” couldn't be read: ${err.message}`); }
      done();
    }
    if (view.isDestroyed) return;
    placeFile(view, id, kept, note);
  }
}

// Puts a kept file (and a link to the note of its words) where it was dropped, then forgets the spot.
function placeFile(view, id, kept, note) {
  const at = filesKey.getState(view.state).get(id);
  let tr = view.state.tr;
  let after = at ?? tr.doc.content.size;
  if (kept) {
    const picture = kept.type.startsWith('image/');;
    const node = picture
      ? schema.nodes.image.create({ src: kept.url, alt: kept.name, title: kept.name })
      : schema.nodes.file_card.create({ href: kept.url, name: kept.name });
    const end = tr.doc.content.size;
    const atEnd = () => tr.insert(end, picture ? schema.nodes.paragraph.create(null, node) : node);
    try {
      if (at === null) tr = atEnd();
      else tr = picture ? tr.insert(at, node) : tr.replaceRangeWith(at, at, node);
    } catch {
      tr = atEnd();
    }
    if (tr.doc.lastChild?.type === schema.nodes.file_card) {
      tr = tr.insert(tr.doc.content.size, schema.nodes.paragraph.create());
    }
    after = tr.mapping.map(at ?? end, 1);
    // Writing goes on right after what was added.
    try { tr = tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(after + (picture ? 0 : 1), tr.doc.content.size)))); } catch { /* keep the cursor */ }
  }
  if (note) tr = linkNoteAfter(tr, after, note);
  view.dispatch(tr.setMeta(filesKey, { remove: id }));
}

// A blank note takes the words itself: the kept file first (a picture, or a file card), then the words.
function fillWith(view, id, kept, { body }) {
  const picture = kept && kept.type.startsWith('image/');
  const name = (kept?.name ?? '').replace(/[\\[\]"]/g, '');
  const top = !kept ? '' : picture ? `![${name}](${kept.url} "${name}")\n\n` : `[${name}](${kept.url})\n\n`;
  const doc = fromMarkdown(`${top}${body}`);
  view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, doc.content).setMeta(filesKey, { remove: id }));
}

// A line with a link to the note of a file's words, after the block that holds pos (or at the end).
function linkNoteAfter(tr, pos, note) {
  const line = schema.nodes.paragraph.create(null, schema.nodes.page_link.create({ kind: 'note', id: note.id, label: note.title }));
  let at = tr.doc.content.size;
  try {
    const $pos = tr.doc.resolve(Math.min(pos, tr.doc.content.size));
    if ($pos.depth >= 1) at = $pos.after(1);
    else if ($pos.nodeAfter) at = pos + $pos.nodeAfter.nodeSize;
  } catch { /* at the end */ }
  return tr.insert(at, line);
}

// Opens the computer's file picker (the slash menu's Image, File and PDF) and puts what
// is picked where the cursor is.
export function pickFiles(view, accept = '') {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  if (accept) input.accept = accept;
  input.addEventListener('change', () => {
    if (input.files.length) insertFiles(view, [...input.files], view.state.selection.from);
  });
  input.click();
}

// A file let go anywhere on the page, outside any editor, goes into this editor at the
// end (a note's or an entry's text, the journal's write box). Returns how to stop.
// Files from elsewhere (dropped on a journal day, then opened in a new entry) go at the end.
export const addFiles = (view, files) => insertFiles(view, files, null);

export function catchPageDrops(view) {
  const over = (event) => {
    if (!hasFiles(event) || event.target.closest?.('.ProseMirror')) return;
    event.preventDefault();
    view.dom.classList.add('is-drop-target');
  };
  const leave = (event) => { if (!event.relatedTarget) view.dom.classList.remove('is-drop-target'); };
  const drop = (event) => {
    view.dom.classList.remove('is-drop-target');
    if (!hasFiles(event) || event.target.closest?.('.ProseMirror')) return;
    event.preventDefault();
    insertFiles(view, [...event.dataTransfer.files], null);
  };
  document.addEventListener('dragover', over);
  document.addEventListener('dragleave', leave);
  document.addEventListener('drop', drop);
  return () => {
    document.removeEventListener('dragover', over);
    document.removeEventListener('dragleave', leave);
    document.removeEventListener('drop', drop);
  };
}

function filesPlugin(onProblem, fillPage = null) {
  return new Plugin({
    key: filesKey,
    onProblem,
    fillPage,
    state: {
      init: () => new Map(),
      apply(tr, spots) {
        const meta = tr.getMeta(filesKey);
        // -1: words typed right at the spot go after it, so the file stays where it was dropped.
        const moved = new Map([...spots].map(([id, pos]) => [id, pos === null ? null : tr.mapping.map(pos, -1)]));
        if (meta?.add !== undefined) moved.set(meta.add, meta.pos);
        if (meta?.remove !== undefined) moved.delete(meta.remove);
        return moved;
      },
    },
    props: {
      handlePaste(view, event) {
        const files = [...(event.clipboardData?.files ?? [])];
        if (!files.length) return false;
        event.preventDefault();
        insertFiles(view, files, view.state.selection.from);
        return true;
      },
      // Handled before the editor's own drop, which ignores a file let go in the empty
      // space below the text (the browser would then open the file instead).
      handleDOMEvents: {
        dragover(view, event) {
          if (!hasFiles(event)) return false;
          event.preventDefault();
          view.dom.classList.add('is-drop-target');
          return true;
        },
        dragleave(view, event) {
          if (!view.dom.contains(event.relatedTarget)) view.dom.classList.remove('is-drop-target');
          return false;
        },
        drop(view, event) {
          view.dom.classList.remove('is-drop-target');
          const files = [...(event.dataTransfer?.files ?? [])];
          if (!files.length) return false;
          event.preventDefault();
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null;
          insertFiles(view, files, at);
          return true;
        },
      },
    },
  });
}

// ---- How pictures and file cards look in the text ----

export function fileSize(bytes) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

// The kind shown on a file card: PDF, ZIP, DOCX… from the type or the name's ending.
export function fileKind(name, type = '') {
  if (type === 'application/pdf') return 'PDF';
  const ending = /\.([a-z0-9]{1,4})$/i.exec(name ?? '');
  return ending ? ending[1].toUpperCase() : 'FILE';
}

const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

// A picture: as wide as the text allows and at most a set height, its name under it.
// Clicking it opens it full size in a new tab.
function pictureView(node, view, getPos) {
  const dom = make('span', 'note-picture');
  dom.contentEditable = 'false';
  const img = make('img');
  img.src = node.attrs.src;
  img.alt = node.attrs.alt ?? '';
  img.title = 'Click to see it full size';
  const caption = make('span', 'note-picture-name', node.attrs.alt || node.attrs.title || '');
  dom.append(img, caption);
  img.addEventListener('click', () => window.open(node.attrs.src, '_blank', 'noopener'));
  // A kept picture has a quiet "Lift the words" under it (D, 14 Dec 2026): a note of the words in it, linked on the
  // line after. Only where this computer can read words, and only while the page can be written in.
  const kept = /^\/files\/([0-9a-f]{64})$/.exec(node.attrs.src ?? '');
  if (kept && view?.editable && typeof getPos === 'function') {
    canReadWords().then((ready) => {
      if (!ready || view.isDestroyed) return;
      const lift = make('button', 'button button-quiet note-picture-lift', 'Lift the words');
      lift.type = 'button';
      lift.title = 'Makes a note of the words in this picture. The picture stays.';
      lift.addEventListener('mousedown', (event) => event.preventDefault());
      lift.addEventListener('click', async () => {
        lift.disabled = true;
        lift.textContent = 'Reading the words…';
        try {
          const { note } = await api.fileWordsOfKept(kept[1]);
          if (view.isDestroyed) return;
          const pos = getPos();
          if (typeof pos === 'number') view.dispatch(linkNoteAfter(view.state.tr, pos, note));
          lift.textContent = 'Note made';
        } catch (err) {
          lift.disabled = false;
          lift.textContent = 'Lift the words';
          lift.title = `The words couldn't be read: ${err.message}`;
        }
      });
      dom.append(lift);
    });
  }
  return { dom, ignoreMutation: () => true, stopEvent: (event) => Boolean(event.target.closest?.('.note-picture-lift')) };
}

// A link to a page: a small shape for what it points at (▭ a note, 31 the journal) and
// the page's current name, so a renamed note shows its new name everywhere. Clicking it
// opens the page; ⌘-click opens it in a new tab.
const pageNames = new Map(); // what each link shows, asked of the server once per page

const shortDay = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

// A bullet link (Writing 2): the bullet's words as they are now, underlined, opening its note at that bullet; a bullet that is gone reads
// "Removed passage". A link alone in its line is an embed: the bullet and what is under it, in a frame with the note's name. Both are
// drawn from the bullet's row every time the text is shown, never from a copy.
const bulletCache = new Map(); // id → { at, promise }
export function bulletOf(id, { fresh = false } = {}) {
  const hit = bulletCache.get(id);
  if (hit && !fresh && Date.now() - hit.at < 4000) return hit.promise;
  const promise = fetch(`/api/bullets/${id}`).then((res) => (res.ok ? res.json() : undefined)).then((b) => (b && b.removed ? null : b)).catch(() => undefined);
  bulletCache.set(id, { at: Date.now(), promise });
  return promise;
}
const hrefOfBullet = (b) => `/notes/${b.note_id}?bullet=${b.id}`;

function blockRefView(node, view, getPos) {
  const id = node.attrs.id;
  const dom = make('span', 'block-ref');
  dom.contentEditable = 'false';
  let embed = false;
  const open = (href) => (event) => {
    event.preventDefault();
    if (event.metaKey || event.ctrlKey) window.open(href, '_blank', 'noopener');
    else document.dispatchEvent(new CustomEvent('app-navigate', { detail: href }));
  };
  const draw = async () => {
    dom.classList.toggle('is-embed', embed);
    dom.replaceChildren(make('span', 'block-ref-words', '…'));
    const b = await bulletOf(id);
    if (b === undefined) return; // not reachable now: it stays as it was
    if (!b) {
      dom.classList.add('is-missing');
      dom.replaceChildren(make('span', 'block-ref-words', 'Removed passage'));
      return;
    }
    dom.classList.remove('is-missing');
    if (!embed) {
      const link = make('a', 'block-ref-link', b.text || 'Untitled bullet');
      link.href = hrefOfBullet(b);
      link.title = `In ${b.note_title}`;
      link.addEventListener('click', open(link.getAttribute('href')));
      dom.replaceChildren(link);
      return;
    }
    const frame = make('span', 'block-embed');
    frame.append(make('span', 'block-embed-words', b.text));
    if (b.children.length) {
      const list = make('span', 'block-embed-children');
      for (const c of b.children) { const row = make('span', 'block-embed-child', c.text); row.style.marginLeft = `calc(${c.depth} * var(--space-4))`; list.append(row); }
      frame.append(list);
    }
    const from = make('a', 'block-embed-from', `From ${b.note_title}`);
    from.href = hrefOfBullet(b);
    from.addEventListener('click', open(from.getAttribute('href')));
    frame.append(from);
    dom.replaceChildren(frame);
  };
  const lone = (decorations) => decorations.some((d) => String(d.type.attrs?.class ?? '').includes('block-embed-slot'));
  try { const parent = view.state.doc.resolve(getPos()).parent; embed = parent.type === schema.nodes.paragraph && parent.childCount === 1; } catch { embed = false; }
  void draw();
  return {
    dom,
    ignoreMutation: () => true,
    stopEvent: (event) => event.type === 'click' || event.type === 'mousedown',
    update(next, decorations) {
      if (next.type !== node.type || next.attrs.id !== id) return false;
      const now = lone(decorations);
      if (now !== embed) { embed = now; void draw(); }
      return true;
    },
  };
}

// Marks a link that stands alone in its line, so it is drawn as an embed.
const blockRefPlugin = () => new Plugin({
  props: {
    decorations(state) {
      const decorations = [];
      state.doc.descendants((node, pos) => {
        if (node.type === schema.nodes.paragraph && node.childCount === 1 && node.firstChild.type === schema.nodes.block_ref) {
          decorations.push(Decoration.node(pos + 1, pos + 2, { class: 'block-embed-slot' }));
        }
      });
      return DecorationSet.create(state.doc, decorations);
    },
  },
});

// A board in the note: the canvas, drawn from the board's rows. Everything inside it is the board's own (pressing, dragging, typing).
function boardBlockView(node) {
  const dom = make('div', 'board-block');
  dom.contentEditable = 'false';
  const host = make('div', 'board-host');
  dom.append(host);
  let mounted = null;
  mountBoard(host, node.attrs.id, { onOpen: (board) => document.dispatchEvent(new CustomEvent('app-navigate', { detail: `/boards/${board.id}` })) }).then((m) => { mounted = m; });
  return {
    dom,
    stopEvent: () => true,
    ignoreMutation: () => true,
    update: (next) => next.type === node.type && next.attrs.id === node.attrs.id,
    destroy() { mounted?.destroy(); },
  };
}

// "Whiteboard" in the slash menu: a new board for this note, put under the line. Made on the server first, so it is there when it shows.
const makeBoardCommand = (boards) => (state, dispatch, view) => {
  void (async () => {
    let board;
    try { board = await boards.create(); } catch { return; }
    const { $from } = view.state.selection;
    const at = $from.depth > 0 ? $from.after() : $from.pos;
    const nodes = [schema.nodes.board_block.create({ id: board.id, title: board.title || 'Board' })];
    if (at >= view.state.doc.content.size) nodes.push(schema.nodes.paragraph.create());
    view.dispatch(view.state.tr.insert(at, nodes).scrollIntoView());
  })();
  return true;
};

function pageLinkView(node) {
  const { kind, id, label } = node.attrs;
  const href = hrefOf(node.attrs);
  const dom = make('a', 'page-link');
  dom.href = href;
  dom.contentEditable = 'false';
  let shape = linkShape(kind, label);
  const words = make('span', 'page-link-words', label || (kind === 'day' ? shortDay(id) : '…'));
  dom.append(shape, words);
  const key = `${kind}:${id}`;
  if (!pageNames.has(key)) pageNames.set(key, fetch(`/api/links/target?kind=${kind}&id=${id}`).then((res) => res.json()).catch(() => null));
  pageNames.get(key).then((target) => {
    if (!target) return;
    if (!target.exists) {
      dom.classList.add('is-missing');
      dom.title = 'This page was deleted. It can be brought back from Recently deleted.';
      return;
    }
    words.textContent = kind === 'day' ? shortDay(id) : target.title;
    if (kind === 'person' || kind === 'company' || kind === 'life') {
      const fresh = linkShape(kind, target.title, target.life_kind);
      shape.replaceWith(fresh);
      shape = fresh;
    }
  });
  dom.addEventListener('click', (event) => {
    event.preventDefault();
    if (event.metaKey || event.ctrlKey) window.open(href, '_blank', 'noopener');
    else document.dispatchEvent(new CustomEvent('app-navigate', { detail: href }));
  });
  return { dom, ignoreMutation: () => true, stopEvent: (event) => event.type === 'click' };
}

// A table or an expandable part in the text: shown as it is, never typed in. An expandable part opens and closes, and
// that is not an edit.
function keptView(node) {
  const dom = node.type.spec.toDOM(node);
  dom.contentEditable = 'false';
  return {
    dom,
    ignoreMutation: () => true,
    stopEvent: (event) => event.type !== 'dragstart' && Boolean(event.target.closest?.('summary, a, .kept-details-inside, table')),
    update: (next) => next.type === node.type && next.attrs.source === node.attrs.source,
  };
}

// A link to a place in the same text (#turn-49): a click moves there.
const jumpLinks = () => new Plugin({
  view(view) {
    const click = (event) => {
      const link = event.target.closest?.('a[href^="#"]');
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      jumpTo(view.dom, link.getAttribute('href'));
    };
    view.dom.addEventListener('click', click);
    return { destroy: () => view.dom.removeEventListener('click', click) };
  },
});

// A due date in a task: a chip that says the day (Today, Tomorrow, Fri, Oct 30).
function dueDateView(node) {
  const dom = make('span', 'due-chip', dueLabel(node.attrs.day));
  dom.contentEditable = 'false';
  dom.title = `Due ${node.attrs.day}`;
  return { dom, ignoreMutation: () => true };
}

// A task in the text: a checkbox in front of its words. Clicking the box ticks it (or
// takes the tick away); the line is saved like any change.
function listItemView(node, view, getPos) {
  if (node.attrs.checked === null) {
    const li = document.createElement('li');
    li.classList.toggle('is-folded', Boolean(node.attrs.folded));
    return {
      dom: li,
      contentDOM: li,
      ignoreMutation: (mutation) => mutation.type === 'attributes' && mutation.target === li && mutation.attributeName === 'class', // a mark from outside (the one found) is not an edit
      update(next) {
        if (next.type !== node.type || next.attrs.checked !== null) return false;
        li.classList.toggle('is-folded', Boolean(next.attrs.folded));
        return true;
      },
    };
  }
  const li = make('li', 'task-line');
  const box = make('button', 'task-box');
  box.type = 'button';
  box.contentEditable = 'false';
  box.setAttribute('role', 'checkbox');
  box.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-7"/></svg>';
  const words = make('div', 'task-words');
  li.append(box, words);
  const draw = () => {
    li.dataset.checked = String(node.attrs.checked);
    box.setAttribute('aria-checked', String(node.attrs.checked));
    box.setAttribute('aria-label', node.attrs.checked ? 'Done. Untick' : 'Tick when done');
  };
  draw();
  box.addEventListener('mousedown', (event) => event.preventDefault());
  box.addEventListener('click', () => {
    const pos = getPos();
    const current = view.state.doc.nodeAt(pos);
    if (current) view.dispatch(view.state.tr.setNodeMarkup(pos, null, { ...current.attrs, checked: !current.attrs.checked }));
  });
  return {
    dom: li,
    contentDOM: words,
    update(next) {
      if (next.type !== node.type || next.attrs.checked === null) return false;
      node = next;
      draw();
      return true;
    },
    stopEvent: (event) => box.contains(event.target),
    // The box, and marks on the line itself (a task opened from the Tasks page), are not the text.
    ignoreMutation: (mutation) => box.contains(mutation.target) || (mutation.type === 'attributes' && mutation.target === li),
  };
}

// Names change: the next link drawn asks again.
export const forgetPageNames = () => pageNames.clear();

// A file that isn't a picture: a card with a page-shaped icon showing its kind, its name,
// kind and size, and Open (a PDF opens in a new tab; other kinds are downloaded).
function fileCardView(node) {
  const { href, name } = node.attrs;
  const dom = make('div', 'file-card');
  dom.contentEditable = 'false';
  const kind = make('span', 'file-card-kind', fileKind(name));
  const text = make('span', 'file-card-text');
  const meta = make('span', 'file-card-meta', '…');
  text.append(make('span', 'file-card-name', name), meta);
  const open = make('a', 'button file-card-open', 'Open');
  open.href = href;
  open.target = '_blank';
  open.rel = 'noopener';
  dom.append(kind, text, open);
  fetch(`/api${href}`).then((res) => (res.ok ? res.json() : Promise.reject(res))).then((file) => {
    kind.textContent = fileKind(file.name, file.type);
    meta.textContent = `${fileKind(file.name, file.type)} · ${fileSize(file.size)}`;
  }).catch(() => { meta.textContent = 'This file is missing'; });
  return {
    dom,
    ignoreMutation: () => true,
    // The Open button is a real link: the browser follows it, not the editor.
    stopEvent: (event) => Boolean(event.target.closest?.('a')),
  };
}

// Puts an editor in `place`, holding `markdown`. `onChange(markdown, text)` runs after
// every change. With `onSubmit`, Enter (or Cmd-Enter) hands the text over instead of
// starting a new line, as in the journal's write box; Shift-Enter still breaks the line.
// With `tasks: false` (My Life's thinking space, which never asks for action), [] stays
// plain text and the slash menu has no Todo list. With `compact: true` (a box in a form, such as a piece of homework):
// how words look, and lists, but no headings, pictures, files or links to the app's pages. Returns the view.
export function createEditor(place, markdown, {
  onChange, onSubmit, onFileProblem, fillPage = null, label = 'Text', placeholderText = 'Start writing', className = 'note-body', tasks = true, outline = null, comments = null, boards = null, compact = false, transformPastedHTML = null,
} = {}) {
  if (compact) return compactEditor(place, markdown, { onChange, label, placeholderText, className, transformPastedHTML });
  const rules = inputRules({ rules: [...baseRules, ...(tasks ? [taskRule, dueRule] : [])] });
  const submit = onSubmit && keymap({
    Enter: () => { onSubmit(); return true; },
    'Mod-Enter': () => { onSubmit(); return true; },
  });
  const view = new EditorView(place, {
    // The slash menu goes first, so that while it is open its keys (arrows, Enter, Escape)
    // win over the editor's own.
    state: EditorState.create({
      doc: fromMarkdown(markdown),
      plugins: [slashMenu(schema, { pickFiles, makeTask: tasks ? makeTask : null, makeBoard: boards ? makeBoardCommand(boards) : null, openPalette }), ...linkMenu(schema), ...(submit ? [submit] : []), ...(outline ? outlinePlugins(outline) : []), ...(comments ? [commentPlugin(comments)] : []), blockRefPlugin(), rules, keys, keymap(baseKeymap), history(), placeholder, filesPlugin(onFileProblem, fillPage), formatBar(), jumpLinks()],
    }),
    attributes: {
      class: className, role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, 'data-placeholder': placeholderText,
    },
    nodeViews: { image: pictureView, file_card: fileCardView, page_link: pageLinkView, block_ref: blockRefView, board_block: boardBlockView, list_item: listItemView, due_date: dueDateView, kept_table: keptView, kept_details: keptView },
    dispatchTransaction(tr) {
      if (view.isDestroyed) return; // a late change after its page was left (seen on the phone): nothing to draw into
      view.updateState(view.state.apply(tr));
      if (tr.docChanged && !tr.getMeta('fold')) onChange?.(toMarkdown(view.state.doc), view.state.doc.textBetween(0, view.state.doc.content.size, ' ', ' '));
    },
  });
  return view;
}

// A box in a form (2026-11-24, the homework and the call's summary in Quest weeks): the bar for how words look, the /
// menu's lists and colours, ~~ and ** as you type; no headings, quotes, pictures, files or links to the app's pages, which
// a student could not open. Anything pasted in that it can't hold becomes plain lines.
const COMPACT_SLASH = ['Text', 'Bullet list', 'Number list', 'Text colour', 'Highlight', 'Date', 'Now'];
const compactRules = baseRules.filter((rule, i) => i !== 0 && i !== 3); // not # (a heading) nor > (a quote)
const COMPACT_BLOCKS = ['paragraph', 'bullet_list', 'ordered_list', 'list_item'];
const COMPACT_INLINE = ['text', 'hard_break'];
const fits = (fragment) => {
  let ok = true;
  fragment.descendants((node) => { if (!COMPACT_BLOCKS.includes(node.type.name) && !COMPACT_INLINE.includes(node.type.name)) ok = false; return ok; });
  return ok;
};
// Pictures go; a link to one of the app's pages keeps its words.
function plainWords(content) {
  const out = [];
  content.forEach((node) => {
    if (COMPACT_INLINE.includes(node.type.name)) out.push(node);
    else if (node.type === schema.nodes.page_link && node.attrs.label) out.push(schema.text(node.attrs.label));
  });
  return Fragment.fromArray(out);
}
function plainBlocks(fragment) {
  const out = [];
  fragment.forEach((node) => {
    if (fits(Fragment.from(node)) && node.type.name !== 'list_item') out.push(node);
    else if (node.isTextblock) out.push(schema.nodes.paragraph.create(null, plainWords(node.content)));
    else if (node.isBlock && !node.isLeaf) out.push(...plainBlocks(node.content));
  });
  return out;
}
function compactEditor(place, markdown, { onChange, label, placeholderText, className, transformPastedHTML }) {
  const view = new EditorView(place, {
    state: EditorState.create({
      doc: schema.nodes.doc.create(null, plainBlocks(fromMarkdown(markdown).content)),
      plugins: [slashMenu(schema, { only: COMPACT_SLASH, openPalette }), inputRules({ rules: compactRules }), keys, keymap(baseKeymap), history(), placeholder, formatBar()],
    }),
    attributes: {
      class: `${className} is-compact`, role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, 'data-placeholder': placeholderText,
    },
    ...(transformPastedHTML ? { transformPastedHTML } : {}), // what comes from outside, tidied first (public/paste-words.js, the mail window)
    transformPasted: (slice) => (fits(slice.content) ? slice : new Slice(Fragment.fromArray(plainBlocks(slice.content)), 0, 0)),
    handleDrop: (_view, event) => hasFiles(event),
    handlePaste: (_view, event) => [...(event.clipboardData?.files ?? [])].length > 0,
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr));
      if (tr.docChanged) onChange?.(toMarkdown(view.state.doc), plainText(toMarkdown(view.state.doc)));
    },
  });
  return view;
}

// The buttons beside an editor (the foot of the mail window): how words look, and the two kinds of list. A press on the list you
// are in takes the line out of it; on the other kind, the list changes kind.
const listAround = (state) => { const { $from } = state.selection; for (let d = $from.depth; d > 0; d--) { const node = $from.node(d); if (node.type === schema.nodes.bullet_list || node.type === schema.nodes.ordered_list) return { node, pos: $from.before(d) }; } return null; };
// A paragraph can hold several lines joined by line breaks (Shift-Enter, or a draft whose lines came in one under the other). A list
// press makes only the lines the cursor or the selection is on into list items: those lines are first made paragraphs of their own, so
// a press on an empty line or one line of a block never puts the bullet on the line above or on the whole block (D, 1 Jan 2027).
const ownLines = (state) => {
  const { $from, $to } = state.selection;
  const tr = state.tr;
  const cuts = [];
  state.doc.nodesBetween($from.start(), $to.end(), (node, pos) => {
    if (!node.isTextblock) return undefined;
    const inside = pos + 1;
    const lo = Math.max($from.pos, inside), hi = Math.min($to.pos, pos + node.nodeSize - 1);
    let before = null, after = null;
    node.forEach((child, offset) => {
      if (child.type !== schema.nodes.hard_break) return;
      const at = inside + offset;
      if (at < lo) before = at;
      else if (at >= hi && after === null) after = at;
      else if (at >= lo && at < hi) cuts.push(at);
    });
    if (before !== null) cuts.push(before);
    if (after !== null) cuts.push(after);
    return false;
  });
  if (!cuts.length) return null;
  // A break at `at` becomes the end of one paragraph and the start of the next: what stood before it stays, what stood after it moves
  // on by one. The cursor is kept on its own line this way (a cursor right after a break would otherwise fall into the wrong one).
  let from = $from.pos, to = $to.pos;
  for (const at of cuts.sort((a, b) => b - a)) {
    tr.delete(at, at + 1).split(at);
    if (from > at) from += 1;
    if (to > at) to += 1;
  }
  return tr.setSelection(TextSelection.create(tr.doc, from, to));
};

const toggleList = (type) => (state, dispatch) => {
  const around = listAround(state);
  if (!around) {
    const split = ownLines(state);
    if (!split) return wrapInList(type)(state, dispatch);
    const next = state.apply(split);
    let wrapped = null;
    if (!wrapInList(type)(next, (tr) => { wrapped = tr; })) return false;
    if (dispatch) { for (const step of wrapped.steps) split.step(step); dispatch(split.scrollIntoView()); }
    return true;
  }
  if (around.node.type === type) return liftListItem(schema.nodes.list_item)(state, dispatch);
  dispatch?.(state.tr.setNodeMarkup(around.pos, type));
  return true;
};
const WORD_COMMANDS = { bold: toggleMark(schema.marks.strong), italic: toggleMark(schema.marks.em), underline: toggleMark(schema.marks.underline), bullets: toggleList(schema.nodes.bullet_list), numbers: toggleList(schema.nodes.ordered_list) };
export function dressWords(view, id) { WORD_COMMANDS[id](view.state, view.dispatch, view); view.focus(); }

// Markdown shown, not edited (the Quest page's homework and the call's summary): the same look as in the editor, as
// plain HTML elements. Links open in a new tab.
export function renderMarkdown(markdown) {
  const box = document.createElement('div');
  box.append(DOMSerializer.fromSchema(schema).serializeFragment(fromMarkdown(markdown ?? '').content));
  for (const a of box.querySelectorAll('a[href]')) {
    // A text message already written, with nobody chosen yet (2026-12-26, for the Quest's homework; go Sovran has it too).
    if (/^sms:\?&body=\S+$/i.test(a.getAttribute('href'))) continue;
    if (!/^(https?:|mailto:)/i.test(a.getAttribute('href'))) { a.replaceWith(...a.childNodes); continue; }
    a.target = '_blank';
    a.rel = 'noopener';
  }
  return [...box.childNodes];
}

// Opened from the Tasks page (?task=N): shows the page's Nth task, marked for a moment.
export function showTaskAt(view) {
  const n = Number.parseInt(new URLSearchParams(location.search).get('task') ?? '', 10);
  const line = Number.isNaN(n) ? null : view.dom.querySelectorAll('.task-line')[n];
  if (!line) return;
  line.scrollIntoView({ block: 'center' });
  line.classList.add('is-found');
  setTimeout(() => line.classList.remove('is-found'), 2500);
}

// Puts the cursor at the end of the words and focuses the editor (the Inbox's Edit).
export function focusAtEnd(view) {
  view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
  view.focus();
}

// The first place these words stand as plain words (not in a link, code or a code block) becomes a link to the page
// (suggested links, public/suggest-links.js). Says whether it found them.
export function linkWords(view, words, page) {
  const find = new RegExp(`(?<![\\p{L}\\p{N}])${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u');
  let at = null;
  view.state.doc.descendants((node, pos, parent) => {
    if (at !== null) return false;
    if (node.type.spec.code) return false;
    if (!node.isText || parent?.type.spec.code || node.marks.some((mark) => mark.type.name === 'link' || mark.type.name === 'code')) return true;
    const match = find.exec(node.text);
    if (match) at = pos + match.index;
    return true;
  });
  if (at === null) return false;
  view.dispatch(view.state.tr.replaceWith(at, at + words.length, schema.nodes.page_link.create({ kind: page.kind, id: page.id, label: page.label })));
  return true;
}

// What an editor holds, as Markdown; and emptying it (the write box, after adding).
export const markdownOf = (view) => toMarkdown(view.state.doc);
export const isEmpty = (view) => view.state.doc.textContent.trim() === '' && view.state.doc.childCount <= 1;
export function clearEditor(view) {
  view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, schema.nodes.paragraph.create()));
}
export function setMarkdown(view, markdown) {
  view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, fromMarkdown(markdown).content));
}

// The words of a note without the Markdown signs, for cards, rows and counting.
const SPAN_IN_TEXT = /\[([^[\]]*)\]\{(?:\s*\.[a-z-]+)+\s*\}/g;
export function plainText(markdown) {
  let text = markdown;
  // [words]{.c-red} and links, innermost first (a link can sit inside coloured words, and coloured words in a link).
  for (let before = ''; before !== text;) { before = text; text = text.replace(SPAN_IN_TEXT, '$1').replace(/(?<!!)\[([^[\]]*)\]\([^)]*\)/g, '$1'); }
  return text
    .replace(/\\\n/g, ' ')
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-+*]\s+|\d+[.)]\s+)/gm, '')
    .replace(/^\[( |x|X)\](?: |$)/gm, '')
    .replace(DUE_IN_TEXT, (_, before, day) => `${before}${dueLabel(day)}`)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|\*|_|`|~~)(?=\S)([^*_`~]*?\S)\1/g, '$2')
    .replace(/\\([\\`*_{}[\]()#+\-.!>~])/g, '$1');
}
