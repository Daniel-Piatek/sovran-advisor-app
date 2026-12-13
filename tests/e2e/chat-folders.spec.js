// Folders for Sovran Advisor chats (public/chat-folders.js; D, 13-14 Dec 2026). The assistant is the stand-in
// (tests/fake-claude.js): no test depends on a real AI model.
import { test, expect } from './fixtures.js';

const chats = (page) => page.getByRole('navigation', { name: 'Your chats' });

async function askInNewChat(page, app, words) {
  await page.goto(`${app.url}/assistant`);
  const input = page.getByRole('textbox', { name: 'Message' });
  await input.fill(words);
  await input.press('Enter');
  await expect(page.locator('.chat-bubble[data-role="assistant"]')).toHaveAttribute('data-state', 'done');
}

async function newFolder(page, name) {
  await chats(page).getByRole('button', { name: 'New folder' }).click();
  const box = chats(page).getByRole('textbox', { name: 'Folder name' });
  await box.fill(name);
  await box.press('Enter');
  await expect(chats(page).locator('.chat-folder-name', { hasText: name })).toBeVisible();
}

const folderMenu = async (page, name) => {
  const row = chats(page).locator('.chat-folder', { hasText: name });
  await row.hover();
  await row.getByRole('button', { name: `More for ${name}` }).click();
  return row;
};

test('make a folder, move the open chat into it with Move to…, and it stays there', async ({ page, app }) => {
  await askInNewChat(page, app, 'Reading prep for a client');
  await newFolder(page, 'Clients');
  await page.getByRole('button', { name: 'Move chat to a folder' }).click();
  await page.getByRole('menu', { name: 'Move to' }).getByRole('menuitem', { name: 'Clients' }).click();
  await expect(page.locator('.chat-where')).toContainText('In Clients');
  await page.reload();
  await expect(page.locator('.chat-where')).toContainText('In Clients');
  await expect(chats(page).getByRole('link', { name: 'Reading prep for a client' })).toBeVisible(); // its folder opens to show it
  await expect(chats(page).getByRole('heading', { name: 'Not in a folder' })).toBeVisible();
});

test('folders nest; deleting one moves what it held up a level, and Undo puts it back', async ({ page, app }) => {
  await askInNewChat(page, app, 'March cohort pricing');
  await newFolder(page, 'Business');
  await (await folderMenu(page, 'Business')).getByRole('menuitem', { name: 'New folder inside' }).click();
  const box = chats(page).getByRole('textbox', { name: 'Folder name' });
  await box.fill('Pricing');
  await box.press('Enter');
  await page.getByRole('button', { name: 'Move chat to a folder' }).click();
  await page.getByRole('menu', { name: 'Move to' }).getByRole('menuitem', { name: 'Pricing' }).click();
  await expect(page.locator('.chat-where')).toContainText('In Business › Pricing');

  await (await folderMenu(page, 'Pricing')).getByRole('menuitem', { name: 'Delete folder' }).click();
  await expect(page.locator('.chat-where')).toContainText('In Business');
  await expect(chats(page).locator('.chat-folder-name', { hasText: 'Pricing' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.chat-where')).toContainText('In Business › Pricing');
});

test('Find a chat finds it in any folder and says where it is', async ({ page, app }) => {
  await askInNewChat(page, app, 'Saturn return questions');
  await newFolder(page, 'Astrology');
  await page.getByRole('button', { name: 'Move chat to a folder' }).click();
  await page.getByRole('menu', { name: 'Move to' }).getByRole('menuitem', { name: 'Astrology' }).click();
  await chats(page).locator('.chat-folder-toggle', { hasText: 'Astrology' }).click(); // closed: the chat is hidden
  await expect(chats(page).getByRole('link', { name: 'Saturn return questions' })).toHaveCount(0);
  await chats(page).getByRole('searchbox', { name: 'Find a chat' }).fill('saturn');
  await expect(chats(page).getByRole('link', { name: /Saturn return questions/ })).toContainText('Astrology');
});

test('link a folder to a person: a link mark on the folder that opens a pop-up, and Advisor chats on their page', async ({ page, app }) => {
  const person = await (await page.request.post(`${app.url}/api/people`, { data: { name: 'Ana Example' } })).json();
  await askInNewChat(page, app, 'What does her Moon say');
  await newFolder(page, 'Ana');
  await page.getByRole('button', { name: 'Move chat to a folder' }).click();
  await page.getByRole('menu', { name: 'Move to' }).getByRole('menuitem', { name: 'Ana' }).click();
  await (await folderMenu(page, 'Ana')).getByRole('menuitem', { name: 'Link to…' }).click();
  const picker = page.getByRole('dialog', { name: 'Link Ana to' });
  await picker.getByRole('searchbox').fill('ana ex');
  await picker.getByRole('button', { name: /Ana Example/ }).click();
  // A small link mark on the folder's row, not a line in the list; it opens the linked pages in a pop-up.
  await chats(page).getByRole('button', { name: 'Linked to 1 page' }).click();
  const popup = page.getByRole('dialog', { name: 'Ana is linked to' });
  await expect(popup.getByRole('link', { name: /Ana Example/ })).toHaveAttribute('href', `/people/${person.id}`);
  await page.keyboard.press('Escape');

  await page.goto(`${app.url}/people/${person.id}`);
  const section = page.getByRole('region', { name: 'Advisor chats' });
  await expect(section).toContainText('Ana');
  await section.getByRole('link', { name: 'What does her Moon say' }).click();
  await expect(page).toHaveURL(/\/assistant\/[0-9a-f-]{36}$/);
});

test("link one chat to a company: a link mark on its row, and the company's page lists it", async ({ page, app }) => {
  const company = await (await page.request.post(`${app.url}/api/companies`, { data: { name: 'Nordlicht Studio' } })).json();
  await askInNewChat(page, app, 'Offer for Nordlicht');
  await page.getByRole('button', { name: 'Link chat to a page' }).click();
  const picker = page.getByRole('dialog', { name: 'Link Offer for Nordlicht to' });
  await picker.getByRole('searchbox').fill('nord');
  await picker.getByRole('button', { name: /Nordlicht Studio/ }).click();
  await expect(chats(page).getByRole('link', { name: /Offer for Nordlicht/ }).getByRole('button', { name: 'Linked to 1 page' })).toBeVisible();
  await page.goto(`${app.url}/companies/${company.id}`);
  await expect(page.getByRole('region', { name: 'Advisor chats' }).getByRole('link', { name: /Offer for Nordlicht/ })).toBeVisible();
});

test('drag a chat onto a folder, and back out to Not in a folder', async ({ page, app }, info) => {
  test.skip(info.project.name === 'phone', 'A phone moves chats with Move to…');
  await askInNewChat(page, app, 'Dream from Tuesday');
  await newFolder(page, 'Journal work');
  const chat = chats(page).getByRole('link', { name: 'Dream from Tuesday' });
  await chat.dragTo(chats(page).locator('.chat-folder', { hasText: 'Journal work' }));
  await expect(page.locator('.chat-where')).toContainText('In Journal work');
  await chats(page).getByRole('link', { name: 'Dream from Tuesday' }).dragTo(chats(page).getByRole('heading', { name: 'Not in a folder' }));
  await expect(page.locator('.chat-where')).toContainText('Not in a folder');
});
