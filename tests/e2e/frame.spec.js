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
