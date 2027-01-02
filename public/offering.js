// Destiny Quest: Your Offering Unfolds (module offering, 2026-12-25, the owner's design: his clickable draft). The 33 steps
// of a student's own offering, one at a time. On the left the steps in their four stages; in the middle only the work of the
// step that is open: its teaching, what the charts say, their choice; on the right their own notes, the talk with Sovran
// Advisor and the messages with Daniel on this step, one at a time. Above every step an arrow flies to its target, one dot a step, and the
// target gains a colour with each stage.
//
//   /destiny-quest            the step to go on with       /destiny-quest/step-<n>     one step
//   /destiny-quest/offering   My offering                  /destiny-quest/messages     every message with Daniel
//   /destiny-quest/stage-<n>  shown when a stage is finished; /destiny-quest/finished  the closing screen
//
// The words come from the Sovran cloud through this computer (GET /api/offering, offering.js). What is typed is kept as it
// is typed; a choice counts once it is saved. The page is drawn as text (e() makes every word safe) and drawn again when
// something changes; while an answer streams in, only the talk is.

import markdownit from '/vendor/markdown-it/index.mjs';
import { menuDrawing, request } from './ui.js';
import { app, screen, navigate, onLeave, refreshOfferingCount } from './shell.js';
import { attach, coverPoster, thumbSrc } from './quest-new.js';
import { cellId, cellsOf, hasTable, splitTable, tableNotesId, withTable } from './offering-table.js';
import { C as central, centralClick, centralInput, centralKey, centralView, cameTo, flushCentral, loadCentral, ring, useCentral } from './offering-central.js';
import { invitationsView } from './offering-central-people.js';

const HOME = '/destiny-quest';
const SAVE_MS = 600;
const LOOK_MS = 120_000; // how often it asks for something new from Daniel, while the window is in front
const LAYOUT = 'offering.columns'; // the columns' shares of the row, and which are closed, in this browser
const markdown = markdownit({ html: false, linkify: true, breaks: true });
const plainLink = markdown.renderer.rules.link_open ?? ((tokens, i, options, env, self) => self.renderToken(tokens, i, options));
markdown.renderer.rules.link_open = (tokens, i, options, env, self) => {
  if (!tokens[i].attrGet('href')?.startsWith('/')) { tokens[i].attrSet('target', '_blank'); tokens[i].attrSet('rel', 'noopener noreferrer'); }
  return plainLink(tokens, i, options, env, self);
};

const $ = (id) => document.getElementById(`of-${id}`);
const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lines = (s) => e(s).replace(/\n/g, '<br>');
const list = (value) => (Array.isArray(value) ? value : []);

// ---- Drawings ----
const chev = '<svg class="of-chev" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const wrote = '<span class="of-wrote" role="img" aria-label="Daniel wrote to you" title="Daniel wrote to you"></span>';
const rightArrow = '<svg viewBox="0 0 14 12" width="14" height="12" aria-hidden="true"><path d="M1.5 6h10.5M7.7 1.6 12.2 6 7.7 10.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const dots = '<span class="of-dots"><i></i><i></i><i></i></span>';

// ---- What the page knows ----
let P = null; // the page as this computer has it (offering.js keptOffering)
let root = null;
const V = { view: 'step', at: 1, stage: 0, fold: {}, more: {}, deeper: {}, part: {}, history: false, picks: null, mission: 0, note: null, edit: false, ownMission: false, aside: {} };
const talks = {}; // step → { messages, words, live, pending, doing, error }
const boxes = { say: {}, daniel: {} }; // words in the two writing boxes, not sent yet
const reading = { busy: new Set(), problem: {} };
const short = { busy: false, problem: '' };
const size = { l: 0.15, r: 0.21, nl: false, nr: false, side: 'advisor' }; // the two outer columns, as shares of the row (D, 26 Dec 2026), and which of its three parts the right one shows
const wide = { l: 0, r: 0 }; // what they are now, in pixels
try { Object.assign(size, JSON.parse(localStorage.getItem(LAYOUT) ?? '{}')); } catch { /* as it comes */ }
const keepSize = () => { try { localStorage.setItem(LAYOUT, JSON.stringify(size)); } catch { /* not kept: fine */ } };

const all = () => P.words.map((s) => s.n);
const word = (n) => { const s = P.words.find((x) => x.n === n) ?? { n, name: '' }; return { ...s, ...(s.money?.[P.me.money || 'u'] ?? {}) }; };
// A step's name as a title: every word with a capital, but not the small words inside it, like “of” and “the” (the owner, 1 Jan 2027).
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'nor', 'of', 'on', 'or', 'the', 'to', 'with']);
export const titled = (name) => String(name ?? '').split(' ').map((w, i, all) => w.split('-').map((x, j) => ((i || j) && i < all.length - 1 && SMALL.has(x.toLowerCase()) ? x.toLowerCase() : x.charAt(0).toUpperCase() + x.slice(1))).join('-')).join(' ');
const nameOf = (n) => titled(word(n).name);
const mine = (n) => P.steps[n] ?? {};
const choice = (n) => P.choices[n]?.[0];
const has = (n) => Boolean(choice(n) && !choice(n).left_out);
const said = (n) => (choice(n)?.left_out ? 'Left out: not for me.' : choice(n)?.text ?? '');
const stageOf = (n) => P.stages.find((s) => n >= s.from && n <= s.to) ?? P.stages[0];
const stepsOf = (s) => all().filter((n) => n >= s.from && n <= s.to);
const threadOf = (n) => P.messages.filter((m) => m.step === n);
const fresh = (n) => threadOf(n).some((m) => m.from_daniel && !m.read_at);
const waits = (n) => fresh(n) || Boolean(threadOf(n).at(-1)?.from_daniel && threadOf(n).at(-1).wants_answer);
const count = () => Object.keys(P.choices).length;
const toLookAt = () => all().filter((n) => mine(n).look).length;
const before = (n) => all().filter((m) => m < n && list(word(m).touches).includes(n) && has(m));
// A step that may wait (offering.js, waits) is next until the student has gone on past it; then it comes last.
const mayWait = (n) => list(P.page.waits).includes(n);
const nextStep = () => { const open = all().filter((n) => !choice(n) && stageOf(n).open); return open.find((n) => !mayWait(n) || !all().some((m) => m > n && choice(m))) ?? open[0]; };

// ---- Kept as it is typed ----
let dirty = {};
let sending = Promise.resolve();
let saveTimer = null;
function typed(n, key, value) {
  (P.steps[n] ??= {})[key] = value;
  (dirty[n] ??= {})[key] = value;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, SAVE_MS);
}
const typedAnswer = (id, value) => typedMe('answers', { ...P.me.answers, [id]: value });
const typedMe = (key, value) => { P.me[key] = value; (dirty.me ??= {})[key] = value; clearTimeout(saveTimer); saveTimer = setTimeout(flush, SAVE_MS); };
function flush() {
  clearTimeout(saveTimer);
  const now = dirty;
  dirty = {};
  if (Object.keys(now).length) {
    sending = sending.then(async () => {
      for (const [n, changes] of Object.entries(now)) {
        try { await request('PUT', n === 'me' ? '/api/offering/me' : `/api/offering/steps/${n}`, changes, { keepalive: true }); } catch (err) {
          dirty[n] = { ...changes, ...dirty[n] }; // goes with the next save
          tell(err.status ? err.message : 'What you typed isn’t saved yet. Is Sovran Central still running?');
        }
      }
    });
  }
  return sending;
}
function take(page) {
  if (!page?.open) return;
  P = page;
  for (const [n, changes] of Object.entries(dirty)) { if (n === 'me') Object.assign(P.me, changes); else P.steps[n] = { ...P.steps[n], ...changes }; }
  // The stages open now were shown: the red dot by Destiny Quest is for one they haven't been in yet.
  const open = P.stages.filter((s) => s.open).length;
  if (open !== (P.me.opened ?? 0)) { P.me.opened = open; request('PUT', '/api/offering/me', { opened: open }).then(refreshOfferingCount, () => {}); }
}
async function change(path, body = {}) {
  await flush();
  const answer = await request('POST', `/api/offering/${path}`, body);
  take('open' in answer ? answer : answer.page);
  return answer;
}
let toastTimer = null;
function tell(words) {
  const box = $('toast');
  if (!box) return;
  box.textContent = words;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 5000);
}

// ---- The top: the badge and Destiny Quest, the arrow with the page's name under it, the two buttons ----
// Under the page's name: the stage you are in, in its colour, and how many steps are decided.
function decidedLine() {
  const n = count();
  const total = all().length;
  if (n >= total) return `All ${total} decided`;
  const i = partsDone(n).findIndex((x) => x < 1);
  return `<b style="color:${STAGE[i]}">${e(P.stages[i].title)}</b> · ${n} of ${total} decided`;
}
function topBar() {
  const step = V.view === 'step';
  const looks = toLookAt();
  const back = `‹ Back to step ${V.at}`;
  const to = (view, path, words, kind = '') => `<button type="button" class="of-btn${kind}" data-go="${V.view === view ? `/step-${V.at}` : path}">${V.view === view ? back : words}</button>`;
  // The way back to the whole Quest's mission (the owner, 2 Jan 2027: "we need a way back to get to the slide for the Destiny Quest
  // mission after it's been encountered the first time"): under the archer, and on top of the steps on the left.
  // A small piece of the mission's own painting with two words on its dark side (he, the same night: "they need to look nicer than
  // that... maybe there's a way to do it where it doesn't need all those words").
  const whole = P.page.mission ? '<button type="button" class="of-whole" data-go="/mission" aria-label="Your Destiny Quest mission" title="Your Destiny Quest mission"><span>Quest<br>mission</span></button>' : '';
  return `<header class="of-panel of-top">
<div class="of-top-left"><h1 class="of-logo"><span class="of-vh">Destiny Quest</span><img class="logo-light" src="/brand/logo-destiny.svg" alt=""><img class="logo-dark" src="/brand/logo-destiny-dark.svg" alt=""></h1></div>
<div class="of-top-mid">${atStart() ? '' : `<p class="of-name"><small>${decidedLine()}${looks ? ` · ${looks} to look at again` : ''}</small>${step ? `<button type="button" class="of-peek" data-do="peek" aria-expanded="${peek.on}" aria-controls="of-fold" aria-label="${peek.on ? 'Hide' : 'Show'} the way to your target">${down}</button>` : ''}</p>`}</div>
<div class="of-top-right">${atStart() ? '' : `<div class="of-top-two">${V.view === 'messages' ? to('messages', '/messages') : ''}${to('offering', '/offering', 'My offering', ' of-mine')}</div>`}</div>${step ? `<div class="of-fold-out" id="of-fold"${peek.on ? ' data-open' : ''}><svg class="of-fly" data-fly="low" role="img"></svg>${whole}</div>` : ''}</header>`;
}

