// Sovran Central as an ordinary Mac app (2026-12-02): `npm run desktop:install` builds the crown-icon app
// (build-desktop.js), puts it in the main Applications folder and in the Dock, and opens it. It asks the person for
// nothing: no password, no window to click through.
//
// - The main Applications folder (/Applications) when this Mac user may write there (an administrator, which most
//   people are on their own Mac). Otherwise, or when /Applications already holds a Sovran Central that opens another
//   copy of the app (another person on the same Mac), the person's own Applications folder (~/Applications).
// - An older icon of this same copy (in ~/Applications, or the old name "Sovran Advisor") is removed, so Spotlight and
//   Launchpad show one Sovran Central; it is only an icon, nothing of the person's is in it. Icons that open another
//   copy of the app are never touched.
// - The Dock gets one Sovran Central. An old Dock icon that pointed at a removed copy is taken away (it would show a
//   question mark). If the person already has it in the Dock, the Dock is left exactly as it is.
//
// Updates never touch the installed app: each click runs scripts/desktop-server.js from the app's folder, so an
// update takes effect through it, and the icon finds Node.js again after Node.js is upgraded (DesktopLauncher.swift).
// Running this again is safe: it replaces the app in place and changes the Dock only when it has to.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const APP_NAME = 'Sovran Central';
const OLD_NAME = 'Sovran Advisor';
const BUDDY = '/usr/libexec/PlistBuddy';

// A program, as { code, out }; never a throw.
export const run = (file, args) => new Promise((resolve) => {
  execFile(file, args, { timeout: 60000 }, (error, stdout, stderr) => {
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, out: `${stdout}${stderr}` });
  });
});

const xml = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const unxml = (value) => value.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
const plain = (dir) => dir.replace(/\/+$/, '');

export const isWritable = (file) => { try { fs.accessSync(file, fs.constants.W_OK); return true; } catch { return false; } };

// The app folder an installed Sovran Central icon opens (its AppProjectPath), or null when it is not one of ours.
export function projectOf(app) {
  try {
    const text = fs.readFileSync(path.join(app, 'Contents', 'Info.plist'), 'utf8');
    if (!/<key>CFBundleIdentifier<\/key><string>com\.sovran\.advisor<\/string>/.test(text)) return null;
    const found = text.match(/<key>AppProjectPath<\/key><string>([^<]*)<\/string>/);
    return found ? plain(unxml(found[1])) : null;
  } catch { return null; }
}

// Where the app goes: the main Applications folder when the person may write there and it holds no Sovran Central
// of another copy; otherwise their own Applications folder.
export function chooseFolder({ root, home = os.homedir(), system = '/Applications', canWrite = isWritable }) {
  const shared = path.join(system, `${APP_NAME}.app`);
  const there = fs.existsSync(shared);
  if (canWrite(system) && (!there || (projectOf(shared) === plain(root) && canWrite(shared)))) return system;
  return path.join(home, 'Applications');
}

const ditto = (from, to) => execFileSync('/usr/bin/ditto', [from, to]);

// Copies the built app into the folder. The new copy is made beside it first and then swapped in, so a copy that
// fails half way leaves the one that was there, and an icon that is open keeps working.
// An app of that name that opens another copy of Sovran Central (or is not ours) is never replaced.
export function placeApp({ root, built, folder, copy = ditto }) {
  fs.mkdirSync(folder, { recursive: true });
  const target = path.join(folder, `${APP_NAME}.app`);
  if (fs.existsSync(target) && projectOf(target) !== plain(root)) {
    throw new Error(`${target} opens another copy of Sovran Central, so it was left as it is. Nothing was changed.`);
  }
  const fresh = path.join(folder, `.${APP_NAME}.app.new`);
  const old = path.join(folder, `.${APP_NAME}.app.old`);
  fs.rmSync(fresh, { recursive: true, force: true });
  fs.rmSync(old, { recursive: true, force: true });
  try {
    copy(built, fresh);
    if (fs.existsSync(target)) fs.renameSync(target, old);
    try { fs.renameSync(fresh, target); } catch (error) { if (fs.existsSync(old)) fs.renameSync(old, target); throw error; }
  } finally {
    fs.rmSync(fresh, { recursive: true, force: true });
  }
  fs.rmSync(old, { recursive: true, force: true });
  return target;
}

