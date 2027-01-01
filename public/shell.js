// The frame around every screen: the sidebar (Notes, Journal), the bottom bar with the
// Light/Dark switch, and moving between screens without reloading.

import { el, icon, menuDrawing, api, request } from './ui.js';
import { openCapture, whenCaptured } from './capture.js';
import { forgetPageNames } from './editor.js';
import { moduleOn, onModulesChanged } from './modules.js';
import { micPill } from './dictation.js';
import { menuSize, pageSize } from './page-size.js';
import { openAdvisorPanel, advisorPanelLeaves } from './advisor-panel.js';
import { backBar } from './offering-central.js';

export const app = document.getElementById('app');
// Every screen draws into `screen`; the bottom bar sits below it on every screen.
export const screen = el('div', { class: 'screen' });

// ---- The sidebar: on a phone, a bar along the bottom ----
// Capture on top (⌘K), then the sections. The Inbox shows how many captures wait. On a
// phone, the sections marked `more` (People, My Life, Assistant, Tour, Settings) sit under a More button instead.
// A section's icon is also its thin drawing in the menu; `drawing` names another one (Quests: the North Star).

const sections = [
  { name: 'Notes', href: '/', icon: 'notes', owns: (path) => path === '/' || path.startsWith('/notes/') || path.startsWith('/boards') || /^\/tags(\/|$)/.test(path) },
  { name: 'Journal', href: '/journal', icon: 'journal', owns: (path) => path === '/journal' || path.startsWith('/journal/') },
  { name: 'Tasks', module: 'tasks', href: '/tasks', icon: 'task', owns: (path) => path === '/tasks' },
  { name: 'Planner', module: 'planner', href: '/planner', icon: 'planner', owns: (path) => /^\/planner(\/|$)/.test(path) },
  { name: 'Calendar', module: 'calendar', href: '/calendar', icon: 'calendar', owns: (path) => /^\/calendar(\/|$)/.test(path) },
  { name: 'Timeline', href: '/timeline', icon: 'timeline', more: true, module: 'people-plus', owns: (path) => path === '/timeline' },
  { name: 'People', href: '/people', icon: 'person', more: true, owns: (path) => /^\/(people|companies)(\/|$)/.test(path) },
  { name: 'My Life', module: 'life', href: '/life', icon: 'key_element', more: true, owns: (path) => /^\/life(\/|$)/.test(path) },
  { name: 'Reports', href: '/reports', icon: 'report', more: true, module: 'reports', owns: (path) => /^\/reports(\/|$)/.test(path) },
  { name: 'Inbox', href: '/inbox', icon: 'inbox', owns: (path) => path === '/inbox' },
  { name: 'Mail', href: '/mail', icon: 'mail', more: true, module: 'mail', owns: (path) => /^\/mail(\/|$)/.test(path) },
  { name: 'Sovran Advisor', href: '/assistant', icon: 'assistant', more: true, owns: (path) => /^\/assistant(\/|$)/.test(path) },
  // Quests and Group Circle have their own section under the others, with a thin line above (2026-11-23, the owner's wish).
  // Quests is one line for both Quests (2026-12-25, the owner: "make it all one thing rather than two separate things"): the
  // Sovran Quest (quest.js, public/quest.js; module quest), there while you are in a Quest group, and the Destiny Quest: Your
  // Offering Unfolds (offering.js, public/offering.js; module offering), there once Daniel has opened it for you. It opens Your
  // Quests (public/quests.js). Its name here stays Quest: a sidebar you arranged is kept by that name.
  { name: 'Quest', label: 'Quests', drawing: 'north_star', quest: true, href: '/quests', icon: 'quest-expressive', more: true, module: ['quest', 'offering'], owns: (path) => /^\/(quests?|destiny-quest)(\/|$)/.test(path) },
  // Group Circle (group-feed.js, public/group.js; module group, on in a new install): your Quest group's Announcements and Circle.
  { name: 'Group Circle', quest: true, href: '/group', icon: 'group', more: true, module: 'group', owns: (path) => /^\/group(\/|$)/.test(path) },
  // The course's own page online (course.js), in a new tab; there while the module is on and an address is known.
  { name: 'Course', module: 'course', external: true, href: '#', icon: 'course', more: true, owns: () => false },
  // The Tour (tour.js): short films of the app, and of the parts you can switch on (2026-11-16, the owner's wish).
  { name: 'Tour', href: '/tour', icon: 'play', more: true, owns: (path) => path === '/tour' },
  // Help (2026-11-24, the owner's pick): Tell Daniel and what you told him, with his replies and a red number for a new one,
  // then the help pages (public/help.js). There while Tell Daniel or Help pages is on, so it outlasts the Quest.
  // Pinned at the foot between Tour and Settings (the owner's wish, 2026-11-25).
  { name: 'Help', href: '/help', icon: 'help', more: true, module: ['tell', 'help'], owns: (path) => /^\/help(\/|$)/.test(path) || path === '/told-daniel' },
  { name: 'Settings', href: '/settings', icon: 'settings', more: true, owns: (path) => path === '/settings' },
  // The Library (the app's looks) left the sidebar for Settings on 2026-11-24 (the owner's wish); /library still opens it.
];

