// Windows (WINDOWS-REPORT.md, 2026-12): the shortcut finds the real Desktop, the window keeps the app through a
// restart, and ChatGPT's Codex is found and started the same way everywhere. These run on any computer: Windows
// itself is stood in for (its folders, its files, the app's answers).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { windowsCommand, windowsFolders, npmScript, startable } from '../../scripts/windows-program.js';
import { shortcutScript, madeFrom, report, encoded } from '../../scripts/windows-shortcut.js';
import { firstStep, keepRunning, health, LAUNCHER, missingParts, installAgain } from '../../scripts/windows-start.js';
import { RESTART_CODE } from '../../scripts/login-agent.js';
import { startServer } from '../../server.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// What npm writes for `npm install -g @openai/codex` (codex.cmd), as cmd-shim makes it.
const NPM_LAUNCHER = [
  '@ECHO off', 'GOTO start', ':find_dp0', 'SET dp0=%~dp0', 'EXIT /b', ':start', 'SETLOCAL', 'CALL :find_dp0',
  'IF EXIST "%dp0%\\node.exe" (', '  SET "_prog=%dp0%\\node.exe"', ') ELSE (', '  SET "_prog=node"', '  SET PATHEXT=%PATHEXT:;.JS;=;%', ')',
  'endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*',
].join('\r\n');

const files = (map) => ({ exists: (file) => file in map, read: (file) => map[file] ?? '' });

test('Windows: Codex installed with npm is started with Node.js and its own script, no command shell', () => {
  const npmDir = 'C:\\Users\\Ana\\AppData\\Roaming\\npm';
  const disk = files({
    [`${npmDir}\\codex.cmd`]: NPM_LAUNCHER,
    [`${npmDir}\\node_modules\\@openai\\codex\\bin\\codex.js`]: '',
  });
  // On the PATH (Windows writes it Path).
  assert.deepEqual(windowsCommand(['codex'], { env: { Path: `C:\\Windows;${npmDir}` }, node: 'C:\\node\\node.exe', ...disk }),
    ['C:\\node\\node.exe', `${npmDir}\\node_modules\\@openai\\codex\\bin\\codex.js`]);
  // Not on the app's PATH (installed after the app started): npm's own folder is looked in too.
  assert.deepEqual(windowsCommand(['codex'], { env: { Path: 'C:\\Windows', APPDATA: 'C:\\Users\\Ana\\AppData\\Roaming' }, node: 'node.exe', ...disk })[1],
    `${npmDir}\\node_modules\\@openai\\codex\\bin\\codex.js`);
});

test('Windows: a program file (.exe) is started as it is, first match on the PATH wins', () => {
  const disk = files({ 'C:\\a\\claude.exe': '', 'C:\\Users\\Ana\\.local\\bin\\claude.exe': '' });
  assert.deepEqual(windowsCommand(['claude'], { env: { PATH: 'C:\\a' }, ...disk }), ['C:\\a\\claude.exe']);
  // Claude Code's own installer folder, when the PATH doesn't have it yet.
  assert.deepEqual(windowsCommand(['claude', '-x'], { env: { PATH: '', USERPROFILE: 'C:\\Users\\Ana' }, ...disk }), ['C:\\Users\\Ana\\.local\\bin\\claude.exe', '-x']);
});

test('Windows: nowhere to be found, or a launcher that is not npm’s, reads as not installed', () => {
  assert.deepEqual(windowsCommand(['codex'], { env: { PATH: 'C:\\a' }, ...files({}) }), ['codex']);
  assert.deepEqual(windowsCommand(['codex'], { env: { PATH: 'C:\\a' }, ...files({ 'C:\\a\\codex.cmd': '@echo off\r\nsomething.exe %*' }) }), ['codex']);
  // npm's launcher whose script was removed.
  assert.deepEqual(windowsCommand(['codex'], { env: { PATH: 'C:\\a' }, ...files({ 'C:\\a\\codex.cmd': NPM_LAUNCHER }) }), ['codex']);
});