// Every place an icon of this app may have been put, by this script or by older install steps.
export const iconPlaces = ({ home = os.homedir(), system = '/Applications' } = {}) => [
  path.join(system, `${APP_NAME}.app`), path.join(home, 'Applications', `${APP_NAME}.app`),
  path.join(system, `${OLD_NAME}.app`), path.join(home, 'Applications', `${OLD_NAME}.app`),
];

// Removes older icons of this same copy of the app; icons of another copy are left alone. → the ones removed.
export function removeOldCopies({ root, target, home = os.homedir(), system = '/Applications' }) {
  const removed = [];
  for (const app of iconPlaces({ home, system })) {
    if (app === target || projectOf(app) !== plain(root)) continue;
    try { fs.rmSync(app, { recursive: true }); removed.push(app); } catch { /* not ours to remove after all */ }
  }
  return removed;
}

// The Dock's address for an app: file:///Applications/Sovran%20Central.app/
export const dockUrl = (app) => pathToFileURL(app).href.replace(/\/?$/, '/');
const pointsAt = (url, app) => { try { return plain(fileURLToPath(url)) === plain(app); } catch { return false; } };

// What to change in the Dock, from the addresses of its apps in order. `gone` are icons of this app that are no
// longer there: a Dock icon pointing at one of them is taken away.
export function dockPlan(urls, { target, gone = [] }) {
  if (urls.some((url) => pointsAt(url, target))) return { add: false, remove: [] };
  const remove = urls.map((url, at) => (gone.some((app) => pointsAt(url, app)) ? at : -1)).filter((at) => at >= 0);
  return { add: true, remove };
}

// One Dock icon, as `defaults write com.apple.dock persistent-apps -array-add` takes it.
export const dockTile = (app, label = APP_NAME) => '<dict><key>tile-data</key><dict><key>file-data</key><dict>'
  + `<key>_CFURLString</key><string>${xml(dockUrl(app))}</string><key>_CFURLStringType</key><integer>15</integer>`
  + `</dict><key>file-label</key><string>${xml(label)}</string></dict><key>tile-type</key><string>file-tile</string></dict>`;

// Reads the Dock's apps (their addresses; '' for a tile with none) from an exported copy of its settings.
async function dockApps(file, call) {
  const urls = [];
  for (let at = 0; at < 500; at++) {
    if ((await call(BUDDY, ['-c', `Print :persistent-apps:${at}`, file])).code !== 0) break;
    const url = await call(BUDDY, ['-c', `Print :persistent-apps:${at}:tile-data:file-data:_CFURLString`, file]);
    urls.push(url.code === 0 ? url.out.trim() : '');
  }
  return urls;
}

