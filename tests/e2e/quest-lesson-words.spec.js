// A lesson film's words under the film (2026-12-04, the owner's wish): Daniel's script in paragraphs, a chapter's name
// over its first paragraph, each paragraph's time plays the film from there, and words can be highlighted, commented on,
// saved to the Inbox or asked about, kept under the lesson's own key. Sovran Advisor reads them too.

import { test, expect } from '@playwright/test';
import { startServer } from '../../server.js';
import { useQuest, questText } from '../../quest.js';

const FILM = '0b9f6c1e-2d3a-4f5b-8c7d-9e0f1a2b3c4d';
const WEEKS = [{
  group: 'SQ01', number: 2, title: 'Technology', call_on: '2026-11-23', replay_url: '', homework: [], summary: '', transcript: '', practices: [],
  films: [{ id: FILM, title: 'Center of the Head', duration: 195, chapters: [{ at: 0, title: 'Start' }] }, { id: 'f2', title: 'Anchoring', duration: 188, chapters: [] }],
  film_transcripts: { [FILM]: [
    { at: 0, text: 'An aspect of your STOP training is called the Center of the Head.', chapter: 'Where it is' },
    { at: 31.5, text: 'So it is right about here, and back a little bit.' },
    { at: 75, text: 'That is placing your awareness at the center of your head.', chapter: 'Placing your awareness' },
  ] },
}];

test('a lesson shows its words; a time plays from there; words can be highlighted', async ({ page }, testInfo) => {
  const app = await startServer({ dataDir: testInfo.outputPath('data'), port: 0, readCaptures: false, writeTitles: false, readCalendarsEvery: 0, googleCalendarEvery: 0, googleCalendarSendEvery: 0, mailSyncEvery: 0, phoneDropEvery: 0 });
  useQuest({ weeks: async () => WEEKS, guide: false });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  try {
    // A lesson with no words shows no transcript.
    await page.goto(`${app.url}/quest/week-2/lesson/f2`);
    await expect(page.locator('.qd-h1')).toHaveText('Anchoring');
    await expect(page.locator('.qd-lesson-words')).toHaveCount(0);

    await page.goto(`${app.url}/quest/week-2/lesson/${FILM}`);
    const fold = page.locator('.qd-lesson-words');
    await expect(fold.locator('.qd-fold-name')).toHaveText('THE TRANSCRIPT');
    await fold.locator('.qd-fold-name').click();
    const lines = fold.locator('.qd-lines');
    await expect(lines.locator('h3.qd-trch')).toHaveText(['Where it is', 'Placing your awareness']);
    await expect(lines.locator('.qd-at-go')).toHaveText(['0:00', '0:31', '1:15']);
    await expect(fold.getByPlaceholder('Search the lesson')).toBeVisible();

    // A time moves the film there.
    await lines.locator('.qd-at-go').nth(2).click();
    expect(await page.locator('video.qd-video').evaluate((v) => v.currentTime)).toBe(75);
    // The paragraph being said is marked (a thin stripe), so the words follow the film.
    await page.locator('video.qd-video').dispatchEvent('timeupdate');
    await expect(lines.locator('p.qd-lsn.qd-now')).toHaveCount(1);
    await expect(lines.locator('p.qd-lsn.qd-now .qd-at-go')).toHaveText('1:15');
    // The gold stripe sits inside the scroll box, so it is seen (a stripe outside it was cut off, the owner, 4 Dec).
    const inside = await lines.locator('p.qd-lsn.qd-now').evaluate((p) => p.getBoundingClientRect().left >= p.closest('.qd-lines').getBoundingClientRect().left && getComputedStyle(p).borderLeftColor !== 'rgba(0, 0, 0, 0)');
    expect(inside).toBe(true);

    // Searching marks the words.
    await fold.getByPlaceholder('Search the lesson').fill('awareness');
    await expect(lines.locator('mark.qd-hit')).toHaveCount(1);
    await fold.getByPlaceholder('Search the lesson').fill('');

    // Select words, Highlight: kept under the lesson's own key.
    const words = lines.locator('p.qd-lsn .qd-said').nth(1);
    await words.evaluate((node) => {
      const text = node.firstChild;
      const r = document.createRange(); r.setStart(text, 3); r.setEnd(text, 23);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
    });
    await words.dispatchEvent('mouseup');
    await page.mouse.up();
    const bar = page.locator('.qd-pick');
    await expect(bar).toBeVisible();
    const saved = page.waitForResponse((r) => decodeURIComponent(r.url()).includes(`/api/quest/marks/SQ01-2~${FILM}`) && r.request().method() === 'POST');
    await bar.getByRole('button', { name: 'Highlight' }).click();
    expect((await saved).status()).toBe(200);
    await expect(lines.locator('mark.qd-hl')).toHaveText('it is right about here');

    // Ask Sovran Advisor names the lesson and its time.
    await words.evaluate((node) => {
      const text = [...node.childNodes].find((n) => n.nodeType === 3 && n.textContent.includes('back'));
      const at = text.textContent.indexOf('back');
      const r = document.createRange(); r.setStart(text, at); r.setEnd(text, at + 15);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
    });
    await words.dispatchEvent('mouseup');
    await bar.getByRole('button', { name: 'Ask Sovran Advisor' }).click();
    await expect(page.locator('textarea').last()).toHaveValue(/From the Week 2 lesson “Center of the Head” of my Sovran Quest, at 0:31: “back a little bit”/);
    expect(errors).toEqual([]);

    // Sovran Advisor reads the lesson's words, and finds them.
    expect(await questText(null, { week: 2 })).toContain('Lesson film “Center of the Head” (Daniel\'s own words');
    expect(await questText(null, { words: 'back a little' })).toContain('Week 2 lesson “Center of the Head” 0:31: So it is right about here');
  } finally { await app.close(); }
});
