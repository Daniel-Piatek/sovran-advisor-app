import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  chooseFolder, placeApp, removeOldCopies, projectOf, dockPlan, dockTile, dockUrl, addToDock, installMacApp, describe, folderOption,
} from '../../scripts/mac-app.js';
import { infoPlist, swiftCache } from '../../scripts/build-desktop.js';

const root = '/Users/ana/Sovran Advisor';
const scratch = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-app-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };

// A built app as build-desktop.js makes it, opening the given app folder.
function makeApp(where, projectPath = root, mark = 'new') {
  fs.mkdirSync(path.join(where, 'Contents', 'MacOS'), { recursive: true });
  fs.writeFileSync(path.join(where, 'Contents', 'Info.plist'), infoPlist({ name: 'Sovran Central', projectPath, nodePath: '/opt/homebrew/bin/node' }));
  fs.writeFileSync(path.join(where, 'Contents', 'MacOS', 'Sovran Central'), mark);
  return where;
}
const copy = (from, to) => fs.cpSync(from, to, { recursive: true });
const mark = (app) => fs.readFileSync(path.join(app, 'Contents', 'MacOS', 'Sovran Central'), 'utf8');

// A stand-in Dock: its apps' addresses, and every program asked.
function fakeDock(urls) {
  const calls = [];
  let apps = [...urls];
  const call = async (file, args) => {
    calls.push([path.basename(file), ...args.filter((a) => !a.endsWith('dock.plist'))].join(' '));
    if (file.endsWith('PlistBuddy')) {
      const [, command] = args;
      const print = command.match(/^Print :persistent-apps:(\d+)(:tile-data:file-data:_CFURLString)?$/);
      if (print) {
        const at = Number(print[1]);
        if (at >= apps.length) return { code: 1, out: 'Does Not Exist' };
        if (print[2] && !apps[at]) return { code: 1, out: 'Does Not Exist' };
        return { code: 0, out: print[2] ? `${apps[at]}\n` : 'Dict {}' };
      }
      const deleted = command.match(/^Delete :persistent-apps:(\d+)$/);
      if (deleted) { apps.splice(Number(deleted[1]), 1); return { code: 0, out: '' }; }
    }
    if (file.endsWith('defaults') && args[0] === 'write') apps.push(args[4].match(/<string>(file:[^<]*)<\/string>/)[1]);
    return { code: 0, out: '' };
  };
  return { call, calls, apps: () => apps };
}

test('the app goes in the main Applications folder when this Mac user may write there', (t) => {
  const dir = scratch(t);
  const system = path.join(dir, 'Applications');
  const home = path.join(dir, 'home');
  fs.mkdirSync(system);
  assert.equal(chooseFolder({ root, home, system, canWrite: () => true }), system);
  assert.equal(chooseFolder({ root, home, system, canWrite: () => false }), path.join(home, 'Applications'), 'no password is asked: their own folder instead');
  makeApp(path.join(system, 'Sovran Central.app'), root);
  assert.equal(chooseFolder({ root: `${root}/`, home, system, canWrite: () => true }), system, 'its own earlier copy is replaced');
  fs.rmSync(path.join(system, 'Sovran Central.app'), { recursive: true });
  makeApp(path.join(system, 'Sovran Central.app'), '/Users/ben/Sovran Advisor');
  assert.equal(chooseFolder({ root, home, system, canWrite: () => true }), path.join(home, 'Applications'), 'another person’s copy is never replaced');
});

test('the app is swapped in whole: a copy that fails leaves the one that was there', (t) => {
  const dir = scratch(t);
  const folder = path.join(dir, 'Applications');
  const built = makeApp(path.join(dir, 'build', 'Sovran Central.app'), root, 'v1');
  const app = placeApp({ root, built, folder, copy });
  assert.equal(app, path.join(folder, 'Sovran Central.app'));
  assert.equal(mark(app), 'v1');
  fs.writeFileSync(path.join(built, 'Contents', 'MacOS', 'Sovran Central'), 'v2');
  placeApp({ root, built, folder, copy });
  assert.equal(mark(app), 'v2');
  assert.throws(() => placeApp({ root, built, folder, copy: () => { throw new Error('disk full'); } }), /disk full/);
  assert.equal(mark(app), 'v2');
  assert.deepEqual(fs.readdirSync(folder), ['Sovran Central.app'], 'nothing half made is left beside it');
  const other = makeApp(path.join(dir, 'build', 'Other copy.app'), '/Users/ben/Sovran Advisor', 'ben');
  fs.rmSync(app, { recursive: true });
  fs.cpSync(other, app, { recursive: true });
  assert.throws(() => placeApp({ root, built, folder, copy }), /another copy/);
  assert.equal(mark(app), 'ben', 'an app that opens another copy is never replaced');
});

