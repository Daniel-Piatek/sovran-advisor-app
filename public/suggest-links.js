// Suggested links and tags as you write (2026-11-22, the owner's wish): under a page's words, one box that asks. It lists the
// people, companies, My Life items and notes named in the words that are not links yet, and the owner's tags named in them.
// Everything in it is only suggested: the box is dashed and headed "Suggested · not added yet". Each name and tag is a chip
// with a red ×: take off the ones you don't want, then one button adds what is left (a name's first plain mention becomes a
// link, a tag is put on). Not now folds the box away until the page is opened again. The same way the Inbox works. Nothing is found by an AI: the app only
// matches names it already holds, so it costs nothing and nothing leaves this computer.

import { api, el, icon } from './ui.js';
import { linkWords, markdownOf } from './editor.js';
import { tagMark } from './tags.js';

const LOOK_AFTER_MS = 1500;

// editor: the page's editor; kind and id: the page (id may be a function, for a page that is made by its first save);
// tagsRow: the page's tag row (public/tags.js), or a function that gives it.
export function suggestBox({ kind, id, editor, tagsRow = null }) {
  const box = el('section', { class: 'suggest-box', 'aria-label': 'Suggested links and tags', hidden: true });
  const idNow = () => (typeof id === 'function' ? id() : id) ?? '';
  const rowNow = () => (typeof tagsRow === 'function' ? tagsRow() : tagsRow);
  let timer = null;
  let dismissed = false;
  let asked = 0;

  const addLink = (link) => linkWords(editor, link.words, link);
  const addTag = async (tag) => { await rowNow()?.put({ id: tag.id }); };

  // What was taken off with its ×, while this page is open ("link:<kind>:<id>", "tag:<id>").
  const leftOut = new Set();
  let shown = { links: [], tags: [] };

  function draw(found = shown) {
    shown = found;
    const links = found.links.filter((link) => !leftOut.has(`link:${link.kind}:${link.id}`));
    const tags = found.tags.filter((tag) => !leftOut.has(`tag:${tag.id}`));
    box.hidden = dismissed || (!links.length && !tags.length);
    if (box.hidden) { box.replaceChildren(); return; }
    const say = el('span', { class: 'suggest-status', role: 'status' });
    const chip = (mark, name, key) => el('span', { class: 'kept-chip' }, mark, el('span', { class: 'kept-chip-name' }, name),
      el('button', { type: 'button', class: 'kept-chip-remove', 'aria-label': `Leave out ${name}`, title: `Leave out ${name}`, onclick: () => { leftOut.add(key); draw(); } }, icon('close')));
    const count = links.length + tags.length;
    box.replaceChildren(
      el('p', { class: 'suggest-head' }, 'Suggested · not added yet'),
      ...(links.length ? [el('p', { class: 'suggest-line' }, el('span', { class: 'suggest-ask' }, links.length === 1 ? 'Link this name?' : 'Link these names?'),
        ...links.map((link) => chip(icon('link'), link.label, `link:${link.kind}:${link.id}`)))] : []),
      ...(tags.length ? [el('p', { class: 'suggest-line' }, el('span', { class: 'suggest-ask' }, tags.length === 1 ? 'Add this tag?' : 'Add these tags?'),
        ...tags.map((tag) => chip(tagMark(), tag.name, `tag:${tag.id}`)))] : []),
      el('p', { class: 'suggest-line suggest-all' },
        el('button', { type: 'button', class: 'button', onclick: async (event) => {
          event.currentTarget.disabled = true;
          for (const link of links) addLink(link);
          try { for (const tag of tags) await addTag(tag); } catch (err) { say.textContent = err.message || "A tag couldn't be added."; }
          look();
        } }, count === 1 ? 'Add it' : `Add these ${count}`),
        el('button', { type: 'button', class: 'button button-quiet', onclick: () => { dismissed = true; draw({ links: [], tags: [] }); } }, 'Not now'),
        el('span', { class: 'suggest-status' }, 'Take off any you don’t want with the ×.'),
        say));
  }

  async function look() {
    clearTimeout(timer);
    if (dismissed) return;
    const mine = ++asked;
    try {
      const found = await api.unlinkedNames(kind, idNow(), markdownOf(editor));
      // The tags the row already shows are not offered again (one just put on, before the page is saved).
      const on = new Set((rowNow()?.tags() ?? []).map((tag) => tag.id));
      if (mine === asked) draw({ links: found.links, tags: rowNow() ? found.tags.filter((tag) => !on.has(tag.id)) : [] });
    } catch { /* nothing offered this time */ }
  }

  return {
    element: box,
    look,
    // After the words changed: look again once the typing has paused.
    changed: () => { clearTimeout(timer); if (!dismissed) timer = setTimeout(look, LOOK_AFTER_MS); },
    close: () => { clearTimeout(timer); dismissed = true; },
  };
}
