// The Mac's icon is brought up to the app's current picture (scripts/icon-refresh.js), on a made-up Mac in a temp folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { refreshIcons } from '../../scripts/icon-refresh.js';

function mac() {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'icon-refresh-'));
  const root = path.join(top, 'Sovran Advisor');
  const home = path.join(top, 'home');
  const system = path.join(top, 'Applications');
  fs.mkdirSync(path.join(root, 'public', 'icons'), { recursive: true });
  fs.writeFileSync(path.join(root, 'public', 'icons', 'app.icns'), 'new crown');
  const icon = (folder, name, project, picture = 'old crown', id = 'com.sovran.advisor') => {
    const app = path.join(folder, `${name}.app`);
    fs.mkdirSync(path.join(app, 'Contents', 'Resources'), { recursive: true });
    fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'),
      `<plist><dict><key>CFBundleIdentifier</key><string>${id}</string><key>AppProjectPath</key><string>${project}</string></dict></plist>`);
    fs.writeFileSync(path.join(app, 'Contents', 'Resources', 'app.icns'), picture);
    return app;
  };
  return { top, root, home, system, icon };
}
const picture = (app) => fs.readFileSync(path.join(app, 'Contents', 'Resources', 'app.icns'), 'utf8');

test('an installed icon of this copy gets the current picture, is signed again, and the Dock draws again', async () => {
  const m = mac();
  const installed = m.icon(m.system, 'Sovran Central', m.root);
  const built = m.icon(path.join(m.root, 'build'), 'Sovran Central', m.root);
  const calls = [];
  const changed = await refreshIcons({ root: m.root, home: m.home, system: m.system, run: async (file, args) => { calls.push([file, ...args]); return { code: 0 }; } });
  assert.deepEqual(changed.sort(), [built, installed].sort());
  assert.equal(picture(installed), 'new crown');
  assert.equal(picture(built), 'new crown');
  assert.deepEqual(calls.filter((c) => c[0] === '/usr/bin/codesign').map((c) => c.at(-1)).sort(), [built, installed].sort());
  assert.deepEqual(calls.at(-1), ['/usr/bin/killall', 'Dock']);
});

test('nothing is touched when the icon already shows the current picture', async () => {
  const m = mac();
  m.icon(m.system, 'Sovran Central', m.root, 'new crown');
  const calls = [];
  assert.deepEqual(await refreshIcons({ root: m.root, home: m.home, system: m.system, run: async (...a) => { calls.push(a); return { code: 0 }; } }), []);
  assert.deepEqual(calls, []);
});

test("another copy's icon and the Demo are left alone", async () => {
  const m = mac();
  const other = m.icon(m.system, 'Sovran Central', path.join(m.top, 'someone else'));
  const demo = m.icon(path.join(m.root, 'build'), 'Sovran Central', m.root, 'demo crown', 'com.sovran.advisor-demo');
  assert.deepEqual(await refreshIcons({ root: m.root, home: m.home, system: m.system, run: async () => ({ code: 0 }) }), []);
  assert.equal(picture(other), 'old crown');
  assert.equal(picture(demo), 'demo crown');
});
