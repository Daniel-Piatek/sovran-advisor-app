// The window for writing an email (public/mail-window.js, public/mail-people.js, public/paste-words.js, 2026-12-27). Google and Gmail
// are stood in for: nothing real is sent, and every person is made up.
import { test, expect } from './fixtures.js';
import { writer, composerOf, chipsOf, paste, GMAIL } from './mail-helpers.js';

const words = (page, label = 'Your mail') => composerOf(page).getByRole('textbox', { name: label });
const newEmail = async (page, app) => {
  await page.goto(`${app.url}/mail`);
  await page.getByRole('button', { name: 'New email' }).click();
  await expect(composerOf(page).getByLabel('To', { exact: true })).toBeFocused();
  return composerOf(page);
};
const ELEVEN = Array.from({ length: 11 }, (_, i) => (i % 2 ? `"Quester, Nr ${i + 1}" <quester${i + 1}@example.com>` : `quester${i + 1}@example.com`)).join(', ');
const partOf = (raw, type) => Buffer.from(new RegExp(`Content-Type: ${type}[^]*?\\r\\n\\r\\n([A-Za-z0-9+/=\\r\\n]+)`).exec(raw)[1], 'base64').toString('utf8');

test('a line of addresses pasted into To becomes a group; the formatted email goes to everyone, and nobody sees the others', async ({ page, app }) => {
  test.setTimeout(60_000);
  await writer(app, { send: true });
  const form = await newEmail(page, app);
  await paste(form.getByLabel('To', { exact: true }), { text: ELEVEN });
  await expect(chipsOf(form)).toHaveCount(11);
  await expect(form.locator('.l-private')).toContainText('Nobody sees the others.');
  await form.getByRole('button', { name: 'Keep these 11 as a group' }).click();
  await form.getByLabel('Name of the group').fill('SQ01');
  await page.keyboard.press('Enter');
  await expect(chipsOf(form)).toHaveText([/SQ01\s*11 people/]);
  await expect(form.getByLabel('Subject')).toBeFocused();
  await page.keyboard.type('Homework');
  await paste(words(page), { html: GMAIL });

  // What was pasted kept its shape: a list in a list in a list, bold, italic, a colour, a link; its Arial is the email's own font and needs no mark.
  const body = words(page);
  await expect(body.locator('ul ul ul li')).toHaveText('One loaf is enough for four people, and somebody else brings the cheese');
  await expect(body.locator('> ul > li')).toHaveCount(3);
  await expect(body.locator('strong')).toHaveText(['The map', 'Lunch', 'Bread']);
  await expect(body.locator('[data-colour="cc0000"]')).toHaveText('Lunch');
  await expect(body.locator('a')).toHaveAttribute('href', 'https://example.com/guide');
  await expect(body.locator('[style*="font"]')).toHaveCount(0);
  await expect(body.locator('> p').last()).toHaveText(/^See you then\.\s*Ana$/);
  await expect(body.locator('> p').filter({ hasText: /^\s*$/ })).toHaveCount(0); // no empty lines between the paragraphs

  await form.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.locator('.mail-sending')).toContainText(/Sending to 11 people in \d+ s/);
  await expect(page.locator('.mail-sending')).toHaveText('Sent.', { timeout: 25_000 });
  expect(app.gmail.outgoing.length).toBe(1);
  const { raw } = app.gmail.outgoing[0];
  const head = raw.split('\r\n\r\n')[0];
  expect(head).toMatch(/^To: work@mypractice\.com\r$/m);
  expect(head).not.toMatch(/^Cc:/m);
  expect(/^Bcc: ([^]*?)\r\n(?! )/m.exec(head)[1].match(/quester\d+@example\.com/g).length).toBe(11);
  expect(partOf(raw, 'text/html')).toMatch(/<strong>The map<\/strong>/);
  expect(partOf(raw, 'text/plain')).toContain('- Open The map on your phone\n  - Look up'.replace(/\n/g, '\r\n'));

  // Next time the group is one word, and its people can be changed.
  await page.keyboard.press('c');
  await expect(composerOf(page).getByLabel('To', { exact: true })).toBeFocused();
  await page.keyboard.type('sq');
  await page.keyboard.press('Enter');
  await expect(chipsOf(composerOf(page))).toHaveText([/SQ01\s*11 people/]);
  await composerOf(page).getByRole('button', { name: /^SQ01/ }).click();
  await page.getByRole('button', { name: 'Take quester1@example.com out of the group' }).click();
  await expect(chipsOf(composerOf(page))).toHaveText([/SQ01\s*10 people/]);
  await page.getByRole('button', { name: 'Close the group' }).click();
  await composerOf(page).getByRole('button', { name: 'Let them see each other' }).click();
  await expect(composerOf(page).locator('.l-private')).toContainText('All 10 people see each other’s addresses.');
});