// The archer on the way to the target stays folded away; the small arrow by the count opens it (the owner, 26 Dec 2026: the
// students' "bird's-eye view"). It opens under the pointer, a click keeps it open, and it opens by itself for a moment when a
// choice was saved. It folds out over the page, so nothing under it moves.
const down = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const peek = { on: false, pinned: false, left: true, timer: 0 }; // left: the pointer has been away since a click closed it
function showPeek(on, { pin = false, ms = 0 } = {}) {
  clearTimeout(peek.timer);
  peek.on = on;
  peek.pinned = on && pin;
  const [fold, button] = [$('fold'), root?.querySelector('.of-peek')];
  if (fold) fold.toggleAttribute('data-open', on);
  if (button) { button.setAttribute('aria-expanded', String(on)); button.setAttribute('aria-label', `${on ? 'Hide' : 'Show'} the way to your target`); }
  if (on) { flights(); if (ms) peek.timer = setTimeout(() => showPeek(false), ms); }
}
// The four stages go by their name and a picture, and only the steps have numbers, so there is one row of numbers on the page
// (the owner, 2026-12-27: "an image for each of the four stages"): a light bulb, a pot, building blocks, a paper plane. 48 wide.
export const STAGE_PICTURE = [
  '<path class="of-tint" d="M24 6a13 13 0 0 0-7.6 23.6c1.6 1.2 2.4 2.6 2.4 4.4h10.4c0-1.8.8-3.2 2.4-4.4A13 13 0 0 0 24 6z"/><g stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M24 6a13 13 0 0 0-7.6 23.6c1.6 1.2 2.4 2.6 2.4 4.4h10.4c0-1.8.8-3.2 2.4-4.4A13 13 0 0 0 24 6z"/><path d="M19.5 38.5h9M21.5 43h5"/><path d="M20 21l4 4 4-4M24 25v9"/></g>',
  '<path class="of-tint" d="M18 7h12l-1.5 6c5 2.6 8 7 8 12.500C36.5 32 32 36 30 37H18c-2-1-6.5-5-6.5-11.5 0-5.5 3-9.9 8-12.500z"/><g stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M17 7h14M19.5 7v6c-5 2.6-8 7-8 12.500C11.5 32 16 36 18 37h12c2-1 6.5-5 6.5-11.5 0-5.5-3-9.9-8-12.500V7"/><path d="M12 22.500c3 2.5 5 2.5 8 0s5-2.5 8 0 5 2.5 8 0"/><path d="M8 42h32"/></g>',
  '<path class="of-tint" d="M7 29h16v12H7zM25 29h16v12H25zM16 15h16v12H16z"/><g stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M7 29h16v12H7zM25 29h16v12H25zM16 15h16v12H16z"/><path d="M24 4v5M21 7l3 3 3-3"/></g>',
  '<path class="of-tint" d="M42 7L5 21l12 6 4 14 6-9 9 6z"/><g stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M42 7L5 21l12 6 4 14 6-9 9 6z"/><path d="M42 7L17 27M42 7L27 32"/></g>',
];
const STAGE = ['var(--of-s1)', 'var(--of-s2)', 'var(--of-s3)', 'var(--of-s4)'];
const RING = ['var(--of-ring-1)', 'var(--of-ring-2)', 'var(--of-ring-3)', 'var(--of-ring-4)'];
const UNLIT = ['var(--of-off-0)', 'var(--of-off-1)', 'var(--of-off-2)', 'var(--of-off-3)', 'var(--of-off-4)'];
// The arrow (the owner's choice, 25 Dec 2026): it counts steps decided or left out, and only ever flies forward.
const partsDone = (n) => P.stages.map((s) => { const d = Math.max(0, Math.min(n, s.count)); n -= d; return d / s.count; });
const yinYang = (x, y, r, a, b) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${b}"/><path d="M${x} ${y - r}A${r} ${r} 0 0 0 ${x} ${y + r}A${r / 2} ${r / 2} 0 0 0 ${x} ${y}A${r / 2} ${r / 2} 0 0 1 ${x} ${y - r}" fill="${a}"/><circle cx="${x}" cy="${y - r / 2}" r="${r * 0.15}" fill="${b}"/><circle cx="${x}" cy="${y + r / 2}" r="${r * 0.15}" fill="${a}"/>`;
function drawFlight(node, n, at) {
  // The owner's pick, 26 Dec 2026: a slim archer, one straight line in the four stages' colours, and a flat target whose
  // rings fill in stage by stage.
  const total = all().length;
  const low = node.dataset.fly === 'low'; // in the top row; larger on My offering and the closing screen
  const W = node.clientWidth || 600;
  const narrow = W < (low ? 480 : 560);
  const small = low && narrow;
  const s = low ? (narrow ? 0.46 : 0.6) : narrow ? 0.52 : 1;
  const top = low ? 7 : 4;
  const H = Math.round(172 * s) + top + 3;
  const y = 88 * s + top; // the line leaves the archer's hand
  const done = partsDone(n).map((x) => x >= 1);
  node.setAttribute('viewBox', `0 0 ${W} ${H}`);
  node.style.height = `${H}px`;
  node.setAttribute('aria-label', `${n} of ${total} steps finished`);
  const r = low ? (narrow ? 24 : 38) : narrow ? 30 : 62;
  const tx = W - r - 6;
  const x0 = 143 * s;
  const x1 = tx - r - (small ? 5 : 8);
  const X = (t) => x0 + (x1 - x0) * t;
  const f = (z) => z.toFixed(1);
  const ink = 'var(--color-text-faint)';
  const fly = 'var(--of-fly)';
  const pull = at < 0.004;
  let o = '';
  P.stages.forEach((st, i) => {
    const u = (st.to - st.count) / total;
    const v = st.to / total;
    o += `<path d="M${f(X(u))} ${f(y)}H${f(X(v))}" stroke="${STAGE[i]}" stroke-opacity=".3" stroke-width="${small ? 1.5 : 2}" stroke-linecap="round"/>`;
    if (at > u) o += `<path d="M${f(X(u))} ${f(y)}H${f(X(Math.min(at, v)))}" stroke="${STAGE[i]}" stroke-width="${narrow ? 2.4 : low ? 3.2 : 4}" stroke-linecap="round"/>`;
  });
  const ends = P.stages.slice(0, -1).map((x) => x.to);
  const rd = narrow ? 2.1 : low ? 2.8 : 3.6;
  const rg = narrow ? 4.4 : low ? 6.5 : 9;
  for (let k = 1; k < total; k++) {
    const i = stageOf(k).number - 1;
    const x = f(X(k / total));
    const on = k <= n;
    if (!ends.includes(k)) o += `<circle cx="${x}" cy="${f(y)}" r="${on ? rd + 0.3 : rd}" fill="${on ? STAGE[i] : 'var(--color-bg)'}" stroke="${STAGE[i]}" stroke-opacity="${on ? 1 : 0.6}" stroke-width="1.3"/>`;
    else o += `<circle cx="${x}" cy="${f(y)}" r="${f(rg)}" fill="${on ? STAGE[i] : 'var(--color-bg)'}" stroke="${STAGE[i]}" stroke-width="${narrow ? 1.6 : 2.2}"/>${on && !narrow ? `<path d="M${f(X(k / total) - rg * 0.46)} ${f(y)}l${f(rg * 0.34)} ${f(rg * 0.36)}l${f(rg * 0.58)} ${f(-rg * 0.68)}" fill="none" stroke="var(--color-bg)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` : ''}`;
  }
  o += `<g transform="translate(0 ${top}) scale(${s})" fill="none" stroke="${ink}" stroke-linecap="round" stroke-linejoin="round"><circle cx="55" cy="66" r="9.5" fill="${ink}" stroke="none"/><path d="M52 88L50.5 126" stroke-width="11"/><path d="M50 128L36 172M51 128L68 172" stroke-width="6"/><path d="M52 88L100 88" stroke-width="5"/><path d="M50 88L28 92L${pull ? 66 : 48} ${pull ? 88 : 84}" stroke-width="5"/><path d="M92 38Q124 88 92 138" stroke="var(--of-bow)" stroke-width="5.5"/><path d="M92 38L${pull ? 66 : 92} 88L92 138" stroke="var(--color-text)" stroke-width="1.6"/></g>`;
  if (n === total && at > 0.999) o += `<image href="/brand/destiny-bullseye.svg" x="${f(tx - r - 5)}" y="${f(y - r - 5)}" width="${2 * r + 10}" height="${2 * r + 10}"/>`;
  else {
    const ring = (i, at2, r2) => `<circle cx="${f(tx)}" cy="${f(y)}" r="${f(r2)}" ${done[i] ? `fill="${RING[i]}" stroke="var(--color-bg)" stroke-width="1.6"` : `fill="${UNLIT[at2]}" stroke="${RING[i]}" stroke-opacity=".6" stroke-width="1.4"`}/>`;
    const yr = r * 0.42;
    o += ring(0, 1, r) + ring(1, 2, r * 0.7) + `<circle cx="${f(tx)}" cy="${f(y)}" r="${f(yr + 1.4)}" fill="var(--color-bg)"/>` + yinYang(Number(f(tx)), Number(f(y)), yr, done[2] ? RING[2] : UNLIT[3], done[3] ? RING[3] : UNLIT[4]);
    if (!done[2] || !done[3]) o += `<circle cx="${f(tx)}" cy="${f(y)}" r="${f(yr)}" fill="none" stroke="${RING[2]}" stroke-opacity=".5" stroke-width="1.2"/>`;
    const k = low ? (narrow ? 0.68 : 0.95) : narrow ? 0.75 : 1.5;
    o += `<g transform="translate(${f(pull ? x0 - 2 : X(at))},${f(y)}) scale(${k})"><path d="M-52 0H-9" stroke="${fly}" stroke-width="3.6" stroke-linecap="round"/><path d="M0 0L-17 -7.5L-12.5 0L-17 7.5Z" fill="${fly}"/><path d="M-38 0L-46 -7.5H-58L-51 0L-58 7.5H-46Z" fill="${fly}"/></g>`;
  }
  node.innerHTML = o;
}
let air = -1; // where the arrow is now, 0 to 1
let wing = 0;
const flights = () => { for (const node of root.querySelectorAll('[data-fly]')) drawFlight(node, count(), Math.max(0, air)); };
// On My offering: the arrow larger, and the four stages under it.
const bigFlight = () => { const done = partsDone(count()); return `<div class="of-flight"><svg data-fly="big" role="img"></svg><div class="of-stages">${P.stages.map((s, i) => `<div data-stage="${s.number}" style="--of-part:${Math.round(done[i] * 100)}%"><i></i><b>${e(s.title)}</b>${done[i] >= 1 ? 'Finished' : `${Math.round(done[i] * s.count)} of ${s.count} steps`}</div>`).join('')}</div></div>`; };
function fly() {
  const end = count() / all().length;
  cancelAnimationFrame(wing);
  if (!root.querySelector('[data-fly]')) return;
  if (air < 0 || air >= end || matchMedia('(prefers-reduced-motion: reduce)').matches) { air = end; flights(); return; }
  const from = air;
  const start = performance.now();
  const frame = (t) => {
    const u = Math.min(1, Math.max(0, (t - start) / 700));
    air = from + (end - from) * (1 - (1 - u) ** 3);
    flights();
    if (u < 1) wing = requestAnimationFrame(frame);
  };
  wing = requestAnimationFrame(frame);
}

// Before the first mission is accepted, the top row has no buttons yet.
const atStart = () => (V.view === 'mission' && missionDue(0)) || (V.view === 'begin' && !P.me.told);
// A mission is written 'Your mission, should you choose to accept it: By …', and shown in those two parts.
const ARROW = 'M0 0 L-32 -13.8 L-25.92 -4.6 H-110 L-125 -17.5 H-166 L-151 -4.6 L-181 -1 V1 H-151 L-166 17.5 H-125 L-110 4.6 H-25.92 L-32 13.8 Z'; // the Destiny arrow (brand v4, Destiny-2), tip at 0 0
const missionOf = (words) => { const [head, ...rest] = String(words ?? '').split(': '); return rest.length ? [head, rest.join(': ')] : [head]; };
const missionDue = (n) => !list(P.me.missions).includes(n) && Boolean(n ? P.stages[n - 1]?.mission : P.page.mission);

// ---- The left: the steps in their stages ----
const shortMonth = (words) => String(words).replace(/\b(January|February|March|April|June|July|August|September|October|November|December)\b/g, (m) => m.slice(0, 3));
// The day the last choice of a finished stage was first made.
const lastDay = (ids) => new Date(Math.max(...ids.map((m) => Date.parse(P.choices[m]?.at(-1)?.at ?? 0)))).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
// Each stage is a target (the owner, 26 Dec 2026: "so they really see their progress"): the ring around its picture fills with
// every choice, and once all are saved the whole target stands there, with an arrow in it.
let shot = 0; // the stage just finished: its arrow flies in once
function stageTarget(number, n, of) {
  const whole = 2 * Math.PI * 18.2;
  const words = n === of ? '<span class="of-vh">Finished.</span>' : '';
  const at = (r, fill) => `<circle cx="20" cy="20" r="${r}" fill="${fill}"/>`;
  if (n === of) {
    return `<span class="of-target${shot === number ? ' is-shot' : ''}">${words}<svg viewBox="0 0 40 40" aria-hidden="true">${at(19, 'var(--of-sc)')}${at(13.5, 'var(--x-paper)')}${at(9, 'var(--of-sc)')}${at(4, 'var(--x-paper)')}<g class="of-shaft"><path d="M-3 43L15 25" stroke="var(--x-paper)" stroke-width="7" stroke-linecap="round"/><path d="M20 20L10.5 23l6.5 6.5z" fill="var(--x-paper)" stroke="var(--x-paper)" stroke-width="4" stroke-linejoin="round"/><path d="M-3 43L15 25" stroke="var(--x-ink)" stroke-width="2.4" stroke-linecap="round"/><path d="M4.5 35.5h-6.5M4.5 35.5v6.5M.8 39.2h-6.5M.8 39.2v6.5" fill="none" stroke="var(--x-ink)" stroke-width="2" stroke-linecap="round"/><path d="M20.5 19.5L10.8 23l6.2 6.2z" fill="var(--x-ink)"/></g></svg></span>`;
  }
  return `<span class="of-target">${words}<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.2" fill="none" stroke="color-mix(in srgb, var(--of-sc) 26%, var(--x-paper))" stroke-width="3.2"/>${n ? `<circle cx="20" cy="20" r="18.2" fill="none" stroke="var(--of-sc)" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="${(whole * n / of).toFixed(1)} ${whole.toFixed(1)}" transform="rotate(-90 20 20)"/>` : ''}<g class="of-stage-picture" transform="translate(7 7) scale(.542)">${STAGE_PICTURE[number - 1] ?? ''}</g></svg></span>`;
}
function railView() {
  const next = nextStep();
  return `<nav class="of-panel of-rail" id="of-rail" aria-label="The ${all().length} steps">${P.page.mission ? '<button type="button" class="of-whole" data-go="/mission" aria-label="Your Destiny Quest mission" title="Your Destiny Quest mission"><span>Quest<br>mission</span></button>' : ''}${P.stages.map((s) => {
    const ids = stepsOf(s);
    const show = V.fold[s.number];
    const look = '<span class="of-o is-look" role="img" aria-label="Look again" title="Look again">!</span>';
    const flags = show ? '' : `${ids.some(waits) ? wrote : ''}${ids.some((m) => mine(m).look) ? look : ''}`;
    const n = ids.filter(choice).length;
    const won = n === ids.length;
    const target = s.target ? `<small>Target: ${e(shortMonth(s.target))}</small>` : '';
    const how = won ? `<small class="is-won">Completed ${e(lastDay(ids))}</small>` : `${n || stageOf(nextStep()) === s ? `<small>${n} of ${ids.length} decided</small>` : ''}${target}`;
    const head = `<h2 class="of-stage"${!show && stageOf(V.at) === s ? ' data-here' : ''} data-stage="${s.number}"><button type="button" data-fold="${s.number}" aria-expanded="${Boolean(show)}"><span class="of-stage-name">${stageTarget(s.number, n, ids.length)}<span>${e(s.title)}${how}</span></span>${flags}${chev}</button></h2>`;
    if (!show) return head;
    return `${head}<div class="of-group" data-stage="${s.number}">${s.mission ? `<button type="button" class="of-mission-open" data-go="/mission-${s.number}"><b><svg viewBox="0 0 48 48" aria-hidden="true"><g class="of-stage-picture">${STAGE_PICTURE[s.number - 1] ?? ''}</g></svg>This stage’s mission</b><span>${e(missionOf(s.mission).at(-1))}</span></button>` : ''}${ids.map((m) => {
      const l = mine(m).look;
      const d = choice(m);
      const isNext = m === next && !l;
      const tip = l ? 'Look again' : isNext ? 'Next' : '';
      return `<button type="button" class="of-step" data-go="/step-${m}"${stageOf(m).open ? '' : ' disabled'}${m === V.at ? ' aria-current="step"' : ''}><span class="of-o ${l ? 'is-look' : d ? 'is-done' : isNext ? 'is-next' : ''}"${tip ? ` title="${tip}"` : ''}>${l ? '!' : d ? '✓' : isNext ? rightArrow : m}</span><span>${e(nameOf(m))}${tip || d ? `<span class="of-vh">. ${tip || 'Decided'}</span>` : ''}</span>${waits(m) ? wrote : ''}</button>`;
    }).join('')}</div>`;
  }).join('')}</nav>`;
}