const sidebar = document.getElementById('sidebar');
const inboxCount = el('span', { class: 'sidebar-count', hidden: true });
const groupCount = el('span', { class: 'sidebar-count', hidden: true });
const helpCount = el('span', { class: 'sidebar-count', hidden: true });
// Quests has a dot and no number: there is something new in one of the two Quests, or in Group Calls (drawDots).
export const newDot = (where) => el('span', { class: 'new-dot', 'data-new': where, role: 'img', 'aria-label': 'Something new', hidden: true });
const countFor = { Inbox: inboxCount, Quest: newDot('all'), 'Group Circle': groupCount, Help: helpCount };
// While the menu is closed, a dot on its arrow says that something is new in a Quest or in Group Circle.
const menuDot = el('span', { class: 'new-dot', role: 'img', 'aria-label': 'Something new', hidden: true });
const linkTo = (section) => el('a', { class: section.more ? 'sidebar-link in-more' : 'sidebar-link', href: section.href, 'data-section': section.name },
  menuDrawing(section.drawing ?? section.icon), el('span', {}, section.label ?? section.name), countFor[section.name] ?? null);
const sectionLinks = sections.map(linkTo);
// More (a phone only): a small menu above the bar with the sections that don't fit.
const moreMenu = el('div', { class: 'more-menu', role: 'menu', 'aria-label': 'More', hidden: true },
  ...sections.filter((s) => s.more).map((section) => el('a', {
    class: 'more-link', href: section.href, role: 'menuitem', 'data-section': section.name, onclick: () => { moreMenu.hidden = true; moreButton.setAttribute('aria-expanded', 'false'); },
  }, menuDrawing(section.drawing ?? section.icon), el('span', {}, section.label ?? section.name), section.name === 'Quest' ? newDot('all') : null)));
// A section that belongs to a module is there while the module is on.
const sectionOf = (name) => sections.find((s) => s.name === name);
function showModuleSections() {
  for (const link of [...sectionLinks, ...moreMenu.querySelectorAll('.more-link')]) {
    const module = sectionOf(link.dataset.section)?.module;
    // module: one module, or a list of which any one being on is enough
    if (module) link.hidden = ![module].flat().some(moduleOn) || (sectionOf(link.dataset.section)?.external && !courseUrl) || (link.dataset.section === 'Quest' && !questHere() && !destinyHere());
  }
  drawQuests();
  drawDots();
  if (layoutReady) tidyLines(); // a line between two hidden sections goes too
}
let layoutReady = false;
// The Sovran Quest shows only while you are in a Quest group (refreshGroupCount asks; 2026-11-23): so it is there for SQ01 by itself.
// Both are remembered in this browser, so the line and the way between the places are there at once the next time the app opens.
const HERE_KEY = 'quests.here';
const wasHere = (() => { try { return JSON.parse(localStorage.getItem(HERE_KEY)) ?? {}; } catch { return {}; } })();
let inQuestGroup = wasHere.sovran === true;
let offeringOpen = wasHere.destiny === true; // the Destiny Quest shows once it is open for this student (refreshOfferingCount asks)
function keepHere() { try { localStorage.setItem(HERE_KEY, JSON.stringify({ sovran: inQuestGroup, destiny: offeringOpen })); } catch { /* asked again the next time */ } showModuleSections(); window.dispatchEvent(new Event('quests-here')); }
const questHere = () => moduleOn('quest') && inQuestGroup;
const destinyHere = () => moduleOn('offering') && offeringOpen;

