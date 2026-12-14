// Tell Daniel (module tell, 2026-11-19, the owner's wish): a student lets Daniel know about something, from where it
// happened. On an Assistant answer, a note, a journal entry, a report passage, or the app itself (Help), they pick one of
// "Something isn't working" (broken), "Something seems off here" (off), "I have a question about this" (question) or
// "Other", say why, and see exactly what goes with it before sending: the question and answer and the library pieces
// used, or the passage, or the note's words, and always this app's version. It goes to the Sovran cloud with the
// student's Sovran Library key (cloud/tell-daniel.sql, through the group-feed web function) and waits there for Daniel's
// Student reports page in APP Daniel, with a status: New, Needs digging, Dealt with. Nothing is kept on this computer.
//
// The guide's part (APP Daniel, with the guide key): listTells, markTell, and the daily "new student reports" note.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { moduleOn } from './modules.js';
import { askCloud } from './group-feed.js';

export const KINDS = { broken: 'Something isn’t working', off: 'Something seems off here', question: 'I have a question about this', other: 'Other' };
export const PLACES = ['assistant', 'note', 'journal', 'report', 'group', 'app'];
export const STATUSES = { new: 'New', digging: 'Needs digging', done: 'Dealt with' };
const MAX_CONTEXT = 50_000; // characters of JSON; the cloud takes up to 60,000
const fail = (status, message, code) => Object.assign(new Error(message), { status, code });
export const tellOn = (db) => moduleOn(db, 'tell');

// This app's version, said with every report: the package's version and the commit it runs, and the computer's kind.
const HERE = path.dirname(fileURLToPath(import.meta.url));
let version = null;
export function appVersion() {
  if (version) return version;
  let pkg = '';
  let commit = '';
  try { pkg = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')).version ?? ''; } catch { /* none */ }
  try {
    const head = fs.readFileSync(path.join(HERE, '.git', 'HEAD'), 'utf8').trim();
    const ref = head.startsWith('ref: ') ? head.slice(5) : null;
    let sha = ref ? '' : head;
    if (ref) {
      try { sha = fs.readFileSync(path.join(HERE, '.git', ...ref.split('/')), 'utf8').trim(); } catch {
        const packed = fs.readFileSync(path.join(HERE, '.git', 'packed-refs'), 'utf8').split('\n').find((line) => line.endsWith(` ${ref}`));
        sha = packed?.split(' ')[0] ?? '';
      }
    }
    commit = /^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 7) : '';
  } catch { /* not a git copy */ }
  version = `${[pkg, commit ? `(${commit})` : ''].filter(Boolean).join(' ') || 'unknown version'} · ${{ darwin: 'Mac', win32: 'Windows', linux: 'Linux' }[process.platform] ?? process.platform}`;
  return version;
}

// Only plain words, numbers and lists of them go with a report, and not too much of them.
function cleanContext(value, depth = 0) {
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value ?? null;
  if (typeof value === 'string') return value.slice(0, 20_000);
  if (depth > 3) return null;
  if (Array.isArray(value)) return value.slice(0, 30).map((v) => cleanContext(v, depth + 1));
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 30).map(([k, v]) => [String(k).slice(0, 40), cleanContext(v, depth + 1)]));
  return null;
}

// A student's report. input: { kind, why, place, context }
// Since 2026-12-14 (the owner's wish: "make it as simple as possible for them to send that") the kind is optional: a
// report with none is "Something seems off here", and Claude sorts it.
export async function tellDaniel(db, input) {
  const kind = input?.kind == null || input.kind === '' ? 'off' : Object.hasOwn(KINDS, input.kind) ? input.kind : null;
  if (!kind) throw fail(400, 'Pick what kind of thing this is.');
  const why = typeof input?.why === 'string' ? input.why.replace(/\r\n/g, '\n').trim() : '';
  if (why.length > 4000) throw fail(400, 'Say it in at most 4,000 characters.');
  if (kind === 'other' && !why) throw fail(400, 'Tell Daniel what it’s about.');
  const place = PLACES.includes(input?.place) ? input.place : 'app';
  const context = cleanContext(input?.context && typeof input.context === 'object' && !Array.isArray(input.context) ? input.context : {}, 0) ?? {};
  if (JSON.stringify(context).length > MAX_CONTEXT) throw fail(413, 'That is too much to send at once. Select a smaller part and try again.');
  try {
    return await askCloud(db, { action: 'tell', kind, why, place, context, version: appVersion() });
  } catch (err) {
    if (err.code === 'nolibrary') throw fail(409, 'Tell Daniel needs your Sovran Library key. Add it in Settings › Sovran Library.', 'nolibrary');
    throw err;
  }
}

