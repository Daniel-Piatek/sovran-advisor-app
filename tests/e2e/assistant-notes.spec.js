// The assistant with your notes (assistant/2), answered by the stand-in claude command
// (tests/fake-claude.js) through the app's real tools: no test depends on a real AI model.
import { test, expect } from './fixtures.js';

const bubbles = (page, role) => page.locator(`.chat-bubble[data-role="${role}"]`);
async function ask(page, text) {
  const input = page.getByRole('textbox', { name: 'Message' });
  await input.fill(text);
  await input.press('Enter');
  await expect(bubbles(page, 'assistant').last()).toHaveAttribute('data-state', 'done');
  return bubbles(page, 'assistant').last();
}

test('what did I write about the bank? It finds and quotes the note, cited; the citation opens it', async ({ page, app }) => {
  const note = await app.createNote({ title: 'Bank call', body: 'They will send the new rate by Friday.' });
  await page.goto(`${app.url}/assistant`);
  const answer = await ask(page, 'What did I write about the bank?');
  await expect(answer.locator('.chat-text')).toHaveText('You wrote in Bank call: “They will send the new rate by Friday.”');
  await expect(answer.getByRole('link', { name: 'Bank call' }).first()).toHaveAttribute('href', `/notes/${note.id}`);
  await answer.locator('.chat-steps summary').click();
  await expect(answer.locator('.chat-step')).toHaveText(['Searched your notes forbank', 'ReadBank call']);
  await answer.locator('.citation').click();
  await expect(page).toHaveURL(`${app.url}/notes/${note.id}`);
  await expect(page.locator('.note-info')).toBeVisible();
});

test('add a task you asked for (set to Does it alone): it goes straight in, shows in Tasks, and Undo on its card takes it back', async ({ page, app }) => {
  await fetch(`${app.url}/api/assistant/permissions`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'add_task', mode: 'alone' }) });
  await page.goto(`${app.url}/assistant`);
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const day = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  const answer = await ask(page, `Add a task: call the venue on ${day}`);
  const card = answer.locator('.action-card');
  await expect(card).toHaveAttribute('data-state', 'done');
  await expect(card).toContainText('Added a task: “call the venue” · Tomorrow');
  const chat = page.url();
  await page.goto(`${app.url}/tasks`);
  await page.getByRole('tab', { name: /Upcoming/ }).click();
  await expect(page.locator('.task-row', { hasText: 'call the venue' })).toBeVisible();
  await page.goto(chat);
  await bubbles(page, 'assistant').last().locator('.action-card').getByRole('button', { name: 'Undo' }).click();
  await expect(bubbles(page, 'assistant').last().locator('.action-card')).toHaveAttribute('data-state', 'undone');
  await page.goto(`${app.url}/tasks`);
  await page.getByRole('tab', { name: /Upcoming/ }).click();
  await expect(page.locator('.task-row', { hasText: 'call the venue' })).toHaveCount(0);
});

test('ask it to tidy a note: a card with Apply and Dismiss; Apply changes it, Undo puts it back', async ({ page, app }) => {
  const note = await app.createNote({ title: 'Garden ideas', body: 'plant  tulips\nfix the   fence' });
  await page.goto(`${app.url}/assistant`);
  const answer = await ask(page, 'Please tidy the note garden ideas');
  const card = answer.locator('.action-card');
  await expect(card).toHaveAttribute('data-state', 'proposed');
  await expect(card).toContainText('A change to “Garden ideas”: Tidied the spacing and capitalsWaiting for you');
  await expect(card.locator('.action-preview-text')).toHaveText('Plant tulips\n\nFix the fence');
  expect((await (await fetch(`${app.url}/api/notes/${note.id}`)).json()).body).toBe('plant  tulips\nfix the   fence');
  await card.getByRole('button', { name: 'Apply' }).click();
  await expect(card).toHaveAttribute('data-state', 'applied');
  expect((await (await fetch(`${app.url}/api/notes/${note.id}`)).json()).body).toBe('Plant tulips\n\nFix the fence');
  await card.getByRole('button', { name: 'Undo' }).click();
  await expect(card).toHaveAttribute('data-state', 'undone');
  expect((await (await fetch(`${app.url}/api/notes/${note.id}`)).json()).body).toBe('plant  tulips\nfix the   fence');
});

