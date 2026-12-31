// The answer beside the page (2026-12-26, the owner: "yes, let's see it please"). What you type in Ask your Advisor on top of a
// page is answered in a white box at the right of that same page, and the page makes room for it: nothing is covered. In a
// Destiny Quest step it stands where the right column is; in a narrow window it fills the page, on a phone the whole screen.
// It is an ordinary chat of Sovran Advisor's (it stands in your chats too): "Open the whole chat" goes on with it there.

import { el, icon } from './ui.js';

const BESIDE = 1180; // from here on the page and the answer fit side by side
let panel = null; // the open box: { node, id, busy, ask, close }

export function openAdvisorPanel(text, context) {
  panel ??= makePanel();
  panel.ask(text, context);
}

// Another page opens: the answer stays beside it, except on Sovran Advisor's own page, which holds the whole chat.
export function advisorPanelLeaves(path) {
  if (panel && /^\/assistant(\/|$)/.test(path)) panel.close();
}

function makePanel() {
  const root = document.documentElement;
  const page = document.getElementById('app');
  const thread = el('div', { class: 'ask-panel-thread', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation' });
  // Ask again, after signing in under an answer that couldn't come (assistant.js signInHere).
  thread.addEventListener('sovran-ask-again', (e) => { ask(e.detail.text, { path: location.pathname, title: document.title }); });
  const problem = el('p', { class: 'ask-panel-problem', role: 'alert' });
  const input = el('textarea', { rows: 1, 'aria-label': 'Write to your Advisor', placeholder: 'Write to your Advisor', maxlength: 20000,
    onkeydown: (event) => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); write(); } } });
  const sendButton = el('button', { type: 'submit', class: 'ask-panel-send', 'aria-label': 'Send' }, icon('up'));
  const whole = el('a', { class: 'ask-panel-whole', href: '/assistant' }, 'Open the whole chat');
  const node = el('aside', { class: 'ask-panel', 'aria-label': 'Sovran Advisor' },
    el('header', {}, el('b', {}, 'Sovran Advisor'), whole,
      el('button', { type: 'button', class: 'ask-panel-close', 'aria-label': 'Close', onclick: () => close() }, icon('close'))),
    thread, problem,
    el('form', { class: 'ask-panel-write', onsubmit: (event) => { event.preventDefault(); write(); } }, input, sendButton));
  const self = { node, id: null, busy: false, ask, close };

  // Where it stands: over a step's right column, beside the page, or on top of it where there is no room.
  let column = null;
  function place() {
    const side = document.querySelector('#app .of-cols:not(.no-right) > .of-side');
    column = innerWidth > 1080 && side ? side : null;
    root.dataset.ask = column ? 'column' : innerWidth >= BESIDE ? 'beside' : 'over';
    whole.textContent = column ? 'Whole chat' : 'Open the whole chat';
    const box = column?.getBoundingClientRect();
    for (const [name, value] of Object.entries({ top: box?.top, left: box?.left, width: box?.width, height: box?.height })) node.style.setProperty(`--ask-${name}`, value == null ? '' : `${Math.round(value)}px`);
    sized.disconnect();
    if (column) sized.observe(column);
  }
  let first = true;
  const sized = new ResizeObserver(() => { if (first) { first = false; return; } first = true; place(); });
  const drawn = new MutationObserver(() => { if (document.querySelector('#app .of-cols:not(.no-right) > .of-side') !== column) place(); });
  const onEsc = (event) => { if (event.key === 'Escape' && !event.defaultPrevented && node.contains(document.activeElement)) close(); };

  function close() {
    node.remove();
    drawn.disconnect();
    sized.disconnect();
    removeEventListener('resize', place);
    document.removeEventListener('keydown', onEsc);
    delete root.dataset.ask;
    panel = null;
    dispatchEvent(new Event('resize')); // the page has its width back
  }

  function write() {
    const text = input.value.trim();
    if (!text || self.busy) return;
    input.value = '';
    ask(text, { path: location.pathname, title: document.title });
  }

  async function ask(text, context) {
    input.focus({ preventScroll: true });
    if (self.busy) { input.value = text; return; } // one at a time: it waits in the box
    self.busy = true;
    sendButton.disabled = true;
    problem.textContent = '';
    const { assistantApi, bubble, streamAnswer } = await import('./assistant.js');
    const answer = { role: 'assistant', text: '', state: 'answering', created_at: new Date().toISOString(), steps: [], sources: [], cards: [] };
    let shown = bubble(answer);
    const question = el('p', { class: 'ask-panel-question' }, text);
    thread.append(question, shown);
    const redraw = () => {
      const next = bubble(answer, redraw, null, text);
      shown.replaceWith(next);
      shown = next;
    };
    (self.answers ??= []).push({ answer, redraw });
    // A newer version of a note took the place of one that still asked: that one's buttons go.
    const cardWas = (card) => {
      for (const a of self.answers) {
        const old = a.answer.cards.find((c) => c.id === card.id);
        if (old) { Object.assign(old, card); a.redraw(); }
      }
    };
    question.scrollIntoView({ block: 'start' });
    try {
      if (!self.id) { self.id = (await assistantApi.create()).id; whole.href = `/assistant/${self.id}`; }
      await streamAnswer(self.id, { text, context }, answer, (event) => { if (event?.type === 'card_was') cardWas(event.card); if (!event) redraw(); });
    } catch (err) {
      problem.textContent = err.message;
      answer.state = 'failed';
      redraw();
    }
    self.busy = false;
    sendButton.disabled = false;
  }

  document.body.append(node);
  drawn.observe(page, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', place);
  document.addEventListener('keydown', onEsc);
  place();
  dispatchEvent(new Event('resize')); // the page is narrower now: what it measured, it measures again
  return self;
}
