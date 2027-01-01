// Keep this chat saved (Sovran Go, part 2). A student's AI (Claude, through the Sovran Library's tool
// save_to_my_sovran_advisor) saves a chat in parts: the first with everything so far, then each new question and
// answer. Every part comes through the drop box, sealed for this computer alone (phone-drop.js), and is joined here
// into ONE Inbox item per chat: "You asked: …" and the answer, in order. A turn sent twice is kept once (by its
// number). An item you have edited, sorted or deleted is left as it is: what comes after starts a new item,
// "(continued)". chat_saves remembers which item belongs to which chat.
// The same chat is also a chat in Sovran Advisor (2026-11-23, D's wish): one chat there per saved chat, each turn added
// once, so it can be read and carried on in the app. Deleted there, what comes after starts a new chat.

import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createCapture, getCapture, reopenCapture, updateCapture } from './captures.js';
import { MAX_BODY_LENGTH } from './notes.js';
import { carryChatTags } from './tags.js';

export const MAX_CHAT_ITEM = 200_000; // one Inbox item; a longer chat goes on in a "(continued)" item
const MAX_TURN = 60_000;
const CHAT_ID = /^[a-z0-9]{12}$/;
const now = () => new Date().toISOString();
const clean = (text, max) => String(text ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);

// The item's words: the title, then each turn.
export function renderChat(title, turns) {
  const parts = turns.map((t) => [t.asked ? `**You asked:** ${t.asked}` : '', t.answer].filter(Boolean).join('\n\n'));
  return [title, ...parts].filter(Boolean).join('\n\n---\n\n');
}

function readTurns(note) {
  const out = [];
  for (const t of Array.isArray(note.turns) ? note.turns.slice(0, 200) : []) {
    const turn = { n: Number.isSafeInteger(t?.n) && t.n > 0 ? t.n : null, asked: clean(t?.asked, MAX_TURN), answer: clean(t?.answer, MAX_TURN) };
    if (turn.n !== null && (turn.asked || turn.answer)) out.push(turn);
  }
  return out;
}

// Which AI the student named (the tool's "assistant"), as the app names its AIs (public/ai-names.js).
export const aiOf = (assistant) => (/chat\s*gpt|openai|\bgpt/i.test(assistant) ? 'codex' : /claude/i.test(assistant) ? 'claude' : '');

// The turns not yet in the chat's Sovran Advisor chat, put there in order: "You asked" as the student's message, the
// answer as the AI's. A chat already carried on in the app starts afresh next time, told what was said (assistant.js),
// so its AI knows these turns too.
function addToAdvisor(db, chatId, title, assistant, turns, time) {
  const kept = db.prepare('SELECT * FROM chat_save_chats WHERE chat_id = ?').get(chatId);
  const done = new Set(kept ? JSON.parse(kept.turns) : []);
  const fresh = turns.filter((t) => !done.has(t.n)).sort((a, b) => a.n - b.n);
  if (!fresh.length) return;
  let conversation = kept && db.prepare('SELECT id, started FROM conversations WHERE id = ? AND deleted_at IS NULL').get(kept.conversation_id);
  if (!conversation) {
    const id = randomUUID();
    db.prepare(`INSERT INTO conversations (id, created_at, updated_at, origin, title, folder, session_id)
      VALUES (?, ?, ?, 'imported', ?, ?, ?)`).run(id, time, time, title.replace(/ \(continued\)$/, '').slice(0, 80), path.join('assistant', id), randomUUID());
    conversation = { id, started: 0 };
  } else if (conversation.started) {
    db.prepare('UPDATE conversations SET started = 0, session_id = ? WHERE id = ?').run(randomUUID(), conversation.id);
  }
  const ai = aiOf(assistant);
  const add = db.prepare(`INSERT INTO chat_messages (id, created_at, updated_at, origin, conversation_id, role, text, state, ai)
    VALUES (?, ?, ?, 'imported', ?, ?, ?, 'done', ?)`);
  for (const t of fresh) {
    if (t.asked) add.run(randomUUID(), time, time, conversation.id, 'user', t.asked, '');
    if (t.answer) add.run(randomUUID(), time, time, conversation.id, 'assistant', t.answer, ai);
    done.add(t.n);
  }
  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(time, conversation.id);
  db.prepare(`INSERT INTO chat_save_chats (chat_id, created_at, updated_at, conversation_id, turns) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (chat_id) DO UPDATE SET updated_at = excluded.updated_at, conversation_id = excluded.conversation_id, turns = excluded.turns`)
    .run(chatId, time, time, conversation.id, JSON.stringify([...done].sort((a, b) => a - b)));
}