test('older icons of this same copy are removed; an icon of another copy is left alone', (t) => {
  const dir = scratch(t);
  const system = path.join(dir, 'Applications');
  const home = path.join(dir, 'home');
  const target = makeApp(path.join(system, 'Sovran Central.app'));
  const mine = makeApp(path.join(home, 'Applications', 'Sovran Central.app'));
  const oldName = makeApp(path.join(home, 'Applications', 'Sovran Advisor.app'));
  const theirs = makeApp(path.join(system, 'Sovran Advisor.app'), '/Users/ben/Sovran Advisor');
  fs.mkdirSync(path.join(home, 'Applications', 'Other.app'));
  assert.deepEqual(removeOldCopies({ root, target, home, system }).sort(), [mine, oldName].sort());
  assert.ok(fs.existsSync(target));
  assert.ok(fs.existsSync(theirs));
  assert.ok(fs.existsSync(path.join(home, 'Applications', 'Other.app')));
  assert.equal(projectOf(theirs), '/Users/ben/Sovran Advisor');
  assert.equal(projectOf(path.join(home, 'Applications', 'Other.app')), null);
});

test('the Dock gets one Sovran Central, in place of an old icon that no longer opens', () => {
  const target = '/Applications/Sovran Central.app';
  const old = '/Users/ana/Applications/Sovran Central.app';
  const safari = 'file:///Applications/Safari.app/';
  assert.equal(dockUrl(target), 'file:///Applications/Sovran%20Central.app/');
  assert.deepEqual(dockPlan([safari, dockUrl(target)], { target, gone: [old] }), { add: false, remove: [] });
  assert.deepEqual(dockPlan([safari], { target, gone: [old] }), { add: true, remove: [] });
  assert.deepEqual(dockPlan([dockUrl(old), safari, dockUrl(old)], { target, gone: [old] }), { add: true, remove: [0, 2] });
  assert.deepEqual(dockPlan([dockUrl(old)], { target, gone: [] }), { add: true, remove: [] }, 'an old icon that still opens stays');
  const tile = dockTile(target);
  assert.match(tile, /<key>_CFURLString<\/key><string>file:\/\/\/Applications\/Sovran%20Central.app\/<\/string>/);
  assert.match(tile, /<key>file-label<\/key><string>Sovran Central<\/string>/);
  assert.match(tile, /<key>tile-type<\/key><string>file-tile<\/string>/);
});

test('adding to the Dock: already there changes nothing; otherwise the old icon goes, the new one is added, the Dock restarts once', async (t) => {
  const tmp = scratch(t);
  const target = '/Applications/Sovran Central.app';
  const old = '/Users/ana/Applications/Sovran Central.app';
  const safari = 'file:///Applications/Safari.app/';

  const there = fakeDock([safari, '', dockUrl(target)]);
  assert.equal(await addToDock({ target, gone: [old], call: there.call, tmp }), 'already');
  assert.ok(!there.calls.some((c) => /write|import|killall|Delete/.test(c)), there.calls.join('\n'));

  const moved = fakeDock([dockUrl(old), safari]);
  assert.equal(await addToDock({ target, gone: [old], call: moved.call, tmp }), 'added');
  assert.deepEqual(moved.apps(), [safari, dockUrl(target)]);
  assert.equal(moved.calls.filter((c) => c.startsWith('killall Dock')).length, 1);
  assert.ok(moved.calls.some((c) => c === 'defaults import com.apple.dock'));

  const fresh = fakeDock([safari]);
  assert.equal(await addToDock({ target, call: fresh.call, tmp }), 'added');
  assert.ok(!fresh.calls.some((c) => c.startsWith('defaults import')), 'nothing to take away: the Dock is only added to');
  assert.deepEqual(fs.readdirSync(tmp), [], 'its copy of the Dock settings is cleaned away');
});

test('the whole step: built app into Applications, older icon removed, Dock updated; a Dock that fails never stops it', async (t) => {
  const dir = scratch(t);
  const system = path.join(dir, 'Applications');
  const home = path.join(dir, 'home');
  fs.mkdirSync(system);
  const built = makeApp(path.join(dir, 'build', 'Sovran Central.app'));
  const old = makeApp(path.join(home, 'Applications', 'Sovran Central.app'), root, 'old');
  const dock = fakeDock([dockUrl(old)]);
  const done = await installMacApp({ root, built, home, system, canWrite: () => true, copy, call: dock.call });
  assert.equal(done.app, path.join(system, 'Sovran Central.app'));
  assert.deepEqual(done.removed, [old]);
  assert.equal(done.docked, 'added');
  assert.deepEqual(dock.apps(), [dockUrl(done.app)]);
  assert.match(describe(done, system), /in the Applications folder/);
  assert.match(describe(done, system), /in the Dock now/);

  const broken = async () => ({ code: 1, out: 'no' });
  const again = await installMacApp({ root, built, home, system, canWrite: () => true, copy, call: broken });
  assert.equal(again.docked, 'failed');
  assert.ok(fs.existsSync(again.app));
  assert.match(describe(again, system), /Drag it from Applications to the Dock/);

  const own = await installMacApp({ root, built, home: path.join(dir, 'home2'), system, canWrite: (f) => !f.startsWith(system), copy, call: fakeDock([]).call });
  assert.equal(own.folder, path.join(dir, 'home2', 'Applications'));
  assert.match(describe(own, system), /your own Applications folder/);
});