// As Gmail keeps it: <font color face size>, a list beside its line, and "transparent" behind the words.
const COLOURED = '<meta charset="utf-8"><div dir="ltr"><p>Hello,</p><ul><li>Open <font color="#cc0000"><b>The app </b></font>on your phone</li><li>Open <b><font color="#9900ff">Lunch</font></b> on the left</li><ul><li><span style="background-color:transparent">Your </span><font color="#f1c232" style="background-color:transparent"><b>Advisor </b></font><span style="background-color:transparent">asks you</span></li></ul></ul><p><font face="georgia, serif" size="4">A line in Georgia</font> and <span style="background-color:rgb(255,242,204)">marked</span>, <font color="#444444">gray</font></p></div>';

test('pasted words keep their exact colours, fonts and sizes, in the window, in the draft and in the email that goes out', async ({ page, app }) => {
  test.setTimeout(60_000);
  await writer(app, { send: true });
  const form = await newEmail(page, app);
  await page.keyboard.type('lena@nordlicht.example,');
  await form.getByLabel('Subject').fill('Colours');
  const body = words(page);
  await paste(body, { html: COLOURED });
  const looks = async () => {
    await expect(body.locator('[data-colour]')).toHaveText(['The app', 'Lunch', 'Advisor']);
    expect(await body.locator('[data-colour]').evaluateAll((all) => all.map((n) => getComputedStyle(n).color))).toEqual(['rgb(204, 0, 0)', 'rgb(153, 0, 255)', 'rgb(241, 194, 50)']);
    await expect(body.locator('strong')).toHaveText(['The app', 'Lunch', 'Advisor']);
    await expect(body.locator('[data-font="georgia"]')).toHaveText('A line in Georgia');
    await expect(body.locator('[data-size="large"]')).toHaveText('A line in Georgia');
    await expect(body.locator('mark')).toHaveText('marked');
    await expect(body).toHaveCSS('font-family', /^Arial/); // as it arrives
  };
  await looks();
  // Kept as a draft and opened again.
  await expect(form.locator('.mail-draft-status')).toHaveText(/Saved/);
  await form.getByRole('button', { name: /^Close/ }).click();
  await page.goto(`${app.url}/mail?split=drafts`);
  await page.getByRole('button', { name: 'Continue writing' }).click();
  await looks();
  // On the dark theme the same colours, light enough to read.
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  expect(await body.locator('[data-colour="9900ff"]').evaluate((n) => Number(/oklch\(([\d.]+)/.exec(getComputedStyle(n).color)[1]))).toBeCloseTo(0.74, 2);

  await composerOf(page).getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.locator('.mail-sending')).toHaveText('Sent.', { timeout: 25_000 });
  const html = partOf(app.gmail.outgoing[0].raw, 'text/html');
  for (const [colour, word] of [['cc0000', 'The app'], ['9900ff', 'Lunch'], ['f1c232', 'Advisor']]) expect(html).toMatch(new RegExp(`<span style="color:#${colour}">${word}</span>`));
  expect(html).toContain('font-family:Georgia,serif');
  expect(html).toContain('font-size:1.25em');
  expect(html).toContain('background-color:#fff2cc');
  expect(html).not.toContain('444444');
});

