// Phone capture through the Sovran drop box (module phone-drop; off in a new install). The phone needs nothing but
// a home-screen icon: it opens Sovran Go (phone/, on GitHub Pages), which seals each thought with a key only
// this computer and the phone have, and leaves it in a drop box in the Sovran cloud database (cloud/phone-drop.sql).
// This computer collects what waits about once a minute while the app runs, keeps it in the Inbox (a journal entry:
// in the Journal, General, on the day it was written) and has the box delete it. The box never holds anything readable; the key travels only in the link's part after "#".
//
// Keep this chat saved (chat-saves.js): the same box also takes the parts of a chat that the student's AI saves through
// the Sovran Library. Those are sealed for this computer alone: it makes a pair of keys (the private one stays here, in
// phone.drop.seal) and registers the public one against the student's library key (action register).
//
// One box per install, kept in settings (phone.drop): { box, drop, pull, key, made_at, seal?, saver? }. "A new link" closes the old
// box in the cloud (the old link stops working) and makes a new one. Switching the module off closes the box.

import crypto from 'node:crypto';
import { unseal, randomB64 } from './phone/seal.js';
import { createCapture, WORLDS } from './captures.js';
import { createEntry, isDay, localDay } from './entries.js';
import { fixPhoneWords, rememberSpoken, rememberSpokenEntry } from './tidy.js';
import { makeSaveKeys, openSealed } from './cloud/library-save/sealing.js';
import { saveChatPart } from './chat-saves.js';
import { libraryKey } from './sovran-library.js';
import { takePhoneMark } from './report-marks.js';
import { syncShelf } from './phone-shelf.js';
import { takePhoneDone, takePhoneEntry, takePhoneTmark } from './quest.js';
import { takePhoneSeen } from './offering.js';
import { getProvider } from './ai.js';
import { askCloud, groupOn, hasGroupKey, groupKeyOf, isGuideApp, GROUP_URL } from './group-feed.js';

export const DROP_URL = 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/phone-drop';
export const PAGE_URL = 'https://daniel-piatek.github.io/sovran-advisor-app/';
export const MAX_PHONE_TEXT = 20000;
const SETTING = 'phone.drop';
const now = () => new Date().toISOString();
const fail = (status, message) => Object.assign(new Error(message), { status });
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

function readBox(db) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ? AND deleted_at IS NULL').get(SETTING);
  try { return row ? JSON.parse(row.value) : null; } catch { return null; }
}

function writeBox(db, value) {
  const time = now();
  db.prepare(`INSERT INTO settings (id, created_at, updated_at, key, value) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted_at = NULL`)
    .run(crypto.randomUUID(), time, time, SETTING, JSON.stringify(value));
}

// chatgpt: for a student whose assistant is ChatGPT, the link tells the phone once (?ai=chatgpt), so Ask my AI opens ChatGPT there.
export const phoneLink = (box, chatgpt = false) => `${PAGE_URL}${chatgpt ? '?ai=chatgpt' : ''}#v1.${box.box}.${box.drop}.${box.key}`;