// ---- The middle: only the work of this step ----
// A few short questions about the student, in the steps that have them (the step's `start`): with answers to tap, or words
// of their own. Whether they want to be paid ('money') changes the words of a few steps,
// so that question stands above the text of its step, and the others stay further down.
function aboutYou(questions, title = 'About you') {
  if (!questions.length) return '';
  return `<section class="of-box of-about"><h3 class="of-hd">${title}</h3>${questions.map((q) => {
    const id = `of-about-${e(q.id)}`;
    const hint = q.hint ? `<p class="of-hint" id="${id}-hint">${e(q.hint)}</p>` : '';
    if (!q.tap) return `<label class="of-label" for="${id}">${e(q.question)}</label>${hint}<textarea id="${id}" data-about="${e(q.id)}" rows="2" maxlength="1000"${hint ? ` aria-describedby="${id}-hint"` : ''}>${e(P.me.answers[q.id])}</textarea>`;
    const one = ([k, words]) => (q.id === 'money' ? `<button type="button" data-money="${e(k)}" aria-pressed="${P.me.money === k}">${e(words)}</button>`
      : `<button type="button" data-tap="${e(q.id)}" data-words="${e(words)}" aria-pressed="${P.me.answers[q.id] === words}">${e(words)}</button>`);
    return `<p class="of-label" id="${id}">${e(q.question)}</p>${hint}<div class="of-chips" role="group" aria-labelledby="${id}">${q.tap.map(one).join('')}</div>`;
  }).join('')}</section>`;
}

// The parts of a step, under its name: the same in every step, A to D (the owner, 1 Jan 2027: "maybe it's better to have them
// lettered"). A ring holds the part's letter and becomes a tick once the part is done: the film watched, the reading seen,
// something written to the Advisor, the choice made. A click goes to the part. The talk is gold, the Advisor's colour.
const noCharts = (n) => Boolean(word(n).agree || word(n).no_charts || mine(n).reading_state === 'none');
const SEEN = 'offering.charts-seen'; // which readings were seen, kept on this computer only
const seenCharts = () => { try { return list(JSON.parse(localStorage.getItem(SEEN))); } catch { return []; } };
const sawCharts = (n) => seenCharts().includes(n);
const sawChartsNow = (n) => { try { localStorage.setItem(SEEN, JSON.stringify([...new Set([...seenCharts(), n])])); } catch { /* not kept */ } drawPath(); };
const talked = (n) => list(talks[n]?.messages).some((m) => m.role === 'user');
const PARTS = [['Watch the film', 'A short film opens every step. You can take notes beside it.'], ['Your charts', 'You read what your charts say about this step. A few steps have no reading.'], ['Talk it through', 'Your Advisor asks you questions and helps you find your words.'], ['My choice', 'You write down what you’ve decided. Then you go on to the next step.']];
function pathView(n) {
  const f = filmOf(n);
  const min = Number(f?.duration) ? ` · ${Math.max(1, Math.round(f.duration / 60))} min` : '';
  const parts = [['film', `${PARTS[0][0]}${min}`, Boolean(P.me.watched?.[n])], ['charts', noCharts(n) ? 'No chart reading' : PARTS[1][0], sawCharts(n)], ['talk', PARTS[2][0], talked(n)], ['choice', PARTS[3][0], has(n)]];
  return `<nav class="of-path" id="of-path" aria-label="The parts of this step">${parts.map(([k, words, done], i) => ((k === 'film' && !f) || (k === 'charts' && noCharts(n)) ? `<span class="of-part-off"><span class="of-ring" aria-hidden="true">${'ABCD'[i]}</span><span>${k === 'film' ? 'No film yet' : words}</span></span>` : `<button type="button" data-path="${k}"${done ? ' class="is-done"' : ''}><span class="of-ring" aria-hidden="true">${done ? '✓' : 'ABCD'[i]}</span><span>${words}${done ? '<span class="of-vh">, done</span>' : ''}</span></button>`)).join('')}</nav>`;
}
const drawPath = () => { if ($('path') && V.view === 'step') $('path').outerHTML = pathView(V.at); };
// The reading counts as seen once it has stood on the screen for a moment, after the film.
let chartsEye = null;
function seeCharts() {
  chartsEye?.disconnect();
  const n = V.at;
  if (V.view !== 'step' || !$('charts') || noCharts(n) || sawCharts(n) || !mine(n).reading || (filmOf(n) && !P.me.watched?.[n]) || !('IntersectionObserver' in window)) return;
  chartsEye = new IntersectionObserver(([x]) => {
    if (!x.isIntersecting) return;
    chartsEye.disconnect();
    setTimeout(() => { if (V.at === n && V.view === 'step' && $('charts')) { sawChartsNow(n); } }, 1500);
  }, { threshold: 0.5 });
  chartsEye.observe($('charts'));
}
async function toPart(k) {
  const go = (node) => node?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  if (k === 'film') go($('film'));
  else if (k === 'charts') { go($('charts')?.closest('.of-box')); if (mine(V.at).reading && !sawCharts(V.at)) sawChartsNow(V.at); }
  else if (k === 'talk') { size.nr = false; await openSide('advisor'); if (narrow.matches) go($('side')); $('say')?.focus({ preventScroll: true }); }
  else if ($('choice')) toChoice(); else go(root.querySelector('.of-main'));
}

function chartsView(n) {
  const s = word(n);
  const m = mine(n);
  if (s.no_charts) return '<p>There’s no chart reading for this step, because it’s a practical decision that only you can make.</p>';
  if (m.reading_state === 'none') return '<p>There’s no chart reading for this step. You decide this one yourself.</p>';
  const problem = reading.problem[n];
  const busy = `<div class="of-busy" role="status">${dots}Your Advisor is reading your charts and checking what it writes. This can take a few minutes, and you can go on with the step meanwhile.</div>`;
  if (!m.reading) {
    if (problem) return `<p role="alert">${e(problem.message)}</p>${problem.status === 409 ? '' : '<button type="button" class="of-btn" data-do="read">Try again</button>'}`;
    if (!P.me.told) return '<p>Your Advisor will read your charts when you’ve finished the page “Before you begin”.</p><button type="button" class="of-btn" data-go="/begin">Open “Before you begin”</button>';
    return busy;
  }
  if (reading.busy.has(n)) return busy;
  const older = m.older ? `<div class="of-older"><p class="of-hint" role="${problem ? 'alert' : 'note'}">${problem ? e(problem.message) : 'Daniel has updated the readings of your charts since your Advisor wrote this, so a new one may say something different.'}</p><button type="button" class="of-btn" data-do="reread">Write a new one</button></div>` : '';
  const r = m.reading;
  const open = V.deeper[n];
  const ends = [['What this needs', r.needs], ['Watch out for', r.watch], ['Try this first', r.try]];
  return `${older}<div class="of-two"><div class="of-more"><small>More Aligned</small>${e(r.more)}</div><div class="of-less"><small>Less Aligned</small>${e(r.less)}</div></div>
<button type="button" class="of-lk of-deeper-open" data-do="deeper" aria-expanded="${Boolean(open)}">${open ? 'Show less' : 'Go deeper'}</button>${open ? `<div class="of-deeper">${r.parts.map((part, i) => {
    const on = V.part[`${n}.${i}`];
    return `<div class="of-q"><button type="button" data-part="${i}" aria-expanded="${Boolean(on)}"><span><b>${e(part.question)}</b>${e(part.short)}</span>${chev}</button>${on ? `<p>${e(part.full)}</p><button type="button" class="of-lk" data-ask="${e(part.question)}">Ask my Advisor about this</button>` : ''}</div>`;
  }).join('')}<dl>${ends.map(([t, x]) => `<div><dt>${t}</dt><dd>${e(x)}</dd></div>`).join('')}</dl></div>` : ''}`;
}

// The small table a step may have (offering-table.js): one field for each row and column. What stands in it is shown again
// in My choice, and saved with it, so nothing is written twice.
const grid = (t, cell) => `<div class="of-table${t.columns.length > 2 ? ' is-wide' : ''}" style="grid-template-columns:auto repeat(${t.columns.length}, minmax(0, 1fr))"><span></span>${t.columns.map((c) => `<b class="of-col">${e(c)}</b>`).join('')}${t.rows.map((row, r) => `<b>${e(row)}</b>${t.columns.map((_, c) => cell(r, c)).join('')}`).join('')}</div>`;
function tableView(s) {
  if (!hasTable(s)) return '';
  const t = s.table;
  const field = (r, c) => {
    const id = cellId(s.n, r, c);
    const words = e(P.me.answers[id]);
    return `<span class="of-cell" data-column="${e(t.columns[c])}" data-words="${words}"><textarea id="of-${id}" data-cell="${id}" rows="1" maxlength="300" aria-label="${e(t.columns[c])}: ${e(t.rows[r])}">${words}</textarea></span>`;
  };
  const free = t.notes ? `<label class="of-label" for="of-table-notes">${e(t.notes)}</label><textarea id="of-table-notes" rows="4" maxlength="4000" data-about="${tableNotesId(s.n)}">${e(P.me.answers[tableNotesId(s.n)])}</textarea>` : '';
  return `<section class="of-box"><h3 class="of-hd">${e(t.title)}</h3>${t.help ? `<p>${e(t.help)}</p>` : ''}${grid(t, field)}${free}</section>`;
}
// The table as text: only the rows that have something in them.
function gridOf(s, answers) {
  const kept = cellsOf(s, answers).map((cells, r) => ({ cells, row: s.table.rows[r] })).filter(({ cells }) => cells.some(Boolean));
  return kept.length ? grid({ columns: s.table.columns, rows: kept.map((k) => k.row) }, (r, c) => `<span data-column="${e(s.table.columns[c])}">${e(kept[r].cells[c])}</span>`) : '';
}
// A saved choice in two parts: its words, and its table drawn as one.
const saidWords = (n) => splitTable(word(n), said(n)).words;
const saidTable = (n) => gridOf(word(n), splitTable(word(n), said(n)).answers);
function tableSaid(s) {
  return gridOf(s, P.me.answers) || `<p class="of-quiet">What you write under “${e(s.table.title)}” will appear here too.</p>`;
}
// What was written into the table of an earlier step, shown where a later step goes on from it (the step's `bring`).
function broughtView(s) {
  const b = s.bring;
  const from = b && has(b.step) ? word(b.step) : null;
  const words = from && splitTable(from, choice(b.step).text).answers?.[cellId(b.step, b.row, b.column)];
  return words ? `<section class="of-box"><h3 class="of-hd">${e(b.title)}</h3><p>${e(b.words)}</p><blockquote class="of-brought">${e(words)}</blockquote></section>` : '';
}

