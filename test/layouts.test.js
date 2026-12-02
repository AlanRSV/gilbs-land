// GILB layouts (src/layouts.js, firmware docs/LAYOUTS.md): the file the player reads, both ways.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_LAYOUTS, parseLayout, parseLine, lineOf, layoutFileText, boxOf, newElement, hitTest, KINDS,
  LAYOUT_MAX } from '../src/layouts.js';

test('the built-in layouts: what the player has, element for element', () => {
  const m = parseLayout(BUILTIN_LAYOUTS.Modern), r = parseLayout(BUILTIN_LAYOUTS.Retro);
  assert.equal(m.length, 15, 'Spine');
  assert.equal(r.length, 11, 'Ghost');
  assert.deepEqual(m[0], { kind: 'box', x: 0, y: 26, w: 26, h: 144, color: 'surface' });
  assert.deepEqual(m[3], { kind: 'icon', x: 7, y: 34, w: 0, h: 0, name: 'note', color: 'on_accent' });
  assert.equal(m[12].kind, 'bar');
  assert.equal(m[12].barkind, 'progress', 'a bar’s kind= is not the element’s');
  assert.equal(r[0].kind, 'frame');
  assert.equal(r.find((e) => e.field === 'elapsed').seg, '16x28x3');
  assert.equal(r.find((e) => e.kind === 'bar').style, 'steps');
});

test('a layout written and read back is the same', () => {
  for (const name of Object.keys(BUILTIN_LAYOUTS)) {
    const els = parseLayout(BUILTIN_LAYOUTS[name]);
    const back = parseLayout(layoutFileText('Copy', els));
    assert.deepEqual(back, els, name);
  }
});

test('words of my own: quoted, a # in them kept, comments dropped', () => {
  const els = parseLayout('# a comment\n[np]\ntext 10 50 200 text="Track #1 rocks" font=px # the end\nbox 0 0 10 10\n[lists]\nbox 1 1 1 1\n');
  assert.equal(els.length, 2, 'only [np]: other sections are later phases’');
  assert.equal(els[0].text, 'Track #1 rocks');
  assert.equal(els[0].font, 'px');
  assert.match(lineOf(els[0]), /^text 10 50 200 text="Track #1 rocks" font=px$/);
});

test('lines the player would skip are skipped', () => {
  assert.equal(parseLine('sparkle 1 2 3'), null, 'an unknown kind');
  assert.equal(parseLine('box 1 2 3'), null, 'too few numbers');
  const els = parseLayout('[np]\n' + 'box 0 0 1 1\n'.repeat(LAYOUT_MAX + 5));
  assert.equal(els.length, LAYOUT_MAX);
});

test('the editor: new elements, their boxes, picking one', () => {
  for (const k of KINDS) {
    const e = newElement(k);
    assert.equal(e.kind, k);
    assert.deepEqual(parseLine(lineOf(e)), e, k);
  }
  const t = { kind: 'text', x: 10, y: 50, w: 100, font: 't17', field: 'title' };
  const b = boxOf(t);
  assert.equal(b.y + b.h > 50, true, 'a text’s box reaches below its baseline');
  const els = [{ kind: 'box', x: 0, y: 20, w: 320, h: 150 }, { kind: 'cover', x: 10, y: 30, w: 50, h: 50 }];
  assert.deepEqual(hitTest(els, 30, 40), { i: 1, handle: false }, 'the topmost');
  assert.deepEqual(hitTest(els, 60, 80), { i: 1, handle: true }, 'its corner');
  assert.deepEqual(hitTest(els, 200, 100), { i: 0, handle: false });
});

test('[list] and [header]: read, written and read back the same', async () => {
  const { parseSections } = await import('../src/layouts.js');
  for (const name of Object.keys(BUILTIN_LAYOUTS)) {
    const s = parseSections(BUILTIN_LAYOUTS[name]);
    assert.equal(s.list.row, 28, name);
    assert.equal(s.header.filter((e) => e.kind === 'part').length, 7, name);
    assert.equal(s.header.at(-1).kind, 'title');
    assert.deepEqual(parseSections(layoutFileText('Copy', s)), s, name);
  }
  const m = parseSections(BUILTIN_LAYOUTS.Modern), r = parseSections(BUILTIN_LAYOUTS.Retro);
  assert.deepEqual(m.header[0], { kind: 'height', h: 26 }, 'Spine’s taller header');
  assert.deepEqual(m.header.at(-1), { kind: 'title', font: 't17', x: '34', y: '19', ix: '7', iy: '7', on: 'accent', count: '19', toast: '26' });
  assert.equal(m.list.els.find((e) => e.kind === 'label').on, 'text');
  assert.deepEqual(r.list.els[0], { kind: 'select', x: 3, y: 1, w: 310, h: 26, color: 'text', style: 'outline' });
  assert.equal(r.header.at(-1).toast, 'dialog');
  assert.deepEqual(r.header[2], { kind: 'box', x: 2, y: 19, w: 316, h: 1, color: 'text', style: 'dots' });
});

