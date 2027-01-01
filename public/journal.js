// The journal screens:
//   /journal                 today's page
//   /journal/YYYY-MM-DD      any day's page
//   /journal/entries/:id     one entry, on its own page
//   /journal/new?day=…       a new entry, on its own page (made once you write in it)
// A day's page lists its entries with their time; New entry (or n) opens a page like a
// note's to write one. Every entry opens on its own page, to give it a title and write more.

import { createEditor, plainText, catchPageDrops, showTaskAt, addFiles } from './editor.js';
import {
  api, request, el, icon, titleOf, wordsLabel, timeAgo, clockTime, makeSaver, undoBar, titleField, linkedFromSection,
  today, isDay, weekdayName, longDate, addDays, weekStart, dayNumber, monthName, dateOf, dayOf,
} from './ui.js';
import { startGroupDraft } from './group.js';
import { tellDanielButton } from './tell-daniel.js';
import { moduleOn } from './modules.js';
import { app, screen, navigate, onLeave, setFlash, takeFlash } from './shell.js';
import { tagRow, tagFilter, taggedRow } from './tags.js';
import { readDate } from './go-to-date.js';
import { suggestBox } from './suggest-links.js';

// A just-added entry comes back whole (body); listed ones bring only their start (preview).
const firstLine = (entry) => plainText(entry.preview ?? entry.body).split('\n').map((line) => line.trim()).find(Boolean) ?? '';

// One entry as a line: its time on the left, then its journal (as a labelled tag), its
// title (if it has one) and its first line.
export function entryRow(entry, { when = clockTime(entry.written_at), showJournal = true, href = `/journal/entries/${entry.id}` } = {}) {
  return el('a', { class: 'entry-row', href, 'data-entry-id': entry.id },
    el('span', { class: 'entry-row-when' }, when),
    el('span', { class: 'entry-row-text' },
      showJournal ? el('span', { class: 'tag' }, entry.journal_name) : null,
      entry.title.trim() ? el('span', { class: 'entry-row-title' }, entry.title.trim()) : null,
      el('span', { class: 'entry-row-line' }, firstLine(entry))),
  );
}

// A choice of journal, on the entry page.
function journalPicker(journals, selected, onChange) {
  const select = el('select', { class: 'journal-picker', 'aria-label': 'Journal', onchange: () => onChange?.(select.value) },
    ...journals.map((journal) => el('option', { value: journal.id, selected: journal.id === selected }, journal.name)));
  return select;
}

// The address of a day, keeping the journal filter.
export const dayHref = (day, journalId) => `/journal/${day}${journalId ? `?journal=${journalId}` : ''}`;

// ---- Getting to other days ----

// The small month, like Fantastical's: a dot on every day with entries, the count for
// the day being shown underneath, arrows for the months before and after.
function miniMonth(day, filter) {
  const box = el('nav', { class: 'mini-month', 'aria-label': 'Month' });
  let shown = `${day.slice(0, 7)}-01`; // the first of the month on show

  async function draw() {
    const first = dateOf(shown);
    const start = weekStart(shown);
    const end = addDays(start, 41); // six weeks
    let counts = new Map();
    try {
      counts = new Map((await api.entryDays(start, end, filter)).map((d) => [d.day, d.count]));
    } catch { /* no dots: the days still work */ }
    const monthStep = (n) => dayOf(new Date(first.getFullYear(), first.getMonth() + n, 1));
    const cell = (d) => {
      const count = counts.get(d) ?? 0;
      const outside = dateOf(d).getMonth() !== first.getMonth();
      return el('a', {
        class: `mini-day${outside ? ' is-outside' : ''}${count ? ' has-entries' : ''}`,
        href: dayHref(d, filter),
        'aria-label': `${longDate(d)}${count ? `, ${count} ${count === 1 ? 'entry' : 'entries'}` : ''}`,
        'aria-current': d === day ? 'date' : false,
        'data-today': d === today() ? '' : false,
      }, String(dayNumber(d)), count ? el('span', { class: 'mini-dot', 'aria-hidden': 'true' }) : null);
    };
    const count = counts.get(day) ?? 0;
    box.replaceChildren(
      el('div', { class: 'mini-month-head' },
        el('span', { class: 'mini-month-name' }, monthName(shown)),
        el('button', { type: 'button', class: 'week-arrow', 'aria-label': 'Month before', onclick: () => { shown = monthStep(-1); draw(); } }, icon('left')),
        el('button', { type: 'button', class: 'week-arrow', 'aria-label': 'Month after', onclick: () => { shown = monthStep(1); draw(); } }, icon('right'))),
      el('div', { class: 'mini-month-grid' },
        ...Array.from({ length: 7 }, (_, i) => el('span', { class: 'mini-weekday', 'aria-hidden': 'true' }, weekdayName(addDays(start, i), 'narrow'))),
        ...Array.from({ length: 42 }, (_, i) => cell(addDays(start, i)))),
      el('p', { class: 'mini-month-count' },
        `${weekdayName(day, 'short')} ${dayNumber(day)} · ${count === 0 ? 'no entries' : `${count} ${count === 1 ? 'entry' : 'entries'}`}`));
  }

  return { box, draw };
}

