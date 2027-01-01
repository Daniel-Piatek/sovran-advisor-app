// Your Offering Unfolds (module offering, offering.js, offering-advisor.js): what is kept on this computer, what later
// steps are told, and the three things that go to Daniel. The cloud, the Library and the AI are stand-ins; the cloud's own
// rules are in cloud/offering.test.sql.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { prepareDatabase, SCHEMA_VERSION } from '../../db.js';
import { setLibraryKey, libraryKey } from '../../sovran-library.js';
import { useGroup, askCloud } from '../../group-feed.js';
import { createConversation, settleAnswers } from '../../assistant.js';
import { runTool, offeredTools } from '../../assistant-tools.js';
import { createNote } from '../../notes.js';
import * as o from '../../offering.js';
import { stepBrief, stepContext } from '../../offering-advisor.js';
import { fakeGroupCloud } from '../fake-group-cloud.js';
import { madeUpPage, madeUpSteps, madeUpReadings } from '../fake-offering.js';
import { cellId, splitTable, tableNotesId, withTable } from '../../public/offering-table.js';

const KEY = 'sovran_madeupmadeupmadeupmadeup';
const ME = 'client-aaaaaaaaaaaa';
const fakeClaude = fileURLToPath(new URL('../fake-claude.js', import.meta.url));
const ai = () => ({ provider: 'claude', command: [process.execPath, fakeClaude] });
const json = (status, body) => new Response(JSON.stringify(body), { status });

function setup({ open = 1, off = [], offering = true, readings = madeUpReadings, key = KEY } = {}) {
  const db = prepareDatabase(new DatabaseSync(':memory:'));
  if (key) setLibraryKey(db, key);
  const cloud = fakeGroupCloud({ students: { [KEY]: { id: ME, name: 'Maya' } }, offering: offering ? { page: madeUpPage, steps: madeUpSteps, open: { [ME]: open }, off } : null });
  const net = { down: false };
  useGroup({ fetch: (...args) => { if (net.down) throw new TypeError('fetch failed'); return cloud.fetcher(...args); }, url: 'https://cloud.test/group-feed', keyOf: libraryKey, guideApp: false });
  const asked = [];
  const library = async (url, init) => { asked.push([url, init.headers.Authorization]); const what = url.split('/').at(-1); const mark = (n) => JSON.stringify(readings[n]);
    if (net.renewing) return json(409, {});
    if (what === 'marks') return json(200, { marks: Object.fromEntries(Object.keys(readings).map((n) => [n, mark(n)])) });
    return readings[what] ? json(200, { parts: readings[what], mark: mark(what) }) : json(404, {}); };
  o.useOffering({ cloud: askCloud, library, everyMs: 0 });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'offering-'));
  return { db, cloud, net, asked, dataDir, state: cloud.state.offering };
}

test('a database from before moves on and keeps what was there', () => {
  const db = prepareDatabase(new DatabaseSync(':memory:'));
  createNote(db, { title: 'Kept', body: 'Words' });
  for (const t of ['offer_words', 'offer_steps', 'offer_choices']) db.exec(`DROP TABLE ${t}`);
  db.exec('PRAGMA user_version = 84');
  prepareDatabase(db);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
  assert.equal(db.prepare('SELECT title FROM notes').get().title, 'Kept');
  assert.equal(db.prepare('SELECT count(*) AS n FROM offer_choices').get().n, 0);
});

test('nothing is there until the cloud opens a stage, or without a key, or with a cloud that doesn’t know it yet', async () => {
  for (const options of [{ open: 0 }, { offering: false }, { key: null }]) {
    const { db } = setup(options);
    assert.deepEqual(await o.offeringState(db), { open: 0, unread: 0, stage: false });
    assert.equal((await o.offeringPage(db)).open, 0);
  }
});