// ---- Quests: one line in the menu, and from inside one place a way to the others ----
// Quests opens Your Quests (public/quests.js): a box for each place below (2026-12-27, the owner's pick: "Okay, this is good").
const PLACES = [
  { id: 'sovran', name: 'Sovran Quest', href: '/quest', picture: 'quest-expressive', here: () => questHere() },
  { id: 'destiny', name: 'Destiny Quest', href: '/destiny-quest', picture: 'destiny-badge', here: () => destinyHere() },
  { id: 'calls', name: 'Group Calls and Replays', href: '/quest/calls', picture: 'group-calls', here: () => questHere() },
  { id: 'circle', name: 'Group Circle', href: '/group', picture: 'group-circle', here: () => moduleOn('group') && inQuestGroup },
];
export const questPlaces = () => PLACES.filter((p) => p.here());
const placeOf = (path) => (/^\/quest\/calls(\/|$)/.test(path) ? 'calls' : /^\/quest(\/|$)/.test(path) ? 'sovran' : /^\/destiny-quest(\/|$)/.test(path) ? 'destiny' : /^\/group(\/|$)/.test(path) ? 'circle' : null);
// In the top row, left of Ask your Advisor (on a phone, over the page): the way back to Your Quests and a small icon for each
// place. With the mouse on them a bar opens with the names and where you are in each (the owner: "you mouse over something.
// Then there's a little ... horizontal bar that shows up").
const switchIcons = el('span', { class: 'quests-icons' });
const switchBar = el('div', { class: 'quests-bar', 'aria-hidden': 'true' });
const questsSwitch = el('nav', { class: 'quests-switch', 'aria-label': 'Quests', hidden: true,
  onmouseenter: () => fillBar(), onmouseleave: () => questsSwitch.classList.remove('is-shut'), onclick: (e) => { if (e.target.closest('a')) questsSwitch.classList.add('is-shut'); } },
el('a', { class: 'quests-back', href: '/quests' }, icon('left'), el('span', {}, 'Your Quests')), switchIcons, switchBar);
let facts = {}; // what the bar says under each name
function drawQuests(path = location.pathname) {
  const on = placeOf(path);
  const places = questPlaces();
  questsSwitch.hidden = !on || !places.length;
  const link = (p, more, ...inside) => el('a', { href: p.href, 'data-quest': p.id, 'aria-current': p.id === on ? 'page' : null, ...more }, ...inside);
  switchIcons.replaceChildren(...places.map((p) => link(p, { class: 'quests-icon', 'aria-label': p.name }, icon(p.picture), newDot(p.id))));
  switchBar.replaceChildren(el('div', {}, ...places.map((p) => link(p, { class: 'quests-name', tabindex: -1 }, icon(p.picture), el('span', {}, el('b', {}, p.name), el('small', {}, facts[p.id]?.short ?? ''))))));
  drawDots(questsSwitch);
}
async function fillBar() {
  facts = await (await import('./quests.js')).questFacts();
  for (const small of switchBar.querySelectorAll('small')) small.textContent = facts[small.closest('a').dataset.quest]?.short ?? '';
}
// A small red dot where something is new (2026-12-25, the owner: "just to say, Hey, there's something new here"), by each of
// the three and by Quests on the left. Sovran Quest and Group Calls: quest.js questNews. Destiny Quest: Daniel wrote, or a
// stage opened. It goes once that was opened.
const fresh = { sovran: false, destiny: false, calls: false };
export function drawDots(within = document) {
  const on = { sovran: questHere() && fresh.sovran, destiny: destinyHere() && fresh.destiny, calls: questHere() && fresh.calls, circle: !groupCount.hidden };
  on.all = on.sovran || on.destiny || on.calls;
  for (const dot of within.querySelectorAll('.new-dot[data-new]')) dot.hidden = !on[dot.dataset.new];
  menuDot.hidden = !(on.all || !groupCount.hidden);
}
export function questNewsIs(news) { fresh.sovran = Boolean(news?.weeks?.length); fresh.calls = Boolean(news?.calls?.length); drawDots(); }
async function refreshQuestNews() {
  if (!questHere()) return drawDots();
  try { questNewsIs(await request('GET', '/api/quest/news')); } catch { /* as it was */ }
}
// The Course link's address comes from the app (GET /api/course); Settings tells the sidebar when it changes.
let courseUrl = '';
export async function loadCourse() {
  try { courseUrl = (await request('GET', '/api/course')).url || ''; } catch { courseUrl = ''; }
  for (const link of document.querySelectorAll('[data-section="Course"]')) {
    if (courseUrl) Object.assign(link, { href: courseUrl, target: '_blank', rel: 'noopener' });
    else { link.setAttribute('href', '#'); link.removeAttribute('target'); link.removeAttribute('rel'); }
  }
  showModuleSections();
}
onModulesChanged(showModuleSections);
const moreButton = el('button', {
  type: 'button', class: 'sidebar-link sidebar-more', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
  onclick: () => { moreMenu.hidden = !moreMenu.hidden; moreButton.setAttribute('aria-expanded', String(!moreMenu.hidden)); },
}, icon('more'), el('span', {}, 'More'));
document.addEventListener('pointerdown', (event) => {
  if (!moreMenu.hidden && !moreMenu.contains(event.target) && !moreButton.contains(event.target)) {
    moreMenu.hidden = true;
    moreButton.setAttribute('aria-expanded', 'false');
  }
});
const captureButton = el('button', {
  type: 'button', class: 'sidebar-capture', title: 'Quick capture (⌘K)', onclick: () => openCapture(),
}, icon('plus'), el('span', {}, 'Capture'), el('kbd', { class: 'sidebar-key' }, '⌘K'));
// Tour, Help and Settings are pinned to the foot of the column; the others, and the lines between them, are yours to order.
const PINNED = ['Tour', 'Help', 'Settings'];
const ORDER_KEY = 'sidebar.order'; // the order before lines could be moved (2026-11-09): read once, then the layout takes over
const linkOf = (name) => sectionLinks[sections.findIndex((s) => s.name === name)];
const inQuest = (link) => Boolean(sectionOf(link.dataset.section)?.quest);
const movable = sectionLinks.filter((link) => !PINNED.includes(link.dataset.section));
const pinned = PINNED.map(linkOf);
for (const link of pinned) link.classList.add('sidebar-pinned');
const tuckButton = null; // (APP Daniel's More fold; none here)
const tuckBox = null;
// Sovran Central's name at the top of the column. 2026-11-28, the owner's pick: the open-circle crown
// (supplied artwork, unchanged) floating above SOVRAN in the heading face and CENTRAL in Sora.
// A glint of light passes over the mark once when the app opens, and again when pointed at (public/brand/sidebar-brand.css).
const brand = el('div', { class: 'sidebar-brand', role: 'img', 'aria-label': 'Sovran Central' },
  el('span', { class: 'sidebar-brand-mark', 'aria-hidden': 'true' },
    el('img', { class: 'sidebar-brand-crown', src: '/brand/sovran-central-open-circle.png', alt: '' })),
  el('span', { class: 'sidebar-brand-words', 'aria-hidden': 'true' },
    el('span', { class: 'sidebar-brand-name' }, 'Sovran'), el('span', { class: 'sidebar-brand-sub' }, 'Central')));
