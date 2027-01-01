// Made-up words for the steps that are done with the other parts of Sovran Central. The real ones are never in this public
// repository: they come with the cloud's page row (offering-central.js). Every key the code asks for gets its own number as its
// words, with up to three things filled in, so a test can find it on the page.

import fs from 'node:fs';

const code = ['steps', 'people'].map((name) => fs.readFileSync(new URL(`../public/offering-central-${name}.js`, import.meta.url), 'utf8')).join('\n');
export const centralKeys = [...new Set([...code.matchAll(/\bT\('([\w.]+)'/g)].map(([, key]) => key))];
export const centralWords = Object.fromEntries(centralKeys.map((key) => [key, `Words ${key} {1} {2} {3}`]));
