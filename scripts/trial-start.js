// A trial start (app-update.js, 2026-12-02): before an update or a going back says it worked, the version now in this
// folder is started once on a copy of the notes, in a folder of its own, with every background job off: nothing is read
// from or sent to anywhere (no mail, no calendars, no phone notes, no assistant). It must open the copy (moving it forward
// if the version needs that), answer that it is well, and serve the app's page. Then it stops, and the copy is thrown
// away by whoever made it.
//   node scripts/trial-start.js <a folder holding app.db>
// Prints one line of JSON: { ok: true, schema } or { ok: false, problem }, and ends with 0 or 1.

import { fileURLToPath } from 'node:url';
import path from 'node:path';

export async function trialStart(dataDir, { timeoutMs = 60_000 } = {}) {
  const { startServer } = await import('../server.js');
  const { SCHEMA_VERSION } = await import('../db.js');
  const app = await startServer({
    port: 0, dataDir,
    readCaptures: false, writeTitles: false, tidyNotes: false, linkFetcher: async () => '',
    readCalendarsEvery: 0, mailSyncEvery: 0, googleCalendarEvery: 0, googleCalendarSendEvery: 0,
    backupEvery: 0, phoneDropEvery: 0, updateCheckEvery: 0,
  });
  try {
    const signal = AbortSignal.timeout(timeoutMs);
    const ask = (p) => fetch(`${app.url}${p}`, { signal, redirect: 'error' });
    const health = await (await ask('/api/health')).json();
    if (health?.ok !== true) throw new Error('It started but did not say it was well.');
    const page = await ask('/');
    const text = await page.text();
    if (!page.ok || !/<html/i.test(text)) throw new Error('It started but did not show its page.');
    // Only the files on this trial server. A circular import need not be checked twice.
    const files = new Map();
    function add(name, base, script) {
      if (!name) return;
      const url = new URL(name, base);
      if (url.origin === app.url) files.set(url.pathname + url.search, script);
    }
    for (const [tag] of text.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(?:script|link)\b[^>]*>/gi)) {
      if (/^<script/i.test(tag)) add(tag.match(/\ssrc\s*=\s*["']([^"']+)/i)?.[1], app.url, true);
      else if (/\srel\s*=\s*["']stylesheet["']/i.test(tag)) add(tag.match(/\shref\s*=\s*["']([^"']+)/i)?.[1], app.url, false);
    }
    for (const [file, script] of files) {
      const response = await ask(file);
      const source = await response.text();
      if (!response.ok || /^\s*<(?:!doctype|html)/i.test(source)) throw new Error('The page could not load ' + file + '.');
      if (script) {
        for (const [, name] of source.matchAll(/(?:^|;)\s*(?:import|export)\s*(?:[^;'"]*?\bfrom\s*)?['"]((?:\.{1,2}\/|\/)[^'"]+)['"]/gm)) {
          add(name, response.url || app.url + file, true);
        }
      }
    }
    return { ok: true, schema: SCHEMA_VERSION };
  } finally {
    await app.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dataDir = process.argv[2];
  const quit = (code) => { setTimeout(() => process.exit(code), 100).unref(); };
  const watchdog = setTimeout(() => { console.log(JSON.stringify({ ok: false, problem: 'It did not finish starting in time.' })); process.exit(1); }, 90_000);
  watchdog.unref();
  try {
    if (!dataDir) throw new Error('Say which folder holds the copy of the notes.');
    const answer = await trialStart(path.resolve(dataDir));
    console.log(JSON.stringify(answer));
    quit(0);
  } catch (err) {
    console.log(JSON.stringify({ ok: false, problem: String(err?.message ?? err).split('\n')[0].slice(0, 500) }));
    quit(1);
  }
}
