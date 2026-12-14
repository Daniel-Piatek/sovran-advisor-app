// The question asked when a PDF or a picture is added to a page (D, 14 Dec 2026: "What would you like to do with the
// actual PDF, our actual picture?"): one box per file, three choices, the first picked already. The words are read on this
// computer (file-words.js); where nothing can read them, nothing is asked and the file is kept as before.

import { api, el } from './ui.js';

let ready = null; // can this computer read words? asked of the server once per page
export function canReadWords() {
  ready ??= api.fileWordsReady().then((r) => Boolean(r.ready)).catch(() => false);
  return ready;
}

const isPdf = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name ?? '');
const PICTURE = /^image\/(png|jpe?g|gif|webp|tiff|bmp|heic|heif)$/;
export const isReadableFile = (file) => isPdf(file) || PICTURE.test(file.type ?? '');

const size = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

function choicesFor(file) {
  const it = isPdf(file) ? 'PDF' : 'picture';
  const keepOnly = { id: 'keep', words: `Keep the ${it} only`, more: isPdf(file) ? 'No note is made.' : 'It shows in the page as a picture.' };
  const both = { id: 'both', words: `Keep the ${it} and make a note of its words`, more: isPdf(file) ? 'You can highlight and comment on the note. The note links to the PDF.' : 'For a picture with writing on it. The note links to the picture.' };
  const words = { id: 'words', words: 'Make a note of its words only', more: `The ${it} itself is not kept.` };
  // A PDF is mostly kept for its words; a picture mostly for itself (the sketch D liked, 14 Dec 2026).
  return isPdf(file) ? [both, words, keepOnly] : [keepOnly, both, words];
}

// Asks about one file. Resolves 'keep', 'both' or 'words', or null when Cancel. A file whose words can't be read here is
// simply kept, with no question.
export async function askAboutFile(file) {
  if (!isReadableFile(file) || !(await canReadWords())) return 'keep';
  return new Promise((resolve) => {
    const choices = choicesFor(file);
    let picked = choices[0].id;
    const rows = choices.map((c, i) => el('label', { class: `file-choice-option${i === 0 ? ' is-picked' : ''}` },
      el('input', { type: 'radio', name: 'file-choice', value: c.id, checked: i === 0, onchange: () => {
        picked = c.id;
        rows.forEach((r) => r.classList.toggle('is-picked', r.querySelector('input').checked));
      } }),
      el('span', { class: 'file-choice-words' }, c.words, el('span', { class: 'file-choice-more' }, c.more))));
    const it = isPdf(file) ? 'PDF' : 'picture';
    const done = (answer) => { dialog.close(); dialog.remove(); resolve(answer); };
    const dialog = el('dialog', { class: 'file-choice', 'aria-label': `What would you like to do with this ${it}?` },
      el('p', { class: 'file-choice-where' }, isPdf(file) ? 'Adding a PDF' : 'Adding a picture'),
      el('h2', { class: 'file-choice-title' }, `What would you like to do with this ${it}?`),
      el('p', { class: 'file-choice-file' }, `${file.name || it} · ${size(file.size ?? 0)}`),
      el('div', { class: 'file-choice-list', role: 'radiogroup', 'aria-label': 'Choose one' }, el('p', { class: 'file-choice-label' }, 'Choose one'), ...rows),
      el('div', { class: 'file-choice-foot' },
        el('button', { type: 'button', class: 'button button-quiet', onclick: () => done(null) }, 'Cancel'),
        el('button', { type: 'button', class: 'button button-primary file-choice-add', onclick: () => done(picked) }, 'Add')));
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); done(null); });
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('.file-choice-add').focus();
  });
}

// A quiet line at the foot of the window while the words are read. Answers how to take it away.
export function readingLine(name) {
  const line = el('p', { class: 'file-reading', role: 'status' }, `Reading the words of “${name}”…`);
  document.body.append(line);
  return () => line.remove();
}
