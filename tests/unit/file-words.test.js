import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../../db.js';
import { storeBuffer } from '../../files.js';
import { wordsReader, isReadable, noteBody, plain, wordsNoteFromUpload, wordsNoteFromKept } from '../../file-words.js';

const fakeReader = fileURLToPath(new URL('../fake-reader.js', import.meta.url));
const command = [process.execPath, fakeReader];

function setUp(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'file-words-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  return { dataDir, db: openDatabase(dataDir) };
}

test('only a Mac (or a stand-in) can read words; elsewhere the page does not ask', () => {
  assert.equal(wordsReader({}, 'linux'), null);
  assert.equal(wordsReader({}, 'win32'), null);
  assert.equal(wordsReader({}, 'darwin')[0], 'osascript');
  assert.deepEqual(wordsReader({ WORDS_READER: JSON.stringify(command) }, 'linux'), command);
});

test('PDFs and pictures can be read; other files cannot', () => {
  assert.equal(isReadable('application/pdf', 'a.pdf'), true);
  assert.equal(isReadable('', 'scan.PDF'), true);
  assert.equal(isReadable('image/jpeg', 'board.jpg'), true);
  assert.equal(isReadable('image/svg+xml', 'logo.svg'), false);
  assert.equal(isReadable('text/plain', 'a.txt'), false);
});

test('the words are shown as they are: nothing becomes a heading, list or link by accident', () => {
  assert.equal(plain('# Not a heading\n- not a list\n[not](a link) *star*'), '\\# Not a heading\n\\- not a list\n\\[not\\](a link) \\*star\\*');
});

test('the note says where the words came from, links the original, and a page each gets a heading', () => {
  const body = noteBody({ name: 'Reading notes.pdf', pages: ['One', 'Two'], how: 'pdf-text', original: `/files/${'a'.repeat(64)}` });
  assert.match(body, /^Words from \*Reading notes\.pdf\* · \[Open the original\]\(\/files\/a{64}\)/);
  assert.match(body, /## Page 1\n\nOne\n\n## Page 2\n\nTwo/);
  assert.doesNotMatch(body, /check the words/);
  const pic = noteBody({ name: 'Board.jpg', pages: ['Notice'], how: 'ocr', picture: true });
  assert.match(pic, /^Words from \*Board\.jpg\*\n\n\*Read from a picture: check the words\.\*\n\nNotice\n$/);
  assert.doesNotMatch(pic, /## Page/);
  const scan = noteBody({ name: 'Scan.pdf', pages: ['x'], how: 'ocr', original: 'javascript:alert(1)' });
  assert.match(scan, /Read from a scan: check the words/);
  assert.doesNotMatch(scan, /Open the original/); // only a kept file or a Drive address is linked
});

test('a file sent to be read becomes a note, and the file itself is not kept', async (t) => {
  const { db, dataDir } = setUp(t);
  const out = await wordsNoteFromUpload(db, dataDir, Readable.from([Buffer.from('Page one words\fPage two words')]), { name: 'Reading notes.pdf', type: 'application/pdf', command });
  assert.equal(out.how, 'pdf-text');
  const note = db.prepare('SELECT title, body FROM notes WHERE id = ?').get(out.note.id);
  assert.equal(note.title, 'Reading notes');
  assert.match(note.body, /## Page 2\n\nPage two words/);
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'reading')), []); // read, then removed
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM files').get().n, 0);
});

test('a file that cannot be read says why and makes no note', async (t) => {
  const { db, dataDir } = setUp(t);
  await assert.rejects(wordsNoteFromUpload(db, dataDir, Readable.from([Buffer.from('UNREADABLE')]), { name: 'blur.png', type: 'image/png', command }), /could not be read/);
  await assert.rejects(wordsNoteFromUpload(db, dataDir, Readable.from([Buffer.from('x')]), { name: 'a.txt', type: 'text/plain', command }), /PDF or a picture/);
  await assert.rejects(wordsNoteFromUpload(db, dataDir, Readable.from([Buffer.from('x')]), { name: 'a.pdf', type: 'application/pdf', command: null }), /can’t read/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM notes WHERE deleted_at IS NULL').get().n, 0);
});

test('Lift the words reads a picture already kept and links back to it', async (t) => {
  const { db, dataDir } = setUp(t);
  const file = storeBuffer(db, dataDir, Buffer.from('Notice the story'), { name: 'Group call board.jpg', type: 'image/jpeg' });
  const out = await wordsNoteFromKept(db, dataDir, file.sha256, { command });
  const note = db.prepare('SELECT title, body FROM notes WHERE id = ?').get(out.note.id);
  assert.equal(note.title, 'Group call board');
  assert.match(note.body, new RegExp(`Open the original\\]\\(/files/${file.sha256}\\)`));
  assert.match(note.body, /Read from a picture: check the words/);
  await assert.rejects(wordsNoteFromKept(db, dataDir, 'f'.repeat(64), { command }), /No such file/);
});