test('the page never carries the Advisor’s guides, the reading sheet or its hidden words', async () => {
  const { db } = setup({ open: 2 });
  const page = await o.offeringPage(db);
  assert.equal(page.open, 2);
  assert.equal(page.words.length, 8);
  assert.doesNotMatch(JSON.stringify(page), /Ask one question at a time|Compare each line|Help them name an amount|Write what these readings say|gates\?|One clear line/);
  assert.equal(page.words[5].ask, undefined, 'a step of a stage not open yet is only its name');
});

test('offline, the page stays as it was, and says so', async () => {
  const { db, net } = setup();
  await o.offeringPage(db);
  net.down = true;
  const page = await o.offeringPage(db);
  assert.equal(page.open, 1);
  assert.equal(page.offline, true);
});

test('saving a choice: kept with its history, sent to Daniel, and later choices built on it are marked', async () => {
  const { db, state } = setup({ open: 2 });
  await o.offeringPage(db);
  assert.deepEqual(o.saveChoice(db, 1, { text: ' 500 a month ', aside: 'More later' }), { first: true, marked: [], finished: null });
  o.saveChoice(db, 2, { left_out: true });
  assert.equal(o.saveChoice(db, 3, { text: 'My neighbour' }).finished, 1);
  o.saveChoice(db, 4, { text: 'One to one' });
  assert.deepEqual(o.saveChoice(db, 1, { text: '800 a month' }), { first: false, marked: [3, 4], finished: null });
  assert.deepEqual(o.getStep(db, 3).look, { step: 1, was: '500 a month', now: '800 a month' });
  assert.deepEqual(o.allChoices(db)[1].map((c) => c.text), ['800 a month', '500 a month']);
  assert.equal(o.currentChoice(db, 3).text, 'My neighbour', 'nothing in the later step changed');
  o.stillFits(db, 3);
  assert.equal(o.getStep(db, 3).look, null);
  o.saveChoice(db, 1, { text: '500 a month' });
  assert.equal(o.getStep(db, 4).look, null, 'changed back: nothing left to look at');
  assert.equal(await o.send(db), true);
  assert.equal(state.saved.filter((s) => s.step === 1).at(-1).text, null, 'decided, but not sent yet');
  o.shareChoice(db, 1, true);
  await o.send(db);
  assert.equal(state.saved.filter((s) => s.step === 1).at(-1).text, '500 a month');
  assert.doesNotMatch(JSON.stringify(state.saved), /My neighbour|One to one/, 'only what the student said yes to');
  assert.equal(state.saved.find((s) => s.step === 2).left_out, true);
  assert.doesNotMatch(JSON.stringify(state), /More later/, 'what was set aside stays here');
});

test('a choice can’t be empty, and a step of a closed stage can’t be decided', async () => {
  const { db } = setup({ open: 1 });
  await o.offeringPage(db);
  assert.throws(() => o.saveChoice(db, 1, { text: '  ' }), /Write your choice first/);
  assert.throws(() => o.saveChoice(db, 4, { text: 'x' }), /isn’t open yet/);
  assert.throws(() => o.saveChoice(db, 44, { text: 'x' }), /no such step/);
});

test('the next stage opens when every step before it is decided or left out, and Daniel has opened it', async () => {
  const { db, state } = setup({ open: 1 });
  await o.offeringPage(db);
  for (const n of [1, 2, 3]) o.saveChoice(db, n, { text: 'x' });
  assert.throws(() => o.openStep(db, 4), /isn’t open yet/);
  state.open[ME] = 2;
  const page = await o.offeringPage(db);
  assert.deepEqual(page.stages.map((s) => s.open), [true, true, false, false]);
  assert.equal(o.openStep(db, 4).n, 4);
});