sidebar.replaceChildren(brand, captureButton, ...movable, moreButton, moreMenu, ...pinned);
// Arrange: two small arrows at the right of Settings (2026-12-26, the owner's pick), so arranging is easy to find without a
// right click; the name shows while you point at them.
const arrangeButton = el('button', { type: 'button', class: 'sidebar-arrange', 'aria-label': 'Arrange', onclick: () => arrangeSidebar() },
  icon('arrange'), el('span', { class: 'tip', 'aria-hidden': 'true' }, 'Arrange'));
sidebar.append(arrangeButton);
showModuleSections();

// ---- The menu can close (2026-12-26, the owner's wish) ----
// A small round button on the edge of the page, near the top. Closed, the page takes the whole width and the logo moves
// into the top row. Remembered in this browser; public/theme.js puts it on the page before anything is drawn.
const MENU_KEY = 'sidebar.closed';
const menuArrow = el('span', { class: 'menu-toggle-arrow', 'aria-hidden': 'true' }, icon('chevron'));
const menuTip = el('span', { class: 'tip' });
const menuButton = el('button', { type: 'button', class: 'menu-toggle', onclick: () => setMenu(document.documentElement.dataset.menu !== 'closed') }, menuArrow, menuDot, menuTip);
const menuLogo = el('a', { class: 'menu-logo', href: '/', 'aria-label': 'Sovran Central' }, el('img', { src: '/brand/sovran-central-open-circle.png', alt: '' }));
function setMenu(closed) {
  if (closed) document.documentElement.dataset.menu = 'closed'; else delete document.documentElement.dataset.menu;
  try { if (closed) localStorage.setItem(MENU_KEY, '1'); else localStorage.removeItem(MENU_KEY); } catch { /* not kept: fine */ }
  const words = closed ? 'Show the menu' : 'Hide the menu';
  menuButton.setAttribute('aria-label', words);
  menuButton.setAttribute('aria-expanded', String(!closed));
  menuTip.textContent = words;
  window.dispatchEvent(new Event('resize')); // the pages that measure themselves look again
}
setMenu(document.documentElement.dataset.menu === 'closed');
document.body.append(menuButton, menuLogo);

// ---- Your own sidebar (2026-11-23, the owner's wish: "so that they can customize their navigation bar and have it the way
// they want it") ----
// Every section but those pinned to the foot, and the thin lines between them, can be put in your own order, and lines added
// or taken away anywhere. The pinned tags move as one piece. Remembered in this browser. At first there is one
// line, above Quests and Group Circle (2026-11-23, the owner's wish). Arrange mode (a right click on the sidebar, or Settings >
// Sidebar) shows a grip on what moves, a small + between two sections to add a line, an × on each line, Done and Reset.
const LAYOUT_KEY = 'sidebar.layout';
const LINE = '—';
const TAGS = 'Pinned tags';
const pinnedTags = el('nav', { class: 'sidebar-tags is-movable is-block', 'aria-label': 'Pinned tags', 'data-section': TAGS, draggable: 'true', hidden: true });
for (const link of movable) { link.classList.add('is-movable'); link.draggable = true; }
const blocks = { [TAGS]: pinnedTags };
const elementOf = (token) => blocks[token] ?? (movable.includes(linkOf(token)) ? linkOf(token) : null);
const tokenOf = (item) => (item.classList.contains('sidebar-line') ? LINE : item.dataset.section);
const arrangeBar = el('div', { class: 'sidebar-arrange-bar', hidden: true },
  el('p', { class: 'sidebar-arrange-title' }, 'Arrange your sidebar'),
  menuSize(),
  el('p', { class: 'sidebar-arrange-help' }, el('span', {}, 'Drag to move'), el('span', {}, '+ adds a line'), el('span', {}, '× takes one away')),
  el('div', { class: 'sidebar-arrange-buttons' },
    el('button', { type: 'button', class: 'button button-primary sidebar-arrange-done', onclick: () => stopArranging() }, icon('check'), 'Done'),
    el('button', { type: 'button', class: 'button button-quiet sidebar-arrange-reset', onclick: () => resetSidebar() }, 'Reset')));
sidebar.insertBefore(arrangeBar, captureButton);

// A thin line between sections; while you arrange, it has an × that takes it away.
const makeLine = () => el('div', { class: 'sidebar-line', role: 'separator', draggable: 'true' },
  el('button', { type: 'button', class: 'sidebar-line-remove', 'aria-label': 'Take this line away', title: 'Take this line away',
    onclick: (event) => { event.currentTarget.closest('.sidebar-line').remove(); changed(); } }, icon('close')));
