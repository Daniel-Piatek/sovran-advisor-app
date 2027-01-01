// Keeps the Mac's Sovran Central icon (Dock, Applications, Launchpad) showing the app's current icon (2027-01-01, the
// owner: the Dock still showed the old gold crown after the new look came in). The installed app carries its own copy
// of public/icons/app.icns, made when it was built (build-desktop.js), and an update never rebuilt it. So on each start
// of the personal copy on a Mac, every installed icon that opens this copy gets the current picture when its own
// differs: the picture is copied in, the app is signed again (as build-desktop.js does), and the Dock is asked to
// draw its icons again. When nothing differs, nothing is touched. Icons of another copy, and the Demo, are left alone.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { iconPlaces, projectOf } from './mac-app.js';

const call = (file, args) => new Promise((resolve) => {
  execFile(file, args, { timeout: 30_000 }, (error, stdout, stderr) => resolve({ code: error ? 1 : 0, out: `${stdout}${stderr}` }));
});

// Every installed icon of this copy: those install puts in Applications, and the one npm run desktop:build leaves in build/.
export function ourIcons({ root, home = os.homedir(), system = '/Applications' }) {
  const mine = path.resolve(root);
  const places = [...iconPlaces({ home, system }), path.join(mine, 'build', 'Sovran Central.app'), path.join(mine, 'build', 'Sovran Advisor.app')];
  return [...new Set(places)].filter((app) => projectOf(app) === mine);
}

const same = (a, b) => { try { return fs.readFileSync(a).equals(fs.readFileSync(b)); } catch { return false; } };

// → the icons that were given the current picture.
export async function refreshIcons({ root, home, system, run = call }) {
  const current = path.join(root, 'public', 'icons', 'app.icns');
  if (!fs.existsSync(current)) return [];
  const changed = [];
  for (const app of ourIcons({ root, home, system })) {
    const inside = path.join(app, 'Contents', 'Resources', 'app.icns');
    if (same(current, inside)) continue;
    try {
      fs.copyFileSync(current, inside);
      await run('/usr/bin/codesign', ['--force', '--sign', '-', app]);
      const now = new Date();
      fs.utimesSync(app, now, now); // Finder and Launchpad look again at an app whose folder changed
      changed.push(app);
    } catch { /* an icon this Mac user may not change: it keeps its picture */ }
  }
  if (changed.length) await run('/usr/bin/killall', ['Dock']); // the Dock draws its icons again, a blink
  return changed;
}