test('a file with [np] alone: the rest is the Look’s own', async () => {
  const { parseSections, fullLayout } = await import('../src/layouts.js');
  const s = parseSections('[np]\nbox 0 20 10 10\n');
  assert.equal(s.list, null);
  assert.equal(s.header, null);
  assert.doesNotMatch(layoutFileText('X', [{ kind: 'box', x: 0, y: 20, w: 10, h: 10 }]), /\[list\]|\[header\]/);
  const f = fullLayout('[np]\nbox 0 20 10 10\n', 'Retro');
  assert.equal(f.np.length, 1);
  assert.equal(f.list.els[0].w, 310, 'Ghost’s rows');
  assert.equal(f.header.at(-1).np, 'volume', 'no [header] of its own: the header from before the redesign');
  assert.equal(f.header.some((e) => e.kind === 'frame'), false);
});

test('the built-ins’ screens move down under a taller header, as the player’s (lay_screen)', async () => {
  const { fullLayout, parseSections, hdrH, listY } = await import('../src/layouts.js');
  const b = parseSections(BUILTIN_LAYOUTS.Modern), f = fullLayout('', 'Modern');
  assert.equal(hdrH(f.header), 26);
  assert.equal(listY(f.header), 27);
  assert.equal(f.lyrics[0].y, b.lyrics[0].y + 6, 'a built-in screen: 6 px lower');
  assert.equal(f.idle[0].y, b.idle[0].y, 'but the idle screen');
  assert.equal(f.np[0].y, b.np[0].y, 'and Now Playing');
  const own = fullLayout('[lyrics]\nbox 0 20 10 10\n', 'Modern');
  assert.equal(own.lyrics[0].y, 20, 'a file’s own screen stays as written');
  const old = fullLayout('[list]\nrow 21\nlabel 24 15 286\n', 'Modern');
  assert.equal(hdrH(old.header), 20, 'rows but no header: the old 20 px header');
  assert.equal(old.lyrics[0].y, b.lyrics[0].y, 'and the built-in screens where they were written');
});

test('the redesign’s options: read, written and read back the same', async () => {
  const { parseSections } = await import('../src/layouts.js');
  const text = '[np]\ntext 8 120 120 field=elapsed seg=16x28x3 track=surface\nicon 7 34 name=queue color=accent\n' +
    'box 2 145 316 1 color=text style=dots\nbar 8 130 304 7 kind=progress style=steps\n' +
    '[list]\nrow 28\nselect 3 1 310 26 style=outline\nvalue 31 20 268 on=accent\n' +
    '[header]\nheight 30\nframe 0 0 320 170 color=text\nbox 0 0 26 30 color=surface style=dots\npart battery y=19\n' +
    'title font=t17 x=34 y=19 ix=7 iy=7 count=19 toast=dialog\n[idle]\ntext 88 80 170 field=clock seg=24x50x5\nicon 40 146 name=moon\n';
  const s = parseSections(text);
  assert.deepEqual(s.header[0], { kind: 'height', h: 30 });
  assert.equal(s.header.length, 5);
  assert.equal(s.np[0].seg, '16x28x3');
  assert.equal(s.np[1].name, 'queue');
  assert.deepEqual(parseSections(layoutFileText('Copy', s)), s);
  assert.match(layoutFileText('Copy', s), /\[header\]\r\nheight 30\r\nframe 0 0 320 170 color=text/);
  assert.equal(parseSections('[header]\nheight 99\n').header[0].h, 32, 'kept in range');
});

test('[list] and [header]: kinds of the other sections are skipped, row heights kept in range', async () => {
  const { parseSections } = await import('../src/layouts.js');
  const s = parseSections('[list]\nrow 99\ntext 1 2 3\nlabel 1 2 3\n[header]\nrow 30\nbox 0 0 1 1\npart sparkle\npart clock gap=4\ntitle\n');
  assert.equal(s.list.row, 42);
  assert.deepEqual(s.list.els.map((e) => e.kind), ['label']);
  assert.deepEqual(s.header, [{ kind: 'box', x: 0, y: 0, w: 1, h: 1 }, { kind: 'part', part: 'clock', gap: '4' }, { kind: 'title' }]);
});

