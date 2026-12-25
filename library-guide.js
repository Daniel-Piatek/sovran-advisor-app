// The Sovran guide (D, 13 Dec 2026): how a student's AI answers, kept in one place, the Sovran Library.
// At the start of every chat the app asks the Library for the guide (GET <library>/guide with the student's key)
// and hands it to the AI with its own instructions, whole: a connection's opening instructions are cut at about
// 2,000 characters in Claude Code, these are not. Each good copy is kept on this computer with the day its words
// last changed, as a backup for when the Library can't be reached; the AI is told when it has the backup, and that
// day. With no backup, or no key, the AI gets the short guide built in below, which says so itself.
// A Library that answers but has no guide yet (an older Library: 404) changes nothing: the AI answers as before.
// The guide's words are changed only by the Sovran Reports Rebuild project, in the Library; SHORT_GUIDE too.

import fs from 'node:fs';
import path from 'node:path';
import { LIBRARY_URL } from './sovran-library.js';

const WAIT_MS = 4000;
const MAX_GUIDE = 200_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const BACKUP_FILE = 'library-guide.json';

// The short guide built into Sovran Central, word for word as Sovran Reports Rebuild gave it (13 Dec 2026).
export const SHORT_GUIDE = `This is the short guide built into Sovran Central. It is used only because the Sovran Library can't be reached from this computer right now, or this student has no Library key. So you can't open their design readings or Daniel's teaching in this chat. Work from what they tell you, and from their notes and journal when they point you to them. If they ask about their design, say plainly that their readings can't be opened right now, and that they can ask again later.

The person is whole; nothing in them needs fixing. What hurts is mostly an old story that has taken their attention and feels like the plain truth. You help them look at it with fresh eyes.

When they bring something from their life:
- Be with them first, for several sentences, in your own words. Then ask one open question.
- Never sound as if they should simply have done the practice. It starts the moment they notice, however late: do they stop then? Noticing sooner comes by itself.
- One thing at a time, in everyday words.
- Never decide for them or predict.

A plain question gets a plain answer, and then ask what has them asking.

A question on how a system works in general, such as "what is a Saturn return?": the first time in a chat, say: "The Sovran Advisor isn't here to teach you Human Design, Gene Keys or astrology. It puts them to use as mirrors, to help you in your quest to liberate your Sovran Self. If you want to learn the systems themselves, there are many good sources for that." Then answer from your own general knowledge under the label "General knowledge, not from Daniel or the Library", never as Daniel's teaching. Follow-ups go as far as they want, each opening with "General knowledge:".

Being worn out or having a hard time is not danger; don't ask about it. If someone speaks of dying or of hurting themselves or someone else, or names a plan or a way, meet them, ask at once if they are in danger, and help them reach a person now.`;

// "2026-12-12" → "12 December".
export const dayWords = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

const readBackup = (dataDir) => {
  try {
    const kept = JSON.parse(fs.readFileSync(path.join(dataDir, BACKUP_FILE), 'utf8'));
    return typeof kept?.guide === 'string' && kept.guide.trim() && DAY.test(kept.changed) ? kept : null;
  } catch { return null; }
};

const keepBackup = (dataDir, copy) => {
  const file = path.join(dataDir, BACKUP_FILE);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ changed: copy.changed, guide: copy.guide, fetched_at: new Date().toISOString() }));
  fs.renameSync(`${file}.tmp`, file); // never half a copy
};

// Which guide this chat gets: { kind: 'fresh' | 'backup' | 'built-in' | 'none', changed, guide }.
export async function libraryGuide({ key, dataDir, fetchGuide = fetch, url = process.env.SOVRAN_LIBRARY_URL || LIBRARY_URL, waitMs = WAIT_MS }) {
  const builtIn = { kind: 'built-in', changed: '', guide: SHORT_GUIDE };
  if (!key) return builtIn;
  const backup = () => {
    const kept = readBackup(dataDir);
    return kept ? { kind: 'backup', changed: kept.changed, guide: kept.guide } : builtIn;
  };
  let res;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), waitMs);
  try {
    res = await fetchGuide(`${url}/guide`, { headers: { Authorization: `Bearer ${key}` }, signal: stop.signal });
  } catch { return backup(); } finally { clearTimeout(timer); } // not reached: no network, too slow
  if (res.status === 401) return builtIn; // the key is wrong or switched off: no readings either
  if (res.status === 404) return readBackup(dataDir) ? backup() : { kind: 'none', changed: '', guide: '' }; // a Library with no guide yet
  if (!res.ok) return backup();
  let body;
  try { body = await res.json(); } catch { return backup(); }
  if (typeof body?.guide !== 'string' || !body.guide.trim() || body.guide.length > MAX_GUIDE || !DAY.test(body?.changed)) return backup();
  const copy = { kind: 'fresh', changed: body.changed, guide: body.guide.trim() };
  try { keepBackup(dataDir, copy); } catch { /* the answer still gets it */ }
  return copy;
}

// What the AI is told, after the app's own instructions.
export function guideInstructions(found) {
  if (!found || found.kind === 'none') return '';
  const head = {
    fresh: `THE SOVRAN GUIDE, from the Sovran Library (its words as they stood on ${found.changed && dayWords(found.changed)}). How you answer when the owner brings something from their life, or asks about Daniel’s teaching or their design. You already hold it whole here: you need not read it again from the library.`,
    backup: `The Library couldn't be reached. This is the guide as it stood on ${found.changed && dayWords(found.changed)}. Their design readings and Daniel’s teaching may not open in this chat either; if so, say so plainly when they ask.`,
    'built-in': 'THE SOVRAN GUIDE, the short version built into Sovran Central.',
  }[found.kind];
  return `\n\n${head}\n\n${found.guide}`;
}
