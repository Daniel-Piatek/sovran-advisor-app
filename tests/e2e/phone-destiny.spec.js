// The Destiny Quest on go Sovran (phone/destiny.js): Your Quests, the Destiny Quest, a step and My Offering, read from the
// sealed copy the student's computer puts on the drop box's shelf (offering.js offeringShelf). The folder is served as it
// is and the drop box is stood in for. Nothing is chosen on the phone; a message of Daniel's opened there goes back sealed.

import { test, expect, devices } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { seal, unseal, randomB64 } from '../../phone/seal.js';
import { fakeGroupCloud } from '../fake-group-cloud.js';

const folder = fileURLToPath(new URL('../../phone/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const DROP = 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/phone-drop';
const GROUP = 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/group-feed';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const READ = 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/go-sovran-read';
const IPHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' };
const { defaultBrowserType: _, ...ANDROID } = devices['Pixel 7'];

// A made-up copy, in the shape offeringShelf gives: two stages, the first open, two steps decided.
export const DESTINY = {
  open: 1, decided: 2, total: 5, next: 3, stage_title: 'Find it', waits: [], card: [['Who it’s for', [3]], ['What it’s based on', [1]]],
  stages: [{ title: 'Find it', target: 'January 17', from: 1, to: 3, open: true }, { title: 'Shape it', target: 'January 31', from: 4, to: 5, open: false }],
  steps: [
    { n: 1, name: 'What is enough', film: { playback_id: 'madeup', token: 'madeup', thumb: null, duration: 600 }, teach: ['Enough is a number you can stand on.'], no_charts: false,
      reading: { more: 'Steady, shared work.', less: 'Chasing a bigger number.', needs: 'A number you can say aloud.', watch: 'Waiting for it to feel safe.', try: 'Say it to one person.', parts: [{ question: 'How does money reach me?', short: 'Steadily.', full: 'It comes in steadily when the work is shared.' }, { question: 'How do I work?', short: 'To the end.', full: 'You like to finish things.' }] },
      choice: { text: '500 a month', whole: '500 a month', left_out: false, at: '2026-12-30T09:00:00.000Z', sent: true } },
    { n: 2, name: 'Start simple', turn: { where: 'You said what is enough.', do: ['Ask what in you wants it big.', 'Tick the box for __this one time__.'], note: 'You can change it.', stop: 'A voice may say it is too small.' }, no_charts: true,
      choice: { text: '', whole: '', left_out: true, at: '2026-12-31T09:00:00.000Z', sent: false } },
    { n: 3, name: 'Who it’s for', film: { playback_id: 'madeup3', token: 'madeup', thumb: null, duration: 300 }, turn: { where: 'Now the person.', do: ['Think of one person.'], note: '', stop: '' }, no_charts: false },
    { n: 4, name: 'How we do it' }, { n: 5, name: 'Its name' },
  ],
  messages: [{ id: 9, step: 1, from_daniel: true, body: 'Good start.', at: '2027-01-01T10:00:00Z', read_at: null }, { id: 10, step: 1, from_daniel: false, body: 'Thank you.', at: '2027-01-01T11:00:00Z', read_at: null }],
};

let server;
let origin;
test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://x').pathname.replace(/\/$/, '/index.html');
    const file = path.join(folder, path.normalize(name));
    if (!file.startsWith(folder) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
test.afterAll(() => server.close());

export async function phone(browser, testInfo, { shelf = { destiny: DESTINY }, at = origin, scheme = 'light', cloud = null } = {}) {
  const link = { box: randomB64(16), drop: randomB64(32), key: randomB64(32) };
  const context = await browser.newContext({ ...(testInfo.project.name === 'phone' ? ANDROID : IPHONE), colorScheme: scheme });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => { if (msg.type() === 'error' && !/Failed to load resource/.test(msg.text())) errors.push(msg.text()); });
  const dropped = [];
  const shelves = [];
  let stamp = 0;
  for (const [name, words] of Object.entries(shelf)) shelves.push({ name, updated_at: `2027-01-01T00:00:${String(++stamp).padStart(2, '0')}+00:00`, sealed: await seal(link.key, { at: new Date().toISOString(), ...words }) });
  await page.route(READ, (route) => route.fulfill({ status: 403, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"error":"closed"}' }));
  await page.route(/mux\.com|jsdelivr/, (route) => route.abort());
  await page.route(DROP, async (route) => {
    const msg = JSON.parse(route.request().postData());
    const reply = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
    if (msg.action === 'shelf') return reply(200, { shelf: shelves.map((it) => ({ name: it.name, updated_at: it.updated_at, ...(msg.have?.[it.name] === it.updated_at ? {} : { sealed: it.sealed }) })) });
    if (msg.action === 'drop') { dropped.push(await unseal(link.key, msg.sealed)); return reply(200, { kept: true }); }
    return reply(400, { error: `Unknown action: ${msg.action}` });
  });
  if (cloud) await context.route(`${GROUP}**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const answer = await cloud.fetcher(req.url(), { method: req.method(), headers: { authorization: req.headers().authorization }, body: req.postData() });
    return route.fulfill({ status: answer.status, headers: { ...CORS, 'content-type': 'application/json' }, body: await answer.text() });
  });
  await context.addInitScript(() => { try { localStorage.setItem('sovran.phone.setup-seen', '1'); sessionStorage.setItem('sovran.phone.splash-seen', '1'); } catch { /* not yet */ } });
  await page.goto(`${at}/#v1.${link.box}.${link.drop}.${link.key}`);
  return { page, context, dropped, errors };
}

test('a phone without the Destiny Quest keeps its first screen as it was', async ({ browser }, testInfo) => {
  const { page, errors, context } = await phone(browser, testInfo, { shelf: {} });
  await expect(page.locator('#choose')).toBeVisible();
  await expect(page.locator('#quest-tile')).toBeHidden();
  expect(errors).toEqual([]);
  await context.close();
});

test('Quests opens Your Quests, then the Destiny Quest says where you are and leads to the next step', async ({ browser }, testInfo) => {
  const { page, errors, context } = await phone(browser, testInfo);
  const tile = page.locator('#quest-tile');
  await expect(tile).toBeVisible();
  await expect(tile).toContainText('Quests');
  await expect(tile).toContainText('1 new message from Daniel');
  await tile.click();
  await expect(page.getByRole('heading', { name: 'Your Quests' })).toBeVisible();
  const box = page.getByRole('button', { name: /Destiny Quest/ });
  await expect(box).toContainText('2 of 5 steps decided');
  await expect(box).toContainText('1 new message from Daniel');
  await expect(page.getByRole('button', { name: /Sovran Quest/ })).toHaveCount(0); // this phone has no Sovran Quest
  await box.click();
  await expect(page.locator('.dq-eye')).toHaveText('STAGE 1 OF 2 · FIND IT');
  await expect(page.getByText('2 of 5 steps decided')).toBeVisible();
  await expect(page.getByText('Finish this stage by January 17')).toBeVisible();
  await expect(page.locator('.dq-next')).toContainText('3 · Who it’s for');
  await expect(page.locator('.dq-next')).toContainText('Film not watched yet');
  await expect(page.locator('.dq-st')).toHaveCount(3); // the open stage's steps; the later stage stays closed
  await expect(page.locator('.dq-stage.is-later')).toContainText('Not open yet');
  // A step of a stage that is not open can't be opened.
  await expect(page.getByRole('button', { name: /How we do it/ })).toHaveCount(0);
  await page.locator('.dq-next').click();
  await expect(page.locator('.dq-eye')).toHaveText('FIND IT · STEP 3 OF 5');
  await expect(page.getByRole('heading', { name: 'Who it’s for' })).toBeVisible();
  await expect(page.getByText('No choice yet')).toBeVisible();
  await expect(page.getByText('You make your choice on your computer.')).toBeVisible();
  await expect(page.getByText('Think of one person.')).toBeVisible(); // Your Turn stands open while nothing is decided
  await page.getByRole('button', { name: '‹ Destiny Quest' }).click();
  await expect(page.locator('.dq-next')).toBeVisible();
  await page.getByRole('button', { name: '‹ Your Quests' }).click();
  await expect(page.getByRole('heading', { name: 'Your Quests' })).toBeVisible();
  await page.getByRole('button', { name: '‹ Home' }).click();
  await expect(page.locator('#choose')).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test('a decided step shows the choice to read, what the charts say, and Daniel’s message, which is then read', async ({ browser }, testInfo) => {
  const { page, errors, dropped, context } = await phone(browser, testInfo);
  await page.locator('#quest-tile').click();
  await page.getByRole('button', { name: /Destiny Quest/ }).click();
  await page.getByRole('button', { name: /^Step 1,/ }).click();
  await expect(page.locator('.dq-choice')).toContainText('500 a month');
  await expect(page.locator('.dq-choice')).toContainText('Sent to Daniel');
  await expect(page.getByText('To change it, open this step on your computer.')).toBeVisible();
  await expect(page.locator('#dq textarea, #dq input')).toHaveCount(0); // nothing is written in the Destiny Quest on the phone
  await expect(page.getByText('Enough is a number you can stand on.')).toBeHidden(); // decided: the bars are closed
  await page.getByRole('button', { name: /WHAT YOUR CHARTS SAY/ }).click();
  await expect(page.getByText('Steady, shared work.')).toBeVisible();
  await expect(page.getByText('Say it to one person.')).toBeVisible();
  const daniel = page.getByRole('button', { name: /DANIEL/ });
  await expect(daniel).toContainText('1 NEW MESSAGE');
  await daniel.click();
  await expect(page.getByText('Good start.')).toBeVisible();
  await expect(page.getByText('To answer, open this step on your computer.')).toBeVisible();
  await expect(page.getByRole('button', { name: /DANIEL/ })).not.toContainText('NEW');
  await expect.poll(() => dropped.filter((n) => n.kind === 'offer_seen').map((n) => n.step)).toEqual([1]);
  // The step that was left out says so.
  await page.getByRole('button', { name: '‹ Destiny Quest' }).click();
  await expect(page.locator('.dq-dot')).toHaveCount(0);
  await page.getByRole('button', { name: /^Step 2,/ }).click();
  await expect(page.locator('.dq-choice')).toContainText('Left out: not for me.');
  expect(errors).toEqual([]);
  await context.close();
});

test('My Offering shows what is decided, and says what is still open', async ({ browser }, testInfo) => {
  const { page, errors, context } = await phone(browser, testInfo);
  await page.locator('#quest-tile').click();
  await page.getByRole('button', { name: /Destiny Quest/ }).click();
  await page.getByRole('button', { name: /My Offering/ }).click();
  await expect(page.getByRole('heading', { name: 'My Offering' })).toBeVisible();
  await expect(page.getByText(/As it stood on your computer today at/)).toBeVisible();
  await expect(page.getByText('Not decided yet (step 3)')).toBeVisible();
  await expect(page.locator('.dq-line').filter({ hasText: '1 · WHAT IS ENOUGH' })).toContainText('500 a month');
  await expect(page.locator('.dq-line').filter({ hasText: 'START SIMPLE' })).toHaveCount(0); // left out: not part of the offering
  expect(errors).toEqual([]);
  await context.close();
});

test('with both Quests, the Destiny Quest stands above the Sovran Quest (the owner, 1 Jan 2027: "Put this one on top")', async ({ browser }, testInfo) => {
  // The Sovran Quest reads its weeks with the phone's own Group Circle key, as in phone-quest.spec.js.
  const phoneKey = `phone_${randomB64(32)}`;
  const cloud = fakeGroupCloud({ students: { sovran_madeupmadeupmadeupmadeup: { id: 'client-aaaaaaaaaaaa', name: 'Maya', group: 'SQ01' } },
    questWeeks: [{ number: 2, title: 'Meeting the Tyrant', call_on: '2026-11-23', homework: [{ text: 'Walk twenty minutes a day.', where: 'elsewhere' }], transcript: '' }] });
  cloud.state.phones.set(crypto.createHash('sha256').update(phoneKey).digest('hex'), 'client-aaaaaaaaaaaa');
  const { page, errors, context } = await phone(browser, testInfo, { shelf: { group: { group: { key: phoneKey, url: GROUP } }, quest: { marks: [] }, destiny: DESTINY }, cloud });
  await expect(page.locator('#quest-name')).toHaveText('Quests');
  await page.locator('#quest-tile').click();
  await expect(page.locator('.dq-box b')).toHaveText(['Destiny Quest', 'Sovran Quest']);
  await page.getByRole('button', { name: /Sovran Quest/ }).click();
  await expect(page.locator('#qn')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Your Quests' })).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});