test('the built-in layouts are the firmware’s, word for word (when the firmware is next to this repo)', async () => {
  const fs = await import('node:fs');
  const url = new URL('../../ReChord/firmware/ui/layout_text.c', import.meta.url);
  if (!fs.existsSync(url)) return;
  const src = fs.readFileSync(url, 'utf8');
  for (const [name, v] of [['Modern', 'k_lay_modern'], ['Retro', 'k_lay_retro']]) {
    const m = src.match(new RegExp(`const char ${v}\\[\\] =([\\s\\S]*?);\\r?\\n`));
    const text = [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1].replace(/\\n/g, '\n').replace(/\\"/g, '"')).join('');
    assert.equal(BUILTIN_LAYOUTS[name], text, name);
  }
});

test('the editor: list-row elements and their boxes', async () => {
  const { newRowElement, ROW_KINDS, resizable } = await import('../src/layouts.js');
  for (const k of ROW_KINDS) {
    const e = newRowElement(k);
    assert.deepEqual(parseLine(lineOf(e), 'list'), e, k);
  }
  const els = [newRowElement('select'), newRowElement('chev')];
  assert.deepEqual(hitTest(els, 306, 8), { i: 1, handle: false }, 'the arrow, over the cursor');
  assert.equal(resizable(els[1]), false);
  assert.equal(boxOf(newRowElement('scroll'), 30).h, 30, 'the scroll bar: the row’s height');
});

test('[question], [slider], [info]: read, written and read back the same', async () => {
  const { parseSections, SCREEN_KINDS, newScreenElement } = await import('../src/layouts.js');
  for (const name of Object.keys(BUILTIN_LAYOUTS)) {
    const s = parseSections(BUILTIN_LAYOUTS[name]);
    assert.ok(s.question.length >= 3 && s.slider.length >= 5 && s.info.els.length === 2, name);
    assert.equal(s.info.row, 18);
    assert.deepEqual(parseSections(layoutFileText('Copy', s)), s, name);
  }
  const m = parseSections(BUILTIN_LAYOUTS.Modern);
  assert.deepEqual(m.question[0], { kind: 'icon', x: 10, y: 28, w: 0, h: 0 });
  assert.equal(m.slider[2].barkind, 'level');
  assert.equal(m.slider[2].ticks, '1');
  for (const k of SCREEN_KINDS) {
    const e = newScreenElement(k, 'slider');
    assert.deepEqual(parseLine(lineOf(e), 'slider'), e, k);
  }
  assert.equal(parseLine('cover 1 2 3', 'question'), null, 'no covers on these screens');
});

test('[lyrics], [next], [spectrum], [eq], [rename]: read, written and read back the same', async () => {
  const { parseSections, newScreenElement, SCREEN_KINDS } = await import('../src/layouts.js');
  for (const name of Object.keys(BUILTIN_LAYOUTS)) {
    const s = parseSections(BUILTIN_LAYOUTS[name]);
    for (const id of ['lyrics', 'next', 'spectrum', 'eq', 'rename']) assert.ok(s[id] && s[id].length, `${name} ${id}`);
    assert.ok(s.next.length <= 16 && s.rename.length <= 16, 'within the player\'s 16 elements');
    assert.deepEqual(parseSections(layoutFileText('Copy', s)), s, name);
  }
  const m = parseSections(BUILTIN_LAYOUTS.Modern), r = parseSections(BUILTIN_LAYOUTS.Retro);
  assert.equal(m.lyrics.find((e) => e.wrap === '2').pitch, '20');
  assert.equal(r.lyrics.filter((e) => e.kind === 'box' && e.field === 'lyric').length, 4, 'Ghost’s frame round the line now');
  assert.equal(m.next.find((e) => e.text).text, 'Up next', 'words of its own');
  assert.equal(r.spectrum[0].barkind, 'spectrum');
  assert.equal(r.spectrum[0].back, 'panel');
  assert.equal(m.eq[1].labels, '152');
  for (const k of SCREEN_KINDS) {
    const e = newScreenElement(k, 'eq');
    assert.deepEqual(parseLine(lineOf(e), 'eq'), e, k);
  }
});
