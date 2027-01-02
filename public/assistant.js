// The assistant (assistant/1): a chat where Claude Code answers, on the owner's own Claude
// plan, in its own folder for each conversation.
//   /assistant        a new chat, with example questions as chips; earlier chats beside it
//   /assistant/:id    one conversation: its history, and the next message carries it on
// The answer streams in word by word; Stop ends it (what came is kept). Under an answer,
// its steps (the tools it used, the files it made) are folded. Enter sends, Shift+Enter
// starts a new line.
// It reaches your notes, journal and tasks through the app's own tools (assistant/2):
// under an answer, the pages it used are Citations (each opens its page), and what it did
// or proposes is a card: a task you asked for is added at once (Undo); a change you did
// not ask for in so many words waits for Apply or Dismiss (then Undo). The Ask your
// Advisor box at the top of every page (public/shell.js) asks from that page, and its answer opens beside it (advisor-panel.js).

import { signInPart } from './ai-check.js';
import { exportLinks } from './assistant-exports.js';
import markdownit from '/vendor/markdown-it/index.mjs';
import { el, icon, request, undoBar, clockTime, showPicked } from './ui.js';
import { AI_NAMES, aiLabel } from './ai-names.js';
import { app, screen, onLeave, takeQuestion, takeDraft, navigate, refreshInboxCount } from './shell.js';
import { addDivider } from './col-divider.js';
import { startGroupDraft } from './group.js';
import { tellDanielButton } from './tell-daniel.js';
import { moduleOn } from './modules.js';
import { chatTree } from './chat-folders.js';
import { tagRow } from './tags.js';
import { dueLabel } from './due.js';
import { firstWordWords } from './spoken.js';
import { callControls } from './call.js';
import { pageField } from './chat-pages.js';

const markdown = markdownit({ html: false, linkify: true, breaks: true });
// A link to a page of the app opens it in the app; any other link opens beside the app.
const renderLink = markdown.renderer.rules.link_open ?? ((tokens, i, options, env, self) => self.renderToken(tokens, i, options));
markdown.renderer.rules.link_open = (tokens, i, options, env, self) => {
  if (!tokens[i].attrGet('href')?.startsWith('/')) {
    tokens[i].attrSet('target', '_blank');
    tokens[i].attrSet('rel', 'noopener noreferrer');
  }
  return renderLink(tokens, i, options, env, self);
};

export const assistantApi = {
  saveToInbox: (message, reopen) => request('POST', `/api/conversations/${message.conversation_id}/inbox`, { message_id: message.id, reopen }),
  list: () => request('GET', '/api/conversations'),
  create: (folderId = null) => request('POST', '/api/conversations', folderId ? { chat_folder_id: folderId } : {}),
  get: (id) => request('GET', `/api/conversations/${id}`),
  rename: (id, title) => request('PATCH', `/api/conversations/${id}`, { title }),
  remove: (id) => request('DELETE', `/api/conversations/${id}`),
  restore: (id) => request('POST', `/api/conversations/${id}/restore`, {}),
  stop: (id) => request('POST', `/api/conversations/${id}/stop`, {}),
  card: (id, what) => request('POST', `/api/assistant-actions/${id}/${what}`, {}),
};

const KIND_ICONS = { note: 'notes', 'journal entry': 'journal', person: 'person', company: 'person', 'key element': 'key_element', goal: 'goal', project: 'project', topic: 'topic', habit: 'habit' };

// The pages an answer used: each a Citation that opens its page.
function citations(sources) {
  if (!sources?.length) return null;
  return el('div', { class: 'citations', 'aria-label': 'Sources' },
    ...sources.map((s) => el('a', { class: 'citation', href: s.path }, icon(KIND_ICONS[s.kind] ?? 'notes'),
      el('span', { class: 'citation-title' }, s.title), el('span', { class: 'citation-kind' }, s.kind))));
}

// What a card is, in words ("Add a task: “Call the venue” · Tomorrow"): on the card, and said on a call (public/call.js).
export function cardWhat(card) {
  const asks = card.state === 'proposed';
  return {
    add_task: () => `${asks ? 'Add' : 'Added'} a task: “${card.title}”${/^\d{4}-/.test(card.after.due ?? '') ? ` · ${dueLabel(card.after.due)}` : ''}`,
    calendar_propose: () => `${card.after.move ? `${asks ? 'Move' : 'Moved'} “${card.after.was.title}” to` : `${asks ? 'Add' : 'Added'} “${card.after.title}”`} ${card.after.starts_at.slice(0, 10)} ${card.after.starts_at.slice(11)}–${card.after.ends_at.slice(11)}${card.after.where === 'google' ? ' in Google Calendar' : ''}${card.after.people?.length ? ` with ${card.after.people.map((p) => p.name).join(', ')}` : ''}${card.reason ? ` · ${card.reason}` : ''}`,
    board_draw: () => `${asks ? 'Draw' : 'Drew'} on the board “${card.after.board_title}”: ${[card.after.items.filter((i) => i.kind !== 'arrow').length ? `${card.after.items.filter((i) => i.kind !== 'arrow').length} new` : '', card.after.items.filter((i) => i.kind === 'arrow').length ? `${card.after.items.filter((i) => i.kind === 'arrow').length} arrow(s)` : ''].filter(Boolean).join(' and ')}${card.reason ? ` · ${card.reason}` : ''}`,
    mail_send: () => `${asks ? 'Send' : card.state === 'dismissed' ? 'Did not send' : 'Sent'} a mail to ${(card.after.to ?? []).join(', ')}: “${card.after.subject}”`,
    add_note: () => `${asks ? 'Add' : 'Added'} a note: “${card.title}”`,
    log_interaction: () => `${asks ? 'Log' : 'Logged'} ${card.after.kind === 'other' ? 'something' : `a ${card.after.kind}`} with ${card.after.name}: “${card.after.note}”${/^\d{4}-/.test(card.after.when ?? '') && card.after.when ? ` · ${dueLabel(card.after.when.slice(0, 10))}` : ''}`,
    append_to_journal: () => `${asks ? 'Write' : 'Wrote'} in your journal: “${card.title}”`,
    step: () => `${card.state === 'refused' ? 'Wanted to' : 'Wants to'}: ${card.title}${card.reason ? ` · ${card.reason}` : ''}`,
    plan: () => `${card.title}${card.reason ? ` · ${card.reason}` : ''}`,
    close_day: () => `Close ${dueLabel(card.after.day)} with the line “${card.after.line}”${card.after.highlight ? ` · Highlight ${({ done: 'done', not_done: 'not done', moved: 'moved' })[card.after.highlight]}` : ''}`,
    edit_note: () => `A change to “${card.title}”${card.reason ? `: ${card.reason}` : ''}`,
    change_task: () => (card.after.done === true ? `Tick “${card.title}”` : card.after.done === false ? `Untick “${card.title}”`
      : `Move “${card.title}” to ${card.after.due ? dueLabel(card.after.due) : 'no day'}`) + (card.reason ? ` · ${card.reason}` : ''),
  }[card.kind]();
}