const when = (iso) => {
  const d = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  const day = days === 0 ? 'today' : days === 1 ? 'yesterday' : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  return `${day}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
};

// The names to choose from. With a few examples for each (`pick_notes`) they are a list in two columns, which folds away
// once a choice is saved; without examples they are plain chips. Where a step has `pick_two`, the first click gives
// the primary name and the second one the secondary name, each on its own line in the box.
const PICK = ['Primary', 'Secondary'];
const pickWords = (s, on) => (s.pick_two ? on.map((f, i) => `${PICK[i]}: ${f}`).join('\n') : on[0] ? `${on[0]}.` : '');
function picked(s, now) {
  const one = s.pick.find((f) => now === pickWords(s, [f]));
  if (one || !s.pick_two) return one ? [one] : [];
  for (const f of s.pick) for (const g of s.pick) if (f !== g && now === pickWords(s, [f, g])) return [f, g];
  return [];
}
// What a click does: the first is the primary name, the next the secondary one, and a click on a chosen one takes it away.
function pickNext(s, now, f) {
  const on = picked(s, now);
  if (!s.pick_two) return [f];
  return on.includes(f) ? on.filter((x) => x !== f) : [...on.slice(0, 1), f];
}
function pickView(s, now, saved) {
  const notes = s.pick_notes;
  const on = picked(s, now);
  const mark = (f) => (s.pick_two && on.includes(f) ? `<i>${PICK[on.indexOf(f)]}</i>` : '');
  const one = (f) => `<button type="button" data-pick="${e(f)}" aria-pressed="${on.includes(f)}">${notes ? `<b>${e(f)}${mark(f)}</b><span>${e(notes[f] ?? '')}</span>` : e(f)}</button>`;
  if (!notes) return `<div class="of-chips of-pick">${s.pick.map(one).join('')}</div>`;
  const open = V.picks ?? !saved;
  return `${saved ? `<button type="button" class="of-lk" data-do="picks" aria-expanded="${open}">${open ? 'Hide the list' : 'Show the list'}</button>` : ''}${open ? `${s.pick_help ? `<p class="of-quiet">${e(s.pick_help)}</p>` : ''}<div class="of-picks">${s.pick.map(one).join('')}</div>` : ''}`;
}

// Making the choice (the owner, 27 Dec 2026): what is typed is kept by itself, so nothing here says "save". "This is my
// choice" makes the words above the student's choice, for now; then one question, whether it goes to Daniel; then the way to
// the next step. The box stands on top when the student comes back to a step they've decided (V.top, set as it opens),
// until they click Change my choice (kept with their other answers).
const changeId = (n) => `change-${n}`;
const changing = (n) => P.me.answers[changeId(n)] === 'yes';
const asks = (n) => P.send && has(n) && !word(n).agree && P.me.share?.[n]?.at !== choice(n).at;
const wordsNow = (n) => {
  const s = word(n);
  const words = $('choice')?.value ?? mine(n).draft ?? (has(n) ? splitTable(s, choice(n).text).words : '');
  return words.trim() ? withTable(s, words, P.me.answers).trim() : '';
};
const made = (n) => has(n) && !word(n).agree && !changing(n) && !asks(n) && wordsNow(n) === choice(n).text;
const goButton = (n) => { const next = all().find((m) => m > n); return next ? `<button type="button" class="of-btn" data-do="next">Go to step ${next}</button>` : ''; };
// A choice that is made: the box's first line has the words "My choice" on the left and, in the upper right corner, where
// the choice went and the ways on (the owner, 27 Dec 2026).
function madeView(n) {
  if (!made(n)) return '';
  const where = !P.send ? '' : !P.me.share[n].yes ? '<span>Not sent to Daniel</span><button type="button" class="of-lk" data-do="share">Send it</button>'
    : `<span>${P.waiting ? 'It will go to Daniel as soon as you’re online' : 'Sent to Daniel'}</span>`;
  return `${where}<button type="button" class="of-lk" data-do="change">Change my choice</button>`;
}
// Once the choice is made, the way on is the one main button of the box (the owner's yes, 1 Jan 2027; before, a small button in the corner).
function nextRow(n) {
  const next = all().find((m) => m > n);
  return next ? `<div class="of-nextrow"><p><small>Next</small><b>Step ${next} · ${e(nameOf(next))}</b></p><button type="button" class="of-btn of-go" data-do="next" aria-label="Go to step ${next}">Go to step ${next} ›</button></div>` : '';
}
const topLine = (n) => `<div class="of-choice-top"><h3 class="of-hd">${e(word(n).label ?? 'My choice')}</h3><div id="of-made" class="of-made">${madeView(n)}</div></div>`;
// On a step that may wait: the way on to the next stage, for the days in between.
function meanwhile(n) {
  const on = mayWait(n) && !choice(n) && all().find((m) => m > n && !choice(m) && stageOf(m).open && stageOf(m) !== stageOf(n));
  return on ? `<div class="of-meanwhile"><p>This step can take a few days. You can go on with “${e(stageOf(on).title)}” in the meantime, and come back here when you’re ready.</p><button type="button" class="of-lk" data-go="/step-${on}">Go to step ${on}</button></div>` : '';
}
// Under the words: what there is to do next.
function footView(n) {
  const s = word(n);
  const note = V.note?.n === n && (V.note.bad || !asks(n)) ? `<div class="of-note" role="status">${V.note.html}</div>` : '';
  if (made(n)) return `${nextRow(n)}${note}`;
  if (s.agree) return `${has(n) ? nextRow(n) : ''}${note}`;
  const pick = `<button type="button" class="of-btn of-go" data-do="save">${e(s.save_label ?? 'Register my choice')}</button>`;
  if (!has(n)) return `<div class="of-row">${pick}${choice(n) ? goButton(n) : '<button type="button" class="of-lk" data-do="skip">Not for me, leave this step out</button>'}</div>${choice(n) ? '<p class="of-quiet">You left this step out. Make a choice any time to bring it back.</p>' : ''}${meanwhile(n)}${note}`;
  if (changing(n) || wordsNow(n) !== choice(n).text) return `<div class="of-row">${pick}</div>${note}`;
  return `<div class="of-send-ask" role="group" aria-labelledby="of-send-q"><h4 id="of-send-q">Send it to Daniel?</h4><div class="of-row"><button type="button" class="of-btn of-go" data-do="share">Yes, send it</button><button type="button" class="of-btn" data-do="keep">Not now</button></div></div>${note}`;
}
function choiceView(n, head = '') {
  const s = word(n);
  const m = mine(n);
  if (s.agree) {
    return `<section class="of-box of-main">${topLine(n)}${head}<label class="of-tick"><input type="checkbox" id="of-agree"${has(n) ? ' checked disabled' : ''}><span>${e(s.agree)}</span></label><div id="of-foot">${footView(n)}</div></section>`;
  }
  const older = list(P.choices[n]).slice(1);
  const now = splitTable(s, m.draft ?? (has(n) ? choice(n).text : '')).words;
  return `<section class="of-box of-main">${topLine(n)}${head}<div class="of-line"><label for="of-choice">${e(s.ask)}</label>${older.length ? `<button type="button" class="of-lk" data-do="history" aria-expanded="${V.history}">Earlier versions (${older.length})</button>` : ''}</div>
${older.length && V.history ? `<div class="of-history">${older.map((x, k) => `<div><small>Replaced ${e(when(P.choices[n][k].at))}</small><p>${x.left_out ? 'Left out: not for me.' : lines(x.text)}</p>${x.left_out ? '' : `<button type="button" class="of-lk" data-again="${k + 1}">Use this again</button>`}</div>`).join('')}</div>` : ''}
${s.pick ? pickView(s, now, has(n)) : ''}
<textarea id="of-choice" rows="3" maxlength="4000">${e(now)}</textarea>${made(n) ? '' : `<div class="of-row of-helprow"><button type="button" class="of-btn of-adv" data-path="talk">${menuDrawing('assistant').outerHTML}<span>Help me find the words</span></button></div>`}${hasTable(s) ? `<div id="of-said">${tableSaid(s)}</div>` : ''}${V.aside[n] ?? Boolean(m.aside?.trim()) ? `<label class="of-label" for="of-aside">What I set aside, and why</label><textarea id="of-aside" rows="2" maxlength="4000">${e(m.aside)}</textarea>` : '<button type="button" class="of-lk of-aside-open" data-do="aside">+ What I set aside, and why</button>'}
<div id="of-foot">${footView(n)}</div></section>`;
}

// What Daniel can see of this page, and what he can't: two short lists side by side.
function seesView() {
  const { can, cannot, off } = P.page.sees ?? {};
  if (!list(can).length) return `<h3 class="of-hd">What Daniel can see</h3><p>${e(P.page.note)}</p>`;
  const part = (head, items) => `<div><h3 class="of-hd">${head}</h3><ul>${list(items).map((x) => `<li>${e(x)}</li>`).join('')}</ul></div>`;
  return `<div class="of-sees">${part('What Daniel can see', can)}${part('What Daniel can’t see', cannot)}</div>${off ? `<p>${e(off)}</p>` : ''}`;
}

// A step's film (2026-12-27, the owner's wish: "the film at the top, with the writing below it"). It comes with the step's
// words from the cloud (film: { playback_id, token, thumb, cover }, as a Quest lesson's); a step without one, and a page
// that is offline, begin with the writing. The page is drawn anew often, so the player is kept and put back each time.
let film = null; // { of: which film, box, video, closing, player }
// A step film's closing slide (2026-12-30, the owner's wish: "have these final slides put in at the end of the films"): Daniel's
// picture named in the step's film (film.closing, as film.cover), laid over the player when the film ends; it goes on replay.
const closingSrc = (f) => (/^[A-Z0-9-]{2,20}\/[A-Za-z0-9_-]{22}\.jpg$/.test(String(f?.closing ?? '')) ? `/api/quest/covers/${f.closing}` : '');
const filmOf = (n) => { const f = word(n).film; return f?.playback_id && f.token && !P.offline ? f : null; };
function showClosing(closing, on, now = false) {
  if (!closing) return;
  if (!on) { closing.classList.remove('is-on'); closing.hidden = true; return; }
  closing.hidden = false;
  if (now) closing.classList.add('is-on'); else requestAnimationFrame(() => closing.classList.add('is-on'));
}
function stopFilm() { film?.player.stop(); film?.box.remove(); film = null; }
// Where the browser can, the player is moved without stopping, so that the film goes on without a gap.
const place = (box, video) => (box.moveBefore && video.isConnected ? box.moveBefore(video, box.firstChild) : box.prepend(video));

// Notes while the film plays (the owner, 27 Dec 2026): the step's own notes stand in the right column, always there and beside
// the film; where the columns stand below each other they open under the film instead (V.watch). In full screen the whole
// page is taken, not the player alone, so the notes can stay beside the film; an iPhone has only the player's own full screen.
// The film opens them once as it starts (V.began). After that the right column shows what the student chose. Under the film
// they close when it ends; while the student is still writing they wait until the cursor leaves them.
const narrow = matchMedia('(max-width: 1080px)');
const cinema = () => Boolean(root) && document.fullscreenElement === root;
const canCinema = () => Boolean(document.fullscreenEnabled) && !matchMedia('(max-width: 720px)').matches;
const under = () => narrow.matches && V.view === 'step' && V.watch === V.at && Boolean(filmOf(V.at));
const watching = () => (narrow.matches ? under() : V.view === 'step' && size.side === 'notes' && (cinema() ? !V.bare : !size.nr));
function filmStarted() {
  if (V.view !== 'step' || V.began === V.at) return;
  V.began = V.at;
  if (watching()) return;
  showNotes();
  draw();
}
function showNotes() {
  V.bare = false;
  if (narrow.matches) V.watch = V.at;
  else { size.side = 'notes'; size.nr = false; keepSize(); }
}
function filmEnded() {
  V.began = 0;
  if (!under() || document.activeElement === $('watch')) return;
  V.watch = 0;
  draw();
}
const watchView = () => `<div class="of-panel of-notebox"><div class="of-line"><h2 class="of-hd"><label for="of-watch">My own notes</label></h2><button type="button" class="of-lk" data-do="unwatch">Close</button></div><p class="of-kept">When you’re done taking notes here, you’ll find them saved further down this page, under “My own notes.”</p><textarea id="of-watch" maxlength="20000">${e(mine(V.at).notes)}</textarea></div>`;
// Where the notes under the film went, once they've closed: said where the student was just looking, with the way there.
const keptView = () => (!narrow.matches || under() || cinema() || !mine(V.at).notes?.trim() ? '' : '<p class="of-kept">Your notes are saved further down. <button type="button" class="of-lk" data-do="tonotes">Show me</button></p>');
const filmView = () => `<div id="of-film" class="of-film"><div class="of-row of-filmrow">${!watching() ? '<button type="button" class="of-btn" data-do="watch">Take notes</button>' : cinema() && !narrow.matches ? '<button type="button" class="of-btn" data-do="unwatch">Hide my notes</button>' : ''}${canCinema() ? `<button type="button" class="of-btn" data-do="cinema">${cinema() ? 'Leave full screen' : 'Full screen'}</button>` : ''}<span id="of-kept">${keptView()}</span></div>${under() ? watchView() : ''}</div>`;
function putFilm(playing) {
  const slot = $('film');
  const f = slot && filmOf(V.at);
  if (!f) { stopFilm(); return; }
  const of = `${V.at} ${f.playback_id}`;
  if (film?.of !== of) {
    stopFilm();
    const video = Object.assign(document.createElement('video'), { className: 'of-video', controls: true, playsInline: true, preload: 'metadata', poster: thumbSrc(f) });
    video.setAttribute('aria-label', `The film: ${nameOf(V.at)}`);
    coverPoster(video, f);
    video.addEventListener('play', () => { if (V.listening) { quiet(); draw(); } filmStarted(); });
    video.addEventListener('ended', filmEnded);
    const box = Object.assign(document.createElement('div'), { className: 'of-screen' });
    box.append(video);
    const src = closingSrc(f);
    let closing = null;
    if (src) {
      closing = Object.assign(document.createElement('button'), { type: 'button', className: 'of-closing', hidden: true });
      closing.setAttribute('aria-label', 'Replay the film');
      closing.append(Object.assign(document.createElement('img'), { src, alt: '' }), Object.assign(document.createElement('span'), { className: 'of-replay', textContent: '▶ Replay' }));
      closing.addEventListener('click', () => { video.currentTime = 0; video.play().catch(() => {}); });
      video.addEventListener('ended', () => showClosing(closing, true));
      for (const e of ['play', 'seeking']) video.addEventListener(e, () => showClosing(closing, false));
      box.append(closing);
      // Ticked Watched, the slide stays in the cover's place (D, 30 Dec 2026: "keep it so that the end screen stays there in
      // place... a visual sign for them that they watched the video", with "Replay" super easy to click).
      if (P.me.watched?.[V.at]) showClosing(closing, true, true);
    }
    film = { of, box, video, closing, player: attach(video, f) };
  }
  film.video.setAttribute('controlslist', canCinema() ? 'nofullscreen' : ''); // one way to full screen: the one with the notes
  place(slot, film.box);
  if (playing && film.video.paused) film.video.play().catch(() => {});
}

// The student's own Watched tick for a step's film, at the right of the step's name, above the film (D, 27 Dec 2026: "goes up
// in the upper-right corner above the video instead. Takes up less space.") (D, 27 Dec 2026: "so that they know for their own purposes"). Kept
// on this computer in offer.me (watched: { step: true }), never sent to the cloud, so Daniel doesn't see it.
const watchedTick = (n) => {
  const on = Boolean(P.me.watched?.[n]);
  return `<button type="button" class="of-watch" data-do="watched" aria-pressed="${on}" aria-label="The film: ${on ? 'watched' : 'not watched yet'}"><span class="of-ring" aria-hidden="true">${on ? '✓' : ''}</span><span>Watched</span></button>`;
};

// "What this step is": the first paragraph on its own, then each part with its short title on the left (D, 28 Dec 2026: "Let's go
// with 1. Titles on the left"). Words without titles show as plain paragraphs. Folded, it shows the first paragraph and the first part.
function teachView(s, teach, open) {
  const at = list(s.teach_titles).filter(([, i]) => i > 0 && i < teach.length);
  if (!at.length) return (open ? teach : teach.slice(0, 2)).map((t) => `<p>${e(t)}</p>`).join('');
  const parts = at.map(([title, from], k) => `<div class="of-part"><h4>${e(title)}</h4><div>${teach.slice(from, at[k + 1]?.[1] ?? teach.length).map((t) => `<p>${e(t)}</p>`).join('')}</div></div>`);
  return `<p class="of-lead">${e(teach[0])}</p>${(open ? parts : parts.slice(0, 1)).join('')}`;
}

// "Your Turn": the short practical part under the film (the owner, 1 Jan 2027: the writing gets "a distinct purpose" beside the film).
// A step's words may carry turn { where, do: [], note, stop }: where the step stands in the whole, what to do, and the note
// "Your flashing red light" (his wish: not in the list, "a different presentation", "a little color", "a light touch").
// Words between two underscores are underlined. A step without `turn` shows its teaching as before.
const marked = (t) => e(t).replace(/__(.+?)__/g, '<u>$1</u>').replace(/\n/g, '<br>');
function turnView(t) {
  const todo = list(t.do);
  return `${t.where ? `<p class="of-where">${marked(t.where)}</p>` : ''}${todo.length ? `<ol class="of-todo">${todo.map((x) => `<li>${marked(x)}</li>`).join('')}</ol>` : ''}${t.note ? `<p class="of-turn-note">${marked(t.note)}</p>` : ''}${t.stop ? `<aside class="of-stopnote"><h4><span aria-hidden="true"></span>Your flashing red light</h4><p>${marked(t.stop)}</p></aside>` : ''}`;
}
const turnText = (t) => [t.where, ...list(t.do), t.note, t.stop ? `Your flashing red light. ${t.stop}` : ''].filter(Boolean).join('\n\n').replace(/__/g, '');

function stepView() {
  const n = V.at;
  const s = word(n);
  const stage = stageOf(n);
  const l = mine(n).look;
  const teach = list(s.teach);
  const long = s.teach_titles?.length ? list(s.teach_titles).filter(([, i]) => i > 0 && i < teach.length).length > 1 : teach.length > 2;
  const asked = list(s.start);
  const first = n === all()[0];
  const listen = 'speechSynthesis' in window && (s.turn || teach.length) ? `<button type="button" class="of-lk" data-do="listen">${V.listening ? 'Stop' : 'Listen'}</button>` : '';
  const writing = s.turn
    ? `<section class="of-box of-turn"><div class="of-line"><h3 class="of-hd">Your Turn</h3>${listen}</div>${turnView(s.turn)}${teach.length ? `<button type="button" class="of-lk" data-do="more" aria-expanded="${Boolean(V.more[n])}">${V.more[n] ? 'Close the film in writing' : 'The film in writing'}</button>${V.more[n] ? `<div class="of-inwriting">${teachView(s, teach, true)}</div>` : ''}` : ''}</section>`
    : `<section class="of-box"><div class="of-line"><h3 class="of-hd">What this step is</h3>${listen}</div>${teachView(s, teach, V.more[n])}${long ? `<button type="button" class="of-lk" data-do="more" aria-expanded="${Boolean(V.more[n])}">${V.more[n] ? 'Show less' : 'Read on'}</button>` : ''}</section>`;
  const name = `<h2 class="of-title"><span class="of-number"><span class="of-vh">Step </span>${n}</span>${e(titled(s.name))}</h2>`;
  const head = `${filmOf(n) && !V.top ? `<div class="of-title-row">${name}${watchedTick(n)}</div>` : name}${pathView(n)}
${l ? `<div class="of-warn"><p><b>Look again.</b> You changed step ${l.step}, ${e(nameOf(l.step))}.</p><p>It was: ${lines(l.was) || 'left out'}<br>Now: ${lines(l.now) || 'left out'}</p><p>Does your choice in this step still fit with that?</p><button type="button" class="of-btn" data-do="fits">Yes, it still fits</button></div>` : ''}`;
  const work = `${filmOf(n) ? filmView() : ''}<div class="of-work"><div class="of-read">${broughtView(s)}${writing}
${noCharts(n) ? '' : `<section class="of-box"><h3 class="of-hd">What your charts say</h3><div id="of-charts">${chartsView(n)}</div></section>`}
${first ? (asked.length ? '<button type="button" class="of-lk" data-go="/begin">My answers from “Before you begin”</button>' : '') : aboutYou(asked)}${centralView(n)}${tableView(s)}
</div></div>`;
  // Two boxes: the work of the step, and My choice under it. When the student comes back to a step they've decided,
  // My choice stands on top, so it is the first thing they see (the owner, 27 Dec 2026).
  return `<section class="of-mid" id="of-mid" data-stage="${stage.number}" aria-label="Step ${n}">
${V.top ? `${choiceView(n, head)}<div class="of-sheet">${filmOf(n) ? `<div class="of-title-row is-end">${watchedTick(n)}</div>` : ''}${work}</div>` : `<div class="of-sheet">${head}${work}</div>${choiceView(n)}`}</section>`;
}

// ---- The right: my own notes, Sovran Advisor and the messages with Daniel ----
const upArrow = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 13.2V3.2M3.6 7.4 8 3l4.4 4.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const composer = (id, words, act, value) => `<div class="of-comp${id === 'todan' ? ' is-daniel' : ''}"><textarea id="of-${id}" rows="1" maxlength="4000" aria-label="${words}" placeholder="${words}">${e(value)}</textarea><div class="of-comp-foot"><button type="button" class="of-send" data-do="${act}" aria-label="Send" title="Send">${upArrow}</button></div></div>`;
const bubble = (m, last) => `<div class="of-dm${m.from_daniel ? '' : ' is-mine'}"><small>${m.from_daniel ? 'Daniel' : 'You'}, ${e(when(m.at))}</small>${lines(m.body)}${m.wants_answer && last && m.from_daniel ? '<em>Daniel would like an answer</em>' : ''}</div>`;
const thread = (n) => threadOf(n).map((m, i, them) => bubble(m, i === them.length - 1)).join('');

const SOURCES = [['journal', 'Journal'], ['own', 'My notes on this step'], ['notes', 'Other notes'], ['chats', 'Other Advisor chats']];
function logView(n) {
  const talk = talks[n] ?? {};
  const known = before(n).slice(-3);
  const opening = word(n).opening || 'What do you already know about this step, and what aren’t you sure about yet?';
  const card = (w) => `<div class="of-msg of-words"><p>${lines(w.words)}</p><button type="button" class="of-btn" data-use="${e(w.id)}">Use these words</button></div>`;
  const of = (id) => list(talk.words).filter((w) => w.message_id === id).map(card).join('');
  const shown = new Set();
  const messages = list(talk.messages).map((m) => {
    if (m.role === 'user') return `<div class="of-msg is-mine">${lines(m.text)}</div>`;
    shown.add(m.id);
    return `${m.text.trim() ? `<div class="of-msg of-md">${markdown.render(m.text)}</div>` : ''}${of(m.id)}`;
  }).join('');
  const loose = list(talk.words).filter((w) => !shown.has(w.message_id)).map(card).join('');
  return `<div class="of-msg">${known.length ? `<p>Before we start, these are the choices you’ve already made that matter for this step:</p>${known.map((m) => `<p><b>${m}. ${e(nameOf(m))}:</b> ${lines(saidWords(m))}</p>`).join('')}` : ''}<p>${e(opening)}</p></div>${messages}${loose}${talk.pending ? `<div class="of-msg is-mine">${lines(talk.pending)}</div>` : ''}${talk.live ? `<div class="of-msg of-md">${markdown.render(talk.live)}</div>` : ''}${talk.busy ? `<div class="of-msg of-working" role="status" aria-label="Sovran Advisor is writing">${dots}${talk.doing ? `<span>${e(talk.doing)}</span>` : ''}</div>` : ''}${talk.error ? `<p class="of-problem" role="alert">${e(talk.error)}</p>` : ''}`;
}
// The three share the column: one is open and has all the room, and the row on top shows the others (the owner, 27 Dec 2026:
// "Which one you have open, it would fill up most of that column while you would still see the other two"). What is chosen
// stays from step to step; the notes are those of the step.
const bubbles = '<span class="menu-drawing"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3.2h12v8.300H7.400L4.200 14v-2.500H2z"/></svg></span>';
const SIDES = { notes: ['My own notes', menuDrawing('edit').outerHTML], advisor: ['Advisor', menuDrawing('assistant').outerHTML], daniel: ['Daniel', bubbles] };
if (!SIDES[size.side]) size.side = 'advisor';
function sideTabs(n) {
  return `<div class="of-tabs" role="group" aria-label="What this column shows">${Object.entries(SIDES).map(([k, [name, picture]]) => `<button type="button" class="of-tab" data-side="${k}" aria-pressed="${size.side === k}"${k === 'notes' ? '' : ` aria-label="${k === 'advisor' ? 'Sovran Advisor' : `Messages with Daniel${waits(n) ? ', Daniel wrote to you' : ''}`}"`}>${picture}<span>${name}</span>${k === 'daniel' && waits(n) ? '<i class="of-new"></i>' : ''}</button>`).join('')}</div>`;
}
const sideNotes = (n) => `<div class="of-notebox"><textarea id="of-notes" aria-label="My notes on step ${n}" placeholder="My notes on step ${n}" maxlength="20000">${e(mine(n).notes)}</textarea></div>`;
function sideDaniel(n) {
  const unread = all().filter(waits).length;
  return `<div class="of-daniel">${threadOf(n).length ? `<div class="of-thread" id="of-thread" tabindex="0" aria-label="Messages with Daniel on this step">${thread(n)}</div>` : `<p class="of-thread of-quiet">Write to Daniel about step ${n} here. The answer will appear here too.</p>`}${P.messages.length ? `<button type="button" class="of-lk of-all${unread ? ' is-new' : ''}" data-go="/messages">All messages${unread ? ` · ${unread} new` : ''}</button>` : ''}${composer('todan', 'Write to Daniel', 'write', boxes.daniel[n])}</div>`;
}
const sideAdvisor = (n) => `<div class="of-advisor"><div class="of-log" id="of-log" tabindex="0" role="log" aria-label="The talk about this step">${logView(n)}</div>
<p class="of-look">It can also look in:</p><div class="of-chips">${SOURCES.map(([k, t]) => `<button type="button" data-source="${k}" aria-pressed="${P.me.sources[k]}">${P.me.sources[k] ? '✓ ' : ''}${t}</button>`).join('')}</div>
${composer('say', 'Write to your Advisor', 'send', boxes.say[n])}</div>`;
const sideView = () => `<section class="of-side" id="of-side" data-stage="${stageOf(V.at).number}" aria-label="My own notes, Sovran Advisor and messages"><div class="of-panel of-three">${sideTabs(V.at)}${{ notes: sideNotes, advisor: sideAdvisor, daniel: sideDaniel }[size.side](V.at)}</div></section>`;
async function openSide(k) {
  if ($('log')) V.logAt = { n: V.at, y: $('log').scrollTop }; // the talk is found again where it was left
  size.side = k;
  size.nr = false;
  keepSize();
  draw();
  if (k === 'daniel') { await seen(V.at); draw(); }
}

// ---- The whole-page views ----
// The mission of the whole Quest comes before anything else, and a stage's mission before its first step. Each is there again
// whenever the student wants to see it.
function missionView() {
  const s = P.stages[V.mission - 1];
  const [head, words] = missionOf(s ? s.mission : P.page.mission);
  const due = missionDue(V.mission);
  // Every mission, the first stage's too, is answered with "I accept" (the owner, 2 Jan 2027: "they should all say I accept").
  const go = due ? '<button type="button" class="of-btn of-go" data-do="accept">I accept</button>' : `<button type="button" class="of-btn of-go" data-go="/step-${V.at}">Back to step ${V.at}</button>`;
  const back = s && !due ? '<button type="button" class="of-lk" data-go="/mission">See the mission for the whole Destiny Quest</button>' : '';
  // The words as they are kept, in three parts of their own: the date ("By January 17", with no comma after it: the owner,
  // 1 Jan 2027), what is to be done, and "so you can…" after the Destiny arrow. The whole Quest's "so" is its serve line.
  // Words that don't begin with "By …, to" stay whole.
  const [, when, aim, so] = String(words ?? head).match(/^(By .+?), (to .+?)(?:,? (so .+))?$/s) ?? [null, '', words ?? head, ''];
  const why = so || (!s ? P.page.serve : '');
  const arrow = `<svg class="of-m-arrow" viewBox="-184 -21 186 42" aria-hidden="true"><path d="${ARROW}"/></svg>`;
  const route = P.stages.map((t) => `<li${t === s ? ' aria-current="step"' : ''} data-stage="${t.number}"><svg class="of-m-ic" viewBox="0 0 48 48" aria-hidden="true"><g class="of-stage-picture">${STAGE_PICTURE[t.number - 1] ?? ''}</g></svg><span>${e(t.title)}</span></li>`).join('')
    + `<li class="of-m-end"${s ? '' : ' aria-current="step"'}><img src="/brand/destiny-bullseye.svg" alt=""><span>${e(String(missionOf(P.page.mission).at(-1)).match(/^By (.+?), to /)?.[1] ?? '')}</span></li>`;
  // The paper label names whose mission it is, on two lines that never break inside themselves, so no word is left alone
  // (the owner, 2 Jan 2027: "Your Stage 1 mission", "Your Destiny Quest mission"; an orphaned "it…" is "a huge no-no").
  const cue = [s ? `Your mission for ${titled(s.title)},` : 'Your Destiny Quest mission,', `${String(head).replace(/^Your mission,\s*/i, '')}…`];
  // On the painting (the owner's pick of 1 Jan 2027, question 164): each mission has its own picture, and its words sit on the
  // picture's dark blue side. The red line is on a paper label, because red does not read on the blue. The eyebrow stands
  // alone at the top; the mission sits lower, and "I accept" stands to the right of the yellow lines (the owner, 2 Jan 2027).
  return `<section class="of-panel of-one is-open of-m" id="of-one"${s ? ` data-stage="${s.number}"` : ''}><div class="of-m-pic" style="background-image:url('/brand/mission/${s ? `stage-${Math.min(s.number, 4)}` : 'quest'}.jpg')"></div>
<div class="of-m-in"><p class="of-m-eb">${s ? `<svg class="of-m-ic" viewBox="0 0 48 48" aria-hidden="true"><g class="of-stage-picture">${STAGE_PICTURE[s.number - 1] ?? ''}</g></svg>${e(s.title)}` : 'Destiny Quest · the whole Quest'}</p>
<div class="of-m-body">${words ? `<div class="of-m-tag"><p class="of-m-cue">${cue.map((l) => `<span>${e(l)}</span>`).join('')}</p></div>` : ''}
<h2 class="of-mission">${when ? `<span class="of-m-when">${e(when)}</span>` : ''}<span class="of-m-aim">${keep(aim)}</span></h2>
<div class="of-m-act">${why ? `<p class="of-m-why">${arrow}<span>${twoLines(why)}</span></p>` : ''}${go}</div>${back ? `<div class="of-row">${back}</div>` : ''}</div></div>
<ol class="of-m-route" aria-label="The four stages">${route}</ol></section>`;
}

// No word alone on a line: the last two words of a line of mission words are held together.
function keep(text) {
  return e(text).replace(/ (\S+)$/, '&nbsp;$1');
}

// The yellow "so you can…" line, in two lines broken where the sentence breaks when read aloud (the owner, 2 Jan 2027: "Let
// who you truly are / become your way of serving" makes sense at once; unbroken it is confusing). A line break kept in the
// words wins; otherwise it breaks before the first of these words that falls near the middle.
function twoLines(text) {
  const t = String(text).trim();
  if (t.includes('\n')) return t.split('\n').map(keep).join('<br>');
  for (const w of ['become', 'when', 'around', 'what', 'where', 'because', 'and']) {
    const i = t.indexOf(` ${w} `);
    if (i > t.length * 0.28 && i < t.length * 0.72) return `${keep(t.slice(0, i))}<br>${keep(t.slice(i + 1))}`;
  }
  return keep(t);
}

// "Before you begin": once, between the mission and step 1 (the owner's yes, 1 Jan 2027). It holds what used to make step 1
// look different from every other step: how a step works, the questions about the student, and what Daniel can see.
function beginView() {
  const asked = list(word(all()[0]).start);
  const money = asked.some((q) => q.id === 'money') && !P.me.money;
  return `<section class="of-panel of-one of-begin" id="of-one"><div class="of-in"><h2 class="of-title">Before you begin</h2><p class="of-quiet">You do this once. It takes about three minutes.</p>
<h3 class="of-hd">How every step works</h3><ol class="of-how">${PARTS.map(([name, words], i) => `<li${i === 2 ? ' class="is-adv"' : ''}><span class="of-ring" aria-hidden="true">${'ABCD'[i]}</span><b>${name}</b><span>${words}</span></li>`).join('')}</ol>
${P.page.red ? `<aside class="of-stopnote"><h4><span aria-hidden="true"></span>Your flashing red light</h4><p>${marked(P.page.red)}</p></aside>` : ''}
${aboutYou(asked)}
<section class="of-box of-told">${seesView()}</section>
<div class="of-row"><button type="button" class="of-btn of-go" data-do="begin"${money ? ' disabled' : ''}>${P.me.told ? `Back to step ${V.at}` : `Begin step ${all()[0]} ›`}</button>${money ? '<span class="of-quiet">Please answer the first question. Then you can begin.</span>' : ''}</div></div></section>`;
}


const title = () => (P.page.name_step && has(P.page.name_step) ? said(P.page.name_step) : 'My offering');
const tools = '<div class="of-row of-tools"><button type="button" class="of-btn" data-do="print">Print</button><button type="button" class="of-btn" data-do="copy">Copy</button></div>';
const mission = () => P.me.mission || P.page.mission;
const offerCard = () => (list(P.page.card).length ? `<div class="of-card">${P.page.card.map(([label, ids]) => `<div><small>${e(label)}</small><p>${ids.filter(has).map((m) => lines(saidWords(m))).join('<br>') || 'Not decided yet'}</p></div>`).join('')}</div>` : '');

function shortView(stage) {
  const words = P.me.texts?.[stage];
  if (V.edit) return `<textarea id="of-short" rows="5" maxlength="4000" aria-label="Your offering as one short text">${e(words)}</textarea><div class="of-row"><button type="button" class="of-btn" data-do="keepshort">Keep these words</button></div>`;
  if (words) return `<p class="of-big">${lines(words)}</p><div class="of-row"><button type="button" class="of-btn" data-do="editshort">Change the words</button>${V.view === 'finished' ? '' : '<span>When you’re ready, you can read this to the group on a live call.</span>'}</div>`;
  if (short.problem) return `<p role="alert">${e(short.problem)}</p><div class="of-row"><button type="button" class="of-btn" data-do="shorten">Try again</button></div>`;
  return `<div class="of-busy" role="status">${dots}Your Advisor is putting your choices together as one short text.</div>`;
}

function offeringView() {
  const done = V.view === 'stage' ? P.stages[V.stage - 1] : null;
  const to = nextStep(); // a step that waited can finish its stage late: then the way on is to where the student is
  const next = done && (to && stageOf(to).number > V.stage ? stageOf(to) : P.stages[V.stage]);
  const again = done && P.page.mission_again === done.number;
  const pause = !done ? '' : `<div class="of-pause"><h3 class="of-hd" data-stage="${done.number}">“${e(done.title)}” is finished</h3><div id="of-shorttext">${shortView(done.number)}</div>
${next ? `<div class="of-next" data-stage="${next.number}"><h3 class="of-hd">Next is “${e(next.title)}”</h3>${next.open ? '' : '<p>This stage isn’t open yet. You’ll find it here as soon as it is.</p>'}</div>${next.open ? `<div class="of-row"><button type="button" class="of-btn of-go" data-go="/step-${stageOf(to ?? 0) === next ? to : next.from}">${next.mission && missionDue(next.number) ? 'See your next mission' : `Go on to “${e(next.title)}”`}</button></div>` : ''}` : ''}
${again ? `<div class="of-again"><p class="of-again-words">${e(missionOf(mission()).at(-1))}</p><p>You’ve finished more than half of the steps. Is this still your mission?</p>${V.ownMission ? `<textarea id="of-mine" rows="2" maxlength="600" aria-label="My mission in my own words">${e(P.me.mission === P.page.mission ? '' : P.me.mission)}</textarea>` : ''}<div class="of-row"><button type="button" class="of-btn" data-do="keepmission" aria-pressed="${P.me.mission === P.page.mission}">${P.me.mission === P.page.mission ? '✓ Kept' : 'Keep it'}</button><button type="button" class="of-btn" data-do="ownmission">Say it in my own words</button></div></div>` : ''}</div>`;
  const sets = P.stages.map((s) => {
    const ids = stepsOf(s);
    const yes = ids.filter(choice);
    const no = ids.filter((m) => !choice(m));
    return `<details class="of-set" data-stage="${s.number}"${yes.length && !done ? ' open' : ''}><summary><span>${e(s.title)}</span>${chev}</summary>${yes.map((m) => `<button type="button" class="of-pickrow" data-go="/step-${m}"><b>${m}. ${e(nameOf(m))}${mine(m).look ? '<i>Look again</i>' : ''}</b><span>${lines(saidWords(m))}${saidTable(m)}</span></button>`).join('')}${no.length ? `<p class="of-tocome"><b>Still to come:</b> ${no.map((m) => e(nameOf(m))).join(' · ')}</p>` : ''}</details>`;
  }).join('');
  const aside = all().filter((m) => mine(m).aside?.trim());
  const early = count() > 0 && !list(P.page.card).some(([, ids]) => list(ids).some(has)); // the short lines are still empty: what is decided comes first
  return `<section class="of-panel of-one" id="of-one"><div class="of-in"><div class="of-head"><h2>${lines(title())}</h2>${tools}</div>${bigFlight()}${pause}${early ? `<h3 class="of-sub">What you’ve decided so far</h3>${sets}${offerCard()}` : `${offerCard()}<h3 class="of-sub">All my choices</h3>${sets}`}${aside.length ? `<details class="of-set is-plain"><summary><span>What I set aside</span>${chev}</summary>${aside.map((m) => `<button type="button" class="of-pickrow" data-go="/step-${m}"><b>${m}. ${e(nameOf(m))}</b><span>${lines(mine(m).aside)}</span></button>`).join('')}</details>` : ''}</div></section>`;
}

function endView() {
  const last = P.stages.at(-1).number;
  const begin = list(P.page.begin_steps).filter(has);
  const start = begin.length ? begin : all().filter(has).slice(0, 1);
  const firstWords = (m) => list(P.choices[m]).filter((c) => !c.left_out).at(-1)?.text;
  const call = P.page.closing_call; // { day: 'YYYY-MM-DD', words }: the group's last call, named until it is over
  const finished = Math.max(...all().map((m) => Date.parse(P.choices[m]?.at(-1)?.at ?? 0)));
  return `<section class="of-panel of-one" id="of-one"><div class="of-in of-end"><div class="of-arrived"><img src="/brand/destiny-bullseye.svg" alt=""><div><h2 class="of-hd">Mission accomplished</h2><p>${e(missionOf(mission()).at(-1))}</p></div></div><p class="of-quiet">Finished on ${new Date(finished).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
<div class="of-flight"><svg data-fly="big" role="img"></svg></div>
<div class="of-sec"><div class="of-head"><h2>${lines(title())}</h2>${tools}</div><div id="of-shorttext">${shortView(last)}</div></div>
${start.length ? `<div class="of-sec"><h3 class="of-hd">What you wrote at the beginning</h3>${start.map((m) => `<p>${lines(firstWords(m))}</p>`).join('')}</div>` : ''}
${P.page.closing ? `<div class="of-sec"><h3 class="of-hd">From Daniel</h3><p>${lines(P.page.closing)}</p></div>` : ''}
<div class="of-sec"><p>${call?.words && new Date() < new Date(`${call.day}T23:59`) ? e(call.words) : 'When you’re ready, you can share your offering with the group on a live call.'}</p><div class="of-row"><button type="button" class="of-btn of-go" data-go="/offering">See my whole offering</button></div></div></div></section>`;
}

const messagesView = () => {
  const ids = [...new Set(P.messages.map((m) => m.step))].sort((a, b) => a - b);
  return `<section class="of-panel of-one" id="of-one"><div class="of-in"><div class="of-head"><h2>Messages with Daniel</h2></div>${ids.map((m) => `<div class="of-conv"><h3>Step ${m}. ${e(nameOf(m))}</h3><div>${thread(m)}</div><button type="button" class="of-lk" data-go="/step-${m}" data-daniel="1">Open this step</button></div>`).join('') || '<p class="of-sec">No messages yet. You can write to Daniel from any step.</p>'}</div></section>`;
};

// ---- Drawing ----
function draw({ top = false, log = false } = {}) {
  if (!root?.isConnected) return;
  const kept = Object.fromEntries(['mid', 'rail', 'log', 'one', 'cols', 'watch'].map((id) => [id, $(id)?.scrollTop]));
  const field = root.contains(document.activeElement) && document.activeElement.id ? document.activeElement : null;
  const cursor = field && 'selectionStart' in field && field.tagName === 'TEXTAREA' ? [field.id, field.selectionStart, field.selectionEnd] : field ? [field.id] : null;
  // Between two columns: a small round button on the line. A click closes or opens the column beside it, dragging the line
  // (or the button) makes it wider or narrower.
  const grip = (g, label) => {
    const shut = g === 'l' ? size.nl : size.nr;
    const what = g === 'l' ? 'the steps' : 'notes, Advisor and messages';
    return `<div class="of-grip is-${g}" data-grip="${g}" role="separator" aria-orientation="vertical" aria-label="${label}" tabindex="0"></div><button type="button" class="of-toggle is-${g}" data-grip="${g}" data-do="${g === 'l' ? 'left' : 'right'}" aria-expanded="${!shut}" aria-label="${shut ? 'Show' : 'Hide'} ${what}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="${(g === 'l') === shut ? 'M4.5 2l4 4-4 4' : 'M7.5 2l-4 4 4 4'}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="tip" aria-hidden="true">${shut ? 'Show' : 'Hide'} ${what}</span></button>`;
  };
  const view = { mission: missionView, begin: beginView, offering: offeringView, stage: offeringView, messages: messagesView, finished: endView, invitations: invitationsView }[V.view];
  const playing = film && !film.video.paused && !film.video.ended;
  if (film && root.contains(film.box) && root.parentElement.moveBefore) place(root.parentElement, film.box);
  root.classList.toggle('is-cinema', cinema());
  root.classList.toggle('is-watching', watching());
  root.innerHTML = `${topBar()}${P.offline ? '<p class="of-offline" role="status">You’re offline. You can go on working; what you save goes to Daniel later.</p>' : ''}${view ? view() : `<div id="of-cols" class="of-cols${size.nl ? ' no-left' : ''}${size.nr ? ' no-right' : ''}">${railView()}${grip('l', 'Width of the steps')}${stepView()}${grip('r', 'Width of the right column')}${sideView()}</div>`}<div class="of-toast" id="of-toast" role="status" hidden></div>`;
  putFilm(playing);
  if (shot && $('rail')) setTimeout(() => { shot = 0; }, 1200); // its arrow flew in once
  fit();
  fly();
  ring();
  seeCharts();
  if (!top) for (const [id, y] of Object.entries(kept)) if ($(id) && y !== undefined) $(id).scrollTop = y;
  if ($('thread')) $('thread').scrollTop = $('thread').scrollHeight;
  if ($('log')) $('log').scrollTop = log ? $('log').scrollHeight : top ? 0 : kept.log ?? (V.logAt?.n === V.at ? V.logAt.y : 0);
  grow();
  if (top) document.querySelector('.of-step[aria-current="step"]')?.scrollIntoView?.({ block: 'nearest' });
  $('watch')?.setSelectionRange($('watch').value.length, $('watch').value.length); // writing goes on after the last word
  if (cursor && !top) {
    const again = document.getElementById(cursor[0]);
    again?.focus({ preventScroll: true });
    if (cursor.length > 1) again?.setSelectionRange?.(cursor[1], cursor[2]);
  }
}
function drawLog(n) {
  if (V.at === n) drawPath();
  if (V.at !== n || !$('log')) return;
  const box = $('log');
  const low = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  box.innerHTML = logView(n);
  if (low) box.scrollTop = box.scrollHeight;
  grow();
}
// A writing box is always as tall as its words; its arrow wakes up with the first one, and is Stop while an answer comes.
function grow() {
  for (const t of root.querySelectorAll('.of-comp textarea')) {
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight}px`;
    const b = t.closest('.of-comp').querySelector('.of-send');
    const busy = t.id === 'of-say' && talks[V.at]?.busy;
    if (b.dataset.do !== (busy ? 'stop' : t.id === 'of-say' ? 'send' : 'write')) {
      b.dataset.do = busy ? 'stop' : 'send';
      b.innerHTML = busy ? '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor"/></svg>' : upArrow;
      b.title = busy ? 'Stop' : 'Send';
      b.setAttribute('aria-label', b.title);
    }
    b.disabled = !busy && !t.value.trim();
  }
}
// The columns' widths, never narrower than their words need nor wider than there is room for.
function resize(side, px) { size[side] = px / $('cols').clientWidth; fit(); }
function fit() {
  const cols = $('cols');
  if (!cols) return;
  const w = cols.clientWidth;
  wide.l = Math.round(Math.max(220, Math.min(size.l * w, 480)));
  wide.r = Math.round(Math.max(270, Math.min(size.r * w, w - (size.nl ? 0 : wide.l) - 330)));
  cols.style.setProperty('--of-l', `${wide.l}px`);
  cols.style.setProperty('--of-r', `${wide.r}px`);
}
// Under the pointer (a mouse only) it opens, and closes a moment after the pointer has left the count and the fold.
function overPeek(event) {
  if (event.pointerType !== 'mouse' || peek.pinned) return;
  const near = event.target.closest?.('.of-name, .of-fold-out') && root.querySelector('.of-peek');
  if (near && !peek.left) return;
  if (near) { if (!peek.on || peek.timer) showPeek(true); peek.timer = 0; return; }
  peek.left = true;
  if (peek.on && !peek.timer) peek.timer = setTimeout(() => { peek.timer = 0; showPeek(false); }, 260);
}