async function call(fetcher, body) {
  let res;
  try {
    res = await fetcher(DROP_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  } catch { throw fail(503, 'The Sovran drop box can’t be reached. Check this computer’s internet connection.'); }
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(res.status === 404 ? 404 : 502, answer.error ?? 'The Sovran drop box said no.');
  return answer;
}

// What Settings shows: linked or not, the link for the phone, and when notes last came in.
export function phoneDropState(db) {
  const box = readBox(db);
  if (!box) return { linked: false };
  const chatgpt = getProvider(db) === 'codex';
  return { linked: true, link: phoneLink(box, chatgpt), ai: chatgpt ? 'ChatGPT' : 'Claude', made_at: box.made_at, last_collected_at: box.last_collected_at ?? null, collected: box.collected ?? 0, problem: box.problem ?? null, saves_chats: Boolean(box.saver), shelf: Object.keys(box.shelf ?? {}).filter((n) => n.startsWith('report.')).length };
}

// A box in the cloud for this computer, unless there is one. fresh: a new box, and the old one stops (the old link stops).
// Closing a box deletes what waits in it, so (audit S13, 2026-12) what waits is collected first, and the old box is
// closed only once the new one is open: if either step fails, the old link and what waits in it are kept.
export async function linkPhone(db, { fetcher = fetch, fresh = false, onNew } = {}) {
  const old = readBox(db);
  if (old && !fresh) return phoneDropState(db);
  if (old) {
    try { await collect(db, { fetcher, onNew }); } catch {
      throw fail(503, 'Sovran Central couldn’t first collect what your phone left, so your old link still works. Try again in a minute.');
    }
  }
  const latest = readBox(db) ?? old;
  const box = { box: randomB64(16), drop: randomB64(32), pull: randomB64(32), key: randomB64(32), made_at: now(), ...(latest?.seal ? { seal: latest.seal } : {}) }; // the keys for saved chats stay
  // With a library key the box is counted against this student alone, so boxes others make can't keep this computer from linking its phone.
  const libKey = libraryKey(db);
  await call(fetcher, { action: 'open', box: box.box, drop_hash: sha(box.drop), pull_hash: sha(box.pull), ...(libKey ? { library_key: libKey } : {}) });
  writeBox(db, box);
  if (old) await call(fetcher, { action: 'close', box: old.box, pull: old.pull }).catch(() => { /* gone already, or offline: it ages out */ });
  return phoneDropState(db);
}

// Switched off: what waits is collected first (audit S13), then the box and anything left in it are deleted in the
// cloud, and forgotten here.
export async function unlinkPhone(db, { fetcher = fetch, onNew } = {}) {
  const box = readBox(db);
  if (!box) return;
  try { await collect(db, { fetcher, onNew }); } catch { /* offline or not saved: switching off still goes ahead */ }
  db.prepare("UPDATE settings SET deleted_at = ?, updated_at = ? WHERE key = ? AND deleted_at IS NULL").run(now(), now(), SETTING);
  await call(fetcher, { action: 'close', box: box.box, pull: box.pull }).catch(() => { /* offline: the box ages out after 180 days */ });
}

// Keep this chat saved: with a library key, this computer's public key is registered for the box, once per key and
// box (asked again at most once an hour while the drop box says no: an older drop box, or a key not in use).
async function ensureSaver(db, fetcher) {
  let box = readBox(db);
  const key = libraryKey(db);
  if (!box || !key) return;
  const wanted = sha(`${key}.${box.box}`);
  if (box.saver === wanted || (box.saver_asked === wanted && Date.now() - new Date(box.saver_asked_at ?? 0).getTime() < 3600_000)) return;
  const seal = box.seal ?? await makeSaveKeys();
  let registered = false;
  try { await call(fetcher, { action: 'register', box: box.box, pull: box.pull, library_key: key, public: seal.public }); registered = true; } catch { /* asked again in an hour */ }
  box = readBox(db);
  if (box) writeBox(db, { ...box, seal: box.seal ?? seal, ...(registered ? { saver: wanted, saver_asked: null } : { saver_asked: wanted, saver_asked_at: now() }) });
}

// Group Circle on Sovran Go (2026-11-22, the owner's wish): the phone gets its own Group Circle key, made here and
// registered in the Sovran cloud with this computer's library key (only its SHA-256 goes there). It reaches the phone
// sealed, on the shelf (phone-shelf.js). The phone then reads and writes Group Circle as this student, and nothing
// else. A new link makes a new key (the old one stops); Group Circle switched off takes it away. In APP Daniel the same
// is done with the guide key: Daniel's phone is then the guide in Group Circle (cloud/group-feed.sql, phone_key).
// Returns { key, url } for the shelf, or null.
async function ensurePhoneGroup(db) {
  const box = readBox(db);
  if (!box) return null;
  const want = groupOn(db) && hasGroupKey(db);
  const recent = (at) => at && Date.now() - new Date(at).getTime() < 3600_000;
  if (!want) {
    if (box.group_key || box.group_own) {
      if (box.group_key) try { await askCloud(db, { action: 'phone_key', phone_hash: null }); } catch { /* the library key is gone: so is the phone's */ }
      const { group_key: _gone, group_key_box: _box, group_own: _own, ...rest } = readBox(db) ?? box;
      writeBox(db, rest);
    }
    return null;
  }
  if (box.group_key && box.group_key_box === box.box) return { key: box.group_key, url: GROUP_URL };
  // APP Daniel, while the cloud knows no guide phones yet: the phone uses the guide key itself (sealed on the shelf,
  // like everything there), and a phone key of its own is asked for again each hour.
  const own = () => ({ key: groupKeyOf(db), url: GROUP_URL });
  if (box.group_own && box.group_key_box === box.box && recent(box.group_key_tried)) return own();
  if (!box.group_own && recent(box.group_key_tried)) return null; // asked again in an hour
  const key = `phone_${randomB64(32)}`;
  try { await askCloud(db, { action: 'phone_key', phone_hash: sha(key) }); } catch (err) {
    const still = readBox(db) ?? box;
    if (isGuideApp() && err.code === 'nokey' && still.box === box.box) {
      writeBox(db, { ...still, group_own: true, group_key_box: box.box, group_key_tried: now() });
      return own();
    }
    writeBox(db, { ...still, group_own: false, group_key_tried: now() });
    return null;
  }
  const latest = readBox(db);
  if (latest?.box !== box.box) return null; // a new link meanwhile: next time
  writeBox(db, { ...latest, group_key: key, group_key_box: box.box, group_key_tried: null, group_own: false });
  return { key, url: GROUP_URL };
}

// A journal entry from the phone: the day the phone said (its own calendar day), else the day of its time here.
// Written at the time it was kept on the phone, so the day's entries stay in the order they were written.
function journalDay(note, at) {
  if (isDay(note.day)) return note.day;
  return localDay(at ?? new Date());
}

let shelfDue = true; // the reports are read afresh for the phone at each start of the app (and every few hours)
export const readShelfSoon = () => { shelfDue = true; };

async function openIncomingNote(box, sealed) {
  try {
    return await unseal(box.key, sealed);
  } catch {
    // Saved chats use a separate key. An item neither key opens can never be read: it leaves the drop box, and the
    // Inbox says so once (unreadLine, the owner's choice of 31 Dec 2026), so the person can do it again.
    if (!box.seal) return null;
    try {
      return { ...(await openSealed(box.seal, sealed)), saved: true };
    } catch {
      return null;
    }
  }
}

function keepIncomingNote(db, box, id, note) {
  if (!note || typeof note !== 'object') return false;

  // Commit the note and its receipt together. A retried delivery can then be acknowledged without writing it again.
  db.exec('BEGIN IMMEDIATE');
  try {
    const { changes } = db.prepare('INSERT INTO phone_drop_receipts (box, note_id) VALUES (?, ?) ON CONFLICT DO NOTHING')
      .run(box, String(id));
    let kept = false;
    if (changes) {
      const body = String(note.body ?? '').trim().slice(0, MAX_PHONE_TEXT);
      if (note.kind === 'chat') { // only the Sovran Library's save tool may add to a chat, never the phone's link
        kept = Boolean(note.saved && saveChatPart(db, note));
      } else if (note.kind === 'mark') { // a highlight or comment made on a report on the phone (never from the save tool)
        if (!note.saved) takePhoneMark(db, note);
      } else if (note.kind === 'quest_done') { // Done on a piece of Sovran Quest homework, on the phone (quest.js)
        if (!note.saved) takePhoneDone(db, note);
      } else if (note.kind === 'offer_seen') { // Daniel's messages on a Destiny Quest step, read on the phone (offering.js)
        if (!note.saved) Promise.resolve(takePhoneSeen(db, note)).catch(() => {}); // kept here at once; the cloud hears it when there is signal
      } else if (note.kind === 'quest_tmark') { // a highlight on a Quest transcript made, changed or removed on the phone (quest.js)
        if (!note.saved) takePhoneTmark(db, note);
      } else if (body) { // the glossary's fixes now, the punctuation by the assistant soon after (tidy.js)
        const words = fixPhoneWords(db, body);
        if (note.kind === 'journal') {
          const time = new Date(note.at);
          const at = Number.isNaN(time.getTime()) || time > new Date() ? null : time; // a phone's clock can be wrong
          const when = { day: journalDay(note, at), body: words.fixed, ...(at ? { written_at: at.toISOString() } : {}) };
          // Written for a piece of Sovran Quest homework ("Start in my Journal" on the phone): named for it and linked to it.
          const made = (!note.saved && note.quest && takePhoneEntry(db, note.quest, when)) || createEntry(db, { ...when, origin: 'captured' });
          rememberSpokenEntry(db, made.id, words);
        } else { // a thought; a kind this app does not know yet is kept in the Inbox too, never lost
          const made = createCapture(db, { body: words.fixed, world: WORLDS.includes(note.world) ? note.world : 'inner' });
          rememberSpoken(db, made.id, words);
        }
        kept = true;
      }
      const latest = readBox(db);
      if (kept && latest?.box === box) {
        writeBox(db, { ...latest, last_collected_at: now(), collected: (latest.collected ?? 0) + 1 });
      }
    }
    db.exec('COMMIT');
    return kept;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* SQLite may already have rolled back after a write failure. */ }
    throw err;
  }
}

