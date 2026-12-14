// The words of a PDF or a picture, made into a note (D, 14 Dec 2026: "What would you like to do with the actual PDF,
// our actual picture?"). When a PDF or picture is added to a page, the page asks what to do with that one file: keep it
// and make a note of its words, make a note of its words only, or keep it only (public/file-choice.js). A kept picture
// also has a quiet "Lift the words" under it, for later.
//   - The words are read on this computer: on the Mac by macOS itself (PDFKit for a PDF's own text, Vision for a scan or
//     a picture, through scripts/read-text.js run by osascript). Nothing is installed, no AI is used and nothing leaves
//     the computer. Where nothing can read them (not a Mac), the page doesn't ask and just keeps the file, as before.
//   - The note is a normal note: named after the file, its first line says which file the words came from (with a link to
//     the original when it was kept), and a scan or picture says "check the words", since a few may come out wrong. A PDF
//     of more than one page gets a heading for each page. Dropped on a blank new note, the words fill that note instead
//     and it takes the file's name (D, 14 Dec 2026), so there is no second note.
//   - Highlights and comments go on the note; the original file stays as it was.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { createNote } from './notes.js';

const appDir = path.dirname(fileURLToPath(import.meta.url));
export const MAX_TEXT = 200_000;
export const MAX_READ_BYTES = 25 * 1024 * 1024;

const fail = (status, message) => Object.assign(new Error(message), { status });

// The command that reads a file's words, as a list ({file} is the file), or null where nothing can.
// WORDS_READER (or PAPERWORK_READER, the Documents page's stand-in) gives one in tests; WORDS_READER=off gives none.
export function wordsReader(env = process.env, platform = process.platform) {
  if (env.WORDS_READER === 'off') return null;
  if (env.WORDS_READER) return JSON.parse(env.WORDS_READER);
  if (env.PAPERWORK_READER) return JSON.parse(env.PAPERWORK_READER);
  if (platform === 'darwin') return ['osascript', '-l', 'JavaScript', path.join(appDir, 'scripts', 'read-text.js'), '{file}', '--pages'];
  return null;
}

// Which files can have their words read: a PDF, or a picture of a kind macOS reads.
const PICTURE = /^image\/(png|jpe?g|gif|webp|tiff|bmp|heic|heif)$/;
export const isPdf = (type, name = '') => type === 'application/pdf' || /\.pdf$/i.test(name);
export const isReadable = (type, name = '') => isPdf(type, name) || PICTURE.test(type ?? '');

// The ending the reader needs to know a PDF from a picture.
function endingOf(type, name) {
  if (isPdf(type, name)) return '.pdf';
  const own = path.extname(String(name ?? '')).toLowerCase();
  if (/^\.[a-z0-9]{1,5}$/.test(own)) return own;
  return `.${(type ?? '').split('/')[1]?.replace('jpeg', 'jpg') ?? 'png'}`;
}

// Runs the reader on one file. Resolves { pages: [text…], how: 'pdf-text' | 'ocr' | 'text' } or rejects with a sentence.
export function readWords(file, { command, timeoutMs = 180_000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!command) { reject(fail(409, 'This computer can’t read the words of a file.')); return; }
    const args = command.slice(1).map((a) => (a === '{file}' ? file : a));
    if (!command.includes('{file}')) args.push(file);
    let out = '';
    let err = '';
    let child;
    try { child = spawn(command[0], args, { stdio: ['ignore', 'pipe', 'pipe'] }); } catch { reject(fail(409, 'Nothing on this computer can read it.')); return; }
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.stdout.on('data', (chunk) => { if (out.length < MAX_TEXT * 2) out += chunk; });
    child.stderr.on('data', (chunk) => { err += chunk; });
    child.on('error', () => { clearTimeout(timer); reject(fail(409, 'Nothing on this computer can read it.')); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        const said = String(err).split('\n').map((l) => l.replace(/^.*?Error:\s*/, '').trim()).filter(Boolean).pop() ?? '';
        reject(fail(422, said ? `It could not be read: ${said.slice(0, 160)}` : 'It could not be read.'));
        return;
      }
      // The reader's first line says how it read the file (pdf-text or ocr).
      const [first, ...rest] = out.split('\n');
      const how = ['pdf-text', 'ocr'].includes(first.trim()) ? first.trim() : 'text';
      const all = (how === 'text' ? out : rest.join('\n')).replace(/\r/g, '').slice(0, MAX_TEXT);
      const pages = all.split('\f').map((p) => p.replace(/[ \t]+\n/g, '\n').trim());
      if (!pages.some(Boolean)) { reject(fail(422, 'No words could be found in it (a blank page, or a picture too unclear to read).')); return; }
      resolve({ pages, how });
    });
  });
}

