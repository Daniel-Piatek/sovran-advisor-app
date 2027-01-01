// The steps of the Destiny Quest that are done with the rest of Sovran Central: a person from a step is in People and their
// talk in the calendar, the way there and back, one's own way, and My invitations up to somebody's yes. Made-up words.

import { test as base, expect } from '@playwright/test';
import { offeringApp } from '../offering-app.js';
import { madeUpPage } from '../fake-offering.js';
import { centralWords } from '../fake-central.js';

const test = base.extend({
  words: [true, { option: true }],
  app: async ({ words, page }, use, testInfo) => {
    const app = await offeringApp(testInfo.outputPath('data'), { open: 4, page: { ...madeUpPage, ...(words ? { central: { words: centralWords } } : {}) } });
    const send = (url, body, method = 'PUT') => fetch(app.url + url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    await send('/api/welcome', {}, 'POST');
    await fetch(`${app.url}/api/offering`);
    for (const accepted of [0, 1, 2, 3, 4]) await send('/api/offering/me', { accepted, told: true, money: 'y' }); // past the missions
    for (const n of [1, 2, 3, 4, 5]) await send(`/api/offering/steps/${n}/choice`, { text: `Made up ${n}` }, 'POST'); // the steps up to 6 are open
    app.central = (op, input = {}) => send('/api/offering/central', { op, ...input }, 'POST');
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await use(app);
    await app.close();
    expect(errors).toEqual([]);
  },
});

test('a person from a step is in People, and the page leads there and back', async ({ page, app }) => {
  await page.goto(`${app.url}/destiny-quest/step-6`);
  const part = page.locator('#sc');
  await expect(part).toContainText('Words 6.1');
  await part.locator('[data-sk="6|sentence"]').fill('people who begin again');
  await part.locator('[data-sk="6|name"]').fill('Ana');
  await part.getByRole('button', { name: 'Add', exact: true }).click();
  await part.getByRole('button', { name: 'Yes', exact: true }).click();
  await part.locator('[data-sk="6|name"]').fill('Ben');
  await part.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(part).toContainText('Ben');
  await part.getByRole('button', { name: 'Show me' }).click();
  await expect(page).toHaveURL(/\/people/);
  await expect(page.locator('#app')).toContainText('Ben');
  await page.getByRole('button', { name: '‹ Back to step 6' }).click();
  await expect(page).toHaveURL(/step-6$/);
  await expect(page.locator('#sc')).toContainText('Ben');
});

test('one’s own way closes the part, and it opens again', async ({ page, app }) => {
  await page.goto(`${app.url}/destiny-quest/step-5`);
  await page.locator('#sc').getByRole('button', { name: 'I’ll do this my own way' }).click();
  await expect(page.locator('#sc')).not.toContainText('Words 5.1');
  await page.reload();
  await page.locator('#sc').getByRole('button', { name: 'Open it again' }).click();
  await expect(page.locator('#sc')).toContainText('Words 5.1');
});

test('My invitations: somebody says yes, and their page in People has the welcome and the meetings', async ({ page, app }) => {
  const id = (await app.central('person', { name: 'Ben', how: 'From work', from: 13, kind: 'knows' })).last;
  await app.central('keep', { step: 33, values: { started: true } });
  await page.goto(`${app.url}/people`);
  await page.getByRole('link', { name: /Words i\.38/ }).click(); // My invitations
  await expect(page).toHaveURL(/invitations$/);
  await page.locator('.sc-page').getByText('Ben').first().click();
  await page.getByRole('button', { name: /Words i\.8/ }).click(); // they said yes
  await page.getByRole('button', { name: 'Keep this' }).click();
  await page.goto(`${app.url}/people/${id}`);
  await expect(page.locator('.sc-client')).toContainText('Words i.61');
});

test.describe('without the cloud’s words', () => {
  test.use({ words: false });
  test('nothing of it shows', async ({ page, app }) => {
      await page.goto(`${app.url}/destiny-quest/step-5`);
    await expect(page.locator('#of-choice')).toBeVisible();
    await expect(page.locator('#sc')).toHaveCount(0);
  });
});
