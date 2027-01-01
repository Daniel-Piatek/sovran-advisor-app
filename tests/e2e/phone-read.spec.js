// Notes and Journal on go Sovran (phone/read.js, phone/read-source.js; the owner's sketches, approved 3 Dec 2026): read
// only, from a source that says whether this phone may read. The folder is served as it is; the drop box and the
// cloud door are stood in for with made-up notes and days, so no test reaches the real ones. Each test runs at an
// iPhone's size and on an Android phone.

import { test, expect, devices } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomB64 } from '../../phone/seal.js';

const folder = fileURLToPath(new URL('../../phone/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const DROP = 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/phone-drop';
const READ = 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/go-sovran-read';
const IPHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' };
const { defaultBrowserType: _, ...ANDROID } = devices['Pixel 7'];
// The phone's clock is set to an afternoon in Athens, so the days and the copy time read the same whenever the test runs.
const NOW = new Date('2026-12-03T14:00:00+02:00');
const COPIED = new Date(NOW.getTime() - 20 * 60_000).toISOString(); // the copy was made twenty minutes before

// Made-up words, in the shape the door gives them.
const NOTES = [
  { id: 'n1', title: 'Quest week 3: The Troll', changed: '2026-12-01T14:15:00Z', html: '<h2>The idea</h2>\n<p>The Troll guards the bridge.</p>\n<ul><li>Name your Troll in one word.</li></ul>\n<p><a href="https://livesovran.com">Live Sovran</a></p>\n<p><img src="https://example.invalid/x.png" onerror="window.hacked=1"></p><script>window.hacked=2</script><p onclick="window.hacked=3">Plain words.</p>' },
  { id: 'n2', title: 'Ideas for the Monday call', changed: '2026-11-30T10:00:00Z', html: '<p>Open with the breath.</p>' },
  { id: 'n3', title: 'Books to read this winter', changed: '2026-11-22T09:00:00Z', html: '<p>Three of them.</p>' },
];
const ENTRIES = [
  { id: 'e1', day: '2026-12-02', written_at: '2026-12-02T06:12:00Z', title: '', html: '<p>Long walk by the sea before the call.</p>' },
  { id: 'e2', day: '2026-12-02', written_at: '2026-12-02T20:40:00Z', title: 'Evening', html: '<p>Good day. Three things landed.</p>' },
  { id: 'e3', day: '2026-12-01', written_at: '2026-12-01T08:00:00Z', title: '', html: '<p>First pow-wow of the new rhythm.</p>' },
  { id: 'e4', day: '2026-11-30', written_at: '2026-11-30T09:00:00Z', title: 'Group call four', html: '<p>The room felt open.</p>' },
  { id: 'e5', day: '2025-04-15', written_at: '2025-04-15T09:00:00Z', title: '', html: '<p>An older day.</p>' },
];
const days = () => [...new Set(ENTRIES.map((e) => e.day))].sort().reverse();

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

// A linked phone. open: whether the door lets this phone read (Daniel's phone) or not (a student's). online(false): no signal.
async function phone(browser, testInfo, { open = true, scheme = 'light' } = {}) {
  const link = { box: randomB64(16), drop: randomB64(32), key: randomB64(32) };
  const context = await browser.newContext({ ...(testInfo.project.name === 'phone' ? ANDROID : IPHONE), colorScheme: scheme, timezoneId: 'Europe/Athens', locale: 'en-US' });
  await context.clock.setSystemTime(NOW);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => { if (msg.type() === 'error' && !/Failed to load resource/.test(msg.text())) errors.push(msg.text()); });
  let signal = true;
  const asked = [];
  await page.route(DROP, (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"shelf":[]}' }));
  await page.route(READ, async (route) => {
    if (!signal) return route.abort('internetdisconnected');
    const msg = JSON.parse(route.request().postData());
    asked.push(msg);
    const reply = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
    if (msg.box !== link.box || msg.drop !== link.drop || msg.key) return reply(400, { error: 'Send the box and its token.' });
    if (!open) return reply(403, { error: 'closed' });
    const copied_at = COPIED;
    if (msg.action === 'status') return reply(200, { copied_at, notes: NOTES.length, days: days().length });
    if (msg.action === 'notes') {
      const ws = String(msg.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const found = NOTES.filter((n) => ws.every((w) => `${n.title} ${n.html}`.toLowerCase().includes(w)));
      return reply(200, { copied_at, total: ws.length ? null : NOTES.length, more: false, notes: found.map(({ id, title, changed }) => ({ id, title, changed })) });
    }
    if (msg.action === 'note') { const note = NOTES.find((n) => n.id === msg.id); return note ? reply(200, { copied_at, note }) : reply(404, { error: 'Not found.' }); }
    if (msg.action === 'days') {
      const list = days().filter((d) => (msg.before ? d < msg.before : msg.at ? d <= msg.at : true));
      const first = (d) => ENTRIES.find((e) => e.day === d);
      return reply(200, { copied_at, more: list.length > 2, days: list.slice(0, 2).map((d) => ({ day: d, entries: ENTRIES.filter((e) => e.day === d).length, preview: first(d).title || first(d).html.replace(/<[^>]+>/g, '') })) });
    }
    if (msg.action === 'day') {
      const all = days();
      const i = all.indexOf(msg.day);
      if (i < 0) return reply(404, { error: 'Not found.' });
      return reply(200, { copied_at, day: msg.day, prev: all[i + 1] ?? null, next: all[i - 1] ?? null, entries: ENTRIES.filter((e) => e.day === msg.day) });
    }
    return reply(400, { error: 'Not something this door does.' });
  });
  await page.addInitScript(() => { try { localStorage.setItem('sovran.phone.setup-seen', '1'); } catch { /* not yet */ } });
  await page.addInitScript(() => { try { sessionStorage.setItem('sovran.phone.splash-seen', '1'); } catch { /* not yet */ } }); // past the splash screen
  await page.goto(`${origin}/#v1.${link.box}.${link.drop}.${link.key}`);
  return { page, context, errors, asked, online: (on) => { signal = on; } };
}
const fitsTheScreen = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('on the phone that may read, Notes and Journal sit side by side at the top of the Advisor\'s box', async ({ browser }, testInfo) => {
  const { page, context, errors } = await phone(browser, testInfo);
  const pair = page.locator('#read-pair');
  await expect(pair).toBeVisible();
  await expect(page.locator('.home-box').filter({ has: page.locator('#ask') }).locator('.choice:visible strong')).toHaveText(['Notes', 'Journal', 'Ask my Sovran Advisor', 'My Reports']);
  const [notes, journal, ask] = [await page.locator('#notes-tile').boundingBox(), await page.locator('#journal-tile').boundingBox(), await page.locator('#ask').boundingBox()];
  expect(Math.abs(notes.y - journal.y)).toBeLessThan(1);                // one row
  expect(Math.abs(notes.width - journal.width)).toBeLessThan(2);       // two equal halves
  expect(journal.x).toBeGreaterThan(notes.x + notes.width - 2);
  expect(ask.y).toBeGreaterThanOrEqual(notes.y + notes.height - 1);    // above Ask my Sovran Advisor
  await expect(page.locator('#journal-tile')).toHaveCSS('border-left-width', '1px'); // a thin upright line between them
  await expect(page.locator('#ask')).toHaveCSS('border-top-width', '1px');
  // The brand's colours, as in APP Daniel: Notes Cobalt with a white page, Journal Yellow with a charcoal book.
  expect(await page.locator('.disc-notes circle').evaluate((c) => getComputedStyle(c).fill)).toBe('rgb(34, 76, 255)');
  expect(await page.locator('#journal-tile .disc-journal circle').evaluate((c) => getComputedStyle(c).fill)).toBe('rgb(255, 196, 0)');
  for (const h of await page.locator('#read-pair .choice').evaluateAll((all) => all.map((c) => c.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(56);
  expect(await fitsTheScreen(page)).toBe(true);
  expect(errors).toEqual([]);
  await context.close();
});

test('on a student\'s phone the door is closed and nothing new shows', async ({ browser }, testInfo) => {
  const { page, context, errors, asked } = await phone(browser, testInfo, { open: false });
  await expect.poll(() => asked.length).toBe(1);
  await expect(page.locator('#read-pair')).toBeHidden();
  await expect(page.locator('.choice:visible strong')).toHaveText(['Ask my Sovran Advisor', 'My Reports']);
  await expect(page.locator('#ask')).toHaveCSS('border-top-width', '0px'); // the Advisor's box looks as before
  // Asked once, and not again on a reload soon after.
  await page.reload();
  await expect(page.locator('#text')).toBeVisible();
  await page.waitForTimeout(300);
  expect(asked.length).toBe(1);
  expect(errors).toEqual([]);
  await context.close();
});

test('Journal: the days newest first, a day to read with its entries, the days either side, and Back', async ({ browser }, testInfo) => {
  const { page, context, errors } = await phone(browser, testInfo);
  await page.locator('#journal-tile').click();
  await expect(page.locator('.read-here')).toHaveText('Journal');
  await expect(page.locator('.read-here')).toHaveCSS('text-transform', 'uppercase');
  await expect(page.locator('.read-copied')).toHaveText(/^Copied at \d{1,2}[:.]\d\d/);
  await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
  await expect(page.locator('#journal-list .read-item strong')).toHaveText(['Wed 2 Dec', 'Tue 1 Dec']);
  await expect(page.locator('.read-month')).toHaveText(['December 2026']);
  await expect(page.locator('#journal-list .read-item').first().locator('span span')).toHaveText('Long walk by the sea before the call.');
  // Older days come a page at a time, under their own month.
  await page.getByRole('button', { name: 'Show older days' }).click();
  await expect(page.locator('#journal-list .read-item strong')).toHaveText(['Wed 2 Dec', 'Tue 1 Dec', 'Mon 30 Nov', 'Tue 15 Apr']);
  await expect(page.locator('.read-month')).toHaveText(['December 2026', 'November 2026', 'April 2025']);
  // A day to read.
  await page.locator('[data-day="2026-12-02"]').click();
  await expect(page.locator('.read-here')).toHaveText('Journal · 2 Dec');
  await expect(page.locator('.read-title')).toHaveText('Wednesday 2 December');
  await expect(page.locator('.read-meta')).toHaveText('2 entries');
  await expect(page.locator('.read-entry .read-words')).toHaveText(['Long walk by the sea before the call.', 'Good day. Three things landed.']);
  await expect(page.locator('.read-entry-title')).toHaveText(['Evening']);
  await expect(page.locator('.read-entry .read-time')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Later ›' })).toBeDisabled();
  await page.getByRole('button', { name: '‹ 1 Dec' }).click();
  await expect(page.locator('.read-here')).toHaveText('Journal · 1 Dec');
  await expect(page.getByRole('button', { name: '2 Dec ›' })).toBeEnabled();
  expect(await fitsTheScreen(page)).toBe(true);
  // Back: to the days, then to the first screen.
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.read-here')).toHaveText('Journal');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('#text')).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test('Journal: Go to a date lists that day and the ones before it', async ({ browser }, testInfo) => {
  const { page, context, errors, asked } = await phone(browser, testInfo);
  await page.locator('#journal-tile').click();
  await expect(page.locator('#journal-list .read-item')).toHaveCount(2);
  await page.locator('#journal-date').fill('2026-11-30');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(page.locator('#journal-list .read-item strong').first()).toHaveText('Mon 30 Nov');
  expect(asked.at(-1)).toMatchObject({ action: 'days', at: '2026-11-30' });
  await page.getByRole('button', { name: 'Back to the newest day' }).click();
  await expect(page.locator('#journal-list .read-item strong').first()).toHaveText('Wed 2 Dec');
  expect(errors).toEqual([]);
  await context.close();
});

test('Notes: a search box, the notes newest change first, and a note to read in full, drawn as plain words', async ({ browser }, testInfo) => {
  const { page, context, errors, asked } = await phone(browser, testInfo);
  await page.locator('#notes-tile').click();
  await expect(page.locator('.read-here')).toHaveText('Notes');
  await expect(page.locator('.read-copied')).toBeVisible();
  await expect(page.locator('#notes-count')).toHaveText('3 notes');
  await expect(page.locator('#notes-list strong')).toHaveText(['Quest week 3: The Troll', 'Ideas for the Monday call', 'Books to read this winter']);
  await expect(page.locator('#notes-list small').first()).toHaveText('Changed 1 Dec');
  await page.locator('#notes-search').fill('monday');
  await expect(page.locator('#notes-list strong')).toHaveText(['Ideas for the Monday call']);
  await expect(page.locator('#notes-count')).toHaveText('1 found');
  expect(asked.at(-1)).toMatchObject({ action: 'notes', q: 'monday' });
  await page.locator('#notes-search').fill('nothing like this');
  await expect(page.locator('#notes-count')).toHaveText('Nothing found');
  await page.locator('#notes-search').fill('');
  await expect(page.locator('#notes-list strong')).toHaveCount(3);
  await page.locator('[data-note="n1"]').click();
  await expect(page.locator('.read-here')).toHaveText('Notes · Quest week 3: The Troll');
  await expect(page.locator('.read-title')).toHaveText('Quest week 3: The Troll');
  await expect(page.locator('.read-meta')).toHaveText(/^Changed 1 Dec · /);
  const words = page.locator('#note-words');
  await expect(words.locator('h2')).toHaveText('The idea');
  await expect(words.locator('li')).toHaveText(['Name your Troll in one word.']);
  // No picture, script or tap handler of the note's own reaches the page; a link opens outside go Sovran.
  await expect(words.locator('img, script, [onclick], [onerror]')).toHaveCount(0);
  await expect(words.getByRole('link', { name: 'Live Sovran' })).toHaveAttribute('target', '_blank');
  await words.getByText('Plain words.').click();
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
  expect(await fitsTheScreen(page)).toBe(true);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('#notes-list strong')).toHaveCount(3);
  expect(errors).toEqual([]);
  await context.close();
});

test('without signal the tiles stay, and a screen says it needs signal and offers Try again', async ({ browser }, testInfo) => {
  const { page, context, errors, online } = await phone(browser, testInfo);
  await expect(page.locator('#read-pair')).toBeVisible();
  online(false);
  await page.reload();
  await expect(page.locator('#read-pair')).toBeVisible();
  await page.locator('#notes-tile').click();
  await expect(page.locator('.read-status')).toHaveText('No connection. Your Notes and Journal need signal.');
  online(true);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#notes-list strong')).toHaveCount(3);
  expect(errors).toEqual([]);
  await context.close();
});

test('in the dark the screens keep the dark page and nothing runs off the side', async ({ browser }, testInfo) => {
  const { page, context, errors } = await phone(browser, testInfo, { scheme: 'dark' });
  await page.locator('#notes-tile').click();
  await expect(page.locator('#notes-list strong')).toHaveCount(3);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(48, 49, 51)'); // LS Black, the dark page of brand guide v4 (1 Jan 2027)
  await expect(page.locator('.read-copied')).toHaveCSS('color', 'rgb(161, 158, 151)'); // the dark theme's quiet grey since 1 Jan 2027
  await page.locator('[data-note="n2"]').click();
  await expect(page.locator('.read-title')).toHaveText('Ideas for the Monday call');
  expect(await fitsTheScreen(page)).toBe(true);
  expect(errors).toEqual([]);
  await context.close();
});