// ---- What a step needs when it opens ----
// again: after it couldn't be written. anew: in place of one written before their readings were updated.
async function readCharts(n, { again = false, anew = false } = {}) {
  const s = word(n);
  const m = mine(n);
  if (s.no_charts || s.agree || (m.reading && !anew) || m.reading_state === 'none' || reading.busy.has(n) || !P.me.told || (reading.problem[n] && !again && !anew)) return;
  delete reading.problem[n];
  reading.busy.add(n);
  if ((again || anew) && $('charts')) $('charts').innerHTML = chartsView(n);
  try { await change(`steps/${n}/reading`, { again: anew }); } catch (err) { reading.problem[n] = { message: err.message, status: err.status }; }
  reading.busy.delete(n);
  if (V.view === 'step' && V.at === n && $('charts')) { $('charts').innerHTML = chartsView(n); }
}
async function loadTalk(n) {
  if (talks[n]?.busy) return;
  try { talks[n] = { ...(await request('GET', `/api/offering/steps/${n}/talk`)), error: talks[n]?.error }; } catch { talks[n] ??= {}; }
  drawLog(n);
  if (talks[n].answering) setTimeout(() => loadTalk(n), 2000); // asked in another window, or before the page was opened again
}
async function ask() {
  const n = V.at;
  const words = $('say').value.trim();
  const talk = (talks[n] ??= {});
  if (!words || talk.busy) return;
  await flush();
  boxes.say[n] = '';
  $('say').value = '';
  Object.assign(talk, { pending: words, live: '', busy: true, doing: '', error: '' });
  drawLog(n);
  if ($('log')) $('log').scrollTop = $('log').scrollHeight;
  try {
    const res = await fetch(`/api/offering/steps/${n}/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: words }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Sovran Advisor could not answer.');
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const got = (rest + value).split('\n');
      rest = got.pop();
      for (const line of got.filter(Boolean)) {
        const event = JSON.parse(line);
        if (event.type === 'text') { talk.live += event.text; talk.doing = ''; } else if (event.type === 'step') talk.doing = event.step.label ?? '';
      }
      drawLog(n);
    }
  } catch (err) {
    talk.error = err instanceof TypeError ? 'The answer was cut off. Is Sovran Central still running?' : err.message;
    boxes.say[n] = words;
    if (V.at === n && $('say') && !$('say').value) $('say').value = words;
  }
  Object.assign(talk, { busy: false, pending: '', live: '' });
  await loadTalk(n);
}
async function shorten(again = false) {
  const stage = V.view === 'finished' ? P.stages.at(-1).number : V.stage;
  if (P.me.texts?.[stage] || short.busy || (short.problem && !again)) return;
  Object.assign(short, { busy: true, problem: '' });
  if (again) draw();
  try { await change(`stages/${stage}/text`, {}); } catch (err) { short.problem = err.message; }
  short.busy = false;
  if (['stage', 'finished'].includes(V.view)) draw();
}
async function seen(n) {
  if (!fresh(n)) return;
  try { await change(`steps/${n}/seen`); refreshOfferingCount(); } catch { /* it stays new, and is marked the next time */ }
}
const quiet = () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); V.listening = false; };

// ---- What the buttons do ----
async function save(body) {
  const n = V.at;
  const first = !choice(n);
  let result;
  try { result = await change(`steps/${n}/choice`, body); } catch (err) { V.note = { n, bad: true, html: e(err.message) }; draw(); return; }
  if (changing(n)) typedAnswer(changeId(n), '');
  if (result.finished) {
    V.finished = { n, stage: result.finished };
    if (!asks(n)) { afterStage(result.finished); return; }
  }
  const hit = result.marked;
  const one = hit.length === 1;
  V.note = { n, html: body.left_out ? 'Left out. You can come back to it any time.'
    : hit.length ? `Because of this change, you may want to look at ${one ? 'a later step' : `${hit.length} later steps`} again: <b>${hit.map((m) => `${m}. ${e(nameOf(m))}`).join(' · ')}</b>. ${one ? 'It’s' : 'They’re'} marked with an orange ! on the left, and what you wrote there is still the same.`
      : first && word(n).saved ? e(word(n).saved) : 'Your Advisor will remember this choice in the later steps.' };
  draw();
  $('foot').scrollIntoView({ block: 'nearest' });
  if (!peek.pinned) showPeek(true, { ms: 2600 }); // the arrow is seen flying on
}
function goNext() {
  const n = all().find((m) => m > V.at);
  if (!n) return;
  const s = stageOf(n);
  if (s.open) { navigate(`${HOME}/step-${n}`); return; }
  const can = all().filter((m) => mayWait(m) && !choice(m) && stageOf(m).number < s.number);
  V.note = { n: V.at, html: s.here ? `“${e(s.title)}” opens when you’ve made a choice for every step in “${e(P.stages[s.number - 2].title)}”, or left the step out.${can.length ? ` Only step ${can.join(' and ')} can wait.` : ''}` : `“${e(s.title)}” isn’t open yet. You’ll find it here as soon as it is.` };
  draw();
  root.querySelector('.of-note')?.scrollIntoView({ block: 'nearest' });
}
const about = async (changes) => { Object.assign(P.me, changes); await flush(); try { take(await request('PUT', '/api/offering/me', changes)); } catch (err) { tell(err.message); } };
const keepShort = async (words) => { const stage = V.view === 'finished' ? P.stages.at(-1).number : V.stage; try { take(await request('PUT', `/api/offering/stages/${stage}/text`, { text: words })); V.edit = false; } catch (err) { tell(err.message); } draw(); };
const toChoice = () => { $('choice').closest('.of-box').scrollIntoView({ block: 'start' }); $('choice').focus({ preventScroll: true }); };

// An earlier version again: its words into the box, and its table, if it had one, into the fields.
function useAgain(text) {
  const s = word(V.at);
  const { words, answers } = splitTable(s, text);
  typed(V.at, 'draft', words);
  if (answers) s.table.rows.forEach((_, r) => s.table.columns.forEach((__, c) => typedAnswer(cellId(s.n, r, c), answers[cellId(s.n, r, c)] ?? '')));
}

// Whether the choice goes to Daniel. The last choice of a stage: the stage's own page comes after the answer.
async function share(yes) {
  const n = V.at;
  try { await change(`steps/${n}/share`, { yes }); } catch (err) { V.note = { n, bad: true, html: e(err.message) }; }
  if (V.at !== n || V.view !== 'step') return;
  if (V.finished?.n === n && !asks(n)) { afterStage(V.finished.stage); return; }
  draw();
  root.querySelector('.of-choice-top').scrollIntoView({ block: 'nearest' }); // what was done stands in its corner
  root.querySelector('[data-do="next"]')?.focus({ preventScroll: true });
}
function afterStage(stage) {
  Object.assign(V, { note: null, finished: null });
  shot = stage;
  navigate(`${HOME}/${stage === P.stages.length ? 'finished' : `stage-${stage}`}`);
}

const DO = {
  peek() { const on = !peek.pinned; showPeek(on, { pin: true }); peek.left = on; },
  left() { size.nl = !size.nl; keepSize(); draw(); },
  right() { size.nr = !size.nr; keepSize(); draw(); },
  watch() {
    showNotes();
    draw();
    const box = narrow.matches ? $('watch') : $('notes');
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
    if (narrow.matches && !cinema()) box.scrollIntoView({ block: 'nearest' });
  },
  async tonotes() {
    await openSide('notes');
    $('notes').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    $('notes').focus({ preventScroll: true });
    $('notes').setSelectionRange($('notes').value.length, $('notes').value.length);
  },
  unwatch() { V.watch = 0; V.bare = true; draw(); root.querySelector('[data-do="watch"]')?.focus({ preventScroll: true }); },
  async cinema() { try { await (cinema() ? document.exitFullscreen() : root.requestFullscreen()); } catch { tell('The full screen didn’t open. Please try again.'); } },
  async accept() {
    P.me.missions = [...list(P.me.missions), V.mission];
    await about({ accepted: V.mission });
    navigate(V.mission ? `${HOME}/step-${V.at}` : HOME);
  },
  async begin() { if (!P.me.told) await about({ told: true }); navigate(`${HOME}/step-${V.at}`); },
  async watched() {
    const n = V.at; const on = !P.me.watched?.[n];
    await about({ watched: { [n]: on } });
    if (film?.closing && (on ? film.video.paused : !film.video.ended)) showClosing(film.closing, on); // ticked: the slide stays in place
    draw();
  },
  more() { V.more[V.at] = !V.more[V.at]; draw(); if (!V.more[V.at]) $('mid').scrollTop = 0; },
  picks() { V.picks = !(V.picks ?? !has(V.at)); draw(); },
  deeper() { V.deeper[V.at] = !V.deeper[V.at]; draw(); },
  read() { readCharts(V.at, { again: true }); },
  reread() { readCharts(V.at, { anew: true }); },
  listen() {
    if (V.listening) { quiet(); draw(); return; }
    speechSynthesis.cancel();
    const words = new SpeechSynthesisUtterance(word(V.at).turn ? turnText(word(V.at).turn) : list(word(V.at).teach).join('\n\n'));
    words.lang = 'en-US';
    words.onend = words.onerror = () => { V.listening = false; draw(); };
    V.listening = true;
    film?.video.pause();
    speechSynthesis.speak(words);
    draw();
  },
  history() { V.history = !V.history; draw(); },
  next: goNext,
  save() { V.picks = null; const words = $('choice').value; save({ text: words.trim() && withTable(word(V.at), words, P.me.answers), aside: $('aside')?.value ?? mine(V.at).aside ?? '' }); },
  aside() { V.aside[V.at] = true; draw(); $('aside').focus({ preventScroll: true }); },
  skip() { save({ left_out: true }); },
  share() { return share(true); },
  keep() { return share(false); },
  change() { typedAnswer(changeId(V.at), 'yes'); V.top = false; V.note = null; draw(); toChoice(); },
  async fits() { try { await change(`steps/${V.at}/fits`); V.note = null; draw(); tell('Your choice stays as it is.'); } catch (err) { tell(err.message); } },
  async write() {
    const n = V.at;
    const words = $('todan').value.trim();
    if (!words) return;
    try { await change(`steps/${n}/message`, { text: words }); boxes.daniel[n] = ''; } catch (err) { tell(err.message || 'Your message could not be sent. It is still in the box.'); return; }
    draw();
  },
  send: ask,
  stop() { request('POST', `/api/offering/steps/${V.at}/stop`, {}).catch(() => {}); },
  print() { window.print(); },
  async copy() {
    const words = `${title()}\n\n${all().filter(choice).map((m) => `${nameOf(m)}: ${said(m)}`).join('\n')}`;
    try { await navigator.clipboard.writeText(words); tell('Copied.'); } catch { tell('It couldn’t be copied. Select the words and copy them instead.'); }
  },
  shorten() { shorten(true); },
  editshort() { V.edit = true; draw(); $('short').focus(); },
  keepshort() { keepShort($('short').value); },
  async keepmission() { V.ownMission = false; await about({ mission: P.page.mission }); draw(); },
  ownmission() { V.ownMission = true; draw(); $('mine').focus(); },
};

async function onClick(event) {
  const b = event.target.closest('button');
  if (!b || !root.contains(b)) return;
  const d = b.dataset;
  const focusOn = (selector) => root.querySelector(selector)?.focus({ preventScroll: true });
  if (dragged && b.matches('.of-toggle')) return;
  if (d.sc) { await centralClick(b); return; }
  if (d.do) {
    await DO[d.do]();
    if (document.activeElement === document.body) focusOn(`[data-do="${d.do}"]`);
  } else if (d.go) { V.openDaniel = Boolean(d.daniel); navigate(HOME + d.go); }
  else if (d.fold) { V.fold[d.fold] = !V.fold[d.fold]; draw(); focusOn(`[data-fold="${d.fold}"]`); }
  else if (d.part) { const k = `${V.at}.${d.part}`; V.part[k] = !V.part[k]; draw(); focusOn(`[data-part="${d.part}"]`); }
  else if (d.ask) {
    boxes.say[V.at] = `My charts say something about this: “${d.ask}” What could that look like in my life?`;
    await openSide('advisor');
    $('say').focus();
  } else if (d.path) { await toPart(d.path); }
  else if (d.side) { await openSide(d.side); focusOn(`[data-side="${d.side}"]`); }
  else if (d.source) { await about({ sources: { ...P.me.sources, [d.source]: !P.me.sources[d.source] } }); draw(); focusOn(`[data-source="${d.source}"]`); }
  else if (d.money) { await about({ money: d.money }); draw(); focusOn(`[data-money="${d.money}"]`); }
  else if (d.tap) { typedAnswer(d.tap, P.me.answers[d.tap] === d.words ? '' : d.words); draw(); focusOn(`[data-tap="${d.tap}"][data-words="${CSS.escape(d.words)}"]`); }
  else if (d.pick) { typed(V.at, 'draft', pickWords(word(V.at), pickNext(word(V.at), $('choice').value, d.pick))); draw(); focusOn(`[data-pick="${CSS.escape(d.pick)}"]`); }
  else if (d.again) { useAgain(P.choices[V.at][Number(d.again)].text); draw(); $('choice').focus({ preventScroll: true }); }
  else if (d.use) { try { await change(`steps/${V.at}/words`, { id: d.use }); draw(); toChoice(); } catch (err) { tell(err.message); } }
}
function onInput({ target: t }) {
  const value = t.value;
  if (t.dataset.sk) { centralInput(t); return; }
  const key = { 'of-choice': 'draft', 'of-aside': 'aside', 'of-notes': 'notes', 'of-watch': 'notes' }[t.id];
  if (key) typed(V.at, key, value);
  if (key === 'notes') for (const other of [$('notes'), $('watch')]) if (other && other !== t) other.value = value;
  if (key === 'notes' && $('kept')) $('kept').innerHTML = keptView();
  if (t.dataset.about) typedAnswer(t.dataset.about, value);
  if (t.dataset.cell) { typedAnswer(t.dataset.cell, value); t.parentElement.dataset.words = value; $('said').innerHTML = tableSaid(word(V.at)); }
  if ((key === 'draft' || t.dataset.cell) && $('foot')) {
    const now = [madeView(V.at), footView(V.at)];
    if (now.join() !== V.foot) { V.foot = now.join(); [$('made').innerHTML, $('foot').innerHTML] = now; }
  }
  if (t.id === 'of-mine') typedMe('mission', value.trim() ? value : null);
  if (t.id === 'of-say') boxes.say[V.at] = value;
  if (t.id === 'of-todan') boxes.daniel[V.at] = value;
  if (t.closest('.of-comp')) grow();
}
function onKey(event) {
  if (event.target.dataset?.sk && centralKey(event)) return;
  if (event.key === 'Enter' && !event.isComposing && event.target.dataset?.cell) { // a field holds a few words: Enter goes to the next one
    event.preventDefault();
    const fields = [...root.querySelectorAll('[data-cell]')];
    (fields[fields.indexOf(event.target) + 1] ?? event.target).focus();
    return;
  }
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.target.closest('.of-comp textarea')) {
    event.preventDefault();
    const b = event.target.closest('.of-comp').querySelector('.of-send');
    if (b.dataset.do !== 'stop') b.click();
    return;
  }
  const g = event.target.dataset?.grip;
  if (!g || !/^Arrow(Left|Right)$/.test(event.key)) return;
  event.preventDefault();
  resize(g, wide[g] + (event.key === 'ArrowRight' ? 1 : -1) * (g === 'l' ? 1 : -1) * 24);
  keepSize();
}
let dragged = false; // the round button was dragged, not clicked
function onGrip(event) {
  const g = event.target.closest('.of-grip, .of-toggle');
  if (!g || (g.matches('.of-toggle') && size[`n${g.dataset.grip}`])) return;
  const button = g.matches('.of-toggle');
  if (!button) event.preventDefault();
  const side = g.dataset.grip;
  let moved = false;
  const [x0, w0] = [event.clientX, wide[side]];
  g.setPointerCapture(event.pointerId);
  g.classList.add('is-on');
  const move = (m) => { if (!moved && Math.abs(m.clientX - x0) < 4) return; moved = true; resize(side, w0 + (side === 'l' ? 1 : -1) * (m.clientX - x0)); };
  const up = () => { if (button && moved) { dragged = true; setTimeout(() => { dragged = false; }); } g.classList.remove('is-on'); g.removeEventListener('pointermove', move); keepSize(); };
  g.addEventListener('pointermove', move);
  g.addEventListener('pointerup', up, { once: true });
  g.addEventListener('pointercancel', up, { once: true });
}
const here = () => Boolean(root?.isConnected && P);
window.addEventListener('resize', () => { if (here()) { fit(); flights(); } });
document.addEventListener('fullscreenchange', () => { if (here()) draw(); });
narrow.addEventListener('change', () => { if (here()) draw(); });
window.addEventListener('pagehide', () => { if (P) flush(); });
// Something new from Daniel, or a stage he opened: asked for while the window is in front.
setInterval(async () => {
  if (!here() || document.visibilityState !== 'visible') return;
  try {
    const was = JSON.stringify([P.messages, P.stages, P.words]);
    take(await request('GET', '/api/offering'));
    if (JSON.stringify([P.messages, P.stages, P.words]) !== was) draw();
  } catch { /* the next time */ }
}, LOOK_MS);

// ---- The steps that are done with the other parts of Sovran Central (offering-central.js) ----
useCentral({
  draw: () => { if (here()) draw(); },
  tell, navigate, toChoice,
  typed: (n, key, words) => typed(n, key, words),
  about: (id, words) => typedAnswer(id, words),
  table: (n) => cellsOf(word(n), P.me.answers),
  at: () => (here() ? (V.view === 'invitations' ? 99 : V.at) : 0),
  async advisor(words) { boxes.say[V.at] = words; if (V.view !== 'step') return; await openSide('advisor'); await ask(); },
});

// ---- Opening the page ----
export async function showOffering(sub = '') {
  document.title = 'Destiny Quest';
  app.className = 'page offer-page';
  onLeave(async () => { quiet(); if (cinema()) document.exitFullscreen().catch(() => {}); stopFilm(); await flush(); await flushCentral(); });
  const from = location.pathname;
  if (!here()) {
    root = document.createElement('div');
    root.className = 'of-root';
    root.innerHTML = `<div class="of-panel of-one"><div class="of-in of-busy" role="status">${dots}</div></div>`;
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('keydown', onKey);
    root.addEventListener('focusout', (event) => { if (event.target.id === 'of-watch' && event.target.isConnected && film?.video.ended && document.hasFocus()) setTimeout(filmEnded, 600); }); // after the click that took the cursor away
    root.addEventListener('pointerdown', onGrip);
    root.addEventListener('pointerover', overPeek);
    root.addEventListener('pointerleave', () => { peek.left = true; if (peek.on && !peek.pinned && !peek.timer) peek.timer = setTimeout(() => { peek.timer = 0; showPeek(false); }, 260); });
    root.addEventListener('change', (event) => { if (event.target.id === 'of-agree' && event.target.checked) save({ text: word(V.at).agree }); });
    screen.replaceChildren(root);
    P = null;
    let page = null;
    let problem = '';
    try { page = await request('GET', '/api/offering'); } catch (err) { problem = err.message; }
    if (location.pathname !== from) return;
    if (!page?.open) {
      root.innerHTML = `<div class="of-panel of-one"><div class="of-in"><h1 class="of-closed">Destiny Quest</h1><p>${e(problem || (page?.offline ? 'You’re offline, and the Destiny Quest hasn’t been opened on this computer before. Try again when you’re online.' : 'The Destiny Quest isn’t open yet. It will appear in your sidebar when it is.'))}</p></div></div>`;
      return;
    }
    take(page);
    V.at = nextStep() ?? V.at;
  }
  if (P.page.central) { await loadCentral(); if (location.pathname !== from) return; }
  const asked = String(sub ?? '');
  const total = all().length;
  const number = Number(asked.match(/-(\d+)$/)?.[1]);
  V.note = null;
  V.history = false;
  V.picks = null;
  V.edit = false;
  V.listening = false;
  if (new URLSearchParams(location.search).has('messages')) V.openDaniel = true; // from an alert
  if ((asked === 'messages' || V.openDaniel) && root.childElementCount > 1) try { take(await request('GET', '/api/offering')); } catch { /* what is here */ }
  const again = asked.match(/^mission(?:-(\d+))?$/); // a mission opened again
  if (missionDue(0) || (again && (!again[1] || P.stages[number - 1]?.mission))) { V.view = 'mission'; V.mission = missionDue(0) ? 0 : Number(again[1] ?? 0); }
  else if (asked === 'offering' || asked === 'messages' || asked === 'begin' || (asked === 'invitations' && central)) V.view = asked;
  else if (asked === 'finished' && count() === total) V.view = 'finished';
  else if (/^stage-/.test(asked) && P.stages[number - 1] && stepsOf(P.stages[number - 1]).every(choice)) { V.view = 'stage'; V.stage = number; }
  else {
    const goOn = nextStep() ?? all().filter((m) => stageOf(m).open).at(-1);
    const want = /^step-/.test(asked) && all().includes(number) ? number : goOn;
    const n = stageOf(want).open ? want : goOn;
    const was = stageOf(V.at);
    V.view = missionDue(stageOf(n).number) ? 'mission' : P.me.told ? 'step' : 'begin';
    V.mission = stageOf(n).number;
    if (stageOf(n) !== was) V.fold[was.number] = false;
    V.at = n;
    V.top = has(n) && !changing(n);
    V.finished = null;
    V.fold[stageOf(n).number] = innerWidth > 720; // on a phone the step comes first; a tap opens the list
    Object.assign(V, { began: 0, watch: 0, bare: false });
    if (V.openDaniel) { size.nr = false; size.side = 'daniel'; }
    V.toDaniel = V.openDaniel;
    if (V.view === 'step') V.openDaniel = false;
    if (`${HOME}/step-${n}` !== location.pathname) history.replaceState(null, '', `${HOME}/step-${n}`);
  }
  short.problem = '';
  draw({ top: true });
  if (V.view === 'step') {
    const n = V.at;
    if (innerWidth <= 720 && asked) $(V.toDaniel ? 'side' : 'mid').scrollIntoView();
    loadTalk(n);
    cameTo(n);
    readCharts(n);
    if (asked && filmOf(n) && P.me.watched?.[n] && !choice(n)) root.querySelector('.of-read')?.scrollIntoView({ block: 'start' }); // back at a step they've watched: its work comes first
    if (size.side === 'daniel' && !size.nr) { await seen(n); draw(); }
  }
  if (V.view === 'messages') { for (const n of all().filter(fresh)) await seen(n); }
  if (['stage', 'finished'].includes(V.view)) shorten();
}
