// Tags (module tags): one list of tags for notes, journal entries, people, companies, tasks and the Inbox.
import { test, expect } from './fixtures.js';

const send = (app, method, url, body) => fetch(app.url + url, {
  method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
}).then((r) => r.json());

// Tags is on in a new install, with three tags there from the start (2026-12-27); the first test switches it off.
test('switched off: no tag row, no Tags button, no Settings › Tags', async ({ page, app }) => {
  await send(app, 'PATCH', '/api/modules', { id: 'tags', on: false });
  const note = await app.createNote({ title: 'Venues', body: 'For the #retreat' });
  await page.goto(`${app.url}/notes/${note.id}`);
  await expect(page.locator('.note-info')).toBeVisible();
  await expect(page.locator('.tag-row')).toBeHidden();
  await page.goto(`${app.url}/settings`);
  await expect(page.locator('section[aria-label="Tags"]')).toHaveCount(0);
});

test('Sovran Quest, Destiny Quest and Offer One are there from the start', async ({ page, app }) => {
  await page.goto(`${app.url}/tags`);
  for (const name of ['Sovran Quest', 'Destiny Quest', 'Offer One']) await expect(page.locator('.tags-index-row', { hasText: name })).toBeVisible();
});

test.describe('switched on', () => {
  test.beforeEach(async ({ app }) => { await send(app, 'PATCH', '/api/modules', { id: 'tags', on: true }); });

  test('a note gets a tag from + Tag and from #word; the tag has its own box on Notes', async ({ page, app }) => {
    const venues = await app.createNote({ title: 'Venues', body: 'For the #retreat' });
    await app.createNote({ title: 'Shopping', body: 'Bread' });
    await page.goto(`${app.url}/notes/${venues.id}`);
    const row = page.locator('.tag-row');
    await expect(row.locator('.tag-chip')).toHaveText(['retreat']);
    await row.getByRole('button', { name: 'Tag' }).click();
    await page.getByLabel('Find or make a tag').fill('Workshop');
    await page.getByRole('option', { name: /Make tag “Workshop”/ }).click();
    await expect(row.locator('.tag-chip')).toHaveText(['retreat', 'Workshop']);

    await page.goto(`${app.url}/`);
    await expect(page.locator('.notes-box h2')).toHaveText(['retreat', 'Workshop', 'No tag yet']);
    await page.getByRole('heading', { name: 'retreat' }).click();
    await expect(page.locator('.notes-line b')).toHaveText(['Venues']);
    await expect(page).toHaveURL(/\?tags=[0-9a-f-]{36}/);
  });

  test('a tag’s page shows each kind with its count, newest first, and Open all goes to that kind’s screen', async ({ page, app }) => {
    for (const n of [1, 2, 3]) await app.createNote({ title: `Note ${n}`, body: '#retreat' });
    await send(app, 'POST', '/api/entries', { body: 'Felt the #retreat idea land' });
    const { tags } = await send(app, 'GET', '/api/tags');
    await page.goto(`${app.url}/tags`);
    await page.locator('.tags-index-row', { hasText: 'retreat' }).click();
    await expect(page.locator('.tag-page-count')).toHaveText('4 items');
    const notes = page.locator('.tag-page-kind', { has: page.locator('.tag-page-kind-title', { hasText: 'Notes' }) });
    await expect(notes.locator('.tagged-row')).toHaveCount(2);
    await notes.getByRole('link', { name: /Open all 3/ }).click();
    await expect(page).toHaveURL(new RegExp(`/\\?tags=${tags.find((t) => t.name === 'retreat').id}$`));
    await expect(page.locator('.notes-line')).toHaveCount(3);
  });

  test('Sovran Advisor suggests tags on a capture: Accept puts on your own that are left, a new one is made when you tap it', async ({ page, app }) => {
    await app.createNote({ title: 'Venues', body: 'For the #retreat and #money' });
    const capture = await send(app, 'POST', '/api/captures', { body: 'Book the hall for the retreat with money suggest-tag:venues suggest-tag:halls' });
    await page.goto(`${app.url}/inbox?c=${capture.id}`);
    const offer = page.getByLabel('Tags Sovran Advisor suggests', { exact: true });
    const ideas = page.getByLabel('New tags Sovran Advisor suggests');
    await expect(offer).toContainText('With these tags:');
    await expect(offer.locator('.kept-chip-name')).toHaveText(['money', 'retreat']);
    await expect(ideas.getByRole('button')).toHaveText(['venues', 'halls']);
    // Nothing is on until Accept.
    await expect(page.locator('.tag-row .tag-chip')).toHaveCount(0);
    await offer.getByRole('button', { name: 'Leave out money' }).click();
    await expect(offer.locator('.kept-chip-name')).toHaveText(['retreat']);
    await ideas.getByRole('button', { name: 'Make the tag venues' }).click();
    await expect(page.locator('.tag-row .tag-chip')).toHaveCount(1);
    await expect(ideas.getByRole('button')).toHaveText(['halls']);
    await page.getByRole('region', { name: 'Sovran Advisor suggestion' }).getByRole('button', { name: 'Accept' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Made a task.' })).toBeVisible();
    const [task] = await send(app, 'GET', '/api/tasks');
    expect((await send(app, 'GET', `/api/item-tags?kind=task&id=${task.id}`)).map((t) => t.name).sort()).toEqual(['retreat', 'venues']);
    expect((await send(app, 'GET', '/api/tags')).tags.map((t) => t.name)).not.toContain('halls');
  });


  test('Settings › Tags: a group of any size, and removing a tag can be undone', async ({ page, app }) => {
    await app.createNote({ title: 'Venues', body: 'For the #retreat' });
    await page.goto(`${app.url}/settings`);
    const part = page.locator('section[aria-label="Tags"]');
    await part.getByLabel('New group’s name').fill('Projects');
    await part.getByRole('button', { name: 'Add group' }).click();
    await expect(part.locator('[data-group-id]')).toHaveCount(2); // Quests is there from the start
    await part.locator('[data-fold="tags-list"] summary').click();
    await part.getByLabel('Group of retreat').selectOption({ label: 'Projects' });
    await expect(part.locator('[data-group-id] .tag-settings-count')).toHaveText(['3 tags', '1 tag']);
    await part.getByRole('button', { name: 'Remove the tag retreat' }).click();
    await expect(part.locator('[data-tag-id]')).toHaveCount(3);
    await part.getByRole('button', { name: 'Undo' }).click();
    await expect(part.locator('[data-tag-id]')).toHaveCount(4);
  });
});

// A tag's description and picture (2026-11-22).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');

test.describe('switched on, words and pictures', () => {
  test.beforeEach(async ({ app }) => { await send(app, 'PATCH', '/api/modules', { id: 'tags', on: true }); });

test('a tag’s page holds a few words on what it is and a picture beside its name', async ({ page, app }) => {
  await app.createNote({ title: 'Venues', body: 'For the #retreat' });
  const { tags } = await send(app, 'GET', '/api/tags');
  const retreat = tags.find((t) => t.name === 'retreat');
  await page.goto(`${app.url}/tags/${retreat.id}`);
  await expect(page.locator('.tag-page-description')).toHaveText('No description yet.');
  await page.getByRole('button', { name: 'Add a description' }).click();
  await page.getByLabel('Description of retreat').fill('Where we go in spring.');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.tag-page-description')).toHaveText('Where we go in spring.');

  await page.getByLabel('Picture for retreat').setInputFiles({ name: 'retreat.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('img.tag-picture')).toHaveAttribute('src', /^\/files\/[0-9a-f]{64}$/);
  await page.goto(`${app.url}/tags`);
  await expect(page.locator('.tags-index-row img.tag-picture.is-small')).toHaveCount(1);
  await page.goto(`${app.url}/tags/${retreat.id}`);
  await page.getByRole('button', { name: 'Remove picture' }).click();
  await expect(page.locator('img.tag-picture')).toHaveCount(0);
  await expect(page.locator('.tag-page-title .tag-mark')).toHaveCount(1);
});

});

test.describe('without a Sovran key', () => {
  test.beforeEach(async ({ app }) => { await send(app, 'PATCH', '/api/modules', { id: 'tags', on: true }); });

  test('Settings › Tags: one tap adds the Sovran starter tags, each with its words', async ({ page, app }) => {
    await page.goto(`${app.url}/settings`);
    const part = page.locator('section[aria-label="Tags"]');
    await part.getByRole('button', { name: 'Add the Sovran starter tags' }).click();
    await expect(part.locator('[data-group-id]')).toHaveCount(2);
    await expect(part.locator('.tag-settings-starter')).toBeHidden();
    await expect(part.locator('[data-tag-id]')).toHaveCount(19); // 13 characters, 5 Quests and Offer One
    await part.locator('[data-fold="tags-list"] summary').click();
    await expect(part.getByLabel('Description of Medusa')).toHaveValue(/Fear, anxiety, worry/);
    await part.getByLabel('Description of Hero Quest').fill('Six weeks of STOP.');
    await part.getByLabel('Description of Hero Quest').blur();
    await expect(part.locator('[data-tag-id] .tag-settings-note', { hasText: 'Description saved.' })).toHaveCount(1);
    const { tags } = await send(app, 'GET', '/api/tags');
    expect(tags.find((t) => t.name === 'Hero Quest').description).toBe('Six weeks of STOP.');
    // No Sovran key in a test: the picture can't be had, so the tag shape stands in.
    await expect(part.locator('[data-tag-id] .tag-mark').first()).toBeVisible();
  });
});

test('many notes at once: Select, tick some (Shift-click for a run), Tag these, then Undo; Take a tag off', async ({ page, app }) => {
  const made = [];
  for (const n of [1, 2, 3, 4, 5]) made.push(await app.createNote({ title: `Idea ${n}`, body: 'words' }));
  await app.createNote({ title: 'Tagged already', body: '#old' });
  await page.goto(`${app.url}/?list=none`);
  const list = page.locator('.notes-list');
  await expect(list.locator('.notes-line')).toHaveCount(5);
  await list.getByRole('button', { name: 'Select' }).click();
  const box = (title) => list.getByRole('checkbox', { name: title });
  await box('Idea 5').click();
  await box('Idea 3').click({ modifiers: ['Shift'] });
  await box('Idea 1').click();
  await expect(list.locator('.notes-head small')).toHaveText('4 of 5 ticked');
  await list.getByRole('button', { name: 'Tag these' }).click();
  await page.getByLabel('Find or make a tag').fill('Gremlin');
  await page.getByRole('option', { name: /Make tag “Gremlin”/ }).click();
  await expect(list.locator('.notes-select-said')).toContainText('Put “Gremlin” on 4 notes.');
  await expect(list.locator('.notes-line b')).toHaveText(['Idea 2']); // the tagged ones have left "No tag yet"
  const { tags } = await send(app, 'GET', '/api/tags');
  expect(tags.find((t) => t.name === 'Gremlin').counts.note).toBe(4);

  await list.getByRole('button', { name: 'Undo' }).click();
  await expect(list.locator('.notes-line')).toHaveCount(5);
  expect((await send(app, 'GET', '/api/tags')).tags.find((t) => t.name === 'Gremlin').counts?.note ?? 0).toBe(0);

  // Tick all, tag, then take it off two of them.
  await list.getByRole('button', { name: 'Tick all 5' }).click();
  await list.getByRole('button', { name: 'Tag these' }).click();
  await page.getByLabel('Find or make a tag').fill('Gremlin');
  await page.getByRole('option', { name: 'Gremlin' }).first().click();
  await expect(list.locator('.notes-line')).toHaveCount(0);
  await page.goto(`${app.url}/?tags=${tags.find((t) => t.name === 'Gremlin').id}`);
  await list.getByRole('button', { name: 'Select' }).click();
  await box(made[0].title).click();
  await box(made[1].title).click();
  await list.getByRole('button', { name: 'Take a tag off' }).click();
  await page.getByRole('option', { name: /Gremlin/ }).click();
  await expect(list.locator('.notes-select-said')).toContainText('Took “Gremlin” off 2 notes.');
  await expect(list.locator('.notes-line')).toHaveCount(3);
  await list.getByRole('button', { name: 'Done' }).click();
  await expect(list.locator('a.notes-line')).toHaveCount(3);
});

test('tagging many at once: only real notes, at most 2000, and Undo touches only what changed', async ({ app }) => {
  const a = await app.createNote({ title: 'A', body: '#gremlin' });
  const b = await app.createNote({ title: 'B', body: '' });
  const did = await send(app, 'POST', '/api/item-tags/many', { kind: 'note', ids: [a.id, b.id], what: 'add', name: 'gremlin' });
  expect(did.changed).toEqual([b.id]); // A had it from its #word already
  const look = await send(app, 'POST', '/api/item-tags/many', { kind: 'note', ids: [a.id, b.id], what: 'look' });
  expect(look.tags.map((t) => [t.name, t.items])).toEqual([['gremlin', 2]]);
  await send(app, 'POST', '/api/item-tags/many', { kind: 'note', ids: did.changed, what: 'remove', tag_id: did.tag.id });
  expect((await send(app, 'GET', `/api/item-tags?kind=note&id=${a.id}`)).map((t) => t.name)).toEqual(['gremlin']);
  expect(await send(app, 'GET', `/api/item-tags?kind=note&id=${b.id}`)).toEqual([]);
  const bad = await fetch(`${app.url}/api/item-tags/many`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'note', ids: ['nope'], what: 'add', name: 'x' }) });
  expect(bad.status).toBe(400);
});
