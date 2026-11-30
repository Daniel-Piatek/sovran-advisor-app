// Daniel's preview of a Quest week (2026-11-28, the owner: "a preview screen ... so that I can see what the week is
// going to look like before I publish it", "a functional little thing so I could click between screens"). APP Daniel's
// Quest weeks shows this page in a phone-sized frame and sends it the weeks by message (quest-weeks.js previewWeeks):
// the ones the group already has, then the week being made. They are drawn by the new Quest's own code
// (quest-new.js), as a student sees them. Ticks, Done and films watched stay in this page's memory and are gone when it
// closes; nothing is sent anywhere.

import { setupQuestNew } from './quest-new.js';

const $ = (id) => document.getElementById(id);
const memory = new Map();
const store = { get: (key) => memory.get(key) ?? null, set: (key, value) => { memory.set(key, String(value)); } };
let given = { weeks: [], transcripts: {} };

// Only APP Daniel on Daniel's own computer may send the weeks.
const fromAppDaniel = (origin) => /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin);

let saying = 0;
const say = (words) => { $('toast').textContent = words; $('toast').hidden = false; clearTimeout(saying); saying = setTimeout(() => { $('toast').hidden = true; }, 4000); };
const ask = async (msg) => {
  if (msg.action === 'quest_weeks') return { weeks: given.weeks };
  if (msg.action === 'quest_transcript') return { transcript: given.transcripts?.[msg.number] ?? '' };
  if (msg.action === 'tell') return { ok: true };
  return {};
};
const quest = setupQuestNew({
  store, ask, say,
  show: (id) => { $('qn').hidden = id !== 'qn'; },
  available: () => true,
  isGuide: () => false, // as a student sees it
  openShelf: async () => null,
  leave: async () => {},
  ai: { href: 'https://claude.ai/new' },
});

// Back from the list of weeks opens the week again: the preview never leaves the Quest.
addEventListener('popstate', (e) => { if (e.state?.view === 'qn') quest.render(e.state); else quest.open({ week: true }); });

addEventListener('message', async (e) => {
  if (!fromAppDaniel(e.origin) || e.data?.kind !== 'sovran-quest-preview' || !Array.isArray(e.data.weeks)) return;
  given = { weeks: e.data.weeks, transcripts: e.data.transcripts && typeof e.data.transcripts === 'object' ? e.data.transcripts : {} };
  await quest.check();
  $('wait').hidden = true;
  if (!quest.has()) { $('wait').textContent = 'This week has nothing to show yet.'; $('wait').hidden = false; return; }
  quest.open({ week: true });
});
// Ready for the weeks (the message carries nothing).
if (parent !== window) parent.postMessage({ kind: 'sovran-quest-preview-ready' }, '*');
