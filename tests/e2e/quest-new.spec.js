// The Sovran Quest on the computer (public/quest-new.js, 2026-11-28; everyone's only Quest since 29 Nov 2026):
// a week's three tabs (Lessons, Every day, This week), a lesson with its chapters, Group Calls, and a call's transcript
// folded shut, searchable, where selected words can be highlighted and saved to the Inbox. The weeks come from a
// stand-in (useQuest), as the group's cloud shelf would give them.

import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { startServer } from '../../server.js';
import { useQuest } from '../../quest.js';

const two = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
// The week began two days ago: today is its third day, and its last two are still to come.
const START = dayOf(plus(-2));
const CALL = { weekday: plus(3).getDay(), time: '18:00', tz: 'Europe/Athens', meet_url: 'https://meet.example/sample-quest-call' };
const TRANSCRIPT = ['## 41:05', '**Daniel Piatek:** So this week I want you to notice the Tyrant. Not to fight it.', '## 41:40', '**A student:** Mine came out at work on Tuesday.'].join('\n');
const WEEKS = [
  { group: 'SQ01', number: 0, title: 'Beginning the Quest', call_on: dayOf(plus(-16)), call: CALL, summary: 'We began.', homework: [], films: [], practices: [], transcript: '' },
  {
    group: 'SQ01', number: 1, title: 'Meeting the Tyrant', call_on: START, call: CALL, summary: 'We met the *Tyrant*.', replay_url: 'https://drive.google.com/x', transcript: TRANSCRIPT,
    films: [{ id: 'f1', title: 'Center of the Head', duration: 180, chapters: [{ at: 0, title: 'Start' }] },
      { id: 'f2', title: 'Anchoring', duration: 600, chapters: [{ at: 0, title: 'Finding your anchor' }, { at: 65, title: 'Coming back to it' }] }],
    practices: [{ id: 'p1', name: 'STOP Training', how: 'Anchor, Throne, Breathe.\nKeep returning to your Anchor.', per_day: 3, picture: 'stop', colour: '#C71F42', how_film: { id: 'h1', title: 'STOP Training with Daniel', duration: 300 } }],
    homework: [{ text: 'Write about one moment the Tyrant showed up.', where: 'journal', picture: 'tyrant' }, { text: 'Walk twenty minutes.', where: 'elsewhere', how: 'No phone.\nJust walk.', how_film: { id: 'h2', title: 'Walking with Daniel', duration: 240 } }],
  },
];

