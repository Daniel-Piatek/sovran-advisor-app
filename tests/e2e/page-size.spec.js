// The size of a page (public/page-size.js, 2026-12-27): five sizes, each section its own, or one for all.
import { test, expect } from './fixtures.js';
import { writer, composerOf } from './mail-helpers.js';

const open = (page) => page.getByRole('button', { name: 'Size of this page' });
const pick = async (page, name) => { await open(page).click(); await page.getByRole('group', { name: 'Size' }).getByRole('button', { name, exact: true }).click(); };
const zoom = (page) => page.locator('.screen').evaluate((n) => Number(getComputedStyle(n).zoom));

test('each section keeps its own size, also after a reload; one size for all; a board has none', async ({ page, app, isMobile }) => {
  await page.goto(`${app.url}/journal`);
  expect(await zoom(page)).toBe(1);
  const title = page.getByRole('heading', { name: 'Journal', level: 1 });
  const before = (await title.boundingBox()).height;
  await open(page).click();
  await expect(page.locator('.size-box')).toContainText('Size of Journal');
  await expect(page.getByRole('button', { name: 'Normal' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Smallest' })).toHaveAttribute('aria-pressed', 'true');
  expect(await zoom(page)).toBeCloseTo(0.8);
  expect((await title.boundingBox()).height).toBeLessThan(before);
  await page.keyboard.press('Escape');
  await expect(page.locator('.size-box')).toBeHidden();
  await expect(open(page)).toBeFocused();
  await page.goto(`${app.url}/tasks`);
  expect(await zoom(page)).toBe(1);
  await page.goto(`${app.url}/journal`);
  expect(await zoom(page)).toBeCloseTo(0.8);
  await open(page).click();
  await page.getByRole('button', { name: 'Use this size everywhere' }).click();
  await expect(page.locator('.size-box').getByRole('status')).toHaveText('Every page has this size now.');
  await page.goto(`${app.url}/tasks`);
  expect(await zoom(page)).toBeCloseTo(0.8);
  await page.goto(`${app.url}/boards`);
  expect(await zoom(page)).toBe(1);
  await expect(open(page)).toBeHidden();
  if (isMobile) { // the box opens inside the screen
    await page.goto(`${app.url}/tasks`);
    await open(page).click();
    const box = await page.locator('.size-box').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  }
});

test('Mail larger: it fits the window, the divider follows the pointer, and the mail window has the same size', async ({ page, app, isMobile }) => {
  test.skip(isMobile, 'a large-screen layout');
  await writer(app, { send: true });
  await page.goto(`${app.url}/mail`);
  await pick(page, 'Largest');
  await open(page).click();
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
  const divider = page.getByRole('separator', { name: 'Width of the list' });
  const at = await divider.boundingBox();
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y, { steps: 4 });
  await page.mouse.up();
  const now = await divider.boundingBox();
  expect(Math.abs(now.x + now.width / 2 - (x - 60))).toBeLessThanOrEqual(2);
  await page.getByRole('button', { name: 'New email' }).click();
  const box = await composerOf(page).boundingBox();
  const view = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height);
});

test('the Calendar smaller: an event drawn with the pointer is where it was drawn', async ({ page, app, isMobile }) => {
  test.skip(isMobile, 'drawing is for a mouse');
  await page.goto(`${app.url}/calendar`);
  await pick(page, 'Smallest');
  await open(page).click();
  const lines = page.locator('.cal-column').first();
  const box = await lines.boundingBox();
  const hour = box.height / 24;
  const scroller = await page.locator('.cal-body').boundingBox();
  const from = Math.ceil((scroller.y + 40 - box.y) / hour);
  await page.mouse.move(box.x + 30, box.y + from * hour + 1);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + (from + 2) * hour, { steps: 5 });
  const drawn = await page.locator('.cal-draft').boundingBox();
  expect(Math.abs(drawn.y - (box.y + from * hour))).toBeLessThanOrEqual(3);
  expect(Math.abs(drawn.height - 2 * hour)).toBeLessThanOrEqual(4);
  await page.mouse.up();
});

test('the Library shows the size of the page', async ({ page, app }) => {
  await page.goto(`${app.url}/library`);
  await expect(page.locator('.lib-size .size-box')).toContainText('Size of Mail');
});

// Looked at with the eye that goes through the owner's lists (2026-12-27): nothing in the small box breaks or sticks out.
test('the Arrange box: each line stays on one line, and the frame of the chosen size stays between the lines, at every size', async ({ page, app, isMobile }) => {
  test.skip(isMobile, 'on a phone the menu is the bar along the bottom');
  await page.goto(app.url);
  await page.getByRole('button', { name: 'Arrange', exact: true }).click();
  const box = page.locator('.sidebar-arrange-bar');
  for (const n of [1, 2, 3, 4, 5]) {
    await box.locator(`.size-a-${n}`).click();
    const seen = await box.evaluate((node) => {
      const title = node.querySelector('.sidebar-arrange-title');
      const line = title.getBoundingClientRect();
      const sizes = [...node.querySelectorAll('.size-a')].map((b) => b.getBoundingClientRect());
      const lines = (el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size; };
      return { cut: title.scrollWidth > title.clientWidth, lines: [title, ...node.querySelectorAll('.sidebar-arrange-help span')].map(lines), out: Math.max(line.left - sizes[0].left, sizes.at(-1).right - line.right) };
    });
    expect(seen.cut, `size ${n}`).toBe(false);
    expect(seen.lines).toEqual([1, 1, 1, 1]);
    expect(seen.out).toBeLessThanOrEqual(0.5);
  }
});

test('the menu has its own size, at the top of Arrange: smaller gives the page room, larger keeps every name whole, and it stays', async ({ page, app, isMobile }) => {
  test.skip(isMobile, 'on a phone the menu is a bar at the foot');
  await page.goto(`${app.url}/notes`);
  const link = page.locator('.sidebar-link[data-section="Sovran Advisor"]');
  const width = async () => (await page.locator('.sidebar').boundingBox()).width;
  const height = async () => (await link.boundingBox()).height;
  const [w, h, logo] = [await width(), await height(), (await page.locator('.sidebar-brand-mark').boundingBox()).width];
  await page.getByRole('button', { name: 'Arrange', exact: true }).click();
  const sizes = page.getByRole('group', { name: 'Size of the menu' });
  await expect(sizes.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true');
  for (const [name, bigger] of [['Largest', true], ['Smallest', false]]) {
    await sizes.getByRole('button', { name, exact: true }).click();
    expect((await height()) > h).toBe(bigger);
    expect((await width()) > w).toBe(bigger);
    const cut = await page.locator('.sidebar').evaluate((n) => n.scrollWidth - n.clientWidth);
    expect(cut).toBeLessThanOrEqual(0);
    for (const a of await sizes.getByRole('button').all()) { const box = await a.boundingBox(); expect(box.x + box.width).toBeLessThanOrEqual(await width()); }
  }
  await page.getByRole('button', { name: 'Done' }).click();
  await page.reload();
  expect(await height()).toBeCloseTo(h * 0.8, 0);
  expect((await page.locator('.sidebar-brand-mark').boundingBox()).width).toBeCloseTo(logo, 0);
  expect(await page.locator('.screen').evaluate((n) => Number(getComputedStyle(n).zoom))).toBe(1); // the page keeps its own
});
