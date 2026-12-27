// Say it (public/mail-window.js, mail-say.js, 2026-12-27): you talk, and your Advisor writes the email. The microphone is made up, the speech
// service is stood in for by the page's WebSocket and the AI by tests/fake-claude.js.
import { test, expect } from './fixtures.js';
import { writer, composerOf, chipsOf } from './mail-helpers.js';

test.use({ expectedConsoleErrors: [/502/] }); // the AI that answers without an email

const send = (app, method, url, body) => fetch(app.url + url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
async function hears(page, final) {
  const said = { final };
  await page.routeWebSocket(/\/v1\/speech-to-text\/realtime/, (ws) => {
    ws.send(JSON.stringify({ message_type: 'session_started', session_id: 's1', config: {} }));
    let first = true;
    ws.onMessage((raw) => {
      const message = JSON.parse(String(raw));
      if (first && said.final) ws.send(JSON.stringify({ message_type: 'partial_transcript', text: said.final.slice(0, 9) }));
      first = false;
      if (message.commit) ws.send(JSON.stringify({ message_type: 'committed_transcript', text: said.final }));
    });
  });
  return said;
}
const open = async (page, app) => {
  await page.goto(`${app.url}/mail`);
  await page.getByRole('button', { name: 'New email' }).click();
  await expect(composerOf(page).getByLabel('To', { exact: true })).toBeFocused();
  return composerOf(page);
};
const body = (page) => composerOf(page).getByRole('textbox', { name: 'Your mail' });
const heard = (page) => page.getByRole('textbox', { name: 'What you say' });

test('you talk, and the email is written, to the person you named; said again it is changed, and can be put back', async ({ page, app }) => {
  await writer(app, { send: true });
  await send(app, 'POST', '/api/people', { name: 'Ottilie Brand', emails: 'ottilie@example.com' });
  const said = await hears(page, 'tell Ottilie Thursday is fine');
  const form = await open(page, app);
  await form.getByRole('button', { name: 'Say it' }).click();
  await expect(form).toContainText('Talk the way you talk.');
  await expect(heard(page)).toHaveValue('tell Otti'); // the words as they come, here and not in the pill
  await expect(page.locator('.mic-pill-live')).toBeHidden();
  await form.getByRole('button', { name: 'Write it' }).click();
  await expect(body(page).locator('strong')).toHaveText('tell Ottilie Thursday is fine');
  await expect(body(page).locator('ul li')).toHaveCount(2);
  await expect(heard(page)).toBeHidden();
  await expect(chipsOf(form)).toHaveText([/Ottilie Brand/]);
  await expect(form.getByLabel('Subject')).toHaveValue('Our call');
  await expect(form).toContainText('Your Advisor wrote this from what you said.');

  said.final = 'add the price list';
  await form.getByRole('button', { name: 'Say it' }).click();
  await expect(form).toContainText('Say what to change or add.');
  await expect(heard(page)).toHaveValue('add the p');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/saying-${test.info().project.name}.png` });
  await form.getByRole('button', { name: 'Write it' }).click();
  await expect(body(page).locator('strong')).toHaveText(['tell Ottilie Thursday is fine', 'add the price list']);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/said-${test.info().project.name}.png` });
  await form.getByRole('button', { name: 'Put it back as it was' }).click();
  await expect(body(page).locator('strong')).toHaveText(['tell Ottilie Thursday is fine']);
  await expect(form.locator('.l-said')).toBeHidden();
});

test('Escape stops the listening and leaves the email open; words that did not become an email stay, to try again', async ({ page, app }) => {
  await writer(app, { send: true });
  await hears(page, 'no-mail please');
  const form = await open(page, app);
  await form.getByRole('button', { name: 'Say it' }).click();
  await expect(heard(page)).toHaveValue('no-mail p');
  await page.keyboard.press('Escape');
  await expect(heard(page)).toBeHidden();
  await expect(form).toBeVisible();
  await form.getByRole('button', { name: 'Say it' }).click();
  await expect(heard(page)).toHaveValue('no-mail p');
  await form.getByRole('button', { name: 'Write it' }).click();
  await expect(form.locator('.l-say')).toContainText('not with an email');
  await heard(page).fill('yes please');
  await form.getByRole('button', { name: 'Write it' }).click();
  await expect(body(page).locator('strong')).toHaveText('yes please');
});

test('nothing heard: you can type it instead', async ({ page, app }) => {
  await writer(app, { send: true });
  await hears(page, '');
  const form = await open(page, app);
  await form.getByRole('button', { name: 'Say it' }).click();
  await expect(form.locator('.l-say')).toContainText('Listening…');
  await page.waitForTimeout(400); // some silence
  await form.getByRole('button', { name: 'Write it' }).click();
  await expect(form.locator('.l-say')).toContainText('Nothing was heard. You can type it here instead.');
  await expect(heard(page)).toBeEditable();
});
