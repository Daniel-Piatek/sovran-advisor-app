// A person's main address and labels, and groups that follow the contact (schema 91, 2027-01-01, D's answer to question 140).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { prepareDatabase, openDatabase } from '../../db.js';
import { createPerson, updatePerson, getPerson, mainAddressOf, withMainFirst, cleanEmailLabels } from '../../people.js';
import { createMailGroup, updateMailGroup, listMailGroups, expandGroups } from '../../mail-groups.js';
import { mergePeople } from '../../merge-people.js';

const fresh = () => prepareDatabase(new DatabaseSync(':memory:'));

test('the first address is the main one; labels stay only on addresses that are still there', () => {
  assert.equal(mainAddressOf('Ana@Work.example\nana@home.example'), 'ana@work.example');
  assert.equal(withMainFirst('a@x.example\nb@x.example\nc@x.example', 'C@x.example'), 'c@x.example\na@x.example\nb@x.example');
  assert.throws(() => withMainFirst('a@x.example', 'z@x.example'), /not one of their addresses/);
  assert.equal(cleanEmailLabels('{"A@x.example":"Work","gone@x.example":"Personal","b@x.example":""}', 'a@x.example\nb@x.example'), '{"a@x.example":"Work"}');
  const db = fresh();
  const ana = createPerson(db, { name: 'Ana', emails: 'ana@work.example\nana@home.example', email_labels: '{"ana@home.example":"Personal"}' });
  assert.equal(ana.email_labels, '{"ana@home.example":"Personal"}');
  const changed = updatePerson(db, ana.id, { emails: 'ana@home.example\nana@work.example', email_labels: '{"ana@home.example":"Personal","ana@work.example":"Work"}' });
  assert.equal(mainAddressOf(changed.emails), 'ana@home.example');
  assert.deepEqual(JSON.parse(changed.email_labels), { 'ana@home.example': 'Personal', 'ana@work.example': 'Work' });
  assert.equal(updatePerson(db, ana.id, { emails: 'ana@work.example' }).email_labels, '{"ana@work.example":"Work"}');
});

test('a group uses the contact’s main address, and follows it when it changes on the contact', () => {
  const db = fresh();
  const ana = createPerson(db, { name: 'Ana Ruiz', emails: 'ana@work.example\nana@home.example' });
  const group = createMailGroup(db, { name: 'Walkers', people: [{ email: 'ana@work.example' }, { name: 'Tom', email: 'tom@x.example' }] });
  assert.deepEqual(group.people[0], { name: 'Ana Ruiz', email: 'ana@work.example', person_id: ana.id, keep: false, main: 'ana@work.example' });
  assert.deepEqual(group.people[1], { name: 'Tom', email: 'tom@x.example', person_id: null, keep: false, main: '' });
  updatePerson(db, ana.id, { emails: 'ana@new.example\nana@home.example' });
  assert.deepEqual(expandGroups(db, [`group:${group.id}`]), ['ana@new.example', 'tom@x.example']);
  // Saved back from the page as the page had it: still following.
  updateMailGroup(db, group.id, { people: listMailGroups(db)[0].people });
  updatePerson(db, ana.id, { emails: 'ana@home.example\nana@new.example' });
  assert.equal(listMailGroups(db)[0].people[0].email, 'ana@home.example');
});

test('an address that is not their main one is kept until you choose; “use their main” lets it follow', () => {
  const db = fresh();
  const ana = createPerson(db, { name: 'Ana', emails: 'ana@work.example\nana@home.example' });
  const group = createMailGroup(db, { name: 'Walkers', people: [{ email: 'ana@home.example' }] });
  assert.deepEqual(group.people[0], { name: 'Ana', email: 'ana@home.example', person_id: ana.id, keep: true, main: 'ana@work.example' });
  assert.deepEqual(expandGroups(db, [`group:${group.id}`]), ['ana@home.example']);
  const chose = updateMailGroup(db, group.id, { people: group.people.map((p) => ({ ...p, keep: false })) });
  assert.equal(chose.people[0].email, 'ana@work.example');
  assert.equal(chose.people[0].keep, false);
});

