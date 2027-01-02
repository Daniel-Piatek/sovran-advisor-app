// A divider you can drag between two panels, like Mail's (the owner, 2 Jan 2027, answers 204 "All 6" and 206 "yes", students too):
// the Inbox, the Planner, My Life, the Assistant, Notes and Boards. Drag it, or focus it and use the arrows, to
// make a panel wider or narrower; a double-click puts it back to its first width. Each screen keeps its own width
// in this browser. The divider lies over the gap between the panels, so no screen's columns change; it only
// shows while the panel it sizes is on the screen beside another.
import { scaleOf } from './page-size.js';
import { el } from './ui.js';
import { app, onLeave } from './shell.js';

const STEP = 16;

// A width written in tokens.css, in pixels: "260px" or "17rem".
export function cssWidth(value) {
  const text = String(value || '').trim();
  const n = parseFloat(text);
  if (!(n > 0)) return 0;
  if (text.endsWith('rem')) return Math.round(n * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16));
  return Math.round(n);
}

// The width a panel may have: between its least and most, and never more than 60% of the room.
export const clampWidth = (px, { min, max }, room = Infinity) => Math.round(Math.max(min, Math.min(max, room * 0.6, px)));

// layout: the grid holding the panels. panel: the panel the divider sizes. cssVar: the width the layout's columns read.
// side: 'left' when the panel is the first column, 'right' when it is the last. gap: the space between the panels.
// The first width is the one tokens.css gives (a narrow window may give a smaller one), so the look stays in one place.
export function addDivider(layout, panel, { key, cssVar, min = 200, max = 720, side = 'left', gap = 'var(--space-3)', label = 'Width of the list' }) {
  app.style.removeProperty(cssVar);
  const initial = cssWidth(getComputedStyle(app).getPropertyValue(cssVar)) || min;
  const saved = () => { try { const n = Number(localStorage.getItem(key)); return n > 0 ? n : initial; } catch { return initial; } };
  const room = () => layout.offsetWidth || Infinity;
  const divider = el('div', {
    class: `col-divider is-${side}`, role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': label,
    'aria-valuemin': String(min), 'aria-valuemax': String(max), title: 'Drag to change the width · double-click to reset',
  });
  divider.style.setProperty(side === 'left' ? 'left' : 'right', `calc(var(${cssVar}) + (${gap}) / 2 - var(--col-divider-width) / 2)`);
  let wanted = saved();
  const set = (px, keep = false) => {
    const w = clampWidth(px, { min, max }, room());
    app.style.setProperty(cssVar, `${w}px`);
    divider.setAttribute('aria-valuenow', String(w));
    if (keep) { wanted = w; try { localStorage.setItem(key, String(w)); } catch { /* not kept, still set */ } }
    return w;
  };
  const now = () => Number(divider.getAttribute('aria-valuenow')) || initial;
  const sign = side === 'left' ? 1 : -1;
  divider.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const x0 = event.clientX;
    const w0 = now();
    const large = scaleOf(layout); // the size of the page (page-size.js)
    divider.setPointerCapture(event.pointerId);
    divider.classList.add('is-dragging');
    const at = (e) => w0 + sign * (e.clientX - x0) / large;
    const moveTo = (e) => set(at(e));
    const end = (e) => {
      set(at(e), true);
      divider.classList.remove('is-dragging');
      divider.removeEventListener('pointermove', moveTo);
      divider.removeEventListener('pointerup', end);
      divider.removeEventListener('pointercancel', end);
    };
    divider.addEventListener('pointermove', moveTo);
    divider.addEventListener('pointerup', end);
    divider.addEventListener('pointercancel', end);
  });
  divider.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? STEP * 4 : STEP;
    const wider = side === 'left' ? 'ArrowRight' : 'ArrowLeft';
    const narrower = side === 'left' ? 'ArrowLeft' : 'ArrowRight';
    const to = { [narrower]: now() - step, [wider]: now() + step, Home: min, End: max }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    set(to, true);
  });
  divider.addEventListener('dblclick', () => { try { localStorage.removeItem(key); } catch { /* fine */ } wanted = initial; set(initial); });

  // Shown only while the panel stands beside another one (not on a phone, not while the panel is hidden).
  const columns = () => getComputedStyle(layout).gridTemplateColumns.split(' ').filter((c) => c && c !== 'none').length;
  const check = () => {
    if (!divider.isConnected) return;
    divider.hidden = !(panel.isConnected && panel.offsetWidth > 0 && columns() > 1);
  };
  let fitted = 0;
  const watch = new ResizeObserver(() => {
    // A smaller window: the panel keeps to 60% of the room, without changing the width kept.
    const r = room();
    if (r !== fitted) { fitted = r; set(wanted); }
    check();
  });
  layout.classList.add('has-col-divider');
  layout.append(divider);
  set(wanted);
  watch.observe(layout);
  watch.observe(panel);
  onLeave(() => { watch.disconnect(); app.style.removeProperty(cssVar); });
  return divider;
}
