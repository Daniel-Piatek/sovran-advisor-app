// Tell Daniel (module tell, 2026-11-19, the owner's wish): a button beside Share to Group Circle on a Sovran Advisor answer,
// a note, a journal entry, a report passage, and on Help. Since 2026-12-14 (the owner's wish: "make it as simple as
// possible for them to send that") it is one tap: a small window with an optional box for a few words, what goes with it
// shown in full (each part with a × to leave it out), and, on an answer, "Add the whole chat". Nothing to pick first:
// Claude, who helps Daniel, works out what kind of thing it is. The server (tell-daniel.js) sends it to the Sovran cloud
// with the library key, adding this app's version.
//
//   tellDanielButton({ place, items, label? })   items: () => [{ key, label, value, extra? }] (or a promise of them): what
//                                                goes with it, read when pressed. An item with extra: true (the whole chat)
//                                                is left out until the student ticks it.

import { el, request, icon } from './ui.js';
import { moduleOn } from './modules.js';

export const SENT_WORDS = 'Thank you. Claude, who helps Daniel, is looking into it now, and Daniel sees what it finds. You’ll hear back as an alert, and on Help in your sidebar.';

export function tellDanielButton({ place, items, label = 'Tell Daniel' }) {
  if (!moduleOn('tell')) return null;
  return el('button', { type: 'button', class: 'button button-quiet tell-daniel', title: 'Something off, or a question? Let Daniel know',
    onclick: async () => openTellDaniel({ place, items: await items() }) }, icon('speak'), label);
}

const filled = (item) => item.value != null && String(item.value).trim() !== '' && !(Array.isArray(item.value) && !item.value.length);
const shownText = (value) => (Array.isArray(value) ? value.join('\n') : String(value));

export async function openTellDaniel({ place, items }) {
  document.querySelector('dialog.tell-dialog')?.remove();
  const parts = items.filter(filled).filter((item) => !item.extra);
  const extra = items.filter(filled).find((item) => item.extra);
  const finish = () => { dialog.close(); dialog.remove(); };
  const why = el('textarea', { class: 'tell-why', rows: 3, maxlength: 4000, 'aria-label': 'Anything to add', placeholder: 'What happened, or what you’d like to know (optional)…' });
  const status = el('p', { class: 'tell-status', role: 'status' });
  const send = el('button', { type: 'submit', class: 'button button-primary' }, 'Send to Daniel');
  const version = el('dd', {}, '…');
  request('GET', '/api/tell/version').then((r) => { version.textContent = r.version; }).catch(() => { version.textContent = 'this app’s version'; });
  const whole = extra ? el('input', { type: 'checkbox', class: 'tell-whole' }) : null;
  const list = el('dl', {});
  const draw = () => list.replaceChildren(...parts.flatMap((item) => [
    el('dt', {}, item.label, el('button', { type: 'button', class: 'tell-remove', 'aria-label': `Leave out ${item.label.toLowerCase()}`, title: 'Leave this out',
      onclick: () => { parts.splice(parts.indexOf(item), 1); draw(); } }, icon('close'))),
    el('dd', {}, shownText(item.value))]),
  ...(whole?.checked ? [el('dt', {}, extra.label), el('dd', {}, shownText(extra.value))] : []),
  el('dt', {}, 'This app'), version);
  draw();
  whole?.addEventListener('change', draw);
  const preview = el('details', { class: 'tell-preview', open: parts.length <= 2 }, el('summary', {}, 'What goes with it'), list);
  const form = el('form', { class: 'tell-form', onsubmit: async (event) => {
    event.preventDefault();
    send.disabled = true;
    status.textContent = 'Sending…';
    const sending = [...parts, ...(whole?.checked ? [extra] : [])];
    try {
      await request('POST', '/api/tell', { why: why.value, place, context: Object.fromEntries(sending.map((item) => [item.key, item.value])) });
      form.replaceChildren(el('h2', { class: 'event-read-title' }, 'Sent to Daniel'),
        el('p', { class: 'tell-done' }, SENT_WORDS),
        el('div', { class: 'capture-foot' }, el('span'), el('button', { type: 'button', class: 'button button-primary', onclick: finish }, 'Done')));
    } catch (err) { status.textContent = err.message; send.disabled = false; }
  } },
  el('h2', { class: 'event-read-title' }, 'Tell Daniel'),
  el('p', { class: 'tell-lead' }, 'Something off, not working, or a question? Send it as it is. Claude, who helps Daniel, looks into it first.'),
  el('label', { class: 'tell-why-label' }, 'Anything to add? ', el('span', { class: 'tell-hint' }, 'Optional. A few words are enough.'), why),
  preview,
  whole ? el('label', { class: 'tell-whole-label' }, whole, el('span', {}, extra.ask ?? extra.label, el('span', { class: 'tell-hint' }, extra.hint ?? ''))) : null,
  status,
  el('div', { class: 'capture-foot' }, el('span'),
    el('span', { class: 'event-actions' }, el('button', { type: 'button', class: 'button button-quiet', onclick: finish }, 'Cancel'), send)));
  const dialog = el('dialog', { class: 'capture-box event-dialog tell-dialog', 'aria-label': 'Tell Daniel',
    oncancel: (event) => { event.preventDefault(); finish(); },
    onclick: (event) => { if (event.target === dialog) finish(); } }, form);
  document.body.append(dialog);
  dialog.showModal();
  why.focus();
}
