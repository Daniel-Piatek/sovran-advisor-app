import { test, expect } from './fixtures.js';

// The browser tab always says "Sovran Central" (2027-01-01, the owner's wish); pages keep their own name for the code.
test('the tab says Sovran Central on every page', async ({ page, app }) => {
  const tab = () => page.evaluate(() => document.querySelector('title').textContent);
  for (const where of ['/', '/journal', '/calendar', '/settings', '/assistant']) {
    await page.goto(app.url + where);
    await page.waitForTimeout(300);
    expect(await tab(), where).toBe('Sovran Central');
  }
  expect(await page.evaluate(() => document.title)).not.toBe('Sovran Central');
});
