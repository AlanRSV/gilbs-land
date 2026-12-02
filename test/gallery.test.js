// installPlan and cfgEdit (docs/PLAN.md 11): what a bundle writes, and the GILB.CFG edit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installPlan, cfgEdit, FOLDER_MAX, layoutKeyOf, lookFileText } from '../src/gallery.js';

test('lookFileText: the player’s GILB/LOOK.TXT (the Look, its theme, its layout or Built-in)', () => {
  const lines = (t) => t.split('\r\n').slice(1).join('|');
  assert.equal(lines(lookFileText({ look: 'modern', theme: 'Pinkie Pie', layout: 'Pinkie Pie' })),
    'look=modern|theme=Pinkie Pie|layout=Pinkie Pie|');
  assert.equal(lines(lookFileText({ look: 'retro', theme: 'Glow', layout: null })),
    'look=retro|retro_theme=Glow|retro_layout=|', 'Built-in: an empty layout');
  assert.match(lookFileText({ look: 'modern', theme: 'Night', layout: 'Big' }), /^# .*\r\n/);
});

const T = 'GILB/THEMES', R = 'GILB/THEMES/RETRO', L = 'GILB/LAYOUTS';
const files = (n, dir) => Array.from({ length: n }, (_, i) => ({ name: `F${i}`, file: `F${i}.txt`, text: 'x' }));

test('a new bundle writes both files', () => {
  const p = installPlan({ name: 'Dusk', look: 'modern', themeText: 'T', layoutText: 'L' }, {});
  assert.deepEqual(p.writes.map((w) => [w.dir, w.file]), [[T, 'Dusk.txt'], [L, 'Dusk.txt']]);
  assert.deepEqual([p.same, p.replace, p.full], [[], [], []]);
});

test('a Retro bundle goes to the Retro folder; a built-in layout writes no layout file', () => {
  const p = installPlan({ name: 'Glow', look: 'retro', themeText: 'T', layoutText: null }, {});
  assert.deepEqual(p.writes.map((w) => w.dir), [R]);
});

test('the same bytes: nothing to write; other bytes: replace', () => {
  const on = { [T]: [{ name: 'Dusk', file: 'Dusk.txt', text: 'other' }], [L]: [{ name: 'Dusk', file: 'Dusk.txt', text: 'old' }] };
  const p = installPlan({ name: 'Dusk', look: 'modern', themeText: 'T', layoutText: 'L' }, on);
  assert.deepEqual(p.same, []);
  assert.deepEqual(p.replace, [T, L]);
  const q = installPlan({ name: 'Dusk', look: 'modern', themeText: 'T', layoutText: 'L' },
    { [T]: [{ name: 'Dusk', file: 'Dusk.txt', text: 'T' }], [L]: [] });
  assert.deepEqual(q.same, [T]);
  assert.deepEqual(q.writes.map((w) => w.dir), [L]);
});

test('an old file of another case or extension is deleted first', () => {
  const p = installPlan({ name: 'Dusk', look: 'modern', themeText: 'T', layoutText: null },
    { [T]: [{ name: 'Dusk', file: 'Dusk.TXT', text: 'T' }] });
  assert.equal(p.writes[0].remove, 'Dusk.TXT');
});

test('a full folder: nothing is written, either file', () => {
  const p = installPlan({ name: 'New', look: 'modern', themeText: 'T', layoutText: 'L' }, { [T]: [], [L]: files(FOLDER_MAX[L]) });
  assert.deepEqual(p.writes, []);
  assert.equal(p.full[0].dir, L);
  assert.equal(p.full[0].files.length, 8);
  assert.equal(installPlan({ name: 'New', look: 'retro', themeText: 'T', layoutText: null }, { [R]: files(6) }).full[0].max, 6);
  assert.equal(installPlan({ name: 'F1', look: 'retro', themeText: 'T', layoutText: null }, { [R]: files(6) }).full.length, 0,
    'replacing one in a full folder is fine');
});

test('cfgEdit: sets, replaces and removes one line, keeping the rest', () => {
  const cfg = '# GILB settings: key=value\r\nlook=modern\r\nlayout=Old\r\nvolume=-40\r\n';
  assert.equal(cfgEdit(cfg, 'layout', 'Dusk').text, '# GILB settings: key=value\r\nlook=modern\r\nlayout=Dusk\r\nvolume=-40\r\n');
  assert.equal(cfgEdit(cfg, 'layout', null).text, '# GILB settings: key=value\r\nlook=modern\r\nvolume=-40\r\n');
  assert.equal(cfgEdit('look=retro\n', 'retro_layout', 'Glow').text, 'look=retro\nretro_layout=Glow\n', 'added, LF kept');
  assert.equal(cfgEdit('layout=A\nx=1\nlayout = B\n', 'layout', 'C').text, 'layout=C\nx=1\n', 'twice: once');
  assert.equal(cfgEdit('retro_layout=A\n', 'layout', 'C').text, 'retro_layout=A\nlayout=C\n', 'not another key ending the same');
  assert.equal(cfgEdit('', 'layout', 'C').text, 'layout=C\n', 'no file yet');
  assert.equal(cfgEdit('a=1', 'layout', 'C').text, 'a=1\nlayout=C\n', 'no end on the last line');
  assert.match(cfgEdit('# ' + 'x'.repeat(1015) + '\n', 'layout', 'Dusk').error, /1023/);
  assert.match(cfgEdit('', 'layout', 'x'.repeat(24)).error, /can’t be/);
  assert.equal(layoutKeyOf('retro'), 'retro_layout');
});

test('a file from the computer is told apart: layout, Modern theme, Retro theme, neither; its name', async () => {
  const { fileKind, nameFromFile } = await import('../src/gallery.js');
  const { themeFileText, BUILTINS } = await import('../src/themes.js');
  assert.equal(fileKind('# x\r\n[np]\r\ntext 1 2 3 field=title\r\n'), 'layout');
  assert.equal(fileKind(themeFileText('A', BUILTINS[0].colors)), 'modern');
  assert.equal(fileKind('glass=#A0B080\r\nink=#202818\r\nhighlight=#506040\r\n'), 'retro');
  assert.equal(fileKind('hello\nworld=1\n'), null);
  assert.equal(nameFromFile('Dusk (theme).txt'), 'Dusk');
  assert.equal(nameFromFile('My Cool Theme!.txt'), 'My Cool Theme');
});
