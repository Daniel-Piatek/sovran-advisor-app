// Suggested links and tags as you write (public/suggest-links.js): names in a page's words that are not links yet are
// offered in one dashed box under the words; nothing is linked or tagged until it is tapped.
import { test, expect, newEntry } from './fixtures.js';

const send = (app, method, url, body) => fetch(app.url + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json());
const box = (page) => page.getByRole('region', { name: 'Suggested links and tags' });
const text = (page) => page.getByRole('textbox', { name: 'Text', exact: true });

test('a note: the names in its words are suggested; take one off with its ×, and one button adds what is left', async ({ page, app }, testInfo) => {
  const self = await app.createNote({ title: 'Sovran Self', body: 'The idea.' });
  const maria = await send(app, 'POST', '/api/people', { name: 'Maria Papadaki' });
  const lisbon = await app.createNote({ title: 'Lisbon retreat', body: 'Day 3.' });
  await app.createNote({ title: 'Old talk', body: 'For the #teaching and the #quest five' });
  const note = await app.createNote({ title: 'Morning pages', body: `Spent the morning on the Sovran Self idea again, after talking with Maria about the [Lisbon retreat](/notes/${lisbon.id}). Good for teaching.` });
  await page.goto(`${app.url}/notes/${note.id}`);
  await expect(box(page)).toContainText('Suggested · not added yet');
  await expect(box(page)).toContainText('Link these names?');
  await expect(box(page).locator('.kept-chip-name')).toHaveText(['Sovran Self', 'Maria Papadaki', 'teaching']);
  // Only suggested: the words hold the one link that was made by hand, and no tag is on.
  await expect(text(page).locator('.page-link')).toHaveCount(1);
  await expect(page.locator('.tag-row .tag-chip')).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/suggested-${testInfo.project.name}.png` });

  // Take one off with its ×; one button adds what is left.
  await box(page).getByRole('button', { name: 'Leave out teaching' }).click();
  await expect(box(page).locator('.kept-chip-name')).toHaveText(['Sovran Self', 'Maria Papadaki']);
  await box(page).getByRole('button', { name: 'Add these 2' }).click();
  await expect(box(page)).toBeHidden();
  await expect(text(page).locator('.page-link')).toHaveCount(3);
  await expect(page.locator('.tag-row .tag-chip')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  const saved = await send(app, 'GET', `/api/notes/${note.id}`);
  expect(saved.body).toContain(`on the [Sovran Self](/notes/${self.id}) idea again, after talking with [Maria Papadaki](/people/${maria.id}) about`);
  expect((await send(app, 'GET', `/api/links/to?kind=person&id=${maria.id}`)).map((l) => l.from_id)).toEqual([note.id]);
});

test('a journal entry: a name typed is offered once the typing pauses; Not now folds the box away', async ({ page, app }) => {
  await app.createNote({ title: 'Workshop plan', body: 'Three tiers.' });
  await newEntry(page, app);
  await page.keyboard.type('Thought about the workshop plan today.');
  await expect(box(page).locator('.kept-chip-name')).toHaveText(['Workshop plan']);
  await expect(box(page)).toContainText('Link this name?');
  await box(page).getByRole('button', { name: 'Not now' }).click();
  await expect(box(page)).toBeHidden();
  await page.keyboard.type(' More on the workshop plan.');
  await page.waitForTimeout(2000);
  await expect(box(page)).toBeHidden();
  await expect(text(page).locator('.page-link')).toHaveCount(0);
});