// What the Inbox says when something from the phone could not be opened. The person does not know how the phone
// and the computer talk, so it says what happened, what to do now, and that nothing needs to change.
export function unreadLine(times) {
  const first = times.filter(Boolean).map((t) => new Date(t)).filter((d) => !Number.isNaN(d.getTime())).sort((a, b) => a - b)[0];
  const when = first ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(first) : null;
  const one = times.length === 1;
  return `${one ? 'Something' : `${times.length} things`} you sent to Sovran Central from your phone${when ? ` (${one ? '' : 'the first '}on ${when})` : ''} arrived damaged. `
    + `Sovran Central couldn’t read ${one ? 'it' : 'them'}, so ${one ? 'it isn’t' : 'they aren’t'} in your Inbox or your Journal. `
    + `${one ? 'It' : 'Each'} may have been a note, a journal entry, a highlight, a Done tick or a chat you asked your AI to keep. If you remember what ${one ? 'it was' : 'they were'}, please do ${one ? 'it' : 'them'} again. `
    + 'You didn’t do anything wrong, and there’s nothing you need to change. '
    + 'If you see this message again, make a new phone link: in Settings › go Sovran, press A new link and scan it with your phone.';
}

// The items of one round that could not be opened: each is noted once (its receipt), and the Inbox gets one line
// for all of them. → true when a line was written.
function noteUnread(db, box, unread) {
  if (!unread.length) return false;
  db.exec('BEGIN IMMEDIATE');
  try {
    const fresh = unread.filter((n) => db.prepare('INSERT INTO phone_drop_receipts (box, note_id) VALUES (?, ?) ON CONFLICT DO NOTHING').run(box, String(n.id)).changes);
    if (fresh.length) createCapture(db, { body: unreadLine(fresh.map((n) => n.created_at)) });
    db.exec('COMMIT');
    return fresh.length > 0;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* SQLite may already have rolled back after a write failure. */ }
    throw err;
  }
}

