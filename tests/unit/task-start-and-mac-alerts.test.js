// A task's start day (its due is then the finish day), and reminders told to the Mac (mac-alerts.js), 2027-01-01.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { prepareDatabase, SCHEMA_VERSION } from '../../db.js';
import { createTask, changeTask, checkTaskInput, changeReminder, localMinute } from '../../tasks.js';
import { tellMac, untoldReminders } from '../../mac-alerts.js';
import { addressesIn } from '../../public/task-links.js';

const emptyDb = () => prepareDatabase(new DatabaseSync(':memory:'));
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return localMinute(d).slice(0, 10); };

test('a task keeps a start day apart from its finish day, never after it', () => {
  const db = emptyDb();
  const task = createTask(db, { text: 'Write week 2', due: day(10), start_day: day(3), remind_time: '10:00' });
  assert.deepEqual([task.start_day, task.due], [day(3), day(10)]);
  assert.equal(changeTask(db, task.id, { start_day: day(4) }).start_day, day(4));
  assert.equal(changeTask(db, task.id, { start_day: '' }).start_day, '');
  assert.throws(() => changeTask(db, task.id, { start_day: day(11) }), /after the finish day/);
  assert.equal(checkTaskInput({ text: 'x', start_day: day(5), due: day(2) }), 'The start day is after the finish day.');
  assert.equal(checkTaskInput({ text: 'x', start_day: 'soon' }), 'start_day is a date (YYYY-MM-DD), or empty.');
  // A change to the finish day or the start day leaves the reminder as it was.
  assert.equal(changeTask(db, task.id, { start_day: day(3) }).reminder.at, `${day(10)}T10:00`);
});

test('an older database gets start days and told reminders, every row kept; old due reminders are not told again', () => {
  const db = emptyDb();
  const old = createTask(db, { text: 'Old one', due: day(-2), remind_time: '09:00' });
  const later = createTask(db, { text: 'Later one', due: day(2), remind_time: '09:00' });
  db.exec('ALTER TABLE tasks DROP COLUMN start_day; ALTER TABLE reminders DROP COLUMN told_at; PRAGMA user_version = 89;');
  prepareDatabase(db);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
  assert.equal(db.prepare('SELECT count(*) AS n FROM tasks').get().n, 2);
  assert.equal(db.prepare('SELECT start_day FROM tasks WHERE id = ?').get(old.id).start_day, '');
  const untold = untoldReminders(db, `${day(3)}T00:00`).map((r) => r.text);
  assert.deepEqual(untold, ['Later one'], 'the one already due when the app moved forward is not told');
  assert.ok(later);
});

test('the Mac is told of each reminder once at its time, and again after a snooze', async () => {
  const db = emptyDb();
  const task = createTask(db, { text: 'Call Lena', due: day(0), remind_time: '00:00' });
  const told = [];
  const notify = async (title, body) => { told.push(body); };
  assert.equal(await tellMac(db, { notify }), 1);
  assert.equal(await tellMac(db, { notify }), 0, 'not twice');
  assert.deepEqual(told, ['Call Lena']);
  changeReminder(db, task.reminder.id, { snooze: 'tomorrow' });
  assert.equal(await tellMac(db, { notify }), 0, 'not before the snooze is over');
  assert.equal(await tellMac(db, { notify, at: `${day(1)}T23:59` }), 1, 'again once the snooze is over');
  changeTask(db, task.id, { done: true });
  assert.equal(await tellMac(db, { notify, at: `${day(5)}T00:00` }), 0, 'a finished task is never told');
});

test('after a long sleep the Mac gets three, and one line for the rest', async () => {
  const db = emptyDb();
  for (const n of [1, 2, 3, 4, 5]) createTask(db, { text: `Task ${n}`, due: day(0), remind_time: '00:00' });
  const told = [];
  await tellMac(db, { notify: async (title, body) => told.push(body) });
  assert.deepEqual(told, ['Task 1', 'Task 2', 'Task 3', '2 more. Open APP Daniel to see them.']);
});

test('web addresses in a task become links', () => {
  assert.deepEqual(addressesIn('Post it on https://livesovran.com/dq. Then www.example.org, and see livesovran.com/week-2 too'), [
    { shown: 'https://livesovran.com/dq', href: 'https://livesovran.com/dq' },
    { shown: 'www.example.org', href: 'https://www.example.org' },
    { shown: 'livesovran.com/week-2', href: 'https://livesovran.com/week-2' },
  ]);
  assert.deepEqual(addressesIn('Mail d@example.com about notes.txt'), []);
});
