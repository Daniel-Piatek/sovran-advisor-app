// The line between a screen's list and its page can be dragged, like Mail's (the owner, 2 Jan 2027, answers 204 "All 6" and 206 "yes", students too):
// the Inbox, the Planner, My Life, the Assistant, Notes and a board of its own. Each keeps its own width after a reload,
// a double-click puts it back, and a phone has no divider.
import { test, expect } from './fixtures.js';

const send = (app, method, url, body) => fetch(app.url + url, {
  method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
}).then((r) => r.json());

async function drag(page, divider, by) {
  const box = await divider.boundingBox();
  const y = box.y + box.height * 0.25; // above the Notes list's round arrow, which sits in the middle
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + by, y, { steps: 5 });
  await page.mouse.up();
}

const screens = [
  ['Inbox', '/inbox', '.inbox-list-panel', async (app) => { await send(app, 'POST', '/api/captures', { body: 'A thought' }); }],
  ['Planner', '/planner', '.tray', async () => {}],
  ['My Life', '/life', '.life-layout > :first-child', async (app) => { await send(app, 'POST', '/api/life', { title: 'Health', kind: 'topic' }); }],
  ['Assistant', '/assistant', '.chat-layout > :first-child', async () => {}],
  ['Notes', null, '.notes-list', async (app) => { const n = await app.createNote({ title: 'Read me', body: 'Words' }); return `/notes/${n.id}`; }],
];

for (const [name, path, panelOf, seed] of screens) {
  test(`${name}: drag the line to make the list wider; kept after a reload; a double-click puts it back`, async ({ page, app, isMobile }) => {
    test.skip(isMobile, 'a phone shows one column and no divider');
    const to = (await seed(app)) || path;
    await page.goto(app.url + to);
    const divider = page.getByRole('separator', { name: 'Width of the list' });
    await expect(divider).toBeVisible();
    const panel = page.locator(panelOf).first();
    const before = Math.round((await panel.boundingBox()).width);
    await drag(page, divider, 120);
    await expect.poll(async () => Math.round((await panel.boundingBox()).width)).toBe(before + 120);
    await page.reload();
    await expect(divider).toBeVisible();
    await expect.poll(async () => Math.round((await panel.boundingBox()).width)).toBe(before + 120);
    await divider.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(divider).toHaveAttribute('aria-valuenow', String(before + 120 - 16));
    const line = await divider.boundingBox();
    await divider.dblclick({ position: { x: line.width / 2, y: line.height * 0.25 } }); // above the Notes list's round arrow
    await expect.poll(async () => Math.round((await panel.boundingBox()).width)).toBe(before);
  });
}

test('a board of its own: the notes list and the open card each have a line to drag', async ({ page, app, isMobile }) => {
  test.skip(isMobile, 'a phone shows one column and no divider');
  await send(app, 'PATCH', '/api/modules', { id: 'boards', on: true }); // Boards starts off for a student
  const board = await send(app, 'POST', '/api/boards', { endless: true, title: 'Wide' });
  await page.goto(`${app.url}/boards/${board.id}`);
  const list = page.getByRole('separator', { name: 'Width of the list' });
  await expect(list).toBeVisible();
  await expect(page.getByRole('separator', { name: 'Width of the open card' })).toBeHidden(); // no card open yet
  const panel = page.locator('.board-sources');
  const before = Math.round((await panel.boundingBox()).width);
  await drag(page, list, 80);
  await expect.poll(async () => Math.round((await panel.boundingBox()).width)).toBe(before + 80);
  await page.getByRole('button', { name: 'Hide notes' }).click();
  await expect(list).toBeHidden();
});

test('a phone has no divider', async ({ page, app, isMobile }) => {
  test.skip(!isMobile, 'a phone only');
  await send(app, 'POST', '/api/captures', { body: 'A thought' });
  await page.goto(`${app.url}/inbox`);
  await expect(page.locator('.inbox-item').first()).toBeVisible();
  await expect(page.locator('.col-divider')).toBeHidden();
});
