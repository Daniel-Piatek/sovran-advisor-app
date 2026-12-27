// The size of a page (2026-12-27, the owner's wish: a simple way to change the size of everything on the screen, by sections, and
// not infinitely). Five sizes, chosen with the two A's in the top row. Each section of the app remembers its own; "Use this size
// everywhere" gives every section the same one. Kept in this browser, like Light and Dark. The top row stays as it is; the menu has
// a size of its own, chosen at the top of Arrange (menuSize, below).
// How it works: `--page-size` on <html>, and `zoom` on the page (frame.css), so a page is larger or smaller as a whole.

import { el } from './ui.js';

const KEY = 'page.sizes'; // { every: 1, own: { Mail: 0.9 } }
export const SIZES = [[0.8, 'Smallest'], [0.9, 'Smaller'], [1, 'Normal'], [1.15, 'Larger'], [1.3, 'Largest']];
const known = (n) => (SIZES.some(([s]) => s === n) ? n : null);

function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { every: known(v?.every) ?? 1, own: v?.own && typeof v.own === 'object' ? v.own : {} }; } catch { return { every: 1, own: {} }; }
}
const keep = (sizes) => { try { localStorage.setItem(KEY, JSON.stringify(sizes)); } catch { /* not kept: fine */ } };
export const sizeOf = (section, sizes = read()) => known(sizes.own[section]) ?? sizes.every;

// How much larger than drawn a node is on the screen: what a pointer moved, divided by this, is what it moved on the page.
export const scaleOf = (node) => (node?.offsetWidth ? node.getBoundingClientRect().width / node.offsetWidth : 1) || 1;

// Five A's in a row, the chosen one marked. The arrow keys go from one to the next.
function fiveSizes(label, pick) {
  const buttons = SIZES.map(([size, name], i) => el('button', { type: 'button', class: `size-a size-a-${i + 1}`, 'aria-label': name, title: name, onclick: () => pick(size) }, 'A'));
  const row = el('div', { class: 'size-row', role: 'group', 'aria-label': label }, ...buttons);
  row.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    const at = buttons.indexOf(document.activeElement);
    if (step && at >= 0) { event.preventDefault(); buttons[Math.max(0, Math.min(buttons.length - 1, at + step))].focus(); }
  });
  return { row, buttons, mark: (now) => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(SIZES[i][0] === now))) };
}

// The size of the menu on the left (2026-12-27, the owner's wish: "add it to the arrange function … up at the top"): its names,
// drawings and Capture; the logo keeps its size. `--menu-size` on <html> (frame.css), put there before anything is drawn by theme.js.
const MENU_KEY = 'sidebar.size';
export function menuSize() {
  const read_ = () => { try { return known(Number(localStorage.getItem(MENU_KEY))) ?? 1; } catch { return 1; } };
  const { row, mark } = fiveSizes('Size of the menu', (size) => {
    try { localStorage.setItem(MENU_KEY, String(size)); } catch { /* not kept: fine */ }
    document.documentElement.style.setProperty('--menu-size', String(size));
    mark(size);
    window.dispatchEvent(new Event('resize')); // the page beside it is wider or narrower now
  });
  mark(read_());
  return row;
}

// The two A's and their box. show(section, label): the page that is open; null where there is no size to choose (a board has its own zoom).
// example: the Library's, which shows its box open and changes nothing.
export function pageSize({ example = false } = {}) {
  let section = '';
  const what = el('b', {});
  const said = el('span', { class: 'size-said', role: 'status' });
  const { row, buttons, mark } = fiveSizes('Size', (size) => { if (example) return; const s = read(); s.own[section] = size; keep(s); draw(); });
  const every = el('button', { type: 'button', class: 'size-every', onclick: () => { if (example) return; keep({ every: sizeOf(section), own: {} }); draw(); said.textContent = 'Every page has this size now.'; } }, 'Use this size everywhere');
  const box = el('div', { class: 'size-box', hidden: true }, el('p', {}, 'Size of ', what), row, every, said);
  const open = el('button', { type: 'button', class: 'size-open', 'aria-expanded': 'false', 'aria-label': 'Size of this page', onclick: () => { if (!example) toggle(box.hidden); } }, el('span', { 'aria-hidden': 'true' }, 'A'), el('span', { 'aria-hidden': 'true' }, 'A'), el('span', { class: 'tip', 'aria-hidden': 'true' }, 'Size of this page'));
  const element = el('div', { class: 'size' }, open, box);

  if (example) {
    what.textContent = 'Mail';
    mark(1);
    box.hidden = false;
    return element;
  }

  function toggle(on) {
    box.hidden = !on;
    open.setAttribute('aria-expanded', String(on));
    if (!on) return;
    draw();
    buttons[SIZES.findIndex(([s]) => s === sizeOf(section))].focus();
  }
  function draw() {
    const now = section ? sizeOf(section) : 1;
    document.documentElement.style.setProperty('--page-size', String(now));
    mark(now);
    said.textContent = '';
    window.dispatchEvent(new Event('resize')); // what measures the page measures again
  }
  element.addEventListener('keydown', (event) => {
    if (box.hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); toggle(false); open.focus(); }
  });
  document.addEventListener('pointerdown', (event) => { if (!box.hidden && !element.contains(event.target)) toggle(false); });
  return Object.assign(element, {
    show(next, label) {
      if ((next ?? '') === section && section) return;
      section = next ?? '';
      element.hidden = !section;
      what.textContent = label ?? '';
      if (!box.hidden) toggle(false);
      draw();
    },
  });
}
