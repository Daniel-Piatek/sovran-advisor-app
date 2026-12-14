// [[ in Sovran Advisor's box (public/chat-pages.js, chat-pages.js): a list that narrows as you
// type, names first, then words inside, and "Ask Sovran Advisor to find it" last.
import { test, expect } from './fixtures.js';

const assistantBubble = (page) => page.locator('.chat-bubble[data-role="assistant"]');

test('[[ finds a page by its name or by words inside, and Sovran Advisor is told which page', async ({ page, app }) => {
  const older = await app.createNote({ title: 'Garden plan', body: 'An older plan with the same name.' });
  const plan = await app.createNote({ title: 'Garden plan', body: 'Where the roses go.' }); // the newest comes first
  await app.createNote({ title: 'Spring list', body: 'Seeds for the garden and a new hose.' });
  await page.goto(`${app.url}/assistant`);
  const input = page.getByRole('textbox', { name: 'Message' });
  await input.click();
  await input.pressSequentially('Read [[gard');
  const menu = page.getByRole('listbox', { name: 'Your pages' });
  await expect(menu).toBeVisible();
  await expect(menu.locator('.chat-pages-head')).toHaveText(['In the name', 'In the words']);
  const options = menu.getByRole('option');
  await expect(options).toHaveCount(4);
  await expect(options.nth(0)).toContainText('Garden plan');
  await expect(options.nth(2)).toContainText('Spring list');
  await expect(options.nth(2)).toContainText('Seeds for the garden');
  await expect(options.nth(3)).toContainText('Ask Sovran Advisor to find it');
  // It never covers the box (above it, or below when there is no room above).
  const menuBox = await menu.boundingBox();
  const inputBox = await input.boundingBox();
  expect(menuBox.y + menuBox.height <= inputBox.y + 1 || menuBox.y >= inputBox.y + inputBox.height - 1).toBe(true);
  // It narrows as you type.
  await input.pressSequentially('en p');
  await expect(menu.locator('.chat-pages-head')).toHaveText(['In the name']);
  await input.press('Enter');
  await expect(menu).toBeHidden();
  await expect(input).toHaveValue('Read [[Garden plan]] ');
  await input.pressSequentially('please');
  await input.press('Enter');
  await expect(assistantBubble(page)).toContainText(`The owner pointed to “[[Garden plan]]”: their note “Garden plan”, id ${plan.id}`);
  await expect(assistantBubble(page)).not.toContainText(older.id); // two notes with one name stay apart
});

test('the last line asks Sovran Advisor to find it by meaning; Escape closes the list', async ({ page, app }) => {
  await app.createNote({ title: 'Somewhere', body: 'nothing to match' });
  await page.goto(`${app.url}/assistant`);
  const input = page.getByRole('textbox', { name: 'Message' });
  await input.click();
  await input.pressSequentially('[[the talk with my sister');
  const menu = page.getByRole('listbox', { name: 'Your pages' });
  await expect(menu.locator('.chat-pages-head')).toHaveText(['No page has these words']);
  await input.press('Escape');
  await expect(menu).toBeHidden();
  await input.pressSequentially('?');
  await expect(menu).toBeHidden(); // closed by Escape, it stays closed until a new [[ is typed
  await input.fill('');
  await input.pressSequentially('What did I say in [[the talk with my sister');
  await menu.getByRole('option', { name: /Ask Sovran Advisor to find it/ }).click();
  await expect(input).toHaveValue('What did I say in [[find: the talk with my sister]] ');
  await input.press('Enter');
  await expect(assistantBubble(page)).toContainText('find their own page that fits “the talk with my sister”');
});
