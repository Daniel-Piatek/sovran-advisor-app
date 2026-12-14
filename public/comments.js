// Comments on a passage (advanced/writing/3): a small bar under the words you select (Highlight, Comment, Ask about this), and the note's threads below the text. Under
// every open comment one decision: ask Sovran Advisor now (its answer lands in the thread, signed) or leave it for later (its list).

import { el, icon, request, timeAgo } from './ui.js';
import { COLOURS } from './markdown-spans.js'; // COLOURS[5] is the yellow, as on the bar for how words look

export const AUTHORS = { me: 'You', assistant: 'Sovran Advisor' };

// One comment thread: the quoted words, the comment, the replies, and what can be done with it.
export function commentThread(thread, { onReply = () => {}, onAsk = () => {}, onLater = () => {}, onResolve = () => {}, onDelete = () => {}, asking = false, chat = '' } = {}) {
  const open = !thread.resolved;
  const decision = open && thread.ask !== 'answered' ? [
    el('button', { type: 'button', class: 'button', disabled: asking || thread.ask === 'asked', onclick: onAsk }, asking || thread.ask === 'asked' ? 'Asking Sovran Advisor…' : 'Ask Sovran Advisor now'),
    el('button', { type: 'button', class: 'button button-quiet', 'aria-pressed': String(thread.ask === 'later'), disabled: thread.ask === 'later' || asking, onclick: onLater }, thread.ask === 'later' ? 'Later: on Sovran Advisor’s list' : 'Later'),
  ] : [];
  const replyInput = el('input', { class: 'search-input', 'aria-label': 'Reply', placeholder: 'Reply', autocomplete: 'off' });
  return el('article', { class: `comment-thread${open ? '' : ' is-resolved'}`, 'data-comment': thread.id, 'data-ask': thread.ask, 'aria-label': `Comment on “${thread.anchor}”` },
    el('blockquote', { class: 'comment-quote' }, thread.anchor),
    el('p', { class: 'comment-body' }, el('strong', {}, `${AUTHORS[thread.author]} `), thread.body, el('span', { class: 'comment-when' }, ` · ${timeAgo(thread.created_at)}`)),
    ...thread.replies.map((r) => el('p', { class: 'comment-reply', 'data-author': r.author }, el('strong', {}, `${AUTHORS[r.author]} `), r.body, el('span', { class: 'comment-when' }, ` · ${timeAgo(r.created_at)}`))),
    ...(chat ? [el('a', { class: 'comment-chat', href: `/assistant/${chat}` }, 'See the turn in Sovran Advisor')] : []),
    ...(decision.length ? [el('div', { class: 'comment-decision', role: 'group', 'aria-label': 'What to do with this comment' }, ...decision)] : []),
    ...(open ? [el('form', { class: 'comment-reply-form', onsubmit: (event) => { event.preventDefault(); if (replyInput.value.trim()) onReply(replyInput.value.trim()); } }, replyInput,
      el('button', { type: 'submit', class: 'button button-quiet' }, 'Reply'))] : []),
    el('div', { class: 'comment-actions' },
      el('button', { type: 'button', class: 'button button-quiet', onclick: onResolve }, open ? 'Resolve' : 'Reopen'),
      el('button', { type: 'button', class: 'button button-quiet', onclick: onDelete }, 'Delete')));
}