test.describe('the new Quest on the computer', () => {
  let app;
  test.beforeEach(async ({}, testInfo) => {
    app = await startServer({ dataDir: testInfo.outputPath('data'), port: 0, readCaptures: false, writeTitles: false, readCalendarsEvery: 0, googleCalendarEvery: 0, googleCalendarSendEvery: 0, mailSyncEvery: 0, phoneDropEvery: 0 });
    useQuest({ weeks: async () => WEEKS, guide: false });
  });
  test.afterEach(async () => { await app.close(); });
  const errorsOf = (page) => { const errors = []; page.on('pageerror', (err) => errors.push(err.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); return errors; };

  test('is the only Quest: /quest opens it for everyone, with no way back to the old one, and a week has its three tabs', async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto(`${app.url}/quest`);
    await expect(page.locator('.quest-cols')).toHaveCount(0); // the Quest before it is gone (29 Nov 2026)
    await expect(page.locator('.qd-eyebrow')).toHaveText('WEEK 1 MISSIONS');
    await expect(page.locator('.qd-title')).toHaveText('Meeting the Tyrant');
    await expect(page.locator('.qd-wl small')).toHaveText(['WEEK 0', 'WEEK 1 · THIS WEEK']);
    await expect(page.getByRole('tab')).toHaveText(['Lessons 0/2', 'Every day 0/9', 'This week 0/2']);
    await expect(page.locator('.qd-preview')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Back to the current Quest' })).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/\bnull\b|\bundefined\b/);
    await expect(page.locator('body')).not.toContainText(/Xperiencify|Open today’s practice/);
    // The old switch does nothing now.
    await page.goto(`${app.url}/quest?new=0`);
    await expect(page.locator('.qd-tabs')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a lesson shows its own cover, on the list and before it plays; Mux’s frame only without one (2026-11-29)', async ({ page }, testInfo) => {
    const errors = errorsOf(page);
    const cover = 'SQ01/AbCdEfGhIjKlMnOpQrStUv.jpg';
    const jpeg = fs.readFileSync('public/tour/sovran-go/cover.jpg');
    fs.mkdirSync(testInfo.outputPath('data', 'group-pictures', 'SQ01'), { recursive: true });
    fs.writeFileSync(testInfo.outputPath('data', 'group-pictures', ...cover.split('/')), jpeg); // as if fetched from the cloud before
    const films = [{ ...WEEKS[1].films[0], playback_id: 'pb1', token: 't', thumb: 'th1', cover }, { ...WEEKS[1].films[1], playback_id: 'pb2', token: 't', thumb: 'th2' }];
    useQuest({ weeks: async () => [WEEKS[0], { ...WEEKS[1], films }], guide: false });
    await page.route('https://image.mux.com/**', (route) => route.fulfill({ body: jpeg, contentType: 'image/jpeg' }));
    await page.route('https://stream.mux.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U' }));
    await page.route('https://cdn.jsdelivr.net/**', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.Hls = class { static isSupported() { return false; } };' }));
    await page.goto(`${app.url}/quest`);
    const thumbs = page.locator('.qd-thumb');
    await expect(thumbs.nth(0)).toHaveAttribute('style', `background-image: url("/api/quest/covers/${cover}"), url("https://image.mux.com/pb1/thumbnail.jpg?token=th1")`);
    await expect(thumbs.nth(1)).toHaveAttribute('style', 'background-image: url("https://image.mux.com/pb2/thumbnail.jpg?token=th2")');
    expect((await page.request.get(`${app.url}/api/quest/covers/${cover}`)).headers()['content-type']).toBe('image/jpeg');
    expect((await page.request.get(`${app.url}/api/quest/covers/SQ01/zzzzzzzzzzzzzzzzzzzzzz.jpg`)).status()).not.toBe(200);
    await page.getByRole('link', { name: /Center of the Head/ }).click();
    await expect(page.locator('video.qd-video')).toHaveAttribute('poster', `/api/quest/covers/${cover}`);
    await page.goBack();
    await page.getByRole('link', { name: /Anchoring/ }).click();
    await expect(page.locator('video.qd-video')).toHaveAttribute('poster', 'https://image.mux.com/pb2/thumbnail.jpg?token=th2');
    expect(errors).toEqual([]);
  });

  test('lessons: a lesson, its chapters, and Continue where you left off', async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto(`${app.url}/quest`);
    await page.getByRole('link', { name: /Anchoring/ }).click();
    await expect(page).toHaveURL(/\/quest\/week-1\/lesson\/f2$/);
    await expect(page.locator('.qd-eyebrow')).toHaveText('WEEK 1 · LESSON 2 OF 2');
    await expect(page.locator('.qd-ch-name')).toHaveText(['Finding your anchor', 'Coming back to it']);
    await expect(page.getByRole('link', { name: 'Back to Week 1' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/\bnull\b/); // a lesson with no words of its own once wrote "null" under it
    await expect(page.locator('.qd-lesson')).toHaveClass(/qd-light/);
    // Where a lesson was left is kept on this computer.
    expect((await page.request.put(`${app.url}/api/quest/films/f2`, { data: { at: 80, max: 80, week: 'SQ01-1' } })).ok()).toBe(true);
    await page.goto(`${app.url}/quest/week-1`);
    await expect(page.locator('.qd-cont')).toContainText('Lesson 2 · Chapter 2 · at 1:20');
    expect(errors).toEqual([]);
  });

  test('lessons: the student ticks a lesson as watched and takes the tick away, on the list and on its page (27 Dec 2026)', async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto(`${app.url}/quest/week-1`);
    const ring = page.getByRole('button', { name: 'Anchoring: not watched yet' });
    await ring.click();
    await expect(page.getByRole('button', { name: 'Anchoring: watched' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/\/quest\/week-1$/); // the tick doesn't open the lesson
    let kept = (await (await page.request.get(`${app.url}/api/quest`)).json()).kept.films;
    expect(kept.f2).toMatchObject({ mine: true, done: false }); // the student's own: Daniel's summary goes by done
    await page.getByRole('link', { name: /Anchoring/ }).click();
    const tick = page.locator('.qd-watch-line .qd-watch');
    await expect(tick).toHaveText(/Watched/);
    await expect(tick).toHaveAttribute('aria-pressed', 'true');
    await tick.click();
    await expect(tick).toHaveAttribute('aria-pressed', 'false');
    kept = (await (await page.request.get(`${app.url}/api/quest`)).json()).kept.films;
    expect(kept.f2.mine).toBe(false);
    expect(errors).toEqual([]);
  });

  test('every day: a ring is ticked and kept, and a day to come cannot be', async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto(`${app.url}/quest/week-1/daily`);
    await expect(page.locator('.qd-day').nth(2)).toContainText('Today');
    // The heading names the first and last day shown, whatever day the week began on (29 Nov 2026).
    const name = (n) => ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'][plus(n).getDay()];
    await expect(page.locator('.qd-part').filter({ hasText: 'THE DAILY PRACTICE' }).locator('b')).toHaveText(`THE DAILY PRACTICE, ${name(-2)} TO ${name(2)}`);
    const today = page.locator('.qd-cell').nth(2).locator('.qd-ring');
    await today.nth(0).click();
    await expect(today.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.qd-cell').nth(4).locator('.qd-ring').first()).toBeDisabled();
    await page.reload();
    await expect(page.locator('.qd-cell').nth(2).locator('.qd-ring').nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('tab', { name: /Every day/ })).toHaveText('Every day 1/9');
    // The words the guide wrote under the practice show under its row, line breaks kept (15 Dec 2026).
    await expect(page.locator('.qd-prac-how')).toHaveText('Anchor, Throne, Breathe.\nKeep returning to your Anchor.', { useInnerText: true });
    // How to do it, and back to tick it.
    await page.getByRole('link', { name: 'How to do it ›' }).click();
    await expect(page.locator('.qd-howh')).toHaveText('STOP Training');
    await expect(page.locator('.qd-how-words')).toHaveText('Anchor, Throne, Breathe.\nKeep returning to your Anchor.', { useInnerText: true });
    await page.getByRole('link', { name: '‹ Complete it' }).click();
    await expect(page).toHaveURL(/\/quest\/week-1\/daily$/);
    expect(errors).toEqual([]);
  });

  test('this week: a card with a name starts one chat called by it, and then goes on with it (26 Dec 2026)', async ({ page }) => {
    const errors = errorsOf(page);
    useQuest({ weeks: async () => [WEEKS[0], { ...WEEKS[1], homework: [{ text: 'Tell your story.', where: 'advisor', name: 'My Life Story' }] }], guide: false });
    await page.goto(`${app.url}/quest/week-1/homework`);
    const card = page.locator('.qd-card').first();
    await card.getByRole('button', { name: 'Ask Sovran Advisor ›' }).click();
    await expect(page).toHaveURL(/\/assistant\/[0-9a-f-]{36}$/);
    const chat = page.url();
    await page.goto(`${app.url}/quest/week-1/homework`);
    await card.getByRole('button', { name: 'Go on with My Life Story ›' }).click();
    await expect(page).toHaveURL(chat);
    await expect(page.locator('textarea').filter({ visible: true }).first()).toHaveValue(/My Life Story.*Tell your story\./);
    expect(errors).toEqual([]);
  });

  test('this week: a link to a text message already written opens, and one to anybody’s number stays plain words (26 Dec 2026)', async ({ page }) => {
    useQuest({ weeks: async () => [WEEKS[0], { ...WEEKS[1], homework: [{ text: 'Ask.\n\n[Send it](sms:?&body=Hello%20you)\n\n[Call](sms:+15550100)', where: 'life' }] }], guide: false });
    await page.goto(`${app.url}/quest/week-1/homework`);
    const card = page.locator('.qd-card').first();
    await expect(card.getByRole('link', { name: 'Send it' })).toHaveAttribute('href', 'sms:?&body=Hello%20you');
    await expect(card).toContainText('Call');
    await expect(card.getByRole('link', { name: 'Call' })).toHaveCount(0);
  });

  test('this week: the homework stands in one white box with dark words, with no second heading under its tab (26 Dec 2026)', async ({ page }) => {
    await page.goto(`${app.url}/quest/week-1/homework`);
    const colour = (locator, name) => locator.evaluate((node, n) => getComputedStyle(node)[n], name);
    await expect(page.locator('.qd-panel')).toHaveClass(/qd-light/);
    await expect(page.locator('.qd-homework, .qd-panel').first()).toHaveCSS('background-color', 'rgb(251, 251, 251)');
    expect(await colour(page.locator('.qd-card .qd-rich').first(), 'color')).toBe('rgb(48, 45, 45)');
    await expect(page.locator('.qd-due-by')).toContainText('Any time before');
    await expect(page.locator('.qd-due-by')).toHaveCSS('color', 'rgb(199, 31, 66)'); // in red, so it's seen first
    await expect(page.locator('.qd-panel')).not.toContainText('TO DO');
    await page.getByRole('tab', { name: /Every day/ }).click();
    await expect(page.locator('.qd-panel')).toHaveClass(/qd-light/);
    await expect(page.getByRole('tab', { name: /Every day/ })).toHaveCSS('outline', '2px solid rgb(48, 45, 45)'); // the chosen tab has the charcoal frame
  });

  test('this week: Done is kept', async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto(`${app.url}/quest/week-1/homework`);
    await expect(page.locator('.qd-kindl')).toHaveText(['JOURNAL']);
    await page.locator('.qd-card').nth(1).getByRole('button', { name: 'Done' }).click();
    await page.reload();
    await expect(page.locator('.qd-card').nth(1).getByRole('button', { name: 'Done' })).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });

  test('this week: a piece of homework has its How to do it words and film, as a daily practice has (20 Dec 2026)', async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto(`${app.url}/quest/week-1/homework`);
    await expect(page.locator('.qd-card').nth(0).locator('.qd-card-how')).toHaveCount(0);
    await expect(page.locator('.qd-card').nth(0).getByRole('link', { name: 'How to do it ›' })).toHaveCount(0);
    const card = page.locator('.qd-card').nth(1);
    await expect(card.locator('.qd-card-how')).toHaveText('No phone.\nJust walk.', { useInnerText: true });
    await card.getByRole('link', { name: 'How to do it ›' }).click();
    await expect(page).toHaveURL(/\/quest\/week-1\/homework\/2\/how$/);
    await expect(page.locator('.qd-eyebrow')).toHaveText('WEEK 1 · THIS WEEK · HOMEWORK 2');
    await expect(page.locator('.qd-howh')).toHaveText('Walk twenty minutes.');
    await expect(page.locator('.qd-how-words')).toHaveText('No phone.\nJust walk.', { useInnerText: true });
    await expect(page.locator('.qd-player b')).toHaveText('Walking with Daniel');
    await page.getByRole('link', { name: '‹ Mark it done' }).click();
    await expect(page).toHaveURL(/\/quest\/week-1\/homework$/);
    await expect(page.locator('body')).not.toContainText(/\bnull\b|\bundefined\b/);
    expect(errors).toEqual([]);
  });

  test('a call: the transcript opens, is searched, and selected words are highlighted and saved to the Inbox', async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto(`${app.url}/quest/calls`);
    await expect(page.locator('.qd-nextq')).toContainText('Join opens here 15 minutes before');
    await page.locator('.qd-call', { hasText: 'Meeting the Tyrant' }).click();
    await expect(page).toHaveURL(/\/quest\/calls\/week-1$/);
    await expect(page.locator('.qd-trbody')).toBeHidden();
    await page.getByRole('button', { name: 'Open the transcript' }).click();
    await expect(page.locator('.qd-lines p')).toHaveCount(2);
    await expect(page.locator('.qd-lines p.qd-guide')).toHaveCount(1); // Daniel's line, his name in its own colour
    await page.locator('.qd-search').fill('tyrant');
    await expect(page.locator('.qd-found')).toContainText('Found in 1 place · 1 of 1');
    await page.locator('.qd-search').fill('');
    await expect(page.locator('mark.qd-hit')).toHaveCount(0);
    // Select "notice the Tyrant" with the mouse, as a person does.
    const said = page.locator('.qd-lines p').first().locator('.qd-said');
    await said.evaluate((node) => {
      const text = node.firstChild;
      const start = text.data.indexOf('notice');
      const range = document.createRange();
      range.setStart(text, start); range.setEnd(text, start + 'notice the Tyrant'.length);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await page.locator('.qd-pick').getByRole('button', { name: 'Highlight' }).click();
    await expect(page.locator('mark.qd-hl')).toHaveText('notice the Tyrant');
    await page.reload();
    await page.getByRole('button', { name: 'Open the transcript' }).click();
    await expect(page.locator('mark.qd-hl')).toHaveText('notice the Tyrant');
    // Save to my Inbox, with a thought.
    await page.locator('.qd-lines p').nth(1).locator('.qd-said').evaluate((node) => {
      const range = document.createRange(); range.selectNodeContents(node);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await page.locator('.qd-pick').getByRole('button', { name: 'Save to my Inbox' }).click();
    await page.getByRole('textbox', { name: 'Your thought' }).fill('Mine too.');
    await page.getByRole('dialog').getByRole('button', { name: 'Save to my Inbox' }).click();
    await expect(page.locator('.qd-flash')).toHaveText('Saved to your Inbox.');
    const captures = await (await page.request.get(`${app.url}/api/captures`)).json();
    expect(captures.map((c) => c.body)).toContain('“Mine came out at work on Tuesday.”\n\nFrom the Week 1 group call of my Sovran Quest (Meeting the Tyrant), A student at 41:40.\n\nMine too.');
    // Clicking the highlight opens its comment box.
    await page.locator('mark.qd-hl').click();
    await expect(page.getByRole('dialog', { name: 'Your highlight' })).toBeVisible();
    // A comment, kept one change at a time with the time it was changed, so go Sovran gets it too (2026-12-04).
    await page.getByRole('textbox', { name: 'Your comment' }).fill('Mine on Tuesday');
    await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.locator('mark.qd-hl-note')).toHaveText('notice the Tyrant');
    let kept = (await (await page.request.get(`${app.url}/api/quest`)).json()).kept.tmarks['SQ01-1'];
    expect(kept.map((m) => m.comment)).toEqual(['Mine on Tuesday']);
    expect(kept[0].updated_at > kept[0].at).toBe(true);
    // Removed: gone here, and remembered as removed.
    await page.locator('mark.qd-hl').click();
    await page.getByRole('button', { name: 'Remove highlight' }).click();
    await page.getByRole('button', { name: 'Click again to remove' }).click();
    await expect(page.locator('mark.qd-hl')).toHaveCount(0);
    kept = (await (await page.request.get(`${app.url}/api/quest`)).json()).kept.tmarks['SQ01-1'];
    expect(kept).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('sample weeks show on Daniel’s own copy while no week has films or practices; a student sees the real weeks', async ({ page }) => {
    useQuest({ weeks: async () => WEEKS.map((w) => ({ ...w, films: [], practices: [] })), guide: true });
    const errors = errorsOf(page);
    await page.goto(`${app.url}/quest`);
    await expect(page.locator('.qd-preview')).toContainText('Sample weeks');
    await expect(page.locator('.qd-title')).toHaveText('Meeting the Tyrant');
    await expect(page.locator('.qd-film')).toHaveCount(3);
    useQuest({ weeks: async () => WEEKS.map((w) => ({ ...w, films: [], practices: [] })), guide: false });
    await page.reload();
    await expect(page.locator('.qd-preview')).toHaveCount(0);
    await expect(page.locator('.qd-title')).toHaveText('Meeting the Tyrant');
    await expect(page.locator('.qd-film')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
