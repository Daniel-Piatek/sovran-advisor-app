// Build locally; the bundle points to this checkout, and contains no personal data.
// `npm run desktop:build` only builds it (into build/); `npm run desktop:install` (mac-app.js) also puts it in
// Applications and the Dock.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { steadyNode } from './login-agent.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// The bundle's Info.plist. AppNodePath is Homebrew's own link rather than its versioned folder, which a
// `brew upgrade node` removes; if it is gone anyway, the launcher looks in the usual places (DesktopLauncher.swift).
export function infoPlist({ name, demo = false, projectPath, nodePath }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.sovran.advisor${demo ? '-demo' : ''}</string>
<key>CFBundleName</key><string>${name}</string>
<key>CFBundleDisplayName</key><string>${name}</string>
<key>CFBundleExecutable</key><string>${name}</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleIconFile</key><string>app.icns</string>
<key>CFBundleVersion</key><string>1</string>
<key>AppMode</key><string>${demo ? 'demo' : 'personal'}</string>
<key>AppPort</key><string>${demo ? '3310' : '3300'}</string>
<key>AppProjectPath</key><string>${xml(projectPath.replace(/\/$/, ''))}</string>
<key>AppNodePath</key><string>${xml(nodePath)}</string>
</dict></plist>`;
}

// Swift's build cache goes in the app's own build/ folder, not a fixed system temp folder: an install that may
// only write in its own folder could not build there.
export const swiftCache = (dir = root) => path.join(dir, 'build', '.swift-cache');

export function buildDesktop({ demo = false } = {}) {
  const name = demo ? 'Sovran Central Demo' : 'Sovran Central';
  const bundle = path.join(root, `build/${name}.app`);
  if (demo) execFileSync(process.execPath, [path.join(root, 'scripts/demo-icon.js')], { stdio: 'inherit' });
  fs.mkdirSync(path.join(bundle, 'Contents/MacOS'), { recursive: true });
  fs.mkdirSync(path.join(bundle, 'Contents/Resources'), { recursive: true });
  fs.mkdirSync(swiftCache(), { recursive: true });
  fs.writeFileSync(path.join(bundle, 'Contents/Info.plist'), infoPlist({ name, demo, projectPath: root, nodePath: steadyNode() }));
  fs.copyFileSync(path.join(root, demo ? 'build/demo.icns' : 'public/icons/app.icns'), path.join(bundle, 'Contents/Resources/app.icns'));
  execFileSync('/usr/bin/xcrun', ['swiftc', path.join(root, 'scripts/DesktopLauncher.swift'), '-o', path.join(bundle, `Contents/MacOS/${name}`), '-framework', 'AppKit', '-module-cache-path', swiftCache()]);
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', bundle]);
  return bundle;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(buildDesktop({ demo: process.argv.includes('--demo') }));
}
