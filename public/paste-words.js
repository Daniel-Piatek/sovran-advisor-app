// What is pasted from Gmail, Google Docs, Word or a web page keeps its shape and its look (2026-12-27, the mail window; later that
// night the owner's wish: "the colors and … the fonts that I had"): bold, italic, underline, strikethrough, links, lists and lists
// in lists, each colour exactly, Gmail's fonts and its sizes stay; pictures and the gray a web page gives its words go. An email's
// own font is Arial, as Gmail's Sans Serif, so that one needs no mark. It answers clean html, which the editor (public/editor.js) reads.

const SKIP = new Set(['STYLE', 'SCRIPT', 'META', 'TITLE', 'LINK', 'IMG', 'SVG', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'NOSCRIPT']);
const BLOCK = new Set(['DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'TABLE', 'TBODY', 'THEAD', 'TR', 'CENTER', 'BLOCKQUOTE', 'PRE', 'DL', 'DT', 'DD', 'FIGURE', 'LI']);
const OWN_PARAGRAPH = /^(P|H[1-6])$/;

// A colour as its six hex digits. Gray, black and white are no colour: ''. `least`: how far from gray it must be (what lies behind
// words is pale).
let painter = null;
export function exactColour(value, least = 60) {
  painter ??= document.createElement('canvas').getContext('2d');
  painter.save();
  painter.fillStyle = String(value ?? ''); // reads any way of writing a colour; one it can't read leaves the canvas's own black
  const hex = /^#([0-9a-f]{6})$/.exec(painter.fillStyle)?.[1];
  painter.restore();
  if (!hex) return ''; // see-through
  const parts = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return Math.max(...parts) - Math.min(...parts) < least ? '' : hex;
}

// Gmail's fonts, and the ones Word and Google Docs have in common with them, by the first name in the list. Any other font: ''.
const FAMILIES = {
  'times new roman': 'serif', times: 'serif', serif: 'serif', cambria: 'serif', 'courier new': 'mono', courier: 'mono', monospace: 'mono', 'arial black': 'wide', 'arial narrow': 'narrow',
  'comic sans ms': 'comic', garamond: 'garamond', georgia: 'georgia', tahoma: 'tahoma', 'trebuchet ms': 'trebuchet', verdana: 'verdana',
};
export const fontOf = (value) => FAMILIES[String(value ?? '').split(',')[0].replace(/["']/g, '').trim().toLowerCase()] ?? '';
// Gmail says a size as a word or as <font size>, Word and Google Docs in points. A web page's pixels say nothing about an email.
export function sizeOf(value) {
  const pt = /^([\d.]+)pt$/.exec(value)?.[1];
  if (pt) return pt < 9 ? 'small' : pt >= 22 ? 'huge' : pt >= 15 ? 'large' : '';
  return { 'x-small': 'small', 'xx-small': 'small', large: 'large', 'x-large': 'large', 'xx-large': 'huge', 'xxx-large': 'huge', '-webkit-xxx-large': 'huge' }[value] ?? '';
}
const FONT_SIZES = { 1: 'small', 4: 'large', 5: 'large', 6: 'huge', 7: 'huge' };

// The look of the words in `node`, on top of what is around it.
function lookOf(node, look) {
  const next = { ...look };
  const { style, tagName: tag } = node;
  const weight = style?.fontWeight ?? '';
  if (/^(B|STRONG|H[1-6]|TH)$/.test(tag)) next.strong = true;
  if (weight) next.strong = weight === 'bold' || weight === 'bolder' || Number(weight) >= 600;
  if (tag === 'I' || tag === 'EM') next.em = true;
  if (style?.fontStyle) next.em = style.fontStyle === 'italic';
  const line = `${style?.textDecoration ?? ''} ${style?.textDecorationLine ?? ''}`;
  if (tag === 'U' || /underline/.test(line)) next.u = true;
  if (/^(S|DEL|STRIKE)$/.test(tag) || /line-through/.test(line)) next.s = true;
  // Gmail writes a colour, a font and a size as <font color face size>; what the element's own style says comes after it.
  const said = (name) => (tag === 'FONT' ? node.getAttribute(name) : null);
  const colour = style?.color || said('color');
  if (colour && !/^(inherit|currentcolor)$/i.test(colour)) next.colour = exactColour(colour);
  const behind = style?.backgroundColor;
  if (behind && !BLOCK.has(tag) && !OWN_PARAGRAPH.test(tag)) next.behind = exactColour(behind, 24) || (/transparent|, 0\)/.test(behind) ? look.behind : '');
  const font = style?.fontFamily || said('face');
  if (font && font !== 'inherit') next.font = fontOf(font);
  if (style?.fontSize) next.size = sizeOf(style.fontSize); else if (said('size')) next.size = FONT_SIZES[said('size')] ?? '';
  const href = tag === 'A' ? node.getAttribute('href') ?? '' : '';
  if (/^(https?:|mailto:|tel:)/i.test(href)) next.href = href;
  return next;
}

function dressed(text, look) {
  let node = document.createTextNode(text);
  const wrap = (tag, attrs = {}) => { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); el.append(node); node = el; };
  if (look.behind) wrap('mark', { 'data-highlight': look.behind });
  if (look.size) wrap('span', { 'data-size': look.size });
  if (look.font) wrap('span', { 'data-font': look.font });
  if (look.colour && !look.href) wrap('span', { 'data-colour': look.colour });
  if (look.s) wrap('s');
  if (look.u && !look.href) wrap('u'); // a link is underlined anyway
  if (look.em) wrap('em');
  if (look.strong) wrap('strong');
  if (look.href) wrap('a', { href: look.href });
  return node;
}

// The paragraphs and lists in `node`. Lines are gathered as they come: Gmail puts each line in a <div>, and an empty one between
// paragraphs, so lines that follow each other are one paragraph and an empty line starts the next.
function blocksOf(root, look = {}) {
  const out = [];
  let lines = [];
  let line = [];
  const endLine = (empty = false) => {
    while (line.length && line.at(-1).blank) line.pop();
    if (line.length) lines.push(line); else if (empty) endParagraph();
    line = [];
  };
  function endParagraph() {
    if (line.length) endLine();
    if (!lines.length) return;
    const p = document.createElement('p');
    lines.forEach((words, i) => { if (i) p.append(document.createElement('br')); p.append(...words.map((w) => w.node)); });
    out.push(p);
    lines = [];
  }
  const walk = (node, look_) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        const text = child.data.replace(/\s+/g, ' ');
        const words = line.length && !line.at(-1).space ? text : text.trimStart();
        if (words) line.push({ node: dressed(words, look_), blank: !words.trim(), space: words.endsWith(' ') });
      } else if (child.nodeType === 1 && !SKIP.has(child.tagName.toUpperCase())) {
        const tag = child.tagName;
        if (tag === 'BR') endLine(true);
        else if (tag === 'UL' || tag === 'OL') { endParagraph(); const list = listOf(child, lookOf(child, look_)); if (list) out.push(list); } else if (OWN_PARAGRAPH.test(tag)) { endParagraph(); walk(child, lookOf(child, look_)); endParagraph(); } else if (BLOCK.has(tag)) { endLine(); walk(child, lookOf(child, look_)); endLine(); } else {
          if ((tag === 'TD' || tag === 'TH') && line.length) line.push({ node: document.createTextNode(' '), blank: true, space: true });
          walk(child, lookOf(child, look_));
        }
      }
    }
  };
  walk(root, look);
  endParagraph();
  return out;
}