// ---- Replies (2026-11-24, the owner's wish) ----
// Each report is a small conversation: Daniel replies from APP Daniel, the student reads it on their own page of what
// they told Daniel (and answers back there). Until the Sovran cloud has replies (cloud/tell-daniel.sql of 2026-11-24),
// asking says so plainly instead of failing.
const NOT_YET = 'Replies aren’t switched on in the Sovran cloud yet. Daniel is on it.';
async function ask(db, body) {
  try { return await askCloud(db, body); } catch (err) {
    if (err.status === 400 && /unknown action/i.test(err.message)) throw fail(503, NOT_YET, 'notyet');
    if (err.code === 'nolibrary') throw fail(409, 'This needs your Sovran Library key. Add it in Settings › Sovran Library.', 'nolibrary');
    throw err;
  }
}
const cleanBody = (body) => {
  const text = typeof body === 'string' ? body.replace(/\r\n/g, '\n').trim() : '';
  if (!text) throw fail(400, 'Write something first.');
  if (text.length > 4000) throw fail(400, 'Say it in at most 4,000 characters.');
  return text;
};
const reportId = (id) => {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n <= 0) throw fail(404, 'There is no such report.');
  return n;
};
// A reply on a report: Daniel's (with the guide key) on any one, the student's on their own.
export const replyOnTell = async (db, id, input) => ask(db, { action: 'tell_reply', id: reportId(id), body: cleanBody(input?.body) });
// The student's own reports, newest first, each with its conversation: { reports: [...] }.
// No key yet, or a cloud without replies yet, is not an error here: the list is empty, with a note saying why.
export async function myTells(db) {
  let answer;
  try { answer = await ask(db, { action: 'tell_mine' }); } catch (err) {
    if (err.code === 'nolibrary' || err.code === 'notyet') return { reports: [], note: err.message };
    throw err;
  }
  return { reports: Array.isArray(answer.reports) ? answer.reports : [] };
}
// How many of Daniel's replies are still unread, for the red number on Help. Never fails: no key, a cloud without replies
// yet, or no internet all count as none, so the sidebar asks quietly.
export async function unreadTells(db) {
  try {
    const { reports } = await myTells(db);
    return { unread: reports.reduce((n, r) => n + (Array.isArray(r.messages) ? r.messages : []).filter((m) => m.from_daniel && !m.read_at).length, 0) };
  } catch { return { unread: 0 }; }
}
// The student opened Daniel's replies on one.
export const seenTell = async (db, id) => ask(db, { action: 'tell_seen', id: reportId(id) });
// Daniel asks his Claude about a report; the hourly Tell Daniel check answers it into the report.
export async function askClaude(db, id, input) {
  const question = typeof input?.question === 'string' ? input.question.trim() : '';
  if (question.length > 4000) throw fail(400, 'Say it in at most 4,000 characters.');
  return ask(db, { action: 'tell_ask', id: reportId(id), question: question || 'Please look into this report.' });
}

// ---- The guide's part (APP Daniel) ----
export async function listTells(db, { status = null, before = null } = {}) {
  const answer = await askCloud(db, { action: 'tells', status: Object.hasOwn(STATUSES, status) ? status : null, before: Number(before) > 0 ? Number(before) : null });
  return { reports: answer.reports ?? [], counts: answer.counts ?? { new: 0, digging: 0, done: 0 } };
}
export async function markTell(db, id, input) {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n <= 0) throw fail(404, 'There is no such report.');
  if (!Object.hasOwn(STATUSES, input?.status)) throw fail(400, 'Pick New, Needs digging or Dealt with.');
  const note = typeof input?.note === 'string' ? input.note.trim().slice(0, 4000) : '';
  return askCloud(db, { action: 'tell_status', id: n, status: input.status, note: note || null });
}

// ---- The student reports desk (2026-12-14, the owner's wish, cloud/tell-desk.sql): APP Daniel only ----
// Everything at once: what needs Daniel, the fixes waiting for his yes, the problems, the helpers and their switches.
export const deskTells = async (db) => askCloud(db, { action: 'tell_desk' });
// Send the reply (Claude's draft, changed or not): it reaches the student and the report is dealt with.
export const sendTell = async (db, id, input) => askCloud(db, { action: 'tell_send', id: reportId(id), body: cleanBody(input?.body) });
// Keep a report for Sunday, or bring it back.
export const laterTell = async (db, id, input) => askCloud(db, { action: 'tell_later', id: reportId(id), later: input?.later !== false });
// Yes, or not now, to a fix waiting on a problem.
export async function approveFix(db, problem, input) {
  const n = Number(problem);
  if (!Number.isSafeInteger(n) || n <= 0) throw fail(404, 'There is no such problem.');
  const words = typeof input?.words === 'string' ? input.words.trim().slice(0, 600) : '';
  return askCloud(db, { action: 'tell_approve', problem: n, yes: input?.yes === true, words: words || null });
}
// Switch a helper (the hourly check, "Got it", urgent alerts, the Sunday summary) on or off.
export const HELPERS = ['check', 'got_it', 'urgent', 'summary'];
export async function switchHelper(db, name, input) {
  if (!HELPERS.includes(name)) throw fail(404, 'There is no such helper.');
  if (typeof input?.on !== 'boolean') throw fail(400, 'Say on or off.');
  return askCloud(db, { action: 'tell_switch', name, on: input.on });
}

// Once a day, while new reports wait, a line in the guide's Inbox: "3 new student reports". addToInbox(text) is the
// app's own (captures.js createCapture); the day it last said so is kept in settings tell.noted_day.
const NOTED = 'tell.noted_day';
const localDay = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export async function noteNewTells(db, addToInbox, { today = localDay() } = {}) {
  if (!tellOn(db)) return null;
  const row = db.prepare('SELECT value FROM settings WHERE key = ? AND deleted_at IS NULL').get(NOTED);
  if (row?.value === today) return null;
  let counts;
  try { ({ counts } = await listTells(db, { status: 'new' })); } catch { return null; } // no guide key yet, or offline: next time
  if (!counts.new) return null;
  const text = `${counts.new === 1 ? '1 new student report' : `${counts.new} new student reports`} from Tell Daniel. Open Group Circle › Reports to read them.`;
  addToInbox(text);
  const time = new Date().toISOString();
  db.prepare(`INSERT INTO settings (id, created_at, updated_at, key, value) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted_at = NULL`)
    .run(randomUUID(), time, time, NOTED, today);
  return text;
}
