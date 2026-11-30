// Backups and moving (myICOR advanced/everywhere 3 and 11, the Sovran Central way): off in a new install. Its old phone
// Capture page (/quick) was taken out on 2026-11-30 (the owner's choice): go Sovran does that now.
import fs from 'node:fs';
import { test, expect } from './fixtures.js';

const switchOn = async (page, app) => {
  await page.goto(`${app.url}/settings`);
  await expect(page.getByRole('heading', { name: 'Backups and moving' })).toHaveCount(0);
  await page.locator('[data-module="everywhere"]').getByRole('button', { name: 'On' }).click();
  await expect(page.getByRole('heading', { name: 'Backups and moving' })).toBeVisible();
};

test('switch it on: the daily backups show, each checked, and Check them now checks them again', async ({ page, app }) => {
  await switchOn(page, app);
  const part = page.getByRole('region', { name: 'Backups and moving' });
  await expect(part.locator('.backup-row')).toHaveCount(1);
  await expect(part.locator('.backup-row')).toContainText('complete');
  await expect(part.locator('.backup-row')).toContainText('the same as the app');
  await part.getByRole('button', { name: 'Check them now' }).click();
  await expect(part.getByRole('status').filter({ hasText: 'All 1 copy is complete.' })).toBeVisible();
  await expect(part).not.toContainText('Capture');
});

test('make a moving file, bring it in: it shows what it holds and waits for your yes', async ({ page, app }, testInfo) => {
  await app.createNote({ title: 'Packed for the move' });
  await switchOn(page, app);
  const part = page.getByRole('region', { name: 'Backups and moving' });
  const [download] = await Promise.all([page.waitForEvent('download'), part.getByRole('link', { name: 'Make a moving file' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^sovran-advisor-move-\d{4}-\d{2}-\d{2}\.tar\.gz$/);
  const file = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(file);
  expect(fs.statSync(file).size).toBeGreaterThan(1000);
  await part.locator('input[type=file]').setInputFiles(file);
  const waiting = part.getByRole('group', { name: 'The moving file' });
  await expect(waiting).toContainText('It holds 1 note');
  await expect(waiting.getByRole('button', { name: 'Replace everything here with it' })).toBeVisible();
  await waiting.getByRole('button', { name: 'Put it away' }).click();
  await expect(part.getByRole('status').filter({ hasText: 'Put away. Nothing was changed.' })).toBeVisible();
  await expect(waiting).toHaveCount(0);
});
