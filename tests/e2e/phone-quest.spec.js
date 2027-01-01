// Sovran Quest on go Sovran (phone/quest-new.js; the first Quest screens of 2026-11-23 went on 29 Nov 2026): the student's Quest weeks read with the
// phone's own Group Circle key; their Done and journal entries from the computer's sealed shelf; a Done or an entry made
// on the phone goes back sealed through the drop box; the transcript is read and searched; Stuck? Ask Daniel. The folder
// is served as it is; the drop box and the Sovran cloud are stood in for. Each test runs at an iPhone's size and on an
// Android phone.

import { test, expect, devices } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { seal, unseal, randomB64 } from '../../phone/seal.js';
import { fakeGroupCloud } from '../fake-group-cloud.js';

const folder = fileURLToPath(new URL('../../phone/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const DROP = 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/phone-drop';
// Notes and Journal's door (phone/read-source.js): closed, as on a student's phone, so no test reaches the real one.
const READ = 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/go-sovran-read';
const closedRead = (route) => route.fulfill({ status: 403, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"error":"closed"}' });
const GROUP = 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/group-feed';
const IPHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' };
const { defaultBrowserType: _, ...ANDROID } = devices['Pixel 7'];
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };

const SUMMARY = 'We explored wholeness as the natural state of the Sovran Self rather than something to earn, and met the Tyrant: the part of us at war with ourselves. '
  + 'Daniel walked the group through the STOP practice and how to notice the Tyrant without fighting it.';
const TRANSCRIPT = '### **00:41:05**\n**Daniel Piatek:** So this week I want you to notice the Tyrant. Not to fight it.\n### **00:41:22**\n**Ana Silva:** Mine came out at work on Tuesday.\n'
  + '### **00:41:40**\n**Daniel Piatek:** Good. Write that moment down. What did the Tyrant want from you?';
const WEEKS = [
  { number: 2, title: 'Meeting the Tyrant', call_on: '2026-11-23', practice_url: 'https://q.example.com/practice', replay_url: 'https://drive.example.com/replay2', summary: SUMMARY, transcript: TRANSCRIPT,
    homework: [{ text: 'Write in your Journal about one moment the Tyrant showed up this week.', where: 'journal' },
      { text: 'Read your Sovran Pattern report. Ask Sovran Advisor about anything you don’t understand.', where: 'advisor' },
      { text: 'Walk twenty minutes a day, without your phone.', where: 'elsewhere' }] },
  { number: 1, title: 'Wholeness', call_on: '2026-11-16', homework: [{ text: 'Sit for ten minutes each morning.', where: 'elsewhere' }], transcript: '' },
];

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

async function phone(browser, testInfo, { guide = false, weeks = WEEKS, questLinks = {}, query = '', tmarks = null } = {}) {
  const link = { box: randomB64(16), drop: randomB64(32), key: randomB64(32) };
  const phoneKey = `phone_${randomB64(32)}`;
  const cloud = fakeGroupCloud({ students: { sovran_madeupmadeupmadeupmadeup: { id: 'client-aaaaaaaaaaaa', name: 'Maya', group: 'SQ01' } },
    guides: { guide_madeupmadeupmadeupmadeupmadeup: 'Daniel' }, questWeeks: weeks, questLinks });
  if (guide) cloud.state.guidePhones.set(sha(phoneKey), 'Daniel');
  else cloud.state.phones.set(sha(phoneKey), 'client-aaaaaaaaaaaa');
  const context = await browser.newContext({ ...(testInfo.project.name === 'phone' ? ANDROID : IPHONE) });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  // What Maya's computer left on the shelf: the Group Circle key, and her Quest so far (piece 1 of Week 2: Done, one entry).
  const shelfAt = new Date(Date.now() - 3600_000).toISOString();
  const shelf = [
    { name: 'group', updated_at: shelfAt, sealed: await seal(link.key, { at: shelfAt, group: { key: phoneKey, url: GROUP } }) },
    { name: 'quest', updated_at: shelfAt, sealed: await seal(link.key, { at: shelfAt, marks: [{ week: 'SQ01-2', piece: 1, done: true, entries: 1, last: '2026-11-24' }], ...(tmarks ? { tmarks } : {}) }) },
  ];
  const notes = [];
  await page.route(READ, closedRead);
  await page.route(DROP, async (route) => {
    const msg = JSON.parse(route.request().postData());
    const reply = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
    if (msg.action === 'shelf') return reply(200, { shelf: shelf.map((it) => ({ ...it, ...(msg.have?.[it.name] === it.updated_at ? { sealed: undefined } : {}) })) });
    if (msg.action === 'drop') { notes.push(await unseal(link.key, msg.sealed)); return reply(200, { ok: true }); }
    return reply(400, { error: `Unknown action: ${msg.action}` });
  });
  await context.route(`${GROUP}**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const answer = await cloud.fetcher(req.url(), { method: req.method(), headers: { authorization: req.headers().authorization }, body: req.postData() });
    const picture = req.url().includes('/picture/');
    return route.fulfill({ status: answer.status, headers: { ...CORS, 'content-type': picture ? 'image/jpeg' : 'application/json' }, body: picture ? Buffer.from(await answer.arrayBuffer()) : await answer.text() });
  });
  await context.addInitScript(() => { try { localStorage.setItem('sovran.phone.setup-seen', '1'); } catch { /* not yet */ } });
  await context.addInitScript(() => { try { sessionStorage.setItem('sovran.phone.splash-seen', '1'); } catch { /* not yet */ } }); // past the splash screen
  await page.goto(`${origin}/${query}#v1.${link.box}.${link.drop}.${link.key}`);
  return { page, context, cloud, errors, notes };
}

test('the first screen (the owner\'s sketch, 30 Nov 2026): Sovran Quest with Group Circle in one box, then Ask my Sovran Advisor and My Reports in one box', async ({ browser }, testInfo) => {
  const { page, context, errors } = await phone(browser, testInfo);
  try {
    await expect(page.locator('#quest-tile')).toBeVisible();
    await expect(page.locator('.choice:visible strong')).toHaveText(['Sovran Quest', 'Group Circle', 'Ask my Sovran Advisor', 'My Reports']);
    await expect(page.locator('#quest-line')).toHaveText('Week 2 · 1 of 3 done');
    const box = (id) => page.locator(id).evaluate((t) => { const r = t.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
    const [form, quest, group, ask, reports] = await Promise.all(['#form', '#quest-tile', '#group-circle', '#ask', '#my-reports'].map(box));
    // Top to bottom: writing box, Quest, Group Circle right under it, then the Advisor and My Reports.
    expect(form[1]).toBeLessThan(quest[1]);
    expect(group[1]).toBe(quest[1] + quest[3]); // joined: Group Circle starts where Sovran Quest ends
    expect(quest[2]).toBe(group[2]);
    expect(ask[1]).toBeGreaterThan(group[1] + group[3]);
    expect(reports[1]).toBe(ask[1] + ask[3]);
    expect(reports[2]).toBe(ask[2]);
    expect(Math.abs(reports[3] - ask[3])).toBeLessThanOrEqual(1); // the same height, less the line between them
    // The Quest's box has a Violet stripe down its left side; its name is in Sora, the heading letter of brand guide v4 (1 Jan 2027).
    await expect(page.locator('.home-quest')).toHaveCSS('border-left-color', 'rgb(115, 59, 196)');
    await expect(page.locator('.home-quest-name')).toHaveCSS('font-family', /Sora/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test('no Quest weeks for the group: no Sovran Quest square; Daniel’s own phone sees the weeks without Done or the starts', async ({ browser }, testInfo) => {
  const none = await phone(browser, testInfo, { weeks: [] });
  try {
    await expect(none.page.locator('#group-circle')).toBeVisible();
    await none.page.waitForTimeout(400);
    await expect(none.page.locator('#quest-tile')).toBeHidden();
    expect(none.errors).toEqual([]);
  } finally { await none.context.close(); }
  // Daniel's own phone opens the new Quest (quest-new.js); with no films or practices in the weeks yet, sample weeks.
  const { page, context, errors } = await phone(browser, testInfo, { guide: true });
  try {
    await expect(page.locator('#quest-line')).toHaveText('Week 2');
    // Daniel sees Stuck? Ask Daniel as students do (29 Nov 2026); his own question isn't sent, as it would come to him.
    await page.locator('#ask-daniel').click();
    await page.getByLabel('Your question for Daniel').fill('Where do I start?');
    await page.getByRole('button', { name: 'Send to Daniel' }).click();
    await expect(page.locator('#toast')).toContainText('This is what a student sees.');
    // The square opens on the first screen (the owner, 30 Nov 2026): the Quest's logo, Your Weeks and Group Calls.
    await page.locator('#quest-tile').click();
    await expect(page.locator('.qn-title')).toHaveText('Sovran Quest');
    await expect(page.locator('.qn-logo img')).toHaveAttribute('src', 'brand/logo-sovran.svg'); // the logo of brand v4 (1 Jan 2027)
    await expect.poll(() => page.locator('.qn-logo img').evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true);
    await expect(page.locator('.qn-wl .qn-n')).toHaveText(['WEEK 0', 'WEEK 1', 'WEEK 2 · THIS WEEK']);
    // The weeks' labels are the Quest's Violet, on bright boxes over light grey (26 Dec 2026; Gold on violet before).
    expect(await page.locator('.qn-wl:not(.qn-now) .qn-n').first().evaluate((n) => getComputedStyle(n).color)).toBe('rgb(115, 59, 196)');
    // Group Circle has a row here too, under Group Calls (the owner, 30 Nov 2026), and back comes to this screen.
    await expect(page.locator('.qn-ph b')).toHaveText(['YOUR WEEKS', 'GROUP CALLS', 'GROUP CIRCLE']);
    await page.locator('.qn-circle').click();
    await expect(page.getByRole('heading', { name: 'Group Circle' })).toBeVisible();
    await expect(page.locator('#qn')).toBeHidden();
    await page.goBack();
    await expect(page.locator('.qn-title')).toHaveText('Sovran Quest');
    await page.locator('.qn-wl.qn-now').click();
    await expect(page.locator('.qn-title')).toHaveText('Meeting the Tyrant');
    await expect(page.locator('.qn-sample')).toBeVisible();
    await expect(page.locator('.qn-film')).toHaveCount(3);
    await page.getByRole('button', { name: 'Back to Sovran Quest' }).click();
    await expect(page.locator('.qn-title')).toHaveText('Sovran Quest');
    await page.getByRole('button', { name: 'Back to go Sovran' }).click();
    await expect(page.locator('#quest-tile')).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

// The Quest as a student sees it (the only Quest since 29 Nov 2026): a week with its films, its daily practice and its homework.
const dayAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const CALL = { weekday: 1, day: 'Monday', time: '18:00', tz: 'Europe/Athens', meet_url: 'https://meet.example/sample-quest-call' };
const NEW_WEEKS = [
  { ...WEEKS[0], call_on: dayAgo(7), call: CALL,
    films: [{ id: 'f1', title: 'Welcome to Week 2', duration: 360, chapters: [] },
      { id: 'f2', title: 'Meeting the Tyrant', duration: 2520, chapters: [{ at: 0, title: 'The War Inside' }, { at: 360, title: 'Where the Tyrant Comes From' }] }],
    practices: [{ id: 'p1', name: 'STOP Training', how: 'Anchor, Throne, Breathe.\nKeep returning to your Anchor.', per_day: 3, picture: 'stop', colour: '#C71F42' }] },
  { ...WEEKS[1], call_on: dayAgo(14), call: CALL, practices: [{ id: 'p1', name: 'STOP Training', how: '', per_day: 3, picture: 'stop', colour: '#C71F42' }] },
  { number: 3, title: 'Not yet', call_on: dayAgo(-7), opens_at: new Date(Date.now() + 7 * 86_400_000).toISOString(), homework: [] }, // never shown before it opens
];

// A piece of homework has How to do it, as a daily practice has (D, 20 Dec 2026: "the same fields as the 'Every day'").
test('a piece of homework shows its How to do it words, and its film opens as a practice\'s does', async ({ browser }, testInfo) => {
  const withHow = [{ ...NEW_WEEKS[0], homework: NEW_WEEKS[0].homework.map((h, i) => (i === 1 ? { ...h, how: 'No phone.\nJust walk.', how_film: { id: 'h2', title: 'Walking with Daniel', duration: 240 } } : h)) }, ...NEW_WEEKS.slice(1)];
  const { page, context, errors } = await phone(browser, testInfo, { guide: true, weeks: withHow });
  try {
    await page.locator('#quest-tile').click();
    await page.locator('.qn-wl.qn-now').click();
    await page.getByRole('tab', { name: /This week/ }).click();
    await expect(page.locator('.qn-card-how')).toHaveText(['No phone.\nJust walk.'], { useInnerText: true });
    expect(await page.locator('.qn-card.qn-kind').first().evaluate((n) => getComputedStyle(n).borderLeftColor)).toBe('rgb(255, 196, 0)'); // the Journal's amber stripe is really there (a straight stripe since 1 Jan 2027)
    await expect(page.locator('.qn-card').nth(0).getByRole('button', { name: 'How to do it ›' })).toHaveCount(0);
    await page.locator('.qn-card').nth(1).getByRole('button', { name: 'How to do it ›' }).click();
    await expect(page.locator('.qn-detail')).toHaveText('HOMEWORK 2');
    await expect(page.locator('.qn-how-words')).toHaveText('No phone.\nJust walk.', { useInnerText: true });
    await expect(page.locator('.qn-player b')).toHaveText('Walking with Daniel');
    await page.getByRole('button', { name: '‹ Mark it done' }).click();
    await expect(page.locator('.qn-card-how')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/\bnull\b|\bundefined\b/);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

// Daniel's own phone with real weeks (29 Nov 2026, the owner: "have mine mirror the students' experience"): the square
// counts his Done as a student's does. His Done stays on his phone (his computer keeps no Done of his own).
test('Daniel’s phone counts his Done under the Sovran Quest square, as a student’s does', async ({ browser }, testInfo) => {
  const { page, context, errors } = await phone(browser, testInfo, { guide: true, weeks: NEW_WEEKS });
  try {
    await expect(page.locator('#quest-line')).toHaveText('Week 2 · 0 of 3 done');
    await page.locator('#quest-tile').click();
    await page.locator('.qn-wl.qn-now').click(); // the square opens on Your Weeks; this week is one tap away
    await expect(page.locator('.qn-sample')).toHaveCount(0);
    await page.getByRole('tab', { name: /This week/ }).click();
    await page.locator('.qn-tk').nth(1).click();
    await expect(page.locator('.qn-tk').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Back to Sovran Quest' }).click();
    await page.getByRole('button', { name: 'Back to go Sovran' }).click();
    await expect(page.locator('#quest-line')).toHaveText('Week 2 · 1 of 3 done');
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test('the new Quest: this week\'s lessons, ticks for the day, Done goes to the computer, Group Calls, Stuck? Ask Daniel on the first screen', async ({ browser }, testInfo) => {
  const { page, context, cloud, errors, notes } = await phone(browser, testInfo, { weeks: NEW_WEEKS });
  try {
    // Stuck? Ask Daniel sits on go Sovran's first screen.
    await expect(page.locator('#ask-daniel')).toBeVisible();
    await page.locator('#ask-daniel').click();
    await page.getByLabel('Your question for Daniel').fill('Where do I start?');
    await page.getByRole('button', { name: 'Send to Daniel' }).click();
    await expect(page.locator('#toast')).toContainText('Sent to Daniel');
    expect(cloud.state.tells.at(-1)).toMatchObject({ kind: 'question', why: 'Where do I start?', context: { from: 'go Sovran', quest: 'Sovran Quest · Week 2' } });

    // The square opens on Your Weeks; this week opens on its Lessons; Week 3 is not there yet.
    await page.locator('#quest-tile').click();
    await page.locator('.qn-wl.qn-now').click(); // the square opens on Your Weeks; this week is one tap away
    await expect(page.locator('.qn-eyebrow')).toHaveText('WEEK 2 MISSIONS');
    await expect(page.locator('.qn-title')).toHaveText('Meeting the Tyrant');
    await expect(page.locator('.qn-sample')).toHaveCount(0);
    await expect(page.locator('.qn-film b')).toHaveText(['Welcome to Week 2', 'Meeting the Tyrant']);
    // The student's own Watched tick (27 Dec 2026): ticked on this phone, without opening the lesson.
    await page.getByRole('button', { name: 'Welcome to Week 2: not watched yet' }).click();
    await expect(page.getByRole('button', { name: 'Welcome to Week 2: watched' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.qn-title')).toHaveText('Meeting the Tyrant');

    // Every day: tick the first time on the first day, then take it back.
    await page.getByRole('tab', { name: /Every day/ }).click();
    // The heading names the first and last day shown (the week began on its Monday call; the test's call date moves).
    const dayName = (n) => ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'][new Date(`${dayAgo(7)}T12:00:00`).getDay() + n > 6 ? (new Date(`${dayAgo(7)}T12:00:00`).getDay() + n) % 7 : new Date(`${dayAgo(7)}T12:00:00`).getDay() + n];
    await expect(page.locator('.qn-ph b').filter({ hasText: 'THE DAILY PRACTICE' })).toHaveText(`THE DAILY PRACTICE, ${dayName(0)} TO ${dayName(4)}`);
    // The words the guide wrote under the practice show under it, line breaks kept (15 Dec 2026).
    await expect(page.locator('.qn-prac-how')).toHaveText('Anchor, Throne, Breathe.\nKeep returning to your Anchor.', { useInnerText: true });
    await page.locator('.qn-d').first().click();
    const first = page.getByRole('button', { name: 'STOP Training: time 1' });
    await first.click();
    await expect(page.getByRole('button', { name: 'STOP Training: time 1, done' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('tab', { name: /Every day/ })).toContainText('1/15');
    await page.getByRole('button', { name: 'STOP Training: time 1, done' }).click();
    await expect(page.getByRole('tab', { name: /Every day/ })).toContainText('0/15');

    // This week: piece 1 is Done from the computer; Done on piece 2 goes back to the computer.
    await page.getByRole('tab', { name: /This week/ }).click();
    const done = page.locator('.qn-tk');
    await expect(done).toHaveCount(3);
    await expect(done.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await done.nth(1).click();
    await expect(done.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => notes.find((n) => n.kind === 'quest_done')).toMatchObject({ group: 'SQ01', number: 2, piece: 2, on: true });
    // and the mark (only the mark) goes to the cloud for Daniel's summary of each student
    await expect.poll(() => [...(cloud.state.marks.values().next().value ?? new Map())]).toEqual([['SQ01-2|homework|2', true]]);

    // Group Calls: the list, then one call with its summary and transcript.
    await page.getByRole('button', { name: 'Group Calls ›' }).click();
    await expect(page.locator('.qn-title')).toHaveText('Group Calls');
    await expect(page.locator('.qn-call b')).toHaveText(['Meeting the Tyrant']); // Week 1's call has no summary, replay or transcript
    await page.locator('.qn-call').click();
    await expect(page.locator('.qn-summary')).toContainText('met the Tyrant');
    await expect(page.getByRole('link', { name: 'Watch the replay ↗' })).toHaveAttribute('href', 'https://drive.example.com/replay2');
    // The transcript is folded shut under the call; opened, it reads and searches.
    await expect(page.locator('.qn-trbody')).toBeHidden();
    await page.locator('.qn-fold').click();
    await expect(page.locator('.qn-fold')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.qn-lines p')).toHaveCount(3);
    await page.locator('.qn-search').fill('tyrant');
    await expect(page.locator('.qn-found')).toHaveText('Found in 2 places');
    await page.locator('.qn-search').fill('');
    await expect(page.locator('.qn-found')).toHaveText('');

    // Select words: Highlight keeps them marked; Comment adds a note to them; Save to my Inbox sends them to the computer.
    const select = (line, words) => page.evaluate(([n, w]) => {
      const said = document.querySelectorAll('.qn-lines .qn-said')[n];
      const node = [...said.childNodes].find((c) => c.nodeType === 3 && c.data.includes(w));
      const at = node.data.indexOf(w);
      const range = document.createRange(); range.setStart(node, at); range.setEnd(node, at + w.length);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
    }, [line, words]);
    const bar = page.getByRole('toolbar', { name: 'The words you selected' });
    await select(0, 'notice the Tyrant');
    await expect(bar).toBeVisible();
    await bar.getByRole('button', { name: 'Highlight' }).click();
    await expect(page.locator('mark.qn-hl')).toHaveText(['notice the Tyrant']);
    await expect(bar).toBeHidden();
    await select(1, 'came out at work');
    await bar.getByRole('button', { name: 'Comment' }).click();
    await page.getByRole('textbox', { name: 'Your comment' }).fill('Mine too, on Monday.');
    await page.getByRole('button', { name: 'Save comment' }).click();
    await expect(page.locator('mark.qn-hl-note')).toHaveText('came out at work');
    // Both go to the computer, sealed (2026-12-04: the highlights follow the student).
    await expect.poll(() => notes.filter((n) => n.kind === 'quest_tmark').map((n) => [n.op, n.k, n.quote, n.comment]))
      .toEqual([['add', 'SQ01-2', 'notice the Tyrant', ''], ['add', 'SQ01-2', 'came out at work', 'Mine too, on Monday.']]);
    await page.locator('mark.qn-hl-note').click(); // a highlight opens its comment again
    await expect(page.getByRole('textbox', { name: 'Your comment' })).toHaveValue('Mine too, on Monday.');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await select(2, 'What did the Tyrant want from you?');
    await bar.getByRole('button', { name: 'Save to my Inbox' }).click();
    await page.getByRole('textbox', { name: 'Your thought' }).fill('Ask this every time.');
    await page.locator('#sheet').getByRole('button', { name: 'Save to my Inbox' }).click();
    await expect.poll(() => notes.find((n) => n.body?.includes('What did the Tyrant'))).toMatchObject({ world: 'inner',
      body: '“What did the Tyrant want from you?”\n\nFrom the Week 2 group call of my Sovran Quest (Meeting the Tyrant), Daniel Piatek at 00:41:40.\n\nAsk this every time.' });
    // Searching keeps the highlights; they are still there when the call is opened again.
    await page.locator('.qn-search').fill('tyrant');
    await expect(page.locator('mark.qn-hl')).toHaveCount(3); // "notice the " and "Tyrant" (split by the search mark), and the comment
    await page.goBack();
    await page.locator('.qn-call').click();
    await page.locator('.qn-fold').click();
    await expect(page.locator('mark.qn-hl')).toHaveText(['notice the Tyrant', 'came out at work']);

    // Back, all the way: Group Calls, the week, the weeks (no Week 3), go Sovran.
    await page.goBack(); await page.goBack();
    await expect(page.locator('.qn-eyebrow')).toHaveText('WEEK 2 MISSIONS');
    await page.getByRole('button', { name: 'Back to Sovran Quest' }).click();
    await expect(page.locator('.qn-wl b')).toHaveText(['Wholeness', 'Meeting the Tyrant', 'Group Calls', 'Group Circle']);
    await page.getByRole('button', { name: 'Back to go Sovran' }).click();
    await expect(page.locator('#quest-tile')).toBeVisible();
    await expect(page.locator('#quest-line')).toHaveText('Week 2 · 2 of 3 done'); // the square counts the Done
    // Nothing of the Quest before it: no old screens, no practice link.
    await expect(page.locator('#quest, #quest-write, #quest-transcript')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/Open today’s practice|Xperiencify/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

// The highlights follow the student (2026-12-04, the owner: "ok, build it"): one made on the computer shows on the phone
// from the sealed shelf; changed or removed here, the change goes to the computer as a sealed note and shows at once.
test('a highlight made on the computer shows on the phone, and a change made here goes back', async ({ browser }, testInfo) => {
  const at = '2026-12-04T09:00:00.000Z';
  const tmarks = { 'SQ01-2': [{ id: 'c1', quote: 'notice the Tyrant', prefix: '', suffix: '', comment: 'From my computer', at, updated_at: at }] };
  const { page, context, errors, notes } = await phone(browser, testInfo, { weeks: NEW_WEEKS, tmarks });
  try {
    await page.locator('#quest-tile').click();
    await page.locator('.qn-wl.qn-now').click();
    await page.getByRole('button', { name: 'Group Calls ›' }).click();
    await page.locator('.qn-call').click();
    await page.locator('.qn-fold').click();
    await expect(page.locator('mark.qn-hl-note')).toHaveText('notice the Tyrant');
    await page.locator('mark.qn-hl-note').click();
    await expect(page.getByRole('textbox', { name: 'Your comment' })).toHaveValue('From my computer');
    await page.getByRole('textbox', { name: 'Your comment' }).fill('Changed on my phone');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => notes.filter((n) => n.kind === 'quest_tmark').map((n) => [n.op, n.k, n.id, n.comment])).toEqual([['comment', 'SQ01-2', 'c1', 'Changed on my phone']]);
    await page.locator('mark.qn-hl-note').click();
    await expect(page.getByRole('textbox', { name: 'Your comment' })).toHaveValue('Changed on my phone');
    await page.getByRole('button', { name: 'Remove highlight' }).click();
    await page.getByRole('button', { name: 'Tap again to remove' }).click();
    await expect(page.locator('mark.qn-hl')).toHaveCount(0);
    await expect.poll(() => notes.filter((n) => n.kind === 'quest_tmark').map((n) => n.op)).toEqual(['comment', 'remove']);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test('the homework and the summary show as Daniel formatted them', async ({ browser }, testInfo) => {
  const weeks = [{ ...NEW_WEEKS[0],
    summary: 'We met the *Tyrant*.\n\n- Notice it\n- [Name it]{.underline}',
    homework: [{ text: 'Write about **[one moment]{.c-violet}** the Tyrant [showed up]{.hl-yellow}.', where: 'journal' },
      { text: 'Ask about ~~it~~ [your pattern](https://example.com/p) and <b>this</b>.', where: 'advisor' },
      { text: '**[SELF-COMMAND]{.c-grey}**\\\nNotice one moment.\n\n- Breathe\\\n  and wait', where: 'journal' }] }];
  const { page, context, errors } = await phone(browser, testInfo, { weeks });
  try {
    await page.locator('#quest-tile').click();
    await page.locator('.qn-wl.qn-now').click(); // the square opens on Your Weeks; this week is one tap away
    await page.getByRole('tab', { name: /This week/ }).click();
    const pieces = page.locator('.qn-card .qn-rich');
    await expect(pieces.nth(0)).toHaveText('Write about one moment the Tyrant showed up.');
    await expect(pieces.nth(0).locator('strong .fc-violet')).toHaveText('one moment');
    await expect(pieces.nth(0).locator('mark.hl-yellow')).toHaveText('showed up');
    await expect(pieces.nth(1).locator('s')).toHaveText('it');
    await expect(pieces.nth(1).getByRole('link', { name: 'your pattern' })).toHaveAttribute('href', 'https://example.com/p');
    await expect(pieces.nth(1)).toContainText('<b>this</b>'); // shown as words, never as HTML
    // A line break after a heading (Shift-Enter on the computer) is a line break, never a "\\" (2026-11-24, the owner's wish).
    await expect(pieces.nth(2)).not.toContainText('\\');
    await expect(pieces.nth(2).locator('p').first()).toHaveText('SELF-COMMANDNotice one moment.');
    await expect(pieces.nth(2).locator('p br')).toHaveCount(1);
    await expect(pieces.nth(2).locator('li')).toHaveText('Breatheand wait');
    await page.getByRole('button', { name: 'Group Calls ›' }).click();
    await page.locator('.qn-call').click();
    await expect(page.locator('.qn-summary em')).toHaveText('Tyrant');
    await expect(page.locator('.qn-summary li')).toHaveText(['Notice it', 'Name it']);
    await expect(page.locator('.qn-summary li u')).toHaveText('Name it');
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

// Daniel's preview of a week (quest-preview.html, 2026-11-28): APP Daniel sends the weeks by message; the new Quest's own
// screens show them as a student sees them, to click through; nothing is sent anywhere.
// A lesson plays through hls.js wherever the browser has MediaSource (an Android phone said it could play the stream itself,
// then showed a broken film: the owner's phone, 29 Nov 2026); only a phone without it (an iPhone) uses its own player.
test('a lesson plays through hls.js on Android, and with the phone’s own player only where there is no MediaSource', async ({ browser }, testInfo) => {
  const weeks = [{ ...NEW_WEEKS[0], films: [{ id: 'f1', title: 'Welcome to Week 2', duration: 360, chapters: [], playback_id: 'pid123', token: 'tok', thumb: '' }] }];
  for (const noMse of [false, true]) {
    const { page, context, errors } = await phone(browser, testInfo, { weeks });
    try {
      await page.route('https://cdn.jsdelivr.net/npm/hls.js@*/dist/hls.min.js', (route) => route.fulfill({ contentType: 'text/javascript',
        body: 'window.Hls = class { static isSupported() { return true; } loadSource(s) { window.hlsSource = s; } attachMedia() {} destroy() {} };' }));
      await page.route('https://stream.mux.com/**', (route) => route.fulfill({ status: 404, body: '' }));
      if (noMse) await page.evaluate(() => { delete window.MediaSource; HTMLMediaElement.prototype.canPlayType = () => 'maybe'; });
      else await page.evaluate(() => { HTMLMediaElement.prototype.canPlayType = () => 'maybe'; }); // as Chrome on Android answers
      await page.locator('#quest-tile').click();
      await page.locator('.qn-wl.qn-now').click(); // the square opens on Your Weeks; this week is one tap away
      await page.locator('.qn-film').first().click();
      if (noMse) {
        await expect(page.locator('video.qn-video')).toHaveAttribute('src', 'https://stream.mux.com/pid123.m3u8?token=tok');
        expect(await page.evaluate(() => window.hlsSource ?? null)).toBeNull();
      } else {
        await expect.poll(() => page.evaluate(() => window.hlsSource ?? null)).toBe('https://stream.mux.com/pid123.m3u8?token=tok');
        await expect(page.locator('video.qn-video')).not.toHaveAttribute('src', /m3u8/);
      }
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  }
});

// A lesson's words (2026-12-04, the owner's wish): Daniel's script under the film, from the cloud only when opened; a
// chapter's name over its paragraphs; a time plays from there; words are highlighted under the lesson's own key.
test('a lesson shows its words: a time plays from there, words can be highlighted', async ({ browser }, testInfo) => {
  const FILM = '0b9f6c1e-2d3a-4f5b-8c7d-9e0f1a2b3c4d';
  const weeks = [{ ...NEW_WEEKS[0], films: [{ id: FILM, title: 'Center of the Head', duration: 195, chapters: [{ at: 0, title: 'Where it is' }, { at: 30, title: 'Finding it' }] }, ...NEW_WEEKS[0].films],
    film_transcripts: { [FILM]: [{ at: 0, text: 'An aspect of your STOP training is called the Center of the Head.', chapter: 'Where it is' },
      { at: 31.5, text: 'So it is right about here, and back a little bit.' }] } }];
  const { page, context, errors } = await phone(browser, testInfo, { weeks });
  try {
    await page.locator('#quest-tile').click();
    await page.locator('.qn-wl.qn-now').click();
    await page.locator('.qn-film').first().click();
    // Under the film: the chapters, then the transcript, each shut until tapped.
    const folds = page.locator('.qn-lesson > .qn-trfold');
    await expect(folds.locator('.qn-fold b')).toHaveText(['THE CHAPTERS OF THIS LESSON', 'THE TRANSCRIPT']);
    await expect(page.locator('.qn-ch')).toHaveCount(2);
    await expect(page.locator('.qn-ch').first()).toBeHidden();
    await folds.nth(0).locator('.qn-fold').click();
    await expect(page.locator('.qn-ch').first()).toBeVisible();
    await folds.nth(0).locator('.qn-fold').click();
    await expect(page.locator('.qn-ch').first()).toBeHidden();
    const fold = folds.nth(1);
    await fold.locator('.qn-fold').click();
    await expect(page.locator('.qn-lesson')).toHaveClass(/qn-lesson-reading/);
    await expect(fold.locator('h3.qn-trch')).toHaveText(['Where it is']);
    await expect(fold.locator('.qn-at-go')).toHaveText(['0:00', '0:31']);
    await expect(fold.getByPlaceholder('Search the lesson')).toBeVisible();
    await fold.locator('.qn-at-go').nth(1).click();
    expect(await page.locator('video.qn-video').evaluate((v) => v.currentTime)).toBe(31);
    // The paragraph being said is marked.
    await page.locator('video.qn-video').dispatchEvent('timeupdate');
    await expect(fold.locator('p.qn-lsn.qn-now .qn-said')).toHaveText('So it is right about here, and back a little bit.');
    // Select words and Highlight: kept on this phone under the lesson's key.
    const words = fold.locator('p.qn-lsn .qn-said').nth(1);
    await words.evaluate((node) => {
      const text = node.firstChild;
      const r = document.createRange(); r.setStart(text, 3); r.setEnd(text, 23);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      document.dispatchEvent(new Event('selectionchange'));
    });
    await words.dispatchEvent('touchend').catch(() => {});
    await words.dispatchEvent('mouseup').catch(() => {});
    await page.locator('.qn-pick').getByRole('button', { name: 'Highlight' }).click();
    await expect(fold.locator('mark.qn-hl')).toHaveText('it is right about here');
    const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('sovran.phone.qn-mark')).map((k) => localStorage.getItem(k)).join(' '));
    expect(kept).toContain(`SQ01-2~${FILM}`);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

// A lesson's own cover (2026-11-29, the owner's wish): fetched once with the phone's key from the cloud's picture store, on
// the list and as the player's picture; Mux's frame only for a film without one.
test('a lesson shows its own cover on the list and before it plays; Mux’s frame only without one', async ({ browser }, testInfo) => {
  const cover = 'SQ01/AbCdEfGhIjKlMnOpQrStUv.jpg';
  const weeks = [{ ...NEW_WEEKS[0], films: [{ id: 'f1', title: 'Welcome to Week 2', duration: 360, chapters: [], playback_id: 'pid1', token: 'tok', thumb: 'th1', cover },
    { id: 'f2', title: 'Meeting the Tyrant', duration: 600, chapters: [], playback_id: 'pid2', token: 'tok', thumb: 'th2' }] }];
  const { page, context, cloud, errors } = await phone(browser, testInfo, { weeks });
  cloud.state.pictures.set(cover, fs.readFileSync('public/tour/sovran-go/cover.jpg'));
  try {
    await page.route('https://image.mux.com/**', (route) => route.fulfill({ status: 404, body: '' }));
    await page.route('https://stream.mux.com/**', (route) => route.fulfill({ status: 404, body: '' }));
    await page.route('https://cdn.jsdelivr.net/**', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.Hls = class { static isSupported() { return false; } };' }));
    await page.locator('#quest-tile').click();
    await page.locator('.qn-wl.qn-now').click(); // the square opens on Your Weeks; this week is one tap away
    const thumbs = page.locator('.qn-thumb');
    await expect.poll(() => thumbs.nth(0).evaluate((t) => t.style.backgroundImage)).toMatch(/^url\("blob:/);
    expect(await thumbs.nth(1).evaluate((t) => t.style.backgroundImage)).toBe('url("https://image.mux.com/pid2/thumbnail.jpg?token=th2")');
    await page.locator('.qn-film').first().click();
    await expect(page.locator('video.qn-video')).toHaveAttribute('poster', /^blob:/);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test('the preview page: the weeks come by message and show on the new Quest screens, to click through', async ({ browser }, testInfo) => {
  const context = await browser.newContext({ ...(testInfo.project.name === 'phone' ? ANDROID : IPHONE) });
  const page = await context.newPage();
  const errors = [];
  const out = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => { if (!req.url().startsWith(origin)) out.push(req.url()); });
  try {
    await page.goto(`${origin}/quest-preview.html`);
    await expect(page.locator('#wait')).toHaveText('Opening the preview…');
    const weeks = NEW_WEEKS.slice(0, 2).map(({ transcript, opens_at: _o, ...w }) => ({ group: 'SQ01', ...w, has_transcript: Boolean(transcript) }));
    // A message of another kind is not taken.
    await page.evaluate(() => postMessage({ kind: 'something-else', weeks: [] }, '*'));
    await page.evaluate(([w, t]) => postMessage({ kind: 'sovran-quest-preview', weeks: w, transcripts: t }, '*'), [weeks, { 2: TRANSCRIPT }]);
    await expect(page.locator('.qn-eyebrow')).toHaveText('WEEK 2 MISSIONS');
    await expect(page.locator('#wait')).toBeHidden();
    await expect(page.locator('.qn-film b')).toHaveText(['Welcome to Week 2', 'Meeting the Tyrant']);
    await page.getByRole('tab', { name: /Every day/ }).click();
    await page.getByRole('button', { name: 'STOP Training: time 1' }).click();
    await expect(page.getByRole('tab', { name: /Every day/ })).toContainText(/1\/\d+/);
    await page.getByRole('tab', { name: /This week/ }).click();
    await page.locator('.qn-tk').first().click();
    await expect(page.locator('.qn-tk').first()).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Group Calls ›' }).click();
    await page.locator('.qn-call').click();
    await page.locator('.qn-fold').click();
    await expect(page.locator('.qn-lines p')).toHaveCount(3);
    // Back, past the list of weeks: the preview opens the week again and never leaves the Quest.
    await page.goBack(); await page.goBack();
    await expect(page.locator('.qn-eyebrow')).toHaveText('WEEK 2 MISSIONS');
    await page.getByRole('button', { name: 'Back to Sovran Quest' }).click();
    await expect(page.locator('.qn-wl b')).toHaveText(['Wholeness', 'Meeting the Tyrant', 'Group Calls']);
    await page.getByRole('button', { name: 'Back to go Sovran' }).click();
    await expect(page.locator('.qn-eyebrow')).toHaveText('WEEK 2 MISSIONS');
    expect(await page.evaluate(() => localStorage.length)).toBe(0); // nothing kept
    expect(out.filter((u) => !u.startsWith('https://cdn.jsdelivr.net/'))).toEqual([]); // nothing sent
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

// Training Reminders (2026-11-28, sketch screen 6): three times, Monday to Friday, to begin with and sent to the cloud
// once; days and a 4th training are picked on the phone; each extra training and reminded weekend day gets its rings on
// Every day; a STOP Training tick is said to the cloud (so that time isn't reminded); a reminder's tap opens Every day.
// Last week, Monday to Sunday: the call was on the Monday.
const lastMonday = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const REMIND_WEEKS = [{ ...NEW_WEEKS[0], call_on: lastMonday }, NEW_WEEKS[1]];
test('Training Reminders: the times go to the cloud, a 4th training and the weekend add rings, a tick is said, a reminder opens Every day', async ({ browser }, testInfo) => {
  const { page, context, cloud, errors } = await phone(browser, testInfo, { weeks: REMIND_WEEKS, query: '?quest=new' });
  try {
    const mine = () => [...cloud.state.reminders.values()][0];
    await context.grantPermissions(['notifications'], { origin }); // alerts may be asked for, but none kept on this phone yet
    await expect.poll(mine).toMatchObject({ remind: true, days: [1, 2, 3, 4, 5], times: ['08:00', '13:00', '20:00'] });
    await page.locator('#quest-tile').click();
    await page.locator('.qn-wl.qn-now').click(); // the square opens on Your Weeks; this week is one tap away
    await page.getByRole('tab', { name: /Every day/ }).click();
    await expect(page.locator('.qn-d')).toHaveCount(5);
    await expect(page.locator('.qn-remrow')).toContainText('8 AM · 1 PM · 8 PM');
    await page.locator('.qn-remrow').click();
    await expect(page.locator('.qn-remh')).toHaveText('Training Reminders');
    await expect(page.getByRole('switch', { name: 'Remind me' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('.qn-time')).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'Allow alerts' })).toBeVisible(); // alerts not yet allowed on this phone
    // Once alerts are on, the screen says so (the owner, 28 Nov: a stray "null" stood there).
    await page.evaluate(() => { navigator.serviceWorker.getRegistration = async () => ({ pushManager: { getSubscription: async () => ({ endpoint: 'https://push.example/x' }) } }); });
    await page.getByRole('button', { name: 'Back to Every day' }).click();
    await page.locator('.qn-remrow').click();
    await expect(page.locator('#qn-alerts')).toHaveText('✓ Alerts on. Reminders come at your times.');
    await expect(page.locator('#qn-alerts')).not.toContainText('null');

    // A 4th training, a later 2nd, and the weekend.
    await page.getByRole('button', { name: /Add a training/ }).click();
    await expect(page.locator('.qn-time')).toHaveCount(4);
    await page.getByLabel('2nd training').fill('14:30');
    await page.getByLabel('2nd training').dispatchEvent('change');
    await page.getByRole('button', { name: 'Saturday' }).click();
    await page.getByRole('button', { name: 'Sunday' }).click();
    await expect.poll(mine).toMatchObject({ remind: true, days: [0, 1, 2, 3, 4, 5, 6], times: ['08:00', '14:30', '20:00', '21:00'] });
    // The extra one can be taken away again, and put back.
    await page.getByRole('button', { name: 'Take away the 4th training' }).click();
    await expect(page.locator('.qn-time')).toHaveCount(3);
    await page.getByRole('button', { name: /Add a training/ }).click();

    // Back on Every day: the week's seven days, four rings a day.
    await page.getByRole('button', { name: 'Back to Every day' }).click();
    await expect(page.locator('.qn-d')).toHaveCount(7);
    await page.locator('.qn-d').first().click();
    await expect(page.locator('.qn-ring')).toHaveCount(4);
    await page.getByRole('button', { name: 'STOP Training: time 1' }).click();
    await expect.poll(() => cloud.state.ticked.at(-1)).toEqual({ day: lastMonday, count: 1 });
    await expect(page.getByRole('tab', { name: /Every day/ })).toContainText('1/28');

    // Switched off: no rings for the weekend, and Every day says Off.
    await page.locator('.qn-remrow').click();
    await page.getByRole('switch', { name: 'Remind me' }).click();
    await expect.poll(() => mine().remind).toBe(false);
    await page.getByRole('button', { name: 'Back to Every day' }).click();
    await expect(page.locator('.qn-remrow')).toContainText('Off');
    await expect(page.locator('.qn-d')).toHaveCount(5);

    // A reminder's tap: go Sovran opens on this week's Every day.
    await page.goto(`${origin}/?open=quest&tab=daily`);
    await expect(page.getByRole('tab', { name: /Every day/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(`${origin}/`);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

// The rings on Every day are shared with the computer through the cloud (2026-11-28, the owner's wish): a tick on the
// phone reaches the cloud; a tick made on the computer shows on the phone; a tick made with no cloud waits and goes later.
test('ticks are shared with the computer: a phone tick reaches the cloud, a computer tick shows here, one made offline waits', async ({ browser }, testInfo) => {
  const { page, context, cloud, errors } = await phone(browser, testInfo, { weeks: REMIND_WEEKS, query: '?quest=new' });
  try {
    const rings = () => [...cloud.state.rings.values()][0];
    const week = `${cloud.state.questWeeks[0].group}-${cloud.state.questWeeks[0].number}`;
    await page.locator('#quest-tile').click();
    await page.locator('.qn-wl.qn-now').click(); // the square opens on Your Weeks; this week is one tap away
    await page.getByRole('tab', { name: /Every day/ }).click();
    await page.locator('.qn-d').first().click();
    await page.getByRole('button', { name: 'STOP Training: time 1' }).click();
    await expect.poll(() => rings()?.[week]?.[lastMonday]).toMatchObject({ [REMIND_WEEKS[0].practices[0].id]: 1 });
    await expect(page.locator('.qn-foot').last()).toHaveText('Your ticks show on go Sovran and Sovran Central.');

    // Ticked twice more on the computer: the phone shows three when go Sovran opens again.
    rings()[week][lastMonday][REMIND_WEEKS[0].practices[0].id] = 3;
    await page.reload();
    await page.locator('#quest-tile').click();
    await page.locator('.qn-wl.qn-now').click(); // the square opens on Your Weeks; this week is one tap away
    await page.getByRole('tab', { name: /Every day/ }).click();
    await page.locator('.qn-d').first().click();
    await expect(page.locator('.qn-ring[aria-pressed="true"]')).toHaveCount(3);

    // No cloud for the rings for a while: the untick waits on the phone, and goes once the cloud is back.
    cloud.state.ticksOff = true;
    await page.getByRole('button', { name: /STOP Training: time 3/ }).click();
    await expect(page.locator('.qn-ring[aria-pressed="true"]')).toHaveCount(2);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sovran.phone.qn-tick-wait') ?? '[]').length)).toBe(1);
    cloud.state.ticksOff = false;
    await page.reload();
    await expect.poll(() => rings()[week][lastMonday][REMIND_WEEKS[0].practices[0].id]).toBe(2);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sovran.phone.qn-tick-wait') ?? '[]').length)).toBe(0);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

// A piece of homework can carry a text message already written (the owner, 25 Dec 2026: in the US people text each other).
test('a homework link can open a text message already written; no other sms link and no script is a link', async ({ browser }, testInfo) => {
  const weeks = [{ ...NEW_WEEKS[0], homework: [{ where: 'life', text: '[Text it](sms:?&body=I%27m%20doing%20homework) or [WhatsApp](https://wa.me/?text=Hi). [One](sms:+15550100) [two](javascript:alert) [three](sms:+15550100?&body=Hi)' }] }];
  const { page, context, errors } = await phone(browser, testInfo, { weeks });
  try {
    await page.locator('#quest-tile').click();
    await page.locator('.qn-wl.qn-now').click();
    await page.getByRole('tab', { name: /This week/ }).click();
    const links = page.locator('.qn-card .qn-rich a');
    await expect(links).toHaveText(['Text it', 'WhatsApp']);
    await expect(links.nth(0)).toHaveAttribute('href', 'sms:?&body=I%27m%20doing%20homework');
    await expect(links.nth(0)).not.toHaveAttribute('target', /./);
    await expect(links.nth(1)).toHaveAttribute('target', '_blank');
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});
