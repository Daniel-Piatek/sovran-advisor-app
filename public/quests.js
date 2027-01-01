// Your Quests (2026-12-27, the owner's pick): the page that Quests in the menu opens. Everything a student does with the group
// in four boxes: the Sovran Quest, the Destiny Quest, Group Calls and Replays and Group Circle, each with where they are and what is next.
// From inside one of them, the small icons in the top row go to the others (shell.js, questsSwitch).
import { app, screen, onLeave, questPlaces, newDot, drawDots, refreshGroupCount, refreshOfferingCount } from './shell.js';
import { el, icon, request } from './ui.js';
import { weekName, liveState } from './quest-new.js';

const two = (n) => String(n).padStart(2, '0');
const hour = (d) => `${d.getHours() % 12 || 12}${d.getMinutes() ? `:${two(d.getMinutes())}` : ''} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
const day = (d, size) => d.toLocaleDateString('en-GB', { weekday: size, month: size, day: 'numeric' });
const many = (n, one, more) => (n === 1 ? one : `${n} ${more}`);

function sovran(weeks) {
  const now = weeks.at(-1);
  if (!now) return { line: 'Your weeks come here once Daniel opens the first one.', go: 'Open the Sovran Quest', short: '' };
  const name = weekName(now);
  return { head: name, line: now.title && now.title !== name ? now.title : '', go: now.intermission ? 'See what there is to do' : `Go on with ${name}`, short: now.intermission ? 'Intermission' : name };
}
function calls(weeks) {
  const live = liveState([...weeks].reverse().find((w) => w.call)?.call);
  const go = 'All calls and replays';
  if (!live) return { line: 'Your group calls and their replays.', go, short: 'Calls and replays' };
  if (live.kind === 'live') return { head: 'On now', line: 'The call has started.', go: 'Go to the call', short: 'On now' };
  if (live.kind === 'soon') return { head: 'Starting soon', line: `In ${many(live.minutes, '1 minute', 'minutes')}`, go: 'Go to the call', short: `In ${live.minutes} min` };
  return { head: 'Next call', line: `${day(live.start, 'long')}, ${hour(live.start)}`, go, short: `${day(live.start, 'short')}, ${hour(live.start)}` };
}
function destiny({ decided = 0, total = 0, next = 0, stage_title: title = '' }) {
  if (total && decided >= total) return { head: 'Finished', line: `All ${total} steps decided`, go: 'See my offering', href: '/destiny-quest/offering', short: `All ${total} decided` };
  return { head: title, line: `${decided} of ${total} steps decided`, go: !next ? 'Open the Destiny Quest' : decided ? `Go on with step ${next}` : `Start with step ${next}`, short: `${decided} of ${total} decided` };
}
function circle({ news = 0, feed = 0 }) {
  const line = news ? many(news, 'An announcement from Daniel', 'announcements from Daniel') : feed ? many(feed, 'A new post', 'new posts') : 'Nothing new right now';
  return { head: news + feed ? `${news + feed} new` : 'Your group', line, go: 'Open the Circle', short: news + feed ? `${news + feed} new` : 'Nothing new' };
}

// What each place says about itself. One that can't be read just now keeps its name and works all the same.
export async function questFacts() {
  const here = questPlaces().map((p) => p.id);
  const has = (...ids) => ids.some((id) => here.includes(id));
  const ask = (wanted, url) => (wanted ? request('GET', url).catch(() => null) : null);
  const [quest, offering, group] = await Promise.all([ask(has('sovran', 'calls'), '/api/quest'), ask(has('destiny'), '/api/offering/state'), ask(has('circle'), '/api/group')]);
  const weeks = [...(quest?.weeks ?? [])].sort((a, b) => a.number - b.number);
  return { ...(quest ? { sovran: sovran(weeks), calls: calls(weeks) } : {}), ...(offering?.open ? { destiny: destiny(offering) } : {}), ...(group?.ready ? { circle: circle(group.counts ?? {}) } : {}) };
}

// The two Quests show their lettering with the two lines under it (brand v4) in place of their names; the others their names.
// No "go on" line: the whole box is the way in, and a › beside what it says shows that (the owner, 1 Jan 2027).
const WORDS = { sovran: 'words-sovran', destiny: 'words-destiny' };
const name = (place) => (WORDS[place.id]
  ? el('h2', { class: 'quests-box-logo' }, el('span', { class: 'quests-vh' }, place.name),
    el('img', { class: 'logo-light', src: `/brand/${WORDS[place.id]}.svg`, alt: '' }), el('img', { class: 'logo-dark', src: `/brand/${WORDS[place.id]}-dark.svg`, alt: '' }))
  : el('h2', {}, place.name));
const box = (place, fact) => el('a', { class: 'quests-box', href: fact?.href ?? place.href, 'data-quest': place.id },
  el('span', { class: 'quests-box-picture', 'aria-hidden': 'true' }, icon(place.picture)),
  el('span', { class: 'quests-box-words' },
    name(place),
    el('span', { class: 'quests-box-facts' },
      el('span', {}, fact?.head ? el('b', {}, fact.head) : null, fact?.line ? el('span', { class: 'quests-box-line' }, fact.line) : null),
      el('span', { class: 'quests-box-go', 'aria-hidden': 'true' }, '›'))),
  newDot(place.id));

export async function showQuests() {
  app.className = 'page page-wide quests-page';
  document.title = 'Your Quests';
  const boxes = el('nav', { class: 'quests-boxes', 'aria-label': 'Your Quests' });
  const draw = (facts) => { boxes.replaceChildren(...questPlaces().map((p) => box(p, facts[p.id]))); drawDots(boxes); };
  if (!questPlaces().length) await Promise.all([refreshGroupCount(), refreshOfferingCount()]); // the first time: which are open?
  const places = questPlaces().length;
  const facts = await questFacts();
  if (location.pathname !== '/quests') return; // gone on meanwhile
  const again = async () => { const now = await questFacts(); if (boxes.isConnected) draw(now); }; // one more has opened meanwhile
  window.addEventListener('quests-here', again);
  onLeave(() => window.removeEventListener('quests-here', again));
  draw(facts);
  screen.replaceChildren(el('div', { class: 'quests-home' },
    el('header', { class: 'quests-top' }, el('h1', { class: 'top-bar-title' }, 'Your Quests'),
      el('p', {}, places ? 'Everything you do with your group is here.' : 'Your Quests come here once Daniel has added you to a group.')),
    boxes));
}
