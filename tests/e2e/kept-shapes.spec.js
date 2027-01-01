import { test, expect } from './fixtures.js';

// Notes brought in from elsewhere (saved chats, 2026-12-29) hold tables, turn marks, links to turns and expandable parts.
// A made-up note with every shape: they are shown as what they are, and the text stays exactly as it was stored.
const SAMPLE = `# A made-up conversation · Part 1

[Part 2](<A made-up conversation - Part 2.md>) · [The summary](<A made-up conversation - Summary.md>)

## Contents

- [1 · The first question](#turn-1)
- [2 · A table of two columns](#turn-2)

---

<a id="turn-1"></a>

## Turn 1 · The first question

### Daniel

What are the two columns?&#x20;

<details>
<summary>The original text of the comment</summary>

This is the longer text that is hidden until it is opened.

</details>

---

<a id="turn-2"></a>

## Turn 2 · A table of two columns

### Codex

| Left column | Right column |
|---|---|
| First row | One |
| Second row | Two |

The left column names the row. The right column counts it.
${'\nA line to make the note long enough to scroll.\n'.repeat(60)}`;

const savedBody = async (app, id) => (await (await fetch(`${app.url}/api/notes/${id}`)).json()).body;

async function openSample(page, app) {
  const made = await app.createNote({ title: 'A made-up conversation', body: SAMPLE });
  await page.goto(`${app.url}/notes/${made.id}`);
  await expect(page.getByLabel('Text')).toBeVisible();
  return made;
}

test('a table is shown as a table, and no turn mark or tag is seen', async ({ page, app }) => {
  await openSample(page, app);
  const text = page.getByLabel('Text');
  await expect(text.locator('table th')).toHaveText(['Left column', 'Right column']);
  await expect(text.locator('table tbody tr')).toHaveCount(2);
  await expect(text.locator('table tbody tr').first().locator('td')).toHaveText(['First row', 'One']);
  await expect(text).not.toContainText('|---|');
  await expect(text).not.toContainText('<a id=');
  await expect(text).not.toContainText('<details>');
  await expect(text).not.toContainText('<summary>');
});

test('an expandable part opens and closes', async ({ page, app }) => {
  await openSample(page, app);
  const details = page.getByLabel('Text').locator('details');
  const hidden = details.getByText('This is the longer text that is hidden until it is opened.');
  await expect(details.locator('summary')).toHaveText('The original text of the comment');
  await expect(hidden).toBeHidden();
  await details.locator('summary').click();
  await expect(hidden).toBeVisible();
  await details.locator('summary').click();
  await expect(hidden).toBeHidden();
});

test('a link to a turn moves to that turn', async ({ page, app }) => {
  await openSample(page, app);
  const text = page.getByLabel('Text');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const turn = text.getByRole('heading', { name: 'Turn 2 · A table of two columns' });
  await text.getByRole('link', { name: '2 · A table of two columns' }).click();
  await expect(turn).toBeInViewport();
});

test('typing a letter in a note with tables, turn marks and expandable parts writes those back exactly as they were', async ({ page, app }) => {
  const note = await openSample(page, app);
  const text = page.getByLabel('Text');
  await text.locator('summary').click();
  await text.getByText('The left column names the row.').click();
  await page.keyboard.press('End');
  await page.keyboard.type('x');
  await expect(page.getByRole('status')).toHaveText('Saved');
  const typed = await savedBody(app, note.id);
  // The table, the turn marks and the expandable part are written back line for line.
  expect(typed).toContain('| Left column | Right column |\n|---|---|\n| First row | One |\n| Second row | Two |');
  expect(typed).toContain('<a id="turn-1"></a>');
  expect(typed).toContain('<details>\n<summary>The original text of the comment</summary>\n\nThis is the longer text that is hidden until it is opened.\n\n</details>');
  expect(typed).toContain('counts it.x');
});
