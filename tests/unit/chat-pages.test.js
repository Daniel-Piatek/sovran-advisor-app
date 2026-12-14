// [[ in Sovran Advisor's box (chat-pages.js): names first, then words inside, and what Sovran Advisor is told.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { prepareDatabase } from '../../db.js';
import { createNote, deleteNote } from '../../notes.js';
import { createPerson } from '../../people.js';
import { chatPages, pagesNamed } from '../../chat-pages.js';

const emptyDb = () => prepareDatabase(new DatabaseSync(':memory:'));

test('names that fit come first, then notes with the words inside, each once', () => {
  const db = emptyDb();
  const garden = createNote(db, { title: 'Garden plans', body: 'Roses by the wall.' });
  const other = createNote(db, { title: 'Spring list', body: 'Buy seeds for the **garden** and a [hose](https://example.com).' });
  createNote(db, { title: 'Old garden', body: 'gone' }).id;
  deleteNote(db, db.prepare(`SELECT id FROM notes WHERE title = 'Old garden'`).get().id);
  const found = chatPages(db, 'garden');
  assert.deepEqual(found.titles.map((t) => t.title), ['Garden plans']);
  assert.deepEqual(found.bodies.map((b) => b.id), [other.id]);
  assert.match(found.bodies[0].piece, /seeds for the garden and a hose/);
  assert.ok(!found.bodies.some((b) => b.id === garden.id));
});

test('a name that starts with the words ranks above one that only holds them', () => {
  const db = emptyDb();
  createNote(db, { title: 'My mother', body: '' });
  createNote(db, { title: 'Mother and son', body: '' });
  createPerson(db, { name: 'Mo Farah' });
  const found = chatPages(db, 'mo').titles.map((t) => t.title);
  // Both names that start with "mo" come before the one where it only starts a later word; which of the two is first
  // depends on which was changed last, and both can be made in the same millisecond.
  assert.equal(found.length, 3);
  assert.equal(found[2], 'My mother');
  assert.deepEqual(found.slice(0, 2).sort(), ['Mo Farah', 'Mother and son']);
  assert.equal(chatPages(db, 'mother s').titles[0].title, 'Mother and son');
});

test('nothing typed: the latest notes, no words inside', () => {
  const db = emptyDb();
  createNote(db, { title: 'One', body: 'x' });
  const found = chatPages(db, '');
  assert.equal(found.titles[0].title, 'One');
  assert.deepEqual(found.bodies, []);
});

test('Sovran Advisor is told which page each [[name]] is, and to find a [[find: ...]]', () => {
  const db = emptyDb();
  const first = createNote(db, { title: 'Plan', body: 'a' });
  const second = createNote(db, { title: 'Plan', body: 'b' });
  const lines = pagesNamed(db, 'Compare [[Plan]] with [[find: the note about my sister]] and [[Nowhere]]', [first.id]);
  assert.equal(lines.length, 3);
  assert.match(lines[0], new RegExp(`id ${first.id}`));
  assert.doesNotMatch(lines[0], new RegExp(second.id));
  assert.match(lines[1], /fits “the note about my sister”/);
  assert.match(lines[1], /meaning/);
  assert.match(lines[2], /no page has that exact name/);
  // Typed by hand: found by its exact name.
  assert.match(pagesNamed(db, 'see [[plan]]')[0], /note “Plan”/);
  assert.deepEqual(pagesNamed(db, 'no brackets here'), []);
});
