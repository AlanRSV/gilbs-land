// gallerylint: one failing file per rule (docs/PLAN.md 11), and every starter passes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lintTheme, lintLayout, lintBundle, nameRule } from '../src/gallerylint.js';
import { BUILTINS, RETRO_BUILTINS, themeFileText, retroFileText } from '../src/themes.js';
import { BUILTIN_LAYOUTS, layoutFileText } from '../src/layouts.js';

const pink = themeFileText('Pinkie Pie', BUILTINS[4].colors);
const retro = retroFileText('Sunset', { glass: '#2B1B3D', ink: '#F2C6E0', highlight: '#FF7FB0' });
const msgs = (r) => r.errors.map((e) => e.msg).join(' | ');

test('the editor’s own files pass', () => {
  assert.deepEqual(lintTheme(pink, 'modern', 'Pinkie Pie.txt').errors, []);
  assert.deepEqual(lintTheme(retro, 'retro', 'Sunset.txt').errors, []);
  assert.deepEqual(lintLayout(layoutFileText('Mine', { np: [{ kind: 'box', x: 0, y: 0, w: 10, h: 10 }] })).errors, []);
});

test('every starter passes: the built-in themes and layouts', () => {
  for (const b of BUILTINS) assert.deepEqual(lintTheme(themeFileText(b.name + ' copy', b.colors), 'modern').errors, [], b.name);
  for (const b of RETRO_BUILTINS) assert.deepEqual(lintTheme(retroFileText(b.name + ' copy', b), 'retro').errors, [], b.name);
  for (const [n, t] of Object.entries(BUILTIN_LAYOUTS)) assert.deepEqual(lintLayout(t).errors, [], n);
  const dir = new URL('../gallery/starters/', import.meta.url);
  for (const look of ['modern', 'retro']) {
    for (const f of fs.readdirSync(new URL(`${look}/`, dir))) {
      const text = fs.readFileSync(new URL(`${look}/${f}`, dir), 'utf8');
      const r = f.endsWith('.theme.txt') ? lintTheme(text, look) : lintLayout(text);
      assert.deepEqual(r.errors, [], `${look}/${f}`);
    }
  }
});

test('theme rules, one failing file each', () => {
  const bad = (text, look, re, what) => assert.match(msgs(lintTheme(text, look)), re, what);
  bad(pink.replace('accent=#FF6FAE', 'accent=#FF6FAE # pink'), 'modern', /comment after a value/, 'inline comment');
  bad(pink.replace('warn=#FFB347\r\n', ''), 'modern', /No warn=/, 'missing key');
  bad(pink + 'warn=#FFB347\r\n', 'modern', /“warn” again/, 'duplicate key');
  bad(pink.replace('background=', 'bg='), 'modern', /alias/, 'alias');
  bad(pink + 'name=Pinkie\r\n', 'modern', /not one of the 25/, 'name=');
  bad(pink.replace('accent=#FF6FAE', 'accent=0xFB75'), 'modern', /#RRGGBB/, 'RGB565 value');
  bad(pink.replace('text=#F8E8EF', 'text=#1E1218'), 'modern', /Text is the background/, 'text = background');
  bad(pink.replace('success=#5ED69A', 'success=#FF5A5A'), 'modern', /Danger and OK/, 'danger = success');
  bad(pink + '# ' + 'x'.repeat(1100) + '\r\n', 'modern', /1023/, '1024 bytes and more');
  bad('﻿' + pink, 'modern', /byte-order mark/, 'BOM');
  bad(pink + '; a note\r\n', 'modern', /Start comments with #/, '; comment');
  bad(retro.replace('highlight=#FF7FB0', 'highlight=#000008'), 'retro', /0x0001/, 'Retro highlight 0x0001');
  bad(retro + 'accent=#FFFFFF\r\n', 'retro', /only glass, ink and highlight/, 'Retro extra key');
  bad(retro.replace('ink=#F2C6E0', 'ink=#2B1B3D'), 'retro', /Glass and ink are the same/, 'Retro glass = ink');
  assert.match(msgs(lintTheme(pink, 'modern', 'A name far too long for it.txt')), /23 at most/, '24-character name');
  assert.match(msgs(lintTheme(pink, 'modern', 'Classic.txt')), /built-in/, 'a built-in name');
});

test('layout rules, one failing file each', () => {
  const bad = (text, re, what) => assert.match(msgs(lintLayout(text)), re, what);
  bad('[np]\nwobble 1 2 3\n', /Not an element/, 'unknown element');
  bad('[np]\nbox 1 2 3\n', /Not an element/, 'too few numbers');
  bad('[np]\nbox 1 2 3 4 sparkle=1\n', /sparkle=: not an option/, 'unknown option');
  bad('box 1 2 3 4\n', /Before any section/, 'no section');
  bad('[home]\nbox 1 2 3 4\n', /not a section/, 'unknown section');
  bad('[np]\n' + 'box 0 0 1 1\n'.repeat(33), /More than 32 elements in \[np\]/, '33 [np] elements');
  bad('[lyrics]\ntext 0 20 100 text="' + 'w'.repeat(48) + '"\n', /\[lyrics\]: 49 bytes/, '49 bytes of own words in [lyrics]');
  bad('[np]\ntext 0 20 100 text="' + 'w'.repeat(140) + '"\n', /159 of a line/, 'a line over 159 bytes');
  bad('[list]\nlabel 4 15 200 text="hi"\n', /only in \[np\]/, 'words in [list]');
  bad('# nothing\n', /No sections/, 'empty');
  assert.deepEqual(lintLayout('[np]\ntext 10 50 200 text="Track #1" # a comment\n').errors, [], 'a # in quotes, a comment after');
});

test('names: the bundle rules', () => {
  assert.equal(nameRule('Pinkie Pie'), '');
  assert.match(nameRule('Pinkie Pie!'), /Only letters/);
  assert.match(nameRule(' Pinkie'), /No spaces/);
  assert.match(nameRule('x'.repeat(24)), /23 at most/);
  assert.equal(nameRule('x'.repeat(23)), '');
  assert.match(nameRule('green lcd'), /built-in/);
  assert.match(nameRule('BUILT-IN'), /Layout picker/);
  assert.match(nameRule('Dusk', ['dusk']), /already taken/);
});

test('bundles: a theme or a layout of its own, built-ins named right', () => {
  assert.deepEqual(lintBundle({ name: 'Pinkie Pie', look: 'modern', theme: { text: pink }, layout: { builtin: true } }).errors, []);
  assert.deepEqual(lintBundle({ name: 'Big Cover', look: 'retro', theme: { builtin: 'Amber' }, layout: { text: BUILTIN_LAYOUTS.Retro } }).errors, []);
  assert.match(msgs(lintBundle({ name: 'Nothing', look: 'modern', theme: { builtin: 'Classic' }, layout: { builtin: true } })), /of its own/);
  assert.match(msgs(lintBundle({ name: 'X', look: 'retro', theme: { builtin: 'Classic' }, layout: { text: BUILTIN_LAYOUTS.Retro } })), /not a built-in retro/);
  assert.match(msgs(lintBundle({ name: 'Dusk', look: 'modern', theme: { text: pink }, layout: { builtin: true } }, ['Dusk'])), /taken/);
  const r = lintBundle({ name: 'Mix', look: 'modern', theme: { text: pink.replace('bg', 'x') + 'zzz=#000000\r\n' }, layout: { text: '[np]\nwobble\n' } });
  assert.ok(r.errors.some((e) => e.part === 'theme') && r.errors.some((e) => e.part === 'layout'));
});