// Words as Markdown that shows them as they are: nothing in them becomes a heading, list, link or bold by accident.
export function plain(text) {
  return String(text)
    .replace(/([\\`*_[\]<>{}|])/g, '\\$1')
    .replace(/^(\s{0,3})([#>+-]|\d+[.)])(?=\s|$)/gm, '$1\\$2')
    .replace(/\n{3,}/g, '\n\n');
}

const titleOf = (name) => String(name ?? '').replace(/\.[a-z0-9]{1,5}$/i, '').trim() || 'Words from a file';
const safeLink = (url) => (/^\/files\/[0-9a-f]{64}$/.test(url ?? '') || /^https:\/\/(drive|docs)\.google\.com\/[^\s()]*$/.test(url ?? '') ? url : null);

// The note's Markdown, from what was read.
export function noteBody({ name, pages, how, original = null, picture = false }) {
  const from = `Words from *${plain(name)}*`;
  const link = safeLink(original);
  const lines = [link ? `${from} · [Open the original](${link})` : from];
  if (how === 'ocr') lines.push('', `*Read from ${picture ? 'a picture' : 'a scan'}: check the words.*`);
  const many = pages.length > 1;
  pages.forEach((page, i) => {
    if (many) lines.push('', `## Page ${i + 1}`);
    lines.push('', page ? plain(page) : '*No words on this page.*');
  });
  return `${lines.join('\n')}\n`;
}

// Reads one file on disk and makes its note. Answers { note, how }. With make false no note is made: it answers
// { title, body, how }, for a blank new note that takes the words itself (D, 14 Dec 2026).
export async function wordsNote(db, file, { name, type, original = null, command, make = true }) {
  const { pages, how } = await readWords(file, { command });
  const title = titleOf(name);
  const body = noteBody({ name, pages, how, original, picture: !isPdf(type, name) });
  if (!make) return { title, body, how };
  const note = createNote(db, { title, body });
  return { note: { id: note.id, title: note.title }, how };
}

// A file sent to the server (the request itself): kept only while it is read, in data/reading, then removed.
export async function wordsNoteFromUpload(db, dataDir, stream, { name, type, original = null, command, make = true, maxBytes = MAX_READ_BYTES }) {
  if (!isReadable(type, name)) throw fail(415, 'Only the words of a PDF or a picture can be read.');
  const dir = path.join(dataDir, 'reading');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${randomUUID()}${endingOf(type, name)}`);
  let size = 0;
  const count = new Transform({
    transform(chunk, _enc, done) {
      size += chunk.length;
      if (size > maxBytes) done(fail(413, `A file can be at most ${Math.round(maxBytes / 1024 / 1024)} MB.`));
      else done(null, chunk);
    },
  });
  try {
    await pipeline(stream, count, fs.createWriteStream(file));
    if (!size) throw fail(400, 'The file is empty.');
    return await wordsNote(db, file, { name, type, original, command, make });
  } finally {
    fs.rmSync(file, { force: true });
  }
}

// A file already kept here (data/files/<sha256>): a picture's "Lift the words". Answers { note, how }.
export async function wordsNoteFromKept(db, dataDir, sha256, { command }) {
  const row = db.prepare('SELECT name, type FROM files WHERE sha256 = ? AND deleted_at IS NULL').get(sha256);
  const kept = path.join(dataDir, 'files', sha256);
  if (!row || !fs.existsSync(kept)) throw fail(404, 'No such file');
  if (!isReadable(row.type, row.name)) throw fail(415, 'Only the words of a PDF or a picture can be read.');
  const dir = path.join(dataDir, 'reading');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${randomUUID()}${endingOf(row.type, row.name)}`); // the reader needs the ending
  fs.copyFileSync(kept, file);
  try {
    return await wordsNote(db, file, { name: row.name, type: row.type, original: `/files/${sha256}`, command });
  } finally {
    fs.rmSync(file, { force: true });
  }
}
