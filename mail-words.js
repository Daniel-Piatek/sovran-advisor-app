// A mail's words, as they leave (2026-12-27). You write in the app's own editor, which keeps Markdown (public/editor.js). Here that
// Markdown becomes the two versions every formatted mail carries: html, with its look written into each element (a mail program
// drops style sheets), and plain text for the programs that show only that. A new mail and a reply use the same code, and so
// does "See it as they will", so what you see there is exactly what is sent.

import fs from 'node:fs';
import markdownit from 'markdown-it';
import { FONTS, SIZES, isExact, markdownSpans } from './public/markdown-spans.js';

// The twelve colours in their light-theme shades: a mail is read on white.
const shades = (() => {
  const css = fs.readFileSync(new URL('./public/tokens.css', import.meta.url), 'utf8');
  const first = {};
  for (const [, kind, name, value] of css.matchAll(/--(fc|hl)-([a-z]+):\s*(#[0-9a-f]{6})/gi)) first[`${kind}-${name}`] ??= value; // the light theme comes first
  return first;
})();

const md = markdownSpans(markdownit('commonmark', { html: false, breaks: true, linkify: true }).enable(['strikethrough', 'linkify']));
md.linkify.set({ fuzzyLink: false }); // https://… and an address become links; "Settings.Updates" stays words
const { rules } = md.renderer;
const styled = (tag, style) => () => `<${tag} style="${style}">`;
// The room between paragraphs is written out, because every mail program has its own idea of it. In a list there is less.
const inList = (tokens, i) => tokens[i].level > 0;
rules.paragraph_open = (tokens, i) => (tokens[i].hidden ? '' : `<p style="margin:0${inList(tokens, i) ? '' : ' 0 1em'}">`);
rules.paragraph_close = (tokens, i) => (tokens[i].hidden ? (tokens[i + 1]?.type.endsWith('list_open') ? '\n' : '') : '</p>\n');
const listStyle = (tokens, i) => `margin:0${inList(tokens, i) ? '' : ' 0 1em'};padding-left:1.6em`;
rules.bullet_list_open = (tokens, i) => `<ul style="${listStyle(tokens, i)}">\n`;
rules.ordered_list_open = (tokens, i) => { const start = tokens[i].attrGet('start'); return `<ol${start ? ` start="${start}"` : ''} style="${listStyle(tokens, i)}">\n`; };
rules.list_item_open = styled('li', 'margin:.25em 0');
rules.underline_open = () => '<u>';
rules.underline_close = () => '</u>';
const shade = (kind, name) => (isExact(name) ? `#${name}` : shades[`${kind}-${name}`]); // an exact colour goes as it came
rules.colour_open = (tokens, i) => `<span style="color:${shade('fc', tokens[i].attrGet('name')) ?? 'inherit'}">`;
rules.highlight_open = (tokens, i) => `<span style="background-color:${shade('hl', tokens[i].attrGet('name')) ?? 'transparent'}">`;
rules.font_open = (tokens, i) => `<span style="font-family:${FONTS[tokens[i].attrGet('name')]}">`;
rules.size_open = (tokens, i) => `<span style="font-size:${SIZES[tokens[i].attrGet('name')]}">`;
rules.colour_close = () => '</span>';
rules.highlight_close = () => '</span>';
rules.font_close = () => '</span>';
rules.size_close = () => '</span>';
// A link to a page of this app opens nowhere else: only its words go.
const isOutside = (href) => /^(https?:|mailto:|tel:|sms:)/i.test(href ?? '');
const openLinks = [];
rules.link_open = (tokens, i) => { const href = tokens[i].attrGet('href'); const out = isOutside(href); openLinks.push(out); return out ? `<a href="${md.utils.escapeHtml(href)}">` : ''; };
rules.link_close = () => (openLinks.pop() ? '</a>' : '');
rules.image = (tokens, i) => md.utils.escapeHtml(tokens[i].content);

const FONT = 'font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.44';

// The words alone: a list with its signs, a link with its address behind it, no Markdown signs.
function inlineText(token) {
  let out = '';
  const links = [];
  for (const t of token.children ?? []) {
    if (t.type === 'text' || t.type === 'code_inline' || t.type === 'image') out += t.content;
    else if (t.type === 'softbreak' || t.type === 'hardbreak') out += '\n';
    else if (t.type === 'link_open') links.push({ href: t.attrGet('href'), at: out.length });
    else if (t.type === 'link_close') {
      const { href, at } = links.pop();
      const words = out.slice(at);
      if (isOutside(href) && words !== href && `mailto:${words}` !== href) out += ` (${href.replace(/^mailto:/i, '')})`;
    }
  }
  return out;
}
export function textOfWords(markdown) {
  const lines = [];
  const lists = [];
  let sign = '';
  for (const t of md.parse(String(markdown ?? ''), {})) {
    if (t.type === 'bullet_list_open') lists.push({ n: null });
    else if (t.type === 'ordered_list_open') lists.push({ n: Number(t.attrGet('start') ?? 1) });
    else if (t.type.endsWith('_list_close')) { lists.pop(); if (!lists.length) lines.push(''); } else if (t.type === 'list_item_open') { const l = lists.at(-1); sign = l.n === null ? '- ' : `${l.n++}. `; } else if (t.type === 'inline' || t.type === 'fence' || t.type === 'code_block') {
      const words = t.type === 'inline' ? inlineText(t) : t.content.trimEnd();
      const room = '  '.repeat(Math.max(0, lists.length - 1));
      const under = lists.length ? `${room}${' '.repeat(sign ? sign.length : 2)}` : '';
      words.split('\n').forEach((line, i) => lines.push(i || !sign ? `${under}${line}` : `${room}${sign}${line}`));
      sign = '';
      if (!lists.length) lines.push('');
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// The mail you answer, under your words: a thin line at its side, as every mail program shows it.
const escapeHtml = (t) => md.utils.escapeHtml(String(t ?? ''));
export function quoteHtml(quote) {
  const [head = '', ...rest] = String(quote ?? '').trim().split(/\r?\n/);
  if (!head) return '';
  const words = rest.map((line) => line.replace(/^> ?/, '')).join('\n').trim();
  return `<p style="margin:1.6em 0 .5em;color:${shades['fc-grey']}">${escapeHtml(head)}</p>${words ? `<blockquote style="margin:0;padding-left:1em;border-left:2px solid ${shades['hl-grey']};color:${shades['fc-grey']};white-space:pre-wrap">${escapeHtml(words)}</blockquote>` : ''}`;
}

// → { html, text }: what goes out.
export function wordsOf(markdown, quote = '') {
  openLinks.length = 0;
  const own = textOfWords(markdown);
  const under = String(quote ?? '').trim();
  return {
    html: `<div style="${FONT}">${md.render(String(markdown ?? '')).trim()}${quoteHtml(under)}</div>`,
    text: under ? `${own}\n\n${under}` : own,
  };
}
