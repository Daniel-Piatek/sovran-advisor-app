// Mail groups (schema 87, 2026-12-27): several people under one name, such as a class, so writing to all of them is one word in To.
// A group is only in this database. In To, Cc and Bcc it stands as group:<id>, and becomes its addresses when the mail is sent:
// a mail that waits as a draft goes to who is in the group on the day it leaves.

// Each person in a group points at their contact in People (schema 91, 2027-01-01, D's answer to question 140: "agree"), and
// the group uses that contact's MAIN address (the first on their page), so you change an address in one place. An address
// that is not their main one is kept as it is ("keep") until you choose: use their main one, or make it their main one.

import { randomUUID } from 'node:crypto';
import { addressesOf, mainAddressOf } from './people.js';
import { KIND_ORDER, TAG_KINDS, itemsWithTags, nameKey } from './tags.js';

const now = () => new Date().toISOString();
const fail = (status, message) => Object.assign(new Error(message), { status });
const ADDRESS = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const list = (text) => { try { const v = JSON.parse(text); return Array.isArray(v) ? v : []; } catch { return []; } };

// The person now, following a merge to the one that was kept; null when they are gone.
export function personNow(db, id) {
  for (let hops = 0, at = id; at && hops < 10; hops++) {
    const p = db.prepare('SELECT id, name, emails, deleted_at, merged_into FROM people WHERE id = ?').get(at);
    if (!p) return null;
    if (!p.deleted_at) return p;
    at = p.merged_into;
  }
  return null;
}
// The one person whose page has this address, or null (none, or more than one).
export function personWithAddress(db, email) {
  const like = `%${String(email).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const found = db.prepare("SELECT id, name, emails FROM people WHERE deleted_at IS NULL AND lower(emails) LIKE ? ESCAPE '\\'").all(like)
    .filter((p) => addressesOf(p.emails).includes(email));
  return found.length === 1 ? found[0] : null;
}

// One person as the group uses them: email is the address that is sent to; main is their contact's main address.
function memberNow(db, m) {
  const person = m.person_id ? personNow(db, m.person_id) : null;
  const main = person ? mainAddressOf(person.emails) : '';
  const email = person && main && !m.keep ? main : m.email;
  return { name: person?.name || m.name || '', email, person_id: person?.id ?? null, keep: Boolean(person && m.keep), main };
}
const rowOf = (db, r) => ({ id: r.id, name: r.name, people: list(r.people).map((m) => memberNow(db, m)) });

export const listMailGroups = (db) => db.prepare('SELECT * FROM mail_groups WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE').all().map((r) => rowOf(db, r));

const cleanName = (db, value, id = '') => {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) throw fail(400, 'Give the group a name.');
  if (db.prepare('SELECT 1 FROM mail_groups WHERE deleted_at IS NULL AND name = ? COLLATE NOCASE AND id <> ?').get(name, id)) throw fail(409, `There is a group called “${name}” already.`);
  return name;
};
// A person given with person_id keeps it; one given by address alone finds their contact. An address that is not the
// contact's main one is kept as it is (keep), unless keep: false is sent, which means "use their main address".
export function memberOf(db, p) {
  const email = String(p?.email ?? '').trim().toLowerCase();
  if (!ADDRESS.test(email)) throw fail(400, `“${email.slice(0, 80)}” is not an address. One looks like this: name@example.com.`);
  const person = (p.person_id && personNow(db, String(p.person_id))) || personWithAddress(db, email);
  const member = { name: String(p.name ?? '').trim().slice(0, 120), email };
  if (!person) return member;
  const main = mainAddressOf(person.emails);
  const keep = typeof p.keep === 'boolean' ? p.keep : Boolean(main) && main !== email;
  return { ...member, person_id: person.id, ...(keep ? { keep: true } : {}) };
}
const cleanPeople = (db, value, { empty = false } = {}) => {
  const seen = new Map();
  for (const p of Array.isArray(value) ? value : []) {
    const member = memberOf(db, p);
    const key = member.person_id && !member.keep ? `person:${member.person_id}` : member.email;
    if (!seen.has(key)) seen.set(key, member);
  }
  if (!seen.size && !empty) throw fail(400, 'A group needs at least one person.');
  if (seen.size > 100) throw fail(400, 'A group has 100 people at most.');
  return JSON.stringify([...seen.values()]);
};

// empty: true when the group is made on the People page, by its name first (2027-01-01); people are added on its page.
export function createMailGroup(db, { name, people, empty = false }) {
  const [id, time] = [randomUUID(), now()];
  db.prepare('INSERT INTO mail_groups (id, created_at, updated_at, name, people) VALUES (?, ?, ?, ?, ?)').run(id, time, time, cleanName(db, name), cleanPeople(db, people, { empty: empty === true }));
  return rowOf(db, db.prepare('SELECT * FROM mail_groups WHERE id = ?').get(id));
}

const mustHave = (db, id) => db.prepare('SELECT * FROM mail_groups WHERE id = ? AND deleted_at IS NULL').get(id) ?? (() => { throw fail(404, 'That group is not here any more.'); })();

export function updateMailGroup(db, id, input) {
  const row = mustHave(db, id);
  db.prepare('UPDATE mail_groups SET name = ?, people = ?, updated_at = ? WHERE id = ?')
    .run('name' in input ? cleanName(db, input.name, id) : row.name, 'people' in input ? cleanPeople(db, input.people, { empty: true }) : row.people, now(), id);
  return rowOf(db, mustHave(db, id));
}

// Kept, with deleted_at. The people in it, and every mail sent to it, stay as they are.
// Undo on the People page's Groups (2027-01-01): the group comes back as it was, unless another has taken its name.
export function restoreMailGroup(db, id) {
  const row = db.prepare('SELECT * FROM mail_groups WHERE id = ? AND deleted_at IS NOT NULL').get(id);
  if (!row) throw fail(404, 'That group is not in the deleted ones.');
  cleanName(db, row.name, id);
  db.prepare('UPDATE mail_groups SET deleted_at = NULL, updated_at = ? WHERE id = ?').run(now(), id);
  return rowOf(db, mustHave(db, id));
}

export function deleteMailGroup(db, id) {
  mustHave(db, id);
  db.prepare('UPDATE mail_groups SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now(), now(), id);
  return { id, deleted: true };
}

// Addresses and group:<id>s, as addresses.
// A person in a group goes to their contact's main address as it is on the day the mail leaves.
export const expandGroups = (db, all) => all.flatMap((a) => (/^group:/i.test(a) ? rowOf(db, mustHave(db, a.slice(6))).people.map((p) => p.email) : [a]));

// Schema 101: every person in a group who has a contact is linked to it. Where the group's address is the contact's main one,
// the group follows the contact from now on; where it is another address, it is kept (nothing about who gets the mail changes).
export function linkGroupsToPeople(db) {
  const differ = [];
  for (const r of db.prepare('SELECT id, name, people FROM mail_groups').all()) {
    const people = list(r.people).map((m) => {
      if (m.person_id || !ADDRESS.test(String(m.email ?? ''))) return m;
      const person = personWithAddress(db, String(m.email).toLowerCase());
      if (!person) return m;
      const main = mainAddressOf(person.emails);
      if (main && main !== m.email) differ.push({ group: r.name, name: person.name, email: m.email, main });
      return { ...m, person_id: person.id, ...(main && main !== m.email ? { keep: true } : {}) };
    });
    db.prepare('UPDATE mail_groups SET people = ? WHERE id = ?').run(JSON.stringify(people), r.id);
  }
  return differ;
}

// ---- A group's history (People › Groups, 2027-01-02, D's answer to question 178: an email to the group is written in the
// student's own Gmail, filled in from here; the page lists those and what carries a tag of the group's name. Mail to one person
// in it is not listed.) ----

const MAX_SUBJECT = 300;

// POST /api/mail/groups/:id/writes { subject, via }: you opened an email to the whole group; answers the addresses to put in it.
export function writeToGroup(db, id, { subject = '', via = 'gmail' } = {}) {
  const group = rowOf(db, mustHave(db, id));
  if (!group.people.length) throw Object.assign(new Error('Nobody is in this group yet.'), { status: 400 });
  if (!['gmail', 'mail-app'].includes(via)) throw Object.assign(new Error('Gmail or your mail app.'), { status: 400 });
  const row = { id: randomUUID(), subject: String(subject ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_SUBJECT) };
  const time = new Date().toISOString();
  db.prepare('INSERT INTO mail_group_writes (id, created_at, updated_at, group_id, subject, via) VALUES (?, ?, ?, ?, ?, ?)').run(row.id, time, time, id, row.subject, via);
  return { id: row.id, addresses: [...new Set(group.people.map((p) => p.email).filter(Boolean))] };
}

// DELETE /api/mail/groups/:id/writes/:write: it was not sent after all (kept, deleted_at).
export function dropGroupWrite(db, id, writeId) {
  const time = new Date().toISOString();
  const done = db.prepare('UPDATE mail_group_writes SET deleted_at = ?, updated_at = ? WHERE id = ? AND group_id = ? AND deleted_at IS NULL').run(time, time, writeId, id);
  if (!done.changes) throw Object.assign(new Error('Not found'), { status: 404 });
  return { ok: true };
}

export function groupHistory(db, id) {
  const r = mustHave(db, id);
  const mails = db.prepare('SELECT id, subject, created_at, via FROM mail_group_writes WHERE group_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100').all(id)
    .map((w) => ({ id: w.id, subject: w.subject, at: w.created_at, via: w.via }));
  // What carries a tag of the group's name (SQ01 the group, #SQ01 the tag).
  const tag = db.prepare('SELECT id, name FROM tags WHERE deleted_at IS NULL').all().find((t) => nameKey(t.name) === nameKey(r.name));
  const tagged = tag ? KIND_ORDER.flatMap((kind) => itemsWithTags(db, [tag.id], kind, { limit: 50 }).map((i) => ({ kind, label: TAG_KINDS[kind].label, title: i.title, detail: i.detail, path: i.path }))) : [];
  return { mails, tag: tag ? { id: tag.id, name: tag.name } : null, tagged };
}
