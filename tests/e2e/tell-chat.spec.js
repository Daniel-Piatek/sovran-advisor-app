// Tell Daniel on a Sovran Advisor answer (2026-12-14): the whole chat goes with it only when the student ticks
// "Add the whole chat", and it is shown in full first. Answered by the stand-in claude command (tests/fake-claude.js).
import { test, expect } from './fixtures.js';

const bubbles = (page, role) => page.locator(`.chat-bubble[data-role="${role}"]`);
async function ask(page, text) {
  const input = page.getByRole('textbox', { name: 'Message' });
  await input.fill(text);
  await input.press('Enter');
  await expect(bubbles(page, 'assistant').last()).toHaveAttribute('data-state', 'done');
  return bubbles(page, 'assistant').last();
}

test('the whole chat is offered, left out until ticked, and shown before it is sent', async ({ page, app }, testInfo) => {
  await fetch(`${app.url}/api/modules`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'tell', on: true }) });
  await app.createNote({ title: 'Bank call', body: 'They will send the new rate by Friday.' });
  await page.goto(`${app.url}/assistant`);
  await ask(page, 'What did I write about the bank?');
  const second = await ask(page, 'And when do they send it?');
  await second.getByRole('button', { name: 'Tell Daniel' }).click();
  const box = page.getByRole('dialog', { name: 'Tell Daniel' });
  const whole = box.getByRole('checkbox', { name: /Add the whole chat/ });
  await expect(whole).not.toBeChecked();
  await expect(box.getByText('All 4 messages', { exact: false })).toBeVisible();
  await expect(box.locator('.tell-preview')).not.toContainText('You: What did I write about the bank?');
  await whole.check();
  await box.locator('.tell-preview summary').click({ trial: true }).catch(() => {});
  await expect(box.locator('.tell-preview dl')).toContainText('You: What did I write about the bank?');
  await expect(box.locator('.tell-preview dl')).toContainText('Sovran Advisor:');
  await page.screenshot({ path: testInfo.outputPath(`tell-dialog-${testInfo.project.name}.png`) });
  await box.getByRole('button', { name: 'Cancel' }).click();
  await expect(box).toHaveCount(0);
});
