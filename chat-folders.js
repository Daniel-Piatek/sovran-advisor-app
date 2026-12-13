// Folders for Sovran Advisor chats (schema 84; D, 13 Dec 2026: "create and manage a set of folders and be able to move
// chats around between folders"). Your own folders: a folder holds chats and other folders, at most MAX_DEPTH levels
// deep, in your own order among its sisters. A chat is in one folder at a time, or in none. Deleting a folder deletes
// nothing in it: its chats and folders move up one level, into the folder it was in (or out to the top).

import { randomUUID } from 'node:crypto';

export const MAX_DEPTH = 3; // Clients › 2026 › one client
export const MAX_NAME = 60;
const now = () => new Date().toISOString();
const COLUMNS = 'id, name, parent_id, position, created_at, updated_at';

const live = (db, id) => (id ? db.prepare(`SELECT ${COLUMNS} FROM chat_folders WHERE id = ? AND deleted_at IS NULL`).get(id) ?? null : null);
const children = (db, id) => db.prepare('SELECT id FROM chat_folders WHERE parent_id IS ? AND deleted_at IS NULL').all(id).map((r) => r.id);

// How deep a folder sits: 1 at the top.
function level(db, id) {
  let n = 0;
  for (let f = live(db, id); f; f = live(db, f.parent_id)) n += 1;
  return n;
}

// How many levels a folder and everything under it take: 1 for a folder with no folders in it.
function height(db, id) {
  return 1 + Math.max(0, ...children(db, id).map((c) => height(db, c)));
}

// True when `id` is `ancestor` or sits somewhere inside it.
function inside(db, id, ancestor) {
  for (let f = live(db, id); f; f = live(db, f.parent_id)) if (f.id === ancestor) return true;
  return false;
}

const cleanName = (name) => (typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '');
const nextPosition = (db, parentId) => (db.prepare('SELECT max(position) AS p FROM chat_folders WHERE parent_id IS ? AND deleted_at IS NULL').get(parentId).p ?? -1) + 1;

// Every folder, with how many chats are in it (not counting its folders) and what it is linked to, in order: by
// parent, then your own order.
export function listChatFolders(db) {
  return db.prepare(`SELECT ${COLUMNS.split(', ').map((c) => `f.${c}`).join(', ')},
    (SELECT count(*) FROM conversations c WHERE c.chat_folder_id = f.id AND c.deleted_at IS NULL) AS chats
    FROM chat_folders f WHERE f.deleted_at IS NULL ORDER BY f.position, f.created_at`).all()
    .map((f) => ({ ...f, links: linksOf(db, 'folder', f.id) }));
}

// ---- Links to a page (D, 14 Dec 2026): a folder linked to a person, company, note or My Life item ----
export const LINK_KINDS = ['note', 'person', 'company', 'life'];
const PAGE = {
  note: { table: 'notes', name: "CASE WHEN trim(title) = '' THEN 'Untitled' ELSE title END", path: '/notes/' },
  person: { table: 'people', name: 'name', path: '/people/' },
  company: { table: 'companies', name: 'name', path: '/companies/' },
  life: { table: 'life_items', name: 'title', path: '/life/' },
};
// The page's name and address, or null when it is not there (or deleted).
function pageOf(db, kind, id) {
  const page = PAGE[kind];
  if (!page) return null;
  const row = db.prepare(`SELECT id, ${page.name} AS name${kind === 'life' ? ', kind AS life_kind' : ''} FROM ${page.table} WHERE id = ? AND deleted_at IS NULL`).get(id);
  return row ? { kind, ref_id: row.id, name: row.name, path: `${page.path}${row.id}`, ...(row.life_kind ? { life_kind: row.life_kind } : {}) } : null;
}
// Who holds links: a folder (chat_folder_links) or one chat (chat_links).
const OWNERS = {
  folder: { table: 'chat_folder_links', column: 'folder_id', there: (db, id) => Boolean(live(db, id)) },
  chat: { table: 'chat_links', column: 'conversation_id', there: (db, id) => Boolean(db.prepare('SELECT 1 FROM conversations WHERE id = ? AND deleted_at IS NULL').get(id)) },
};
export function linksOf(db, owner, id) {
  const { table, column } = OWNERS[owner];
  return db.prepare(`SELECT id, to_kind, to_id FROM ${table} WHERE ${column} = ? AND deleted_at IS NULL ORDER BY created_at`).all(id)
    .map((l) => { const page = pageOf(db, l.to_kind, l.to_id); return page ? { id: l.id, ...page } : null; }).filter(Boolean);
}