const itemsIn = (box) => (box ? [...box.querySelectorAll(':scope > .is-movable, :scope > .sidebar-line')] : []);
const readList = (key) => { try { const list = JSON.parse(localStorage.getItem(key)); return Array.isArray(list) ? list : null; } catch { return null; } };
const saveLayout = () => {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(itemsIn(sidebar).map(tokenOf)));

  } catch { /* the layout just isn't kept */ }
};
// Where everything goes: the saved layout; before there is one, the order kept before lines could be moved (ORDER_KEY);
// before that, as the app comes.
function startLayout() {
  const old = readList(ORDER_KEY);
  const tucked = [];
  const quest = movable.filter(inQuest).map((l) => l.dataset.section);
  const column = (old ?? movable.filter((l) => !inQuest(l)).map((l) => l.dataset.section)).filter((n) => !quest.includes(n) && !tucked.includes(n));
  return { column: [...column, TAGS, LINE, ...quest] };
}
function applyLayout(saved = { column: readList(LAYOUT_KEY) }) {
  const first = startLayout();
  const column = saved.column ?? first.column;

  for (const line of [...itemsIn(sidebar), ...itemsIn(tuckBox)]) if (line.classList.contains('sidebar-line')) line.remove();
  const placed = new Set();
  const build = (tokens, inFold) => {
    const result = [];
    for (const token of tokens) {
      if (token === LINE) { result.push(makeLine()); continue; }
      const item = elementOf(token);
      if (!item || placed.has(item) || (inFold && item.classList.contains('is-block'))) continue;
      placed.add(item);
      result.push(item);
    }
    return result;
  };
  const top = build(column, false);
  const folded = build([], true);
  // A section the saved layout doesn't know (a new one) goes just after the one before it in the app's own order, or first.
  const order = [...first.column];
  for (const token of order) {
    const item = elementOf(token);
    if (!item || placed.has(item)) continue;
    const list = top;
    const before = order.slice(0, order.indexOf(token)).reverse().map(elementOf).find((i) => i && list.includes(i));
    list.splice(before ? list.indexOf(before) + 1 : 0, 0, item);
    placed.add(item);
  }
  for (const item of top) { sidebar.insertBefore(item, moreButton);  }

  tidyLines();
}
// A line shows only between two things you can see: never first, never last, never two together. While you arrange, all show.
function tidyLines() {
  for (const box of [sidebar, tuckBox]) {
    if (!box) continue;
    let seen = false;
    let waiting = null;
    for (const item of itemsIn(box)) {
      if (item.classList.contains('sidebar-line')) {
        item.hidden = !arranging;
        if (!arranging && seen && !waiting) waiting = item;
      } else if (!item.hidden) {
        if (waiting) { waiting.hidden = false; waiting = null; }
        seen = true;
      }
    }
  }
  for (const add of sidebar.querySelectorAll('.sidebar-add-line')) add.remove();
  if (arranging) for (const box of [sidebar, tuckBox]) if (box) drawAddButtons(box);
}
// While you arrange: a small + between two things adds a line there.
const after = (item) => (item === tuckButton ? tuckBox.nextElementSibling : item.nextElementSibling);
function drawAddButtons(box) {
  const visible = itemsIn(box).filter((item) => !item.hidden);
  visible.forEach((item, i) => {
    const next = visible[i + 1];
    if (!next || item.classList.contains('sidebar-line') || next.classList.contains('sidebar-line')) return;
    const name = item.querySelector(':scope > span:not(.icon, .menu-drawing)')?.textContent ?? item.dataset.section;
    box.insertBefore(el('button', { type: 'button', class: 'sidebar-add-line', 'aria-label': `Add a line below ${name}`, title: 'Add a line here',
      onclick: (event) => { box.insertBefore(makeLine(), event.currentTarget); changed(); } }, icon('plus')), after(item));
  });
}
function changed() { saveLayout(); tidyLines(); }

let arranging = false;
// Arrange the sidebar: from Settings, or a right click on the sidebar (a computer only).
export function arrangeSidebar() {
  if (phone()) return;
  setMenu(false);
  arranging = true;
  sidebar.classList.add('is-arranging');
  arrangeBar.hidden = false;
  captureButton.hidden = true;
  arrangeButton.hidden = true;

  tidyLines();
  sidebar.scrollTop = 0;
  arrangeBar.querySelector('.sidebar-arrange-done').focus();
}
function stopArranging() {
  arranging = false;
  sidebar.classList.remove('is-arranging');
  arrangeBar.hidden = true;
  captureButton.hidden = false;
  arrangeButton.hidden = false;
  tidyLines();
}
// Reset: the order and the line the app came with.
export function resetSidebar() {
  try { for (const key of [LAYOUT_KEY, ORDER_KEY]) localStorage.removeItem(key); } catch { /* nothing kept */ }
  applyLayout({ column: null });
}
sidebar.addEventListener('contextmenu', (event) => {
  if (phone() || arranging) return;
  event.preventDefault();
  arrangeSidebar();
});
// While you arrange, a name doesn't open its page.
sidebar.addEventListener('click', (event) => { if (arranging && event.target.closest('a')) event.preventDefault(); }, true);
document.addEventListener('keydown', (event) => { if (arranging && event.key === 'Escape') stopArranging(); });

