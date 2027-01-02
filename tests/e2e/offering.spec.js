// Destiny Quest: Your Offering Unfolds (module offering, public/offering.js), on a large screen and a small one. The cloud,
// the Library and the AI are stand-ins (tests/offering-app.js); the words are made up (tests/fake-offering.js).

import { test as base, expect } from '@playwright/test';
import { offeringApp, ME } from '../offering-app.js';
import { madeUpReadings, madeUpSteps } from '../fake-offering.js';
import { useQuest } from '../../quest.js';

const test = base.extend({
  options: [{}, { option: true }],
  app: async ({ options, page }, use, testInfo) => {
    const app = await offeringApp(testInfo.outputPath('data'), options);
    await fetch(`${app.url}/api/welcome`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    app.put = (url, body, method = 'PUT') => fetch(app.url + url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    app.save = (n, text) => app.put(`/api/offering/steps/${n}/choice`, { text }, 'POST');
    app.begin = async () => { await (await fetch(`${app.url}/api/offering`)).json(); for (const accepted of [0, 1, 2, 3, 4]) await app.put('/api/offering/me', { accepted, told: true }); }; // past the missions
    app.daniel = (step, body, more = {}) => app.offering.messages.push({ id: `m${app.offering.messages.length + 1}`, student: ME, step, from_daniel: true, body, at: new Date().toISOString(), wants_answer: false, read_at: null, ...more });
    await use(app);
    await app.close();
    expect(errors).toEqual([]);
  },
});
const notesTab = (page) => page.locator('.of-tabs').getByRole('button', { name: 'My own notes' });
const title = (page) => page.locator('.of-title');
const save = (page) => page.getByRole('button', { name: 'Register my choice' });
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test.describe('readings that were renewed', () => {
  const readings = structuredClone(madeUpReadings);
  test.use({ options: { readings } });
  test('a chart reading written before says so, and a new one is written when asked', async ({ page, app }) => {
    await app.begin();
    await page.goto(`${app.url}/destiny-quest`);
    await expect(page.locator('.of-more')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Write a new one' })).toHaveCount(0);
    readings[1][0].text = 'Renewed.';
    await page.reload();
    await expect(page.getByText('Daniel has updated the readings of your charts')).toBeVisible();
    await expect(page.locator('.of-more')).toBeVisible();
    if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}-${page.viewportSize().width}.png` });
    await page.getByRole('button', { name: 'Write a new one' }).click();
    await expect(page.getByText('Daniel has updated the readings of your charts')).toHaveCount(0);
    await expect(page.locator('.of-more')).toContainText('it was checked');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });
});

// On a phone the step comes first and its stage's list of steps is folded; a tap on the stage opens it.
const openSteps = async (page) => { const stage = page.locator('.of-stage[data-here] button'); if (await stage.count()) await stage.click(); };

test('from the mission to the first choice, with the Advisor’s words, and on to a finished stage', async ({ page, app }) => {
  await page.goto(`${app.url}/destiny-quest`);
  // The mission of the whole Quest comes first, then the first stage's on a screen of its own; each is answered with
  // "I accept" (2 Jan 2027), and the label says whose mission it is. The stage's stays on the left, and opens again.
  // Each mission on its own picture: the date (no comma after it), then what is to be done (1 Jan 2027).
  await expect(page.locator('.of-m-when')).toHaveText('By the spring');
  await expect(page.locator('.of-m-aim')).toHaveText('to have made one thing of your own.');
  await expect(page.locator('.of-m-cue span').first()).toHaveText('Your Destiny Quest mission,');
  await expect(page.locator('.of-m-pic')).toHaveAttribute('style', /mission\/quest\.jpg/);
  await page.getByRole('button', { name: 'I accept' }).click();
  await expect(page.locator('.of-m-when')).toHaveText('By January 17');
  await expect(page.locator('.of-m-aim')).toHaveText('to know who it is for.');
  await expect(page.locator('.of-m-route [aria-current]')).toContainText('Find it');
  await expect(page.locator('.of-m-cue span')).toHaveText(['Your mission for Find It,', 'should you choose to accept it…']);
  await page.getByRole('button', { name: 'I accept' }).click();
  // "Before you begin" comes once, before step 1: how a step works, and what Daniel can see. The charts wait for it.
  await expect(page.locator('.of-begin h2')).toHaveText('Before you begin');
  await expect(page.locator('.of-how b')).toHaveText(['Watch the film', 'Your charts', 'Talk it through', 'My choice']);
  await expect(page.locator('.of-told')).toContainText('What Daniel can’t seeYour own notesYour journal');
  expect(app.offering.readings).toHaveLength(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Begin step 1' })).toBeDisabled(); // the first question comes before the first step
  await page.locator('.of-begin [data-money]').first().click();
  await page.getByRole('button', { name: 'Begin step 1' }).click();
  await expect(title(page)).toContainText('What Is Enough');
  await expect(page.locator('.of-begin')).toHaveCount(0);
  await expect(page.locator('#of-path')).toContainText('Talk it through');
  await openSteps(page);
  await page.getByRole('button', { name: 'This stage’s mission By January 17' }).click();
  await expect(page).toHaveURL(/\/mission-1$/);
  await page.getByRole('button', { name: 'See the mission for the whole Destiny Quest' }).click();
  await expect(page.locator('.of-m-when')).toHaveText('By the spring');
  await page.getByRole('button', { name: 'Back to step 1' }).click();
  await expect(title(page)).toContainText('What Is Enough');
  await expect(page.locator('.of-more')).toContainText('More Aligned');
  await page.getByRole('button', { name: 'Go deeper' }).click();
  await page.locator('.of-q button').first().click();
  await expect(page.locator('.of-q p')).toContainText('The fuller picture');
  expect(app.offering.readings).toHaveLength(1);

  // One answer about being paid changes the words of this step. That question and the others about them are on "Before
  // you begin", which opens again from step 1: words of their own, or one to tap; both are still there after a reload.
  await page.getByRole('button', { name: 'My answers from “Before you begin”' }).click();
  await expect(page).toHaveURL(/\/begin$/);
  await page.locator('[data-money="n"]').click();
  await page.getByLabel('What do you do now?').fill('I teach');
  await page.getByRole('button', { name: 'An hour' }).click();
  await expect(page.getByRole('button', { name: 'An hour' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('What do you do now?')).toHaveValue('I teach');
  await expect.poll(async () => (await (await page.request.get(`${app.url}/api/offering`)).json()).me.answers).toEqual({ does: 'I teach', time: 'An hour' });
  await page.getByRole('button', { name: 'Back to step 1' }).click();
  await expect(title(page)).toContainText('What It Gives You');
  await page.getByRole('button', { name: 'My answers from “Before you begin”' }).click();
  await page.locator('[data-money="y"]').click();
  await page.getByRole('button', { name: 'Back to step 1' }).click();
  await expect(title(page)).toContainText('What Is Enough');

  // The Advisor opens with its question, and offers words to use.
  await expect(page.locator('.of-log')).toContainText('What would make this worth doing?');
  await page.getByLabel('Write to your Advisor').fill('offer me words: Enough for the rent. not: A lot; Nothing');
  await page.getByLabel('Write to your Advisor').press('Enter');
  await page.locator('.of-words button').click();
  await expect(page.locator('#of-choice')).toHaveValue('Enough for the rent.');
  await expect(page.locator('#of-aside')).toHaveValue('A lot\nNothing');
  await save(page).click();
  expect(app.offering.saved.map((x) => x.text)).toEqual([null]); // decided; the words wait for a yes
  await page.getByRole('button', { name: 'Yes, send it' }).click();
  await expect(page.locator('#of-made')).toContainText('Sent to Daniel');
  expect(app.offering.saved.at(-1).text).toBe('Enough for the rent.');
  await expect(page.locator('.of-name')).toContainText('1 of 8 decided');
  await expect(page.locator('.of-name small b')).toHaveText('Find it');
  // The archer waits folded away; it opens by itself for a moment after a choice, and with its button (26 Dec 2026).
  const fold = page.locator('.of-fold-out');
  await expect(fold).toBeVisible();
  await expect(fold).toBeHidden();
  await page.locator('.of-peek').click();
  await expect(fold).toBeVisible();
  await page.locator('.of-peek').click();
  await expect(fold).toBeHidden();

  // A step with a sentence to agree with, then the last one, by a tap.
  await page.getByRole('button', { name: 'Go to step 2' }).click();
  await page.getByLabel('I will start small').check();
  await page.getByRole('button', { name: 'Go to step 3' }).click();
  await page.getByRole('button', { name: 'Parents' }).click();
  await save(page).click();
  await page.getByRole('button', { name: 'Not now' }).click();
  expect(app.offering.saved.at(-1)).toMatchObject({ step: 3, text: null });

  // The stage is finished: its own page opens by itself, with the choices as one short text.
  await expect(page).toHaveURL(/\/destiny-quest\/stage-1$/);
  await expect(page.locator('#of-shorttext')).toContainText('This is my offering.');
  await page.getByRole('button', { name: 'Change the words' }).click();
  await page.locator('#of-short').fill('My own words for it.');
  await page.getByRole('button', { name: 'Keep these words' }).click();
  await expect(page.locator('.of-big')).toHaveText('My own words for it.');
  await expect(page.locator('.of-card')).toContainText('Parents.');
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

// The four parts of a step stand under its name, A to D; help with the words is one gold button at the box; what was set
// aside opens from a small link; and once the choice is made, the next step is the main button (the owner's yes, 1 Jan 2027).
test('the parts of a step, help at My choice, and the way on after a choice', async ({ page, app }) => {
  await app.begin();
  await page.goto(`${app.url}/destiny-quest`);
  const path = page.locator('#of-path');
  await expect(path.locator('.of-ring')).toHaveText(['A', 'B', 'C', 'D']);
  await expect(path).toContainText('My choice');
  await expect(page.locator('#of-aside')).toHaveCount(0);
  await page.getByRole('button', { name: '+ What I set aside, and why' }).click();
  await expect(page.locator('#of-aside')).toBeFocused();
  await page.getByRole('button', { name: 'Help me find the words' }).click();
  await expect(page.getByLabel('Write to your Advisor')).toBeFocused();
  await page.getByLabel('Write to your Advisor').fill('What could be enough?');
  await page.getByLabel('Write to your Advisor').press('Enter');
  await expect(path.locator('[data-path="talk"]')).toHaveClass(/is-done/);
  await page.locator('#of-choice').fill('My words');
  await save(page).click();
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(path.locator('[data-path="choice"] .of-ring')).toHaveText('✓');
  await expect(page.locator('.of-nextrow')).toContainText('Step 2');
  await expect(page.locator('.of-made [data-do="next"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Go to step 2' }).click();
  await expect(page).toHaveURL(/step-2$/);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

// "What this step is": the first paragraph, then each part with its short title on the left; Read on shows the rest (D, 28 Dec 2026).
test('the step’s words have short titles on the left, and Read on shows all of them', async ({ page, app }) => {
  await app.begin();
  await page.goto(`${app.url}/destiny-quest`);
  const words = page.locator('.of-box:has([data-do="listen"])');
  await expect(words.locator('.of-lead')).toHaveText('Enough is a number you can stand on.');
  await expect(words.locator('.of-part h4')).toHaveText(['Why']);
  await page.getByRole('button', { name: 'Read on' }).click();
  await expect(words.locator('.of-part h4')).toHaveText(['Why', 'Good to know']);
  await expect(words.locator('.of-part').nth(1)).toContainText('You can change it later.');
  const [title, text] = await words.locator('.of-part').first().locator(':scope > *').evaluateAll((els) => els.map((x) => x.getBoundingClientRect()));
  if (page.viewportSize().width > 1100) expect(text.left).toBeGreaterThan(title.right); // beside each other on a large screen
  else expect(text.top).toBeGreaterThanOrEqual(title.bottom); // under each other on a phone
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test('what is typed is kept without saving, on this computer only', async ({ page, app }) => {
  await app.begin();
  await page.goto(`${app.url}/destiny-quest/step-1`);
  await notesTab(page).click();
  await page.locator('#of-notes').fill('Only for me');
  await page.locator('#of-choice').fill('Half a choice');
  await openSteps(page);
  await page.locator('[data-go="/step-3"]').click(); // away at once, before it would save by itself
  await expect(title(page)).toContainText('Who It’s For');
  await page.reload();
  await openSteps(page);
  await page.locator('[data-go="/step-1"]').click();
  await expect(page.locator('#of-notes')).toHaveValue('Only for me');
  await expect(page.locator('#of-choice')).toHaveValue('Half a choice');
  expect(JSON.stringify(app.offering)).not.toContain('Only for me');
  expect(app.offering.saved).toEqual([]);
});

test('a changed choice marks the later steps it touches, and every version is kept', async ({ page, app }) => {
  await app.begin();
  await app.save(1, 'First words');
  await app.save(3, 'Parents');
  await page.goto(`${app.url}/destiny-quest/step-1`);
  await page.locator('#of-choice').fill('Second words');
  await save(page).click();
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.locator('.of-note')).toContainText('Because of this change, you may want to look at a later step again: 3. Who It’s For');
  await page.getByRole('button', { name: 'Earlier versions (1)' }).click();
  await expect(page.locator('.of-history')).toContainText('First words');
  await expect(page.locator('.of-name')).toContainText('1 to look at again');
  await openSteps(page);
  await page.locator('[data-go="/step-3"]').click();
  await expect(page.locator('.of-warn')).toContainText('It was: First words');
  await page.getByRole('button', { name: 'Yes, it still fits' }).click();
  await expect(page.locator('.of-warn')).toHaveCount(0);
  await expect(page.locator('.of-name')).not.toContainText('look at again');
});

test('a step can be left out, and the next stage says when it isn’t open', async ({ page, app }) => {
  await app.begin();
  await app.save(1, 'Words');
  await app.save(2, 'I will');
  await page.goto(`${app.url}/destiny-quest/step-3`);
  await expect(page.getByRole('button', { name: 'Go to step 4' })).toHaveCount(0); // nothing is decided yet
  await page.getByRole('button', { name: 'Not for me, leave this step out' }).click();
  await expect(page).toHaveURL(/stage-1$/);
  await expect(page.locator('.of-pause')).toContainText('This stage isn’t open yet.');
  await expect(page.getByRole('button', { name: 'Go on to “Shape it”' })).toHaveCount(0);
});

// The right column (2026-12-27, the owner: "you would still see the other two"): one of three is open, and stays from step to step.
test('the right column: my own notes, Sovran Advisor and the messages, one at a time', async ({ page, app }) => {
  await app.begin();
  await app.save(1, 'Words');
  await page.goto(`${app.url}/destiny-quest/step-1`);
  const tab = (name) => page.locator('.of-tabs').getByRole('button', { name });
  await expect(tab('Sovran Advisor')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#of-say').fill('Half a question');
  await tab('My own notes').click();
  await expect(tab('My own notes')).toBeFocused();
  await expect(page.locator('#of-say')).toHaveCount(0);
  await page.locator('#of-notes').fill('From step one');
  await openSteps(page);
  await page.locator('[data-go="/step-2"]').click();
  await expect(title(page)).toContainText('Start Simple');
  await expect(page.locator('#of-notes')).toHaveValue(''); // the notes of this step
  await openSteps(page);
  await page.locator('[data-go="/step-1"]').click();
  await expect(page.locator('#of-notes')).toHaveValue('From step one');
  await tab('Messages with Daniel').click();
  await expect(page.locator('#of-todan')).toBeVisible();
  await expect(tab('My own notes')).toBeVisible();
  await tab('Sovran Advisor').click();
  await expect(page.locator('#of-say')).toHaveValue('Half a question');
  await page.reload();
  await expect(tab('Sovran Advisor')).toHaveAttribute('aria-pressed', 'true');
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

// Notes while the film plays (2026-12-27, the owner's wish), with the same stand-in film as below.
const madeUpFilm = async (page) => {
  await page.route('https://cdn.jsdelivr.net/npm/hls.js@*/dist/hls.min.js', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.Hls = class { static isSupported() { return true; } loadSource() {} attachMedia() {} destroy() {} };' }));
  await page.route('https://image.mux.com/**', (route) => route.fulfill({ status: 404, body: '' }));
  await page.addInitScript(() => {
    const state = new WeakMap();
    Object.defineProperty(HTMLMediaElement.prototype, 'paused', { get() { return state.get(this) !== 'on' || !this.isConnected; } });
    Object.defineProperty(HTMLMediaElement.prototype, 'ended', { get() { return state.get(this) === 'ended'; } });
    HTMLMediaElement.prototype.play = function play() { state.set(this, 'on'); this.dispatchEvent(new Event('play')); return Promise.resolve(); };
    HTMLMediaElement.prototype.pause = function pause() { state.set(this, 'off'); };
    window.finish = (video) => { state.set(video, 'ended'); video.dispatchEvent(new Event('ended')); };
  });
};
test.describe('notes while a film plays', () => {
  test.use({ options: { steps: madeUpSteps.map((s) => (s.n === 3 ? { ...s, film: { playback_id: 'pid3', token: 'tok3', thumb: 'thumb3' } } : s)) } });
  test('they open with the film, and are the step’s own notes', async ({ page, app }) => {
    await madeUpFilm(page);
    await app.begin();
    for (const n of [1, 2]) await app.save(n, 'Words');
    await page.goto(`${app.url}/destiny-quest/step-3`);
    const wide = page.viewportSize().width > 1080; // beside the film; under it where there is no column there
    const [video, notes, say] = ['.of-video', wide ? '#of-notes' : '#of-watch', '#of-say'].map((s) => page.locator(s));
    await expect(video).toBeVisible();
    await expect(notes).toHaveCount(0);
    await video.evaluate((v) => { window.first = v; return v.play(); });
    await expect(notes).toBeVisible();
    await expect(notes).not.toBeFocused();
    const [film, box] = [await video.boundingBox(), await notes.boundingBox()];
    if (wide) expect(box.x).toBeGreaterThanOrEqual(film.x + film.width); else expect(box.y).toBeGreaterThanOrEqual(film.y + film.height);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await notes.focus();
    await page.keyboard.type('While it plays.');
    expect(await video.evaluate((v) => v === window.first && !v.paused)).toBe(true);
    await video.evaluate((v) => window.finish(v));
    await expect(notes).toBeVisible();
    await page.locator('#of-choice').click();
    if (wide) await expect(notes).toHaveValue('While it plays.'); // beside the film they stay
    else { // under it they close, once the cursor has left them
      await expect(notes).toHaveCount(0);
      await expect(page.locator('#of-choice')).toBeFocused();
      await page.getByRole('button', { name: 'Show me' }).click();
      await expect(page.locator('#of-notes')).toBeFocused();
      await expect(page.locator('#of-notes')).toHaveValue('While it plays.');
      await expect(page.locator('#of-notes')).toBeInViewport();
    }
    await page.locator('.of-tabs').getByRole('button', { name: 'Sovran Advisor' }).click();
    await expect(say).toBeVisible();
    await video.evaluate((v) => v.play());
    await expect(notes).toBeVisible();
    if (wide) await page.locator('.of-tabs').getByRole('button', { name: 'Sovran Advisor' }).click(); else await page.getByRole('button', { name: 'Close', exact: true }).click();
    await video.evaluate((v) => { v.pause(); return v.play(); }); // put away by hand while it plays: they don't come back by themselves
    await expect(notes).toHaveCount(0);
    await page.getByRole('button', { name: 'Take notes' }).click();
    await expect(notes).toBeFocused();
  });
  test('full screen keeps the notes beside the film', async ({ page, app }) => {
    test.skip(page.viewportSize().width <= 720, 'a phone has the player’s own full screen');
    await madeUpFilm(page);
    await app.begin();
    for (const n of [1, 2]) await app.save(n, 'Words');
    await page.goto(`${app.url}/destiny-quest/step-3`);
    await page.locator('.of-video').evaluate((v) => v.play());
    await page.getByRole('button', { name: 'Full screen' }).click();
    await expect(page.getByRole('button', { name: 'Leave full screen' })).toBeVisible();
    await expect(page.locator('#of-choice')).toBeHidden();
    const notes = page.locator(page.viewportSize().width > 1080 ? '#of-notes' : '#of-watch');
    await notes.focus();
    await page.keyboard.type('In the big one');
    const [film, box] = [await page.locator('.of-video').boundingBox(), await notes.boundingBox()];
    expect(film.width).toBeGreaterThan(page.viewportSize().width * 0.6);
    expect(box.x).toBeGreaterThanOrEqual(film.x + film.width);
    expect(await page.locator('.of-video').evaluate((v) => !v.paused)).toBe(true);
    if (page.viewportSize().width > 1080) {
      await page.getByRole('button', { name: 'Hide my notes' }).click();
      await expect(notes).toBeHidden();
      await page.getByRole('button', { name: 'Take notes' }).click();
      await expect(notes).toBeFocused();
    }
    await page.getByRole('button', { name: 'Leave full screen' }).click();
    await expect(page.locator('#of-choice')).toBeVisible();
    await expect(page.locator('#of-notes')).toHaveValue('In the big one');
  });
});

// A step's film (2026-12-27, the owner: at the top, with the writing below it). Mux and hls.js are stand-ins.
test.describe('a film', () => {
  test.use({ options: { steps: madeUpSteps.map((s) => (s.n === 3 ? { ...s, film: { playback_id: 'pid3', token: 'tok3', thumb: 'thumb3' } } : s)) } });
  test('a step with a film shows it above the writing, and goes on playing while the page is drawn anew', async ({ page, app }) => {
    await page.route('https://cdn.jsdelivr.net/npm/hls.js@*/dist/hls.min.js', (route) => route.fulfill({ contentType: 'text/javascript',
      body: 'window.films = []; window.Hls = class { static isSupported() { return true; } loadSource(s) { window.films.push(s); } attachMedia() {} destroy() { window.films.push("stopped"); } };' }));
    await page.route('https://image.mux.com/**', (route) => route.fulfill({ status: 404, body: '' }));
    await page.addInitScript(() => { // a film that plays, without a film
      const on = new WeakSet();
      Object.defineProperty(HTMLMediaElement.prototype, 'paused', { get() { return !on.has(this) || !this.isConnected; } });
      HTMLMediaElement.prototype.play = function play() { on.add(this); window.plays = (window.plays ?? 0) + 1; return Promise.resolve(); };
      HTMLMediaElement.prototype.pause = function pause() { on.delete(this); };
    });
    await app.begin();
    for (const n of [1, 2]) await app.save(n, 'Words');
    await page.goto(`${app.url}/destiny-quest/step-3`);
    const video = page.locator('.of-video');
    await expect(video).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.films)).toEqual(['https://stream.mux.com/pid3.m3u8?token=tok3']);
    const [film, words] = [await video.boundingBox(), await page.locator('.of-read').boundingBox()];
    expect(film.y + film.height).toBeLessThanOrEqual(words.y);
    expect(Math.abs(film.width / film.height - 16 / 9)).toBeLessThan(0.02);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await video.evaluate((v) => { window.first = v; return v.play(); });
    await page.getByRole('button', { name: 'Neighbours' }).click(); // the page is drawn anew
    expect(await video.evaluate((v) => v === window.first && !v.paused)).toBe(true);
    expect(await page.evaluate(() => window.films.length)).toBe(1);
    // The student's own Watched tick under the film (27 Dec 2026): ticked and kept, and the film plays on.
    await page.getByRole('button', { name: 'The film: not watched yet' }).click();
    await expect(page.getByRole('button', { name: 'The film: watched' })).toHaveAttribute('aria-pressed', 'true');
    expect(await video.evaluate((v) => v === window.first && !v.paused)).toBe(true);
    await save(page).click();
    await page.getByRole('button', { name: 'Not now' }).click(); // the last choice of its stage: another screen comes, and the film stops
    await expect(video).toHaveCount(0);
    expect(await page.evaluate(() => window.films.at(-1))).toBe('stopped');
    await page.goto(`${app.url}/destiny-quest/step-2`); // a step without a film begins with the writing
    await expect(title(page)).toContainText('Start Simple');
    await expect(video).toHaveCount(0);
    await expect(page.locator('.of-film')).toHaveCount(0);
  });
});

// A step film's closing slide (30 Dec 2026): laid over the player when the film ends, gone again when it plays.
test.describe('a step film with a closing slide', () => {
  const pic = (c) => `ALL/${c.repeat(22)}.jpg`;
  test.use({ options: { steps: madeUpSteps.map((s) => (s.n === 3 ? { ...s, film: { playback_id: 'pid3', token: 'tok3', thumb: 'thumb3', cover: pic('c'), closing: pic('k') } } : s)) } });
  test('comes at the end and goes on replay', async ({ page, app }) => {
    const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
    await page.route('https://cdn.jsdelivr.net/npm/hls.js@*/dist/hls.min.js', (route) => route.fulfill({ contentType: 'text/javascript',
      body: 'window.Hls = class { static isSupported() { return true; } loadSource() {} attachMedia() {} destroy() {} };' }));
    const asked = [];
    await page.route('**/api/quest/covers/**', (r) => { asked.push(new URL(r.request().url()).pathname); return r.fulfill({ contentType: 'image/jpeg', body: jpeg }); });
    await page.route('https://image.mux.com/**', (r) => r.fulfill({ contentType: 'image/jpeg', body: jpeg }));
    await page.addInitScript(() => {
      const on = new WeakSet();
      Object.defineProperty(HTMLMediaElement.prototype, 'paused', { get() { return !on.has(this) || !this.isConnected; } });
      HTMLMediaElement.prototype.play = function play() { on.add(this); this.dispatchEvent(new Event('play')); return Promise.resolve(); };
      HTMLMediaElement.prototype.pause = function pause() { on.delete(this); };
    });
    await app.begin();
    for (const n of [1, 2]) await app.save(n, 'Words');
    await page.goto(`${app.url}/destiny-quest/step-3`);
    const [video, closing] = [page.locator('.of-video'), page.getByRole('button', { name: 'Replay the film' })];
    await expect(video).toBeVisible();
    await expect(closing).toBeHidden();
    await expect.poll(() => video.getAttribute('poster')).toBe(`/api/quest/covers/${pic('c')}`); // the step's own cover
    await video.evaluate((v) => v.dispatchEvent(new Event('ended')));
    await expect(closing).toBeVisible();
    expect(asked).toContain(`/api/quest/covers/${pic('k')}`);
    const [a, b] = [await video.boundingBox(), await closing.boundingBox()];
    expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.width - b.width) + Math.abs(a.height - b.height)).toBeLessThan(2);
    await closing.click();
    await expect(closing).toBeHidden();
    expect(await video.evaluate((v) => !v.paused)).toBe(true);    // Ticked Watched: the slide stays in the cover's place, also when the student comes back.
    await video.evaluate((v) => v.pause());
    await page.getByRole('button', { name: 'The film: not watched yet' }).click();
    await expect(closing).toBeVisible();
    await page.goto(`${app.url}/destiny-quest/step-2`);
    await page.goto(`${app.url}/destiny-quest/step-3`);
    await expect(closing).toBeVisible();
    await expect(closing).toContainText('Replay');
    await page.getByRole('button', { name: 'The film: watched' }).click(); // unticked: the cover again
    await expect(closing).toBeHidden();
  });
});

test.describe('a list to choose from', () => {
  test.use({ options: { open: 2 } });
  test('names with a few examples: one tap fills the box, and the list folds away once it is saved', async ({ page, app }) => {
    await app.begin();
    for (const n of [1, 2, 3]) await app.save(n, 'Words');
    await page.goto(`${app.url}/destiny-quest/step-4`);
    const one = page.getByRole('button', { name: 'In a circle' });
    await expect(one).toContainText('four chairs, a pot of tea');
    await one.click();
    await expect(one).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#of-choice')).toHaveValue('Primary: In a circle');
    await page.getByRole('button', { name: 'One to one' }).click(); // the second click gives the secondary one
    await expect(page.locator('#of-choice')).toHaveValue('Primary: In a circle\nSecondary: One to one');
    await page.getByRole('button', { name: 'By letter' }).click(); // another one takes its place
    await expect(page.locator('#of-choice')).toHaveValue('Primary: In a circle\nSecondary: By letter');
    await expect(one).toContainText('Primary');
    await one.click(); // the primary one taken away: the other becomes it
    await expect(page.locator('#of-choice')).toHaveValue('Primary: By letter');
    await page.getByRole('button', { name: 'By letter' }).click();
    await expect(page.locator('#of-choice')).toHaveValue('');
    await one.click();
    await save(page).click();
    await expect(one).toHaveCount(0);
    await page.getByRole('button', { name: 'Show the list' }).click();
    await expect(one).toBeVisible();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });
});

test.describe('a small table', () => {
  test.use({ options: { open: 3 } });
  test('what is typed in it stands in My choice, is saved with it, comes back with an earlier version, and goes on to a later step', async ({ page, app }) => {
    await app.begin();
    for (const n of [1, 2, 3, 4]) await app.save(n, 'Words');
    await page.goto(`${app.url}/destiny-quest/step-5`);
    const field = (name) => page.getByRole('textbox', { name, exact: true });
    const said = page.locator('#of-said');
    await expect(said).toHaveText('What you write under “Then and later” will appear here too.');
    await field('Then: Said').fill('Good morning, and some more words, so that they need a second line');
    await field('Then: Said').press('Enter');
    await expect(field('Later: Said')).toBeFocused();
    await field('Later: Sung').fill('A long song');
    await field('Notes').fill('Only for me');
    await expect(said).toContainText('Good morning');
    expect(await field('Then: Said').evaluate((t) => t.scrollHeight - t.clientHeight)).toBeLessThanOrEqual(1);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await page.locator('#of-choice').fill('The name');
    await save(page).click();
    await page.getByRole('button', { name: 'Yes, send it' }).click();
    await expect.poll(() => app.offering.saved.at(-1).text).toBe('The name\n\nThen\nSaid: Good morning, and some more words, so that they need a second line\n\nLater\nSung: A long song');
    await page.goto(`${app.url}/destiny-quest/step-6`);
    await expect(page.locator('.of-brought')).toHaveText('A long song');
    await page.goto(`${app.url}/destiny-quest/step-5`);
    await expect(page.locator('#of-choice')).toHaveValue('The name');
    await field('Later: Sung').fill('A short one');
    await page.locator('#of-choice').fill('Another name');
    await save(page).click();
    await page.getByRole('button', { name: 'Earlier versions (1)' }).click();
    await page.getByRole('button', { name: 'Use this again' }).click();
    await expect(page.locator('#of-choice')).toHaveValue('The name');
    await expect(field('Later: Sung')).toHaveValue('A long song');
    await expect(field('Notes')).toHaveValue('Only for me');
  });
});

test.describe('a table of three columns', () => {
  const steps = madeUpSteps.map((s) => (s.n === 5 ? { ...s, table: { title: 'Three', columns: ['One', 'Two', 'Three'], rows: ['A', 'B'] } } : s));
  test.use({ options: { open: 3, steps } });
  test('stands side by side where there is room, and one under the other where there is not', async ({ page, app }, info) => {
    await app.begin();
    for (const n of [1, 2, 3, 4]) await app.save(n, 'Words');
    await page.goto(`${app.url}/destiny-quest/step-5`);
    const at = (name) => page.getByRole('textbox', { name, exact: true }).boundingBox();
    const [one, two] = [await at('One: A'), await at('Two: A')];
    if (info.project.name === 'phone') { expect(two.y).toBeGreaterThan(one.y + one.height); expect(two.x).toBe(one.x); } else { expect(two.y).toBe(one.y); expect(two.x).toBeGreaterThan(one.x); }
    await expect(page.locator('.of-work .of-col').first()).toBeVisible({ visible: info.project.name !== 'phone' });
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await page.getByRole('textbox', { name: 'Two: B', exact: true }).fill('Something');
    await expect(page.locator('#of-said .of-table > b:not(.of-col)')).toHaveText(['B']); // empty rows are left out
  });
});

test('making the choice: one button, one question about Daniel, and the choice on top when the student comes back', async ({ page, app }) => {
  await app.begin();
  await page.goto(`${app.url}/destiny-quest/step-1`);
  const order = () => page.locator('#of-mid').evaluate((m) => [...m.children].map((c) => (c.matches('.of-main') ? 'choice' : 'step')));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const said = page.locator('#of-made');
  await save(page).click(); // nothing is written yet
  await expect(page.locator('.of-note')).toContainText('Write your choice first.');
  await notesTab(page).click();
  await page.locator('#of-notes').fill('A note of mine');
  await page.locator('#of-choice').fill('My words');
  await expect(button('Go to step 2')).toHaveCount(0);
  await save(page).click();
  await expect(save(page)).toHaveCount(0);
  await button('Not now').click();
  await expect(said).toContainText('Not sent to Daniel');
  await expect(said).toBeInViewport();
  expect(app.offering.saved.every((x) => x.text === null)).toBe(true);
  expect(await order()).toEqual(['step', 'choice']); // not at that moment
  const [top, heading] = [await said.boundingBox(), await page.locator('.of-main .of-choice-top .of-hd').boundingBox()];
  if (page.viewportSize().width > 720) expect(top.x).toBeGreaterThan(heading.x + heading.width);
  await button('Send it').click();
  await expect(said).toContainText('Sent to Daniel');
  expect(app.offering.saved.at(-1).text).toBe('My words');
  await page.waitForTimeout(1500);
  await page.reload();
  await expect.poll(order).toEqual(['choice', 'step']);
  await expect(page.locator('.of-title')).toHaveCount(1);
  await expect(page.locator('#of-notes')).toHaveValue('A note of mine');
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.locator('#of-choice').press('End');
  await page.keyboard.type(' and more'); // other words: the button is there again, and nothing goes by itself
  await expect(said).toBeEmpty();
  await expect(save(page)).toBeVisible();
  await page.locator('#of-choice').fill('My words');
  await expect(said).toContainText('Sent to Daniel');
  await button('Change my choice').click();
  expect(await order()).toEqual(['step', 'choice']);
  await page.locator('#of-choice').fill('Other words');
  await save(page).click();
  await expect(button('Not now')).toBeVisible(); // asked again, about the new words
  await expect.poll(() => app.offering.saved.at(-1).text).toBe(null);
  expect(JSON.stringify(app.offering.saved)).not.toContain('Other words');
});

test('messages with Daniel: an alert, the thread on the step, and all of them together', async ({ page, app }) => {
  await app.begin();
  app.daniel(2, 'What would small look like?', { wants_answer: true });
  await fetch(`${app.url}/api/offering`);
  await page.goto(`${app.url}/journal`);
  await page.evaluate(() => import('/alerts.js').then((m) => m.askForAlerts()));
  await expect(page.locator('.alert-notice')).toContainText('Daniel wrote to you on step 2');
  await page.locator('.alert-notice').getByRole('button', { name: 'Read and answer' }).click();
  await expect(title(page)).toContainText('Start Simple');
  await expect(page.locator('.of-thread')).toContainText('What would small look like?');
  await page.getByLabel('Write to Daniel').fill('One afternoon.');
  await page.locator('.is-daniel .of-send').click();
  await expect(page.locator('.of-dm.is-mine')).toContainText('One afternoon.');
  expect(app.offering.messages.map((m) => [m.from_daniel, Boolean(m.read_at)])).toEqual([[true, true], [false, false]]);
  await page.locator('.of-daniel').getByRole('button', { name: /^All messages/ }).click(); // in the part Messages with Daniel (D, 26 Dec 2026)
  await expect(page.locator('.of-conv')).toHaveCount(1);
  await page.getByRole('button', { name: 'Open this step' }).click();
  await expect(page.locator('.of-thread')).toBeVisible();
});

test('offline: the page is there, a choice waits, and goes up later', async ({ page, app }) => {
  await app.begin();
  app.net.down = true;
  await page.goto(`${app.url}/destiny-quest/step-1`);
  await expect(page.locator('.of-offline')).toBeVisible();
  await page.locator('#of-choice').fill('Written offline');
  await save(page).click();
  await page.getByRole('button', { name: 'Yes, send it' }).click();
  await expect(page.locator('#of-made')).toContainText('It will go to Daniel as soon as you’re online');
  expect(app.offering.saved).toEqual([]);
  app.net.down = false;
  await page.reload();
  await expect(page.locator('.of-offline')).toHaveCount(0);
  await expect.poll(() => app.offering.saved.map((x) => x.text)).toEqual(['Written offline']);
});

test.describe('every stage open', () => {
  test.use({ options: { open: 4 } });
  test('the closing screen, once every step has a choice', async ({ page, app }) => {
    await app.begin();
    for (let n = 1; n <= 7; n++) await app.save(n, n === 5 ? 'A Week of My Own' : `Made up ${n}`);
    await page.goto(`${app.url}/destiny-quest/finished`); // not yet: it opens the step to go on with
    await expect(title(page)).toContainText('The First Invitation');
    await page.locator('#of-choice').fill('Come along on Tuesday.');
    await save(page).click();
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page.locator('.of-arrived')).toContainText('Mission accomplished');
    await expect(page.locator('.of-end .of-head')).toContainText('A Week of My Own');
    await expect(page.locator('.of-end')).toContainText('Made up 1');
    await expect(page.locator('.of-end')).toContainText('There is one more call.');
    await page.clock.setFixedTime(new Date('2099-02-17T09:00:00')); // the call is over
    await page.reload();
    await expect(page.locator('.of-end')).toContainText('When you’re ready, you can share your offering');
    await expect(page.locator('.of-end')).not.toContainText('There is one more call.');
    await expect(page.locator('[data-fly="big"]')).toHaveAttribute('aria-label', '8 of 8 steps finished');
    await page.getByRole('button', { name: 'See my whole offering' }).click();
    await expect(page.locator('.of-set')).toHaveCount(4);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });
});

test.describe('a step that may wait', () => {
  test.use({ options: { open: 4 } });
  test('the next stage opens without it, the page says so, and it comes last', async ({ page, app }) => {
    app.offering.page = { ...app.offering.page, waits: [3] };
    await app.begin();
    await app.save(1, 'Made up 1');
    await page.goto(`${app.url}/destiny-quest/step-3`);
    await expect(page.locator('#of-foot')).not.toContainText('in the meantime'); // step 2 may not wait
    await app.save(2, 'Made up 2');
    await page.goto(`${app.url}/destiny-quest`);
    await expect(title(page)).toContainText('Who It’s For'); // still the next one
    await expect(page.locator('#of-foot')).toContainText('You can go on with “Shape it” in the meantime');
    await page.getByRole('button', { name: 'Go to step 4' }).click();
    await expect(title(page)).toContainText('How We Do It');
    for (const n of [4, 5]) await app.save(n, `Made up ${n}`);
    await page.goto(`${app.url}/destiny-quest`); // the student has gone on: step 3 isn't shown first any more
    await expect(title(page)).toContainText('The First Version');
    await app.save(3, 'Made up 3');
    await page.goto(`${app.url}/destiny-quest/stage-1`);
    await expect(page.locator('.of-next')).toContainText('Next is “Build it”'); // where the student is, not the stage behind them
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });
});

test('a step with “Your Turn” shows what to do and the red note, and keeps the film in writing one click away', async ({ page, app }) => {
  await app.begin();
  await page.goto(`${app.url}/destiny-quest/step-2`);
  const turn = page.locator('.of-turn');
  await expect(turn.locator('.of-hd')).toHaveText('Your Turn');
  await expect(turn.locator('.of-todo li')).toHaveCount(2);
  await expect(turn.locator('.of-todo u')).toHaveText('this one time');
  await expect(turn.locator('.of-stopnote')).toContainText('Your flashing red light');
  await expect(turn).not.toContainText('A small start is a real start.');
  await turn.getByRole('button', { name: 'The film in writing' }).click();
  await expect(turn).toContainText('A small start is a real start.');
  await page.goto(`${app.url}/destiny-quest/step-3`);
  await expect(page.locator('.of-read .of-hd').first()).toHaveText('What this step is');
});

test('the whole Quest’s mission is one click away from a step: on top of the steps, and under the archer', async ({ page, app }) => {
  await app.begin();
  await page.goto(`${app.url}/destiny-quest/step-1`);
  await page.locator('.of-peek').click();
  await expect(page.locator('.of-fold-out .of-whole')).toBeVisible();
  await page.locator('.of-rail > .of-whole:visible, .of-fold-out .of-whole:visible').first().click();
  await expect(page).toHaveURL(/\/destiny-quest\/mission$/);
  await expect(page.locator('.of-m-eb')).toContainText('the whole Quest');
  await page.getByRole('button', { name: 'Back to step 1' }).click();
  await expect(page).toHaveURL(/step-1$/);
});

test.describe('not open yet', () => {
  test.use({ options: { open: 0 } });
  test('nothing of it shows anywhere', async ({ page, app }) => {
    const asked = page.waitForResponse('**/api/offering/state');
    await page.goto(`${app.url}/journal`);
    await asked;
    await expect(page.locator('[href="/destiny-quest"]:visible')).toHaveCount(0);
    for (const list of ['alerts/settings', 'docs']) expect(JSON.stringify(await (await fetch(`${app.url}/api/${list}`)).json())).not.toContain('Destiny');
    expect((await fetch(`${app.url}/api/docs/destiny-quest`)).status).toBe(404);
    await page.goto(`${app.url}/destiny-quest`);
    await expect(page.locator('.of-one')).toContainText('isn’t open yet');
  });
});

// Design rules (design-rules.spec.js), for the stages whose colour isn't the accent's own: one action in Crimson a screen.
for (const theme of ['light', 'dark']) {
  test(`one thing in the accent, and no stray words (${theme})`, async ({ page, app }) => {
    await app.begin();
    await app.save(1, 'Words');
    for (const path of ['step-1', 'step-3', 'offering', 'messages']) {
      await page.goto(`${app.url}/destiny-quest/${path}`);
      await expect(page.locator('.of-top')).toBeVisible();
      if (path === 'step-3') await expect(page.locator('.of-more')).toBeVisible();
      if (theme === 'dark') await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      const found = await page.evaluate(() => {
        const probe = document.createElement('div');
        probe.style.color = 'var(--color-accent)';
        document.body.append(probe);
        const accent = getComputedStyle(probe).color;
        probe.remove();
        return [...document.querySelectorAll('.of-root *')].filter((node) => {
          const s = getComputedStyle(node);
          return node.checkVisibility() && !node.closest('.of-stage, .of-stages, .of-set, svg') && (s.backgroundColor === accent || (s.color === accent && getComputedStyle(node.parentElement).color !== accent));
        }).map((node) => node.outerHTML.slice(0, 80));
      });
      expect(found.length, `${path}: accent on\n${found.join('\n')}`).toBeLessThanOrEqual(1);
      expect(await page.locator('body').innerText()).not.toMatch(/\b(null|undefined|NaN|\[object Object\])\b/);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    }
  });
}

// Quests (27 Dec 2026): one line in the menu opens Your Quests, a box for each place; from inside one, small icons go to the
// others. A red dot shows where something is new.
test.describe('Quests', () => {
  const CALL = { weekday: 1, day: 'Monday', time: '18:00', tz: 'Europe/Athens', meet_url: 'https://meet.example/x' };
  const week = (number, more) => ({ group: 'SQ01', number, title: `The week ${number}`, call_on: `2026-12-${7 * number - 21}`, call: CALL, films: [], practices: [], homework: [], summary: '', ...more });
  test('one Quests in the menu opens a page with a box for each place, and small icons go from one to the others', async ({ page, app }) => {
    const weeks = [week(6, { films: [{ id: 'f1', title: 'One', duration: 60 }], summary: 'We met.' }), week(7, { label: 'INTERMISSION', intermission: true, homework: [{ text: 'Tell your life story', where: 'journal' }], call: { ...CALL, not_before: '2026-12-29' } })];
    useQuest({ weeks: async () => weeks, guide: false, cloud: null });
    await app.begin();
    const phone = page.viewportSize().width < 700;
    const line = page.locator('.sidebar-link[data-section="Quest"]');
    const box = (id) => page.locator(`.quests-box[data-quest="${id}"]`);
    const place = (id) => page.locator(`.quests-icon[data-quest="${id}"]`);
    const dot = (id) => place(id).locator('.new-dot');
    await page.goto(`${app.url}/journal`);
    await expect(page.locator('.sidebar').getByText(/Sovran Quest|Destiny Quest|Group Calls/)).toHaveCount(0);
    await expect(page.locator('.quests-switch')).toBeHidden();
    if (!phone) { await expect(line).toHaveText('Quests'); await expect(line.locator('.new-dot')).toBeVisible(); }
    // Your Quests: the four places, each with where they are and what is next.
    if (phone) await page.goto(`${app.url}/quests`); else await line.click();
    await expect(page).toHaveURL(/\/quests$/);
    await expect(page.locator('.quests-box h2')).toHaveText(['Sovran Quest', 'Destiny Quest', 'Group Calls and Replays', 'Group Circle']);
    await expect(box('sovran')).toContainText('INTERMISSION');
    await expect(box('destiny')).toContainText('0 of 8 steps decided');
    await expect(box('destiny')).not.toContainText('Start with step 1'); // no "go on" line: the whole box is the way in
    await expect(box('destiny').locator('.quests-box-logo img.logo-light')).toHaveAttribute('src', '/brand/words-destiny.svg');
    await expect(box('calls')).toContainText('Next call');
    await expect(box('destiny').locator('.new-dot')).toBeVisible(); // a stage has opened
    if (!phone) await expect(line).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.quests-switch')).toBeHidden();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    // Inside one, the icons of all four, and its dot is gone once the page was shown.
    await box('destiny').click();
    await expect(page.locator('.quests-icon')).toHaveCount(4);
    for (const [id, name] of [['sovran', 'quest-expressive'], ['destiny', 'destiny-badge'], ['calls', 'group-calls'], ['circle', 'group-circle']]) {
      await expect(place(id).locator('.icon')).toHaveAttribute('data-icon', name);
      await expect.poll(() => place(id).locator('img').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    }
    await expect(place('destiny')).toHaveAttribute('aria-current', 'page');
    await expect(dot('destiny')).toBeHidden();
    await expect(dot('sovran')).toBeVisible();
    await expect(dot('calls')).toBeHidden();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    // With the mouse on them a bar says their names; a click goes there and shuts it.
    if (!phone) {
      await expect(page.locator('.quests-bar')).toBeHidden();
      await place('sovran').hover();
      await expect(page.locator('.quests-name b')).toHaveText(['Sovran Quest', 'Destiny Quest', 'Group Calls and Replays', 'Group Circle']);
      await expect(page.locator('.quests-bar')).toBeVisible();
      await expect(page.locator('.quests-name[data-quest="destiny"]')).toContainText('0 of 8 decided');
    }
    // The Sovran Quest opens on the intermission: what there is to do, before the first call after it.
    await place('sovran').click();
    await expect(page.locator('.quests-bar')).toBeHidden();
    await expect(page.locator('.qd-tab')).toHaveText([/^To Do/]);
    await expect(page.locator('.qd-panel')).toContainText('Use the time between now and our call on Monday January 4');
    await expect(page.locator('.qd-side')).toContainText('INTERMISSION · NOW');
    await expect(dot('sovran')).toBeHidden();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    // A replay and Daniel's words arrive.
    weeks[0].replay_url = 'https://replay.example/6';
    app.daniel(1, 'I like this.');
    await page.reload();
    await expect(dot('calls')).toBeVisible();
    await expect(dot('destiny')).toBeVisible();
    await expect(dot('sovran')).toBeHidden();
    await place('calls').click();
    await expect(place('calls')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.qd-nextq')).toContainText('NEXT CALL · WEEK 7');
    await page.locator('.qd-call').first().click();
    await expect(dot('calls')).toBeHidden();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    // Group Circle has the way back too.
    await place('circle').click();
    await expect(place('circle')).toHaveAttribute('aria-current', 'page');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await page.locator('.quests-back').click();
    await expect(page.locator('.quests-box')).toHaveCount(4);
  });
  test('with only the Sovran Quest open the Destiny Quest is not named, and the others stay beside it', async ({ page, app }) => {
    app.offering.open[ME] = 0;
    useQuest({ weeks: async () => [week(6, { films: [{ id: 'f1', title: 'One', duration: 60 }] })], guide: false, cloud: null });
    await page.goto(`${app.url}/quest`);
    await expect(page.locator('.quest-title')).toBeVisible();
    await expect(page.locator('.quests-icon')).toHaveCount(3);
    await expect(page.locator('.quests-icon[data-quest="destiny"]')).toHaveCount(0);
    await page.goto(`${app.url}/quests`);
    await expect(page.locator('.quests-box h2')).toHaveText(['Sovran Quest', 'Group Calls and Replays', 'Group Circle']);
  });
});

test('the size of the page opens over the Destiny Quest title bar, not under it', async ({ page, app }) => {
  await app.begin();
  await page.goto(`${app.url}/destiny-quest`);
  await expect(title(page)).toBeVisible();
  await page.getByRole('button', { name: 'Size of this page' }).click();
  const every = page.getByRole('button', { name: 'Use this size everywhere' });
  await expect(every).toBeVisible();
  for (const what of [page.getByRole('button', { name: 'Normal' }), every]) {
    const on = await what.evaluate((n) => { const b = n.getBoundingClientRect(); const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return n === top || n.contains(top); });
    expect(on).toBe(true);
  }
  await every.click();
  await expect(page.locator('.size-box').getByRole('status')).toHaveText('Every page has this size now.');
});
