// Starting Sovran Central on Windows (start-windows.cmd runs this, in the black window the desktop shortcut opens).
//
// This window owns the app (WINDOWS-REPORT.md, 2026-12): it starts it, opens the browser once the app answers, and
// starts it again whenever the app asks to restart (Settings › Restart, Update now, Undo, a move), so the app stays
// in this window and closing the window still stops it. Before, a restart left the app running hidden in the
// background, with no window to close, and the shortcut then tried to start a second copy.
//
// Opened again while the app runs in its window: it only opens the browser. A copy left running in the background
// (by the version before this one) is asked to stop first, then started again here.

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RESTART_CODE } from './login-agent.js';
import { packages as editorPackages } from './vendor.js';
import { windowsCommand } from './windows-program.js';

export const LAUNCHER = 'windows';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// What answers at the address: null (nothing), or the app's health ({ ok, launcher? }).
export async function health(address, { fetcher = fetch } = {}) {
  try {
    const res = await fetcher(`${address}/api/health`, { signal: AbortSignal.timeout(1000) });
    if (!res.ok) return { ok: false };
    try { return (await res.json()) ?? { ok: false }; } catch { return { ok: false }; }
  } catch { return null; }
}

// Wait until the app answers (true) or the time is up (false).
export async function waitUntilUp(address, { tries = 240, every = 250, fetcher = fetch } = {}) {
  for (let i = 0; i < tries; i++) {
    if ((await health(address, { fetcher }))?.ok) return true;
    await pause(every);
  }
  return false;
}

// Ask a copy running without a window to stop, and wait until its address is free.
export async function stopOther(address, { fetcher = fetch, tries = 80, every = 250 } = {}) {
  if ((await health(address, { fetcher }))?.ok !== true) return false;
  try { await fetcher(`${address}/api/quit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(3000) }); } catch { /* it may be on its way out */ }
  for (let i = 0; i < tries; i++) {
    if (!(await health(address, { fetcher }))) return true;
    await pause(every);
  }
  return false;
}

// What to do when the shortcut is opened: 'open' (it already runs in its window), 'replace' (a copy without a
// window runs: stop it, then start), or 'start'.
export function firstStep(state) {
  if (state === null) return 'start';
  if (state?.ok !== true) return 'taken';
  return state.launcher === LAUNCHER ? 'open' : 'replace';
}

// Run the app until it stops for good: started again each time it ends asking to restart. Gives the last exit code.
// start: () => a child process (the app); onUp: called once, the first time the app answers.
export async function keepRunning({ start, address, onUp = () => {}, waitUp = waitUntilUp }) {
  let first = true;
  for (;;) {
    const child = start();
    const ended = new Promise((resolve) => {
      child.on('exit', (code) => resolve(code));
      child.on('error', () => resolve(1));
    });
    if (first) {
      first = false;
      Promise.race([waitUp(address), ended.then(() => false)]).then((up) => { if (up) onUp(); });
    }
    const code = await ended;
    if (code !== RESTART_CODE) return code ?? 0;
    console.log('Sovran Central is restarting…');
  }
}

// What a finished install leaves that is missing here: each package the app needs (package.json's dependencies) and
// the editor's copies in public/vendor/ (made at the end of `npm install`). start-windows.cmd installs only when
// node_modules is missing altogether, so an install cut off half way (the window closed, the computer slept) left the
// app unable to start, every time (audit S10, 2026-12). An empty list: nothing missing.
export function missingParts(dir = root, { exists = fs.existsSync } = {}) {
  let needs = {};
  try { needs = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).dependencies ?? {}; } catch { /* checked below */ }
  return [
    ...Object.keys(needs).filter((name) => !exists(path.join(dir, 'node_modules', name, 'package.json'))).map((name) => `node_modules/${name}`),
    ...editorPackages.filter((name) => !exists(path.join(dir, 'public', 'vendor', name))).map((name) => `public/vendor/${name}`),
  ];
}

// Installs what the app needs again (npm install --omit=dev), in this window, so the person sees it go. Gives true when it worked.
export function installAgain(dir = root, { run = spawnSync, command = windowsCommand(['npm', 'install', '--omit=dev']) } = {}) {
  const [program, ...args] = command;
  const result = run(program, args, { cwd: dir, stdio: 'inherit' });
  return result.status === 0;
}

// The browser, at the app's address (Windows' own way to open a web address; no shell words are passed through).
export function openBrowser(address) {
  spawn('cmd.exe', ['/d', '/c', 'start', '""', address], { windowsVerbatimArguments: true, stdio: 'ignore', detached: true }).unref();
}

async function main() {
  const port = process.env.PORT ?? '3300';
  const address = `http://127.0.0.1:${port}`;
  const quiet = process.env.SOVRAN_NO_BROWSER === '1'; // started again after an update: the page is already open
  const state = await health(address);
  const step = firstStep(state);
  if (step === 'taken') {
    console.log('Sovran Central could not start. Its address is already in use.');
    return 1;
  }
  if (step === 'open') {
    console.log('Sovran Central is already running in its other black window. Opening it in your browser.');
    openBrowser(address);
    await pause(3000);
    return 0;
  }
  if (step === 'replace') {
    console.log('Sovran Central was running without its window. Stopping it, then starting it here…');
    if (!(await stopOther(address))) {
      console.log('It did not stop. Restart the computer, then double-click the Sovran Central shortcut again.');
      return 1;
    }
  }
  if (missingParts().length) {
    console.log('Sovran Central’s last install did not finish. Finishing it now: this takes a minute or two…');
    if (!installAgain() || missingParts().length) {
      console.log('It could not finish. Take a screenshot of this window for the Sovran WhatsApp group.');
      return 1;
    }
  }
  // Ctrl+C reaches the app too, which closes its database and ends: this waits for it rather than leaving first.
  process.on('SIGINT', () => {});
  console.log('Starting Sovran Central. Keep this window open while you use it; close it to stop the app.');
  const env = { ...process.env, SOVRAN_LAUNCHER: LAUNCHER };
  delete env.RESTART_WAIT;
  delete env.SOVRAN_NO_BROWSER;
  const code = await keepRunning({
    address,
    start: () => spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env, stdio: 'inherit' }),
    onUp: () => { if (!quiet) openBrowser(address); },
  });
  if (code !== 0) console.log(`\nSovran Central stopped with a problem (code ${code}). Take a screenshot of this window for the Sovran WhatsApp group.`);
  return code;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