// Moving a section or a line: drag it (a computer), or Alt+Up / Alt+Down on it (the keyboard). `into` is the column;
// `before` something in it (or nothing: last).
function moveItem(item, before, into = sidebar) {
  if (into === tuckBox && tuckBox) { if (item.classList.contains('is-block')) return; tuckBox.insertBefore(item, before || null); if (tuckBox.hidden) setTuck(true); }
  else { sidebar.insertBefore(item, before || moreButton); if (item === tuckButton) sidebar.insertBefore(tuckBox, tuckButton.nextElementSibling); }
  changed();
}
const dragging = { item: null };
const clearMarks = () => {
  for (const i of [...itemsIn(sidebar), ...itemsIn(tuckBox)]) i.classList.remove('drop-before', 'drop-after', 'is-dragged');
  tuckButton?.classList.remove('drop-into');
};
const phone = () => window.matchMedia('(max-width: 600px)').matches;
const itemAt = (node) => {
  const item = node?.closest?.('.is-movable, .sidebar-line');
  return item && (item.parentElement === sidebar || (tuckBox && item.parentElement === tuckBox)) ? item : null;
};
const isItem = (node) => Boolean(node && (node.classList.contains('is-movable') || node.classList.contains('sidebar-line')));
const lowerHalf = (event, item) => { const box = item.getBoundingClientRect(); return event.clientY > box.top + box.height / 2; };
// Dropped on More, or on the open fold's empty space: it goes last under More.
const intoFold = (event) => Boolean(tuckBox && dragging.item && !dragging.item.classList.contains('is-block') && dragging.item !== tuckButton
  && (tuckButton.contains(event.target) || event.target === tuckBox));
sidebar.addEventListener('dragstart', (event) => {
  const item = itemAt(event.target);
  if (!item) return;
  if (phone()) { event.preventDefault(); return; }
  dragging.item = item;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', tokenOf(item));
  item.classList.add('is-dragged');
});
sidebar.addEventListener('dragend', () => { dragging.item = null; clearMarks(); });
sidebar.addEventListener('dragover', (event) => {
  if (!dragging.item) return;
  for (const i of [...itemsIn(sidebar), ...itemsIn(tuckBox)]) i.classList.remove('drop-before', 'drop-after');
  tuckButton?.classList.remove('drop-into');
  if (intoFold(event)) { event.preventDefault(); tuckButton.classList.add('drop-into'); return; }
  const item = itemAt(event.target);
  if (!item) { if (event.target === sidebar || event.target.closest('.sidebar-add-line')) event.preventDefault(); return; }
  if (item === dragging.item) return;
  event.preventDefault();
  item.classList.add(lowerHalf(event, item) ? 'drop-after' : 'drop-before');
});
sidebar.addEventListener('drop', (event) => {
  if (!dragging.item) return;
  if (intoFold(event)) { event.preventDefault(); moveItem(dragging.item, null, tuckBox); dragging.item = null; clearMarks(); return; }
  const item = itemAt(event.target) ?? event.target.closest('.sidebar-add-line');
  if (item === dragging.item) return;
  event.preventDefault();
  let target = null; // dropped on the empty space under the last one: it goes last
  const into = item?.parentElement ?? sidebar;
  if (item) {
    target = item.classList.contains('sidebar-add-line') || !lowerHalf(event, item) ? item : after(item);
    while (target && (target.hidden || target.classList.contains('sidebar-add-line') || target === dragging.item)) target = target.nextElementSibling; // skip hidden ones
    if (target && !isItem(target)) target = null;
  }
  moveItem(dragging.item, target, into);
  dragging.item = null;
  clearMarks();
});
sidebar.addEventListener('keydown', (event) => {
  if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
  const item = itemAt(event.target);
  if (!item) return;
  event.preventDefault();
  const box = item.parentElement;
  const visible = itemsIn(box).filter((i) => !i.hidden);
  const at = visible.indexOf(item);
  if (event.key === 'ArrowUp') {
    if (at > 0) moveItem(item, visible[at - 1], box);
    else if (box === tuckBox) moveItem(item, tuckButton, sidebar); // up out of the fold: just above More
  } else if (at < visible.length - 1) moveItem(item, after(visible[at + 1]), box);
  else if (box === tuckBox) moveItem(item, after(tuckButton), sidebar); // down out of the fold: just below it
  event.target.focus();
});
applyLayout();
layoutReady = true;

