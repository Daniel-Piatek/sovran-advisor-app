// The question asked when a PDF or picture is added, and the note of its words (file-words.js, public/file-choice.js;
// D, 14 Dec 2026). The words are read by a stand-in for the Mac's own reader (tests/fake-reader.js): a "PDF" here is text.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures.js';

test.use({ readsWords: true });

const png = fs.readFileSync(new URL('../../public/icons/favicon-48.png', import.meta.url)).toString('base64');
const b64 = (text) => Buffer.from(text).toString('base64');

async function dropFile(target, { name, type, base64 }) {
  await target.evaluate((el, { name, type, base64 }) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], name, { type }));
    const box = el.getBoundingClientRect();
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: data, clientX: box.left + 4, clientY: box.top + 4, bubbles: true, cancelable: true }));
  }, { name, type, base64 });
}

const bodyOf = async (app, id) => (await (await fetch(`${app.url}/api/notes/${id}`)).json()).body;
const notesNamed = async (app, title) => (await (await fetch(`${app.url}/api/notes`)).json()).filter((n) => n.title === title);

test('a PDF asks first; kept with a note of its words, the note links back and each page has a heading', async ({ page, app }) => {
  const note = await app.createNote({ title: 'Reading', body: 'Start' });
  await page.goto(`${app.url}/notes/${note.id}`);
  await dropFile(page.getByLabel('Text'), { name: 'Reading notes.pdf', type: 'application/pdf', base64: b64('Attention goes where the story pulls it.\fPractice daily.') });

  const box = page.getByRole('dialog', { name: 'What would you like to do with this PDF?' });
  await expect(box).toBeVisible();
  await expect(box.getByText('Reading notes.pdf ·')).toBeVisible();
  await expect(box.getByRole('radio', { name: /Keep the PDF and make a note of its words/ })).toBeChecked();
  await box.getByRole('button', { name: 'Add' }).click();
  await expect(box).toBeHidden();

  const editor = page.getByLabel('Text');
  await expect(editor.locator('.file-card-name')).toHaveText('Reading notes.pdf');
  await expect(editor.locator('a.page-link')).toContainText('Reading notes');
  await expect(page.getByRole('status').first()).toHaveText('Saved');

  const [made] = await notesNamed(app, 'Reading notes');
  const words = await bodyOf(app, made.id);
  expect(words).toMatch(/^Words from \*Reading notes\.pdf\* · \[Open the original\]\(\/files\/[0-9a-f]{64}\)/);
  expect(words).toContain('## Page 1');
  expect(words).toContain('## Page 2');
  expect(words).not.toContain('check the words');
  expect(await bodyOf(app, note.id)).toContain(`(/notes/${made.id})`);

  await editor.locator('a.page-link').click();
  await expect(page).toHaveURL(new RegExp(`/notes/${made.id}$`));
  await expect(page.getByLabel('Text')).toContainText('Practice daily.');
});

test('words only: a note is made and the PDF itself is not kept', async ({ page, app }) => {
  const note = await app.createNote({ title: 'Reading' });
  await page.goto(`${app.url}/notes/${note.id}`);
  await dropFile(page.getByLabel('Text'), { name: 'Handout.pdf', type: 'application/pdf', base64: b64('SCAN\nOne line of words') });
  const box = page.getByRole('dialog');
  await box.getByText('Make a note of its words only').click();
  await box.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByLabel('Text').locator('a.page-link')).toContainText('Handout');
  await expect(page.getByLabel('Text').locator('.file-card')).toHaveCount(0);
  // The link alone in a new note is not empty: no "Start writing" over it (D, 14 Dec 2026).
  await expect(page.getByLabel('Text')).not.toHaveClass(/is-empty/);
  const [made] = await notesNamed(app, 'Handout');
  expect(await bodyOf(app, made.id)).toMatch(/^Words from \*Handout\.pdf\*\n\n\*Read from a scan: check the words\.\*/);
  expect(fs.existsSync(path.join(app.dataDir, 'files')) ? fs.readdirSync(path.join(app.dataDir, 'files')) : []).toHaveLength(0);
});

