// The Notes page (public/notes-home.js, 2026-12-26): as it opens, a tag's notes with one open beside them, the pins, the
// search, and closing the list.
import { test, expect } from './fixtures.js';

const pause = () => new Promise((resolve) => setTimeout(resolve, 5));
const send = (app, method, url, body) => fetch(app.url + url, {
  method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
}).then((r) => r.json());
const lines = (page) => page.locator('.notes-line b');
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('an empty page says so and offers New note', async ({ page, app }) => {
  await page.goto(app.url);
  await expect(page.getByText('No notes yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New note' })).toBeVisible();
});

test('without tags it opens with one box of titles, last edited first', async ({ page, app }) => {
  const pricing = await app.createNote({ title: 'Pricing for the workshop', body: 'Three tiers felt like too many.' });
  await pause();
  await app.createNote({ title: 'Call with Z', body: 'Budget is fixed until March.' });
  await pause();
  await app.createNote({ title: '', body: 'Idea on the walk' });
  await pause();
  await app.updateNote(pricing.id, { body: 'One price first.' });

  await page.goto(app.url);
  await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();
  await expect(page.locator('.notes-title')).toHaveText(['Pricing for the workshop', 'Untitled', 'Call with Z']);
  await expect(page.locator('.notes-title').first()).toHaveAttribute('href', `/notes/${pricing.id}?list=all`);
  await expect(page.getByLabel('Search notes')).toHaveAttribute('placeholder', 'Search 3 notes');
});