// A part of a saved chat, as it was unsealed. Returns the Inbox item it is in now, or null when there was nothing to keep.
export function saveChatPart(db, note) {
  const chatId = String(note?.chat_id ?? '');
  const turns = readTurns(note ?? {});
  if (!CHAT_ID.test(chatId) || !turns.length) return null;
  const rows = db.prepare('SELECT * FROM chat_saves WHERE chat_id = ? AND deleted_at IS NULL ORDER BY created_at, rowid').all(chatId);
  const last = rows.at(-1);
  const title = clean(note.title, 120).replace(/\n+/g, ' ') || last?.title || 'A chat with my AI';
  const assistant = clean(note.assistant, 40).replace(/\n+/g, ' ') || last?.assistant || '';
  const time = now();

  db.exec('SAVEPOINT save_chat_part');
  try {
    let capture = null;
    if (last) { // still as we left it? then the new turns join it
      const open = db.prepare("SELECT id, body FROM captures WHERE id = ? AND deleted_at IS NULL AND state = 'waiting'").get(last.capture_id);
      if (open && open.body === last.rendered) {
        const byNumber = new Map(JSON.parse(last.turns).map((t) => [t.n, t]));
        for (const t of turns) byNumber.set(t.n, t);
        const all = [...byNumber.values()].sort((a, b) => a.n - b.n);
        const body = renderChat(last.title, all);
        if (body.length <= MAX_CHAT_ITEM) {
          db.prepare('UPDATE captures SET body = ?, updated_at = ? WHERE id = ?').run(body, time, open.id);
          db.prepare('UPDATE chat_saves SET turns = ?, rendered = ?, assistant = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(all), body, assistant, time, last.id);
          capture = open.id;
        }
      }
    }
    if (!capture) { // a new item; only what an earlier item of this chat does not already hold, word for word
      const had = new Map(rows.flatMap((r) => JSON.parse(r.turns)).map((t) => [t.n, t]));
      const fresh = turns.filter((t) => { const old = had.get(t.n); return !old || old.asked !== t.asked || old.answer !== t.answer; }).sort((a, b) => a.n - b.n);
      if (fresh.length) {
        const name = last ? `${last.title.replace(/ \(continued\)$/, '')} (continued)` : title;
        const body = renderChat(name, fresh).slice(0, MAX_CHAT_ITEM);
        capture = createCapture(db, { body, world: 'outer' }).id;
        db.prepare("UPDATE captures SET origin = 'captured' WHERE id = ?").run(capture);
        db.prepare(`INSERT INTO chat_saves (id, created_at, updated_at, chat_id, capture_id, title, assistant, turns, rendered)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(randomUUID(), time, time, chatId, capture, name, assistant, JSON.stringify(fresh), body);
      } else capture = last.capture_id; // all of it was saved before
    }
    addToAdvisor(db, chatId, title, assistant, turns, time);
    db.exec('RELEASE save_chat_part');
    return capture;
  } catch (err) {
    try { db.exec('ROLLBACK TO save_chat_part; RELEASE save_chat_part'); } catch { /* SQLite may already have rolled back. */ }
    throw err;
  }
}

// The Inbox button inside Sovran Advisor saves through the chosen reply. Its cursor follows the
// saved messages, so retrying or clicking an older reply leaves the card where it was.
export function saveAdvisorChat(db, conversationId, { message_id: messageId, reopen = false }) {
  const fail = (status, message) => Object.assign(new Error(message), { status });
  db.exec('BEGIN IMMEDIATE');
  try {
    const chat = db.prepare('SELECT title FROM conversations WHERE id = ? AND deleted_at IS NULL').get(conversationId);
    if (!chat) throw fail(404, 'There is no such chat.');
    const messages = db.prepare(`SELECT id, role, text, state FROM chat_messages
      WHERE conversation_id = ? AND deleted_at IS NULL ORDER BY created_at, rowid`).all(conversationId);
    const last = messages.findIndex((message) => message.id === messageId && message.role === 'assistant'
      && message.state !== 'answering' && message.text.trim());
    if (last < 0) throw fail(404, 'There is no finished reply to save here.');

    const saved = db.prepare('SELECT capture_id, last_message_id FROM advisor_inbox_saves WHERE conversation_id = ?').get(conversationId);
    let capture = saved ? getCapture(db, saved.capture_id, { deleted: true }) : null;
    const through = saved ? messages.findIndex((message) => message.id === saved.last_message_id) : -1;
    const inactive = capture && (capture.deleted_at ? 'trash' : capture.state !== 'waiting' ? capture.state : '');
    if (inactive && !reopen) {
      db.exec('COMMIT');
      return { status: inactive, capture_id: capture.id, sorted_into: capture.sorted_into, sorted_id: capture.sorted_id };
    }

    const fresh = messages.slice(through + 1, last + 1).filter((message) => message.text.trim());
    const words = fresh.map((message) => `**${message.role === 'user' ? 'You' : 'Sovran Advisor'}**\n\n${message.text}`);
    const heading = `${chat.title || 'Sovran Advisor chat'}\n\n[Open chat in Sovran Advisor](/assistant/${conversationId})`;
    const body = [capture ? capture.body : heading, ...words].filter(Boolean).join('\n\n');
    if (words.length && body.length > MAX_BODY_LENGTH) throw fail(400, 'This chat is too long to add to one Inbox card.');

    let status = 'already_saved';
    if (!capture) {
      capture = createCapture(db, { body });
      db.prepare('INSERT INTO advisor_inbox_saves (conversation_id, capture_id, last_message_id) VALUES (?, ?, ?)')
        .run(conversationId, capture.id, messageId);
      status = 'saved';
    } else {
      if (inactive) capture = reopenCapture(db, capture.id);
      if (words.length) {
        capture = updateCapture(db, capture.id, { body });
        db.prepare('UPDATE advisor_inbox_saves SET last_message_id = ? WHERE conversation_id = ?').run(messageId, conversationId);
      }
      if (inactive || words.length) status = 'updated';
    }

    if (status !== 'already_saved') carryChatTags(db, conversationId, 'capture', capture.id);
    db.exec('COMMIT');
    return { status, capture_id: capture.id, snoozed: Boolean(capture.snoozed_until && capture.snoozed_until > now()) };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