// The pane under a note's text, and the Comment button beside a selection. setThreads(threads) tells the editor's underlines.
export function commentsPane({ noteId, setThreads = () => {} }) {
  const list = el('div', { class: 'comment-list' });
  const draftPlace = el('div', { class: 'comment-draft-place' });
  const problem = el('p', { class: 'capture-problem', role: 'alert' });
  const heading = el('h2', { class: 'comments-title' }, 'Comments');
  const pane = el('section', { class: 'comments-pane', 'aria-label': 'Comments', hidden: true }, heading, draftPlace, list, problem);
  // Selecting words shows a small bar of its own under them (D, 14 Dec 2026), apart from the bar for how words look:
  // Highlight, Comment and Ask about this, as on a report, without Tell Daniel.
  const quiet = (attrs, ...kids) => el('button', { type: 'button', class: 'button button-quiet', ...attrs }, ...kids);
  const highlightButton = quiet({ class: 'button button-quiet mark-bar-highlight', 'aria-label': 'Highlight the selected words' }, el('span', { class: `mark-bar-swatch hl-${COLOURS[5]}`, 'aria-hidden': 'true' }), 'Highlight');
  const button = quiet({ 'aria-label': 'Comment on the selected words' }, 'Comment');
  const askButton = quiet({ 'aria-label': 'Ask Sovran Advisor about the selected words' }, icon('assistant'), 'Ask about this');
  const bar = el('div', { class: 'mark-bar', role: 'group', 'aria-label': 'Highlight and comment', hidden: true }, highlightButton, button, askButton);
  bar.addEventListener('mousedown', (event) => event.preventDefault()); // the selection stays while a button is pressed
  document.body.append(bar);
  let selected = null;
  let threads = [];
  const asking = new Set();
  const chats = new Map(); // comment → the chat turn that answered it (until the page is left)

  const say = (message) => { problem.textContent = message ?? ''; };
  const guard = (fn) => async (...args) => { try { say(''); await fn(...args); } catch (err) { say(err.message || "That didn't go through."); } };

  function draw() {
    pane.hidden = threads.length === 0 && !draftPlace.childElementCount;
    list.replaceChildren(...threads.map((t) => commentThread(t, {
      asking: asking.has(t.id), chat: chats.get(t.id) ?? '',
      onReply: guard(async (body) => { await request('POST', `/api/comments/${t.id}/replies`, { body }); await refresh(); }),
      onAsk: guard(async () => {
        asking.add(t.id); draw();
        try {
          const done = await request('POST', `/api/comments/${t.id}/ask`, {});
          say('');
          chats.set(t.id, done.conversation_id);
        } finally { asking.delete(t.id); await refresh(); }
      }),
      onLater: guard(async () => { await request('PATCH', `/api/comments/${t.id}`, { ask: 'later' }); await refresh(); }),
      onResolve: guard(async () => { await request('PATCH', `/api/comments/${t.id}`, { resolved: !t.resolved }); await refresh(); }),
      onDelete: guard(async () => { await request('DELETE', `/api/comments/${t.id}`); await refresh(); }),
    })));
  }

  async function refresh() {
    try { threads = await request('GET', `/api/notes/${noteId}/comments`); } catch { return; }
    setThreads(threads);
    draw();
  }

  // Selecting words offers the bar; Comment or Ask about this opens a small form in the pane with the words quoted.
  const highlighted = (info) => {
    const type = info.view.state.schema.marks.highlight;
    return Boolean(type) && info.view.state.doc.rangeHasMark(info.from, info.to, type);
  };
  function select(info) {
    selected = info;
    if (!info) { bar.hidden = true; return; }
    highlightButton.hidden = !info.view?.state.schema.marks.highlight;
    highlightButton.lastChild.textContent = highlighted(info) ? 'Remove highlight' : 'Highlight';
    bar.hidden = false;
    bar.style.left = `${Math.max(8, Math.min(info.rect.left - bar.offsetWidth / 2, document.documentElement.clientWidth - bar.offsetWidth - 8))}px`;
    bar.style.top = `${info.rect.bottom + 6}px`;
  }
  // Highlight puts the yellow behind the words (the bar for how words look has the other colours); on highlighted words it takes it off.
  highlightButton.addEventListener('click', () => {
    if (!selected?.view) return;
    const { view, from, to } = selected;
    const type = view.state.schema.marks.highlight;
    const tr = highlighted(selected) ? view.state.tr.removeMark(from, to, type) : view.state.tr.removeMark(from, to, type).addMark(from, to, type.create({ name: COLOURS[5] }));
    view.dispatch(tr);
    bar.hidden = true;
  });
  function openForm(question) {
    if (!selected) return;
    const quote = selected;
    bar.hidden = true;
    const words = el('textarea', { class: 'detail-input', rows: 3, 'aria-label': question ? 'Your question' : 'Your comment', placeholder: question ? 'Ask Sovran Advisor about these words' : 'Your comment' });
    const form = el('form', { class: 'comment-draft', 'aria-label': question ? 'New question' : 'New comment', onsubmit: guard(async (event) => {
      event.preventDefault();
      if (!words.value.trim()) return;
      const made = await request('POST', `/api/notes/${noteId}/comments`, { anchor: quote.anchor, occurrence: quote.occurrence, body: words.value.trim() });
      draftPlace.replaceChildren();
      await refresh();
      if (!question) return;
      // Asked: the question is a comment, and Sovran Advisor answers it in its thread at once.
      asking.add(made.id); draw();
      try {
        const done = await request('POST', `/api/comments/${made.id}/ask`, {});
        chats.set(made.id, done.conversation_id);
      } finally { asking.delete(made.id); await refresh(); }
    }) },
    el('blockquote', { class: 'comment-quote' }, quote.anchor), words,
    el('div', { class: 'comment-actions' }, el('button', { type: 'submit', class: 'button' }, ...(question ? [icon('assistant'), 'Ask'] : ['Comment'])), el('button', { type: 'button', class: 'button button-quiet', onclick: () => { draftPlace.replaceChildren(); draw(); } }, 'Cancel')));
    draftPlace.replaceChildren(form);
    pane.hidden = false;
    form.scrollIntoView({ block: 'nearest' });
    words.focus();
  }
  button.addEventListener('click', () => openForm(false));
  askButton.addEventListener('click', () => openForm(true));

  // A click on an underlined passage brings its thread into view.
  function show(id) {
    const thread = list.querySelector(`[data-comment="${id}"]`);
    if (!thread) return;
    thread.scrollIntoView({ block: 'center' });
    thread.classList.add('is-found');
    setTimeout(() => thread.classList.remove('is-found'), 2500);
  }

  return { element: pane, refresh, select, show, destroy: () => bar.remove() };
}