test('See it as they will shows what is sent; the window goes into the corner and Mail can be read beside it', async ({ page, app, isMobile }) => {
  await writer(app, { send: true });
  const form = await newEmail(page, app);
  await form.getByLabel('Subject').fill('Plans');
  await paste(words(page), { html: GMAIL });
  await form.getByRole('button', { name: 'See it the way they’ll get it' }).or(form.getByRole('button', { name: 'See it as they will' })).first().click();
  const seen = form.locator(isMobile ? '.is-phone' : '.is-wide');
  await expect(seen.frameLocator('iframe').locator('strong').first()).toHaveText('The map');
  await expect(words(page)).toBeHidden();
  await page.keyboard.press('Escape'); // back to the words, not out of the email
  await expect(words(page)).toBeVisible();
  if (isMobile) { expect(await form.evaluate((n) => n.getBoundingClientRect().width === innerWidth)).toBe(true); return; } // on a phone it fills the screen
  await form.getByRole('button', { name: 'Put it in the corner' }).click();
  await expect(form).toHaveClass(/is-corner/);
  await page.getByRole('list', { name: 'Conversations' }).getByRole('listitem').first().click();
  await expect(page.locator('.mail-message').first()).toBeVisible();
  await expect(words(page)).toContainText('Hello walkers,');
  await page.locator('.mail-reply-top').click(); // one email at a time
  await expect(form.locator('.capture-problem')).toContainText('One email at a time');
  await expect(form).toHaveClass(/is-large/);
  await form.getByRole('button', { name: /^Close/ }).click();
  await expect(composerOf(page)).toHaveCount(0);
  expect((await fetch(`${app.url}/api/mail/unsent`).then((r) => r.json()))[0].body_md).toContain('**The map**');
});

test('a long email folds To and Subject into one line, and unfolds at the top', async ({ page, app, isMobile }) => {
  test.skip(isMobile, 'the same on a phone, where scrolling is by touch');
  await writer(app, { send: true });
  const form = await newEmail(page, app);
  await form.getByLabel('Subject').fill('A long one');
  await paste(words(page), { html: GMAIL.repeat(4) });
  await words(page).focus();
  await form.locator('.l-paper').evaluate((n) => { n.scrollTop = 400; });
  await expect(form.locator('.l-fold')).toHaveText('A long one');
  await expect(form.getByLabel('To', { exact: true })).toBeHidden();
  await form.locator('.l-paper').evaluate((n) => { n.scrollTop = 0; });
  await expect(form.getByLabel('To', { exact: true })).toBeVisible();
});

test('how words look: a list by a dash, a list and bold from the foot; and a day and time of your own', async ({ page, app, isMobile }) => {
  await writer(app, { send: true });
  const form = await newEmail(page, app);
  await page.keyboard.type('lena@nordlicht.example,');
  await expect(chipsOf(form)).toHaveText(/Lena Fischer/);
  await words(page).click();
  await page.keyboard.type('- one');
  await expect(words(page).locator('ul li')).toHaveText('one');
  if (!isMobile) {
    await form.getByRole('button', { name: 'Numbers' }).click();
    await expect(words(page).locator('ol li')).toHaveText('one');
    await form.getByRole('button', { name: 'Numbers' }).click();
    await expect(words(page).locator('li')).toHaveCount(0);
    await form.getByRole('button', { name: 'Bold' }).click();
    await page.keyboard.type(' two');
    await expect(words(page).locator('strong')).toHaveText('two');
  }
  await form.getByRole('button', { name: 'Send later' }).click();
  await page.getByRole('menuitem', { name: 'Pick a day and time' }).click();
  await form.getByLabel('Day and time').fill('2001-01-01T10:00');
  await form.getByRole('button', { name: 'Send then' }).click();
  await expect(form.locator('.capture-problem')).toHaveText('Choose a time that is still to come.');
  await form.getByLabel('Day and time').fill('2099-01-05T10:30');
  await form.getByRole('button', { name: 'Send then' }).click();
  await expect(page.locator('.mail-sending')).toContainText('It goes on Monday');
  const [row] = await fetch(`${app.url}/api/mail/sends`).then((r) => r.json());
  expect(new Date(row.send_at).getFullYear()).toBe(2099);
  expect(app.gmail.outgoing.length).toBe(0);
});

