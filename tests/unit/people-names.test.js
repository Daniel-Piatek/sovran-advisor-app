// A Library search may carry the student's words, never a name from People (people-names.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../../db.js';
import { createPerson, deleteContact } from '../../people.js';
import { namesIn } from '../../people-names.js';

test('whole names and first names, as whole words in any case, anywhere in the search', () => {
  const db = openDatabase(fs.mkdtempSync(path.join(os.tmpdir(), 'names-')));
  createPerson(db, { name: 'Mira Kovač' });
  createPerson(db, { name: 'Jonas' });
  createPerson(db, { name: 'Al' });
  const gone = createPerson(db, { name: 'Theodora' });
  deleteContact(db, 'person', gone.id);
  assert.deepEqual(namesIn(db, { situation: 'My sister had planned the whole birthday and I said fine.', question: 'Why do I say fine?' }), []);
  assert.deepEqual(namesIn(db, { situation: 'mira planned the birthday', already: ['astro.moon'] }), ['Mira']);
  assert.deepEqual(namesIn(db, { situation: 'I argued with JONAS and walked out' }).sort(), ['Jonas']);
  assert.deepEqual(namesIn(db, { situation: 'Miranda and Jonasson, Theodora, Al' }), [], 'part of a word, a deleted person, a name under three letters');
  assert.deepEqual(namesIn(db, { so_far: ['about Mira Kovač'] }), ['Mira Kovač']);
});