// Collect what waits, then tell the drop box which items it can delete. Returns how many new notes came in.
export async function collect(db, { fetcher = fetch, onNew = () => {} } = {}) {
  if (!readBox(db)) return 0;
  await ensureSaver(db, fetcher);
  const box = readBox(db);
  if (!box) return 0;
  let total = 0;
  try {
    for (let round = 0; round < 10; round++) {
      let notes;
      try { ({ notes } = await call(fetcher, { action: 'take', box: box.box, pull: box.pull })); } catch (err) {
        const latest = readBox(db);
        if (err.status === 404 && latest?.box === box.box) {
          writeBox(db, { ...latest, problem: 'The drop box no longer knows this computer. Press “A new link” and scan it again.' });
        }
        throw err;
      }
      if (!notes?.length) break;

      const done = [];
      const unread = [];
      let saveFailed = false;
      for (const n of notes) {
        const note = await openIncomingNote(box, n.sealed);
        if (!note || typeof note !== 'object') { unread.push(n); continue; }
        try {
          if (keepIncomingNote(db, box.box, n.id, note)) total++;
          done.push(n.id);
        } catch {
          saveFailed = true;
        }
      }
      try {
        if (noteUnread(db, box.box, unread)) total++;
        done.push(...unread.map((n) => n.id));
      } catch {
        saveFailed = true;
      }
      if (done.length) await call(fetcher, { action: 'done', box: box.box, pull: box.pull, ids: done });
      if (saveFailed) throw fail(500, 'This computer couldn’t save some items. They’re still waiting in the drop box. Try checking again.');
      if (notes.length < 50) break;
    }
  } finally {
    if (total) onNew(total);
  }
  let latest = readBox(db);
  if (latest?.box !== box.box) return total;
  writeBox(db, { ...latest, problem: null, last_checked_at: now() });
  // My reports on Sovran Go: the shelf the phone reads (phone-shelf.js), after the phone's own marks are in.
  try {
    latest = readBox(db);
    if (latest.shelf_problem && Date.now() - new Date(latest.shelf_tried_at ?? 0).getTime() < 600_000) return total; // tried again every ten minutes
    const group = await ensurePhoneGroup(db);
    latest = readBox(db);
    const kept = await syncShelf(db, latest, (name, sealed) => call(fetcher, { action: 'shelf_put', box: latest.box, pull: latest.pull, name, sealed }), { force: shelfDue, group });
    shelfDue = false;
    if (kept && readBox(db)?.box === latest.box) writeBox(db, { ...readBox(db), ...kept, shelf_problem: null });
  } catch (err) { // an older drop box has no shelf yet, or no signal: the notes above are in all the same
    const still = readBox(db);
    if (still?.box === latest?.box) writeBox(db, { ...still, shelf_problem: err.message, shelf_tried_at: now() });
  }
  return total;
}

// About once a minute while the app runs and the module is on. onNew: tell the Inbox something came.
// now(): collect at once (Settings' "Check now"), with any problem thrown.
export function startPhoneDrop(db, { every = 60_000, fetcher = fetch, isOn, onNew = () => {} } = {}) {
  let busy = null;
  const run = () => {
    busy ??= collect(db, { fetcher, onNew }).finally(() => { busy = null; });
    return busy;
  };
  const tick = () => (isOn() && readBox(db) ? run().catch(() => 0) : Promise.resolve(0));
  const timer = every ? setInterval(tick, every) : null;
  timer?.unref?.();
  const first = every ? setTimeout(tick, 5000) : null;
  first?.unref?.();
  return { stop: () => { clearInterval(timer); clearTimeout(first); }, tick, now: run };
}
