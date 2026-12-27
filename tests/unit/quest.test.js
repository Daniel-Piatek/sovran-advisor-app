// The Sovran Quest page in Sovran Central (quest.js, 2026-11-23): the weeks come from the group's Quest shelf in the
// Sovran cloud (a stand-in here), kept for when this computer is offline, and never with a transcript: a transcript is
// asked for only when it is read or searched. The cloud's own rules are in cloud/quest.test.sql.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { prepareDatabase } from '../../db.js';
import { setLibraryKey } from '../../sovran-library.js';
import { useGroup, questWeeks, questTranscript } from '../../group-feed.js';
import { addFirstTags, tagsOf } from '../../tags.js';
import { useQuest, cloudWeeks, questPage, startWork, questNews, markSeen, takePhoneEntry, readTranscript, questText } from '../../quest.js';

const KEY = 'sovran_madeupmadeupmadeupmadeup';
const T1 = '### **00:00:05**\n**Daniel Piatek:** Welcome back to the Quest.\n### **00:02:10**\n**Ana Silva:** My Tyrant came out at work.';
const SHELF = [
  { group: 'SQ01', number: 1, title: 'Meeting the Tyrant', call_on: '2026-11-16', practice_url: 'https://practice.example.com/sq01', replay_url: '',
    homework: [{ text: 'Write about one moment.', where: 'journal' }], has_transcript: true, updated_at: '2026-11-23T10:00:00Z' },
  { group: 'SQ01', number: 0, title: '', call_on: '2026-11-09', homework: [], has_transcript: false, updated_at: '2026-11-23T10:00:00Z' },
];

function setup({ known = true, down = false } = {}) {
  const db = prepareDatabase(new DatabaseSync(':memory:'));
  setLibraryKey(db, KEY);
  const asked = [];
  const cloud = { known, down };
  useGroup({ url: 'https://cloud.test/group-feed', fetch: async (url, init) => {
    if (cloud.down) throw new Error('offline');
    const body = JSON.parse(init.body);
    asked.push(body);
    const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
    if (!cloud.known) return reply(400, { error: 'Unknown action' });
    if (body.action === 'quest_weeks') return reply(200, { weeks: SHELF });
    if (body.action === 'quest_transcript') return body.number === 1 ? reply(200, { transcript: T1 }) : reply(404, { error: 'gone', code: 'gone' });
    if (cloud.rings && body.action === 'quest_tick') {
      if (cloud.ringsDown) return reply(400, { error: 'Unknown action' });
      ((cloud.rings[body.week] ??= {})[body.day] ??= {})[body.practice] = body.count;
      return reply(200, { ok: true });
    }
    if (cloud.marks && body.action === 'quest_mark') {
      if (cloud.marksOff) return reply(400, { error: 'Unknown action' });
      cloud.marks.push({ week: body.week, kind: body.kind, item: body.item, done: body.done });
      return reply(200, { ok: true });
    }
    if (cloud.rings && body.action === 'quest_ticks') return cloud.ringsDown ? reply(400, { error: 'Unknown action' }) : reply(200, { ticks: cloud.rings });
    return reply(400, { error: 'Unknown action' });
  } });
  useQuest({ weeks: (d) => cloudWeeks(d, (x) => questWeeks(x), { everyMs: 60_000 }), transcript: (d, w) => questTranscript(d, w.number), guide: false, cloud: null });
  return { db, asked, cloud };
}
const kept = (db) => db.prepare("SELECT value FROM settings WHERE key = 'quest.weeks'").get()?.value ?? '';

test('before the shelf is in the cloud: no weeks yet, and nothing breaks', async () => {
  const { db } = setup({ known: false });
  assert.deepEqual(await questWeeks(db), { shelf: false, weeks: [] });
  assert.deepEqual((await questPage(db)).weeks, []);
  assert.equal(await questText(db), 'No Quest weeks are here yet.');
});

test('the weeks come from the shelf, are asked for once a minute, and are kept for offline', async () => {
  const { db, asked, cloud } = setup();
  const page = await questPage(db);
  assert.deepEqual(page.weeks.map((w) => [w.number, w.has_transcript]), [[1, true], [0, false]]);
  await questPage(db);
  assert.equal(asked.filter((a) => a.action === 'quest_weeks').length, 1);
  cloud.down = true;
  db.prepare("UPDATE settings SET updated_at = '2000-01-01T00:00:00Z' WHERE key = 'quest.weeks'").run();
  assert.equal((await questPage(db)).weeks.length, 2);
});