test('a step that may wait holds no later stage closed, comes last, and finishes the whole Quest when it is the last one', async () => {
  const { db, state } = setup({ open: 4 });
  state.page = { ...state.page, waits: [3] };
  await o.offeringPage(db);
  const open = async () => (await o.offeringPage(db)).stages.map((s) => s.open);
  const next = async () => (await o.offeringState(db)).next;
  o.saveChoice(db, 1, { text: 'x' });
  assert.throws(() => o.openStep(db, 4), /isn’t open yet/, 'step 2 may not wait');
  assert.equal(o.saveChoice(db, 2, { text: 'x' }).finished, null, 'the first stage isn’t finished');
  assert.deepEqual(await open(), [true, true, false, false]);
  assert.equal(await next(), 3, 'it is still the next one');
  o.saveChoice(db, 4, { text: 'x' });
  assert.equal(await next(), 5, 'until the student has gone on');
  assert.equal(o.saveChoice(db, 5, { text: 'x' }).finished, 2);
  assert.deepEqual(await open(), [true, true, true, false], 'nor does it hold the third stage');
  for (const n of [6, 7, 8]) o.saveChoice(db, n, { text: 'x' });
  assert.equal(await next(), 3);
  assert.equal(o.saveChoice(db, 3, { text: 'x' }).finished, 4, 'nothing is left: the closing screen');
  await o.send(db); // nothing of this test goes up during the next one
});

test('offline, a choice waits and goes up later; only the newest of a step', async () => {
  const { db, net, state } = setup();
  await o.offeringPage(db);
  net.down = true;
  o.saveChoice(db, 1, { text: 'first' });
  o.saveChoice(db, 1, { text: 'second' });
  o.shareChoice(db, 1, true);
  await o.send(db);
  assert.equal(o.stillWaiting(db), 1);
  net.down = false;
  await o.send(db);
  assert.equal(o.stillWaiting(db), 0);
  assert.deepEqual(state.saved.map((s) => s.text), ['second']);
});

test('switched off by Daniel, only that a step is decided goes; switched on again, the words follow', async () => {
  const { db, state } = setup({ off: [ME] });
  assert.equal((await o.offeringPage(db)).send, false);
  o.saveChoice(db, 1, { text: 'Mine alone' });
  o.shareChoice(db, 1, true);
  await o.send(db);
  assert.equal(state.saved.at(-1).text, null);
  assert.doesNotMatch(JSON.stringify(state.saved), /Mine alone/);
  state.off = [];
  await o.offeringPage(db);
  await o.send(db);
  assert.equal(state.saved.at(-1).text, 'Mine alone');
});

test('the words of a choice go only after a yes about that very choice', async () => {
  const { db, state } = setup();
  await o.offeringPage(db);
  assert.throws(() => o.shareChoice(db, 1, true), /Make your choice first/);
  o.saveChoice(db, 1, { text: 'one' });
  o.shareChoice(db, 1, false);
  await o.send(db);
  await o.offeringPage(db); // the cloud says it has no words for step 1: they still don't go
  await o.send(db);
  assert.ok(state.saved.length && state.saved.every((s) => s.text === null));
  o.shareChoice(db, 1, true);
  await o.send(db);
  assert.equal(state.saved.at(-1).text, 'one');
  await new Promise((done) => { setTimeout(done, 5); });
  o.saveChoice(db, 1, { text: 'two' });
  await o.send(db);
  assert.equal(state.saved.at(-1).text, null, 'new words, a new question');
});

test('the chart reading: the Library’s parts, written once by the student’s own AI, checked, kept and sent', async () => {
  const { db, asked, state, dataDir } = setup();
  await o.offeringPage(db);
  const [a, b] = await Promise.all([o.chartReading(db, 1, { ai, dataDir }), o.chartReading(db, 1, { ai, dataDir })]);
  assert.equal(a, b, 'two windows, one reading');
  assert.equal(a.reading_state, 'ready');
  assert.match(a.reading.more, /what you have lived, and it was checked/, 'a second go checks the first');
  assert.deepEqual(a.reading.parts.map((p) => p.question), ['How does money reach me?', 'How do I work?'], 'under the questions it was given');
  assert.equal(asked.length, 1);
  assert.match(asked[0][0], /\/offering-readings\/1$/);
  assert.equal(asked[0][1], `Bearer ${KEY}`);
  await o.chartReading(db, 1, { ai, dataDir });
  assert.equal(asked.length, 1, 'kept');
  await o.send(db);
  assert.equal(state.readings[0].reading.more, a.reading.more);
  assert.doesNotMatch(JSON.stringify(state.readings), /mark|changes/, 'the reading alone goes, not what the check changed');
  assert.equal((await o.chartReading(db, 2, { ai, dataDir })).reading_state, 'none', 'their own practical call');
});

