// Mail groups (schema 87, 2026-12-27): several people under one name, such as a class, so writing to all of them is one word in To.
// A group is only in this database. In To, Cc and Bcc it stands as group:<id>, and becomes its addresses when the mail is sent:
// a mail that waits as a draft goes to who is in the group on the day it leaves.

import { randomUUID } from 'node:crypto';

const now = () => new Date().toISOString();
const fail = (status, message) => Object.assign(new Error(message), { status });
const ADDRESS = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const list = (text) => { try { const v = JSON.parse(text); return Array.isArray(v) ? v : []; } catch { return []; } };
const rowOf = (r) => ({ id: r.id, name: r.name, people: list(r.people) });

export const listMailGroups = (db) => db.prepare('SELECT * FROM mail_groups WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE').all().map(rowOf);

const cleanName = (db, value, id = '') => {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) throw fail(400, 'Give the group a name.');
  if (db.prepare('SELECT 1 FROM mail_groups WHERE deleted_at IS NULL AND name = ? COLLATE NOCASE AND id <> ?').get(name, id)) throw fail(409, `There is a group called “${name}” already.`);
  return name;
};
const cleanPeople = (value) => {
  const seen = new Map();
  for (const p of Array.isArray(value) ? value : []) {
    const email = String(p?.email ?? '').trim().toLowerCase();
    if (!ADDRESS.test(email)) throw fail(400, `“${email.slice(0, 80)}” is not an address. One looks like this: name@example.com.`);
    if (!seen.has(email)) seen.set(email, { name: String(p.name ?? '').trim().slice(0, 120), email });
  }
  if (!seen.size) throw fail(400, 'A group needs at least one person.');
  if (seen.size > 100) throw fail(400, 'A group has 100 people at most.');
  return JSON.stringify([...seen.values()]);
};

export function createMailGroup(db, { name, people }) {
  const [id, time] = [randomUUID(), now()];
  db.prepare('INSERT INTO mail_groups (id, created_at, updated_at, name, people) VALUES (?, ?, ?, ?, ?)').run(id, time, time, cleanName(db, name), cleanPeople(people));
  return rowOf(db.prepare('SELECT * FROM mail_groups WHERE id = ?').get(id));
}

const mustHave = (db, id) => db.prepare('SELECT * FROM mail_groups WHERE id = ? AND deleted_at IS NULL').get(id) ?? (() => { throw fail(404, 'That group is not here any more.'); })();

export function updateMailGroup(db, id, input) {
  const row = mustHave(db, id);
  db.prepare('UPDATE mail_groups SET name = ?, people = ?, updated_at = ? WHERE id = ?')
    .run('name' in input ? cleanName(db, input.name, id) : row.name, 'people' in input ? cleanPeople(input.people) : row.people, now(), id);
  return rowOf(mustHave(db, id));
}

// Kept, with deleted_at. The people in it, and every mail sent to it, stay as they are.
export function deleteMailGroup(db, id) {
  mustHave(db, id);
  db.prepare('UPDATE mail_groups SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now(), now(), id);
  return { id, deleted: true };
}

// Addresses and group:<id>s, as addresses.
export const expandGroups = (db, all) => all.flatMap((a) => (/^group:/i.test(a) ? list(mustHave(db, a.slice(6)).people).map((p) => p.email) : [a]));