test('a transcript is never kept here, even if the cloud sends one; it is asked for when read or searched', async () => {
  const { db } = setup();
  const sent = await cloudWeeks(db, async () => ({ weeks: [{ ...SHELF[0], transcript: T1 }] }));
  assert.equal(sent[0].transcript, undefined);
  assert.equal(sent[0].has_transcript, true);
  assert.ok(!kept(db).includes('Tyrant came out'));

  const { db: db2, asked: asked2 } = setup();
  const read = await readTranscript(db2, 1, { words: 'tyrant' });
  assert.equal(read.lines.length, 2);
  assert.deepEqual(read.found, [1]);
  assert.deepEqual(asked2.filter((a) => a.action === 'quest_transcript').map((a) => a.number), [1]);
  assert.ok(!kept(db2).includes('Tyrant came out'));

  // Sovran Advisor: a search asks only for weeks that have a transcript; a week reads in full.
  const hits = await questText(db2, { words: 'tyrant' });
  assert.match(hits, /Week 1 00:02:10 Ana Silva: My Tyrant came out at work\./);
  assert.ok(!asked2.some((a) => a.action === 'quest_transcript' && a.number === 0));
  assert.match(await questText(db2, { week: 1 }), /Daniel Piatek: Welcome back/);
  assert.match(await questText(db2, { week: 0 }), /\(none yet\)/);
});

test('offline, a transcript reads as empty rather than failing', async () => {
  const { db, cloud } = setup();
  await questPage(db);
  cloud.down = true;
  assert.deepEqual((await readTranscript(db, 1)).lines, []);
});

test('a student’s own practice link, when Daniel added one, opens instead of the week’s (2026-11-24)', async () => {
  const { db } = setup();
  const weeks = await cloudWeeks(db, async () => ({ weeks: SHELF, practice_url: 'https://live.xperiencify.io/m/abc123' }));
  assert.deepEqual(weeks.map((w) => w.practice_url), ['https://live.xperiencify.io/m/abc123', 'https://live.xperiencify.io/m/abc123']);
  assert.equal((await questPage(db)).weeks[0].practice_url, 'https://live.xperiencify.io/m/abc123'); // kept for offline too
  // With none (or anything that isn't an https address), the week's own link stays.
  const { db: db2 } = setup();
  assert.equal((await cloudWeeks(db2, async () => ({ weeks: SHELF, practice_url: 'javascript:alert(1)' })))[0].practice_url, 'https://practice.example.com/sq01');
  assert.equal((await cloudWeeks(db2, async () => ({ weeks: SHELF })))[0].practice_url, 'https://practice.example.com/sq01');
});

// The new Quest on the computer (public/quest-new.js, 2026-11-28): the rings on Every day, where a lesson was left, and a
// call's transcript highlights are kept on this computer and come back with the page.
test('the new Quest keeps ticks, lessons and transcript highlights', async () => {
  const { setTick, setFilm, setTranscriptMarks } = await import('../../quest.js');
  const { db } = setup();
  const today = new Date();
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  assert.deepEqual(setTick(db, { week: 'SQ01-1', day, practice: 'p1', count: 2 }), { week: 'SQ01-1', day, practice: 'p1', count: 2 });
  assert.throws(() => setTick(db, { week: 'SQ01-1', day: '2999-01-01', practice: 'p1', count: 1 }), /day to come/);
  assert.throws(() => setTick(db, { week: 'SQ01-1', day, practice: 'p1', count: 12 }), /0 to 9/);
  assert.throws(() => setTick(db, { week: 'no', day, practice: 'p1', count: 1 }), /Which practice/);
  assert.deepEqual(setFilm(db, 'f2', { at: 80, max: 80, week: 'SQ01-1' }), { at: 80, max: 80, done: false });
  assert.deepEqual(setFilm(db, 'f2', { at: 10 }), { at: 10, max: 80, done: false }); // the furthest point stays
  assert.equal(setFilm(db, 'f2', { at: 590, done: true }).done, true);
  assert.equal(setFilm(db, 'f2', { at: 0, done: false }).done, true); // watched once stays watched
  // the student's own Watched tick: theirs to set and take away, kept through later progress, done untouched
  assert.equal(setFilm(db, 'f2', { mine: false }).mine, false);
  assert.equal(setFilm(db, 'f2', { at: 20 }).mine, false);
  assert.equal(setFilm(db, 'f2', { at: 20, mine: 'yes' }).mine, false); // only true or false
  assert.deepEqual(setFilm(db, 'f3', { mine: true }), { at: 0, max: 0, done: false, mine: true });
  const marks = setTranscriptMarks(db, 'SQ01-1', [{ id: 'm1', quote: 'notice the Tyrant', prefix: 'to ', suffix: '.', comment: 'Mine too' }, { id: '', quote: 'x' }]);
  assert.deepEqual(marks.map((m) => m.id), ['m1']);
  assert.throws(() => setTranscriptMarks(db, 'SQ01-1', 'nope'), /list of highlights/);
  const page = await questPage(db);
  assert.equal(page.kept.ticks['SQ01-1'][day].p1, 2);
  assert.deepEqual(page.kept.films.last, { week: 'SQ01-1', film: 'f2' });
  assert.equal(page.kept.tmarks['SQ01-1'][0].comment, 'Mine too');
});

