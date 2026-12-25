// The app with Your Offering Unfolds open for a made-up student: the Sovran cloud, the Library and the AI are stand-ins.
// For the page's own tests (tests/e2e/offering.spec.js, design-rules.spec.js).

import { fileURLToPath } from 'node:url';
import { startServer } from '../server.js';
import { useGroup, askCloud } from '../group-feed.js';
import { useOffering } from '../offering.js';
import { fakeGroupCloud } from './fake-group-cloud.js';
import { madeUpPage, madeUpSteps, madeUpReadings } from './fake-offering.js';

export const KEY = 'sovran_madeupmadeupmadeupmadeup';
export const ME = 'client-aaaaaaaaaaaa';
const fakeClaude = fileURLToPath(new URL('./fake-claude.js', import.meta.url));

process.env.SOVRAN_LIBRARY_URL ??= 'http://127.0.0.1:9/library'; // never the real one

export async function offeringApp(dataDir, { open = 1, off = [], page = madeUpPage, steps = madeUpSteps, readings = madeUpReadings } = {}) {
  const app = await startServer({ dataDir, port: 0, assistantCommand: [process.execPath, fakeClaude], readCaptures: false, writeTitles: false, readCalendarsEvery: 0, googleCalendarEvery: 0, googleCalendarSendEvery: 0, mailSyncEvery: 0, phoneDropEvery: 0 });
  const cloud = fakeGroupCloud({ students: { [KEY]: { id: ME, name: 'Maya' } }, offering: { page, steps, open: { [ME]: open }, off } });
  const net = { down: false };
  useGroup({ fetch: (...args) => { if (net.down) throw new TypeError('fetch failed'); return cloud.fetcher(...args); }, url: 'https://cloud.test/group-feed', keyOf: () => KEY, guideApp: false });
  useOffering({ cloud: askCloud, everyMs: 0, library: async (url) => {
    const what = url.split('/').at(-1);
    const mark = (n) => JSON.stringify(readings[n]); // changes when a test changes the readings
    if (what === 'marks') return new Response(JSON.stringify({ marks: Object.fromEntries(Object.keys(readings).map((n) => [n, mark(n)])) }));
    return new Response(JSON.stringify(readings[what] ? { parts: readings[what], mark: mark(what) } : {}), { status: readings[what] ? 200 : 404 });
  } });
  await fetch(`${app.url}/api/library`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: KEY }) });
  return { ...app, net, offering: cloud.state.offering };
}
