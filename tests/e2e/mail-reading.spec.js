// Reading an email (2026-12-27, the owner's wish): it fills the width and the height there is, and what stands above it takes little room.
import { test, expect } from './fixtures.js';
import { NEWSLETTERS, sendNewsletters } from './newsletters.js';
import { writer } from './mail-helpers.js';

const row = (page, name) => page.getByRole('list', { name: 'Conversations' }).getByRole('listitem').filter({ hasText: `The ${name} email` });
const wide = async (page, id) => page.frameLocator('.sealed-frame').locator(`#${id}`).evaluate((n) => ({ width: n.getBoundingClientRect().width, left: n.getBoundingClientRect().left, room: n.ownerDocument.documentElement.clientWidth }));
const shot = async (page, name) => { if (process.env.SHOTS) { await page.waitForTimeout(250); await page.screenshot({ path: `${process.env.SHOTS}/${name}-${test.info().project.name}.png` }); } };

test('emails built around a fixed width fill the page; pictures, buttons and columns keep their shape', async ({ page, app, isMobile }) => {
  test.skip(isMobile, 'a phone is narrower than these emails are');
  await writer(app);
  await page.route('https://images.sender.example/**', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><rect width="600" height="300" fill="teal"/></svg>' }));
  expect(await sendNewsletters(app)).toBe(200);
  await page.setViewportSize({ width: 1700, height: 950 });
  await page.goto(`${app.url}/mail`);
  for (const name of Object.keys(NEWSLETTERS)) {
    await row(page, name).click();
    await expect(page.locator('.mail-reader-subject')).toHaveText(`The ${name} email`);
    await expect(page.locator('.mail-message')).toHaveCount(1);
    await expect.poll(async () => { const p = await wide(page, 'page'); return p.room - p.width; }, { message: `${name}: the mail is as wide as the page` }).toBeLessThan(60);
    const words = await wide(page, 'words');
    expect(words.width, `${name}: so are its words`).toBeGreaterThan(words.room * 0.8);
    if (name !== 'plain') { const b = await wide(page, 'button'); expect(b.width, `${name}: the button`).toBeLessThan(490); }
    // the frame reaches the foot of the page, and nothing scrolls inside it
    const [frame, panel] = [await page.locator('.sealed-frame').boundingBox(), await page.locator('.mail-reader-col').boundingBox()];
    expect(frame.y + frame.height, `${name}: down to the foot`).toBeGreaterThan(panel.y + panel.height - 6);
    expect(frame.width).toBeGreaterThan(panel.width - 24);
    expect(await page.frameLocator('.sealed-frame').locator('html').evaluate((h) => h.scrollHeight - h.clientHeight)).toBeLessThanOrEqual(1);
    if (name === 'plain') expect(words.left, 'words never stand against the edge').toBeGreaterThan(10);
    await shot(page, `read-${name}`);
  }
  await row(page, 'reward').click();
  const [left, right] = [await wide(page, 'left'), await wide(page, 'right')];
  expect(Math.abs(left.width - right.width)).toBeLessThan(40); // two columns stay two columns
  expect(right.left).toBeGreaterThan(left.left + left.width - 4);
  await page.getByRole('button', { name: 'Show images from this sender' }).click();
  const picture = page.frameLocator('.sealed-frame').locator('img');
  await expect(picture).toHaveCount(1);
  await expect.poll(() => picture.evaluate((n) => n.getBoundingClientRect().width)).toBe(600);
  const middle = await picture.evaluate((n) => { const b = n.getBoundingClientRect(); return Math.abs(b.left + b.width / 2 - n.ownerDocument.documentElement.clientWidth / 2); });
  expect(middle).toBeLessThan(12);
  await shot(page, 'read-reward-images');
});

test('what stands above an email is two short lines, at the largest size as well', async ({ page, app, isMobile }) => {
  await writer(app);
  await sendNewsletters(app);
  await page.goto(`${app.url}/mail`);
  await page.evaluate(() => localStorage.setItem('page.sizes', JSON.stringify({ every: 1.3, own: {} })));
  await page.goto(`${app.url}/mail`);
  await row(page, 'sale').click();
  await expect(page.locator('.mail-from')).toContainText('From');
  await expect(page.locator('.mail-from strong')).toHaveText('Sale Sender');
  await expect(page.locator('.mail-message-to')).toHaveText('Toyou, at work@example.com');
  await expect(page.locator('.sealed-frame')).toBeVisible();
  const [head, frame] = [await page.locator('.mail-reader-head').boundingBox(), await page.locator('.sealed-frame').boundingBox()];
  expect(frame.y - head.y).toBeLessThan(isMobile ? 150 : 90);
  await shot(page, 'head-largest');
});

test('the tabs are out of sight; a small line beside the title says where you are, and its arrow opens and closes them', async ({ page, app }) => {
  await writer(app);
  await page.goto(`${app.url}/mail`);
  const button = page.locator('.mail-tabs-button');
  const splits = page.getByRole('tablist', { name: 'Splits' });
  await expect(button).toHaveText('Inbox');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(splits).toBeHidden();
  await button.click();
  await splits.getByRole('tab', { name: /^Newsletters/ }).click();
  await expect(button).toHaveText('Newsletters');
  await page.reload();
  await expect(splits).toBeVisible(); // remembered
  await button.click();
  await expect(splits).toBeHidden();
  await page.reload();
  await expect(splits).toBeHidden();
  await expect(button).toHaveText('Newsletters');
});
