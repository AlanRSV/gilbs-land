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

test('the selected row: gradient, outline and the line are written, read back and pass the checks', () => {
  const g = themeFileText('Rowg', { ...base, sel_style: 'gradient', sel_bg2: '#102040', sel_line: '#8FD8FF' });
  assert.match(g, /\r\nsel_bg2=#102040\r\nsel_line=#8FD8FF\r\n$/);
  assert.doesNotMatch(g, /sel_style/, 'sel_bg2 alone means gradient on the player');
  const pg = parseThemeFile(g).colors;
  assert.equal(pg.sel_style, 'gradient');
  assert.equal(pg.sel_line, shown('#8FD8FF'));
  assert.deepEqual(lintTheme(g, 'modern', 'Rowg.txt').errors, []);
  const o = themeFileText('Rowo', { ...base, sel_style: 'outline' });
  assert.match(o, /\r\nsel_style=outline\r\n$/);
  assert.equal(parseThemeFile(o).colors.sel_style, 'outline');
  assert.deepEqual(lintTheme(o, 'modern', 'Rowo.txt').errors, []);
  assert.ok(lintTheme(o.replace('outline', 'wiggly'), 'modern', 'Rowo.txt').errors.some((e) => /flat, gradient or outline/.test(e.msg)));
  assert.doesNotMatch(themeFileText('Flat', base), /sel_bg2|sel_style|sel_line/, 'a flat row writes nothing new');
});

test('a picture suggests the gradients’ bottom colours from its own, readable under the text', async () => {
  const { themesFromPicture, contrast } = await import('../src/themes.js');
  const pic = [{ rgb: [200, 80, 40], share: 0.5 }, { rgb: [60, 30, 120], share: 0.3 }, { rgb: [250, 200, 60], share: 0.2 }];
  for (const s of themesFromPicture(pic)) {
    assert.ok(s.feet.background2 && s.feet.header_bg2 && s.feet.sel_bg2, s.label);
    assert.notEqual(s.feet.background2, s.modern.background, 'the fade goes somewhere');
    assert.ok(contrast(s.modern.text, s.feet.background2) >= 4.5, `${s.label}: text reads at the foot`);
  }
});