test('a merged person is followed to the one that was kept; a deleted one keeps the group’s address', () => {
  const db = fresh();
  const a = createPerson(db, { name: 'Ana', emails: 'ana@one.example' });
  const b = createPerson(db, { name: 'Ana R', emails: 'ana@two.example' });
  const group = createMailGroup(db, { name: 'G', people: [{ email: 'ana@two.example' }] });
  mergePeople(db, a.id, b.id, { emails: 'both' });
  assert.deepEqual(expandGroups(db, [`group:${group.id}`]), ['ana@one.example']);
  db.prepare('UPDATE people SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), a.id);
  assert.deepEqual(expandGroups(db, [`group:${group.id}`]), ['ana@two.example']);
  assert.ok(getPerson(db, b.id) === null);
});

test('schema 91: groups are linked to their contacts, and nobody’s address changes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'main-email-'));
  const db = openDatabase(dir);
  const mike = createPerson(db, { name: 'Mike', emails: 'mike@work.example\nmike@home.example' });
  const zoe = createPerson(db, { name: 'Zoe', emails: 'zoe@x.example' });
  db.prepare("INSERT INTO mail_groups (id, created_at, updated_at, name, people) VALUES ('g1', 'now', 'now', 'SQ', ?)")
    .run(JSON.stringify([{ name: 'Mike', email: 'mike@home.example' }, { name: 'Zoe', email: 'zoe@x.example' }, { name: 'Lou', email: 'lou@x.example' }]));
  db.exec('ALTER TABLE people DROP COLUMN email_labels; PRAGMA user_version = 90');
  db.close();
  const again = openDatabase(dir);
  const [group] = listMailGroups(again);
  assert.deepEqual(group.people.map((p) => [p.email, p.person_id, p.keep]), [['mike@home.example', mike.id, true], ['zoe@x.example', zoe.id, false], ['lou@x.example', null, false]]);
  assert.equal(group.people[0].main, 'mike@work.example');
  assert.equal(again.prepare('SELECT email_labels FROM people WHERE id = ?').get(mike.id).email_labels, '{}');
  again.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('People › Groups: a group can be made by its name alone, emptied, and brought back after Delete', async () => {
  const { restoreMailGroup, deleteMailGroup } = await import('../../mail-groups.js');
  const db = fresh();
  const g = createMailGroup(db, { name: 'SQ02', people: [], empty: true });
  assert.deepEqual(g.people, []);
  assert.throws(() => createMailGroup(db, { name: 'Other', people: [] }), /at least one/);
  updateMailGroup(db, g.id, { people: [{ email: 'a@x.example' }] });
  assert.deepEqual(updateMailGroup(db, g.id, { people: [] }).people, []);
  deleteMailGroup(db, g.id);
  assert.deepEqual(listMailGroups(db), []);
  assert.equal(restoreMailGroup(db, g.id).name, 'SQ02');
  assert.throws(() => restoreMailGroup(db, g.id), /not in the deleted/);
});

test('schema 93, question 178: an email written in Gmail to a group is listed on its page until you take it off; tagged items too', async () => {
  const { groupHistory, writeToGroup, dropGroupWrite } = await import('../../mail-groups.js');
  const { addItemTag } = await import('../../tags.js');
  const { createNote } = await import('../../notes.js');
  const db = fresh();
  const ana = createPerson(db, { name: 'Ana', emails: 'ana@work.example\nana@home.example' });
  const g = createMailGroup(db, { name: 'SQ02', people: [{ person_id: ana.id, email: 'ana@work.example' }, { email: 'lou@x.example' }, { email: 'LOU@x.example' }] });
  const empty = createMailGroup(db, { name: 'Empty', people: [], empty: true });
  assert.throws(() => writeToGroup(db, empty.id, { subject: 'Hi' }), /Nobody/);
  assert.throws(() => writeToGroup(db, g.id, { via: 'pigeon' }), /Gmail or your mail app/);
  const w = writeToGroup(db, g.id, { subject: '  Homework   week 2 ' });
  assert.deepEqual(w.addresses, ['ana@work.example', 'lou@x.example']);
  writeToGroup(db, g.id, { subject: 'Not sent', via: 'mail-app' });
  let h = groupHistory(db, g.id);
  assert.deepEqual(h.mails.map((m) => [m.subject, m.via]).sort(), [['Homework week 2', 'gmail'], ['Not sent', 'mail-app']]);
  dropGroupWrite(db, g.id, h.mails.find((m) => m.subject === 'Not sent').id);
  assert.throws(() => dropGroupWrite(db, empty.id, w.id), /Not found/);
  h = groupHistory(db, g.id);
  assert.deepEqual(h.mails.map((m) => m.subject), ['Homework week 2']);
  assert.deepEqual(h.tagged, []);
  addItemTag(db, 'note', createNote(db, { title: 'Letter to the class', body: 'x' }).id, { name: 'sq02' });
  assert.deepEqual(groupHistory(db, g.id).tagged.map((t) => [t.kind, t.title]), [['note', 'Letter to the class']]);
});
