// Folders for Sovran Advisor chats (chat-folders.js on the server, schema 84; D, 13 Dec 2026). The Chats column as a
// tree: your folders (at most three levels deep, in your own order), each opening to its folders and chats, then the
// chats in no folder under NOT IN A FOLDER. A chat moves by dragging it onto a folder or with Move to…; a folder the
// same way, or with its ••• menu (New chat here, New folder inside, Rename, Move up, Move down, Move to…, Delete
// folder, Link to…). A folder can be linked to people, companies, notes and My Life items (D, 14 Dec 2026): a small
// link mark with the count on its row opens them in a pop-up (a single chat too: Link to… above it), and each linked page lists it under Advisor chats (advisorChatsSection). Deleting a folder moves what it held up one level and can be undone. The search box finds a chat by its
// name or by a tag it carries, in any folder; Tags, inside that box, shows only the chats with the tags picked (2026-12-27). Which folders are open is kept in this browser.

import { el, icon, request, undoBar } from './ui.js';
import { moreMenu } from './group.js';
import { tagFilter, tagChip, tagsOn } from './tags.js';

export const MAX_DEPTH = 3;
const OPEN_KEY = 'advisor.folders.open';

export const folderApi = {
  list: () => request('GET', '/api/chat-folders'),
  create: (name, parentId) => request('POST', '/api/chat-folders', { name, parent_id: parentId ?? null }),
  rename: (id, name) => request('PATCH', `/api/chat-folders/${id}`, { name }),
  moveInto: (id, parentId) => request('PATCH', `/api/chat-folders/${id}`, { parent_id: parentId ?? null }),
  order: (ids) => request('PUT', '/api/chat-folders/order', { ids }),
  remove: (id) => request('DELETE', `/api/chat-folders/${id}`),
  restore: (id) => request('POST', `/api/chat-folders/${id}/restore`, {}),
  targets: (words) => request('GET', `/api/chat-folders/targets?q=${encodeURIComponent(words)}`),
  link: (id, kind, refId) => request('POST', `/api/chat-folders/${id}/links`, { kind, ref_id: refId }),
  unlink: (id, linkId) => request('DELETE', `/api/chat-folders/${id}/links/${linkId}`),
  linkChat: (id, kind, refId) => request('POST', `/api/conversations/${id}/links`, { kind, ref_id: refId }),
  unlinkChat: (id, linkId) => request('DELETE', `/api/conversations/${id}/links/${linkId}`),
  linked: (kind, id) => request('GET', `/api/chat-folders/linked?kind=${kind}&id=${encodeURIComponent(id)}`),
  moveChat: (chatId, folderId) => request('PUT', `/api/conversations/${chatId}/folder`, { chat_folder_id: folderId ?? null }),
};

// The shape of a linked page: a kind's own icon (My Life: its kind's), never a colour alone.
const KIND_MARK = { note: 'notes', person: 'person', company: 'person' };
export const pageMark = (page) => icon(page.kind === 'life' ? page.life_kind : KIND_MARK[page.kind]);
const KIND_WORD = { note: 'Note', person: 'Person', company: 'Company', life: 'My Life' };

