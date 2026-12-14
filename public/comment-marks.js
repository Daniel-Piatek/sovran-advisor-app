// Comments on a passage, in the editor (advanced/writing/3): the quoted words of a comment get a quiet dotted underline, found again by
// the words and which occurrence of them it is (so text added above never moves a comment), and selecting words offers to comment on them.
// The comments themselves are rows (comments.js); nothing here touches the note's text.

import { Plugin, PluginKey } from '/vendor/prosemirror-state/dist/index.js';
import { Decoration, DecorationSet } from '/vendor/prosemirror-view/dist/index.js';

export const commentKey = new PluginKey('comments');
const GAP = '\u0000';

// The note's words as one stream, the textblocks joined by a line break, with where every letter is in the document
// (null for the break between blocks; a line break inside one is a break too; anything else that is not a letter, a picture or a link, is a gap). An empty line is left out.
function wordStream(doc) {
  let text = '';
  const at = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (!node.content.size) return false;
    if (text) { text += '\n'; at.push(null); }
    node.forEach((child, offset) => {
      if (child.isText) for (let i = 0; i < child.text.length; i++) { text += child.text[i]; at.push(pos + 1 + offset + i); }
      else if (child.type.name === 'hard_break') { text += '\n'; at.push(pos + 1 + offset); } // a line of a PDF's words
      else { text += GAP; at.push(pos + 1 + offset); }
    });
    return false;
  });
  return { text, at };
}

// The occurrence-th place the words are found, as { from, to }, or null (the words are gone or changed). The words may run
// over more than one line or paragraph (D, 14 Dec 2026: comments on the words of a PDF), joined by line breaks.
export function findAnchor(doc, anchor, occurrence = 0) {
  if (!anchor) return null;
  const { text, at } = wordStream(doc);
  let seen = 0;
  let from = text.indexOf(anchor);
  while (from !== -1) {
    if (seen === occurrence) return { from: at[from], to: at[from + anchor.length - 1] + 1 };
    seen += 1;
    from = text.indexOf(anchor, from + anchor.length);
  }
  return null;
}

export const MAX_ANCHOR = 2000;

// What a selection means for a comment: its words (spaces at either end left out) and which occurrence of them it is.
// null when nothing is selected, or it holds a picture or a link.
export function selectionAnchor(state) {
  const { from, to, empty } = state.selection;
  if (empty) return null;
  const { text, at } = wordStream(state.doc);
  let first = at.findIndex((p) => p !== null && p >= from);
  let last = -1;
  for (let i = at.length - 1; i >= 0; i--) if (at[i] !== null && at[i] < to) { last = i; break; }
  if (first === -1 || last < first) return null;
  while (first <= last && /\s/.test(text[first])) first += 1;
  while (last >= first && /\s/.test(text[last])) last -= 1;
  if (last < first) return null;
  const words = text.slice(first, last + 1);
  if (words.includes(GAP) || words.length > MAX_ANCHOR) return null;
  let occurrence = 0;
  for (let i = text.indexOf(words); i !== -1 && i < first; i = text.indexOf(words, i + words.length)) occurrence += 1;
  return { anchor: words, occurrence, from: at[first], to: at[last] + 1 };
}

export function setComments(view, threads) {
  if (!view || view.isDestroyed) return; // the comments came in after the note was left: nothing to mark
  view.dispatch(view.state.tr.setMeta(commentKey, { threads }).setMeta('addToHistory', false));
}

export function commentPlugin({ onSelect = () => {}, onClick = () => {} } = {}) {
  return new Plugin({
    key: commentKey,
    state: {
      init: () => ({ threads: [] }),
      apply(tr, value) { const meta = tr.getMeta(commentKey); return meta ? { threads: meta.threads } : value; },
    },
    props: {
      decorations(state) {
        const found = [];
        for (const t of commentKey.getState(state).threads) {
          if (t.resolved) continue;
          const at = findAnchor(state.doc, t.anchor, t.occurrence);
          if (at) found.push(Decoration.inline(at.from, at.to, { class: 'has-comment', 'data-comment': t.id }));
        }
        return DecorationSet.create(state.doc, found);
      },
      handleDOMEvents: {
        click(view, event) {
          const mark = event.target instanceof HTMLElement ? event.target.closest('.has-comment') : null;
          if (mark) onClick(mark.getAttribute('data-comment'));
          return false;
        },
      },
    },
    view() {
      let last = null;
      return {
        update(view, prev) {
          if (prev && prev.selection.eq(view.state.selection) && prev.doc.eq(view.state.doc)) return;
          const info = view.hasFocus() ? selectionAnchor(view.state) : null;
          const key = info ? `${info.from}-${info.to}` : null;
          if (key === last) return;
          last = key;
          onSelect(info ? { ...info, rect: view.coordsAtPos(info.to), view } : null);
        },
      };
    },
  });
}