// Go to a date (2026-12-01, the owner's wish): typed like a search, above the small month.
// As you type, a quiet line says which day Enter opens; Enter opens it (keeping the journal filter).
function goToDate(filter) {
  const hint = el('p', { class: 'go-to-date-hint', 'aria-live': 'polite' });
  const show = () => {
    const day = readDate(input.value);
    hint.textContent = !input.value.trim() ? '' : day ? `Press Enter for ${weekdayName(day)}, ${longDate(day)}` : 'Try 1 Jan 2023';
  };
  const input = el('input', {
    class: 'search-input', type: 'text', placeholder: 'Go to a date', 'aria-label': 'Go to a date',
    autocomplete: 'off', spellcheck: 'false',
    oninput: show,
    onkeydown: (event) => {
      if (event.key === 'Escape') { input.value = ''; show(); return; }
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const day = readDate(input.value);
      if (day) navigate(dayHref(day, filter));
      else hint.textContent = 'Not a date yet. Try 1 Jan 2023';
    },
  });
  return el('div', { class: 'go-to-date' }, el('label', { class: 'search' }, icon('search'), input), hint);
}

// ---- A day's page ----

export async function showJournalDay(dayInAddress) {
  const day = dayInAddress && isDay(dayInAddress) ? dayInAddress : today();
  const isToday = day === today();
  document.title = isToday ? 'Journal' : `Journal · ${longDate(day)}`;
  // Which journal is shown: one (?journal=<id>), or All.
  let filter = new URLSearchParams(location.search).get('journal') || null;

  const list = el('div', { class: 'entry-list' });
  const filters = el('div', { class: 'journal-filters', role: 'group', 'aria-label': 'Journals' });
  const journalTools = el('div', { class: 'journal-tools' });
  let journals = [];
  let entries = [];

  const nothing = () => (isToday ? 'Nothing written today yet.' : 'Nothing written on this day.');
  // The Tags button (module tags): with tags picked, the entries of every day that carry them all, newest first.
  let tagged = null;
  const byTag = tagFilter('entry', async () => { await loadTagged(); draw(); });
  async function loadTagged() {
    if (!byTag.picked().length) { tagged = null; return; }
    try { tagged = await request('GET', `/api/tags/items?kind=entry&tags=${byTag.picked().join(',')}`); } catch { tagged = []; }
  }
  function draw() {
    if (tagged) {
      list.replaceChildren(...(tagged.length ? [el('p', { class: 'tagged-note' }, `${tagged.length} ${tagged.length === 1 ? 'entry' : 'entries'} with ${byTag.picked().length === 1 ? 'this tag' : 'these tags'}, from every day.`),
        el('div', { class: 'tagged-list' }, ...tagged.map(taggedRow))] : [el('p', { class: 'empty' }, 'No entries with these tags.')]));
      return;
    }
    list.replaceChildren(...(entries.length
      ? entries.map((entry) => entryRow(entry, { showJournal: !filter }))
      : [el('p', { class: 'empty' }, filter ? `Nothing in ${journalName(filter)} on this day.` : nothing())]));
  }
  const journalName = (id) => journals.find((j) => j.id === id)?.name ?? 'this journal';

  // The filter: All, then every journal; and "+ Journal" to add one.
  function drawFilters() {
    const chip = (label, id) => el('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(filter === id),
      onclick: () => choose(id),
    }, label);
    filters.replaceChildren(
      chip('All', null),
      ...journals.map((journal) => chip(journal.name, journal.id)),
      el('button', { type: 'button', class: 'chip chip-quiet', onclick: startAdding }, '+ Journal'),
    );
    drawTools();
  }

  async function choose(id) {
    filter = id;
    history.replaceState(null, '', dayHref(day, filter));
    drawFilters();
    await load();
  }

  // Adding a journal: a name, then Enter.
  function startAdding() {
    const name = el('input', {
      class: 'search-input journal-name', placeholder: 'Name, e.g. Health', 'aria-label': 'New journal name', maxlength: 60,
      onkeydown: (event) => {
        if (event.key === 'Enter') save();
        if (event.key === 'Escape') drawTools();
      },
    });
    const save = async () => {
      try {
        const journal = await api.createJournal(name.value);
        journals = await api.listJournals();
        await choose(journal.id);
      } catch (err) {
        message.textContent = err.message;
      }
    };
    const message = el('span', { class: 'journal-tools-message', role: 'alert' });
    journalTools.replaceChildren(el('label', { class: 'search' }, name),
      el('button', { type: 'button', class: 'button', onclick: save }, 'Add journal'),
      el('button', { type: 'button', class: 'button button-quiet', onclick: drawTools }, 'Cancel'),
      message);
    name.focus();
  }

  // With one of your own journals chosen: Delete journal (its entries move to General).
  function drawTools() {
    const journal = journals.find((j) => j.id === filter);
    if (!journal || journal.is_general) { journalTools.replaceChildren(); return; }
    journalTools.replaceChildren(el('button', {
      type: 'button', class: 'button button-quiet',
      onclick: () => {
        const count = journal.entry_count;
        journalTools.replaceChildren(
          el('span', {}, `Delete “${journal.name}”? ${count === 1 ? 'Its entry moves' : `Its ${count} entries move`} to General; nothing is deleted.`),
          el('button', {
            type: 'button', class: 'button',
            onclick: async () => {
              await api.deleteJournal(journal.id);
              journals = await api.listJournals();
              await choose(null);
            },
          }, 'Delete journal'),
          el('button', { type: 'button', class: 'button button-quiet', onclick: drawTools }, 'Keep it'));
      },
    }, icon('trash'), 'Delete journal'));
  }

  // New entry opens its own page, in the journal being shown (General when All is).
  const newHref = () => `/journal/new?day=${day}${filter ? `&journal=${filter}` : ''}`;
  const newButton = el('a', { class: 'button button-primary page-add', href: newHref() }, icon('plus'), 'New entry');
  // n opens it, while not typing somewhere.
  const onKey = (event) => {
    if (event.key !== 'n' || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable="true"], dialog')) return;
    event.preventDefault();
    navigate(newHref());
  };
  document.addEventListener('keydown', onKey);
  // A file let go anywhere on the day's page starts a new entry with it.
  const onDragOver = (event) => { if ([...(event.dataTransfer?.types ?? [])].includes('Files')) event.preventDefault(); };
  const onDrop = (event) => {
    const files = [...(event.dataTransfer?.files ?? [])];
    if (!files.length) return;
    event.preventDefault();
    filesForNewEntry = files;
    navigate(newHref());
  };
  document.addEventListener('dragover', onDragOver);
  document.addEventListener('drop', onDrop);
  onLeave(() => {
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('dragover', onDragOver);
    document.removeEventListener('drop', onDrop);
  });

  // The day's entries and the small month both follow the journal filter.
  async function load() {
    month = miniMonth(day, filter);
    monthPlace.replaceChildren(goToDate(filter), month.box);
    newButton.setAttribute('href', newHref());
    await Promise.all([
      (async () => {
        try {
          entries = await api.entriesOfDay(day, filter);
          draw();
        } catch {
          list.replaceChildren(el('p', { class: 'empty' }, "The journal couldn't be loaded. Is the app still running?"));
        }
      })(),
      month.draw(),
    ]);
  }

  let month = miniMonth(day, filter);
  const monthPlace = el('aside', { class: 'journal-aside' }, goToDate(filter), month.box);
  // On a phone the small month waits behind a button, to leave room for the day.
  const monthToggle = el('button', {
    type: 'button', class: 'button button-quiet month-toggle', 'aria-label': 'Show the month', 'aria-expanded': 'false',
    onclick: () => {
      const open = monthPlace.classList.toggle('is-open');
      monthToggle.setAttribute('aria-expanded', String(open));
    },
  }, icon('calendar'));

  const deleted = takeFlash();
  app.className = 'page page-journal';
  screen.replaceChildren(
    el('div', { class: 'journal-layout' },
      el('div', { class: 'journal-main' },
        // The week's days are gone (2026-11-10, the owner's wish): the small month beside it is how to reach a day.
        el('header', { class: 'top-bar' }, el('h1', { class: 'top-bar-title' }, 'Journal'), newButton, monthToggle),
        // In order, a line between each (2026-11-10, the owner's wish): Journal with New entry beside it, as on
        // every section's page; the day; the day's entries (with the journal buttons),
        // and what links here, each its own section.
        el('header', { class: 'day-heading' },
          el('div', { class: 'day-heading-date' },
            el('p', { class: 'day-weekday' }, isToday ? `${weekdayName(day)} · Today` : weekdayName(day)),
            el('h2', { class: 'day-date' }, longDate(day)))),
        el('section', { class: 'journal-section', 'aria-label': isToday ? 'Today’s entries' : 'The day’s entries' },
          // No heading over the journal tabs (2026-11-10, the owner's wish): the tabs are the section's top.
          filters,
          journalTools,
          byTag.element,
          ...(deleted?.kind === 'entry'
            ? [undoBar(`Entry from ${clockTime(deleted.written_at)} deleted.`, async () => {
              await api.restoreEntry(deleted.id);
              await load();
            })]
            : []),
          list),
        // No calendar on the Journal (2026-11-10, the owner's wish): a meeting's note starts from its event in the Calendar.
        el('div', { class: 'journal-section' }, linkedFromSection('day', day))),
      monthPlace),
  );

  try {
    journals = await api.listJournals();
  } catch {
    journals = [];
  }
  if (filter && !journals.some((j) => j.id === filter)) filter = null; // a journal since deleted
  drawFilters();
  await loadTagged();
  await load();
}

