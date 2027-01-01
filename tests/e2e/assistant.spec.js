// The assistant (assistant/1). The claude command is a stand-in (tests/fake-claude.js):
// no test depends on a real AI model.
import { test, expect } from './fixtures.js';

const bubbles = (page, role) => page.locator(`.chat-bubble[data-role="${role}"]`);

async function openAssistant(page, app, info) {
  await page.goto(app.url);
  if (info.project.name === 'phone') {
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Sovran Advisor' }).click();
  } else {
    await page.getByRole('link', { name: 'Sovran Advisor' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Sovran Advisor' })).toBeVisible();
}

test('ask what is in this folder: the question on the right, the answer streams in on the left', async ({ page, app }, info) => {
  await openAssistant(page, app, info);
  await page.getByRole('textbox', { name: 'Message' }).fill('What is in this folder?');
  await page.getByRole('textbox', { name: 'Message' }).press('Enter');
  await expect(bubbles(page, 'user')).toHaveText(['What is in this folder?']);
  await expect(bubbles(page, 'assistant')).toContainText('This folder is empty so far.');
  await expect(bubbles(page, 'assistant')).toHaveAttribute('data-state', 'done');
  await expect(page).toHaveURL(/\/assistant\/[0-9a-f-]{36}$/);
  const user = await bubbles(page, 'user').boundingBox();
  const answer = await bubbles(page, 'assistant').boundingBox();
  expect(user.x + user.width).toBeGreaterThan(answer.x + answer.width); // yours on the right
  await expect(page.getByRole('navigation', { name: 'Your chats' }).getByRole('link', { name: 'What is in this folder?' })).toBeVisible();
});

test('the conversation is kept: reopen it and ask a follow-up; Claude remembers', async ({ page, app }) => {
  await page.goto(`${app.url}/assistant`);
  const input = page.getByRole('textbox', { name: 'Message' });
  await input.fill('Hello there');
  await input.press('Enter');
  await expect(bubbles(page, 'assistant')).toContainText('You said: Hello there');
  await page.reload();
  await expect(bubbles(page, 'user')).toHaveText(['Hello there']);
  await expect(bubbles(page, 'assistant')).toContainText(['You said: Hello there']);
  await input.fill('What did I ask?');
  await input.press('Enter');
  await expect(bubbles(page, 'assistant').last()).toContainText('You asked: Hello there');
  await page.goto(`${app.url}/assistant`);
  await expect(bubbles(page, 'user')).toHaveCount(0);
  await page.getByRole('link', { name: 'Hello there' }).click();
  await expect(bubbles(page, 'user')).toHaveCount(2);
});

test('ask it to make a file: the step and the file show under the answer, folded', async ({ page, app }) => {
  await page.goto(`${app.url}/assistant`);
  await page.getByRole('textbox', { name: 'Message' }).fill('Please make a file notes.txt');
  await page.getByRole('button', { name: 'Send' }).click();
  const answer = bubbles(page, 'assistant');
  await expect(answer).toContainText('Made notes.txt.');
  const steps = answer.locator('.chat-steps');
  await expect(steps.locator('summary')).toHaveText('1 step · 1 file');
  await expect(steps.locator('.chat-step')).toBeHidden(); // folded by default
  await steps.locator('summary').click();
  await expect(steps.locator('.chat-step')).toHaveText(['Wrotenotes.txt']);
  await expect(steps.locator('.chat-files')).toHaveText('notes.txt');
});

test('Stop ends the answer and keeps what came; then you can ask again', async ({ page, app }) => {
  await page.goto(`${app.url}/assistant`);
  const input = page.getByRole('textbox', { name: 'Message' });
  await input.fill('slow please');
  await input.press('Enter');
  await expect(bubbles(page, 'assistant')).toContainText('word3');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(bubbles(page, 'assistant')).toHaveAttribute('data-state', 'stopped');
  await expect(bubbles(page, 'assistant')).toContainText('Stopped.');
  await expect(bubbles(page, 'assistant')).not.toContainText('word50');
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
  await input.fill('Still there?');
  await input.press('Enter');
  await expect(bubbles(page, 'assistant').last()).toContainText('You said: Still there?');
});

test('a chat deleted comes back with Undo', async ({ page, app }) => {
  await page.goto(`${app.url}/assistant`);
  await page.getByRole('textbox', { name: 'Message' }).fill('What is on today?');
  await page.getByRole('textbox', { name: 'Message' }).press('Enter');
  await expect(bubbles(page, 'assistant')).toHaveAttribute('data-state', 'done');
  await page.getByRole('button', { name: 'Delete chat' }).click();
  await expect(page.getByRole('navigation', { name: 'Your chats' })).toContainText('No chats yet.');
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(bubbles(page, 'user')).toHaveText(['What is on today?']);
});

test('a chat can be renamed; the top bar stays "Assistant" and the chosen chat is marked', async ({ page, app }) => {
  await page.goto(`${app.url}/assistant`);
  const input = page.getByRole('textbox', { name: 'Message' });
  await input.fill('A very long first question that would have filled the whole top of the page if it were the title');
  await input.press('Enter');
  await expect(bubbles(page, 'assistant')).toContainText('You said:');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sovran Advisor');
  await expect(page.locator('.chat-list-item[aria-current="page"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Rename chat' }).click();
  await page.getByRole('textbox', { name: 'Chat name' }).fill('Workshop plan');
  await page.getByRole('textbox', { name: 'Chat name' }).press('Enter');
  await expect(page.getByRole('navigation', { name: 'Your chats' }).getByRole('link', { name: 'Workshop plan' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Your chats' }).getByRole('link', { name: 'Workshop plan' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sovran Advisor');
});

test('save a chat through a reply, then add later turns to the same Inbox card', async ({ page, app }) => {
  await page.goto(`${app.url}/assistant`);
  const input = page.getByRole('textbox', { name: 'Message' });
  const reply = bubbles(page, 'assistant');
  const waiting = () => fetch(`${app.url}/api/captures`).then((response) => response.json());
  const ask = async (words) => {
    await input.fill(words);
    await input.press('Enter');
    await expect(reply.last()).toHaveAttribute('data-state', 'done');
  };
  await ask('First question');
  const chatUrl = page.url();
  await ask('Second question');
  await reply.first().getByRole('button', { name: 'Save chat to Inbox' }).click();
  await expect(reply.first().getByRole('status')).toContainText('Saved chat to Inbox.');
  const firstSave = await waiting();
  expect(firstSave).toHaveLength(1);
  const [card] = firstSave;
  expect(card.body).toContain('You said: First question');
  expect(card.body).not.toContain('Second question');

  await page.reload();
  await reply.last().getByRole('button', { name: 'Save chat to Inbox' }).click();
  await expect(reply.last().getByRole('status')).toContainText('Updated the existing Inbox card.');
  const updated = await waiting();
  expect(updated.map((capture) => capture.id)).toEqual([card.id]);
  expect(updated[0].body).toContain('**You**\n\nSecond question');
  expect(updated[0].body).toContain('You said: Second question');

  await reply.first().getByRole('button', { name: 'Save chat to Inbox' }).click();
  await expect(page).toHaveURL(`${app.url}/inbox?c=${card.id}`);
  await expect(page.getByRole('link', { name: 'Open chat in Sovran Advisor' })).toBeVisible();
  expect((await waiting())[0].body).toEqual(updated[0].body);
  await page.getByRole('link', { name: 'Open chat in Sovran Advisor' }).click();
  await expect(page).toHaveURL(chatUrl);
});

test('saving from the chat can reopen a filed card and keep the note', async ({ page, app }) => {
  await page.goto(`${app.url}/assistant`);
  const input = page.getByRole('textbox', { name: 'Message' });
  const reply = bubbles(page, 'assistant');
  await input.fill('Work I want to keep');
  await input.press('Enter');
  await expect(reply.last()).toHaveAttribute('data-state', 'done');
  await reply.last().getByRole('button', { name: 'Save chat to Inbox' }).click();
  await expect(reply.last().getByRole('status')).toContainText('Saved chat to Inbox.');
  const waiting = () => fetch(`${app.url}/api/captures`).then((response) => response.json());
  const [card] = await waiting();
  const response = await fetch(`${app.url}/api/captures/${card.id}/sort`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: 'note' }),
  });
  expect(response.ok).toBe(true);
  const { made: note } = await response.json();

  await input.fill('A new turn after filing');
  await input.press('Enter');
  await expect(reply.last()).toHaveAttribute('data-state', 'done');
  await reply.last().getByRole('button', { name: 'Save chat to Inbox' }).click();
  await expect(reply.last().getByRole('status')).toContainText('was filed as a note');
  await expect(reply.last().getByRole('link', { name: 'Open filed item' })).toHaveAttribute('href', `/notes/${note.id}`);
  expect(await waiting()).toEqual([]);
  await reply.last().getByRole('button', { name: 'Return card to Inbox and save' }).click();
  await expect(reply.last().getByRole('status')).toContainText('Updated the existing Inbox card.');
  const reopened = await waiting();
  expect(reopened.map((capture) => capture.id)).toEqual([card.id]);
  expect(reopened[0].body).toContain('You said: A new turn after filing');
  const filed = await fetch(`${app.url}/api/notes/${note.id}`).then((result) => result.json());
  expect(filed.body).toEqual(note.body);
});

test('wide view: the conversation opens in a large window over the page; Esc and the button close it', async ({ page, app }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'on a phone the chat already fills the screen');
  await page.goto(`${app.url}/assistant`);
  await page.getByRole('textbox', { name: 'Message' }).fill('Hello wide');
  await page.getByRole('textbox', { name: 'Message' }).press('Enter');
  await expect(page.getByText('You said: Hello wide')).toBeVisible();
  const pane = page.getByRole('region', { name: 'Chat' });
  await page.getByRole('button', { name: 'Wide view' }).click();
  await expect(pane).toHaveClass(/is-wide/);
  await expect(pane).toHaveCSS('position', 'fixed');
  await page.keyboard.press('Escape');
  await expect(pane).not.toHaveClass(/is-wide/);
  await page.getByRole('button', { name: 'Wide view' }).click();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Chat' })).toHaveClass(/is-wide/); // remembered on this computer
  await page.getByRole('button', { name: 'Close wide view' }).click();
  await expect(page.getByRole('region', { name: 'Chat' })).not.toHaveClass(/is-wide/);
});

// A sign-in that ran out (2026-12-31): the answer says so and carries the Sign in button; after Authorize in the
// browser, Ask again sends the same question, which now gets its answer.
test('sign-in ran out: Sign in to Claude under the answer, then Ask again answers', async ({ page, app }, info) => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  fs.writeFileSync(path.join(app.dataDir, 'fake-claude-auth.json'), JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'pro',
    fails: 'Failed to authenticate: this login reached its time limit and cannot be renewed. Run claude auth login to sign in again' }));
  await openAssistant(page, app, info);
  await page.getByRole('textbox', { name: 'Message' }).fill('hello there');
  await page.getByRole('textbox', { name: 'Message' }).press('Enter');
  const answer = bubbles(page, 'assistant').last();
  await expect(answer).toHaveAttribute('data-state', 'failed');
  await expect(answer).toContainText('Claude needs you to sign in again');
  await answer.getByRole('button', { name: 'Sign in to Claude' }).click();
  await expect(answer).toContainText('Waiting for you in your web browser');
  await page.screenshot({ path: info.outputPath('chat-signin-waiting.png') });
  fs.writeFileSync(path.join(app.dataDir, 'fake-claude-authorize'), '');
  await expect(answer).toContainText('You’re signed in to Claude', { timeout: 15_000 });
  await answer.getByRole('button', { name: 'Ask again' }).click();
  await expect(bubbles(page, 'user')).toHaveText(['hello there', 'hello there']);
  await expect(bubbles(page, 'assistant').last()).toHaveAttribute('data-state', 'done');
  await expect(bubbles(page, 'assistant').last()).toContainText('You said:');
  // The older answer no longer offers to sign in.
  await expect(page.locator('.chat-signin')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('chat-signin-done.png') });
});
