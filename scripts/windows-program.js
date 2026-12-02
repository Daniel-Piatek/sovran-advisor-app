// Finding an AI program on Windows (ChatGPT's Codex, Claude Code), the same way for the Check button, the
// Assistant's chat and the background helpers (WINDOWS-REPORT.md, 2026-12: Check used the Windows command
// shell and found a program that chat then could not start).
//
// Windows starts a program file (.exe) directly, but not the small .cmd launcher npm puts next to a program
// installed with `npm install -g` (Codex is one). So: an .exe is started as it is; an npm launcher is read to
// find the JavaScript file it runs, and that file is started with this same Node.js. No command shell is used,
// so a long question with quotes or & in it reaches the program exactly as written.
//
// Looked for in the folders on the PATH, then in the folders these programs are usually installed in, because an
// app started before the program was installed still has the old PATH (npm's folder in AppData\Roaming\npm,
// Claude Code's in .local\bin). Looked up each time, so installing works without restarting the app.

import fs from 'node:fs';
import path from 'node:path';

const isFile = (file) => { try { return fs.statSync(file).isFile(); } catch { return false; } };
const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };

// The folders to look in, in order: the PATH, then the usual ones. Windows writes Path, not PATH.
export function windowsFolders(env = process.env) {
  const value = (name) => env[name] ?? env[Object.keys(env).find((key) => key.toUpperCase() === name.toUpperCase())] ?? '';
  const onPath = String(value('PATH')).split(';').map((dir) => dir.trim().replace(/^"|"$/g, '')).filter(Boolean);
  const usual = [
    value('APPDATA') && path.win32.join(value('APPDATA'), 'npm'),
    value('USERPROFILE') && path.win32.join(value('USERPROFILE'), '.local', 'bin'),
  ].filter(Boolean);
  return [...new Set([...onPath, ...usual])];
}

// The JavaScript file an npm launcher (.cmd) runs: npm writes it as "%dp0%\node_modules\...\bin\codex.js".
export function npmScript(launcherText, launcherFile) {
  const match = /"%~?dp0%?\\([^"]+?\.[cm]?js)"/i.exec(String(launcherText ?? ''));
  return match ? path.win32.join(path.win32.dirname(launcherFile), match[1]) : null;
}

// The command to start `name` with: [program.exe], or [node.exe, the script an npm launcher runs], or [name] as
// given when it is nowhere to be found (it then reads as "not installed"). A command with a folder in it
// (C:\...\codex.exe, or a test's stand-in) is left as it is.
export function windowsCommand(command, { env = process.env, node = process.execPath, exists = isFile, read = readText } = {}) {
  const [name, ...rest] = command;
  if (!name || /[\\/]/.test(name) || path.win32.extname(name)) return command;
  for (const dir of windowsFolders(env)) {
    const exe = path.win32.join(dir, `${name}.exe`);
    if (exists(exe)) return [exe, ...rest];
    for (const ext of ['.cmd', '.bat']) {
      const launcher = path.win32.join(dir, `${name}${ext}`);
      if (!exists(launcher)) continue;
      const script = npmScript(read(launcher), launcher);
      if (script && exists(script)) return [node, script, ...rest];
    }
  }
  return command;
}

// The one used everywhere: on Windows the command above, elsewhere the command as it is.
export const startable = (command, { platform = process.platform, ...more } = {}) =>
  (platform === 'win32' ? windowsCommand(command, more) : command);