// A picker floats over the page under its button (fixed, so the Chats column's scrolling never cuts it), kept on screen.
function place(menu, anchor) {
  document.querySelectorAll('.chat-move-menu').forEach((m) => m.remove());
  document.body.append(menu);
  const at = anchor.getBoundingClientRect();
  const width = menu.offsetWidth;
  menu.style.position = 'fixed';
  menu.style.right = 'auto';
  menu.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - width - 8))}px`;
  menu.style.top = `${Math.min(at.bottom + 4, Math.max(8, window.innerHeight - menu.offsetHeight - 8))}px`;
}

// Each level of the tree is indented a step: the row's own space on the left and 1.25rem a level.
const indent = (depth, base = 'var(--space-2)') => `padding-left: calc(${base} + ${depth * 1.25}rem)`;

const readOpen = () => { try { return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || '[]')); } catch { return new Set(); } };
const keepOpen = (set) => { try { localStorage.setItem(OPEN_KEY, JSON.stringify([...set])); } catch { /* not kept: fine */ } };

// The Chats column's tree. getCurrent(): the chat open now ({ id, chat_folder_id } or null); changed(): draw again
// (after a move or a new folder); problem(text): say what went wrong; undoPlace: where the Undo bar goes.
export function chatTree({ getCurrent, changed, problem, undoPlace }) {
  let folders = [];
  let chats = [];
  const open = readOpen();
  let query = '';
  let editing = false; // a name is being typed: the tree is not drawn over the box
  const search = el('input', { type: 'search', class: 'chat-search', placeholder: tagsOn() ? 'Find a chat or a tag' : 'Find a chat', 'aria-label': 'Find a chat' });
  const byTag = tagFilter('chat', () => paint());
  search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); paint(); });
  let box = null; // the list's element, given by draw
  let top = null; // the Folders title: a new folder's name box opens under it

  const byId = (id) => folders.find((f) => f.id === id) ?? null;
  const sisters = (parentId) => folders.filter((f) => f.parent_id === parentId);
  const level = (id) => { let n = 0; for (let f = byId(id); f; f = byId(f.parent_id)) n += 1; return n; };
  const height = (id) => 1 + Math.max(0, ...sisters(id).map((f) => height(f.id)));
  const inside = (id, ancestor) => { for (let f = byId(id); f; f = byId(f.parent_id)) if (f.id === ancestor) return true; return false; };
  // "Clients › 2026", or '' for no folder.
  const pathOf = (id) => { const names = []; for (let f = byId(id); f; f = byId(f.parent_id)) names.unshift(f.name); return names.join(' › '); };

  async function act(work) {
    try { await work(); } catch (err) { problem(err.message); }
    await changed();
  }

  // ---- Moving ----
  const moveChatTo = (chatId, folderId) => act(async () => {
    await folderApi.moveChat(chatId, folderId);
    if (folderId) { open.add(folderId); keepOpen(open); }
  });
  const moveFolderTo = (id, parentId) => act(async () => {
    await folderApi.moveInto(id, parentId);
    if (parentId) { open.add(parentId); keepOpen(open); }
  });
  const canHoldFolder = (moving, target) => target === null
    || (target !== moving && !inside(target, moving) && level(target) + height(moving) <= MAX_DEPTH);

  // A list of places to move to, under a button. what: { chat } or { folder }.
  function movePicker(anchor, what) {
    const current = what.chat ? (what.chat.chat_folder_id ?? null) : (byId(what.folder)?.parent_id ?? null);
    const menu = el('div', { class: 'group-menu chat-move-menu', role: 'menu', 'aria-label': 'Move to' });
    menu.append(el('p', { class: 'chat-move-head' }, what.chat ? 'Move this chat to' : 'Move this folder to'));
    const pick = (label, target, depth = 0) => {
      const allowed = what.chat ? true : canHoldFolder(what.folder, target);
      const here = target === current;
      menu.append(el('button', {
        type: 'button', role: 'menuitem', class: `group-menu-item chat-move-item${here ? ' is-here' : ''}`, style: indent(depth, 'var(--space-3)'),
        ...(allowed && !here ? {} : { disabled: true }),
        onclick: () => { close(); if (what.chat) moveChatTo(what.chat.id, target); else moveFolderTo(what.folder, target); },
      }, ...(target ? [icon('folder')] : []), el('span', {}, label), ...(here ? [el('span', { class: 'chat-move-here' }, 'here now')] : [])));
    };
    const walk = (parentId, depth) => { for (const f of sisters(parentId)) { pick(f.name, f.id, depth); walk(f.id, depth + 1); } };
    walk(null, 0);
    menu.append(el('hr', { class: 'chat-move-line' }));
    pick(what.chat ? 'Not in a folder' : 'The top, in no folder', null);
    place(menu, anchor);
    const close = () => { menu.remove(); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
    const outside = (event) => { if (!menu.contains(event.target) && event.target !== anchor) close(); };
    const escape = (event) => { if (event.key === 'Escape') close(); };
    setTimeout(() => { document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape); });
    menu.querySelector('button:not([disabled])')?.focus();
  }

  // What holds links: a folder ({ folder }) or one chat ({ chat }; D, 14 Dec 2026: chats too).
  const ownerOf = (what) => (what.folder
    ? { name: what.folder.name, word: 'folder', links: what.folder.links ?? [], link: (k, r) => folderApi.link(what.folder.id, k, r), unlink: (l) => folderApi.unlink(what.folder.id, l) }
    : { name: what.chat.title || 'New chat', word: 'chat', links: what.chat.links ?? [], link: (k, r) => folderApi.linkChat(what.chat.id, k, r), unlink: (l) => folderApi.unlinkChat(what.chat.id, l) });

  // Link to…: a search box and what it finds (people, companies, My Life items, notes), under the folder's ••• or the
  // chat's Link to….
  function linkPicker(anchor, what) {
    const owner = ownerOf(what);
    const menu = el('div', { class: 'group-menu chat-move-menu chat-link-menu', role: 'dialog', 'aria-label': `Link ${owner.name} to` });
    const words = el('input', { type: 'search', class: 'chat-search', placeholder: 'A person, company, note…', 'aria-label': 'Find a page to link to' });
    const found = el('div', { class: 'chat-link-found' });
    menu.append(el('p', { class: 'chat-move-head' }, `Link this ${owner.word} to`), words, found);
    const linkedIds = new Set(owner.links.map((l) => `${l.kind}:${l.ref_id}`));
    let latest = 0;
    const look = async () => {
      const mine = ++latest;
      let pages = [];
      try { pages = await folderApi.targets(words.value.trim()); } catch (err) { problem(err.message); }
      if (mine !== latest) return;
      found.replaceChildren(...(pages.length ? pages.map((page) => {
        const already = linkedIds.has(`${page.kind}:${page.ref_id}`);
        return el('button', {
          type: 'button', class: 'group-menu-item chat-move-item', ...(already ? { disabled: true } : {}),
          onclick: () => { close(); act(async () => { await owner.link(page.kind, page.ref_id); if (what.folder) { open.add(what.folder.id); keepOpen(open); } }); },
        }, pageMark(page), el('span', { class: 'chat-link-name' }, page.name), el('span', { class: 'chat-move-here' }, already ? 'linked' : KIND_WORD[page.kind]));
      }) : [el('p', { class: 'plan-empty chat-loose-empty' }, 'Nothing by that name.')]));
    };
    words.addEventListener('input', look);
    place(menu, anchor);
    const close = () => { menu.remove(); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
    const outside = (event) => { if (!menu.contains(event.target) && event.target !== anchor) close(); };
    const escape = (event) => { if (event.key === 'Escape') close(); };
    setTimeout(() => { document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape); words.focus(); });
    look();
  }

  // The Move to… button for the chat open now, beside Rename and Delete.
  function moveButton(chat) {
    const button = el('button', { type: 'button', class: 'button button-quiet', 'aria-label': 'Move chat to a folder', 'aria-haspopup': 'menu',
      onclick: () => (folders.length ? movePicker(button, { chat }) : newFolder(null, chat.id)) }, 'Move to…');
    return el('span', { class: 'chat-move-wrap' }, button);
  }

  // Above the open chat: its link mark (when linked) and Link to….
  function chatLinkControls(chat) {
    const button = el('button', { type: 'button', class: 'button button-quiet', 'aria-label': 'Link chat to a page', 'aria-haspopup': 'dialog',
      onclick: () => linkPicker(button, { chat }) }, 'Link to…');
    return [...(chat.links?.length ? [linksButton({ chat })] : []), button];
  }

  // ---- Names typed in place ----
  function nameBox(value, { onKeep, onCancel }) {
    const input = el('input', { type: 'text', class: 'chat-rename', 'aria-label': 'Folder name', maxlength: 60, value });
    let done = false;
    editing = true;
    const finish = async (keep) => {
      if (done) return;
      done = true;
      editing = false;
      const wanted = input.value.trim();
      if (keep && wanted) await onKeep(wanted); else { onCancel?.(); await changed(); }
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); finish(true); }
      if (event.key === 'Escape') { event.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (event) => event.stopPropagation());
    setTimeout(() => { input.focus(); input.select(); });
    return input;
  }

  // A new folder: a name box where it will sit. withChat: put that chat in it once made.
  function newFolder(parentId, withChat = null) {
    if (query) { search.value = ''; query = ''; }
    if (parentId) { open.add(parentId); keepOpen(open); }
    paint();
    const depth = parentId ? level(parentId) : 0;
    const row = el('div', { class: 'chat-folder is-new', style: indent(depth) }, icon('folder'), nameBox('', {
      onKeep: (name) => act(async () => {
        const made = await folderApi.create(name, parentId);
        if (withChat) { await folderApi.moveChat(withChat, made.id); open.add(made.id); keepOpen(open); }
      }),
    }));
    const after = parentId ? box.querySelector(`.chat-folder[data-id="${parentId}"]`) : top;
    box.querySelector('.chat-folders-none')?.remove();
    after.after(row);
  }

  function renameFolder(folder, row) {
    const name = row.querySelector('.chat-folder-name');
    name.replaceChildren(nameBox(folder.name, {
      onKeep: (wanted) => act(async () => { if (wanted !== folder.name) await folderApi.rename(folder.id, wanted); }),
    }));
  }

  function shift(folder, by) {
    const row = sisters(folder.parent_id);
    const at = row.indexOf(folder);
    const to = at + by;
    if (to < 0 || to >= row.length) return;
    const ids = row.map((f) => f.id);
    [ids[at], ids[to]] = [ids[to], ids[at]];
    act(() => folderApi.order(ids));
  }

  function removeFolder(folder) {
    act(async () => {
      await folderApi.remove(folder.id);
      undoPlace.replaceChildren(undoBar(`Folder “${folder.name}” deleted. What it held moved up one level.`, async () => {
        await folderApi.restore(folder.id);
        await changed();
      }));
    });
  }

  // ---- Dragging ----
  function dragFrom(node, kind, id) {
    node.draggable = true;
    node.addEventListener('dragstart', (event) => {
      event.dataTransfer.setData(kind, id);
      event.dataTransfer.effectAllowed = 'move';
      box.classList.add('is-dragging');
    });
    node.addEventListener('dragend', () => { box.classList.remove('is-dragging'); box.querySelectorAll('.is-drop').forEach((n) => n.classList.remove('is-drop')); });
  }
  // target: a folder's id, or null for "no folder" (the top).
  function dropOn(node, target) {
    const accepts = (event) => event.dataTransfer.types.includes('text/x-chat') || event.dataTransfer.types.includes('text/x-chat-folder');
    node.addEventListener('dragover', (event) => { if (!accepts(event)) return; event.preventDefault(); node.classList.add('is-drop'); });
    node.addEventListener('dragleave', () => node.classList.remove('is-drop'));
    node.addEventListener('drop', (event) => {
      if (!accepts(event)) return;
      event.preventDefault();
      node.classList.remove('is-drop');
      const chatId = event.dataTransfer.getData('text/x-chat');
      const folderId = event.dataTransfer.getData('text/x-chat-folder');
      if (chatId) {
        const chat = chats.find((c) => c.id === chatId);
        if (chat && (chat.chat_folder_id ?? null) !== target) moveChatTo(chatId, target);
      } else if (folderId && (byId(folderId)?.parent_id ?? null) !== target) {
        if (!canHoldFolder(folderId, target)) { problem(target && (target === folderId || inside(target, folderId)) ? 'A folder can’t go inside itself.' : `Folders go at most ${MAX_DEPTH} levels deep.`); return; }
        moveFolderTo(folderId, target);
      }
    });
  }

  // ---- Drawing ----
  const hasTags = (c, ids) => ids.every((id) => (c.tags ?? []).some((t) => t.id === id));
  const fits = (c) => (c.title || 'New chat').toLowerCase().includes(query) || (c.tags ?? []).some((t) => t.name.toLowerCase().includes(query.replace(/^#/, '') || ' '));
  function chatRow(c, depth, withPath = false) {
    const current = getCurrent();
    const row = el('a', {
      class: 'chat-list-item', href: `/assistant/${c.id}`, style: indent(depth), ...(c.id === current?.id ? { 'aria-current': 'page' } : {}),
    }, el('span', { class: 'chat-list-name' }, c.title || 'New chat'),
    ...(withPath && c.chat_folder_id ? [el('span', { class: 'chat-list-path' }, icon('folder'), pathOf(c.chat_folder_id))] : []),
    ...(withPath && c.tags?.length ? [el('span', { class: 'chat-list-tags' }, ...c.tags.map((t) => tagChip(t, { link: false })))] : []),
    ...(c.links?.length ? [linksButton({ chat: c })] : []));
    dragFrom(row, 'text/x-chat', c.id);
    return row;
  }

  function folderRow(folder, depth) {
    const isOpen = open.has(folder.id);
    const count = chats.filter((c) => c.chat_folder_id === folder.id).length;
    const toggle = el('button', {
      type: 'button', class: 'chat-folder-toggle', 'aria-expanded': String(isOpen),
      onclick: () => { if (isOpen) open.delete(folder.id); else open.add(folder.id); keepOpen(open); paint(); },
    }, el('span', { class: `chat-folder-chevron${isOpen ? ' is-open' : ''}` }, icon('chevron')), icon('folder'),
    el('span', { class: 'chat-folder-name' }, folder.name), el('span', { class: 'chat-folder-count', 'aria-label': `${count} chats` }, count ? String(count) : ''));
    const row = el('div', { class: 'chat-folder', 'data-id': folder.id, style: indent(depth, '0px') }, toggle, ...(folder.links?.length ? [linksButton({ folder })] : []));
    const here = sisters(folder.parent_id);
    const items = [
      { label: 'New chat here', run: () => { location.href = `/assistant?folder=${folder.id}`; } },
      ...(level(folder.id) < MAX_DEPTH ? [{ label: 'New folder inside', run: () => newFolder(folder.id) }] : []),
      { label: 'Rename', run: () => renameFolder(folder, row) },
      ...(here[0] !== folder ? [{ label: 'Move up', run: () => shift(folder, -1) }] : []),
      ...(here.at(-1) !== folder ? [{ label: 'Move down', run: () => shift(folder, 1) }] : []),
      { label: 'Move to…', run: () => movePicker(row.querySelector('.group-more'), { folder: folder.id }) },
      { label: 'Link to…', run: () => linkPicker(row.querySelector('.group-more'), { folder }) },
      { label: 'Delete folder', danger: true, run: () => removeFolder(folder) },
    ];
    const more = moreMenu(`More for ${folder.name}`, items);
    more.classList.add('chat-move-wrap');
    row.append(more);
    dragFrom(row, 'text/x-chat-folder', folder.id);
    dropOn(row, folder.id);
    return row;
  }

  // What a folder is linked to (D, 14 Dec 2026: a pop-up, not a line in the list): a small link mark with the count on
  // the folder's row opens a list of the pages, each opening its page, with Unlink, and Link to… at its foot.
  function linksButton(what) {
    const owner = ownerOf(what);
    const n = owner.links.length;
    const button = el('button', {
      type: 'button', class: 'chat-folder-links-mark', 'aria-haspopup': 'dialog', 'aria-label': `Linked to ${n} ${n === 1 ? 'page' : 'pages'}`,
      title: owner.links.map((l) => l.name).join(', '), onclick: (event) => { event.preventDefault(); event.stopPropagation(); linksPopup(button, what); },
    }, icon('link'), String(n));
    return button;
  }
  function linksPopup(anchor, what) {
    const owner = ownerOf(what);
    const menu = el('div', { class: 'group-menu chat-move-menu chat-links-menu', role: 'dialog', 'aria-label': `${owner.name} is linked to` });
    menu.append(el('p', { class: 'chat-move-head' }, 'Linked to'),
      ...owner.links.map((link) => el('div', { class: 'chat-links-row' },
        el('a', { class: 'group-menu-item chat-move-item', href: link.path }, pageMark(link), el('span', { class: 'chat-link-name' }, link.name),
          el('span', { class: 'chat-move-here' }, KIND_WORD[link.kind])),
        el('button', { type: 'button', class: 'chat-link-unlink', 'aria-label': `Unlink ${link.name}`, title: 'Unlink',
          onclick: () => { close(); act(() => owner.unlink(link.id)); } }, '×'))),
      el('hr', { class: 'chat-move-line' }),
      el('button', { type: 'button', class: 'group-menu-item chat-move-item', onclick: () => { close(); linkPicker(anchor, what); } }, icon('plus'), el('span', {}, 'Link to…')));
    place(menu, anchor);
    const close = () => { menu.remove(); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
    const outside = (event) => { if (!menu.contains(event.target) && !anchor.contains(event.target)) close(); };
    const escape = (event) => { if (event.key === 'Escape') close(); };
    setTimeout(() => { document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape); });
    menu.querySelector('a')?.focus();
  }

  function branch(parentId, depth) {
    const nodes = [];
    for (const f of sisters(parentId)) {
      nodes.push(folderRow(f, depth));
      if (open.has(f.id)) {
        nodes.push(...branch(f.id, depth + 1));
        nodes.push(...chats.filter((c) => c.chat_folder_id === f.id).map((c) => chatRow(c, depth + 1)));
      }
    }
    return nodes;
  }

  function paint() {
    if (!box || editing) return;
    const nodes = [];
    const picked = byTag.picked();
    if (query || picked.length) {
      const found = chats.filter((c) => fits(c) && hasTags(c, picked));
      const none = picked.length ? 'No chat with these tags.' : tagsOn() ? 'No chat with that name or tag.' : 'No chat by that name.';
      nodes.push(...(found.length ? found.map((c) => chatRow(c, 0, true)) : [el('p', { class: 'plan-empty' }, none)]));
    } else {
      // Two parts, each under a title in the section's gold (2026-12-27, the owner's wish): Folders, with + New beside the
      // title, then the chats in none. Before the first folder that second part is simply Chats.
      top = el('div', { class: 'chat-list-head' }, el('h2', { class: 'chat-list-title' }, 'Folders'), newFolderButton());
      const loose = chats.filter((c) => !c.chat_folder_id);
      const title = el('h2', { class: 'chat-list-title chat-loose-title' }, folders.length ? 'Not in a folder' : 'Chats');
      if (folders.length) dropOn(title, null);
      const none = folders.length && chats.length ? 'Drag a chat here to take it out of its folder.' : 'No chats yet.';
      nodes.push(top, ...(folders.length ? branch(null, 0) : [el('p', { class: 'plan-empty chat-loose-empty chat-folders-none' }, 'No folders yet.')]),
        title, ...(loose.length ? loose.map((c) => chatRow(c, 0)) : [el('p', { class: 'plan-empty chat-loose-empty' }, none)]));
    }
    // Tags stands inside the search box, at its right end: one box to find a chat with, by name or by tag.
    box.replaceChildren(el('div', { class: `chat-search-row${tagsOn() ? ' has-tags' : ''}` }, search, byTag.element), ...nodes);
  }

  // list: the column of chats; all: every chat (with chat_folder_id).
  async function draw(list, all) {
    box = list;
    chats = all;
    try { folders = await folderApi.list(); } catch { folders = []; }
    // The chat open now shows: the folders above it open.
    const current = getCurrent();
    for (let f = byId(current?.chat_folder_id); f; f = byId(f.parent_id)) open.add(f.id);
    keepOpen(open);
    paint();
  }

  function newFolderButton() { return el('button', { type: 'button', class: 'button button-quiet', 'aria-label': 'New folder', onclick: () => newFolder(null) }, icon('plus'), 'New'); }

  return { draw, moveButton, chatLinkControls, pathOf: (id) => pathOf(id), isEditing: () => editing, hasFolder: (id) => Boolean(byId(id)) };
}

// Advisor chats on a person's, company's, note's or My Life item's page: the chats linked to it one by one (with the
// folder each is in), then the chat folders linked to it, each with its place and its chats (the newest first), each a
// link. Shown only when something is linked.
// A folder inside a linked folder: its name, then its chats, each level a step further in.
function innerFolder(folder, depth) {
  return [
    el('p', { class: 'advisor-chats-sub', style: indent(depth, '0px') }, icon('folder'), el('span', {}, folder.name)),
    ...folder.chats.map((c) => el('a', { class: 'linked-from-row advisor-chats-chat', href: `/assistant/${c.id}`, style: indent(depth + 1, '0px') },
      el('span', { class: 'linked-from-source' }, c.title || 'New chat'))),
    ...folder.folders.flatMap((sub) => innerFolder(sub, depth + 1)),
  ];
}

export function advisorChatsSection(kind, id) {
  const list = el('div', { class: 'linked-from-list' });
  const heading = el('h2', { class: 'linked-from-title' }, 'Advisor chats');
  const section = el('section', { class: 'linked-from advisor-chats', 'aria-label': 'Advisor chats' }, heading, list);
  const place = el('div', { class: 'advisor-chats-place' }); // the section takes its place once a folder is linked
  folderApi.linked(kind, id).then(({ folders, chats }) => {
    if (!folders.length && !chats.length) return;
    place.replaceWith(section);
    list.replaceChildren(...(chats.length ? [el('div', { class: 'advisor-chats-folder' },
      el('p', { class: 'advisor-chats-path' }, icon('link'), el('span', {}, 'Chats linked here')),
      ...chats.map((c) => el('a', { class: 'linked-from-row advisor-chats-chat', href: `/assistant/${c.id}` },
        el('span', { class: 'linked-from-source' }, c.title || 'New chat'),
        ...(c.path ? [el('span', { class: 'chat-list-path' }, icon('folder'), c.path)] : []))))] : []), ...folders.map((f) => el('div', { class: 'advisor-chats-folder' },
      el('p', { class: 'advisor-chats-path' }, icon('folder'), el('span', {}, f.path)),
      ...f.chats.map((c) => el('a', { class: 'linked-from-row advisor-chats-chat', href: `/assistant/${c.id}` }, el('span', { class: 'linked-from-source' }, c.title || 'New chat'))),
      ...f.folders.flatMap((sub) => innerFolder(sub, 1)),
      ...(f.chats.length || f.folders.length ? [] : [el('p', { class: 'empty' }, 'No chats in it yet.')]))));
  }).catch(() => {});
  return place;
}