test('Windows: a command with a folder (or a test stand-in) is left as it is, and other computers are unchanged', () => {
  const stand = [process.execPath, 'tests/fake-codex.js'];
  assert.deepEqual(windowsCommand(stand, { env: { PATH: 'C:\\a' }, ...files({}) }), stand);
  assert.deepEqual(startable(['codex'], { platform: 'darwin' }), ['codex']);
  assert.equal(npmScript(NPM_LAUNCHER, 'C:\\x\\codex.cmd'), 'C:\\x\\node_modules\\@openai\\codex\\bin\\codex.js');
  assert.deepEqual(windowsFolders({ PATH: '"C:\\q";C:\\q;', APPDATA: 'C:\\R' }), ['C:\\q', 'C:\\R\\npm']);
});

test('Windows: Check, chat and the helpers no longer use the command shell', () => {
  for (const file of ['ai.js', 'codex.js', 'assistant.js', 'short-titles.js', 'tidy.js', 'suggestions.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /shell:\s*process\.platform/, file);
  }
});

test('Windows shortcut: Windows is asked where the Desktop really is (OneDrive), with the Start menu as a second way', () => {
  const script = shortcutScript("C:\\Users\\O'Neil\\Sovran Advisor");
  assert.match(script, /\[Environment\]::GetFolderPath\(\$where\)/);
  assert.match(script, /'Desktop', 'Programs'/);
  assert.match(script, /\$app = 'C:\\Users\\O''Neil\\Sovran Advisor'/, 'a quote in the folder name cannot break it');
  assert.doesNotMatch(script, /USERPROFILE/, 'never the user folder’s own Desktop');
  assert.equal(Buffer.from(encoded(script), 'base64').toString('utf16le'), script);
  const made = madeFrom('Desktop=C:\\Users\\Ana\\OneDrive\\Desktop\\Sovran Central.lnk\r\nPrograms=C:\\P\\Sovran Central.lnk\r\n');
  assert.equal(made.Desktop, 'C:\\Users\\Ana\\OneDrive\\Desktop\\Sovran Central.lnk');
  assert.match(report(made, 'C:\\A'), /on your desktop and in the Start menu/);
  assert.match(report({ Programs: 'x' }, 'C:\\A'), /in the Start menu/);
  assert.match(report({}, 'C:\\A'), /open the folder C:\\A and double-click start-windows\.cmd/);
});

test('Windows window: opened again it only opens the browser; a copy without a window is replaced', () => {
  assert.equal(firstStep(null), 'start');
  assert.equal(firstStep({ ok: true, launcher: LAUNCHER }), 'open');
  assert.equal(firstStep({ ok: true }), 'replace');
});

test('Windows window: the app is started again when it asks to restart, and the window ends when it stops', async () => {
  const codes = [RESTART_CODE, RESTART_CODE, 0];
  let started = 0;
  let up = 0;
  const code = await keepRunning({
    address: 'http://127.0.0.1:1',
    waitUp: async () => true,
    onUp: () => { up++; },
    start: () => {
      const child = new EventEmitter();
      const exit = codes[started++];
      setTimeout(() => child.emit('exit', exit), 5);
      return child;
    },
  });
  assert.equal(code, 0);
  assert.equal(started, 3, 'started again after each restart, in the same window');
  assert.equal(up, 1, 'the browser opens once, not at each restart');
  // A problem ends it with its code (the window then stays open for a screenshot).
  const failed = await keepRunning({ address: 'x', waitUp: async () => false, start: () => { const c = new EventEmitter(); setTimeout(() => c.emit('exit', 1), 5); return c; } });
  assert.equal(failed, 1);
});

test('Windows window: the app says the window started it, so the shortcut can tell', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'windows-launcher-'));
  const app = await startServer({ port: 0, dataDir, readCaptures: false, writeTitles: false, readCalendarsEvery: 0, launcher: 'windows' });
  try {
    assert.deepEqual(await health(app.url), { ok: true, launcher: 'windows' });
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  assert.equal(await health('http://127.0.0.1:1'), null, 'nothing there');
});