test('a reading that names the systems is written again; nothing in the charts is said plainly', async () => {
  const { db, state, dataDir } = setup({ readings: { 1: [{ question: 'Use a hidden word?', text: 'Made up.' }, { question: 'And then?', text: 'Made up.' }] } });
  await o.offeringPage(db);
  const row = await o.chartReading(db, 1, { ai, dataDir });
  assert.doesNotMatch(row.reading.more, /gate/);
  o.saveChoice(db, 1, { text: 'x' });
  assert.equal((await o.chartReading(db, 3, { ai, dataDir })).reading_state, 'none');
  await o.send(db);
  assert.equal(state.readings.length, 1);
});

test('a reading whose check gives nothing to use is never shown: it waits as still being prepared (D, question 137)', async () => {
  const { db, state, dataDir } = setup({ readings: { 1: [{ question: 'Check nothing?', text: 'Made up.' }, { question: 'And then?', text: 'Made up.' }] } });
  await o.offeringPage(db);
  await assert.rejects(o.chartReading(db, 1, { ai, dataDir }), /still being prepared/);
  assert.equal(o.getStep(db, 1).reading, null, 'nothing unchecked is kept to show');
  assert.equal(o.getStep(db, 1).reading_state, 'failed');
  await assert.rejects(o.chartReading(db, 1, { ai, dataDir, again: true }), /still being prepared/, 'trying again checks again');
  await o.send(db);
  assert.equal(state.readings.length, 0, 'nothing unchecked goes to Daniel');
});

test('the Advisor is told the three lines under the reading, by the names the page gives them (D, question 137)', async () => {
  const { db, dataDir } = setup();
  await o.offeringPage(db);
  await o.chartReading(db, 1, { ai, dataDir });
  const brief = stepBrief(db, stepContext(db, o.stepChat(db, 1, dataDir)));
  assert.match(brief, /What this needs: Time to say it out loud\./);
  assert.match(brief, /Watch out for: Saying yes too soon\./);
  assert.match(brief, /Try this first: Tell one person this week\./);
});

test('a reading written before the Library’s were renewed says so, and is written anew only when asked', async () => {
  const readings = structuredClone(madeUpReadings);
  const { db, net, dataDir, state } = setup({ readings });
  await o.offeringPage(db);
  await o.chartReading(db, 1, { ai, dataDir });
  assert.equal((await o.offeringPage(db)).steps[1].older, false);
  readings[1][0].text = 'Renewed.';
  assert.equal((await o.offeringPage(db)).steps[1].older, true);
  net.renewing = true; // their decodes are being put online this minute
  assert.equal((await o.offeringPage(db)).steps[1].older, true);
  await assert.rejects(o.chartReading(db, 1, { ai, dataDir, again: true }), /updating the readings/);
  assert.equal(o.getStep(db, 1).reading_state, 'ready', 'the one before stays');
  net.renewing = false;
  await o.chartReading(db, 1, { ai, dataDir, again: true });
  assert.equal(o.keptOffering(db).steps[1].older, false);
  await o.send(db);
  assert.equal(state.readings.length, 2, 'and Daniel gets the new one');
});

test('a step the Library had nothing for gets its reading once the Library has something', async () => {
  const readings = { 1: madeUpReadings[1] };
  const { db, dataDir } = setup({ readings });
  await o.offeringPage(db);
  assert.equal((await o.chartReading(db, 2, { ai, dataDir })).reading_state, 'none', 'their own practical call');
  assert.equal((await o.chartReading(db, 3, { ai, dataDir })).reading_state, 'none');
  assert.equal((await o.offeringPage(db)).steps[3].reading_state, 'none', 'still nothing');
  readings[3] = madeUpReadings[1];
  const { steps } = await o.offeringPage(db);
  assert.equal(steps[3].reading_state, '');
  assert.equal(steps[2].reading_state, 'none');
  assert.equal((await o.chartReading(db, 3, { ai, dataDir })).reading_state, 'ready');
});