test.describe('with tags', () => {
  test.beforeEach(async ({ app }) => {
    await send(app, 'PATCH', '/api/modules', { id: 'tags', on: true });
    for (const [title, body] of [['Loose thoughts', 'About nothing yet'], ['Birthday', 'Cake #family'], ['Summer house', 'The keys #family'], ['Letter to Rosa', 'Thank you #family #writing'], ['First page', 'It began #writing']]) {
      await app.createNote({ title, body });
      await pause();
    }
  });

  test('a box for each tag with its newest three, and what has no tag last', async ({ page, app }) => {
    await page.goto(app.url);
    const boxes = page.locator('.notes-box');
    await expect(boxes.locator('h2')).toHaveText(['family', 'writing', 'No tag yet']);
    await expect(boxes.locator('small')).toHaveText(['3', '2', '1']);
    await expect(boxes.first().locator('.notes-title')).toHaveText(['Letter to Rosa', 'Summer house', 'Birthday']);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('a tag opens its notes with their dates, and the note stands large beside them', async ({ page, app, isMobile }) => {
    await page.goto(app.url);
    await page.getByRole('heading', { name: 'family' }).click();
    await expect(page).toHaveURL(/\/\?tags=[0-9a-f-]{36}$/);
    await expect(page.locator('.notes-name')).toHaveText('family');
    await expect(lines(page)).toHaveText(['Letter to Rosa', 'Summer house', 'Birthday']);
    if (isMobile) await expect(page.getByLabel('Title')).toBeHidden(); // the list and the note take turns
    else await expect(page.getByLabel('Title')).toHaveValue('Letter to Rosa');

    await page.locator('.notes-line', { hasText: 'Birthday' }).click();
    await expect(page).toHaveURL(/\/notes\/[0-9a-f-]{36}\?tags=/);
    await expect(page.getByLabel('Title')).toHaveValue('Birthday');
    if (isMobile) {
      await expect(lines(page).first()).toBeHidden();
      await page.getByRole('link', { name: '‹ family' }).click();
      await expect(lines(page)).toHaveCount(3);
    } else await expect(page.locator('.notes-line[aria-current="page"] b')).toHaveText('Birthday');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('search inside a tag stays in it, and #writing in the box goes to that tag', async ({ page, app }) => {
    await page.goto(app.url);
    await page.getByRole('heading', { name: 'family' }).click();
    const box = page.getByLabel('Search notes');
    await box.fill('thank');
    await expect(lines(page)).toHaveText(['Letter to Rosa']);
    await box.fill('began');
    await expect(page.getByText('No notes with “began”')).toBeVisible();
    await box.fill('');
    await expect(lines(page)).toHaveCount(3);

    await page.goto(app.url);
    await page.getByLabel('Search notes').fill('#writing');
    await expect(page.locator('.notes-name')).toHaveText('writing');
    await expect(lines(page)).toHaveText(['First page', 'Letter to Rosa']);
  });

  test('a note opened from somewhere else has its own tag\'s notes beside it', async ({ page, app }) => {
    const [note] = await send(app, 'GET', '/api/notes?q=cake');
    await page.goto(`${app.url}/notes/${note.id}`);
    await expect(page.getByLabel('Title')).toHaveValue('Birthday');
    await expect(page.locator('.notes-name')).toHaveText('family');
  });
});

test('Pin puts a note in the Pinned row on top; taking the pin out clears it', async ({ page, app }) => {
  const note = await app.createNote({ title: 'Read this often' });
  await pause();
  await app.createNote({ title: 'Something newer' });
  await page.goto(`${app.url}/notes/${note.id}`);
  await page.getByRole('button', { name: 'Pin', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pinned' })).toHaveAttribute('aria-pressed', 'true');

  await page.goto(app.url);
  const pinned = page.getByRole('region', { name: 'Pinned' });
  await expect(pinned.getByRole('link')).toHaveText(['Read this often']);
  await pinned.getByRole('link').click();
  await page.getByRole('button', { name: 'Pinned' }).click();
  await expect(page.getByRole('button', { name: 'Pin', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.goto(app.url);
  await expect(page.locator('.notes-title').first()).toBeVisible();
  await expect(pinned).toHaveCount(0);
});

test('the list closes, so only the note is there, and stays closed', async ({ page, app, isMobile }) => {
  test.skip(isMobile, 'on a phone the list and the note take turns');
  const note = await app.createNote({ title: 'Only this', body: 'Words' });
  await page.goto(`${app.url}/notes/${note.id}`);
  await expect(lines(page)).toHaveText(['Only this']);
  await page.getByRole('button', { name: 'Hide the list' }).click();
  await expect(lines(page).first()).toBeHidden();
  await page.reload();
  await expect(page.getByLabel('Title')).toHaveValue('Only this');
  await expect(lines(page).first()).toBeHidden();
  await page.getByRole('button', { name: 'Show the list' }).click();
  await expect(lines(page)).toHaveText(['Only this']);
});

test('hundreds of notes never make a page to scroll through: the list shows fifteen, and more when asked', async ({ page, app }) => {
  for (let i = 1; i <= 40; i++) await app.createNote({ title: `Note ${i}` });
  await page.goto(app.url);
  await expect(page.locator('.notes-title')).toHaveCount(18);
  await page.getByRole('heading', { name: 'All notes' }).click();
  await expect(lines(page)).toHaveCount(15);
  await page.getByRole('button', { name: 'Show 25 more' }).click();
  await expect(lines(page)).toHaveCount(40);
});

test('a note\'s title is shown as text, never run as code', async ({ page, app }) => {
  await app.createNote({ title: '<img src=x onerror="window.ran=1">', body: '<b>not bold</b> words' });
  await page.goto(app.url);
  await expect(page.locator('.notes-title')).toHaveText('<img src=x onerror="window.ran=1">');
  await page.goto(`${app.url}/?q=words`);
  await expect(page.locator('.notes-line b')).toHaveText('<img src=x onerror="window.ran=1">');
  await expect(page.locator('.notes-line mark')).toHaveText('words');
  expect(await page.evaluate(() => window.ran)).toBeUndefined();
});

test('long titles fit the screen without spilling sideways', async ({ page, app }) => {
  for (let i = 1; i <= 7; i++) await app.createNote({ title: `Note ${i} with a rather long title that has to end somewhere on the line`, body: 'word '.repeat(80) });
  for (const address of ['/', '/?list=all', '/?q=word']) {
    await page.goto(app.url + address);
    await expect(page.locator('.notes-title, .notes-line')).toHaveCount(7);
    expect(await overflow(page), address).toBeLessThanOrEqual(0);
  }
});
