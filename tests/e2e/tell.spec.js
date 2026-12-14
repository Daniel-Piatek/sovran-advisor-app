// Tell Daniel (module tell, 2026-11-19; one tap since 2026-12-14): from a journal entry, from Help and from a Sovran Advisor
// answer: send it as it is or with a few words, leave a part out, add the whole chat, and see the "Got it" message. The app runs here with a stand-in for the Sovran cloud (tests/fake-group-cloud.js).

import { test, expect } from '@playwright/test';
import { startServer } from '../../server.js';
import { useGroup } from '../../group-feed.js';
import { libraryKey } from '../../sovran-library.js';
import { fakeGroupCloud } from '../fake-group-cloud.js';

const KEY = 'sovran_madeupmadeupmadeupmadeup';

async function start(testInfo) {
  const cloud = fakeGroupCloud({ students: { [KEY]: { id: 'client-aaaaaaaaaaaa', name: 'Maya' } } });
  const app = await startServer({ dataDir: testInfo.outputPath('data'), port: 0, readCaptures: false, writeTitles: false, readCalendarsEvery: 0, googleCalendarEvery: 0, googleCalendarSendEvery: 0, mailSyncEvery: 0, phoneDropEvery: 0 });
  useGroup({ fetch: cloud.fetcher, url: 'https://cloud.test/group-feed', keyOf: libraryKey, guideApp: false });
  await fetch(`${app.url}/api/library`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: KEY }) });
  return { app, cloud };
}

test('Tell Daniel from a journal entry: what goes with it is shown, a part can be left out, then sent', async ({ page }, testInfo) => {
  const { app, cloud } = await start(testInfo);
  try {
    const made = await (await fetch(`${app.url}/api/entries`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: '2026-11-17', title: 'By the lake', body: 'The Tyrant was loud today.' }) })).json();
    await page.goto(`${app.url}/journal/entries/${made.id}`);
    await page.getByRole('button', { name: 'Tell Daniel' }).click();
    const box = page.getByRole('dialog', { name: 'Tell Daniel' });
    await expect(box.getByRole('button', { name: 'Send to Daniel' })).toBeEnabled(); // nothing to pick first
    await box.getByLabel('Anything to add').fill('Is the Tyrant always this loud?');
    await expect(box.locator('.tell-preview')).toContainText('The Tyrant was loud today.');
    await expect(box.locator('.tell-preview')).toContainText(/\d+\.\d+\.\d+/); // the app's version
    await box.getByRole('button', { name: /^Leave out title/ }).click();
    await expect(box.locator('.tell-preview')).not.toContainText('By the lake');
    await box.getByRole('button', { name: 'Send to Daniel' }).click();
    await expect(box.getByRole('heading', { name: 'Sent to Daniel' })).toBeVisible();
    await expect(box).toContainText('Claude, who helps Daniel, is looking into it now');
    const sent = cloud.state.tells[0];
    expect(sent).toMatchObject({ kind: 'off', place: 'journal', why: 'Is the Tyrant always this loud?', context: { words: 'The Tyrant was loud today.' } });
    expect(sent.context.title).toBeUndefined();
    expect(sent.app_version).toMatch(/^\d+\.\d+\.\d+/);
  } finally { await app.close(); }
});

test('Tell Daniel from Help: one tap, no words needed; the "Got it" shows as an automatic reply', async ({ page }, testInfo) => {
  const { app, cloud } = await start(testInfo);
  try {
    await page.goto(`${app.url}/help`);
    await page.getByRole('button', { name: 'Tell Daniel about a problem or a question' }).click();
    const box = page.getByRole('dialog', { name: 'Tell Daniel' });
    await box.getByRole('button', { name: 'Send to Daniel' }).click();
    await expect(box.getByRole('heading', { name: 'Sent to Daniel' })).toBeVisible();
    expect(cloud.state.tells[0]).toMatchObject({ kind: 'off', place: 'app', why: '' });
    await box.getByRole('button', { name: 'Done' }).click();
    await page.reload();
    const card = page.locator('.told-daniel-report').first();
    await expect(card).toContainText('Automatic reply');
    await expect(card).toContainText('Got it, thank you.');
    await expect(card).not.toContainText('New reply');
    if (testInfo.project.name === 'desktop') await page.screenshot({ path: testInfo.outputPath('told-daniel-got-it.png'), fullPage: true });
  } finally { await app.close(); }
});