// ---- One entry ----

// Files dropped on a day's page, waiting for the new entry they open.
let filesForNewEntry = null;

export async function showEntry(id) {
  const top = entryTop();
  let entry;
  try {
    entry = await api.getEntry(id);
  } catch (err) {
    document.title = 'Journal';
    top.main.append(err.status === 404
      ? el('p', { class: 'empty' }, "This entry doesn't exist, or it was deleted. A deleted entry can be brought back in ",
        el('a', { href: '/deleted' }, 'Recently deleted'), '.')
      : el('p', { class: 'empty' }, "This entry couldn't be loaded. Is the app still running?"));
    return;
  }
  await entryPage(top, entry);
}

// A new entry: the same page, empty, on the day (and in the journal) it was opened from.
// Nothing is made until something is written in it; from then on it is an entry like any
// other, and the address becomes its own.
export async function showNewEntry() {
  const params = new URLSearchParams(location.search);
  const day = isDay(params.get('day') ?? '') ? params.get('day') : today();
  const time = new Date().toISOString();
  const top = entryTop();
  const files = filesForNewEntry;
  filesForNewEntry = null;
  // Its journal: the one it was opened from, else General (the server's choice when none
  // is given, so writing can start before the list of journals is here).
  const wanted = params.get('journal') || undefined;
  await entryPage(top, {
    id: null, day, title: '', body: '', journal_id: wanted, journal_name: 'General', written_at: time, updated_at: time,
  }, { files });
}

