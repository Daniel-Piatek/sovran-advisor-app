// Replies on Tell Daniel (2026-11-24): Daniel's reply shows at the top of Help (the sidebar line, with a red number for a
// new reply; from the alert too), and the student answers him there. The app runs here with a stand-in for the Sovran cloud (tests/fake-group-cloud.js).

import { test, expect } from '@playwright/test';
import { startServer } from '../../server.js';
import { useGroup } from '../../group-feed.js';
import { libraryKey } from '../../sovran-library.js';
import { fakeGroupCloud } from '../fake-group-cloud.js';

const KEY = 'sovran_madeupmadeupmadeupmadeup';

test('What you told Daniel: his reply, read and answered', async ({ page }, testInfo) => {
  const cloud = fakeGroupCloud({ students: { [KEY]: { id: 'client-aaaaaaaaaaaa', name: 'Maya' } } });
  const app = await startServer({ dataDir: testInfo.outputPath('data'), port: 0, readCaptures: false, writeTitles: false, readCalendarsEvery: 0, googleCalendarEvery: 0, googleCalendarSendEvery: 0, mailSyncEvery: 0, phoneDropEvery: 0 });
  useGroup({ fetch: cloud.fetcher, url: 'https://cloud.test/group-feed', keyOf: libraryKey, guideApp: false });
  await fetch(`${app.url}/api/library`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: KEY }) });
  try {
    await page.goto(`${app.url}/help`);
    await page.getByRole('button', { name: 'Tell Daniel about a problem or a question' }).click();
    const box = page.getByRole('dialog', { name: 'Tell Daniel' });
    await box.getByLabel('Anything to add').fill('Tell Daniel didn’t work for me this morning.');
    await box.getByRole('button', { name: 'Send to Daniel' }).click();
    await expect(box.getByText(/You’ll hear back as an alert, and on Help in your sidebar/)).toBeVisible();
    await box.getByRole('button', { name: 'Done' }).click();
    const report = cloud.state.tells[0];
    report.messages.push({ id: 900, from_daniel: true, body: 'Thanks for telling me. Your key is in now: please try once more.', created_at: new Date().toISOString(), read_at: null });

    // On a computer, the sidebar's Help line shows the red number (on a phone, Help is under More)
    const phone = testInfo.project.name === 'phone';
    const help = page.locator('#sidebar .sidebar-link[data-section="Help"]');
    if (phone) await page.reload();
    else {
      await page.evaluate(async () => (await import('/shell.js')).refreshHelpCount());
      await expect(help.locator('.sidebar-count')).toHaveText('1'); // one new reply
      await help.click();
      await expect(page).toHaveURL(/\/help$/);
    }
    const card = page.locator(`[data-report="${report.id}"]`);
    await expect(card).toContainText('Tell Daniel didn’t work for me this morning.');
    await expect(card).toContainText('Your key is in now');
    await expect(card.getByText('New reply')).toBeVisible();
    await expect.poll(() => report.messages.find((m) => m.id === 900).read_at).toBeTruthy();
    if (!phone) await expect(help.locator('.sidebar-count')).toBeHidden(); // read: the number goes
    await card.getByLabel(/Your answer to Daniel/).fill('It worked, thank you!');
    await card.getByRole('button', { name: 'Send to Daniel' }).click();
    await expect(card.locator('.tell-message')).toHaveCount(3); // the automatic "Got it", his reply, your answer
    expect(report.messages.at(-1)).toMatchObject({ from_daniel: false, body: 'It worked, thank you!' });

    await page.goto(`${app.url}/told-daniel#report-${report.id}`); // the first address leads to Help
    await expect(page).toHaveURL(new RegExp(`/help#report-${report.id}$`));
    await expect(page.locator(`[data-report="${report.id}"] .tell-reply-box`)).toBeFocused();
  } finally { await app.close(); }
});
