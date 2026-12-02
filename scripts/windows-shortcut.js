// The Sovran Central shortcut on Windows (INSTALL.md, Windows step 4): `node scripts\windows-shortcut.js` in the
// app's folder. Puts a "Sovran Central" shortcut on the Desktop and in the Start menu, both opening start-windows.cmd.
//
// Windows is asked where the Desktop really is (WINDOWS-REPORT.md, 2026-12): when OneDrive keeps the Desktop, it is
// not in the user folder, and a shortcut written to the user folder's Desktop never shows. The Start menu shortcut
// is a second way in if the Desktop one can't be made. It says plainly which were made, and if none, how to start
// the app from its folder.

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLACES = { Desktop: 'on your desktop', Programs: 'in the Start menu' };

// The PowerShell that makes them: one line "Desktop=<file>" or "Programs=<file>" for each shortcut it made.
// The folder goes in as a PowerShell '…' string (a ' is written twice), so no folder name can break it.
export function shortcutScript(appDir) {
  const text = (value) => `'${String(value).replace(/'/g, "''")}'`;
  return [
    `$app = ${text(appDir)}`,
    `foreach ($where in @(${Object.keys(PLACES).map(text).join(', ')})) {`,
    '  try {',
    '    $dir = [Environment]::GetFolderPath($where)',
    '    if (-not $dir) { continue }',
    '    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }',
    "    $file = Join-Path $dir 'Sovran Central.lnk'",
    '    $s = (New-Object -ComObject WScript.Shell).CreateShortcut($file)',
    "    $s.TargetPath = Join-Path $app 'start-windows.cmd'",
    '    $s.WorkingDirectory = $app',
    "    $s.IconLocation = Join-Path $app 'public\\icons\\favicon.ico'",
    '    $s.Save()',
    '    if (Test-Path -LiteralPath $file) { Write-Output "$where=$file" }',
    '  } catch { }',
    '}',
  ].join('\n');
}

// PowerShell's -EncodedCommand: the script as UTF-16 in base64 (no quoting through the command line at all).
export const encoded = (script) => Buffer.from(script, 'utf16le').toString('base64');

// What PowerShell printed → { Desktop: file, Programs: file } for those made.
export function madeFrom(output) {
  const made = {};
  for (const line of String(output ?? '').split(/\r?\n/)) {
    const at = line.indexOf('=');
    const where = line.slice(0, at).trim();
    if (at > 0 && PLACES[where]) made[where] = line.slice(at + 1).trim();
  }
  return made;
}

// The words for the person: where the shortcuts are, or how to start it without one.
export function report(made, appDir) {
  const where = Object.keys(PLACES).filter((key) => made[key]);
  if (made.Desktop) return `Made the Sovran Central shortcut ${where.map((key) => PLACES[key]).join(' and ')} (${made.Desktop}).`;
  if (made.Programs) return `Could not put a shortcut on the desktop, so it is in the Start menu: press the Windows key and type Sovran Central.`;
  return `Could not make a shortcut. To start Sovran Central, open the folder ${appDir} and double-click start-windows.cmd.`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  if (process.platform !== 'win32') {
    console.log('This makes the Windows shortcut; on a Mac, the app icon is made with npm run desktop:build.');
    process.exit(1);
  }
  const ran = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded(shortcutScript(appDir))], { encoding: 'utf8', timeout: 60_000 });
  const made = madeFrom(ran.stdout);
  console.log(report(made, appDir));
  process.exit(made.Desktop || made.Programs ? 0 : 1);
}