// Pinned tags (module tags, 2026-11-22): the tags pinned on their page (a computer only), each opening its page. Asked when
// the app opens, when a module switches, and by a tag's page when its pin changes.
export async function refreshSidebar() {
  if (!moduleOn('tags')) { pinnedTags.hidden = true; return; }
  let tags = [];
  try { tags = (await request('GET', '/api/tags')).tags.filter((t) => t.pinned).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })); } catch { /* none shown */ }
  pinnedTags.replaceChildren(...tags.map((tag) => el('a', { class: 'sidebar-tag', href: `/tags/${tag.id}`, 'data-tag-id': tag.id, title: `Everything tagged ${tag.name}` },
    el('span', { class: 'tag-mark', 'aria-hidden': 'true' }, icon('tag')), el('span', { class: 'sidebar-tag-name' }, tag.name))));
  pinnedTags.hidden = tags.length === 0;
}
void refreshSidebar();
onModulesChanged(refreshSidebar);

// Group Circle: how many new posts wait in Announcements and the Circle together. Asked when the app opens, every two
// minutes while the window is in front, and by the Group Circle page when it has shown something.
export async function refreshGroupCount() {
  // With Group Circle off its count can't be asked: Quest then shows while its own module is on.
  if (!moduleOn('group')) { groupCount.hidden = true; if (!inQuestGroup) { inQuestGroup = true; keepHere(); } return; }
  try {
    const { counts, me } = await request('GET', '/api/group');
    const inGroup = Boolean(me?.group);
    if (inGroup !== inQuestGroup) { inQuestGroup = inGroup; keepHere(); }
    const waiting = (counts?.news ?? 0) + (counts?.feed ?? 0) + (counts?.flags ?? 0); // flags: the guide's, in APP Daniel
    groupCount.textContent = waiting ? String(waiting) : '';
    groupCount.hidden = waiting === 0;
    groupCount.setAttribute('aria-label', `${waiting} new`);
  } catch { groupCount.hidden = true; }
  drawDots();
}
setTimeout(refreshGroupCount, 1500);
setInterval(() => { if (document.visibilityState === 'visible') refreshGroupCount(); }, 120_000);
onModulesChanged(refreshGroupCount);

// Destiny Quest: is it open for you, and is there a message from Daniel or a stage you haven't opened. Asked like the counts above, and
// by the page when a message was read.
export async function refreshOfferingCount() {
  if (!moduleOn('offering')) return drawDots();
  try {
    const { open, unread, stage } = await request('GET', '/api/offering/state');
    if (Boolean(open) !== offeringOpen) { offeringOpen = Boolean(open); keepHere(); }
    fresh.destiny = Boolean(unread || stage);
    drawDots();
  } catch { /* as it was */ }
}
setTimeout(refreshQuestNews, 2000);
setInterval(() => { if (document.visibilityState === 'visible') refreshQuestNews(); }, 300_000);
onModulesChanged(refreshQuestNews);
setTimeout(refreshOfferingCount, 400);
setInterval(() => { if (document.visibilityState === 'visible') refreshOfferingCount(); }, 120_000);
onModulesChanged(refreshOfferingCount);

// Help: how many of Daniel's replies to what you told him are still unread (2026-11-24). Asked when the app opens, every
// two minutes while the window is in front, and by the Help page once it has shown them.
export async function refreshHelpCount() {
  if (!moduleOn('tell')) { helpCount.hidden = true; return; }
  try {
    const { unread } = await request('GET', '/api/tell/unread');
    helpCount.textContent = unread ? String(unread) : '';
    helpCount.hidden = unread === 0;
    helpCount.setAttribute('aria-label', `${unread} new ${unread === 1 ? 'reply' : 'replies'} from Daniel`);
  } catch { helpCount.hidden = true; }
}
setTimeout(refreshHelpCount, 2000);
setInterval(() => { if (document.visibilityState === 'visible') refreshHelpCount(); }, 120_000);
onModulesChanged(refreshHelpCount);

// How many captures wait: in the sidebar, and named for screen readers.
export async function refreshInboxCount() {
  try {
    const { waiting } = await api.captureCount();
    inboxCount.textContent = waiting ? String(waiting) : '';
    inboxCount.hidden = waiting === 0;
    inboxCount.setAttribute('aria-label', `${waiting} waiting`);
  } catch { /* the count waits for the next try */ }
}
let afterCapture = () => {};
export const onCaptured = (callback) => { afterCapture = callback; };
whenCaptured(() => { refreshInboxCount(); afterCapture(); });
setInterval(refreshInboxCount, 60_000); // a snoozed capture comes back by itself

function showSection(path) {
  // The section's kind colour, as a thin line on top of its screen (style.css, Kinds).
  document.documentElement.dataset.section = sections.find((section) => section.owns(path))?.icon ?? '';
  sections.forEach((section, i) => {
    if (section.owns(path)) sectionLinks[i].setAttribute('aria-current', 'page');
    else sectionLinks[i].removeAttribute('aria-current');
  });
  drawQuests(path);
  const inMore = sections.some((section) => section.more && section.owns(path));
  if (inMore) moreButton.setAttribute('aria-current', 'page'); else moreButton.removeAttribute('aria-current');
}

// ---- The top row (on a phone, the foot of the page): what belongs to the whole app and not to one page ----
// Ask your Advisor, with the microphone in it; Recently deleted; Light/Dark (2026-12-26, the owner: "I just like things
// super clean").