test('ticking a task it was not asked to tick waits on a card; Dismiss leaves it open', async ({ page, app }) => {
  await fetch(`${app.url}/api/tasks`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Pay rent' }) });
  await page.goto(`${app.url}/assistant`);
  const card = (await ask(page, 'Please tick the task pay rent')).locator('.action-card');
  await expect(card).toContainText('Tick “Pay rent”');
  await card.getByRole('button', { name: 'Dismiss' }).click();
  await expect(card).toHaveAttribute('data-state', 'dismissed');
  expect((await (await fetch(`${app.url}/api/tasks`)).json()).find((t) => t.text === 'Pay rent').done).toBe(false);
});

test('Ask your Advisor on a journal entry: the answer opens beside the page, links back to it, and can be opened as a chat', async ({ page, app }) => {
  const entry = await (await fetch(`${app.url}/api/entries`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Planning', body: 'We go with the smaller venue.\nBook it next week.' }),
  })).json();
  await page.goto(`${app.url}/journal/entries/${entry.id}`);
  await expect(page.locator('.note-info')).toBeVisible();
  const box = page.getByRole('textbox', { name: 'Ask your Advisor' });
  await box.fill('What did I decide here?');
  await box.press('Enter');
  // The page stays where it is; the answer has its own box.
  const panel = page.locator('.ask-panel');
  await expect(panel.locator('.ask-panel-question')).toHaveText('What did I decide here?');
  const answer = panel.locator('.chat-bubble');
  await expect(answer).toHaveAttribute('data-state', 'done');
  await expect(answer.locator('.chat-text')).toContainText('Here you decided: “We go with the smaller venue.”');
  await expect(answer.locator('.citation')).toHaveAttribute('href', `/journal/entries/${entry.id}`);
  await expect(page).toHaveURL(`${app.url}/journal/entries/${entry.id}`);

  // A second question goes on in the same chat.
  await panel.getByRole('textbox').fill('And when?');
  await panel.getByRole('textbox').press('Enter');
  await expect(panel.locator('.ask-panel-question')).toHaveText(['What did I decide here?', 'And when?']);
  await expect(panel.locator('.chat-bubble').nth(1)).toHaveAttribute('data-state', 'done');

  // Open the whole chat: the same questions, on the Sovran Advisor's page.
  await panel.locator('.ask-panel-whole').click();
  await expect(page).toHaveURL(/\/assistant\/[0-9a-f-]{36}$/);
  await expect(panel).toHaveCount(0);
  await expect(bubbles(page, 'user')).toHaveCount(2);
  await expect(bubbles(page, 'user').first().locator('.chat-context')).toHaveAttribute('href', `/journal/entries/${entry.id}`);
  await expect(page.getByRole('textbox', { name: 'Ask your Advisor' })).toBeHidden(); // not on the Advisor's own page
});

