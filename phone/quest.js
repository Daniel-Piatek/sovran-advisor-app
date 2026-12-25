// Sovran Quest helpers shared by go Sovran's Quest (phone/quest-new.js) and the tests: the homework as Daniel formatted it,
// a call's transcript read as the computer reads it, the key of a week, and a homework piece's Done from the computer's
// shelf. The phone's first Quest screens (2026-11-23) were here; they went when everyone was switched over to the new
// Quest in one go (the owner's launch rule of 28 Nov 2026).

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

// ---- The homework and the summary as Daniel formatted them (2026-11-24, public/format-bar.js on the computer) ----
// The same Markdown as on the computer: paragraphs, - and 1. lists, **bold**, *italic*, ~~strikethrough~~, `code`,
// [words](https://…), and [words]{.underline}, [words]{.c-red} (a colour), [words]{.hl-red} (a highlight). Built as
// elements, never as HTML, so nothing in the words can run.
const COLOURS = 'crimson gold violet red orange yellow green teal blue pink brown grey'.split(' ');
const ESCAPED = /[\\`*_{}[\]()#+\-.!>~]/;
function closeBracket(src, at) { // the ] that closes the [ at `at`, or -1
  let depth = 0;
  for (let i = at; i < src.length; i++) {
    if (src[i] === '\\') { i++; continue; }
    if (src[i] === '[') depth++;
    if (src[i] === ']' && --depth === 0) return i;
  }
  return -1;
}
function closeMark(src, from, mark) {
  for (let i = from; i < src.length; i++) {
    if (src[i] === '\\') { i++; continue; }
    if (src.startsWith(mark, i) && (mark.length > 1 || src[i + 1] !== mark)) return i;
  }
  return -1;
}
const spanTag = (name) => {
  if (name === 'underline') return () => el('u');
  const [, kind, colour] = /^(c|hl)-([a-z]+)$/.exec(name) ?? [];
  if (!COLOURS.includes(colour)) return null;
  return kind === 'c' ? () => el('span', { class: `fc-${colour}` }) : () => el('mark', { class: `hl-${colour}` });
};
const MARKS = { '**': 'strong', __: 'strong', '~~': 's', '*': 'em', _: 'em' };
function inline(src) {
  const out = [];
  let words = '';
  const flush = () => { if (words) out.push(document.createTextNode(words)); words = ''; };
  for (let i = 0; i < src.length;) {
    const c = src[i];
    // A backslash at the end of a line is the computer's line break (Shift-Enter), not a word.
    if (c === '\\' && src[i + 1] === '\n') { flush(); out.push(el('br')); i += 2; continue; }
    if (c === '\\' && i === src.length - 1) { i++; continue; }
    if (c === '\\' && ESCAPED.test(src[i + 1] ?? '')) { words += src[i + 1]; i += 2; continue; }
    if (c === '\n') { flush(); out.push(el('br')); i++; continue; }
    if (c === '[') {
      const end = closeBracket(src, i);
      const rest = end > 0 ? src.slice(end + 1) : '';
      const span = /^\{((?:\s*\.[a-z-]+)+)\s*\}/.exec(rest);
      const makers = span ? span[1].trim().split(/\s+/).map((name) => spanTag(name.slice(1))) : [];
      if (span && makers.every(Boolean)) {
        flush();
        let node = null;
        for (const make of [...makers].reverse()) { const outer = make(); outer.append(...(node ? [node] : inline(src.slice(i + 1, end)))); node = outer; }
        out.push(node);
        i = end + 1 + span[0].length;
        continue;
      }
      const link = end > 0 ? /^\(([^)\s]+)(?:\s+"[^"]*")?\)/.exec(rest) : null;
      if (link) {
        flush();
        const href = safeUrl(link[1]);
        const kids = inline(src.slice(i + 1, end));
        out.push(...(href ? [el('a', textMessage(href) ? { href } : { href, target: '_blank', rel: 'noopener' }, ...kids)] : kids));
        i = end + 1 + link[0].length;
        continue;
      }
    }
    if (c === '`') {
      const end = src.indexOf('`', i + 1);
      if (end > i + 1) { flush(); out.push(el('code', {}, src.slice(i + 1, end))); i = end + 1; continue; }
    }
    const mark = ['**', '__', '~~', '*', '_'].find((m) => src.startsWith(m, i));
    const opens = mark && /\S/.test(src[i + mark.length] ?? '') && !(mark[0] === '_' && /\w/.test(src[i - 1] ?? ''));
    const end = opens ? closeMark(src, i + mark.length, mark) : -1;
    if (end > 0 && /\S/.test(src[end - 1])) {
      flush();
      out.push(el(MARKS[mark], {}, ...inline(src.slice(i + mark.length, end))));
      i = end + mark.length;
      continue;
    }
    words += c;
    i++;
  }
  flush();
  return out;
}
export function richText(markdown) {
  const blocks = [];
  let list = null;
  for (const part of String(markdown ?? '').replace(/\r\n/g, '\n').split(/\n{2,}/)) {
    const lines = part.split('\n');
    const item = (line) => /^\s*(?:[-+*]|\d+[.)])\s+/.test(line);
    if (lines.every((line) => !line.trim() || item(line) || /^\s{2,}\S/.test(line))) {
      for (const line of lines.filter((l) => l.trim())) {
        const ordered = /^\s*\d+[.)]\s+/.test(line);
        if (!item(line) && list) { list.lastChild?.append(el('br'), ...inline(line.trim())); continue; }
        const tag = ordered ? 'ol' : 'ul';
        if (!list || list.tagName.toLowerCase() !== tag) { list = el(tag, { class: 'q-list' }); blocks.push(list); }
        list.append(el('li', {}, ...inline(line.replace(/^\s*(?:[-+*]|\d+[.)])\s+/, '').replace(/^\[( |x|X)\]\s/, ''))));
      }
      continue;
    }
    list = null;
    blocks.push(el('p', {}, ...inline(part.replace(/^#{1,6}\s+/gm, '').replace(/^>\s?/gm, ''))));
  }
  return blocks;
}
// The words alone, for the AI's box and a short summary.
export const plainText = (markdown) => richText(markdown).map((node) => node.textContent).join('\n');

export const weekKey = (group, number) => `${group}-${number}`;
export const labelOf = (week, piece) => `Sovran Quest · ${typeof week === 'object' ? week.label || `Week ${week.number}` : `Week ${week}`} · Homework ${piece}`;
// https only, and a text message already written, with nobody chosen yet (sms:?&body=…; the owner, 25 Dec 2026: in the US
// people text each other): the phone opens its own Messages, the student picks the person and sends it themselves.
const textMessage = (url) => /^sms:\?&body=[^\s]+$/i.test(String(url ?? ''));
const safeUrl = (url) => (/^https:\/\/[^\s]+$/i.test(String(url ?? '')) || textMessage(url) ? url : '');

// A transcript as Google's Gemini notes write it (the same reading as the computer's quest.js transcriptLines):
// "### **00:12:04**" headings for the time, then "**Name Surname:** what was said". → [{ at, who, text }]
export function transcriptLines(text) {
  const lines = [];
  let at = '';
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const time = line.match(/^#{1,4}\s*\**\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*\**\s*$/);
    if (time) { at = time[1]; continue; }
    if (/^#/.test(line)) continue;
    const turn = line.match(/^\*\*([^*:]{1,60}):\*\*\s*(.*)$/) || line.match(/^\*\*([^*]{1,60})\*\*:\s*(.*)$/);
    if (turn) lines.push({ at, who: turn[1].trim(), text: turn[2].trim() });
    else if (lines.length) lines[lines.length - 1].text += ` ${line}`;
    else lines.push({ at, who: '', text: line });
  }
  return lines;
}

// What the student has done on a piece: the computer's word (the shelf), with what was sent from here since.
// shelf: { at, marks: [{ week, piece, done, entries, last }] }; pending: [{ week, piece, done?, entry?, at }]
export function standing(shelf, pending, week, piece) {
  const mark = (shelf?.marks ?? []).find((m) => m.week === week && m.piece === piece) ?? { done: false, entries: 0, last: '' };
  const since = pending.filter((p) => p.week === week && p.piece === piece && (!shelf?.at || p.at > shelf.at));
  const tick = since.filter((p) => typeof p.done === 'boolean').pop();
  const written = since.filter((p) => p.entry);
  return { done: tick ? tick.done : Boolean(mark.done), entries: (mark.entries ?? 0) + written.length, last: written.length ? written.at(-1).at : mark.last ?? '', waiting: written.length };
}
