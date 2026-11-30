// The generated built-ins and starters match the firmware next to this repo (../ReChord); skipped
// when it isn't there (Railway has none). After a firmware theme or layout change: npm run builtins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { exportBuiltins } from '../scripts/export-builtins.mjs';

const here = new URL('../', import.meta.url);
const firmware = fileURLToPath(new URL('../ReChord/', here));

test('builtins.gen.js and the starters are what the firmware has', { skip: !fs.existsSync(firmware) && 'no ../ReChord' }, () => {
  const files = exportBuiltins(firmware);
  for (const [rel, text] of Object.entries(files)) {
    const committed = fs.readFileSync(new URL(rel, here), 'utf8');
    assert.equal(committed, text, `${rel}: run npm run builtins`);
  }
});

test('nine starter bundles, both parts built-in', () => {
  const s = JSON.parse(fs.readFileSync(new URL('gallery/starters/starters.json', here), 'utf8'));
  assert.deepEqual(s.map((b) => b.name), ['Classic', 'Paper', 'Night', 'Contrast', 'Pink', 'LCD', 'Amber', 'Green LCD', 'Mono']);
  for (const b of s) {
    assert.equal(b.starter, true);
    assert.equal(b.license, 'CC0-1.0');
    assert.equal(b.layout.builtin, true);
    assert.ok(fs.existsSync(new URL(`gallery/starters/${b.theme.file}`, here)), b.theme.file);
  }
});
