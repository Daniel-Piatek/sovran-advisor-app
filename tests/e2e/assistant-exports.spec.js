import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../server.js';

const codex = [process.execPath, fileURLToPath(new URL('../fake-codex.js', import.meta.url))];

test('the Advisor exports to the browser or to the opted-in computer', async ({ page }, info) => {
  const dataDir = info.outputPath('data');
  const downloads = info.outputPath('computer-downloads');
  fs.mkdirSync(downloads, { recursive: true });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const app = await startServer({
    port: 0, dataDir, downloadsDirectory: () => downloads, codexCommand: codex,
    readCaptures: false, writeTitles: false, readCalendarsEvery: 0, mailSyncEvery: 0,
    googleCalendarEvery: 0, googleCalendarSendEvery: 0, phoneDropEvery: 0,
  });
  try {
    const response = await page.request.put(app.url + '/api/assistant/ai', { data: { provider: 'codex' } });
    expect(response.ok()).toBe(true);
    await page.goto(app.url + '/assistant');
    const ask = async (text) => {
      await page.getByRole('textbox', { name: 'Message' }).fill(text);
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      const last = page.locator('.chat-bubble[data-role="assistant"]').last();
      await expect(last).toHaveAttribute('data-state', 'done');
      return last;
    };

    let reply = await ask('Export sample as md to Downloads');
    const link = reply.getByRole('link', { name: 'Download Work map.md' });
    await expect(link).toBeVisible();
    await expect(reply).toContainText('opt-in setting');
    expect(fs.readdirSync(downloads)).toEqual([]);
    const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
    expect(download.suggestedFilename()).toBe('Work map.md');
    expect(fs.readFileSync(await download.path(), 'utf8')).toContain('# Work map');
    const chat = page.url();

    await page.goto(app.url + '/settings');
    await page.getByRole('button', { name: 'Sovran Advisor downloads', exact: true }).click();
    const setting = page.getByRole('checkbox', { name: 'Save directly to Downloads when I ask' });
    await expect(setting).toBeEnabled();
    await setting.check();
    await expect(page.getByRole('region', { name: 'Sovran Advisor downloads' })).toContainText('Direct saves go to Downloads');
    await expect.poll(async () => (await (await page.request.get(app.url + '/api/assistant/downloads')).json()).enabled).toBe(true);
    await page.goto(chat);
    reply = await ask('Export sample as txt');
    await expect(reply.getByRole('link', { name: 'Download Work map.txt' })).toBeVisible();
    expect(fs.readdirSync(downloads)).toEqual([]);

    fs.writeFileSync(path.join(downloads, 'Work map.pdf'), 'existing');
    reply = await ask('Export sample as pdf to Downloads');
    await expect(reply).toContainText('Saved to Downloads on');
    await expect(reply).toContainText('Work map (2).pdf');
    expect(fs.readFileSync(path.join(downloads, 'Work map.pdf'), 'utf8')).toBe('existing');
    const bytes = fs.readFileSync(path.join(downloads, 'Work map (2).pdf'));
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    const [pdfDownload] = await Promise.all([
      page.waitForEvent('download'), reply.getByRole('link', { name: 'Download Work map.pdf' }).click(),
    ]);
    expect(fs.readFileSync(await pdfDownload.path())).toEqual(bytes);

    await page.reload();
    await expect(page.getByRole('link', { name: 'Download Work map.pdf' })).toBeVisible();
    // A reply from before the update linked to the file's absolute path.
    const chatId = new URL(chat).pathname.split('/').at(-1);
    const db = new DatabaseSync(path.join(dataDir, 'app.db'));
    const record = db.prepare("SELECT id FROM chat_messages WHERE conversation_id = ? AND role = 'assistant' ORDER BY rowid DESC LIMIT 1").get(chatId);
    const legacy = path.join(dataDir, 'assistant', chatId, 'older export.txt');
    fs.writeFileSync(legacy, 'An already-created file');
    db.prepare('UPDATE chat_messages SET text = ?, steps = ? WHERE id = ?').run(
      '[Open the older export](<' + legacy + '>)',
      JSON.stringify([{ id: 'legacy-write', tool: 'Write', state: 'done', file: 'older export.txt' }]),
      record.id,
    );
    db.close();
    await page.reload();
    const [olderDownload] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('link', { name: 'Open the older export' }).click(),
    ]);
    expect(olderDownload.suggestedFilename()).toBe('older export.txt');
    expect(fs.readFileSync(await olderDownload.path(), 'utf8')).toBe('An already-created file');
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
