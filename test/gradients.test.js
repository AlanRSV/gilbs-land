// Look: Modern's gradients (themes.js GRAD_KEYS; firmware theme_file.c background2 / header_bg2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTINS, themeFileText, parseThemeFile, GRAD_KEYS, gradsOf, shown } from '../src/themes.js';
import { lintTheme } from '../src/gallerylint.js';

const base = BUILTINS[0].colors;

test('a theme without gradients is written as before', () => {
  const t = themeFileText('Plain', base);
  assert.ok(!/background2|header_bg2/.test(t));
  assert.deepEqual(gradsOf(parseThemeFile(t).colors), {});
});

test('gradient keys are written after the 25, read back and pass the checks', () => {
  const t = themeFileText('Aurora', { ...base, background2: '#4A1450', header_bg2: '#0B1630' });
  assert.match(t, /\r\nbackground2=#4A1450\r\nheader_bg2=#0B1630\r\n$/);
  assert.match(t, /\r\n# gradients .*\r\nbackground2=/, 'a comment line on its own before them');
  assert.deepEqual(gradsOf(parseThemeFile(t).colors), { background2: shown('#4A1450'), header_bg2: shown('#0B1630') });   // (as the player rounds them)
  assert.deepEqual(lintTheme(t, 'modern', 'Aurora.txt').errors, []);
});

test('only one of them is fine; twice or in a Retro theme is not', () => {
  const one = themeFileText('Half', { ...base, background2: '#202020' });
  assert.deepEqual(lintTheme(one, 'modern', 'Half.txt').errors, []);
  assert.ok(lintTheme(one + 'background2=#303030\r\n', 'modern', 'Half.txt').errors.some((e) => /again/.test(e.msg)));
  const retro = 'glass=#A0B080\r\nink=#202818\r\nhighlight=#506040\r\nbackground2=#000000\r\n';
  assert.ok(lintTheme(retro, 'retro', 'R.txt').errors.length);
});

test('the keys are the firmware’s', () => {
  assert.deepEqual(GRAD_KEYS.map((g) => g.key), ['background2', 'header_bg2']);
});
