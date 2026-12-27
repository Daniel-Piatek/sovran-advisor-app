// Sovran Advisor inside a step of Your Offering Unfolds (offering.js). With every message the app hands the student's own AI,
// Claude or ChatGPT, the same things afresh: how to work in a step (the shared guide and this step's guide, both from the
// Sovran cloud), what was decided before, what was set aside, and what the page has already shown. So nothing depends on
// what an AI remembers, and a choice that changed is known in the next answer.
//
// It may only read, and only where the student allows it: the journal and their notes on this step (on at first), their
// other notes and their other chats (each off until they switch it on). It can open the talk of an earlier step when it needs more
// than the choice. When the choice is clear it offers words (offer_words); nothing counts until the student saves them.

import { allChoices, aboutMe, addWords, getStep, keptPage, stagesOf, stepOfChat, wordsOf } from './offering.js';
import { cellsOf, hasTable, tableNotesId } from './public/offering-table.js';

const fail = (status, message) => Object.assign(new Error(message), { status });
const MAX_TALK = 24_000;
const list = (value) => (Array.isArray(value) ? value : []);

const TOOL_KINDS = { search_notes: ['journal', 'notes'], read_note: ['journal', 'notes'], read_journal: ['journal'], search_chats: ['chats'], read_chat: ['chats'] };
const OWN_TOOLS = [
  { name: 'offer_words', description: 'Offer the student words for their choice in this step, when the talk has made it clear. The page shows them with a button “Use these words”. words: the choice, in the student’s own words. set_aside: each other idea that came up in this talk and was not used, with a few words of why, one line each.',
    inputSchema: { type: 'object', properties: { words: { type: 'string' }, set_aside: { type: 'array', items: { type: 'string' } } }, required: ['words'] } },
  { name: 'read_step_talk', description: 'Read the talk of another step, when its choice alone does not say enough.',
    inputSchema: { type: 'object', properties: { step: { type: 'integer' } }, required: ['step'] } },
  { name: 'search_chats', description: 'Search the student’s other Sovran Advisor chats by words. Returns each chat’s id, name, day and the piece that matched.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'read_chat', description: 'Read one of the student’s other chats by the id search_chats gave.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
];

// What a chat in a step is given, or null for any other chat.
export function stepContext(db, conversationId) {
  const n = stepOfChat(db, conversationId);
  return n ? { step: n, sources: aboutMe(db).sources } : null;
}
const allowed = (name, sources) => !TOOL_KINDS[name] || TOOL_KINDS[name].some((s) => sources[s]);
export const stepTools = (tools, { sources }) => [...tools.filter((t) => TOOL_KINDS[t.name]), ...OWN_TOOLS].filter((t) => allowed(t.name, sources));

const saidIn = (db, id) => {
  const rows = db.prepare("SELECT role, text FROM chat_messages WHERE conversation_id = ? AND deleted_at IS NULL AND text != '' ORDER BY created_at, rowid").all(id);
  const said = rows.map((r) => `${r.role === 'user' ? 'Student' : 'Advisor'}: ${r.text}`).join('\n\n');
  return said.length > MAX_TALK ? `(The beginning is left out.)\n\n${said.slice(-MAX_TALK)}` : said;
};

// Runs one tool for a chat in a step. base(name, args): the app's own tool of that name.
export function runStepTool(db, name, args, run, base) {
  const { step, sources } = run.offer;
  if (name === 'approve_step') return JSON.stringify({ behavior: 'deny', message: 'In a step you may only read what the student switched on. Carry on without it.' });
  if (!(TOOL_KINDS[name] || OWN_TOOLS.some((t) => t.name === name)) || !allowed(name, sources)) throw fail(403, 'The student hasn’t switched that on in this step.');
  if (name === 'offer_words') {
    const words = String(args.words ?? '').trim().slice(0, 4000);
    if (!words) throw fail(400, 'words is needed.');
    const row = addWords(db, step, run.messageId, { words, aside: list(args.set_aside).map((x) => String(x).replace(/\s+/g, ' ').trim().slice(0, 300)).filter(Boolean).slice(0, 12) });
    run.words?.(row);
    return 'The page now shows these words with a button “Use these words”. Do not repeat them. Say in one short sentence that the student can use them, change them, or keep talking.';
  }
  if (name === 'read_step_talk') {
    const chat = getStep(db, Number(args.step)).conversation_id;
    return (chat && saidIn(db, chat)) || 'There was no talk in that step.';
  }
  if (name === 'search_chats') {
    const words = String(args.query ?? '').trim();
    if (!words) throw fail(400, 'query is needed.');
    const found = db.prepare(`SELECT c.id, c.title, c.updated_at, m.text FROM chat_messages m JOIN conversations c ON c.id = m.conversation_id
      WHERE c.deleted_at IS NULL AND m.deleted_at IS NULL AND m.text LIKE ? ESCAPE '\\' AND c.id != ? GROUP BY c.id ORDER BY c.updated_at DESC LIMIT 10`)
      .all(`%${words.replace(/[\\%_]/g, '\\$&')}%`, run.conversationId ?? '');
    return found.length ? JSON.stringify(found.map((c) => {
      const at = Math.max(0, c.text.toLowerCase().indexOf(words.toLowerCase()) - 120);
      return { id: c.id, name: c.title, day: c.updated_at.slice(0, 10), piece: c.text.slice(at, at + 400) };
    }), null, 1) : 'Nothing found for those words.';
  }
  if (name === 'read_chat') {
    const chat = db.prepare('SELECT id FROM conversations WHERE id = ? AND deleted_at IS NULL').get(String(args.id ?? ''));
    if (!chat) throw fail(404, 'There is no chat with that id.');
    return saidIn(db, chat.id);
  }
  const kinds = [...(sources.journal ? ['journal entry'] : []), ...(sources.notes ? ['note'] : [])];
  return base(name, args, kinds);
}

// The step's small table, if it has one: what it is, what stands in it, and how words for it are offered.
function tableBrief(step, answers) {
  if (!hasTable(step)) return '';
  const { title, columns, rows } = step.table;
  const cells = cellsOf(step, answers);
  return [`The page also has a small table, “${title}”, that belongs to their choice and is saved with it. Help them fill it in, a few words in each field, in their own words. So far:`,
    ...columns.map((c, k) => `${c}: ${rows.map((r, i) => `${r}: ${cells[i][k] || '(empty)'}`).join('; ')}`),
    ...(step.table.notes && answers?.[tableNotesId(step.n)] ? [`Under the table they keep free notes, which stay with them and don't go into the choice: ${answers[tableNotesId(step.n)]}`] : []),
    'When you call offer_words, put the table under the words, for every field the talk has made clear. The page puts each line into its field. Write it exactly in this form, with an empty line before each column:',
    `(their words)\n\n${columns.map((c) => `${c}\n${rows.map((r) => `${r}: …`).join('\n')}`).join('\n\n')}`].join('\n');
}

// The part of the instructions that belongs to the step.
export function stepBrief(db, { step: n, sources }) {
  const kept = keptPage(db);
  const me = aboutMe(db);
  const found = kept.steps.find((s) => s.n === n);
  if (!found) return '';
  const step = wordsOf(found, me);
  const guide = step.guide ?? {};
  const mine = getStep(db, n);
  const choices = allChoices(db);
  const stage = stagesOf(kept).find((s) => n >= s.from && n <= s.to);
  const nameOf = (m) => { const s = kept.steps.find((x) => x.n === m); return s ? wordsOf(s, me).name : ''; };
  const others = Object.keys(choices).map(Number).filter((m) => m !== n).sort((a, b) => a - b);
  const decided = others.filter((m) => !choices[m][0].left_out);
  const leftOut = others.filter((m) => choices[m][0].left_out);
  const aside = others.map((m) => [m, getStep(db, m).aside]).filter(([, words]) => words);
  const now = choices[n]?.[0];
  const reading = mine.reading;
  const told = kept.steps.flatMap((s) => list(s.start)).filter((q) => me.answers[q.id]);
  const money = { y: 'They want to be paid for it.', n: 'They don’t want to be paid for it.', u: 'They are not sure yet whether they want to be paid.' }[me.money];
  return ['', '',
    `# This talk is inside one step of the student’s own offering: step ${n} of ${kept.steps.length}, “${step.name}”${stage ? ` (in the stage “${stage.title}”)` : ''}`,
    'The page “Your Targeted Offering” takes them through the steps one at a time. Beside this talk they see the teaching of the step, what their charts say, their own notes and a box for their choice. Stay with this step. Everything below is told to you afresh with every message; it is the newest there is.',
    '',
    '## How to work in every step', kept.page.shared ?? '',
    'When the choice is clear, call offer_words with it, and with every idea from this talk that was not used. You cannot save a choice: only the student can.',
    `You may look in ${[sources.journal && 'their journal', sources.notes && 'their notes', sources.chats && 'their other chats'].filter(Boolean).join(', ') || 'nothing of theirs beyond what is here'}. If something else would help, they can switch it on under “It can also look in”.`,
    '',
    '## This step',
    step.ask ? `What they decide: ${step.ask}` : '',
    guide.aim ? `The aim: ${guide.aim}` : '',
    tableBrief(step, me.answers),
    list(guide.questions).length ? `The questions, in order, one at a time:\n${guide.questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}` : '',
    guide.good ? `A good choice here: ${guide.good}` : '',
    guide.stuck ? `If they are stuck: ${guide.stuck}` : '',
    list(step.teach).length ? `The teaching they can read on the page:\n"""\n${step.teach.join('\n\n')}\n"""` : '',
    step.opening ? `The page has already greeted them for you with: “${step.opening}” Don’t greet them again or ask that twice.` : '',
    '',
    '## What you know about them',
    money ?? '', told.length ? `What they said about themselves:\n${told.map((q) => `- ${q.question} ${me.answers[q.id].replace(/\n/g, ' / ')}`).join('\n')}` : '',
    decided.length ? `Decided so far, in their own words:\n${decided.map((m) => `${m}. ${nameOf(m)}: ${choices[m][0].text}`).join('\n')}` : 'Nothing is decided yet.',
    leftOut.length ? `Left out as not for them: ${leftOut.map((m) => `${m}. ${nameOf(m)}`).join('; ')}` : '',
    aside.length ? `Set aside in other steps:\n${aside.map(([m, words]) => `Step ${m}: ${words.replace(/\n/g, ' / ')}`).join('\n')}` : '',
    now ? (now.left_out ? 'They left this step out before.' : `Their choice in this step now: ${now.text}`) : '',
    list(choices[n]).slice(1, 4).filter((c) => !c.left_out).map((c) => `An earlier version of it: ${c.text}`).join('\n'),
    mine.aside ? `Set aside in this step: ${mine.aside.replace(/\n/g, ' / ')}` : '',
    mine.look ? `They changed step ${mine.look.step} (${nameOf(mine.look.step)}) after making this choice. It was: ${mine.look.was || 'left out'}. Now: ${mine.look.now || 'left out'}. Help them see whether this choice still fits.` : '',
    sources.own && mine.notes ? `Their own notes on this step (they let you read them):\n"""\n${mine.notes}\n"""` : '',
    reading ? `What the page shows from their charts. More aligned: ${reading.more} Less aligned: ${reading.less}\n${list(reading.parts).map((p) => `${p.question} ${p.short} ${p.full}`).join('\n')}` : '',
    // The three lines under the reading, with the names the page gives them, so "this Watch out for" is understood (D, 25 Dec 2026, question 137).
    reading ? [['What this needs', reading.needs], ['Watch out for', reading.watch], ['Try this first', reading.try]].filter(([, x]) => x).map(([t, x]) => `${t}: ${x}`).join('\n') : '',
  ].filter((x, i, all) => x || (i && all[i - 1])).join('\n');
}