test('start-windows.cmd: a window still running the version before ends harmlessly after an update', () => {
  const text = fs.readFileSync(path.join(root, 'start-windows.cmd'), 'utf8');
  assert.match(text, /node scripts\\windows-start\.js/);
  assert.match(text, /npm\.cmd install/);
  // The version before stopped reading after 445 bytes (453 with Windows line endings).
  for (const bytes of [Buffer.from(text), Buffer.from(text.replace(/\r?\n/g, '\r\n'))]) {
    for (const at of [445, 453]) {
      const lineStart = bytes.lastIndexOf(0x0a, at - 1) + 1;
      const lineEnd = bytes.indexOf(0x0a, at);
      const rest = bytes.subarray(at, lineEnd).toString().trim();
      assert.match(rest, /^:+$/, `byte ${at} lands in a line of colons`);
      assert.ok(lineStart > 0);
      // From there on, only colon lines until exit /b.
      const after = bytes.subarray(lineEnd + 1).toString().split(/\r?\n/);
      const stop = after.findIndex((line) => line.trim() === 'exit /b');
      assert.ok(stop >= 0 && after.slice(0, stop).every((line) => /^:*$/.test(line.trim())), 'then exit /b');
    }
  }
});

// Audit S10 (2026-12): an install cut off half way left node_modules there but unfinished, and the shortcut never
// finished it. The window now looks for every package and the editor's copies, and installs again when one is missing.
test('Windows window: an install cut off half way is finished before the app starts', () => {
  const here = new Set();
  const all = (dir) => {
    const deps = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).dependencies;
    for (const name of Object.keys(deps)) here.add(path.join(dir, 'node_modules', name, 'package.json'));
    for (const name of fs.readdirSync(path.join(root, 'public', 'vendor'))) here.add(path.join(dir, 'public', 'vendor', name));
  };
  all(root);
  const exists = (file) => here.has(file);
  assert.deepEqual(missingParts(root, { exists }), [], 'a finished install: nothing missing');

  here.delete(path.join(root, 'node_modules', 'prosemirror-view', 'package.json'));
  here.delete(path.join(root, 'public', 'vendor', 'prosemirror-model'));
  assert.deepEqual(missingParts(root, { exists }), ['node_modules/prosemirror-view', 'public/vendor/prosemirror-model']);

  const calls = [];
  const ok = installAgain(root, { command: ['C:\\Program Files\\nodejs\\node.exe', 'npm-cli.js', 'install', '--omit=dev'],
    run: (program, args, options) => { calls.push({ program, args, cwd: options.cwd }); return { status: 0 }; } });
  assert.equal(ok, true);
  assert.deepEqual(calls, [{ program: 'C:\\Program Files\\nodejs\\node.exe', args: ['npm-cli.js', 'install', '--omit=dev'], cwd: root }]);
  assert.equal(installAgain(root, { command: ['npm'], run: () => ({ status: 1 }) }), false, 'a failed install says so');
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'windows-start.js'), 'utf8'), /if \(missingParts\(\)\.length\)/, 'the window checks before it starts the app');
});

test('Windows leaves another program alone when it holds the address', async () => {
  for (const body of ['not JSON', '{}', '{"ok":false}', '{"ok":1,"launcher":"windows"}']) {
    const calls = [];
    const fetcher = async (url) => { calls.push(url); return new Response(body); };
    assert.equal(firstStep(await health('http://other.test', { fetcher })), 'taken');
    const { stopOther } = await import('../../scripts/windows-start.js');
    assert.equal(await stopOther('http://other.test', { fetcher, tries: 1, every: 0 }), false);
    assert.ok(calls.every((url) => url.endsWith('/api/health')));
  }
});