// The bar at the top: back to the day, the save status and Delete.
// An entry opens in the Journal's main panel, with Go to a date and the small month staying
// on the right (2026-12-01, the owner's wish), as on a day's page.
function entryTop() {
  const status = el('span', { class: 'save-status', role: 'status' });
  const actions = el('div', { class: 'note-bar-actions' }, status);
  const back = el('a', { class: 'back-link', href: '/journal', 'aria-label': 'Back to Journal' }, icon('back'), 'Journal');
  const aside = el('aside', { class: 'journal-aside' });
  // On a phone the small month waits behind a button, as on a day's page.
  const monthToggle = el('button', {
    type: 'button', class: 'button button-quiet month-toggle', 'aria-label': 'Show the month', 'aria-expanded': 'false',
    onclick: () => monthToggle.setAttribute('aria-expanded', String(aside.classList.toggle('is-open'))),
  }, icon('calendar'));
  const main = el('div', { class: 'journal-main journal-entry' }, el('header', { class: 'note-bar' }, back, actions, monthToggle));
  app.className = 'page page-journal';
  screen.replaceChildren(el('div', { class: 'journal-layout' }, main, aside));
  return { status, actions, back, main, aside };
}

// The right side of an entry's page: Go to a date, and the month of the entry's day.
function entryAside(aside, day) {
  const month = miniMonth(day, null);
  aside.replaceChildren(goToDate(null), month.box);
  void month.draw();
}

