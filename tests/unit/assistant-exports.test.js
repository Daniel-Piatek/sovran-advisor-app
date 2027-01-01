import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../../db.js';
import { createConversation, addAnswered } from '../../assistant.js';
import { exportSettings, setExportSettings, readChatExport, makeChatExport, writeChatExport, explicitlyRequestsDownloads } from '../../assistant-exports.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sovran-exports-'));
  const db = openDatabase(dir);
  t.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const chat = createConversation(db, dir);
  const { answerId } = addAnswered(db, chat.id, 'Export this', 'Here it is');
  const putSteps = (steps) => db.prepare('UPDATE chat_messages SET steps = ? WHERE id = ?').run(JSON.stringify(steps), answerId);
  return { dir, db, chat, answerId, putSteps };
}

test('existing exports can be downloaded only from their own chat folder and after a successful write', (t) => {
  const { dir, db, chat, answerId, putSteps } = setup(t);
  const folder = path.join(dir, chat.folder);
  const other = path.join(dir, 'other.txt');
  fs.writeFileSync(other, 'other data');
  fs.writeFileSync(path.join(folder, 'Work directions.txt'), 'original export');
  fs.writeFileSync(path.join(folder, 'unsafe.exe'), 'unsupported');
  fs.symlinkSync(dir, path.join(folder, 'linked-folder'), process.platform === 'win32' ? 'junction' : 'dir');
  putSteps([
    { file: 'Work directions.txt', state: 'done' },
    { file: 'Work directions.txt', state: 'failed' },
    { file: '../../other.txt', state: 'done' },
    { file: 'linked-folder/other.txt', state: 'done' },
    { file: 'unsafe.exe', state: 'done' },
  ]);
  assert.equal(readChatExport(db, dir, answerId, 0).bytes.toString(), 'original export');
  for (const index of [1, 2, 3, 4, 5]) assert.equal(readChatExport(db, dir, answerId, index), null);
  db.prepare("UPDATE conversations SET deleted_at = 'deleted' WHERE id = ?").run(chat.id);
  assert.equal(readChatExport(db, dir, answerId, 0), null);
});

test('direct saves require both opt-in and a current request and keep the attachment on failure', async (t) => {
  const { dir, db, answerId, putSteps } = setup(t);
  const downloads = path.join(dir, 'Downloads');
  fs.mkdirSync(downloads);
  const exported = {
    requestedDownloads: false,
    downloadsDirectory: () => downloads,
    recordExport: (artifact, bytes) => writeChatExport(dir, artifact, bytes),
    finishExport: (artifact) => putSteps([{ file: artifact.file, state: 'done', tool: 'export_chat_file', export: artifact }]),
  };
  const request = { name: 'Plan.md', format: 'md', content: '# Plan\n\nΓεια σου', to_downloads: true };
  const make = async () => JSON.parse(await makeChatExport(db, request, exported));
  assert.equal(exportSettings(db).enabled, false);
  assert.equal((await make()).saved_to_downloads, null);
  setExportSettings(db, true);
  assert.equal((await make()).saved_to_downloads, null);
  assert.deepEqual(fs.readdirSync(downloads), []);
  assert.equal(explicitlyRequestsDownloads('Please don’t put it in Downloads.'), false);
  exported.requestedDownloads = explicitlyRequestsDownloads('Put a copy of it in my Downloads folder');
  assert.equal((await make()).saved_to_downloads, 'Plan.md');
  assert.equal((await make()).saved_to_downloads, 'Plan (2).md');
  assert.equal(fs.readFileSync(path.join(downloads, 'Plan.md'), 'utf8'), request.content);

  exported.downloadsDirectory = () => path.join(dir, 'missing folder');
  const failed = await make();
  assert.equal(failed.saved_to_downloads, null);
  assert.match(failed.message, /Could not save to Downloads/);
  assert.equal(readChatExport(db, dir, answerId, 0).bytes.toString(), request.content);
});