test('with more than one address in Gmail, From is there with the usual one, and the next email starts from the one you chose', async ({ page, app }) => {
  await writer(app, { send: true });
  app.gmail.sendAs = [{ sendAsEmail: 'work@mypractice.com', displayName: '', isPrimary: true }, { sendAsEmail: 'hello@myquest.example', displayName: 'Dana Quest', isDefault: true, verificationStatus: 'accepted' }];
  const form = await newEmail(page, app);
  const from = form.getByLabel('From');
  await expect(from.locator('option:checked')).toHaveText('Dana Quest · hello@myquest.example');
  await from.selectOption({ label: 'work@mypractice.com' });
  await form.getByLabel('To', { exact: true }).fill('lena@nordlicht.example');
  await words(page).fill('Hello.');
  await form.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.locator('.mail-sending')).toContainText('Sending');
  expect((await fetch(`${app.url}/api/mail/sends`).then((r) => r.json()))[0].from).toBe('work@mypractice.com');
  await page.getByRole('button', { name: 'New email' }).click();
  await expect(composerOf(page).getByLabel('From').locator('option:checked')).toHaveText('work@mypractice.com');
});

test('Bullets from the foot go on the line the cursor is on, also inside lines joined by a line break', async ({ page, app, isMobile }) => {
  test.skip(isMobile, 'the foot buttons are for the computer');
  await writer(app, { send: true });
  const form = await newEmail(page, app);
  await words(page).click();
  await page.keyboard.type('CALENDAR');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('We meet on Monday.');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('We have a new link.');
  // On the empty line: the bullet goes there, not on the heading above it.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('End');
  await form.getByRole('button', { name: 'Bullets' }).click();
  await expect(words(page).locator('li')).toHaveCount(1);
  await expect(words(page).locator('li')).toHaveText('');
  await expect(words(page).locator('p').first()).toHaveText('CALENDAR');
  await form.getByRole('button', { name: 'Bullets' }).click();
  await expect(words(page).locator('li')).toHaveCount(0);
  // On the last of two lines: only that line becomes a bullet.
  await words(page).getByText('We have a new link.').click();
  await form.getByRole('button', { name: 'Bullets' }).click();
  await expect(words(page).locator('li')).toHaveText(['We have a new link.']);
  await expect(words(page).locator('p', { hasText: 'We meet on Monday.' })).not.toHaveText(/new link/);
});

test('a group uses each contact’s main address; where it had another, its box offers Use their main and Make this their main', async ({ page, app }) => {
  await writer(app, { send: true });
  const post = async (p, body) => (await fetch(app.url + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const ana = await post('/api/people', { name: 'Ana Ruiz', emails: 'ana@work.example\nana@home.example' });
  await post('/api/mail/groups', { name: 'Walkers', people: [{ email: 'ana@home.example' }, { email: 'tom@example.com' }] });
  const form = await newEmail(page, app);
  await form.getByLabel('To', { exact: true }).fill('Walk');
  await page.keyboard.press('Enter');
  await form.locator('.l-chip-name').click();
  const box = form.locator('.l-group');
  await expect(box.locator('.l-group-choose')).toContainText('Their main address is ana@work.example');
  await box.getByRole('button', { name: 'Make this their main' }).click();
  await expect(box.locator('.l-group-choose')).toHaveCount(0);
  await expect(box.locator('li').first()).toContainText('ana@home.example');
  const person = await (await fetch(`${app.url}/api/people/${ana.id}`)).json();
  expect(person.emails).toBe('ana@home.example\nana@work.example');

  // On the contact's page: Main on the first, Make main on the other, and a label.
  await page.goto(`${app.url}/people/${ana.id}`);
  const rows = page.locator('.email-row');
  await expect(rows.first().locator('.email-main')).toHaveText('Main');
  await rows.nth(1).getByLabel('Label for ana@work.example').selectOption('Work');
  await rows.nth(1).getByRole('button', { name: 'Make main' }).click();
  await expect(rows.first().getByLabel('Main address')).toHaveValue('ana@work.example');
  await expect.poll(async () => (await (await fetch(`${app.url}/api/people/${ana.id}`)).json()).emails).toBe('ana@work.example\nana@home.example');
  const groups = await (await fetch(`${app.url}/api/mail/groups`)).json();
  expect(groups[0].people[0].email).toBe('ana@work.example'); // the group followed the contact
  expect(JSON.parse(person.email_labels ?? '{}')).toEqual({});
  await expect.poll(async () => JSON.parse((await (await fetch(`${app.url}/api/people/${ana.id}`)).json()).email_labels)).toEqual({ 'ana@work.example': 'Work' });
});
