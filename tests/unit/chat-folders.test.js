// Folders for Sovran Advisor chats (chat-folders.js, schema 84): make, nest (three levels at most), move, order,
// delete (what it held moves up one level) and Undo; and an older database gains the column with its chats kept.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase, SCHEMA_VERSION } from '../../db.js';
import { createConversation, getConversation, listConversations } from '../../assistant.js';
import {
  createChatFolder, deleteChatFolder, folderForNewChat, listChatFolders, moveChat, orderChatFolders, restoreChatFolder, updateChatFolder,
} from '../../chat-folders.js';

const temp = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-folders-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };

test('folders nest at most three levels deep and never inside themselves', (t) => {
  const dir = temp(t);
  const db = openDatabase(dir);
  const clients = createChatFolder(db, { name: '  Clients ' });
  assert.equal(clients.name, 'Clients');
  const year = createChatFolder(db, { name: '2026', parent_id: clients.id });
  const one = createChatFolder(db, { name: 'One client', parent_id: year.id });
  assert.match(createChatFolder(db, { name: 'Too deep', parent_id: one.id }).error, /3 levels/);
  assert.match(createChatFolder(db, { name: '' }).error, /1 to 60/);
  assert.equal(createChatFolder(db, { name: 'x', parent_id: '00000000-0000-0000-0000-000000000000' }), null);
  assert.match(updateChatFolder(db, clients.id, { parent_id: one.id }).error, /inside itself/);
  const loose = createChatFolder(db, { name: 'Loose' });
  assert.equal(updateChatFolder(db, year.id, { parent_id: loose.id }).parent_id, loose.id); // two levels under a top folder: fits
  assert.match(updateChatFolder(db, clients.id, { parent_id: one.id }).error, /3 levels/);
  assert.equal(updateChatFolder(db, clients.id, { parent_id: loose.id }).parent_id, loose.id);
  assert.equal(updateChatFolder(db, clients.id, { name: 'People' }).name, 'People');
});

test('a chat moves between folders, starts in one, and a deleted folder hands what it held up one level; Undo puts it back', (t) => {
  const dir = temp(t);
  const db = openDatabase(dir);
  const top = createChatFolder(db, { name: 'Clients' });
  const inner = createChatFolder(db, { name: '2026', parent_id: top.id });
  const sub = createChatFolder(db, { name: 'March', parent_id: inner.id });
  const chat = createConversation(db, dir, { chatFolderId: folderForNewChat(db, inner.id) });
  assert.equal(chat.chat_folder_id, inner.id);
  assert.equal(folderForNewChat(db, 'nope'), null);
  const other = createConversation(db, dir);
  assert.equal(other.chat_folder_id, null);
  assert.deepEqual(moveChat(db, other.id, top.id), { id: other.id, chat_folder_id: top.id });
  assert.equal(moveChat(db, other.id, '00000000-0000-0000-0000-000000000000'), null);
  assert.equal(moveChat(db, '00000000-0000-0000-0000-000000000000', null), undefined);
  assert.equal(listChatFolders(db).find((f) => f.id === top.id).chats, 1);

  deleteChatFolder(db, inner.id);
  assert.equal(getConversation(db, chat.id).chat_folder_id, top.id);
  assert.equal(listChatFolders(db).find((f) => f.id === sub.id).parent_id, top.id);
  assert.equal(listChatFolders(db).some((f) => f.id === inner.id), false);
  assert.equal(listConversations(db).length, 2); // no chat deleted

  restoreChatFolder(db, inner.id);
  assert.equal(getConversation(db, chat.id).chat_folder_id, inner.id);
  assert.equal(listChatFolders(db).find((f) => f.id === sub.id).parent_id, inner.id);
  assert.equal(getConversation(db, other.id).chat_folder_id, top.id); // it was never in the deleted folder
});

test('folders side by side keep your own order', (t) => {
  const db = openDatabase(temp(t));
  const a = createChatFolder(db, { name: 'A' });
  const b = createChatFolder(db, { name: 'B' });
  const c = createChatFolder(db, { name: 'C' });
  orderChatFolders(db, [c.id, a.id, b.id]);
  assert.deepEqual(listChatFolders(db).map((f) => f.name), ['C', 'A', 'B']);
  const inside = createChatFolder(db, { name: 'In', parent_id: a.id });
  assert.match(orderChatFolders(db, [inside.id, b.id]).error, /side by side/);
});