test('the icon is built with Node.js’s steady path and its build cache in the app’s own folder', () => {
  const text = infoPlist({ name: 'Sovran Central', projectPath: '/Users/ana/Sovran & Co/', nodePath: '/opt/homebrew/bin/node' });
  assert.match(text, /<key>AppProjectPath<\/key><string>\/Users\/ana\/Sovran &amp; Co<\/string>/);
  assert.match(text, /<key>AppNodePath<\/key><string>\/opt\/homebrew\/bin\/node<\/string>/);
  assert.match(text, /<key>CFBundleIdentifier<\/key><string>com.sovran.advisor<\/string>/);
  assert.equal(swiftCache('/Users/ana/Sovran Advisor'), '/Users/ana/Sovran Advisor/build/.swift-cache');
  assert.doesNotMatch(fs.readFileSync(new URL('../../scripts/build-desktop.js', import.meta.url), 'utf8'), /\/private\/tmp/);
});

test('the icon finds Node.js again after it was upgraded or moved', () => {
  const swift = fs.readFileSync(new URL('../../scripts/DesktopLauncher.swift', import.meta.url), 'utf8');
  for (const place of ['"AppNodePath"', '"/opt/homebrew/bin/node"', '"/usr/local/bin/node"', '"command -v node"']) assert.ok(swift.includes(place), place);
  assert.match(swift, /Node\.js was not found on this Mac/);
});

test('a chosen folder (--folder) is made if missing, and the app goes there and nowhere else', async (t) => {
  const dir = scratch(t);
  const home = path.join(dir, 'home');
  const system = path.join(dir, 'Applications');
  const built = makeApp(path.join(dir, 'build', 'Sovran Central.app'));
  const mine = makeApp(path.join(home, 'Applications', 'Sovran Central.app'), root, 'old');
  const chosen = path.join(dir, 'Downloads', 'try-apps');
  assert.equal(fs.existsSync(chosen), false);
  const dock = fakeDock([dockUrl(mine)]);
  const done = await installMacApp({ root, built, home, system, only: chosen, dock: false, copy, call: dock.call });
  assert.equal(done.app, path.join(chosen, 'Sovran Central.app'));
  assert.equal(mark(done.app), 'new');
  assert.deepEqual(done.removed, []);
  assert.equal(mark(mine), 'old', 'the icon in ~/Applications is left exactly as it was');
  assert.equal(fs.existsSync(system), false, 'nothing is put in /Applications');
  assert.deepEqual(dock.calls, [], 'the Dock is not touched with --no-dock');
  assert.match(describe(done), /in the folder you chose/);

  // A folder it can't write in stops everything: no fallback to ~/Applications or /Applications.
  const home2 = path.join(dir, 'home2');
  await assert.rejects(installMacApp({ root, built, home: home2, system, only: path.join(dir, 'locked'), canWrite: () => false, copy, call: dock.call }), /can't write in .*Nothing was changed/);
  assert.equal(fs.existsSync(path.join(home2, 'Applications')), false);
  assert.equal(fs.existsSync(system), false);
  // A file where the folder should be: also a stop.
  fs.writeFileSync(path.join(dir, 'a-file'), 'x');
  await assert.rejects(installMacApp({ root, built, home: home2, system, only: path.join(dir, 'a-file', 'apps'), copy, call: dock.call }), /could not be made.*Nothing was changed/);
  assert.equal(fs.existsSync(path.join(home2, 'Applications')), false);
});

test('--folder is read with = or a space, and a --folder with no folder stops', () => {
  assert.equal(folderOption(['--no-dock']), null);
  assert.equal(folderOption(['--folder=/Users/d/try apps', '--no-open']), '/Users/d/try apps');
  assert.equal(folderOption(['--folder', '/Users/d/try', '--no-dock']), '/Users/d/try');
  assert.throws(() => folderOption(['--folder=']), /needs a folder/);
  assert.throws(() => folderOption(['--folder', '--no-dock']), /needs a folder/);
  assert.throws(() => folderOption(['--folder']), /needs a folder/);
});