test('readReading says what is wrong with an answer', () => {
  assert.match(o.readReading('no').problem, /JSON/);
  assert.match(o.readReading('{"more":"a"}').problem, /"less" is missing/);
  const good = { more: 'a', less: 'b', needs: 'c', watch: 'd', try: 'e', parts: [{ question: 'q', short: 's', full: 'f' }, { question: 'q', short: 's', full: 'f' }] };
  assert.ok(o.readReading(`Here: ${JSON.stringify(good)}`).reading);
  assert.match(o.readReading(JSON.stringify({ ...good, try: 'Look at your Gate.' }), ['gates?']).problem, /"Gate"/);
  assert.match(o.readReading(JSON.stringify({ ...good, try: 'Go to Mars.' }), [{ exact: 'Mars' }]).problem, /"Mars"/);
  assert.ok(o.readReading(JSON.stringify({ ...good, try: 'It mars the day.' }), [{ exact: 'Mars' }]).reading, 'an exact word counts only as written');
  assert.match(o.readReading(JSON.stringify({ ...good, more: 'x'.repeat(300) })).problem, /too long/);
  const own = o.readReading(JSON.stringify(good), [], ['another question']);
  assert.ok(own.reading && /word for word/.test(own.better), 'a question of its own: worth a second try, never worth no reading');
  assert.match(o.readReading(JSON.stringify({ ...good, watch: 'You wait — and wait.' })).better, /dash/);
});

test('messages with Daniel: written on a step, read, and counted for the sidebar', async () => {
  const { db, state } = setup();
  state.messages.push({ student: ME, id: 1, step: 1, from_daniel: true, body: 'How is it going?', at: '2027-01-05T10:00:00Z', wants_answer: true, read_at: null });
  assert.deepEqual(await o.offeringState(db), { open: 1, unread: 1, stage: true, decided: 0, total: 8, next: 1, stage_title: 'Find it' }); // stage: they haven't been in it yet
  o.setAbout(db, { opened: 1 });
  assert.equal((await o.offeringState(db)).stage, false);
  await o.seenMessages(db, 1);
  await o.send(db);
  assert.equal((await o.offeringState(db)).unread, 0);
  assert.ok(state.messages[0].read_at);
  const thread = await o.writeToDaniel(db, 1, { text: ' Well ' });
  assert.deepEqual(thread.map((m) => m.body), ['How is it going?', 'Well']);
  await assert.rejects(o.writeToDaniel(db, 1, { text: ' ' }), /Write your message first/);
});

test('the Advisor is told this step, the choices before it and what was set aside, afresh each time', async () => {
  const { db, dataDir } = setup({ open: 2 });
  await o.offeringPage(db);
  o.setAbout(db, { money: 'n', answers: { does: 'I teach' } });
  o.setAbout(db, { answers: { time: 'An hour', 'Not an id': 'x' } });
  assert.deepEqual(o.aboutMe(db).answers, { does: 'I teach', time: 'An hour' });
  o.setAbout(db, { watched: { 3: true, 4: true, x: true } });
  o.setAbout(db, { watched: { 4: false, 5: 'yes' } }); // the student's own Watched tick under a step's film
  assert.deepEqual(o.aboutMe(db).watched, { 3: true, 4: false });
  o.saveChoice(db, 1, { text: 'Quiet evenings', aside: 'A big hall: too loud' });
  const chat = o.stepChat(db, 3, dataDir);
  const context = stepContext(db, chat);
  assert.deepEqual(context, { step: 3, sources: { journal: true, own: true, notes: false, chats: false } });
  const brief = stepBrief(db, context);
  assert.match(brief, /step 3 of 8, “Who it’s for”/);
  assert.match(brief, /What it gives you.*Quiet evenings/);
  assert.match(brief, /A big hall: too loud/);
  assert.match(brief, /Ask one question at a time/);
  assert.match(brief, /don’t want to be paid/);
  assert.match(brief, /- What do you do now\? I teach\n- How much time do you have\? An hour/);
  o.saveChoice(db, 1, { text: 'Loud evenings' });
  assert.match(stepBrief(db, context), /Loud evenings/);
  assert.equal(stepContext(db, createConversation(db, dataDir).id), null, 'any other chat stays as it is');
});

