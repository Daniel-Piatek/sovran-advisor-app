// The frame around every page (public/frame.css, 2026-12-26): the menu that closes, the top row, the two themes.
import { test, expect } from './fixtures.js';

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('the round button closes the menu, the page takes its room, and it stays closed', async ({ page, app, isMobile }) => {
  test.skip(isMobile, 'on a phone the menu is the bar along the bottom');
  await page.goto(`${app.url}/journal`);
  const menu = page.getByRole('navigation', { name: 'Sections' });
  const area = page.locator('#app');
  const before = (await area.boundingBox()).width;
  await page.getByRole('button', { name: 'Hide the menu' }).click();
  await expect(menu).toBeHidden();
  expect((await area.boundingBox()).width).toBeGreaterThan(before + 150);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Show the menu' })).toBeVisible();
  await expect(menu).toBeHidden();
  await page.getByRole('button', { name: 'Show the menu' }).click();
  await expect(menu).toBeVisible();
});

test('the top row holds the Advisor, Recently deleted and Light/Dark, over the page', async ({ page, app, isMobile }) => {
  await page.goto(app.url);
  const row = page.locator('.page-footer');
  await expect(row.getByRole('textbox', { name: 'Ask your Advisor' })).toBeVisible();
  await expect(row.getByRole('group', { name: 'Theme' })).toBeVisible();
  if (!isMobile) expect((await row.boundingBox()).y).toBe(0);
  await row.getByRole('link', { name: 'Recently deleted' }).click();
  await expect(page).toHaveURL(`${app.url}/deleted`);
});

test('no page spills sideways, in a large window, a small one and on a phone', async ({ page, app, isMobile }) => {
  await app.createNote({ title: 'A note', body: 'Words' });
  for (const width of isMobile ? [360, 412] : [700, 1000, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', '/journal', '/people', '/inbox', '/timeline', '/life', '/tasks', '/planner', '/assistant', '/group', '/settings', '/help', '/tour', '/deleted']) {
      await page.goto(app.url + path);
      await expect(page.locator('.page-footer'), path).toBeAttached();
      expect.soft(await overflow(page), `${path} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

test('the pages made of two panels fill the window, and only their panels scroll', async ({ page, app, isMobile }) => {
  test.skip(isMobile, 'on a phone the panels stack and the page scrolls');
  for (let i = 0; i < 20; i += 1) {
    await fetch(`${app.url}/api/captures`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: `Thought ${i}` }) });
  }
  await page.setViewportSize({ width: 1300, height: 760 });
  for (const path of ['/inbox', '/life', '/assistant']) {
    await page.goto(app.url + path);
    await expect(page.locator('#app :is(.inbox-list-panel, .life-list, .chat-list)').first(), path).toBeVisible();
    expect.soft(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), path).toBeLessThanOrEqual(0);
  }
  await page.goto(`${app.url}/inbox`);
  const list = page.locator('.inbox-list-panel');
  await expect(list.locator('.inbox-item')).toHaveCount(20);
  expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});