// The rings are shared with the phone through the cloud (cloud/quest-ticks.sql, 2026-11-28, the owner's wish): a tick
// here reaches the cloud (with stop for STOP Training), the phone's ticks come back with the page, and a tick made while
// the cloud can't take it waits and goes later.
test('the new Quest shares its rings with the phone through the cloud', async () => {
  const { setTick, syncTicks } = await import('../../quest.js');
  const { askCloud } = await import('../../group-feed.js');
  const { db, asked, cloud } = setup();
  cloud.rings = {};
  useQuest({ cloud: (d, body) => askCloud(d, body) });
  const today = new Date();
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  setTick(db, { week: 'SQ01-1', day, practice: 'p1', count: 1, stop: true });
  await syncTicks(db);
  assert.equal(cloud.rings['SQ01-1'][day].p1, 1);
  assert.deepEqual(asked.find((b) => b.action === 'quest_tick'), { action: 'quest_tick', week: 'SQ01-1', day, practice: 'p1', count: 1, stop: true });
  cloud.rings['SQ01-1'][day].p2 = 1; // ticked on the phone
  assert.equal((await questPage(db)).kept.ticks['SQ01-1'][day].p2, 1);
  cloud.ringsDown = true; // the cloud can't take rings for a while: the tick stays here and waits
  setTick(db, { week: 'SQ01-1', day, practice: 'p1', count: 3 });
  assert.equal(await syncTicks(db), false);
  assert.equal((await questPage(db)).kept.ticks['SQ01-1'][day].p1, 3);
  cloud.ringsDown = false;
  assert.equal(await syncTicks(db), true);
  assert.equal(cloud.rings['SQ01-1'][day].p1, 3);
  assert.equal(db.prepare("SELECT value FROM settings WHERE key = 'quest.ticks-wait'").get().value, '[]');
  useQuest({ cloud: null });
});

// Daniel's summary of each student (cloud/quest-summary.sql, 2026-11-28): a lesson watched to the end and a homework
// marked Done (or not Done again) go to the cloud too, on the same line as the rings. Only the mark, never the words.
// A Done from before the summary goes up once; a cloud that refuses marks never holds up the rings.
test('lessons watched and homework Done reach the cloud for Daniel’s summary', async () => {
  const { setDone, setFilm, setTick, syncTicks, takePhoneDone } = await import('../../quest.js');
  const { askCloud } = await import('../../group-feed.js');
  const { db, cloud } = setup();
  await setDone(db, 1, 1, true); // ticked before this computer could send marks
  cloud.rings = {}; cloud.marks = [];
  useQuest({ cloud: (d, body) => askCloud(d, body) });
  await syncTicks(db);
  assert.deepEqual(cloud.marks, [{ week: 'SQ01-1', kind: 'homework', item: '1', done: true }], 'the earlier Done goes up once');
  await syncTicks(db);
  assert.equal(cloud.marks.length, 1, 'and only once');
  setFilm(db, 'f1', { at: 100, max: 100, week: 'SQ01-1' });
  setFilm(db, 'f1', { at: 590, max: 590, done: true, week: 'SQ01-1' });
  setFilm(db, 'f1', { at: 10, week: 'SQ01-1' }); // watched again: no second mark
  await setDone(db, 1, 1, false);
  takePhoneDone(db, { group: 'SQ01', number: 1, piece: 1, on: true });
  await syncTicks(db);
  assert.deepEqual(cloud.marks.slice(1), [
    { week: 'SQ01-1', kind: 'film', item: 'f1', done: true },
    { week: 'SQ01-1', kind: 'homework', item: '1', done: true },
  ], 'the lesson once, and the homework as it stands now');
  cloud.marksOff = true; // a cloud that doesn't keep marks: the mark is let go, the ring behind it still goes
  const today = new Date();
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  await setDone(db, 1, 1, false);
  setTick(db, { week: 'SQ01-1', day, practice: 'p1', count: 2 });
  assert.equal(await syncTicks(db), true);
  assert.equal(cloud.rings['SQ01-1'][day].p1, 2);
  assert.equal(db.prepare("SELECT value FROM settings WHERE key = 'quest.ticks-wait'").get().value, '[]');
  useQuest({ cloud: null });
});