// What it did, or proposes: a card with what it is, and Apply / Dismiss / Undo.
export function cardNode(card, changed) {
  const act = (what) => async () => {
    try { changed(await assistantApi.card(card.id, what)); } catch (err) { note.textContent = err.message; }
  };
  const note = el('p', { class: 'capture-problem', role: 'alert' });
  const what = cardWhat(card);
  const step = card.kind === 'step';
  const adds = ['add_task', 'add_note', 'append_to_journal', 'close_day', 'log_interaction', 'board_draw', 'calendar_propose'].includes(card.kind);
  const states = {
    done: '', proposed: 'Waiting for you', applied: card.kind === 'mail_send' ? 'Sent, with ten seconds to undo' : step ? 'Allowed' : adds ? 'Approved' : 'Applied',
    dismissed: step ? 'Not allowed' : adds ? (card.kind === 'add_note' && card.reason) || 'Not now' : 'Dismissed', // a note's reason: a newer version took its place
    undone: 'Taken back', refused: 'Never allowed',
  };
  // An approval card: Approve / Not now for what it would add, Allow once / No for a step
  // of its own, Apply / Dismiss for a change.
  const [yes, no] = card.kind === 'mail_send' ? ['Send', 'Dismiss'] : step ? ['Allow once', 'No'] : adds ? ['Approve', 'Not now'] : ['Apply', 'Dismiss'];
  const buttons = card.state === 'proposed'
    ? [el('button', { type: 'button', class: 'button', onclick: act('apply') }, yes),
      ...(card.kind === 'mail_send' ? [el('a', { class: 'button', href: `/mail?${new URLSearchParams({ thread: card.after.thread_id, draft: card.id })}` }, 'Edit')] : []),
      ...(step && card.after?.rule ? [el('button', { type: 'button', class: 'button', title: card.after.label, onclick: act('always') }, 'Always allow')] : []),
      el('button', { type: 'button', class: 'button button-quiet', onclick: act('dismiss') }, no)]
    : ['done', 'applied'].includes(card.state) && !step ? [el('button', { type: 'button', class: 'button button-quiet', onclick: act('undo') }, 'Undo')] : [];
  const preview = card.kind === 'edit_note' && card.state === 'proposed'
    ? [el('div', { class: 'action-preview' },
      ...(card.after.title !== card.before.title ? [el('p', { class: 'action-preview-title' }, card.after.title)] : []),
      el('p', { class: 'action-preview-text' }, card.after.body.length > 600 ? `${card.after.body.slice(0, 600)}…` : card.after.body))]
    : [];
  if (card.kind === 'board_draw' && card.state !== 'dismissed') {
    preview.push(el('div', { class: 'action-preview' },
      el('ul', { class: 'draw-list', 'aria-label': 'What it would draw' }, ...card.after.items.map((i) => el('li', {}, i.kind === 'arrow' ? `Arrow: ${i.label || 'from one card to another'}` : `${i.kind === 'text' ? 'Text' : 'Card'}: ${i.text}`))),
      ...(card.state !== 'proposed' ? [el('a', { href: `/boards/${card.after.board_id}` }, 'Open the board')] : [])));
  }
  if (card.kind === 'calendar_propose' && card.state !== 'dismissed') {
    const o = card.after.overlaps ?? [];
    preview.push(el('div', { class: 'action-preview' },
      el('p', { class: 'action-preview-text' }, card.after.where === 'google'
        ? `In Google Calendar${card.after.meet ? ', with a Meet link' : ''}. It goes to Google only when you approve; nothing exists until then.`
        : 'In your own calendar. Nothing exists until you approve.'),
      ...(o.length ? [el('p', { class: 'plan-warning', role: 'note' }, `It overlaps ${o.map((x) => `“${x.title}” (${x.starts_at.slice(11)}–${x.ends_at.slice(11)})`).join(', ')}.`)] : [])));
  }
  if (card.kind === 'mail_send' && card.state !== 'dismissed') preview.push(el('div', { class: 'action-preview' }, el('p', { class: 'action-preview-text' }, card.after.body.length > 600 ? `${card.after.body.slice(0, 600)}…` : card.after.body)));
  return el('div', { class: 'action-card', 'data-kind': card.kind, 'data-state': card.state, role: 'group', 'aria-label': what },
    el('p', { class: 'action-what' }, icon({ add_task: 'task', change_task: 'task', edit_note: 'notes', add_note: 'notes', append_to_journal: 'journal', log_interaction: 'log', mail_send: 'mail', calendar_propose: 'calendar', board_draw: 'board', step: 'lock', plan: 'planner', close_day: 'moon' }[card.kind]), el('span', {}, what),
      states[card.state] ? el('em', { class: 'plan-free' }, states[card.state]) : null),
    ...preview,
    ...(buttons.length ? [el('div', { class: 'action-buttons' }, ...buttons)] : []),
    note);
}

