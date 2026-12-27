// Writing an email (2026-12-27, the owner's wish: the words get the room, and everything else steps back). One composer in three
// places: under the conversation you answer, large over Mail, or small in the corner, so other emails can be read meanwhile.
//   To, Cc, Bcc   public/mail-people.js: people and groups as chips. With a group, or more than two people, nobody sees the others
//                 unless you let them; the line under To says which it is.
//   The words     the app's own editor (public/editor.js, compact): how they look is at the words you select, and quietly at the
//                 foot. What you paste is tidied (public/paste-words.js).
//   Say it        you talk, and Sovran Advisor writes the email, or changes the one that stands there (mail-say.js); Undo takes it back.
//   The one line  To and Subject fold into it once you are into a long email.

import { el, icon, request, shortDate, clockTime } from './ui.js';
import { createEditor, dressWords, markdownOf, setMarkdown, isEmpty as noWords } from './editor.js';
import { tidyPaste, wordsAsMarkdown, apartFromQuote } from './paste-words.js';
import { peopleLine, groupBox } from './mail-people.js';
import { sealedFrame } from './sealed-frame.js';
import { listen, finish, cancel as stopListening } from './dictation.js';
import { moduleOn } from './modules.js';

const pad = (n) => String(n).padStart(2, '0');
const localTime = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Send later: tonight (until half past seven), tomorrow morning, Monday morning (unless that is tomorrow).
export function laterChoices(now = new Date()) {
  const day = (plus, hour) => { const d = new Date(now); d.setDate(d.getDate() + plus); d.setHours(hour, 0, 0, 0); return d; };
  const toMonday = ((8 - now.getDay()) % 7) || 7;
  return [
    ...(now.getHours() * 60 + now.getMinutes() < 19 * 60 + 30 ? [{ name: 'Tonight', at: day(0, 20) }] : []),
    { name: 'Tomorrow morning', at: day(1, 8) },
    ...(toMonday > 1 ? [{ name: 'Monday morning', at: day(toMonday, 8) }] : []),
  ];
}
// "tomorrow at 08:00", "on Monday, 4 January at 10:00"
export function whenWords(at, now = new Date()) {
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(at) - midnight(now)) / 86_400_000);
  return `${days === 0 ? 'today' : days === 1 ? 'tomorrow' : `on ${at.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`} at ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

// The one person or group in the book that a spoken name means: its whole name, or else the only one with that first name. Two that fit: nobody.
export function whoIs(name, { people = [], groups = [] }) {
  const plain = (v) => String(v ?? '').normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const asked = plain(name);
  if (!asked) return null;
  const all = [...groups.map((g) => ({ name: g.name, to: { group: g.id } })), ...people.map((p) => ({ name: p.name, to: { name: p.name, email: p.email.toLowerCase() } }))];
  const only = (fits) => { const found = all.filter(fits); return found.length === 1 ? found[0].to : found.length ? false : null; };
  return (only((x) => plain(x.name) === asked) ?? only((x) => x.to.email && plain(x.name.split(/\s+/)[0]) === asked)) || null;
}

const listOf = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[,;\s]+/)).filter(Boolean);

// draft: { to, cc, bcc, hide, subject, body_md | body, quote, remind_days, confirm, account_id, pixel_ready }.
// fresh: a new email (it can go large and into the corner, and hides people from each other); otherwise an answer.
export function composer(draft = {}, {
  onSend = () => {}, onLater = () => {}, onCancel = () => {}, onDiscard = null, onChange = null, onAllow = () => {}, onMode = () => {},
  canSend = true, accent = true, accounts = null, book = { people: [], groups: [] }, label = 'Your answer', replyingTo = null, fresh = false,
} = {}) {
  const changed = () => { drawPrivate(); onChange?.(); };
  const button = (name, drawing, onclick, attrs = {}) => el('button', { type: 'button', class: 'l-icon', 'aria-label': name, title: name, onclick, ...attrs }, icon(drawing));

  // ---- Who it goes to, and what it is about ----
  const line = (name, value) => peopleLine({ label: name, value: listOf(value), book, onChange: changed, onGroup: openGroup, onEnter: () => subject.focus() });
  const to = line('To', draft.to);
  const cc = line('Cc', draft.cc);
  const bcc = line('Bcc', draft.bcc);
  const more = el('button', { type: 'button', class: 'l-word l-more', onclick: () => { showCopies(true); cc.focus(); } }, 'Cc · Bcc');
  const showCopies = (on) => { cc.node.hidden = bcc.node.hidden = !on; more.hidden = on; };
  to.node.append(more);
  showCopies(!cc.isEmpty() || !bcc.isEmpty());
  // From: only with more than one address to choose from (accounts: [{ id, can_send, addresses: [{ email, name, main }] }]).
  const froms = (accounts ?? []).flatMap((a) => (a.addresses ?? [{ email: a.email, main: true }]).map((x) => ({ ...x, account: a })));
  const first = froms.find((f) => f.account.id === draft.account_id && f.email === draft.from) ?? froms.find((f) => f.account.id === draft.account_id) ?? froms[0];
  const from = froms.length > 1 ? el('select', { class: 'l-from', 'aria-label': 'From' }, ...froms.map((f, i) => el('option', { value: String(i), selected: f === first }, f.name ? `${f.name} · ${f.email}` : f.email))) : null;
  const sender = () => (from ? froms[Number(from.value)] : first);
  const subject = el('input', { class: 'l-input', 'aria-label': 'Subject', placeholder: 'Subject', value: draft.subject ?? '', autocomplete: 'off' });
  subject.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) { event.preventDefault(); view.focus(); } });

  // Nobody sees the others: for a new email to a group or to more than two people, unless you let them.
  const isMany = () => fresh && (to.groups() + cc.groups() > 0 || to.people().length + cc.people().length > 2);
  const privacy = el('div', { class: 'l-private', role: 'status', hidden: true });
  let hidden = true;
  let naming = false; // the people in To are getting a name, as a group
  function drawPrivate() {
    if (naming) return;
    const n = to.people().length + cc.people().length;
    privacy.hidden = !isMany();
    if (privacy.hidden) return;
    const loose = to.people().length;
    privacy.replaceChildren(
      el('span', {}, hidden ? 'Nobody sees the others.' : `All ${n} people see each other’s addresses.`),
      el('button', { type: 'button', class: 'l-word', onclick: () => { hidden = !hidden; changed(); } }, hidden ? 'Let them see each other' : 'Hide them'),
      ...(loose > 2 && !to.groups() ? [el('button', { type: 'button', class: 'l-word', onclick: nameGroup }, `Keep these ${loose} as a group`)] : []));
  }
  function nameGroup() {
    naming = true;
    const people = to.people();
    const done = () => { naming = false; drawPrivate(); };
    const keep = async () => {
      try {
        const group = await request('POST', '/api/mail/groups', { name: name.value, people });
        book.groups.push(group);
        naming = false;
        to.become([{ group: group.id }]);
        subject.focus();
      } catch (err) { say(err.message); }
    };
    const name = el('input', { class: 'l-group-name', 'aria-label': 'Name of the group', placeholder: 'Name, such as Family', autocomplete: 'off' });
    name.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); keep(); } else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); done(); } });
    privacy.replaceChildren(name, el('button', { type: 'button', class: 'l-word', onclick: keep }, `Keep these ${people.length} as a group`), el('button', { type: 'button', class: 'l-word', onclick: done }, 'Not now'));
    name.focus();
  }
  let groupOpen = null;
  function closeGroup() { groupOpen?.remove(); groupOpen = null; }
  function openGroup(group) {
    closeGroup();
    groupOpen = groupBox(group, { book, onClose: closeGroup, onChange: (people) => {
      for (const l of [to, cc, bcc]) if (people && l.value().includes(`group:${group.id}`)) l.become(people.map((p) => ({ ...p }))); else l.redraw();
      changed();
    } });
    head.append(groupOpen);
  }

  // ---- The words ----
  const start = draft.body_md ? { words: draft.body_md, quote: apartFromQuote(draft.body).quote } : (() => { const apart = apartFromQuote(draft.body); return { words: wordsAsMarkdown(apart.words), quote: apart.quote }; })();
  let quote = draft.quote ?? start.quote;
  const page = el('div', { class: 'l-page' });
  const said = el('p', { class: 'l-said', role: 'status', hidden: true }); // after Say it, until you write something yourself
  let placing = false; // its words are being put in
  const view = createEditor(page, start.words, { compact: true, label, placeholderText: 'Write, speak or paste', className: 'note-body l-body', transformPastedHTML: tidyPaste, onChange: () => { onChange?.(); fold(); if (!placing) said.hidden = true; } });
  const startWords = markdownOf(view);
  const quoted = el('div', { class: 'l-quote' });
  let quoteShown = false;
  function drawQuote() {
    const was = draft.quote || start.quote;
    quoted.hidden = !was;
    if (!was) return;
    quoted.replaceChildren(
      button(quoteShown ? 'Hide the email you’re answering' : 'Show the email you’re answering', 'more', () => { quoteShown = !quoteShown; drawQuote(); }, { 'aria-expanded': String(quoteShown), class: 'l-icon l-quote-open' }),
      ...(quoteShown ? [el('button', { type: 'button', class: 'l-word', onclick: () => { quote = quote ? '' : was; drawQuote(); onChange?.(); } }, quote ? 'Leave it out' : 'Put it back'),
        el('div', { class: `l-quoted${quote ? '' : ' is-out'}` }, was)] : []));
  }
  drawQuote();
  const paper = el('div', { class: 'l-paper' }, page, quoted);
  paper.addEventListener('mousedown', (event) => { if (event.target === paper || event.target === page) { event.preventDefault(); view.focus(); } });

  // ---- To and Subject in one line ----
  let mode = 'inline';
  const folded = el('button', { type: 'button', class: 'l-fold', hidden: true, title: 'Show To and Subject', onclick: () => { setFold(false); paper.scrollTop = 0; subject.focus(); } });
  const head = el('div', { class: 'l-head' },
    ...(from ? [el('div', { class: 'l-line l-from-line' }, el('span', { class: 'l-label', 'aria-hidden': 'true' }, 'From'), from)] : []),
    to.node, cc.node, bcc.node, privacy, el('div', { class: 'l-line l-subject' }, subject));
  function setFold(on) {
    folded.hidden = !on;
    head.hidden = on;
    if (on) folded.replaceChildren(...(to.isEmpty() ? [] : [`To ${to.words()} · `]), el('b', {}, subject.value || 'No subject yet'));
  }
  // Only in a window of its own, and only when there is enough to scroll that folding does not take the scroll away again.
  function fold() {
    if (mode === 'inline' || !seen.hidden) return;
    if (head.hidden) { if (paper.scrollTop <= 0) setFold(false); } else if (paper.scrollTop > 40 && paper.scrollHeight - paper.clientHeight > 190 && !head.contains(document.activeElement)) setFold(true);
  }
  paper.addEventListener('scroll', fold);

  // ---- See it as they will: exactly what is sent, on a computer and on a phone ----
  const seen = el('div', { class: 'l-seen', hidden: true });
  const eye = el('button', { type: 'button', class: 'l-tool', 'aria-pressed': 'false', title: 'See it the way they’ll get it', onclick: () => look(seen.hidden) }, icon('eye'), el('span', {}, 'See it as they will'));
  async function look(on) {
    if (on) {
      let html;
      try { ({ html } = await request('POST', '/api/mail/preview', { body_md: noWords(view) ? '' : markdownOf(view), quote })); } catch (err) { say(err.message); return; }
      const one = (where, cls) => el('div', { class: cls }, el('p', {}, where), el('article', {}, el('h3', {}, subject.value || 'No subject yet'), sealedFrame(html)));
      seen.replaceChildren(one('On a computer', 'is-wide'), one('On a phone', 'is-phone'));
    }
    seen.hidden = !on;
    paper.hidden = on;
    eye.setAttribute('aria-pressed', String(on));
    form.classList.toggle('is-seen', on);
    if (mode !== 'inline') setFold(on);
    if (!on) view.focus();
  }

  // ---- Say it: you talk, your Advisor writes ----
  const heard = el('textarea', { class: 'l-heard', rows: 3, 'aria-label': 'What you say' });
  const sayTitle = el('p', { class: 'l-say-title' });
  const sayState = el('span', { class: 'l-say-state', role: 'status' });
  const loud = el('span', { class: 'l-loud', 'aria-hidden': 'true' });
  const writeIt = el('button', { type: 'button', class: 'button', onclick: () => { if (hearing) finish(); else write(heard.value); } }, 'Write it');
  const saying = el('section', { class: 'l-say', 'aria-label': 'Say it', hidden: true },
    sayTitle, heard, el('div', { class: 'l-say-row' }, loud, sayState, button('Stop, and leave the email as it is', 'close', () => stopSaying()), writeIt));
  heard.addEventListener('keydown', (event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); event.stopPropagation(); writeIt.click(); } });
  let hearing = false;
  let escaped = false; // Escape has just stopped the listening: it does not close the email as well
  let turn = 0; // an answer that comes after you stopped it is let go
  const mic = moduleOn('voice') ? el('button', { type: 'button', class: 'l-tool l-mic', 'aria-label': 'Say it', 'aria-pressed': 'false', title: 'Talk, and your Advisor writes the email', onclick: () => (saying.hidden ? sayIt() : stopSaying()) }, icon('mic'), el('span', {}, 'Say it')) : null;
  function sayIt() {
    if (!seen.hidden) look(false);
    said.hidden = true;
    saying.hidden = false;
    mic.setAttribute('aria-pressed', 'true');
    sayTitle.textContent = noWords(view) ? 'Talk the way you talk. Your Advisor writes the email.' : 'Say what to change or add. Your Advisor does it.';
    heard.value = '';
    const mine = ++turn;
    hearing = true;
    drawSaying('Listening…');
    heard.focus();
    listen((state, words, level = 0) => {
      if (mine !== turn) return;
      loud.style.transform = `scale(${(0.5 + Math.min(1, level) * 0.8).toFixed(2)})`;
      if (state === 'listening') { if (words) { heard.value = words; heard.scrollTop = heard.scrollHeight; } return; }
      if (state === 'writing') { drawSaying('One moment…', true); return; }
      hearing = false;
      if (state === 'done') { heard.value = words; write(words); } else if (state === 'problem') { drawSaying(`${words} You can type it here instead.`); heard.focus(); } else { escaped = true; setTimeout(() => { escaped = false; }); stopSaying(); }
    });
  }
  function drawSaying(words, busy = false) {
    sayState.textContent = words;
    loud.hidden = !hearing || busy;
    heard.readOnly = hearing || busy;
    writeIt.disabled = busy;
  }
  function stopSaying() {
    turn++;
    hearing = false;
    stopListening();
    saying.hidden = true;
    mic?.setAttribute('aria-pressed', 'false');
    view.focus();
  }
  async function write(words) {
    if (!words.trim()) { drawSaying('Say or type what the email should say.'); return; }
    const mine = ++turn;
    drawSaying('Your Advisor is writing…', true);
    const was = { body: noWords(view) ? '' : markdownOf(view), subject: subject.value, to: to.isEmpty() };
    let made;
    try {
      made = await request('POST', '/api/mail/say', { said: words, body_md: was.body, subject: was.subject, to: to.words(), from: sender()?.name ?? '', answering: quote });
    } catch (err) { if (mine === turn) { drawSaying(err.message); heard.focus(); } return; }
    if (mine !== turn) return;
    stopSaying();
    const put = (body) => { placing = true; setMarkdown(view, body); placing = false; onChange?.(); };
    if (was.to && made.to) { const found = whoIs(made.to, book); if (found) to.become([found]); }
    if (!was.subject.trim() && made.subject) subject.value = made.subject;
    put(made.body_md);
    paper.scrollTop = 0;
    said.replaceChildren('Your Advisor wrote this from what you said.', el('button', { type: 'button', class: 'l-word', onclick: () => {
      if (was.to) to.become([]);
      subject.value = was.subject;
      put(was.body);
      said.hidden = true;
      view.focus();
    } }, was.body ? 'Put it back as it was' : 'Take it out'));
    said.hidden = false;
  }

  // ---- The foot: send, how words look, and what is seldom needed ----
  const say = (words) => { problem.textContent = words; };
  const problem = el('p', { class: 'capture-problem', role: 'alert' });
  const allow = el('p', { class: 'mail-allow', role: 'status' }, 'Sending needs your OK for “Send mail as you”. Google is asked for that one permission only, now. ',
    el('button', { type: 'button', class: 'button', onclick: () => onAllow(values()) }, 'Allow sending'));
  const send = el('button', { type: 'submit', class: `button l-send${accent ? ' button-primary' : ''}`, title: 'Send (⌘↵)' }, 'Send');
  const later = el('button', { type: 'button', class: 'button l-later', 'aria-label': 'Send later', title: 'Send later', 'aria-expanded': 'false', onclick: () => openLater(laterMenu.hidden) }, icon('down'));
  const laterMenu = el('div', { class: 'l-menu', role: 'menu', 'aria-label': 'Send later', hidden: true });
  function openLater(on) {
    laterMenu.hidden = !on;
    later.setAttribute('aria-expanded', String(on));
    if (!on) return;
    const go = (at) => { openLater(false); onLater(values(), say, at.toISOString()); };
    const soon = new Date(Date.now() + 3_600_000);
    const time = el('input', { type: 'datetime-local', class: 'l-when', 'aria-label': 'Day and time', value: localTime(soon), min: localTime(new Date()) });
    laterMenu.replaceChildren(
      ...laterChoices().map((c) => el('button', { type: 'button', role: 'menuitem', onclick: () => go(c.at) }, el('span', {}, c.name), el('small', {}, `${pad(c.at.getHours())}:00`))),
      el('button', { type: 'button', role: 'menuitem', onclick: (event) => {
        event.currentTarget.replaceWith(el('div', { class: 'l-when-line' }, time, el('button', { type: 'button', class: 'button', onclick: () => {
          const at = new Date(time.value);
          if (Number.isNaN(at.getTime()) || at <= new Date()) { say('Choose a time that is still to come.'); return; }
          go(at);
        } }, 'Send then')));
        time.focus();
      } }, el('span', {}, 'Pick a day and time')));
    laterMenu.querySelector('button').focus();
  }
  const tool = (id, name, face) => el('button', { type: 'button', class: 'l-icon', 'data-words': id, 'aria-label': name, title: name, onclick: () => dressWords(view, id) }, face);
  const tools = el('div', { class: 'l-format', role: 'group', 'aria-label': 'How the words look' },
    tool('bold', 'Bold', el('b', {}, 'B')), tool('italic', 'Italic', el('i', {}, 'I')), tool('underline', 'Underline', el('u', {}, 'U')), tool('bullets', 'Bullets', icon('bullets')), tool('numbers', 'Numbers', icon('numbers')));
  tools.addEventListener('mousedown', (event) => event.preventDefault()); // the words stay selected
  // Two switches, only a word each: a reminder, and (only with a public address for its picture) a read confirmation.
  const switchFor = (drawing, name, title, on, whenOn = name) => {
    const words = el('span', {});
    const node = el('button', { type: 'button', class: 'l-tool', 'aria-label': title, title, onclick: () => { set(node.getAttribute('aria-pressed') !== 'true'); onChange?.(); } }, icon(drawing), words);
    const set = (v) => { node.setAttribute('aria-pressed', String(v)); words.textContent = v ? whenOn : name; };
    set(on);
    return { node, on: () => node.getAttribute('aria-pressed') === 'true' };
  };
  const remind = switchFor('bell', 'Remind me', 'Remind me if there’s no answer in 3 days', Boolean(draft.remind_days), 'Reminds you in 3 days');
  const confirm = draft.pixel_ready ? switchFor('check', 'Read confirmation', 'Read confirmation', Boolean(draft.confirm)) : null;
  const status = el('span', { class: 'mail-draft-status', role: 'status' });
  const foot = el('div', { class: 'l-foot' },
    el('div', { class: 'l-sending' }, send, later, laterMenu), ...(mic ? [mic] : []), tools, remind.node, ...(confirm ? [confirm.node] : []), eye,
    status, ...(onDiscard ? [button('Throw this email away', 'trash', onDiscard, { class: 'l-icon l-bin' })] : []));

  // ---- Where it stands ----
  const small = button('', 'grow', () => setMode({ inline: 'large', corner: 'large', large: fresh ? 'corner' : 'inline' }[mode]), { class: 'l-icon l-size' });
  function drawSize() {
    const words = mode !== 'large' ? 'Make it large' : fresh ? 'Put it in the corner' : 'Put it back under the email';
    small.setAttribute('aria-label', words);
    small.title = words;
    small.replaceChildren(icon(mode === 'large' ? 'shrink' : 'grow'));
  }
  drawSize();
  const shutButton = button('Close. It’s kept in Drafts', 'close', onCancel);
  const form = el('form', { class: 'mail-window is-inline', 'aria-label': 'Write a mail', autocomplete: 'off', onsubmit: (event) => { event.preventDefault(); if (!send.disabled) { say(''); onSend(values(), say); } } },
    ...(replyingTo ? [el('p', { class: 'mail-replying-to', role: 'status' }, replyingTo.all ? 'To everyone on the email from ' : 'To the email from ', el('strong', {}, replyingTo.name), replyingTo.sent_at ? ` · ${shortDate(replyingTo.sent_at)} ${clockTime(replyingTo.sent_at)}` : '')] : []),
    folded, head, el('div', { class: 'l-corner' }, small, shutButton), paper, seen, saying, said, allow, problem, foot);
  const dim = el('div', { class: 'l-dim', onmousedown: () => onCancel() });
  let home = null; // where an answer goes back to
  const behind = (on) => document.querySelector('.layout')?.toggleAttribute('inert', on);
  function setMode(next) {
    if (mode === 'inline' && next !== 'inline') home = form.parentNode;
    mode = next;
    form.classList.remove('is-inline', 'is-large', 'is-corner');
    form.classList.add(`is-${next}`);
    drawSize();
    behind(next === 'large');
    if (next === 'large') document.body.append(dim); else dim.remove();
    if (next === 'inline') home?.append(form); else if (form.parentNode !== document.body) document.body.append(form); else if (next === 'large') dim.after(form);
    if (!seen.hidden) look(false);
    setFold(next === 'corner' && !to.isEmpty() && Boolean(subject.value));
    onMode(next);
    view.focus();
  }

  const values = () => ({
    to: to.value(), cc: cc.value(), bcc: bcc.value(), hide: isMany() && hidden, ...(sender() ? { account_id: sender().account.id, from: sender().email } : draft.account_id ? { account_id: draft.account_id } : {}), subject: subject.value,
    body_md: noWords(view) ? '' : markdownOf(view), quote, remind_days: remind.on() ? 3 : 0, confirm: Boolean(confirm?.on()),
  });
  const allowed = (ok) => { allow.hidden = ok; send.disabled = later.disabled = !ok; };
  if (from) from.addEventListener('change', () => { allowed(Boolean(sender().account.can_send)); onChange?.(); });
  allowed(canSend);
  subject.addEventListener('input', () => onChange?.());
  hidden = !(draft.hide === false && isMany());
  drawPrivate();
  form.addEventListener('mousedown', (event) => {
    if (!laterMenu.hidden && !event.target.closest('.l-sending')) openLater(false);
    if (groupOpen && !groupOpen.contains(event.target)) closeGroup();
  });
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (escaped) return; // it stopped the listening
      if (!saying.hidden) stopSaying(); else if (!laterMenu.hidden) { openLater(false); later.focus(); } else if (groupOpen) closeGroup(); else if (!seen.hidden) look(false); else onCancel();
    } else if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); form.requestSubmit(); }
  });

  let savedTimer = null;
  return Object.assign(form, {
    values,
    say,
    setMode,
    mode: () => mode,
    // "Saved", for a moment; a problem stays until the next save.
    saved(words, stay = false) { clearTimeout(savedTimer); status.textContent = words; if (!stay) savedTimer = setTimeout(() => { status.textContent = ''; }, 2500); },
    focusBody: () => view.focus(),
    focusTo: () => { setFold(false); to.focus(); },
    isEmpty: () => to.isEmpty() && cc.isEmpty() && bcc.isEmpty() && !subject.value.trim() && noWords(view),
    hasWords: () => !noWords(view),
    changed: () => markdownOf(view) !== startWords, // you wrote something
    shut() { turn++; if (hearing) stopListening(); clearTimeout(savedTimer); dim.remove(); behind(false); form.remove(); view.destroy(); },
  });
}