test('a picture is kept as it is by default, and Lift the words under it makes the note later', async ({ page, app }) => {
  const note = await app.createNote({ title: 'Call' });
  await page.goto(`${app.url}/notes/${note.id}`);
  await dropFile(page.getByLabel('Text'), { name: 'board.png', type: 'image/png', base64: png });
  const box = page.getByRole('dialog', { name: 'What would you like to do with this picture?' });
  await expect(box.getByRole('radio', { name: /Keep the picture only/ })).toBeChecked();
  await box.getByRole('button', { name: 'Add' }).click();
  const editor = page.getByLabel('Text');
  await expect(editor.locator('.note-picture img')).toHaveAttribute('src', /^\/files\/[0-9a-f]{64}$/);
  await expect(editor.locator('a.page-link')).toHaveCount(0);

  await editor.getByRole('button', { name: 'Lift the words' }).click();
  await expect(editor.locator('a.page-link')).toContainText('board');
  const [made] = await notesNamed(app, 'board');
  expect(await bodyOf(app, made.id)).toMatch(/Read from a picture: check the words/);
});

test('a blank new note takes the words itself and the file\'s name: no second note', async ({ page, app }) => {
  const blank = await app.createNote({});
  await page.goto(`${app.url}/notes/${blank.id}`);
  await dropFile(page.getByLabel('Text'), { name: 'Gene Key 52.pdf', type: 'application/pdf', base64: b64('SIDDHI STILLNESS\fPage two words') });
  const box = page.getByRole('dialog');
  await box.getByText('Make a note of its words only').click();
  await box.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Gene Key 52');
  await expect(page.getByLabel('Text')).toContainText('SIDDHI STILLNESS');
  await expect(page.getByLabel('Text').locator('a.page-link')).toHaveCount(0);
  await expect.poll(async () => (await (await fetch(`${app.url}/api/notes/${blank.id}`)).json()).title).toBe('Gene Key 52');
  const body = await bodyOf(app, blank.id);
  expect(body).toMatch(/^Words from \*Gene Key 52\.pdf\*/);
  expect(body).toContain('## Page 2');
  const all = await (await fetch(`${app.url}/api/notes`)).json();
  expect(all).toHaveLength(1);
});

test('a blank new note with the PDF kept too: the file card first, then the words', async ({ page, app }) => {
  const blank = await app.createNote({});
  await page.goto(`${app.url}/notes/${blank.id}`);
  await dropFile(page.getByLabel('Text'), { name: 'Handout.pdf', type: 'application/pdf', base64: b64('Kept and read') });
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Handout');
  await expect(page.getByLabel('Text').locator('.file-card-name')).toHaveText('Handout.pdf');
  await expect(page.getByLabel('Text')).toContainText('Kept and read');
  await expect.poll(() => bodyOf(app, blank.id)).toMatch(/^\[Handout\.pdf\]\(\/files\/[0-9a-f]{64}\)\n\nWords from \*Handout\.pdf\* · \[Open the original\]/);
  expect(await (await fetch(`${app.url}/api/notes`)).json()).toHaveLength(1);
});

test('Cancel adds nothing', async ({ page, app }) => {
  const note = await app.createNote({ title: 'Nothing', body: 'Here' });
  await page.goto(`${app.url}/notes/${note.id}`);
  await dropFile(page.getByLabel('Text'), { name: 'x.pdf', type: 'application/pdf', base64: b64('words') });
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByLabel('Text').locator('.file-card')).toHaveCount(0);
  expect(await bodyOf(app, note.id)).toBe('Here');
});

test.describe('where words cannot be read', () => {
  test.use({ readsWords: false });
  test('a PDF is kept with no question, as before', async ({ page, app }) => {
    const note = await app.createNote({ title: 'Plain' });
    await page.goto(`${app.url}/notes/${note.id}`);
    await dropFile(page.getByLabel('Text'), { name: 'plan.pdf', type: 'application/pdf', base64: b64('%PDF-1.4') });
    await expect(page.getByLabel('Text').locator('.file-card-name')).toHaveText('plan.pdf');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