// Light or dark. public/theme.js puts the saved choice on the page before it is drawn;
// this switch changes it and remembers it in this browser. Light is the default.
const THEME_KEY = 'notes.theme';
const currentTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

// Ask your Advisor (assistant/2): a small box on every page. The answer opens beside the page you are on
// (public/advisor-panel.js); on a phone it takes the whole screen.
let question = null;
export const takeQuestion = () => { const asked = question; question = null; return asked; };
// Words for the Sovran Advisor box, not yet sent (the Quest page's starts, 2026-11-23): the chat opens with them written in.
let draft = null;
export const takeDraft = () => { const words = draft; draft = null; return words; };
export function openAssistantWith(words, id = null) { draft = String(words ?? ''); navigate(id ? `/assistant/${id}` : '/assistant'); }
export function askOnItsPage(text) { question = { text, context: { path: location.pathname, title: document.title } }; navigate('/assistant'); }
const askInput = el('input', { class: 'ask-input', 'aria-label': 'Ask your Advisor', placeholder: 'Ask your Advisor…', maxlength: 2000 });
const askBox = el('form', {
  class: 'ask-notes',
  onsubmit: (event) => {
    event.preventDefault();
    const text = askInput.value.trim();
    if (!text) return;
    askInput.value = '';
    openAdvisorPanel(text, { path: location.pathname, title: document.title });
  },
}, icon('assistant'), askInput, micPill(), el('button', { type: 'submit', class: 'button button-quiet ask-button' }, 'Send'));
// The box, ready to type in (Notes offers it when a search finds too little).
export function focusAsk(words = '') { askInput.value = words; askInput.focus(); }
const deletedLink = el('a', { class: 'footer-trash', href: '/deleted', 'aria-label': 'Recently deleted' }, icon('trash'), el('span', { class: 'tip', 'aria-hidden': 'true' }, 'Recently deleted'));

// The size of the page that is open, for each section its own. A board has its own zoom.
const size = pageSize();
function sizeOfPage(path) {
  const section = path.startsWith('/boards') ? null : sections.find((s) => s.owns(path)) ?? { name: 'other', label: 'this page' };
  size.show(section?.name ?? null, section?.label ?? section?.name);
}

function themeSwitch() {
  const buttons = {};
  const show = () => {
    for (const [name, button] of Object.entries(buttons)) button.setAttribute('aria-pressed', String(name === currentTheme()));
  };
  const choose = (theme) => {
    if (theme === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* not kept: fine */ }
    show();
  };
  const group = el('div', { class: 'switch', role: 'group', 'aria-label': 'Theme' },
    ...['light', 'dark'].map((name) => (buttons[name] = el('button', {
      type: 'button', class: 'switch-button switch-button-text', onclick: () => choose(name),
    }, name === 'light' ? 'Light' : 'Dark'))));
  show();
  return el('footer', { class: 'page-footer' }, askBox, deletedLink, size, group);
}

app.append(questsSwitch, screen, themeSwitch());

// A file dragged onto a part of the app that doesn't take files is simply ignored: the
// browser must never open it in place of the app.
for (const type of ['dragover', 'drop']) {
  document.addEventListener(type, (event) => {
    if ([...(event.dataTransfer?.types ?? [])].includes('Files')) event.preventDefault();
  });
}

// ---- Moving between screens ----

// A screen can ask to finish something (like saving) before the next one is drawn.
let leaveScreen = null;
export function onLeave(finish) {
  const before = leaveScreen;
  leaveScreen = before ? async () => { await before(); await finish(); } : finish;
}

// Something for the next screen to show once, such as "… deleted. Undo".
let flash = null;
export const setFlash = (value) => { flash = value; };
export const takeFlash = () => { const value = flash; flash = null; return value; };

let routes = [];

export async function navigate(path, { replace = false } = {}) {
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  await route();
}

async function route() {
  if (leaveScreen) {
    const leave = leaveScreen;
    leaveScreen = null;
    await leave();
  }
  afterCapture = () => {};
  forgetPageNames(); // a page may have been renamed meanwhile
  showSection(location.pathname);
  sizeOfPage(location.pathname);
  advisorPanelLeaves(location.pathname);
  askBox.hidden = /^\/assistant(\/|$)/.test(location.pathname);
  refreshInboxCount();
  backBar(location.pathname);
  for (const { path, show } of routes) {
    const match = location.pathname.match(path);
    if (match) return show(...match.slice(1));
  }
}

export function startRouter(list) {
  routes = list;
  // A link inside text (public/editor.js) asks to open its page.
  document.addEventListener('app-navigate', (event) => navigate(event.detail));
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="/"]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    // Links inside text being written belong to the editor, a kept file opens as itself, and a download or a link
    // to a new tab (Settings › Backups and moving) does what it says.
    if (link.closest('[contenteditable="true"]') || link.getAttribute('href').startsWith('/files/') || link.hasAttribute('download') || link.target === '_blank') return;
    event.preventDefault();
    navigate(link.getAttribute('href'));
  });
  window.addEventListener('popstate', () => route());
  route();
}