// A list. Gmail and Word put a list in a list beside the line it belongs to, not in it: it goes back under that line.
function listOf(node, look) {
  const list = document.createElement(node.tagName.toLowerCase());
  for (const child of node.children) {
    if (child.tagName === 'UL' || child.tagName === 'OL') {
      const inner = listOf(child, look);
      if (!inner) continue;
      if (!list.lastChild) { const li = document.createElement('li'); li.append(document.createElement('p')); list.append(li); }
      list.lastChild.append(inner);
      continue;
    }
    const blocks = blocksOf(child, lookOf(child, look));
    if (!blocks.length) continue;
    const li = document.createElement('li');
    if (blocks[0].tagName !== 'P') li.append(document.createElement('p'));
    li.append(...blocks);
    list.append(li);
  }
  return list.children.length ? list : null;
}

export function tidyPaste(html) {
  if (/data-pm-slice/.test(html)) return html; // copied from this app's own editor: it is clean, and knows more than html can say
  const box = document.createElement('div');
  box.append(...blocksOf(new DOMParser().parseFromString(html, 'text/html').body));
  return box.innerHTML;
}

// Plain words as the editor's Markdown (a draft from before, or from the assistant): what you typed is never read as a sign, lines
// that start with a dash are a list, and an empty line starts a paragraph.
export function wordsAsMarkdown(text) {
  const safe = (line) => line.replace(/([\\`*_[\]~<&])/g, '\\$1').replace(/^(\s*)([#>+-])/, '$1\\$2').replace(/^(\s*\d+)([.)])(?=\s)/, '$1\\$2');
  return String(text ?? '').replace(/\r\n?/g, '\n').trim().split(/\n{2,}/).map((part) => {
    const lines = part.split('\n');
    const out = [];
    lines.forEach((line, i) => {
      const item = /^\s{0,3}[-•*]\s+(\S.*)$/.exec(line);
      const before = i && /^\s{0,3}[-•*]\s+\S/.test(lines[i - 1]);
      if (item) out.push(`${i && !before ? '\n' : ''}* ${safe(item[1])}`);
      else out.push(`${before ? '\n' : ''}${safe(line.trim())}${i < lines.length - 1 && !/^\s{0,3}[-•*]\s+\S/.test(lines[i + 1]) ? '\\' : ''}`);
    });
    return out.join('\n');
  }).join('\n\n');
}

// A reply's words and the mail quoted under them, apart: → { words, quote }.
export function apartFromQuote(body) {
  const text = String(body ?? '');
  const at = /(?:^|\n)\s*(On [^\n]+ wrote:\n(?:>[^\n]*(?:\n|$))+)\s*$/.exec(text);
  return at ? { words: text.slice(0, at.index).trim(), quote: at[1].trim() } : { words: text.trim(), quote: '' };
}