test('an older database gains chat folders, its chats kept and in no folder', (t) => {
  const dir = temp(t);
  const db = openDatabase(dir);
  const chat = createConversation(db, dir);
  db.close();
  // Back to 83: no chat_folders, no chat_folder_id.
  const raw = new DatabaseSync(path.join(dir, 'app.db'));
  raw.exec('DROP TABLE chat_folders');
  raw.exec('ALTER TABLE conversations DROP COLUMN chat_folder_id');
  raw.exec('PRAGMA user_version = 83');
  raw.close();
  const again = openDatabase(dir);
  assert.equal(again.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
  assert.equal(getConversation(again, chat.id).chat_folder_id, null);
  assert.ok(createChatFolder(again, { name: 'Works' }).id);
});

test('a folder links to people, companies, notes and My Life items, and each page lists the folders linked to it', async (t) => {
  const dir = temp(t);
  const db = openDatabase(dir);
  const { linkChatFolder, unlinkChatFolder, foldersLinkedTo, linkTargets } = await import('../../chat-folders.js');
  const time = new Date().toISOString();
  db.prepare("INSERT INTO people (id, created_at, updated_at, name) VALUES ('p1', ?, ?, 'Ana Example')").run(time, time);
  db.prepare("INSERT INTO notes (id, created_at, updated_at, title, body) VALUES ('n1', ?, ?, 'Ana 100% notes', '')").run(time, time);
  const folder = createChatFolder(db, { name: 'Ana' });
  const inner = createChatFolder(db, { name: 'Readings', parent_id: folder.id });
  const chat = createConversation(db, dir, { chatFolderId: folder.id });
  assert.deepEqual(linkTargets(db, 'ana').map((x) => x.kind), ['person', 'note']);
  assert.deepEqual(linkTargets(db, '100%').map((x) => x.ref_id), ['n1']);
  assert.match(linkChatFolder(db, folder.id, 'person', 'nobody').error, /Choose/);
  linkChatFolder(db, folder.id, 'person', 'p1');
  const links = linkChatFolder(db, folder.id, 'person', 'p1'); // twice: still one link
  assert.equal(links.length, 1);
  assert.equal(links[0].path, '/people/p1');
  assert.equal(listChatFolders(db).find((f) => f.id === folder.id).links[0].name, 'Ana Example');
  const linked = foldersLinkedTo(db, 'person', 'p1');
  assert.equal(linked.length, 1);
  assert.equal(linked[0].chats[0].id, chat.id);
  assert.equal(linked[0].folders[0].id, inner.id);
  assert.deepEqual(unlinkChatFolder(db, folder.id, links[0].id), []);
  assert.deepEqual(foldersLinkedTo(db, 'person', 'p1'), []);
});

test('one chat links to a page too, and the page lists it with the folder it is in', async (t) => {
  const dir = temp(t);
  const db = openDatabase(dir);
  const { linkTo, unlinkFrom, linksOf, chatsLinkedTo } = await import('../../chat-folders.js');
  const time = new Date().toISOString();
  db.prepare("INSERT INTO companies (id, created_at, updated_at, name) VALUES ('c1', ?, ?, 'Nordlicht Studio')").run(time, time);
  const folder = createChatFolder(db, { name: 'Business' });
  const chat = createConversation(db, dir, { chatFolderId: folder.id });
  assert.equal(linkTo(db, 'chat', '00000000-0000-0000-0000-000000000000', 'company', 'c1'), null);
  const links = linkTo(db, 'chat', chat.id, 'company', 'c1');
  assert.equal(links[0].path, '/companies/c1');
  assert.deepEqual(chatsLinkedTo(db, 'company', 'c1').map((c) => [c.id, c.path]), [[chat.id, 'Business']]);
  assert.deepEqual(unlinkFrom(db, 'chat', chat.id, links[0].id), []);
  assert.deepEqual(linksOf(db, 'chat', chat.id), []);
  assert.deepEqual(chatsLinkedTo(db, 'company', 'c1'), []);
});

test('a folder’s link covers the chats of the folders inside it too', async (t) => {
  const dir = temp(t);
  const db = openDatabase(dir);
  const { linkChatFolder, foldersLinkedTo } = await import('../../chat-folders.js');
  const time = new Date().toISOString();
  db.prepare("INSERT INTO people (id, created_at, updated_at, name) VALUES ('p1', ?, ?, 'Ana Example')").run(time, time);
  const top = createChatFolder(db, { name: 'Ana' });
  const mid = createChatFolder(db, { name: 'Readings', parent_id: top.id });
  const low = createChatFolder(db, { name: '2026', parent_id: mid.id });
  const deep = createConversation(db, dir, { chatFolderId: low.id });
  linkChatFolder(db, top.id, 'person', 'p1');
  const [linked] = foldersLinkedTo(db, 'person', 'p1');
  assert.equal(linked.folders[0].folders[0].chats[0].id, deep.id);
  linkChatFolder(db, low.id, 'person', 'p1'); // inside a linked folder: not listed a second time
  assert.equal(foldersLinkedTo(db, 'person', 'p1').length, 1);
});
