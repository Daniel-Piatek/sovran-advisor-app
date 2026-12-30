// The Check button under Settings › Sovran Advisor’s AI: one plain result, and for a problem every step to fix it.
// The claude command is a stand-in (tests/fake-claude.js); a test sets its sign-in in the data folder.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures.js';

const part = (page) => page.getByRole('region', { name: 'Which AI' });

test('Check says the assistant works', async ({ page, app }) => {
  await page.goto(`${app.url}/settings`);
  await part(page).getByRole('button', { name: 'Check', exact: true }).click();
  await expect(part(page).locator('.ai-check-result')).toHaveAttribute('data-result', 'working');
  await expect(part(page).locator('.ai-check-title')).toHaveText('✓ Sovran Advisor works. Claude Code is installed, signed in (Claude Pro plan) and answered.');
  await expect(part(page).getByRole('button', { name: 'Check again' })).toBeVisible();
});

test('not signed in: every step, the line to type, then Check again works', async ({ page, app }) => {
  const auth = path.join(app.dataDir, 'fake-claude-auth.json');
  fs.writeFileSync(auth, JSON.stringify({ loggedIn: false, authMethod: 'none' }));
  await page.goto(`${app.url}/settings`);
  await part(page).getByRole('button', { name: 'Check', exact: true }).click();
  const result = part(page).locator('.ai-check-result');
  await expect(result).toHaveAttribute('data-result', 'signed_out');
  await expect(result.locator('.ai-check-title')).toHaveText('Claude Code isn’t signed in to your Claude account.');
  // First a fresh start: an app left running from before a log-out can't see the sign-in (2026-11-17).
  await expect(result.locator('.ai-check-steps > li').first()).toContainText('Restart Sovran Central first');
  await expect(result.locator('.ai-check-steps > li').first()).toContainText('Sovran Central icon in your Dock');
  await expect(result).toContainText('Open Terminal');
  await expect(result).toContainText('Finder');
  await expect(result).toContainText('Authorize');
  await expect(result).toContainText('Login successful');
  await expect(result.locator('.ai-check-line code')).toHaveText('claude auth login');
  await part(page).screenshot({ path: test.info().outputPath('signed-out.png') });

  fs.rmSync(auth);
  await part(page).getByRole('button', { name: 'Check again' }).click();
  await expect(result).toHaveAttribute('data-result', 'working');
});

// Sign in again from Settings (2026-12-30): one button, the browser page, and Check again by itself.
test('not signed in: Sign in to Claude, Authorize in the browser, and it checks again by itself', async ({ page, app }) => {
  fs.writeFileSync(path.join(app.dataDir, 'fake-claude-auth.json'), JSON.stringify({ loggedIn: false, authMethod: 'none' }));
  await page.goto(`${app.url}/settings`);
  await part(page).getByRole('button', { name: 'Check', exact: true }).click();
  const result = part(page).locator('.ai-check-result');
  await expect(result).toHaveAttribute('data-result', 'signed_out');
  await expect(result).toContainText('Nothing is wrong with Sovran Central');
  // The Terminal way is folded away below the button.
  await expect(result.locator('.ai-check-byhand')).not.toHaveAttribute('open', '');
  await expect(result.getByText('Open Terminal')).toBeHidden();
  await result.getByRole('button', { name: 'Sign in to Claude' }).click();
  await expect(result).toContainText('Waiting for you in your web browser');
  await expect(result).toContainText('press Authorize');
  await expect(result.getByRole('link', { name: 'open the Claude page here' })).toHaveAttribute('href', 'https://claude.ai/oauth/authorize?fake=1');
  await expect(result.getByRole('textbox', { name: 'Code from the Claude page' })).toBeVisible();
  await part(page).screenshot({ path: test.info().outputPath('signin-waiting.png') });
  fs.writeFileSync(path.join(app.dataDir, 'fake-claude-authorize'), '');
  await expect(result).toHaveAttribute('data-result', 'working', { timeout: 15_000 });
  await part(page).screenshot({ path: test.info().outputPath('signin-done.png') });
});

test('not signed in: the code from the Claude page, pasted here, signs in', async ({ page, app }) => {
  fs.writeFileSync(path.join(app.dataDir, 'fake-claude-auth.json'), JSON.stringify({ loggedIn: false, authMethod: 'none' }));
  await page.goto(`${app.url}/settings`);
  await part(page).getByRole('button', { name: 'Check', exact: true }).click();
  const result = part(page).locator('.ai-check-result');
  await result.getByRole('button', { name: 'Sign in to Claude' }).click();
  await result.getByRole('textbox', { name: 'Code from the Claude page' }).fill('good-code');
  await result.getByRole('button', { name: 'Send code' }).click();
  await expect(result).toHaveAttribute('data-result', 'working', { timeout: 15_000 });
});