async function entryPage({ status, actions, back, main, aside }, entry, { files = null } = {}) {
  back.setAttribute('href', `/journal/${entry.day}`);
  entryAside(aside, entry.day);
  back.lastChild.replaceWith(`Journal · ${weekdayName(entry.day, 'short')}, ${longDate(entry.day)}`);

  const words = el('dd', {}, wordsLabel(plainText(entry.body)));
  const edited = el('dd', {}, timeAgo(entry.updated_at));
  const linked = el('div', {}, ...(entry.id ? [linkedFromSection('entry', entry.id)] : []));
  // A new entry is made by its first save, with everything written so far; the saves
  // after it change it. (Saves go one after another, so it is made once.)
  const save = async (changes, options) => {
    if (entry.id) return api.updateEntry(entry.id, changes, options);
    const made = await api.createEntry({
      day: entry.day, journal_id: entry.journal_id, title: changes.title ?? '', body: changes.body ?? '',
    }, options);
    // Still on it (not made on the way out to another page): the address becomes its own.
    if (location.pathname === '/journal/new') history.replaceState(null, '', `/journal/entries/${made.id}`);
    linked.replaceChildren(linkedFromSection('entry', made.id));
    return made;
  };
  // Its tags (module tags): under its time and journal. A new entry gets the row once it is made.
  const tagPlace = el('div', { class: 'entry-tags' });
  let tagsRow = null;
  const showTags = (id) => { tagsRow = tagRow('entry', id); tagPlace.replaceChildren(tagsRow.element); };
  if (entry.id) showTags(entry.id);
  const saver = makeSaver(save, {
    status,
    onSaved: (saved) => {
      entry = saved;
      edited.textContent = timeAgo(entry.updated_at);
      if (tagsRow) void tagsRow.refresh(); else if (entry.id) showTags(entry.id); // a #word typed or taken out
    },
  });
  const clock = setInterval(() => { edited.textContent = timeAgo(entry.updated_at); }, 30_000);

  // Delete: saves what was typed first, then marks the entry deleted and goes back to its
  // day, which offers Undo. A new entry with nothing written goes back with nothing made.
  const deleteButton = el('button', {
    type: 'button', class: 'button button-quiet',
    onclick: async () => {
      deleteButton.disabled = true;
      try {
        if (!(await saver.settled())) throw new Error('not saved');
        if (entry.id) setFlash({ kind: 'entry', ...(await api.deleteEntry(entry.id)) });
        await navigate(`/journal/${entry.day}`);
      } catch {
        deleteButton.disabled = false;
        status.textContent = "Couldn't delete. Is the app still running?";
      }
    },
  }, icon('trash'), 'Delete');
  // Share to Group Circle (2026-11-19, the owner's wish): opens the Circle with this entry's words, to check before posting.
  if (moduleOn('group')) {
    actions.append(el('button', { type: 'button', class: 'button button-quiet share-to-group', onclick: async () => {
      await saver.settled();
      const words = [entry.title?.trim(), plainText(entry.body).trim()].filter(Boolean).join('\n\n');
      startGroupDraft(words, 'Journal');
    } }, icon('group'), 'Share to Group Circle'));
  }
  // Tell Daniel (2026-11-19, the owner's wish): a problem or a question about this entry, with its words.
  const tell = tellDanielButton({ place: 'journal', items: async () => {
    await saver.settled();
    return [{ key: 'title', label: 'Title', value: entry.title?.trim() }, { key: 'words', label: 'The words', value: plainText(entry.body).trim().slice(0, 6000) }];
  } });
  if (tell) actions.append(tell);
  actions.append(deleteButton);

  const title = titleField({
    value: entry.title,
    onInput: (value) => { document.title = titleOf({ title: value }); saver.change('title', value); },
    onEnter: () => editor.focus(),
  });
  // Its time, and its journal: choosing another moves it there (a new one is made there).
  // The choice comes in when the list of journals does; the page doesn't wait for it.
  const journalPlace = el('span', {}, entry.journal_name);
  const meta = el('p', { class: 'entry-meta' }, clockTime(entry.written_at), ' · ', journalPlace);
  api.listJournals().then((journals) => {
    const chosen = journals.find((j) => j.id === entry.journal_id) ?? journals.find((j) => j.is_general);
    if (!entry.id) entry.journal_id = chosen?.id;
    journalPlace.replaceChildren(journalPicker(journals, chosen?.id, (journalId) => {
      if (entry.id) saver.change('journal_id', journalId);
      else entry.journal_id = journalId;
    }));
  }).catch(() => {});

  const bodyPlace = el('div', { class: 'note-body-place' });
  const editor = createEditor(bodyPlace, entry.body, {
    onChange: (markdown, text) => { words.textContent = wordsLabel(text); saver.change('body', markdown); suggested?.changed(); },
    onFileProblem: (message) => { status.textContent = message; },
  });
  // Names in its words that are not links yet, and tags named in them: offered in one box under the words.
  const suggested = suggestBox({ kind: 'entry', id: () => entry.id, editor, tagsRow: () => tagsRow });
  const stopDrops = catchPageDrops(editor);
  onLeave(async () => { suggested.close(); tagsRow?.close(); await saver.close(); clearInterval(clock); stopDrops(); editor.destroy(); });

  document.title = entry.id ? titleOf(entry) : 'New entry';
  main.append(
    title.field,
    meta,
    tagPlace,
    bodyPlace,
    suggested.element,
    el('section', { class: 'note-info', 'aria-label': 'Info' },
      el('dl', {},
        el('dt', {}, 'Count'), words,
        el('dt', {}, 'Written'), el('dd', {}, `${longDate(entry.day)}, ${clockTime(entry.written_at)}`),
        el('dt', {}, 'Edited'), edited,
      )),
    linked,
  );
  title.grow();
  if (entry.id) {
    showTaskAt(editor);
    void suggested.look();
  } else {
    // A new entry starts with the cursor in its title, as a new note does (2026-11-11, the owner's wish); Enter goes on to the text.
    title.field.focus();
    if (files?.length) addFiles(editor, files);
  }
}
