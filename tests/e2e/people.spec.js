import { test, expect } from './fixtures.js';

const send = (app, method, url, body) => fetch(app.url + url, {
  method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
}).then((r) => r.json());

test('n adds a person; how you met is still there after closing and opening the app', async ({ page, app }) => {
  await page.goto(`${app.url}/people`);
  await expect(page.getByText('No people yet.')).toBeVisible();
  await page.keyboard.press('n');
  await page.getByLabel('New person’s name').fill('Lena Fischer');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]{36}$/);
  await expect(page.locator('.contact-card .face')).toHaveText('LF');
  await page.getByLabel('How we met').fill('Workshop in Hamburg, 2025');
  await page.getByLabel('Role').fill('Producer');
  await expect(page.getByRole('status')).toHaveText('Saved');

  const url = page.url();
  await page.close();
  const again = await page.context().newPage();
  await again.goto(url);
  await expect(again.getByLabel('How we met')).toHaveValue('Workshop in Hamburg, 2025');
  await expect(again.locator('.contact-sub')).toHaveText('Producer');
});

test('a person can belong to a company, made on the spot; the company lists its people', async ({ page, app }) => {
  const lena = await send(app, 'POST', '/api/people', { name: 'Lena Fischer' });
  await page.goto(`${app.url}/people/${lena.id}`);
  await page.getByLabel('Company', { exact: true }).selectOption({ label: 'New company…' });
  await page.getByLabel('New company’s name').fill('Nordlicht Studio');
  await page.keyboard.press('Enter');
  await expect(page.locator('.contact-sub')).toHaveText('Nordlicht Studio');
  await expect(page.getByRole('status')).toHaveText('Saved');
  await page.locator('.contact-sub').getByRole('link', { name: 'Nordlicht Studio' }).click();
  await expect(page).toHaveURL(/\/companies\//);
  await expect(page.locator('.contact-card .face')).toHaveText('N');
  await expect(page.locator('.person-row-name')).toHaveText(['Lena Fischer']);
});

test('your notes about a person save as you type, with several emails, one on each row', async ({ page, app }) => {
  const jonas = await send(app, 'POST', '/api/people', { name: 'Jonas Berg' });
  await page.goto(`${app.url}/people/${jonas.id}`);
  const add = page.getByLabel('Add an address');
  await add.fill('jonas@a.example');
  await add.press('Enter');
  await add.fill('jonas@b.example');
  await add.press('Enter');
  await page.getByRole('textbox', { name: 'Notes about them' }).click();
  await page.keyboard.type('Knows a room by the **harbour**.');
  await expect(page.getByRole('status')).toHaveText('Saved');
  const saved = await (await fetch(`${app.url}/api/people/${jonas.id}`)).json();
  expect([saved.emails, saved.body]).toEqual(['jonas@a.example\njonas@b.example', 'Knows a room by the **harbour**.']);
});

test('the People list: names, roles and companies, search, and the Companies tab', async ({ page, app, isMobile }) => {
  const studio = await send(app, 'POST', '/api/companies', { name: 'Nordlicht Studio' });
  await send(app, 'POST', '/api/people', { name: 'Lena Fischer', role: 'Producer', company_id: studio.id });
  await send(app, 'POST', '/api/people', { name: 'Jonas Berg' });
  await page.goto(app.url);
  const sections = page.getByRole('navigation', { name: 'Sections' });
  if (isMobile) { // on a phone, People is under More
    await sections.getByRole('button', { name: 'More' }).click();
    await sections.getByRole('menuitem', { name: 'People' }).click();
  } else {
    await sections.getByRole('link', { name: 'People' }).click();
  }
  await expect(page.locator('.person-row-name')).toHaveText(['Jonas Berg', 'Lena Fischer']);
  await expect(page.locator('.person-row-sub')).toHaveText(['No company', 'Producer · Nordlicht Studio']);
  await page.getByLabel('Search people').fill('nord');
  await expect(page.locator('.person-row-name')).toHaveText(['Lena Fischer']);
  await page.getByRole('link', { name: 'Companies' }).click();
  await expect(page.locator('.person-row-name')).toHaveText(['Nordlicht Studio']);
  await expect(page.locator('.person-row-sub')).toHaveText(['1 person']);
});

test('deleting a person offers Undo, and Recently deleted can bring them back', async ({ page, app }) => {
  const maria = await send(app, 'POST', '/api/people', { name: 'Maria Z', how_met: 'Book club' });
  await page.goto(`${app.url}/people/${maria.id}`);
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(`${app.url}/people`);
  await expect(page.locator('.undo-bar')).toContainText('“Maria Z” deleted.');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.person-row-name')).toHaveText(['Maria Z']);

  await fetch(`${app.url}/api/people/${maria.id}`, { method: 'DELETE' });
  await page.goto(`${app.url}/deleted`);
  const row = page.locator('.deleted-row', { hasText: 'Maria Z' });
  await expect(row.locator('.tag')).toHaveText('Person');
  await row.getByRole('button', { name: 'Restore' }).click();
  await expect(row).toContainText('back in People');
});

test('on a phone the person page fits without spilling sideways', async ({ page, app }) => {
  const lena = await send(app, 'POST', '/api/people', { name: 'Lena Fischer with a rather long name indeed', emails: 'a-very-long-email-address@example.com' });
  await page.goto(`${app.url}/people/${lena.id}`);
  await expect(page.getByLabel('How we met')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('Groups beside People and Companies: a new group, adding by name, the line on a person’s page, Write in Gmail, delete and Undo', async ({ page, app }) => {
  const ana = await send(app, 'POST', '/api/people', { name: 'Ana Ruiz', emails: 'ana@work.example\nana@home.example' });
  await send(app, 'POST', '/api/people', { name: 'Tom Berg', emails: 'tom@berg.example' });
  await send(app, 'POST', '/api/mail/groups', { name: 'Walkers', people: [{ email: 'ana@home.example' }] });
  await send(app, 'PATCH', '/api/modules', { id: 'mail', on: false }); // as a student has it: Mail is not in Sovran Central
  await page.addInitScript(() => { window.opened = []; window.open = (url) => { window.opened.push(url); return null; }; });
  await page.goto(`${app.url}/people`);
  await page.getByRole('link', { name: 'Groups', exact: true }).click();
  await expect(page.locator('.person-row')).toHaveText([/Walkers\s*1 person/]);
  await page.getByRole('button', { name: 'New group' }).click();
  await page.getByLabel('New group’s name').fill('SQ02');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Name of the group')).toHaveValue('SQ02');
  await page.getByRole('button', { name: 'Write in Gmail' }).click();
  await expect(page.getByText('Add someone to the group first.')).toBeVisible();
  const add = page.getByLabel('Add someone');
  await add.fill('Tom Berg <tom@berg.example>');
  await add.press('Enter');
  await add.fill('lou@x.example');
  await add.press('Enter');
  await expect(page.locator('.group-member .person-row-name')).toHaveText(['Tom Berg', 'lou@x.example']);

  // Write in Gmail: Gmail opens filled in, everyone in Bcc, and the page lists it until it is taken off.
  await page.getByLabel('Subject of the email').fill('Homework for week 2');
  await page.getByRole('button', { name: 'Write in Gmail' }).click();
  await expect(page.locator('.group-history .person-row')).toHaveText([/Homework for week 2\s*Gmail/]);
  const [url] = await page.evaluate(() => window.opened);
  const q = new URL(url);
  expect(q.origin + q.pathname).toBe('https://mail.google.com/mail/');
  expect(q.searchParams.get('bcc')).toBe('tom@berg.example,lou@x.example');
  expect(q.searchParams.get('su')).toBe('Homework for week 2');
  await page.getByRole('button', { name: 'Not sent: take “Homework for week 2” off' }).click();
  await expect(page.getByText('No emails to the group yet.')).toBeVisible();

  // Walkers has Ana at an address that is not her main one: the choice is on the group's page.
  await page.goto(`${app.url}/people/groups`);
  await page.getByRole('link', { name: /Walkers/ }).click();
  await page.getByRole('button', { name: 'Use their main' }).click();
  await expect(page.locator('.group-member .person-row-sub')).toHaveText('ana@work.example');
  await expect(page.getByRole('heading', { name: 'Tagged Walkers' })).toBeVisible();

  // Her page names the group, and the name opens it.
  await page.goto(`${app.url}/people/${ana.id}`);
  await page.locator('.group-links').getByRole('link', { name: 'Walkers' }).click();
  await expect(page.getByLabel('Name of the group')).toHaveValue('Walkers');
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.person-row')).toHaveText([/SQ02/]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.person-row')).toHaveCount(2);
});
