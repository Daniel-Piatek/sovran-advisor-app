// The bar under selected words in a note (D, 14 Dec 2026): Highlight, Comment and Ask about this, apart from the bar
// for how words look, and working over several lines (the words of a PDF come in lines). No Tell Daniel here.
import { test, expect } from './fixtures.js';

const BODY = 'Words from *Gene Key 52.pdf*\n\nThe 52nd Shadow is responsible\nfor one of the great phenomena\nof the modern world, stress.\n';
const text = (page) => page.getByLabel('Text');
const bar = (page) => page.getByRole('group', { name: 'Highlight and comment' });

// Selects from the start of one piece of words to the end of another, as a drag with the mouse would.
async function selectWords(page, start, end) {
  await text(page).click();
  await page.evaluate(([a, b]) => {
    const body = document.querySelector('.ProseMirror');
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const first = nodes.find((n) => n.data.includes(a));
    const last = nodes.find((n) => n.data.includes(b));
    const range = document.createRange();
    range.setStart(first, first.data.indexOf(a));
    range.setEnd(last, last.data.indexOf(b) + b.length);
    const chosen = window.getSelection();
    chosen.removeAllRanges();
    chosen.addRange(range);
  }, [start, end]);
}

test('a comment on words over three lines: the bar, the underline on every line, the thread quotes them', async ({ page, app }) => {
  const note = await app.createNote({ title: 'Gene Key 52', body: BODY });
  await page.goto(`${app.url}/notes/${note.id}`);
  await selectWords(page, 'responsible', 'stress.');
  await expect(bar(page)).toBeVisible();
  await expect(bar(page).getByRole('button')).toHaveText(['Highlight', 'Comment', 'Ask about this']);
  await expect(bar(page).getByRole('button', { name: /Tell Daniel/ })).toHaveCount(0);
  await bar(page).getByRole('button', { name: 'Comment on the selected words' }).click();
  await page.getByLabel('Your comment').fill('Where does my stress come from?');
  await page.getByRole('form', { name: 'New comment' }).getByRole('button', { name: 'Comment', exact: true }).click();
  const thread = page.locator('.comment-thread');
  await expect(thread).toContainText('Where does my stress come from?');
  await expect(thread.locator('.comment-quote')).toHaveText('responsible\nfor one of the great phenomena\nof the modern world, stress.', { useInnerText: true });
  await expect(text(page).locator('.has-comment:not(:empty)')).toHaveText(['responsible', 'for one of the great phenomena', 'of the modern world, stress.']);
  const saved = await fetch(`${app.url}/api/notes/${note.id}/comments`).then((r) => r.json());
  expect(saved[0].anchor).toBe('responsible\nfor one of the great phenomena\nof the modern world, stress.');
  await page.reload(); // found again after a reload
  await expect(text(page).locator('.has-comment:not(:empty)')).toHaveCount(3);
});

test('Highlight puts yellow behind the words, over lines, and Remove highlight takes it off', async ({ page, app }) => {
  const note = await app.createNote({ title: 'Gene Key 52', body: BODY });
  await page.goto(`${app.url}/notes/${note.id}`);
  await selectWords(page, 'great', 'world');
  await bar(page).getByRole('button', { name: 'Highlight the selected words' }).click();
  await expect(text(page).locator('.hl-yellow')).toHaveText('great phenomenaof the modern world'); // one highlight, a line break inside
  await expect(page.getByRole('status')).toHaveText('Saved');
  const body = (await fetch(`${app.url}/api/notes/${note.id}`).then((r) => r.json())).body;
  expect(body).toContain('{.hl-yellow}');
  await page.keyboard.press('ArrowRight'); // the selection let go, as a click elsewhere would
  await selectWords(page, 'great', 'world');
  await expect(bar(page).getByRole('button', { name: 'Highlight the selected words' })).toHaveText('Remove highlight');
  await bar(page).getByRole('button', { name: 'Highlight the selected words' }).click();
  await expect(text(page).locator('.hl-yellow')).toHaveCount(0);
});

test('Ask about this: the question is kept with the words, and Sovran Advisor answers in its thread', async ({ page, app }) => {
  const note = await app.createNote({ title: 'Gene Key 52', body: BODY });
  await page.goto(`${app.url}/notes/${note.id}`);
  await selectWords(page, 'The 52nd', 'phenomena');
  await bar(page).getByRole('button', { name: 'Ask Sovran Advisor about the selected words' }).click();
  await page.getByLabel('Your question').fill('What does this mean for me?');
  await page.getByRole('form', { name: 'New question' }).getByRole('button', { name: 'Ask' }).click();
  const thread = page.locator('.comment-thread');
  await expect(thread).toContainText('What does this mean for me?');
  await expect(thread.locator('.comment-reply[data-author="assistant"]')).toBeVisible({ timeout: 15000 });
  await expect(thread.getByRole('link', { name: 'See the turn in Sovran Advisor' })).toBeVisible();
});
