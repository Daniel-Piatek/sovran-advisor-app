// Group Circle editing (2026-12-05, the owner's wish): "anybody's comment, they can edit their own. They can't edit
// somebody else's ... For me, I want to be able to edit anybody's post as the guide." And with one group running, the
// guide's Circle opens on that group, so a student's post is there to answer with no step first.
// On the computer (the student's app, and the guide's: APP Daniel runs the same page with the guide key). The phone's
// side is in phone-group.spec.js. The Sovran cloud is stood in for (tests/fake-group-cloud.js).

import { test, expect } from '@playwright/test';
import { startServer } from '../../server.js';
import { useGroup, guideKey } from '../../group-feed.js';
import { libraryKey } from '../../sovran-library.js';
import { fakeGroupCloud } from '../fake-group-cloud.js';

const KEY = 'sovran_madeupmadeupmadeupmadeup';
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
const posts = () => [
  { id: 2, tab: 'feed', kind: 'post', student: 'client-bbbbbbbbbbbb', body: 'Took my Tyrant for a walk up the ridge.', created_at: ago(30),
    comments: [{ id: 20, student: 'client-aaaaaaaaaaaa', body: 'Which ridge?', created_at: ago(20) }, { id: 21, student: 'client-bbbbbbbbbbbb', body: 'The long one.', created_at: ago(10) }] },
];
const serverOptions = (testInfo) => ({ dataDir: testInfo.outputPath('data'), port: 0, readCaptures: false, writeTitles: false, readCalendarsEvery: 0, googleCalendarEvery: 0, googleCalendarSendEvery: 0, mailSyncEvery: 0, phoneDropEvery: 0 });

test('a student edits their own comment and post, and no one else’s', async ({ page }, testInfo) => {
  const cloud = fakeGroupCloud({
    students: { [KEY]: { id: 'client-aaaaaaaaaaaa', name: 'Maya' }, sovran_jonjonjonjonjonjonjonjon: { id: 'client-bbbbbbbbbbbb', name: 'Jon' } },
    posts: posts(),
  });
  const app = await startServer(serverOptions(testInfo));
  useGroup({ fetch: cloud.fetcher, url: 'https://cloud.test/group-feed' });
  try {
    await fetch(`${app.url}/api/library`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: KEY }) });
    await page.goto(`${app.url}/group/circle`);
    const jons = page.locator('.group-post[data-post="2"]');
    // Maya's own comment: Edit, then Save with the rest of what she meant to say.
    const mine = jons.locator('.group-comment', { hasText: 'Which ridge?' });
    await mine.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await jons.getByLabel('Change the comment').fill('Which ridge? I would love to walk it too.');
    await jons.getByRole('button', { name: 'Save' }).click();
    await expect(jons.locator('.group-comment').first()).toContainText('I would love to walk it too.');
    expect(cloud.state.posts[0].comments[0].body).toBe('Which ridge? I would love to walk it too.');
    // Jon's comment and Jon's post: no Edit for Maya.
    await jons.locator('.group-comment', { hasText: 'The long one.' }).getByRole('button', { name: 'More' }).click();
    await expect(page.getByRole('menuitem', { name: /Edit/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await jons.locator('.group-post-head').getByRole('button', { name: 'More' }).click();
    await expect(page.getByRole('menuitem', { name: /Edit/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    // Her own post: Edit is there.
    await page.getByLabel('Write a post').fill('Sat by the lake.');
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    const hers = page.locator('.group-post', { hasText: 'Sat by the lake.' });
    await hers.locator('.group-post-head').getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Change your post').fill('Sat by the lake before work.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.group-post').first()).toContainText('Sat by the lake before work.');
  } finally { await app.close(); }
});

test('the guide: the one running group opens by itself, and the guide edits anyone’s post and comment', async ({ page }, testInfo) => {
  const guides = {};
  const cloud = fakeGroupCloud({
    guides,
    students: { [KEY]: { id: 'client-aaaaaaaaaaaa', name: 'Maya' }, sovran_jonjonjonjonjonjonjonjon: { id: 'client-bbbbbbbbbbbb', name: 'Jon' } },
    groups: [{ code: 'SQ01', title: 'Sovran Quest' }],
    posts: posts(),
  });
  const app = await startServer(serverOptions(testInfo));
  const seen = { key: null };
  useGroup({ fetch: (url, init) => { seen.key = String(init?.headers?.authorization ?? '').replace(/^Bearer /, ''); return cloud.fetcher(url, init); },
    url: 'https://cloud.test/group-feed', keyOf: guideKey, guideApp: true });
  try {
    await page.goto(`${app.url}/group/circle`);
    await page.getByRole('button', { name: 'Make my guide key' }).click();
    await expect(page.locator('.group-fingerprint')).toBeVisible();
    guides[seen.key] = 'Daniel';
    await page.getByRole('button', { name: 'Check again' }).click();
    await page.getByRole('navigation', { name: 'Group Circle' }).getByRole('link', { name: 'Circle', exact: true }).click();
    // One group running: it is already chosen, and the writing box is there (no "Pick a group above").
    await expect(page.getByLabel('Which group')).toHaveValue('SQ01');
    await expect(page.getByText('Pick a group above')).toHaveCount(0);
    await expect(page.getByLabel('Write a post')).toBeVisible();

    const jons = page.locator('.group-post[data-post="2"]');
    // The guide's own comment, finished after Enter sent it too soon.
    await jons.getByLabel('Write a comment').fill('Basically, that’s fine.');
    await jons.getByLabel('Write a comment').press('Enter');
    const daniels = jons.locator('.group-comment', { hasText: 'Basically' });
    await daniels.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await jons.getByLabel('Change the comment').fill('Basically, that’s fine. Journal first, then STOP.');
    await jons.getByRole('button', { name: 'Save' }).click();
    await expect(jons.locator('.group-comment', { hasText: 'Journal first, then STOP.' })).toBeVisible();
    // A student's comment.
    await jons.locator('.group-comment', { hasText: 'The long one.' }).getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Edit Jon’s comment' }).click();
    await jons.getByLabel('Change the comment').fill('The long ridge.');
    await jons.getByRole('button', { name: 'Save' }).click();
    await expect(jons.locator('.group-comment', { hasText: 'The long ridge.' })).toBeVisible();
    const jonComment = cloud.state.posts[0].comments.find((c) => c.id === 21);
    expect(jonComment).toMatchObject({ body: 'The long ridge.', student: 'client-bbbbbbbbbbbb' }); // still Jon's
    // A student's post.
    await jons.locator('.group-post-head').getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Edit Jon’s post' }).click();
    await page.getByLabel('Change your post').fill('Took my Tyrant for a walk.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.group-post[data-post="2"]')).toContainText('Took my Tyrant for a walk.');
    await expect(page.locator('.group-post[data-post="2"] .group-when').first()).toContainText('edited');
    expect(cloud.state.posts[0]).toMatchObject({ body: 'Took my Tyrant for a walk.', student: 'client-bbbbbbbbbbbb', group: 'SQ01' });
  } finally {
    await app.close();
    useGroup({ keyOf: libraryKey, guideApp: false });
  }
});
