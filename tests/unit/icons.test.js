// The app icon: one source (design/icon.svg), every size made from it by `npm run icons`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { outDir, root, roundSvg, tileSvg, tabSvg, manifest, pngs, readTokens, ico } from '../../scripts/icons.js';

const stale = 'run `npm run icons` after changing design/icon.svg or an icon token';

test('the generated icons still match the source and the tokens', () => {
  assert.equal(fs.readFileSync(`${outDir}favicon.svg`, 'utf8'), tabSvg(), stale);
  assert.equal(fs.readFileSync(`${root}public/manifest.webmanifest`, 'utf8'), manifest(), stale);
});

test('every size is there', () => {
  const expected = ['favicon.svg', 'favicon.ico', 'app.icns', ...pngs.map((p) => p.file)].sort();
  assert.deepEqual(fs.readdirSync(outDir).sort(), expected);
});

test('the icon colours come from the tokens', () => {
  const tokens = readTokens();
  for (const name of ['--icon-base']) {
    assert.match(tokens[name], /^#[0-9a-f]{6}$/i, `${name} is a colour`);
    assert.ok(roundSvg().includes(`${name}: ${tokens[name]};`), `${name} is in the icon`);
  }
});

test('the icon preserves the exact Open Circle supplied by the owner', () => {
  const embedded = roundSvg().match(/href="data:image\/png;base64,([^"]+)"/);
  assert.ok(embedded, 'the supplied PNG is embedded in the icon source');
  const hash = createHash('sha256').update(Buffer.from(embedded[1], 'base64')).digest('hex');
  assert.equal(hash, 'de5d9efdfab7f796d1ec2ebccd2578731dbbb643fee34de5abbf6efa7c9bc0eb');
});

test('the tile version fills the whole square', () => {
  assert.match(tileSvg(), /<rect width="300" height="300" style="fill: var\(--icon-base\)"\/>/);
});

test('a .ico holds each picture with its size', () => {
  const file = ico([{ size: 16, png: Buffer.from('aa') }, { size: 32, png: Buffer.from('bbb') }]);
  assert.equal(file.readUInt16LE(4), 2);
  assert.equal(file.readUInt8(6), 16);
  assert.equal(file.readUInt8(22), 32);
  assert.equal(file.readUInt32LE(6 + 8), 2);
  assert.equal(file.readUInt32LE(6 + 12), 38);
  assert.equal(file.subarray(38, 40).toString(), 'aa');
});

test("the browser tab shows the brand's crown alone, as supplied (2027-01-01)", () => {
  // Live Sovran Brand v4/04-Web/favicon.svg, byte for byte.
  assert.equal(createHash('sha256').update(tabSvg()).digest('hex'), '55eac82556b8dcda1ed83317ef678454d869a76b9913adb256bfdd702a0901cd');
  assert.doesNotMatch(tabSvg(), /<image/, 'the crown is drawn, not the Open Circle picture');
  assert.deepEqual(pngs.filter((p) => p.file.startsWith('favicon')).map((p) => p.shape), ['tab', 'tab', 'tab']);
});
