// How a mail's words look, groups, and hiding people from each other (mail-words.js, mail-groups.js, schema 87, 2026-12-27).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { prepareDatabase, openDatabase, SCHEMA_VERSION } from '../../db.js';
import { importMboxText } from '../../mail.js';
import { makeMailbox } from '../../scripts/demo-mail.js';
import { wordsOf } from '../../mail-words.js';
import { buildRaw, composeSend, MOST_PEOPLE } from '../../mail-send.js';
import { saveDraft, getDraft } from '../../mail-drafts.js';
import { createMailGroup, updateMailGroup, deleteMailGroup, listMailGroups } from '../../mail-groups.js';
import { parseMessage } from '../../mbox.js';
import { startServer } from '../../server.js';

function demo() {
  const db = prepareDatabase(new DatabaseSync(':memory:'));
  importMboxText(db, makeMailbox({ filler: 0 }).text, { email: 'Demo@example.com', filename: 'demo.mbox' });
  return { db, accountId: db.prepare('SELECT id FROM mail_accounts').get().id };
}
const WORDS = 'Hello **Quester**,\n\nHere’s how:\n\n* Open [Sovran Central]{.c-crimson}\n  * Update it\n  * Look *around*\n* Read [this page](https://a.example/x?y=1&z=2)\n\nWarm wishes\\\nMe';

test('both versions: the html keeps bold, colours, nested lists and links; the plain text says the same', () => {
  const { html, text } = wordsOf(WORDS);
  assert.match(html, /Hello <strong>Quester<\/strong>,/);
  assert.match(html, /<span style="color:#[0-9a-f]{6}">Sovran Central<\/span>/i);
  assert.match(html, /<ul [^>]*>\s*<li [^>]*>Open [\s\S]*?<ul [^>]*>\s*<li [^>]*>Update it<\/li>/);
  assert.match(html, /<a href="https:\/\/a\.example\/x\?y=1&amp;z=2">this page<\/a>/);
  assert.match(html, /Warm wishes<br \/>\nMe/);
  assert.equal(text, 'Hello Quester,\n\nHere’s how:\n\n- Open Sovran Central\n  - Update it\n  - Look around\n- Read this page (https://a.example/x?y=1&z=2)\n\nWarm wishes\nMe');
});

test('an exact colour, a font and a size go out as they came; a class nobody knows stays plain words', () => {
  const { html, text } = wordsOf('[Quests]{.c-9900ff} [[a line]{.f-georgia}]{.s-large} [marked]{.hl-fff2cc} [x]{.f-papyrus}');
  assert.match(html, /<span style="color:#9900ff">Quests<\/span> <span style="font-size:1.25em"><span style="font-family:Georgia,serif">a line<\/span><\/span> <span style="background-color:#fff2cc">marked<\/span> \[x\]\{\.f-papyrus\}/);
  assert.equal(text, 'Quests a line marked [x]{.f-papyrus}');
});

test('nothing you type becomes code, a link into this app keeps only its words, and no script link is made', () => {
  const { html } = wordsOf('<script>alert(1)</script> [a note](/notes/1) [bad](javascript:alert(1))');
  assert.ok(!/<script|javascript:alert\(1\)"|href="\/notes/.test(html));
  assert.match(html, /a note/);
});

test('the mail you answer goes under your words, in both versions, as words only', () => {
  const { html, text } = wordsOf('Yes.', '\n\nOn 9 Nov 2026, Lena <lena@nordlicht.example> wrote:\n> Is <b>ten</b> fine?\n>\n> Lena\n');
  assert.match(html, /Yes\.<\/p><p [^>]*>On 9 Nov 2026, Lena &lt;lena@nordlicht\.example&gt; wrote:<\/p><blockquote [^>]*>Is &lt;b&gt;ten&lt;\/b&gt; fine\?\n\nLena<\/blockquote>/);
  assert.equal(text, 'Yes.\n\nOn 9 Nov 2026, Lena <lena@nordlicht.example> wrote:\n> Is <b>ten</b> fine?\n>\n> Lena');
});