const STEP_NAMES = {
  Write: 'Wrote', Edit: 'Changed', MultiEdit: 'Changed', Read: 'Read', Bash: 'Ran', Glob: 'Looked for', Grep: 'Searched for', LS: 'Listed',
  WebFetch: 'Opened', WebSearch: 'Searched the web for', ToolSearch: 'Got its tools ready',
  mcp__app__docs_read: 'Read the help page', mcp__app__search_notes: 'Searched your notes for', mcp__app__read_note: 'Read', mcp__app__read_journal: 'Read your journal', mcp__app__list_tasks: 'Looked at your tasks', mcp__app__my_life: 'Looked at My Life', mcp__app__read_life_item: 'Read',
  mcp__app__add_task: 'Added a task', mcp__app__append_to_journal: 'Wrote in your journal', mcp__app__log_interaction: 'Logged an interaction', mcp__app__reconnect_list: 'Looked at who is due to reconnect',
  mcp__app__calendar_list: 'Looked at your calendar', mcp__app__calendar_propose: 'Proposed an event', mcp__app__board_read: 'Read a board', mcp__app__board_draw: 'Drew on a board', mcp__app__list_comments: 'Looked at the comments left for it', mcp__app__reply_to_comment: 'Answered a comment', mcp__app__mail_search: 'Searched your mail for', mcp__app__mail_read: 'Read a conversation', mcp__app__mail_draft: 'Drafted a mail', mcp__app__mail_to_task: 'Made a task of a mail',
  mcp__app__propose_note_edit: 'Proposed a change to a note', mcp__app__propose_task_change: 'Proposed a change to a task',
  mcp__library__library_overview: 'Read the Sovran Library’s overview', mcp__library__ask_library: 'Asked the Sovran Library', mcp__library__open_part: 'Opened a part of your design',
  mcp__library__search_teaching: 'Searched Daniel’s teaching for', mcp__library__read_teaching: 'Read one of Daniel’s teachings',
};

// The steps under an answer, folded: what it did, and the files it made.
function stepsNode(steps) {
  if (!steps.length) return null;
  const files = [...new Set(steps.map((s) => s.file).filter(Boolean))];
  return el('details', { class: 'chat-steps' },
    el('summary', {}, `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}${files.length ? ` · ${files.length === 1 ? '1 file' : `${files.length} files`}` : ''}`),
    el('ol', { class: 'chat-step-list' }, ...steps.map((s) => el('li', { class: 'chat-step', 'data-state': s.state },
      el('span', { class: 'chat-step-tool' }, STEP_NAMES[s.tool] ?? s.tool),
      s.detail ? el('code', { class: 'chat-step-detail' }, s.detail) : null,
      s.state === 'failed' ? el('span', { class: 'plan-free' }, ' · failed') : null,
      s.warning ? el('span', { class: 'plan-free chat-step-warning' }, ` · ${s.warning}`) : null))),
    ...(files.length ? [el('p', { class: 'chat-files' }, icon('notes'), files.join(', '))] : []));
}

const aiChip = (ai, words) => el('span', { class: 'chat-ai', 'data-ai': ai }, words);

