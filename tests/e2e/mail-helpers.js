// Shared by the mail tests: a signed-in made-up writer (Google and Gmail are stood in for; nothing real is sent), and pasting.
import { expect } from './fixtures.js';
import { makeMailbox } from '../../scripts/demo-mail.js';
import { FAKE_CLIENT_ID, FAKE_CLIENT_SECRET } from '../fake-google.js';

export async function writer(app, { send = false } = {}) {
  const follow = async (connected) => { const toGoogle = await fetch(connected.url, { redirect: 'manual' }); await fetch(toGoogle.headers.get('location'), { redirect: 'manual' }); };
  const j = (url, method, body) => fetch(app.url + url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
  await j('/api/google/client', 'PUT', { client_id: FAKE_CLIENT_ID, client_secret: FAKE_CLIENT_SECRET });
  await follow(await j('/api/google/connect', 'POST', {}));
  const [account] = (await fetch(`${app.url}/api/google`).then((r) => r.json())).accounts;
  await follow(await j(`/api/google/accounts/${account.id}`, 'PATCH', { permission: 'mail.read', on: true }));
  if (send) await follow(await j(`/api/google/accounts/${account.id}`, 'PATCH', { permission: 'mail.send', on: true }));
  await j('/api/people', 'POST', { name: 'Lena Fischer', emails: 'lena@nordlicht.example' });
  const text = makeMailbox({ filler: 0 }).text.replaceAll('demo@example.com', 'work@mypractice.com');
  expect((await fetch(`${app.url}/api/mail/import?${new URLSearchParams({ account: 'work@mypractice.com' })}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'w.mbox' }, body: Buffer.from(text) })).status).toBe(200);
}

export const composerOf = (page) => page.getByRole('form', { name: 'Write a mail' });
// A line of people (To, Cc, Bcc): the chips in it, by what each stands for.
export const chipsOf = (form, label = 'To') => form.locator('.l-line').filter({ has: form.page().getByRole('combobox', { name: label, exact: true }) }).locator('.l-chip');
export const chipFor = async (form, value, label = 'To') => { await expect(chipsOf(form, label).last()).toHaveAttribute('data-to', value); };

// A paste, with what a browser would have on the clipboard.
export async function paste(box, { html = '', text = '' }) {
  await box.focus();
  await box.evaluate((node, data) => {
    const clipboard = new DataTransfer();
    if (data.html) clipboard.setData('text/html', data.html);
    clipboard.setData('text/plain', data.text);
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }));
  }, { html, text });
}

// The way Gmail copies a formatted mail: a <div> for every line, an empty one between paragraphs, lists in lists beside their line,
// and its own fonts, sizes and gray on everything.
const face = 'font-family:Arial,Helvetica,sans-serif;font-size:small;color:rgb(34,34,34)';
export const GMAIL = `<meta charset="utf-8"><div style="${face}">Hello walkers,</div><div style="${face}"><br></div>
<div style="${face}">The long walk is on Saturday, and there is room for one or two more people if you know someone who would like to come along?</div><div style="${face}"><br></div>
<div style="${face}"><ul><li style="margin-left:15px">Open&nbsp;<b>The map</b>&nbsp;on your phone</li><ul><li>Look up the meeting place</li><li>See where the bus stops</li></ul>
<li>Open <b><span style="color:rgb(204,0,0)">Lunch</span></b> in the list below</li><ul><li>Tell us what you bring: <b>Bread</b></li><ul><li>One loaf is enough for four people, and somebody else brings the cheese</li></ul></ul><li>Read <a href="https://example.com/guide" style="color:rgb(17,85,204)">the guide</a></li></ul></div>
<div style="${face}">If it rains we go on <i>Sunday</i> instead, at the same time and from the same place.</div><div style="${face}"><br></div><div style="${face}">See you then.</div><div style="${face}">Ana</div>`;