test('ChatGPT not signed in: Sign in to ChatGPT, Continue in the browser, and it checks again by itself', async ({ page, app }) => {
  fs.writeFileSync(path.join(app.dataDir, 'fake-codex-auth.json'), JSON.stringify({ loggedIn: false }));
  await page.goto(`${app.url}/settings`);
  await part(page).getByRole('button', { name: 'ChatGPT' }).click();
  await part(page).getByRole('button', { name: 'Check', exact: true }).click();
  const result = part(page).locator('.ai-check-result');
  await expect(result).toHaveAttribute('data-result', 'signed_out');
  await result.getByRole('button', { name: 'Sign in to ChatGPT' }).click();
  await expect(result).toContainText('Signed in to Codex');
  await expect(result.getByRole('link', { name: 'open the ChatGPT page here' })).toHaveAttribute('href', 'https://auth.openai.com/oauth/authorize?fake=1');
  await expect(result.getByRole('textbox')).toHaveCount(0);
  await part(page).screenshot({ path: test.info().outputPath('chatgpt-signin-waiting.png') });
  fs.writeFileSync(path.join(app.dataDir, 'fake-codex-authorize'), '');
  await expect(result).toHaveAttribute('data-result', 'working', { timeout: 15_000 });
});

test('a Free plan: upgrade, then sign in again', async ({ page, app }) => {
  fs.writeFileSync(path.join(app.dataDir, 'fake-claude-auth.json'), JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'free' }));
  await page.goto(`${app.url}/settings`);
  await part(page).getByRole('button', { name: 'Check', exact: true }).click();
  const result = part(page).locator('.ai-check-result');
  await expect(result).toHaveAttribute('data-result', 'free');
  await expect(result.getByRole('link', { name: 'Open Claude’s plans page' })).toHaveAttribute('href', 'https://claude.com/pricing');
  await expect(result).toContainText('Authorize');
});

test('ChatGPT not signed in: every step for Codex, with the line to type and the one-time code way', async ({ page, app }) => {
  fs.writeFileSync(path.join(app.dataDir, 'fake-codex-auth.json'), JSON.stringify({ loggedIn: false }));
  await page.goto(`${app.url}/settings`);
  await part(page).getByRole('button', { name: 'ChatGPT' }).click();
  await part(page).getByRole('button', { name: 'Check', exact: true }).click();
  const result = part(page).locator('.ai-check-result');
  await expect(result).toHaveAttribute('data-result', 'signed_out');
  await expect(result.locator('.ai-check-title')).toHaveText('Codex isn’t signed in to your ChatGPT account.');
  await expect(result).toContainText('Open Terminal');
  await expect(result).toContainText('Signed in to Codex');
  await expect(result).toContainText('Successfully logged in');
  await expect(result.locator('.ai-check-line code').first()).toHaveText(/ login$/);
  await expect(result.locator('.ai-check-line code').nth(1)).toHaveText(/ login --device-auth$/);
  await part(page).screenshot({ path: test.info().outputPath('chatgpt-signed-out.png') });

  fs.rmSync(path.join(app.dataDir, 'fake-codex-auth.json'));
  await part(page).getByRole('button', { name: 'Check again' }).click();
  await expect(result).toHaveAttribute('data-result', 'working');
});

test('ChatGPT not found on a Mac: the ChatGPT app first, then Codex on its own', async ({ page, app }) => {
  await page.route('**/api/assistant/check', (route) => route.fulfill({ json: { provider: 'codex', program: 'Codex', platform: 'darwin', command: 'codex', plan: '', result: 'missing', detail: '' } }));
  await page.goto(`${app.url}/settings`);
  await part(page).getByRole('button', { name: 'Check', exact: true }).click();
  const result = part(page).locator('.ai-check-result');
  await expect(result).toHaveAttribute('data-result', 'missing');
  await expect(result.getByRole('link', { name: 'Open the ChatGPT download' })).toHaveAttribute('href', 'https://openai.com/chatgpt/download/');
  await expect(result).toContainText('Restart the app');
  await expect(result.locator('.ai-check-line code')).toHaveText('npm install -g @openai/codex');
  await part(page).screenshot({ path: test.info().outputPath('chatgpt-missing.png') });
});