// Link a folder or a chat to a page. Linking it again to the same page keeps the one link.
export function linkTo(db, owner, ownerId, kind, id) {
  const { table, column, there } = OWNERS[owner];
  if (!there(db, ownerId)) return null;
  if (!LINK_KINDS.includes(kind) || typeof id !== 'string' || !pageOf(db, kind, id)) return { error: 'Choose a person, company, note or My Life item.' };
  if (!db.prepare(`SELECT id FROM ${table} WHERE ${column} = ? AND to_kind = ? AND to_id = ? AND deleted_at IS NULL`).get(ownerId, kind, id)) {
    const time = now();
    db.prepare(`INSERT INTO ${table} (id, created_at, updated_at, ${column}, to_kind, to_id) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(randomUUID(), time, time, ownerId, kind, id);
  }
  return linksOf(db, owner, ownerId);
}

export function unlinkFrom(db, owner, ownerId, linkId) {
  const { table, column } = OWNERS[owner];
  if (!db.prepare(`SELECT id FROM ${table} WHERE id = ? AND ${column} = ? AND deleted_at IS NULL`).get(linkId, ownerId)) return null;
  const time = now();
  db.prepare(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(time, time, linkId);
  return linksOf(db, owner, ownerId);
}

export const linkChatFolder = (db, folderId, kind, id) => linkTo(db, 'folder', folderId, kind, id);
export const unlinkChatFolder = (db, folderId, linkId) => unlinkFrom(db, 'folder', folderId, linkId);

// The folders linked to one page, each with its place ("Clients › 2026"), its chats (newest first) and the folders
// inside it with theirs; for the page's Advisor chats section. A chat's own link never links its folder.
export function foldersLinkedTo(db, kind, id) {
  const all = listChatFolders(db);
  const byId = new Map(all.map((f) => [f.id, f]));
  const pathOf = (f) => { const names = []; for (let x = f; x; x = byId.get(x.parent_id)) names.unshift(x.name); return names.join(' › '); };
  const chatsIn = (fid) => db.prepare('SELECT id, title, updated_at FROM conversations WHERE chat_folder_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC').all(fid);
  // A folder's link covers every chat in it, the chats of the folders inside it too (D, 14 Dec 2026).
  const inner = (fid) => all.filter((x) => x.parent_id === fid).map((x) => ({ id: x.id, name: x.name, chats: chatsIn(x.id), folders: inner(x.id) }));
  const ids = db.prepare(`SELECT DISTINCT l.folder_id FROM chat_folder_links l JOIN chat_folders f ON f.id = l.folder_id
    WHERE l.to_kind = ? AND l.to_id = ? AND l.deleted_at IS NULL AND f.deleted_at IS NULL`).all(kind, id).map((r) => r.folder_id);
  // A linked folder inside another linked folder is already shown inside it: listed once.
  const within = (f) => { for (let x = byId.get(f.parent_id); x; x = byId.get(x.parent_id)) if (ids.includes(x.id)) return true; return false; };
  return ids.map((fid) => byId.get(fid)).filter((f) => f && !within(f)).map((f) => ({
    id: f.id, name: f.name, path: pathOf(f),
    chats: chatsIn(f.id),
    folders: inner(f.id),
  }));
}

// The chats linked one by one to a page, wherever they are kept, newest first, each with its folder's place.
export function chatsLinkedTo(db, kind, id) {
  const all = listChatFolders(db);
  const byId = new Map(all.map((f) => [f.id, f]));
  const pathOf = (fid) => { const names = []; for (let x = byId.get(fid); x; x = byId.get(x.parent_id)) names.unshift(x.name); return names.join(' › '); };
  return db.prepare(`SELECT DISTINCT c.id, c.title, c.updated_at, c.chat_folder_id FROM chat_links l JOIN conversations c ON c.id = l.conversation_id
    WHERE l.to_kind = ? AND l.to_id = ? AND l.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY c.updated_at DESC`).all(kind, id)
    .map((c) => ({ id: c.id, title: c.title, updated_at: c.updated_at, path: pathOf(c.chat_folder_id) }));
}

// Pages a folder can be linked to, found by name: people and companies first, then My Life, then notes.
export function linkTargets(db, words) {
  const q = `%${String(words ?? '').trim().replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const found = [];
  for (const kind of ['person', 'company', 'life', 'note']) {
    const page = PAGE[kind];
    const rows = db.prepare(`SELECT id FROM ${page.table} WHERE deleted_at IS NULL AND ${page.name} LIKE ? ESCAPE '\\'
      ORDER BY updated_at DESC LIMIT 8`).all(q);
    found.push(...rows.map((r) => pageOf(db, kind, r.id)).filter(Boolean));
  }
  return found.slice(0, 20);
}

// { error } for a wrong ask, null when the folder isn't there, else the folder.
export function createChatFolder(db, input = {}) {
  const name = cleanName(input.name);
  if (!name || name.length > MAX_NAME) return { error: `A folder's name is 1 to ${MAX_NAME} characters.` };
  const parentId = input.parent_id ?? null;
  if (parentId !== null && !live(db, parentId)) return null;
  if (level(db, parentId) + 1 > MAX_DEPTH) return { error: `Folders go at most ${MAX_DEPTH} levels deep.` };
  const id = randomUUID();
  const time = now();
  db.prepare('INSERT INTO chat_folders (id, created_at, updated_at, name, parent_id, position) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, time, time, name, parentId, nextPosition(db, parentId));
  return live(db, id);
}

// { name }: rename it. { parent_id }: move it into another folder (null: to the top), last among its new sisters.
export function updateChatFolder(db, id, input = {}) {
  const folder = live(db, id);
  if (!folder) return null;
  const time = now();
  if ('name' in input) {
    const name = cleanName(input.name);
    if (!name || name.length > MAX_NAME) return { error: `A folder's name is 1 to ${MAX_NAME} characters.` };
    db.prepare('UPDATE chat_folders SET name = ?, updated_at = ? WHERE id = ?').run(name, time, id);
  }
  if ('parent_id' in input && (input.parent_id ?? null) !== folder.parent_id) {
    const parentId = input.parent_id ?? null;
    if (parentId !== null && !live(db, parentId)) return null;
    if (parentId !== null && inside(db, parentId, id)) return { error: 'A folder can’t go inside itself.' };
    if (level(db, parentId) + height(db, id) > MAX_DEPTH) return { error: `Folders go at most ${MAX_DEPTH} levels deep.` };
    db.prepare('UPDATE chat_folders SET parent_id = ?, position = ?, updated_at = ? WHERE id = ?').run(parentId, nextPosition(db, parentId), time, id);
  }
  return live(db, id);
}

// Your own order among sisters: ids in the order wanted, all with the same parent.
export function orderChatFolders(db, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.some((x) => typeof x !== 'string')) return { error: 'Send the folders in the order wanted.' };
  const folders = ids.map((x) => live(db, x));
  if (folders.some((f) => !f)) return null;
  if (new Set(folders.map((f) => f.parent_id)).size > 1) return { error: 'Only folders side by side can be put in order.' };
  const time = now();
  const set = db.prepare('UPDATE chat_folders SET position = ?, updated_at = ? WHERE id = ?');
  ids.forEach((x, i) => set.run(i, time, x));
  return listChatFolders(db);
}

// Delete a folder: what it holds moves up one level, nothing else is deleted.
export function deleteChatFolder(db, id) {
  const folder = live(db, id);
  if (!folder) return null;
  const time = now();
  db.exec('SAVEPOINT chat_folder_delete');
  try {
    let position = nextPosition(db, folder.parent_id);
    const folders = children(db, id);
    const chats = db.prepare('SELECT id FROM conversations WHERE chat_folder_id = ?').all(id).map((r) => r.id);
    for (const child of folders) {
      db.prepare('UPDATE chat_folders SET parent_id = ?, position = ?, updated_at = ? WHERE id = ?').run(folder.parent_id, position++, time, child);
    }
    db.prepare('UPDATE conversations SET chat_folder_id = ? WHERE chat_folder_id = ?').run(folder.parent_id, id);
    db.prepare('UPDATE chat_folders SET deleted_at = ?, updated_at = ?, moved_out = ? WHERE id = ?').run(time, time, JSON.stringify({ folders, chats }), id);
    db.exec('RELEASE chat_folder_delete');
  } catch (err) {
    db.exec('ROLLBACK TO chat_folder_delete');
    db.exec('RELEASE chat_folder_delete');
    throw err;
  }
  return { ...folder, deleted_at: time };
}

// Undo a delete: the folder comes back with what it held, where those are still where the delete put them.
export function restoreChatFolder(db, id) {
  const folder = db.prepare(`SELECT ${COLUMNS}, deleted_at, moved_out FROM chat_folders WHERE id = ?`).get(id);
  if (!folder || !folder.deleted_at) return null;
  if (folder.parent_id !== null && !live(db, folder.parent_id)) return null;
  const { folders = [], chats = [] } = JSON.parse(folder.moved_out || '{}');
  const time = now();
  db.prepare("UPDATE chat_folders SET deleted_at = NULL, moved_out = '{}', updated_at = ? WHERE id = ?").run(time, id);
  for (const f of folders) db.prepare('UPDATE chat_folders SET parent_id = ?, updated_at = ? WHERE id = ? AND parent_id IS ? AND deleted_at IS NULL').run(id, time, f, folder.parent_id);
  for (const c of chats) db.prepare('UPDATE conversations SET chat_folder_id = ? WHERE id = ? AND chat_folder_id IS ?').run(id, c, folder.parent_id);
  return live(db, id);
}

// Put a chat in a folder (null: in none). undefined when the chat isn't there, null when the folder isn't.
export function moveChat(db, conversationId, folderId) {
  const chat = db.prepare('SELECT id FROM conversations WHERE id = ? AND deleted_at IS NULL').get(conversationId);
  if (!chat) return undefined;
  if (folderId !== null && !live(db, folderId)) return null;
  db.prepare('UPDATE conversations SET chat_folder_id = ? WHERE id = ?').run(folderId, conversationId);
  return { id: conversationId, chat_folder_id: folderId };
}

// The folder a new chat goes into, when it was asked for one that is there.
export const folderForNewChat = (db, folderId) => (typeof folderId === 'string' && live(db, folderId) ? folderId : null);
