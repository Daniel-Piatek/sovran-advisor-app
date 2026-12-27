// Do the help pages still say what the app does? (the owner's wish, 27 Dec 2026: "whenever changes get made to the app, that help
// document gets changed also"). Run it before a change is committed or merged:
//
//   npm run help-check              what changed since main online, committed or not
//   npm run help-check -- <commit>  since that commit
//
// It fails when a screen's file changed and no help page that names the file (its "How it works") changed with it. When a change
// shows nowhere on a screen, say so in the commit message: "Help pages: nothing to change, <why>".
// Below that, as a hint and never a failure: words in bold on the changed pages that the app's own code doesn't hold.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { allDocs } from '../docs.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
// Behind every screen at once: a change here is judged by eye, not by one page.
const SHARED = new Set(['public/ui.js', 'public/shell.js', 'public/app.js', 'public/library.js', 'public/editor.js']);
export const SAID_SO = /^Help pages: nothing to change, \S/m;

// changed: file names. docs: [{ id, markdown }]. → { missing: [{ file, pages }], unnamed: [file] }
export function helpGaps(changed, docs) {
  const screens = changed.filter((f) => /^public\/[^/]+\.js$/.test(f) && !SHARED.has(f));
  const pagesOf = (file) => docs.filter((d) => d.markdown.includes(`\`${file}\``)).map((d) => d.id);
  const touched = new Set(changed.filter((f) => /^docs\/[^/]+\.md$/.test(f)).map((f) => f.slice(5, -3)));
  const missing = []; const unnamed = [];
  for (const file of screens) {
    const pages = pagesOf(file);
    if (!pages.length) unnamed.push(file); else if (!pages.some((id) => touched.has(id))) missing.push({ file, pages });
  }
  return { missing, unnamed };
}

// Words in bold in a page's first layer that stand nowhere in the app's code: maybe a button with a new name.
const plain = (text) => text.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\\'/g, "'").replace(/\s+/g, ' ').toLowerCase();
export function unknownWords(markdown, code) {
  const has = plain(code);
  return [...markdown.split('## How it works')[0].matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]).filter((w) => !has.includes(plain(w).replace(/[.:,]+$/, '').trim()));
}

function main() {
  const base = process.argv[2] ?? 'origin/main';
  const from = git('merge-base', base, 'HEAD');
  const changed = [...new Set([...git('diff', '--name-only', from).split('\n'), ...git('ls-files', '--others', '--exclude-standard').split('\n')])].filter(Boolean);
  const docs = allDocs();
  const { missing, unnamed } = helpGaps(changed, docs);
  const saidSo = SAID_SO.test(git('log', '--format=%B', `${from}..HEAD`));
  for (const { file, pages } of missing) console.log(`${file} changed; read ${pages.map((p) => `docs/${p}.md`).join(', ')} and bring it up to date.`);
  for (const file of unnamed) console.log(`(no help page names ${file}: does one need to?)`);
  const code = [ROOT, path.join(ROOT, 'public')].flatMap((dir) => fs.readdirSync(dir).filter((n) => n.endsWith('.js')).map((n) => fs.readFileSync(path.join(dir, n), 'utf8'))).join('\n');
  for (const d of docs.filter((x) => changed.includes(`docs/${x.id}.md`))) {
    const words = unknownWords(d.markdown, code);
    if (words.length) console.log(`(docs/${d.id}.md, in bold but not found in the app, look whether it is still called so: ${words.join(' · ')})`);
  }
  if (!missing.length) console.log('Help pages: every changed screen has its page changed with it.');
  else if (saidSo) console.log('A commit says there is nothing to change on the help pages.');
  else process.exitCode = 1;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