test('a piece of homework done In Real Life keeps its kind (D, 2026-11-28)', async () => {
  const { db } = setup();
  useQuest({ weeks: async () => [{ group: 'SQ01', number: 2, title: '', call_on: '2026-11-23', homework: [{ text: 'Touch your fingers together.', where: 'life' }, { text: 'x', where: 'moon' }] }] });
  const w = (await questPage(db)).weeks[0];
  assert.deepEqual(w.homework.map((h) => h.where), ['life', 'elsewhere']);
});

// Transcript highlights follow the student between this computer and go Sovran (2026-12-04, the owner: "ok, build it").
// One change at a time here; the phone's changes come as sealed notes (takePhoneTmark); the phone reads the whole list
// back from its sealed shelf (questShelf). A removed highlight never comes back from a late note, and of two changes to
// one comment the later one stands.
test('transcript highlights are shared with the phone, both ways', async () => {
  const { changeTranscriptMark, takePhoneTmark, questShelf, setTranscriptMarks } = await import('../../quest.js');
  const { db } = setup();
  const add = (id, at) => ({ op: 'add', mark: { id, quote: 'notice the Tyrant', prefix: 'to ', suffix: '.', comment: '' } });
  assert.equal(changeTranscriptMark(db, 'SQ01-1', add('c1'), '2026-12-04T10:00:00.000Z').length, 1);
  // From the phone: a new highlight with a comment, then that comment changed.
  assert.equal(takePhoneTmark(db, { kind: 'quest_tmark', op: 'add', k: 'SQ01-1', id: 'p1', quote: 'came out at work', prefix: 'Tyrant ', suffix: '.', comment: 'So true', at: '2026-12-04T10:05:00.000Z' }), true);
  takePhoneTmark(db, { op: 'comment', k: 'SQ01-1', id: 'p1', comment: 'So very true', at: '2026-12-04T10:06:00.000Z' });
  // An older comment arriving late does not undo the newer one.
  takePhoneTmark(db, { op: 'comment', k: 'SQ01-1', id: 'p1', comment: 'old words', at: '2026-12-04T10:05:30.000Z' });
  let shelf = questShelf(db).tmarks['SQ01-1'];
  assert.deepEqual(shelf.map((m) => [m.id, m.comment]), [['c1', ''], ['p1', 'So very true']]);
  assert.equal(shelf[1].updated_at, '2026-12-04T10:06:00.000Z');
  // The same note twice adds nothing.
  takePhoneTmark(db, { op: 'add', k: 'SQ01-1', id: 'p1', quote: 'came out at work', at: '2026-12-04T10:05:00.000Z' });
  assert.equal(questShelf(db).tmarks['SQ01-1'].length, 2);
  // Removed on the phone; the add arriving again later does not bring it back.
  takePhoneTmark(db, { op: 'remove', k: 'SQ01-1', id: 'p1', at: '2026-12-04T10:07:00.000Z' });
  takePhoneTmark(db, { op: 'add', k: 'SQ01-1', id: 'p1', quote: 'came out at work', at: '2026-12-04T10:05:00.000Z' });
  shelf = questShelf(db).tmarks['SQ01-1'];
  assert.deepEqual(shelf.map((m) => m.id), ['c1']);
  // A lesson's transcript has its own key; a wrong key or a wrong note is refused quietly.
  assert.equal(changeTranscriptMark(db, 'SQ01-2~film_9', add('l1')).length, 1);
  assert.deepEqual(Object.keys(questShelf(db).tmarks).sort(), ['SQ01-1', 'SQ01-2~film_9']);
  assert.equal(takePhoneTmark(db, { op: 'add', k: '../x', id: 'z', quote: 'x' }), false);
  assert.equal(takePhoneTmark(db, { op: 'add', k: 'SQ01-1', id: 'z', quote: '   ' }), false);
  assert.throws(() => changeTranscriptMark(db, 'SQ01-1', { op: 'paint' }), /Add, comment or remove/);
  // A phone clock far ahead is not believed.
  takePhoneTmark(db, { op: 'add', k: 'SQ01-1', id: 'f1', quote: 'x y', at: '2999-01-01T00:00:00.000Z' });
  assert.ok(questShelf(db).tmarks['SQ01-1'].find((m) => m.id === 'f1').at < '2999');
  // The older whole-list way still works, and a highlight it drops stays gone.
  setTranscriptMarks(db, 'SQ01-1', [{ id: 'c1', quote: 'notice the Tyrant' }]);
  takePhoneTmark(db, { op: 'add', k: 'SQ01-1', id: 'f1', quote: 'x y', at: '2026-12-04T11:00:00.000Z' });
  assert.deepEqual(questShelf(db).tmarks['SQ01-1'].map((m) => m.id), ['c1']);
});