test('the answer beside the page closes with its ×, with Escape, and when you go to another page', async ({ page, app }) => {
  const box = page.getByRole('textbox', { name: 'Ask your Advisor' });
  const panel = page.locator('.ask-panel');
  const ask = async () => { await box.fill('What did I write?'); await box.press('Enter'); await expect(panel.locator('.chat-bubble')).toHaveAttribute('data-state', 'done'); };
  await page.goto(`${app.url}/journal`);
  await ask();
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(panel).toHaveCount(0);
  await ask();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('save and share stand apart from a group of journal sources', async ({ page, app }, info) => {
  const titles = ['Monday planning', 'Workshop follow-up', 'A week at home', 'Notes from the journey', 'Autumn reflections', 'Sunday review'];
  const entries = await Promise.all(titles.map(async (title) => {
    const response = await fetch(`${app.url}/api/entries`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, body: 'A made-up journal entry for the browser test.' }),
    });
    expect(response.ok).toBe(true);
    return response.json();
  }));
  const links = entries.map(({ id }, index) => `[${titles[index]}](/journal/entries/${id})`).join(' · ');
  await page.goto(`${app.url}/assistant`);
  const answer = await ask(page, `These entries mark the stages of the project.\n\n${links}`);
  const actions = answer.getByRole('group', { name: 'Reply actions' });
  const save = actions.getByRole('button', { name: 'Send to Inbox' });
  const share = actions.getByRole('button', { name: 'Share to Group Circle' });
  const sources = answer.locator('.citations');
  await expect(sources.getByRole('link')).toHaveCount(titles.length);
  for (const button of [save, share]) {
    await expect(button).toBeVisible();
    const [control, citation] = await Promise.all([button.boundingBox(), sources.getByRole('link').first().boundingBox()]);
    expect(control.height).toBeGreaterThan(citation.height);
    expect(control.y + control.height).toBeLessThan(citation.y);
  }
  const tokenColor = (token) => page.evaluate((name) => {
    const sample = document.createElement('span');
    sample.style.color = `var(${name})`;
    document.body.append(sample);
    const color = getComputedStyle(sample).color;
    sample.remove();
    return color;
  }, token);
  const checkOutlines = async () => {
    const background = await tokenColor('--color-bg');
    const crimson = await tokenColor('--color-accent');
    await expect(save).toHaveCSS('color', crimson);
    const inboxIcon = save.locator('svg.kind-disc');
    await expect(inboxIcon.locator('circle')).toHaveCSS('fill', crimson);
    await expect(inboxIcon.locator('g').first()).toHaveCSS('stroke', await tokenColor('--kind-people-ink'));
    const violet = await share.evaluate((button) => getComputedStyle(button).color);
    await expect(save).not.toHaveCSS('color', violet);
    for (const button of [save, share]) {
      await expect(button).toHaveCSS('background-color', background);
      await expect(button).toHaveCSS('border-top-color', await button.evaluate((element) => getComputedStyle(element).color));
    }
  };
  await expect(share).toHaveCSS('color', await tokenColor('--kind-people'));
  await checkOutlines();
  await answer.screenshot({ path: info.outputPath('reply-actions.png') });
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await checkOutlines();
  await answer.screenshot({ path: info.outputPath('reply-actions-dark.png') });
});

test('a corrected note leaves one Approve button: the one before says there is a newer version (26 Dec 2026)', async ({ page, app }) => {
  await page.goto(`${app.url}/assistant`);
  const first = await ask(page, 'make the note My Timeline: Left in 1989');
  await expect(first.getByRole('button', { name: 'Approve' })).toBeVisible();
  const second = await ask(page, 'make the note My Timeline: Left in 1988');
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(1);
  await expect(page.locator('.action-card').first()).toContainText('There is a newer version below');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.locator('.action-card').last()).toContainText('Approved');
  const notes = await fetch(`${app.url}/api/notes`).then((r) => r.json());
  expect(notes.map((n) => n.title)).toEqual(['My Timeline']);
});

test('a corrected note leaves one Approve button in the answer beside the page too', async ({ page, app }) => {
  const box = page.getByRole('textbox', { name: 'Ask your Advisor' });
  const panel = page.locator('.ask-panel');
  await page.goto(`${app.url}/journal`);
  await box.fill('make the note My Timeline: Left in 1989');
  await box.press('Enter');
  await expect(panel.getByRole('button', { name: 'Approve' })).toBeVisible();
  await expect(panel.locator('.chat-bubble').last()).toHaveAttribute('data-state', 'done');
  await panel.getByRole('textbox').fill('make the note My Timeline: Left in 1988');
  await panel.getByRole('textbox').press('Enter');
  await expect(panel.locator('.action-card').first()).toContainText('There is a newer version below');
  await expect(panel.getByRole('button', { name: 'Approve' })).toHaveCount(1);
});