test('in a step the Advisor may read only what the student switched on, and can change nothing', async () => {
  const { db, dataDir } = setup();
  await o.offeringPage(db);
  const note = createNote(db, { title: 'Garden plan', body: 'Beans' });
  const chat = o.stepChat(db, 1, dataDir);
  const run = () => ({ conversationId: chat, messageId: null, offer: stepContext(db, chat), words: (w) => { run.words = w; } });
  const names = () => offeredTools(db, run()).map((t) => t.name);
  assert.ok(!names().includes('add_task') && !names().includes('search_chats') && names().includes('search_notes') && names().includes('offer_words'));
  assert.throws(() => runTool(db, 'add_task', { text: 'x' }, run()), /hasn’t switched that on/);
  assert.equal(runTool(db, 'search_notes', { query: 'Garden' }, run()), 'Nothing found for those words.');
  assert.throws(() => runTool(db, 'read_note', { id: note.id }, run()), /hasn’t switched that on/);
  o.setAbout(db, { sources: { notes: true, chats: true } });
  assert.match(runTool(db, 'search_notes', { query: 'Garden' }, run()), /Garden plan/);
  assert.ok(names().includes('search_chats'));
});

test('Use these words: into the box, not saved; ideas not used are added under What I set aside', async () => {
  const { db, dataDir } = setup();
  await o.offeringPage(db);
  o.setStep(db, 1, { aside: 'Typed by me' });
  const run = { conversationId: o.stepChat(db, 1, dataDir), messageId: null, offer: { step: 1, sources: {} }, words: (row) => { run.row = row; } };
  runTool(db, 'offer_words', { words: 'Enough for the rent', set_aside: ['Double it: too soon', 'Typed by me'] }, run);
  const row = o.useWords(db, 1, run.row.id);
  assert.equal(row.draft, 'Enough for the rent');
  assert.equal(row.aside, 'Typed by me\nDouble it: too soon');
  assert.equal(o.currentChoice(db, 1), null);
  assert.ok(o.stepTalk(db, 1).words[0].used_at);
});

test('a step’s table: saved with the choice, taken out again for the box, and filled in by the words the Advisor offers', async () => {
  const step = madeUpSteps[4];
  const answers = { [cellId(5, 0, 0)]: 'Good\n morning ', [cellId(5, 1, 1)]: 'La: la' };
  const saved = 'Two\n\nlines\n\nThen\nSaid: Good morning\n\nLater\nSung: La: la';
  assert.equal(withTable(step, 'Two\n\nlines ', answers), saved);
  assert.deepEqual(splitTable(step, saved), { words: 'Two\n\nlines', answers: { [cellId(5, 0, 0)]: 'Good morning', [cellId(5, 1, 1)]: 'La: la' } });
  assert.deepEqual(splitTable(step, 'Then\nI went home'), { words: 'Then\nI went home', answers: null });
  assert.equal(withTable(step, 'Words', {}), 'Words', 'an empty table adds nothing');
  assert.equal(withTable(madeUpSteps[0], 'Words', answers), 'Words', 'a step without one stays as it is');

  const { db, dataDir } = setup({ open: 2 });
  await o.offeringPage(db);
  for (const n of [1, 2, 3, 4]) o.saveChoice(db, n, { text: 'x' });
  o.setAbout(db, { answers: { [cellId(5, 0, 0)]: 'Typed by me', [cellId(5, 0, 1)]: 'Stays', [tableNotesId(5)]: 'Free words' } });
  const chat = o.stepChat(db, 5, dataDir);
  assert.match(stepBrief(db, stepContext(db, chat)), /“Then and later”[\s\S]*Then: Said: Typed by me; Sung: \(empty\)[\s\S]*free notes[^\n]*Free words/);
  const run = { conversationId: chat, messageId: null, offer: stepContext(db, chat), words: (row) => { run.row = row; } };
  runTool(db, 'offer_words', { words: 'The name\n\nThen\nSaid: Hello\nSung:\n\nLater\nSung: Goodbye' }, run);
  assert.equal(o.useWords(db, 5, run.row.id).draft, 'The name');
  assert.deepEqual(o.aboutMe(db).answers, { [cellId(5, 0, 0)]: 'Hello', [cellId(5, 0, 1)]: 'Stays', [cellId(5, 1, 1)]: 'Goodbye', [tableNotesId(5)]: 'Free words' });
});