// What the phone shows (phone/quest-new.js uses My reports' own merge, phone/reports.js): the computer's copy with what
// was done on the phone since laid over it, let go once the computer's copy shows it.
test('the phone lays its own highlight changes over the computer’s copy', async () => {
  const { withPending, stillPending } = await import('../../phone/reports.js');
  const computer = [{ id: 'c1', quote: 'a', comment: '', at: '2026-12-04T10:00:00Z', updated_at: '2026-12-04T10:00:00Z' }];
  const ops = [
    { op: 'add', k: 'SQ01-1', id: 'p1', mark: { quote: 'b', prefix: '', suffix: '', comment: 'mine' }, at: '2026-12-04T10:05:00Z' },
    { op: 'comment', k: 'SQ01-1', id: 'c1', comment: 'later', at: '2026-12-04T10:06:00Z' },
  ];
  assert.deepEqual(withPending(computer, ops).map((m) => [m.id, m.comment]), [['c1', 'later'], ['p1', 'mine']]);
  assert.equal(stillPending(computer, ops).length, 2);
  const after = [{ ...computer[0], comment: 'later', updated_at: '2026-12-04T10:06:00Z' }, { id: 'p1', quote: 'b', comment: 'mine', updated_at: '2026-12-04T10:05:00Z' }];
  assert.equal(stillPending(after, ops).length, 0);
});

// A piece with a name of its own (2026-12-26, the owner's wish: a chat's name says what is in it): the chat is called so,
// and there is only one: started again, the same chat opens, with the words to send only while it is still empty.
test('a piece of homework with a name has one chat, called by it', async () => {
  const { db } = setup();
  const week = { ...SHELF[0], homework: [{ text: 'Tell your story.', where: 'advisor', name: ' My Life  Story ' }, { text: 'Ask.', where: 'advisor' }] };
  useQuest({ weeks: async () => [week], guide: false });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quest-name-'));
  addFirstTags(db);
  const first = await startWork(db, 1, 1, 'chat', { dataDir });
  assert.equal(db.prepare('SELECT title FROM conversations WHERE id = ?').get(first.id).title, 'My Life Story');
  assert.deepEqual(tagsOf(db, 'chat', first.id).map((t) => t.name), ['Sovran Quest']);
  assert.match(first.draft, /homework \(My Life Story\): “Tell your story\.”/);
  assert.equal((await questPage(db)).weeks[0].homework[0].name, 'My Life Story');
  const again = await startWork(db, 1, 1, 'chat', { dataDir });
  assert.deepEqual([again.id, again.draft], [first.id, first.draft]); // nothing sent yet: the words are ready again
  db.prepare("INSERT INTO chat_messages (id, conversation_id, created_at, updated_at, role, text) VALUES ('m1', ?, '2026-12-27T10:00:00Z', '2026-12-27T10:00:00Z', 'user', 'Hello')").run(first.id);
  assert.deepEqual(await startWork(db, 1, 1, 'chat', { dataDir }), { kind: 'chat', id: first.id, href: `/assistant/${first.id}` });
  db.prepare("UPDATE conversations SET deleted_at = '2026-12-28T10:00:00Z' WHERE id = ?").run(first.id); // deleted: a new one
  assert.notEqual((await startWork(db, 1, 1, 'chat', { dataDir })).id, first.id);
  // Without a name nothing changes: each start is a new chat, named by its week.
  const plain = await startWork(db, 1, 2, 'chat', { dataDir });
  assert.match(db.prepare('SELECT title FROM conversations WHERE id = ?').get(plain.id).title, /Homework 2$/);
  assert.notEqual((await startWork(db, 1, 2, 'chat', { dataDir })).id, plain.id);
  useQuest({ weeks: null, guide: false });
});