// Puts the app in the Dock (see dockPlan). → 'already' | 'added'. The Dock restarts once, only when it changed.
export async function addToDock({ target, gone = [], call = run, tmp = os.tmpdir() }) {
  const dir = fs.mkdtempSync(path.join(tmp, 'sovran-dock-'));
  try {
    const file = path.join(dir, 'dock.plist');
    const exported = await call('/usr/bin/defaults', ['export', 'com.apple.dock', file]);
    if (exported.code !== 0) throw new Error(`The Dock's settings could not be read (${exported.out.trim()}).`);
    const plan = dockPlan(await dockApps(file, call), { target, gone });
    if (!plan.add) return 'already';
    if (plan.remove.length) {
      for (const at of [...plan.remove].sort((a, b) => b - a)) {
        const deleted = await call(BUDDY, ['-c', `Delete :persistent-apps:${at}`, file]);
        if (deleted.code !== 0) throw new Error(`An old Dock icon could not be taken away (${deleted.out.trim()}).`);
      }
      const imported = await call('/usr/bin/defaults', ['import', 'com.apple.dock', file]);
      if (imported.code !== 0) throw new Error(`The Dock could not be changed (${imported.out.trim()}).`);
    }
    const added = await call('/usr/bin/defaults', ['write', 'com.apple.dock', 'persistent-apps', '-array-add', dockTile(target)]);
    if (added.code !== 0) throw new Error(`Sovran Central could not be added to the Dock (${added.out.trim()}).`);
    await call('/usr/bin/killall', ['Dock']);
    return 'added';
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// The whole step, after the app is built. A Dock that can't be changed never stops the install: the app is in
// Applications, and the person can drag it to the Dock.
// `only` (from --folder=<path>): the app goes in exactly that folder, made if it is missing, and nowhere else; if it
// can't go there, nothing is changed and it says why. No older icon elsewhere is removed, and no other Dock icon.
export async function installMacApp({ root, built, home = os.homedir(), system = '/Applications', only = null, dock = true, canWrite = isWritable, copy = ditto, call = run }) {
  if (only) {
    const folder = path.resolve(only);
    try { fs.mkdirSync(folder, { recursive: true }); } catch (error) { throw new Error(`The folder ${folder} could not be made (${error.message}). Nothing was changed.`); }
    if (!canWrite(folder)) throw new Error(`This Mac user can't write in ${folder}. Nothing was changed.`);
    const app = placeApp({ root, built, folder, copy });
    let docked = 'skipped';
    let dockError = null;
    if (dock) { try { docked = await addToDock({ target: app, call }); } catch (error) { docked = 'failed'; dockError = error.message; } }
    return { app, folder, only: true, removed: [], docked, dockError };
  }
  let folder = chooseFolder({ root, home, system, canWrite });
  let app;
  try {
    app = placeApp({ root, built, folder, copy });
  } catch (error) {
    // The Mac may refuse to replace an app in /Applications (System Settings › Privacy & Security › App Management).
    // One of this copy already there still opens it: keep that one.
    const there = path.join(folder, `${APP_NAME}.app`);
    if (projectOf(there) !== plain(root)) {
      if (folder === system) { folder = path.join(home, 'Applications'); app = placeApp({ root, built, folder, copy }); } else throw error;
    } else app = there;
  }
  const removed = removeOldCopies({ root, target: app, home, system });
  let docked = 'skipped';
  let dockError = null;
  if (dock) {
    const gone = iconPlaces({ home, system }).filter((place) => place !== app && !fs.existsSync(place));
    try { docked = await addToDock({ target: app, gone, call }); } catch (error) { docked = 'failed'; dockError = error.message; }
  }
  return { app, folder, removed, docked, dockError };
}

// In plain words, for the person (and for Claude, who reads it out).
export function describe({ app, folder, only, removed, docked, dockError }, system = '/Applications') {
  const lines = [only ? `Sovran Central is in the folder you chose: ${app}` : folder === system
    ? `Sovran Central is in the Applications folder: ${app}`
    : `Sovran Central is in your own Applications folder (this Mac user can't add apps to the main one): ${app}`];
  if (removed.length) lines.push(`The older icon was removed: ${removed.join(', ')}`);
  if (docked === 'added') lines.push('It is in the Dock now.');
  if (docked === 'already') lines.push('It was already in the Dock.');
  if (docked === 'failed') lines.push(`It could not be added to the Dock (${dockError}). Drag it from Applications to the Dock instead.`);
  return lines.join('\n');
}

// --folder=<path> (or --folder <path>): the app goes in exactly that folder, to try it out without touching the real
// Applications folder. A --folder with no path stops everything rather than quietly using /Applications.
export function folderOption(args) {
  const at = args.findIndex((arg) => arg === '--folder' || arg.startsWith('--folder='));
  if (at < 0) return null;
  const value = args[at] === '--folder' ? args[at + 1] : args[at].slice('--folder='.length);
  if (!value || value.startsWith('--')) throw new Error('--folder needs a folder, like --folder="$HOME/Downloads/try-apps". Nothing was changed.');
  return value;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.platform !== 'darwin') {
    console.log('This is for a Mac only. Nothing was changed.');
  } else {
    try {
      const { buildDesktop } = await import('./build-desktop.js');
      const root = fileURLToPath(new URL('../', import.meta.url));
      // --folder=<path> puts it in another folder instead of /Applications (to try it out without touching the real one).
      const only = folderOption(process.argv.slice(2));
      const done = await installMacApp({ root, built: buildDesktop(), only, dock: !process.argv.includes('--no-dock') });
      console.log(describe(done));
      if (!process.argv.includes('--no-open')) await run('/usr/bin/open', [done.app]);
    } catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
