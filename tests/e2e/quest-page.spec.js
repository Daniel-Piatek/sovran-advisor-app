// The Sovran Quest page shows the homework and the call's summary as Daniel formatted them (2026-11-24; on the new Quest,
// everyone's only Quest since 29 Nov 2026): bold, a colour, a highlight, underline, a list, a link. The weeks come from a
// stand-in (useQuest), as the group's cloud shelf would give them; Ask Sovran Advisor puts the homework in the box.

import { test, expect } from '@playwright/test';
import { startServer } from '../../server.js';
import { useQuest } from '../../quest.js';

const WEEKS = [{
  group: 'SQ01', number: 2, title: 'Meeting the Tyrant', call_on: '2026-11-23', replay_url: '',
  homework: [{ text: 'Write about **[one moment]{.c-violet}** the Tyrant [showed up]{.hl-yellow}.', where: 'journal' },
    { text: 'Ask about [your pattern]{.underline} and ~~skip~~ [read this](https://example.com/read).', where: 'advisor' }],
  summary: 'We met the *Tyrant*.\n\n- Notice it\n- Name it', transcript: '', films: [{ id: 'f1', title: 'Center of the Head', duration: 180, chapters: [{ at: 0, title: 'Start' }] }], practices: [],
}];

test('the homework and the summary keep how Daniel formatted them', async ({ page }, testInfo) => {
  const app = await startServer({ dataDir: testInfo.outputPath('data'), port: 0, readCaptures: false, writeTitles: false, readCalendarsEvery: 0, googleCalendarEvery: 0, googleCalendarSendEvery: 0, mailSyncEvery: 0, phoneDropEvery: 0 });
  useQuest({ weeks: async () => WEEKS, guide: false });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  try {
    await page.goto(`${app.url}/quest/week-2/homework`);
    const pieces = page.locator('.qd-card .qd-rich');
    await expect(pieces.nth(0)).toHaveText('Write about one moment the Tyrant showed up.');
    await expect(pieces.nth(0).locator('strong .fc-violet, .fc-violet strong')).toHaveText('one moment');
    await expect(pieces.nth(0).locator('mark.hl-yellow')).toHaveText('showed up');
    await expect(pieces.nth(1).locator('u')).toHaveText('your pattern');
    await expect(pieces.nth(1).locator('s')).toHaveText('skip');
    await expect(pieces.nth(1).getByRole('link', { name: 'read this' })).toHaveAttribute('target', '_blank');
    await page.goto(`${app.url}/quest/calls/week-2`);
    await expect(page.locator('.qd-rich em')).toHaveText('Tyrant');
    await expect(page.locator('.qd-rich li')).toHaveText(['Notice it', 'Name it']);
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
