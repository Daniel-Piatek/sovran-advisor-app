// The steps that are done with the other parts of Sovran Central (offering-central.js): what a step makes is the real thing,
// in its own place, and nothing of it is there without the cloud's words.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { prepareDatabase } from '../../db.js';
import { setLibraryKey, libraryKey } from '../../sovran-library.js';
import { useGroup, askCloud } from '../../group-feed.js';
import { useOffering, offeringPage } from '../../offering.js';
import { centralDo, centralPlaces, centralState } from '../../offering-central.js';
import { getPerson } from '../../people.js';
import { getNote } from '../../notes.js';
import { getTask } from '../../tasks.js';
import { fakeGroupCloud } from '../fake-group-cloud.js';
import { madeUpPage, madeUpSteps } from '../fake-offering.js';
import { centralKeys, centralWords } from '../fake-central.js';

const KEY = 'sovran_madeupmadeupmadeupmadeup';
const ME = 'client-aaaaaaaaaaaa';

async function setup({ central = { words: centralWords }, open = 4 } = {}) {
  const db = prepareDatabase(new DatabaseSync(':memory:'));
  setLibraryKey(db, KEY);
  const cloud = fakeGroupCloud({ students: { [KEY]: { id: ME, name: 'Maya' } }, offering: { page: { ...madeUpPage, ...(central ? { central } : {}) }, steps: madeUpSteps, open: { [ME]: open }, off: [] } });
  useGroup({ fetch: cloud.fetcher, url: 'https://cloud.test/group-feed', keyOf: libraryKey, guideApp: false });
  useOffering({ cloud: askCloud, everyMs: 0, library: async () => new Response('{}', { status: 404 }) });
  await offeringPage(db);
  return { db, run: (op, input = {}) => centralDo(db, { op, ...input }) };
}

test('it shows only once the words are in the cloud and a stage is open', async () => {
  assert.equal(centralState((await setup()).db).open, true);
  assert.equal(centralState((await setup({ central: null })).db).open, false);
  assert.equal(centralState((await setup({ central: true })).db).open, false);
  assert.equal(centralState((await setup({ open: 0 })).db).open, false);
});

test('the words are safe to put on a page, and every one is asked for by one key', async () => {
  const { db } = await setup({ central: { words: { '1.1': 'Your <b>Notes</b> <img src=x onerror="go()"> & more', '1.2': 7 } } });
  assert.deepEqual(centralState(db).words, { '1.1': 'Your <b>Notes</b> img src=x onerror=”go()”> and more' });
  assert.ok(centralKeys.length > 400);
});

test('a person from a step is in People, with the talk in the calendar and what was said on their page', async () => {
  const { db, run } = await setup();
  const id = run('person', { name: 'Ana', how: 'From the choir', from: 10, kind: 'need' }).last;
  assert.equal(getPerson(db, id).name, 'Ana');
  const now = run('talk', { id, day: '2027-02-01', time: '10:00', title: 'A talk' });
  const event = now.events[now.people.find((x) => x.id === id).event];
  assert.equal(event.at.slice(0, 16), '2027-02-01T10:00');
  assert.throws(() => run('talk', { id, day: 'soon', time: '10:00' }), /choose a day/);
});

test('a page for each part comes back with the step, and a note is only added to', async () => {
  const { db, run } = await setup();
  const first = run('note', { step: 21, key: 'page-one', title: 'One', body: 'Begun' });
  const id = first.steps[21]['page-one'];
  assert.equal(first.notes[id].body, 'Begun'); // right away, so that the step can go on with it
  run('note', { step: 21, key: 'page-one', title: 'One', add: 'More' });
  assert.match(getNote(db, id).body, /^Begun[\s\S]*More/);
});

test('a reminder set in a step leads back to it, and goes when the student is back', async () => {
  const { db, run } = await setup();
  const now = run('remind', { step: 5, key: 'again', text: 'Look again', day: '2027-02-01' });
  const { task } = now.steps[5].reminders.again;
  assert.equal(getTask(db, task).text, 'Look again');
  assert.deepEqual(centralPlaces(db, [{ task_id: task }, { task_id: 'other' }]).map((x) => x.place?.to), ['/destiny-quest/step-5', undefined]);
});