// What to keep of a reply: the part selected inside it, else all of it. The title is its first line, without the marks.
function keepOf(message, body) {
  const selection = window.getSelection();
  const picked = selection && !selection.isCollapsed && body.contains(selection.anchorNode) && body.contains(selection.focusNode) ? selection.toString().trim() : '';
  const text = picked || message.text.trim();
  const first = text.split('\n').find((line) => line.trim()) ?? '';
  return { text, title: first.replace(/^[#>*\-\s\d.]+/, '').replace(/[*_`]/g, '').trim().slice(0, 80), part: Boolean(picked) };
}

// The whole chat up to this answer, for Tell Daniel (2026-12-14): only sent if the student ticks "Add the whole chat".
// The most recent part is kept when it is long.
function wholeChat(body) {
  const mine = body.closest('.chat-bubble');
  const all = mine?.parentElement ? [...mine.parentElement.querySelectorAll(':scope > .chat-bubble')] : [];
  const upTo = all.slice(0, all.indexOf(mine) + 1);
  if (upTo.length < 3) return { key: 'chat', value: null };
  let text = upTo.map((b) => `${b.dataset.role === 'user' ? 'You' : 'Sovran Advisor'}: ${b.querySelector('.chat-text')?.textContent.trim() ?? ''}`).join('\n\n');
  if (text.length > 18000) text = `…${text.slice(-18000)}`;
  return { key: 'chat', label: 'The whole chat', ask: 'Add the whole chat', hint: `All ${upTo.length} messages, so Daniel sees how it got here.`, value: text, extra: true };
}

const FILED_IN = {
  note: { name: 'a note', path: (id) => `/notes/${id}` },
  journal: { name: 'a journal entry', path: (id) => `/journal/entries/${id}` },
  task: { name: 'a task', path: (id) => `/tasks?open=${id}` },
};

// Under a finished reply: the chat through this reply goes to one Inbox card (made once, added to after), to be sorted later.
function keepButtons(message, body, question = '') {
  const result = el('span', { class: 'chat-keep-result', role: 'status' });
  async function save(button, reopen = false) {
    button.disabled = true;
    try {
      const saved = await assistantApi.saveToInbox(message, reopen);
      const filed = FILED_IN[saved.sorted_into];
      if (['sorted', 'done', 'trash'].includes(saved.status)) {
        const words = saved.status === 'trash' ? 'This chat’s Inbox card is in Trash.'
          : saved.status === 'done' ? 'This chat’s Inbox card was marked done.'
          : `This chat’s Inbox card was filed as ${filed?.name ?? 'an item'}.`;
        const open = filed && saved.sorted_id ? [' ', el('a', { href: filed.path(saved.sorted_id) }, 'Open filed item')] : [];
        result.replaceChildren(words, ...open, ' ', el('button', {
          type: 'button', class: 'button button-quiet', onclick: (event) => save(event.currentTarget, true),
        }, 'Return card to Inbox and save'));
        return;
      }
      const href = saved.snoozed ? '/inbox?view=snoozed' : `/inbox?c=${saved.capture_id}`;
      if (saved.status === 'already_saved') {
        await navigate(href);
        return;
      }
      refreshInboxCount();
      const words = saved.snoozed ? 'Updated the snoozed Inbox card.'
        : saved.status === 'saved' ? 'Saved chat to Inbox.' : 'Updated the existing Inbox card.';
      result.replaceChildren(words, ' ', el('a', { href }, saved.snoozed ? 'Open Snoozed' : 'Open Inbox card'));
    } catch (error) {
      result.textContent = `Couldn’t save the chat: ${error.message}`;
    } finally {
      button.disabled = false;
    }
  }
  const inbox = message.id ? el('button', {
    type: 'button', class: 'button save-chat-to-inbox', title: 'Save the conversation through this reply',
    onclick: (event) => save(event.currentTarget),
  }, icon('inbox'), 'Save chat to Inbox') : null;
  // Share to Group Circle (2026-11-19, the owner's wish): the reply (or the part you selected), to check before posting.
  const share = moduleOn('group') ? el('button', { type: 'button', class: 'button share-to-group', title: 'Share this reply (or the part you selected) with your group',
    onclick: () => startGroupDraft(keepOf(message, body).text, 'Sovran Advisor') }, icon('group'), 'Share to Group Circle') : null;
  // Tell Daniel (2026-11-19, the owner's wish): this answer (or the part you selected) with its question and what it used.
  const tell = tellDanielButton({ place: 'assistant', items: () => {
    const { text, part } = keepOf(message, body);
    return [
      { key: 'question', label: 'Your question', value: question.trim().slice(0, 6000) },
      { key: part ? 'answer_part' : 'answer', label: part ? 'The part of the answer you selected' : 'The answer', value: text.slice(0, 12000) },
      { key: 'used', label: 'What it looked at', value: [...(message.steps ?? []).map((s) => [STEP_NAMES[s.tool] ?? s.tool, s.detail].filter(Boolean).join(': ') + (s.state === 'failed' ? ' (failed)' : '')),
        ...(message.sources ?? []).map((src) => src.title || src.path)].slice(0, 30) },
      { key: 'model', label: 'Answered by', value: [message.ai, message.model].filter(Boolean).join(' ') },
      ...(message.state === 'failed' ? [{ key: 'ended', label: 'How it ended', value: 'The answer stopped with an error.' }] : []),
      wholeChat(body),
    ];
  } });
  return el('div', { class: 'chat-keep', role: 'group', 'aria-label': 'Reply actions' }, inbox, share, tell, result);
}

// How a turn of a call went (advanced/voice/3-6), under your words and under its answer: said on a call, where the answer
// came from, the line it said while it thought, and the time to its first word (Metric chips).
function callMarkNodes(mark) {
  if (!mark) return [];
  if (mark.said) return [el('p', { class: 'chat-call-mark' }, icon('phone'), 'Said on a call')];
  return [el('p', { class: 'chat-call-mark' }, icon('phone'), 'Voice call',
    el('span', { class: 'metric-chip' }, mark.source === 'data' ? 'from your data, no model' : 'Sovran Advisor'),
    ...(mark.first_word_ms != null ? [el('span', { class: 'metric-chip' }, firstWordWords(mark.first_word_ms))] : []),
    ...(mark.first_word_ms != null && !mark.warm ? [el('span', { class: 'metric-chip' }, 'cold start')] : [])),
  ...(mark.filler ? [el('p', { class: 'chat-call-mark' }, `Said while it thought: “${mark.filler}”`)] : [])];
}

// Several cards waiting at once (a plan of many moves): one button applies every one still waiting, in order. Dismiss on a
// card takes that one off first: leave what you want, then one click. Never for a mail to send or a step of its own.
export function applyAllButton(cards, changed) {
  const waiting = cards.filter((card) => card.state === 'proposed' && !['mail_send', 'step'].includes(card.kind));
  if (waiting.length < 2) return null;
  const note = el('span', { class: 'capture-problem', role: 'alert' });
  return el('div', { class: 'action-buttons action-all' },
    el('button', { type: 'button', class: 'button', onclick: async (event) => {
      event.currentTarget.disabled = true;
      let last = null;
      try { for (const card of waiting) { last = await assistantApi.card(card.id, 'apply'); Object.assign(card, last); } } catch (err) { note.textContent = err.message; }
      changed(last);
    } }, `Apply all ${waiting.length}`),
    el('span', { class: 'suggest-status' }, 'Dismiss any you don’t want first.'), note);
}

// A bubble: yours on the right, the assistant's on the left with its label.
// A sign-in that ran out (2026-12-31, the owner: "Sovran Central should lead, do as much of the work as possible for
// the student, and then tell them exactly what they need to do"): the answer that says so carries the Sign in button
// itself (ai-check.js), so no one goes looking in Settings; once signed in, Ask again sends the same question. Only
// under the newest answer of a chat (drawThread takes it off older ones).
const SIGNED_OUT = /^Sovran Advisor couldn['’]t answer: (Claude|ChatGPT) needs you to sign in again\./;
const SETTINGS_WAY = / Open Settings › Sovran Advisor’s AI, press Check, then press Sign in to (Claude|ChatGPT)\./;
function signInHere(message, question) {
  const said = message.state === 'failed' && String(message.text ?? '').match(SIGNED_OUT);
  if (!said) return [];
  const provider = said[1] === 'ChatGPT' ? 'codex' : 'claude';
  const part = signInPart({ provider, program: provider === 'codex' ? 'Codex' : 'Claude Code' }, {
    done: (name) => [
      el('p', { class: 'ai-check-title' }, `✓ You’re signed in to ${name}.`),
      ...(question ? [el('button', { type: 'button', class: 'button', onclick: (e) => {
        e.currentTarget.disabled = true;
        e.currentTarget.dispatchEvent(new CustomEvent('sovran-ask-again', { bubbles: true, detail: { text: question } }));
      } }, 'Ask again')] : [el('p', {}, 'Ask your question again.')]),
    ],
  });
  return [el('div', { class: 'chat-signin' }, part)];
}

export function bubble(message, changed = () => {}, mark = null, question = '') {
  if (message.role === 'user') {
    return el('div', { class: 'chat-bubble is-user', 'data-role': 'user' }, el('p', { class: 'chat-text' }, message.text),
      ...(message.context ? [el('a', { class: 'chat-context', href: message.context.path }, 'Asked on: ', message.context.title || message.context.path)] : []),
      ...callMarkNodes(mark));
  }
  const signIn = signInHere(message, question);
  const body = el('div', { class: 'chat-text' });
  // With the button right here, the way through Settings needn't be read.
  body.innerHTML = markdown.render(signIn.length ? message.text.replace(SETTINGS_WAY, '') : message.text);
  // Short table cells keep their words on one line ("4. Reconnect", 2026-11-11, the owner's wish).
  for (const cell of body.querySelectorAll('td')) if (cell.textContent.trim().length <= 24) cell.classList.add('is-short');
  const node = el('div', { class: 'chat-bubble is-assistant', 'data-role': 'assistant', 'data-state': message.state },
    el('span', { class: 'chat-who' }, icon('assistant'), 'Sovran Advisor',
      ...(aiLabel(message) && !(mark && mark.source === 'data') ? [el('span', { class: 'plan-free' }, ' · '), aiChip(message.ai, aiLabel(message))] : []),
      el('span', { class: 'plan-free' }, ` · ${clockTime(message.created_at)}`)),
    body,
    ...(message.state === 'answering' ? [el('span', { class: 'chat-working', 'aria-label': 'Answering' }, '…')] : []),
    ...(message.state === 'stopped' ? [el('p', { class: 'chat-note' }, 'Stopped.')] : []),
    ...signIn,
    exportLinks(message, body),
    ...(message.state === 'answering' || !message.text?.trim() ? [] : [keepButtons(message, body, question)]),
    ...callMarkNodes(mark),
    citations(message.sources),
    ...(message.cards ?? []).map((card) => cardNode(card, (next) => { Object.assign(card, next); changed(); })),
    ...[applyAllButton(message.cards ?? [], () => changed())].filter(Boolean),
    stepsNode(message.steps));
  return node;
}

// Sends a question and fills `answer` in as it streams. changed(event) after each event, changed() once per piece that came:
// the time to draw. The chat page and the answer beside a page (public/advisor-panel.js) both read it here.
export async function streamAnswer(id, asked, answer, changed) {
  const res = await fetch(`/api/conversations/${id}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(asked) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'The assistant could not answer.');
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line);
      if (event.type === 'text') answer.text += event.text;
      else if (event.type === 'step') answer.steps.push(event.step);
      else if (event.type === 'card') {
        const known = answer.cards.findIndex((c) => c.id === event.card.id);
        if (known >= 0) answer.cards[known] = event.card; else answer.cards.push(event.card);
      } else if (event.type === 'step_done') {
        const step = answer.steps.find((s) => s.id === event.id);
        if (step) step.state = event.error ? 'failed' : 'done';
      } else if (event.type === 'done') Object.assign(answer, event.message);
      changed(event);
    }
    changed();
  }
}

export async function showAssistant(id) {
  document.title = 'Sovran Advisor';
  app.className = 'page page-wide assistant-page';
  let conversation = null;
  let answering = false;
  let left = false;
  let chosen = ''; // the AI chosen in Settings now (claude or codex)
  // A new chat started with New chat here on a folder (/assistant?folder=<id>) goes into that folder.
  const startFolder = id ? null : new URLSearchParams(location.search).get('folder');
  onLeave(() => { left = true; });

  const list = el('nav', { class: 'chat-list', 'aria-label': 'Your chats' });
  const thread = el('div', { class: 'chat-thread', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation' });
  // The end of the conversation stays in view when the room for it changes (the lines above it are drawn a moment later),
  // unless you have scrolled up to read.
  let atEnd = true;
  thread.addEventListener('scroll', () => { atEnd = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 40; });
  // Ask again, after signing in under an answer that couldn't come (signInHere): the same question, sent for them.
  thread.addEventListener('sovran-ask-again', (e) => { send(e.detail.text); });
  const roomChanged = new ResizeObserver(() => { if (atEnd) thread.scrollTop = thread.scrollHeight; });
  roomChanged.observe(thread);
  onLeave(() => roomChanged.disconnect());
  const input = el('textarea', { class: 'chat-input', 'aria-label': 'Message', rows: 5, placeholder: 'Ask Sovran Advisor', maxlength: 20000 });
  const pageBox = pageField(input); // [[ finds your own pages (public/chat-pages.js)
  onLeave(() => pageBox.menu.remove());
  const sendButton = el('button', { type: 'button', class: 'button chat-send', onclick: () => send(input.value) }, 'Send');
  const stopButton = el('button', { type: 'button', class: 'button chat-stop', hidden: true, onclick: () => stop() }, 'Stop');
  const problem = el('p', { class: 'capture-problem', role: 'alert' });
  // Model and effort (module ai-pick, ai-pick.js): two choices at the top of the chat, beside Wide view (2026-12-27, the owner's
  // wish: everything a line higher), kept for each chat.
  // Shown while the module is on; the choices are those of the AI that answers now (Claude or ChatGPT).
  const modelBox = el('select', { class: 'chat-pick-select', 'aria-label': 'Model' });
  const effortBox = el('select', { class: 'chat-pick-select', 'aria-label': 'Effort' });
  const pickRow = el('div', { class: 'chat-pick', hidden: true },
    el('label', { class: 'chat-pick-field' }, el('span', { class: 'chat-pick-label' }, 'Model'), modelBox),
    el('label', { class: 'chat-pick-field' }, el('span', { class: 'chat-pick-label' }, 'Effort'), effortBox));
  let pickOn = false;
  const fillPick = (box, options, value) => box.replaceChildren(...options.map((o) => el('option', {
    value: o.id, ...(o.id === value ? { selected: true } : {}) }, `${o.label} · ${o.hint}`)));
  async function drawPick() {
    try {
      const state = await request('GET', `/api/assistant/pick${conversation ? `?chat=${conversation.id}` : ''}`);
      pickOn = state.on;
      fillPick(modelBox, state.models, state.model);
      fillPick(effortBox, state.efforts, state.effort);
    } catch { pickOn = false; }
    pickRow.hidden = !pickOn;
  }
  const savePick = async () => {
    problem.textContent = '';
    try {
      await request('PUT', '/api/assistant/pick', { ...(conversation ? { chat: conversation.id } : {}), model: modelBox.value, effort: effortBox.value });
    } catch (err) { problem.textContent = err.message; }
  };
  modelBox.addEventListener('change', savePick);
  effortBox.addEventListener('change', savePick);
  const undoPlace = el('div', {});
  const where = el('div', { class: 'chat-where', hidden: true }); // the folder the open chat is in, Move to… and Link to… (drawWhere)
  const tagsPlace = el('div', { class: 'chat-tags', hidden: true }); // the open chat's tags (2026-12-27, the owner's wish; drawTags)
  let tagsOf = null; // the chat whose tags are drawn there
  // Wide view (2026-11-11, the owner's wish): the conversation in a large window over the page, its size
  // dragged at the corner, closed with the button, Esc or a click beside it. Remembered on this computer.
  const wideButton = el('button', { type: 'button', class: 'button button-quiet chat-wide-toggle', 'aria-pressed': 'false', onclick: () => setWide(!wide) });
  const backdrop = el('div', { class: 'chat-backdrop', hidden: true, onclick: () => setWide(false) });
  let wide = false;
  let chatLayout = null;
  const title = el('h1', { class: 'top-bar-title' }, 'Sovran Advisor');
  // What belongs to the open chat, on one line under the top one: where it is kept, Move to…, Link to…, Rename, Delete, its tags.
  const actions = el('span', { class: 'chat-actions' });
  const ofChat = el('div', { class: 'chat-of', hidden: true }, where, actions, tagsPlace);
  // New chat is the page's one red button, beside the title as on every section's page (2026-11-10, the owner's wish).
  const newChat = el('a', { class: 'button button-primary page-add', href: '/assistant' }, icon('plus'), 'New chat');
  // A voice call with Sovran Advisor (advanced/voice/3-7, public/call.js): a thin front over this chat.
  const call = callControls({
    conversationId: () => conversation?.id ?? null,
    ensureConversation: async () => {
      if (!conversation) {
        conversation = { ...(await assistantApi.create(startFolder)), messages: [] };
        history.replaceState(null, '', `/assistant/${conversation.id}`);
      }
      return conversation.id;
    },
    reload: async (conversationId) => {
      if (left) return;
      if (conversationId && conversationId !== conversation?.id) history.replaceState(null, '', `/assistant/${conversationId}`);
      await load(conversationId ?? conversation?.id ?? null);
    },
    ask: (text, onEvent) => send(text, null, { onEvent }),
    act: async (card, what) => { const next = await assistantApi.card(card.id, what); Object.assign(card, next); if (!left && conversation) await load(conversation.id); return card; },
    busy: () => answering,
    writeIn: (words) => { input.value = words; input.focus(); },
  });
  onLeave(() => call.end());

  screen.replaceChildren(
    el('header', { class: 'top-bar' }, title, newChat),
    // Your chats on the left, the chat on the right, each a panel of its own on the grey, like the Planner.
    chatLayout = el('div', { class: 'chat-layout' },
      list,
      backdrop,
      el('section', { class: 'chat-pane', 'aria-label': 'Chat' }, el('div', { class: 'chat-pane-bar' }, pickRow, wideButton), ofChat, thread,
        call.widget,
        el('div', { class: 'chat-composer' }, input, el('span', { class: 'chat-buttons' }, call.button, stopButton, sendButton)), problem)),
    undoPlace,
  );
  addDivider(chatLayout, list, { key: 'assistant.listWidth', cssVar: '--inbox-list-width' });

  function setWide(on) {
    wide = on;
    const pane = screen.querySelector('.chat-pane');
    pane.classList.toggle('is-wide', on);
    if (!on) { pane.style.width = ''; pane.style.height = ''; }
    backdrop.hidden = !on;
    wideButton.setAttribute('aria-pressed', String(on));
    wideButton.replaceChildren(icon(on ? 'close' : 'open'), on ? 'Close wide view' : 'Wide view');
    try { localStorage.setItem('assistant.wide', on ? '1' : ''); } catch { /* not kept: fine */ }
    thread.scrollTop = thread.scrollHeight;
  }
  const escape = (e) => { if (e.key === 'Escape' && wide) setWide(false); };
  document.addEventListener('keydown', escape);
  onLeave(() => document.removeEventListener('keydown', escape));
  let wasWide = false;
  try { wasWide = localStorage.getItem('assistant.wide') === '1'; } catch { /* none */ }
  setWide(wasWide && window.matchMedia('(min-width: 900px)').matches);

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); }
  });

  function setAnswering(on) {
    answering = on;
    stopButton.hidden = !on;
    sendButton.hidden = on;
  }

  let renaming = false; // the chat's name is being changed in the list: the list is not drawn over the box
  // Folders (public/chat-folders.js, 2026-12-14, as in APP Daniel): the Chats column is a tree of your folders, then the chats in none.
  const tree = chatTree({
    getCurrent: () => conversation,
    changed: async () => {
      if (conversation?.id) {
        const fresh = await assistantApi.get(conversation.id).catch(() => null);
        if (fresh) { conversation.chat_folder_id = fresh.chat_folder_id; conversation.links = fresh.links; }
      }
      await drawList();
    },
    problem: (text) => { problem.textContent = text; },
    undoPlace,
  });
  async function drawList() {
    let chats = [];
    try { chats = await assistantApi.list(); } catch { return; }
    if (renaming || tree.isEditing()) return;
    await tree.draw(list, chats);
    drawWhere();
    drawTags();
    showPicked(list);
  }
  // Where the chat open now is kept, above it: "In Clients › 2026" (a new chat from New chat here: the folder it goes into).
  // A chat with words in it also has Move to… and Link to… there.
  function drawWhere() {
    const folderId = conversation ? conversation.chat_folder_id : startFolder;
    const path = folderId ? tree.pathOf(folderId) : '';
    const movable = Boolean(conversation?.messages?.length);
    where.hidden = !path && !movable;
    ofChat.hidden = where.hidden;
    where.replaceChildren(
      ...(path ? [icon('folder'), el('span', {}, conversation ? 'In ' : 'New chat in '), el('b', {}, path)] : movable ? [el('span', {}, 'Not in a folder')] : []),
      ...(movable ? [tree.moveButton(conversation), ...tree.chatLinkControls(conversation)] : []));
  }

  // The tags of the open chat, on that line too, with + Tag. What Sovran Advisor saves for you from it carries them (tags.js).
  function drawTags() {
    const id = conversation?.messages?.length ? conversation.id : null;
    if (id === tagsOf) return;
    tagsOf = id;
    tagsPlace.hidden = !id;
    tagsPlace.replaceChildren(...(id ? [tagRow('chat', id, { onChange: () => { void drawList(); } }).element] : []));
  }

  function drawThread() {
    const messages = conversation?.messages ?? [];
    const marks = conversation?.call_marks ?? {};
    // The lines where a call went on in writing (advanced/voice/7), each after the last message before it.
    const written = Object.values(marks).filter((m) => m.written);
    // A new chat shows only the box to ask in (2026-11-10, the owner's wish).
    // Which AI it began with, at the top, and a line wherever it changed (before the question it answered).
    const nodes = [];
    const writtenLine = () => el('p', { class: 'chat-switch chat-call-written' }, icon('phone'), 'The call went on in writing.');
    // A call that went on in writing before anything was said still leaves its line.
    for (const w of written.filter((x) => !messages.length || x.created_at < messages[0].created_at)) nodes.push(writtenLine(w));
    let last = '';
    let lastWords = ''; // the model named last, so a change of model (ai-pick) gets its line too
    // A chat kept from the student's own AI app (chat-saves.js) says so at the top, with that AI when it is known.
    const kept = conversation?.origin === 'imported';
    if (kept) {
      const from = messages.find((m) => m.role === 'assistant' && AI_NAMES[m.ai]);
      nodes.push(el('p', { class: 'chat-switch chat-kept' }, 'Kept from go Sovran', ...(from ? [' · your chat in ', aiChip(from.ai, AI_NAMES[from.ai])] : [' · a chat in your own AI app'])));
      if (from) last = from.ai;
    }
    for (const m of messages) {
      if (m.role === 'assistant' && AI_NAMES[m.ai]) {
        const words = aiLabel(m);
        if (!last) nodes.unshift(el('p', { class: 'chat-switch', 'data-ai': m.ai }, 'Started with ', aiChip(m.ai, words)));
        else if (m.ai !== last || (m.model && lastWords && words !== lastWords)) {
          const line = el('p', { class: 'chat-switch', 'data-ai': m.ai }, 'Switched to ', aiChip(m.ai, words));
          const at = nodes.length && nodes.at(-1).dataset.role === 'user' ? nodes.length - 1 : nodes.length;
          nodes.splice(at, 0, line);
        }
        if (m.model) lastWords = words;
        else if (m.ai !== last) lastWords = '';
        last = m.ai;
      }
      nodes.push(bubble(m, () => drawThread(), marks[m.id], messages[messages.indexOf(m) - 1]?.role === 'user' ? messages[messages.indexOf(m) - 1].text : ''));
      const next = messages[messages.indexOf(m) + 1];
      for (const w of written.filter((x) => x.created_at >= m.created_at && (!next || x.created_at < next.created_at))) {
        nodes.push(writtenLine(w));
      }
    }
    // The Sign in button stands only under the newest answer: an older one's moment has passed.
    const bubbles = nodes.filter((n) => n.dataset?.role === 'assistant');
    for (const b of bubbles.slice(0, -1)) b.querySelector('.chat-signin')?.remove();
    thread.replaceChildren(...nodes);
    thread.hidden = !nodes.length;
    thread.scrollTop = thread.scrollHeight;
    title.textContent = 'Sovran Advisor'; // always the section's name; the chat open is marked in the list (2026-11-11, the owner's wish)
    document.title = conversation?.title ? `Sovran Advisor · ${conversation.title}` : 'Sovran Advisor';
    drawWhere();
    actions.replaceChildren(...(conversation?.messages.length ? [
      el('button', { type: 'button', class: 'button button-quiet', 'aria-label': 'Rename chat', onclick: () => startRename() }, 'Rename'),
      el('button', { type: 'button', class: 'button button-quiet', 'aria-label': 'Delete chat', onclick: () => remove() }, 'Delete'),
    ] : []));
  }

  // Rename: the chat's name in the list turns into a box; Enter keeps the new name, Esc leaves it as it was.
  function startRename() {
    const name = list.querySelector('.chat-list-item[aria-current="page"] .chat-list-name');
    if (!name || !conversation) return;
    const box = el('input', { type: 'text', class: 'chat-rename', 'aria-label': 'Chat name', maxlength: 80, value: conversation.title || '' });
    let done = false;
    renaming = true;
    const finish = async (keep) => {
      if (done) return;
      done = true;
      const wanted = box.value.trim();
      if (keep && wanted && wanted !== conversation.title) {
        try { conversation = { ...conversation, title: (await assistantApi.rename(conversation.id, wanted)).title }; } catch (err) { problem.textContent = err.message; }
      }
      renaming = false;
      drawThread();
      drawList();
    };
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); finish(true); }
      if (event.key === 'Escape') { event.preventDefault(); finish(false); }
    });
    box.addEventListener('blur', () => finish(true));
    box.addEventListener('click', (event) => event.preventDefault());
    name.replaceChildren(box);
    box.focus();
    box.select();
  }

  // Which AI answers next, named in the box to ask in.
  request('GET', '/api/assistant/ai').then((state) => {
    chosen = state.provider;
    input.placeholder = `Ask Sovran Advisor (${AI_NAMES[chosen] ?? 'Claude'})`;
  }).catch(() => {});

  async function load(conversationId) {
    conversation = conversationId ? await assistantApi.get(conversationId) : null;
    drawThread();
    drawList();
    drawPick();
    setAnswering(Boolean(conversation?.answering));
    if (conversation?.answering) follow();
  }

  // An answer still under way (started before this page opened): look again until it ends.
  async function follow() {
    while (!left && conversation) {
      await new Promise((done) => setTimeout(done, 1000));
      if (left) return;
      const now = await assistantApi.get(conversation.id).catch(() => null);
      if (!now) return;
      conversation = now;
      drawThread();
      if (!now.answering) { setAnswering(false); return; }
    }
  }

  async function send(text, context = null, { onEvent = () => {} } = {}) {
    if (answering || !text.trim()) return null;
    problem.textContent = '';
    if (!conversation) {
      conversation = { ...(await assistantApi.create(startFolder)), messages: [] };
      history.replaceState(null, '', `/assistant/${conversation.id}`);
      if (pickOn) await savePick(); // the choice made before the chat existed is now this chat's own
    }
    const pages = pageBox.pages();
    pageBox.clear();
    input.value = '';
    const asked = { role: 'user', text: text.trim(), context, created_at: new Date().toISOString(), steps: [] };
    const answer = { role: 'assistant', text: '', state: 'answering', ai: chosen, model: '', created_at: new Date().toISOString(), steps: [], sources: [], cards: [] };
    conversation.messages.push(asked, answer);
    conversation.title ||= asked.text.split('\n')[0].slice(0, 80);
    drawThread();
    drawList();
    setAnswering(true);
    let node = thread.lastElementChild;
    const redraw = () => {
      const next = bubble(answer, () => redraw(), null, asked.text);
      const open = node.querySelector('.chat-steps')?.open;
      if (open) next.querySelector('.chat-steps')?.setAttribute('open', '');
      node.replaceWith(next);
      node = next;
      thread.scrollTop = thread.scrollHeight;
    };
    try {
      await streamAnswer(conversation.id, { text, ...(context ? { context } : {}), ...(pages.length ? { pages } : {}) }, answer, (event) => {
        // A newer version of a note took the place of one that still asked, under an earlier answer: its buttons go at once.
        if (event?.type === 'card_was') {
          for (const m of conversation.messages) for (const c of m.cards ?? []) if (c.id === event.card.id) Object.assign(c, event.card);
          if (!left) { drawThread(); node = thread.lastElementChild; }
        }
        if (event) onEvent(event, answer); else if (!left) redraw();
      });
    } catch (err) {
      problem.textContent = err.message;
      answer.state = 'failed';
      if (!left) redraw();
    }
    setAnswering(false);
    // Drawn again: the answer now names its model. While the chat's name is being changed, the list and the cursor stay
    // where they are (the box would vanish under the person's typing); the rename draws the list when it is done.
    if (!left) { drawThread(); if (!renaming) { drawList(); if (!call.active()) input.focus(); } }
    return answer;
  }

  async function stop() {
    if (conversation) await assistantApi.stop(conversation.id).catch(() => {});
  }

  async function remove() {
    const gone = conversation;
    await assistantApi.remove(gone.id);
    history.pushState(null, '', '/assistant');
    await load(null);
    undoPlace.replaceChildren(undoBar(`“${gone.title || 'New chat'}” deleted.`, async () => {
      await assistantApi.restore(gone.id);
      history.pushState(null, '', `/assistant/${gone.id}`);
      await load(gone.id);
    }));
  }

  try {
    await load(id);
    // Words written in for you (the Quest page's starts): there to finish and send, not sent.
    const drafted = takeDraft();
    if (drafted) { input.value = drafted; input.focus(); input.setSelectionRange(drafted.length, drafted.length); return; }
    // A question asked from another page (askOnItsPage).
    const asked = id ? null : takeQuestion();
    if (asked) { await send(asked.text, asked.context); return; }
  } catch {
    conversation = null;
    drawThread();
    drawList();
    problem.textContent = id ? 'That chat is not here (it may have been deleted).' : '';
  }
  input.focus();
}