test('the message: plain text and html beside each other, a Bcc line, and many addresses folded onto lines of their own', () => {
  const { html, text } = wordsOf(WORDS);
  const bcc = Array.from({ length: 11 }, (_, i) => `person${i + 1}@example.com`);
  const raw = buildRaw({ from: 'me@example.com', to: ['me@example.com'], bcc, subject: 'Hi', body: text, html });
  assert.match(raw, /^Content-Type: multipart\/alternative; boundary="/m);
  assert.ok(raw.split('\r\n').every((line) => line.length < 200));
  const back = parseMessage(raw.replace(/\r\n/g, '\n'));
  assert.equal(back.text.trim(), text);
  assert.match(back.html, /<strong>Quester<\/strong>/);
  assert.equal((raw.split('\r\n\r\n')[0].match(/person\d+@example\.com/g) ?? []).length, 11);
  assert.match(raw, /^Bcc: person1@example\.com,\r\n person2@example\.com,/m);
});

test('a group is one name in To; nobody sees the others; it goes to who is in the group when it is sent', () => {
  const { db, accountId } = demo();
  const group = createMailGroup(db, { name: 'Walkers', people: [{ name: 'Ana', email: 'ANA@example.com' }, { email: 'tom@example.com' }, { email: 'tom@example.com' }] });
  assert.deepEqual(group.people.map(({ name, email }) => ({ name, email })), [{ name: 'Ana', email: 'ana@example.com' }, { name: '', email: 'tom@example.com' }]);
  assert.throws(() => createMailGroup(db, { name: 'walkers', people: [{ email: 'x@example.com' }] }), /already/);
  assert.throws(() => createMailGroup(db, { name: 'Empty', people: [] }), /at least one/);
  updateMailGroup(db, group.id, { people: [...group.people, { name: '', email: 'zoe@example.com' }] });
  const hidden = composeSend(db, { accountId, to: `group:${group.id}, lena@nordlicht.example, ana@example.com`, hide: true, subject: 'Sunday', bodyMd: 'At **nine**.' });
  assert.deepEqual([hidden.to, hidden.cc, hidden.bcc], [['demo@example.com'], [], ['ana@example.com', 'tom@example.com', 'zoe@example.com', 'lena@nordlicht.example']]);
  assert.deepEqual([hidden.body, hidden.body_md], ['At nine.', 'At **nine**.']);
  const open = composeSend(db, { accountId, to: `group:${group.id}`, subject: 'Sunday', body: 'At nine.' });
  assert.deepEqual([open.to.length, open.bcc], [3, []]);
  const onlyBcc = composeSend(db, { accountId, to: '', bcc: 'ana@example.com', body: 'Hi' });
  assert.deepEqual([onlyBcc.to, onlyBcc.bcc], [['demo@example.com'], ['ana@example.com']]);
  deleteMailGroup(db, group.id);
  assert.deepEqual(listMailGroups(db), []);
  assert.throws(() => composeSend(db, { accountId, to: `group:${group.id}`, body: 'Hi' }), /not here any more/);
  assert.throws(() => composeSend(db, { accountId, to: 'ana@example.com, nobody', body: 'Hi' }), /“nobody” is not an address/);
  assert.throws(() => composeSend(db, { accountId, to: Array.from({ length: MOST_PEOPLE + 1 }, (_, i) => `p${i}@example.com`), body: 'Hi' }), /at most/);
});

test('a draft keeps its look, its hidden people and who is hidden from whom', () => {
  const { db, accountId } = demo();
  const d = saveDraft(db, { account_id: accountId, to: 'ana@example.com', bcc: 'tom@example.com', hide: true, subject: 'Hi', body_md: 'A **bold** idea' });
  assert.deepEqual([getDraft(db, d.id).body_md, d.body, d.bcc, d.hide], ['A **bold** idea', 'A bold idea', 'tom@example.com', true]);
});

test(`schema 87 and 88: a database of schema 86 keeps its drafts and sends, and gets the new columns and mail_groups (now ${SCHEMA_VERSION})`, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'words-move-'));
  const db = openDatabase(dir);
  importMboxText(db, makeMailbox({ filler: 0 }).text, { email: 'demo@example.com', filename: 'demo.mbox' });
  const accountId = db.prepare('SELECT id FROM mail_accounts').get().id;
  saveDraft(db, { account_id: accountId, to: 'ana@example.com', body: 'Old words' });
  composeSend(db, { accountId, to: 'ana@example.com', body: 'Old mail' });
  db.exec(`DROP TABLE mail_groups; ${['bcc_addrs', 'body_md', 'body_html'].map((c) => `ALTER TABLE mail_sends DROP COLUMN ${c};`).join('')}
    ${['bcc_addrs', 'body_md', 'hide'].map((c) => `ALTER TABLE mail_drafts DROP COLUMN ${c};`).join('')}
    ${[['mail_accounts', 'addresses'], ['mail_sends', 'from_addr'], ['mail_drafts', 'from_addr']].map(([t, c]) => `ALTER TABLE ${t} DROP COLUMN ${c};`).join('')} PRAGMA user_version = 86`);
  db.close();
  const again = openDatabase(dir);
  assert.deepEqual({ ...again.prepare('SELECT body_text, body_md, bcc_addrs, hide FROM mail_drafts').get() }, { body_text: 'Old words', body_md: '', bcc_addrs: '', hide: 0 });
  assert.deepEqual({ ...again.prepare('SELECT body_text, body_html, bcc_addrs FROM mail_sends').get() }, { body_text: 'Old mail', body_html: '', bcc_addrs: '[]' });
  assert.deepEqual([again.prepare('SELECT from_addr FROM mail_drafts').get().from_addr, again.prepare('SELECT addresses FROM mail_accounts').get().addresses], ['', '']);
  assert.deepEqual(listMailGroups(again), []);
  again.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the API: groups are made, changed and let go; the preview is what would be sent', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'words-api-'));
  const app = await startServer({ port: 0, dataDir, readCaptures: false, writeTitles: false, readCalendarsEvery: 0, mailSyncEvery: 0 });
  t.after(async () => { await app.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const json = async (method, url, body) => { const res = await fetch(app.url + url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: res.status, body: await res.json().catch(() => null) }; };
  const made = await json('POST', '/api/mail/groups', { name: 'Walkers', people: [{ email: 'ana@example.com' }] });
  assert.equal(made.status, 201);
  assert.equal((await json('POST', '/api/mail/groups', { name: 'Walkers', people: [{ email: 'a@example.com' }] })).status, 409);
  assert.equal((await json('PATCH', `/api/mail/groups/${made.body.id}`, { name: 'Sunday' })).body.name, 'Sunday');
  assert.deepEqual((await json('GET', '/api/mail/groups')).body.map((g) => g.name), ['Sunday']);
  assert.equal((await json('DELETE', `/api/mail/groups/${made.body.id}`)).status, 200);
  assert.equal((await json('GET', `/api/mail/groups/${made.body.id}`)).status, 405);
  assert.equal((await json('POST', '/api/mail/preview', { body_md: WORDS })).body.html, wordsOf(WORDS).html);
});