test('the short text of a finished stage is written once, and stays as the student changes it', async () => {
  const { db, dataDir } = setup();
  await o.offeringPage(db);
  await assert.rejects(async () => o.shortText(db, 1, { ai, dataDir }), /no choices/);
  o.saveChoice(db, 1, { text: 'Quiet evenings' });
  assert.equal((await o.shortText(db, 1, { ai, dataDir })).texts[1], 'This is my offering. Quiet evenings');
  o.setShortText(db, 1, 'Mine');
  assert.equal((await o.shortText(db, 1, { ai, dataDir })).texts[1], 'Mine');
  settleAnswers(db);
});

// ---- The Destiny Quest on go Sovran: the copy for the phone's shelf (offeringShelf) ----
test('the copy for the phone: where they are, open steps with their words, choices and messages, and never the notes or the guides', async () => {
  const { db, state } = setup({ open: 1 });
  assert.equal(o.offeringShelf(db), null, 'nothing is open before the cloud was asked');
  await o.offeringPage(db);
  o.saveChoice(db, 1, { text: '500 a month', aside: 'More later' });
  o.shareChoice(db, 1, true);
  o.saveChoice(db, 2, { left_out: true });
  o.setStep(db, 1, { notes: 'Only for me' });
  const copy = o.offeringShelf(db);
  assert.equal(copy.open, 1);
  assert.deepEqual(copy.stages.map((s) => [s.title, s.open]), [['Find it', true], ['Shape it', false], ['Build it', false], ['Invite', false]]);
  assert.equal(copy.decided, 2);
  assert.equal(copy.total, 8);
  assert.equal(copy.next, 3);
  assert.deepEqual(copy.steps[0].choice, { text: '500 a month', whole: '500 a month', left_out: false, at: copy.steps[0].choice.at, sent: true });
  assert.equal(copy.steps[1].choice.left_out, true);
  assert.equal(copy.steps[1].choice.sent, false);
  assert.ok(copy.steps[1].turn.do.length, 'Your Turn comes with a step that has one');
  assert.deepEqual(copy.steps[2].teach, ['Think of one person.', 'Say what their days are like.']);
  assert.deepEqual(copy.steps[4], { n: 5, name: 'Its name' }, 'a step of a stage that is not open: its name only');
  const all = JSON.stringify(copy);
  for (const never of ['Only for me', 'More later', 'Help them name', 'One clear line', madeUpPage.sheet, madeUpPage.check, madeUpPage.shared]) assert.ok(!all.includes(never), `not in the copy: ${never}`);
  // A message Daniel wrote is in the copy; read on the phone, it is read here and the cloud hears it.
  state.messages.push({ id: 9, student: ME, step: 1, from_daniel: true, body: 'Good start.', wants_answer: false, at: '2027-01-01T10:00:00Z', read_at: null });
  await o.loadPage(db, { fresh: true });
  assert.deepEqual(o.offeringShelf(db).messages.map((m) => [m.step, m.from_daniel, m.body, m.read_at]), [[1, true, 'Good start.', null]]);
  await o.takePhoneSeen(db, { kind: 'offer_seen', step: 1 });
  assert.ok(o.offeringShelf(db).messages[0].read_at);
  assert.equal(o.takePhoneSeen(db, { kind: 'offer_seen', step: 'x' }), null);
});