// INTERMISSION and what is new (25 Dec 2026).
const shelfOf = () => [
  { group: 'SQ01', number: 6, title: 'Meet the Zombies', call_on: '2026-12-21', replay_url: 'https://replay.example/6', homework: [{ text: 'Rest.', where: 'life' }], films: [{ id: 'f6', title: 'Zombies' }], practices: [{ id: 'stop', name: 'STOP Training' }] },
  { group: 'SQ01', number: 7, label: 'INTERMISSION', intermission: true, title: 'Your Life Story', call_on: '2026-12-28', homework: [{ text: 'Tell your life story', where: 'journal' }], films: [], practices: [] },
];
test('a week is called what Daniel named it: on the page, in the journal and for Sovran Advisor; its number stays', async () => {
  const db = prepareDatabase(new DatabaseSync(':memory:'));
  let shelf = [...shelfOf(), { group: 'SQ01', number: 8, label: 'Week 7', title: 'Your Offering', call_on: '2027-01-04', homework: [], films: [], practices: [] }];
  useQuest({ weeks: (d) => cloudWeeks(d, async () => ({ weeks: shelf }), { everyMs: 0 }), transcript: async () => '', lessons: async () => ({}), guide: false, cloud: null });
  const { weeks } = await questPage(db);
  assert.deepEqual(weeks.map((w) => [w.number, w.label, w.intermission]), [[8, 'Week 7', undefined], [7, 'INTERMISSION', true], [6, undefined, undefined]]);
  assert.equal(weeks[1].homework[0].label, 'Sovran Quest · INTERMISSION · Homework 1');
  assert.equal(weeks[2].homework[0].label, 'Sovran Quest · Week 6 · Homework 1');
  addFirstTags(db); // what is begun in the intermission prepares the Destiny Quest
  assert.deepEqual(tagsOf(db, 'entry', (await startWork(db, 7, 1, 'entry')).id).map((t) => t.name), ['Destiny Quest']);
  const words = await questText(db);
  assert.match(words, /INTERMISSION · Your Life Story .*\/quest\/week-7/);
  assert.match(words, /Week 7 · Your Offering .*\/quest\/week-8/);
  // Written on the phone: named the same way.
  assert.equal(takePhoneEntry(db, { group: 'SQ01', number: 7, piece: 1, text: 'Tell your life story' }, { day: '2026-12-29', body: 'I was born.' }).title, 'Sovran Quest · INTERMISSION · Homework 1');
  shelf = [];
});
test('the red dots: only the newest week to begin with, then whatever is added, until it is opened', async () => {
  const db = prepareDatabase(new DatabaseSync(':memory:'));
  const shelf = shelfOf();
  useQuest({ weeks: async () => shelf, guide: false, cloud: null });
  assert.deepEqual(await questNews(db), { weeks: [7], calls: [] });
  assert.deepEqual(await markSeen(db, 7, 'weeks'), { weeks: [], calls: [] });
  // A transcript of an older call, a film in an older week: each says so, and goes when that one was opened.
  shelf[0] = { ...shelf[0], has_transcript: true, films: [...shelf[0].films, { id: 'f7', title: 'One more' }] };
  assert.deepEqual(await questNews(db), { weeks: [6], calls: [6] });
  assert.deepEqual(await markSeen(db, 6, 'calls'), { weeks: [6], calls: [] });
  assert.deepEqual(await markSeen(db, 6, 'weeks'), { weeks: [], calls: [] });
  // Changed words are not something new; a week still to open says nothing.
  shelf[0] = { ...shelf[0], title: 'The Zombies' };
  shelf.push({ group: 'SQ01', number: 8, title: 'Later', opens_at: '2999-01-01T00:00:00Z', homework: [], films: [], practices: [] });
  assert.deepEqual((await questPage(db)).news, { weeks: [], calls: [] });
  await assert.rejects(markSeen(db, 6, 'all'), /A week or a call/);
});
