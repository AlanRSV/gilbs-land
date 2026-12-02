// The idle screen's photo (photo.js): the .RGB file as the firmware reads it (ui/idle.c, the splash's format).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoPixels, photoCrop, photoTint, PHOTO_W, PHOTO_H, PHOTO_BYTES, photoFile, ZOOM_MAX, ZOOM_MIN, photoPlace } from '../src/photo.js';

const solid = (r, g, b) => {
  const d = new Uint8ClampedArray(PHOTO_W * PHOTO_H * 4);
  for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; }
  return d;
};
const px = (bytes, i) => bytes[i * 2] | (bytes[i * 2 + 1] << 8);

test('320 x 170 RGB565, little-endian, 108,800 bytes', () => {
  const { bytes } = photoPixels(solid(255, 255, 255), 0);
  assert.equal(bytes.length, PHOTO_BYTES);
  assert.equal(PHOTO_BYTES, 108800);
  assert.equal(px(bytes, 0), 0xFFFF, 'white stays white unfaded');
  assert.equal(px(photoPixels(solid(0, 0, 0), 0.4).bytes, 1234), 0, 'black stays black');
});

test('the fade darkens toward black; the dither mixes the two nearest steps', () => {
  const { bytes } = photoPixels(solid(200, 100, 50), 0.4);
  const reds = new Set(), all = [];
  for (let i = 0; i < 16; i++) { const p = px(bytes, (i >> 2) * PHOTO_W + (i & 3)); reds.add(p >> 11); all.push(p); }
  const mean = [...reds].reduce((a, b) => a + b, 0) / reds.size;
  assert.ok(Math.abs(mean - (200 * 0.6) / 255 * 31) < 1, `red about 60% of 200 (${[...reds]})`);
  assert.ok(reds.size <= 2, 'at most two neighbouring steps');
});

test('the crop fills the screen: a wide picture is cut at the sides, a tall one top and bottom', () => {
  const [sx, sy, sw, sh] = photoCrop(3000, 1000, 0.5, 0.5);
  assert.ok(Math.abs(sy) < 1e-9);
  assert.ok(Math.abs(sw / sh - PHOTO_W / PHOTO_H) < 1e-9);
  assert.ok(Math.abs(sx - (3000 - sw) / 2) < 1e-9, 'centred');
  const [, ty, , th] = photoCrop(600, 1200, 0.5, 0);
  assert.equal(ty, 0, 'at the top');
  assert.ok(th < 1200);
  assert.equal(photoFile('Dusk'), 'Dusk.RGB');
});

test('zoom: a smaller part of the picture, the same shape, still inside it', () => {
  const [, , w1, h1] = photoCrop(3000, 1000, 0.5, 0.5, 1);
  const [sx, sy, w2, h2] = photoCrop(3000, 1000, 1, 1, 2);
  assert.ok(Math.abs(w2 - w1 / 2) < 1e-9 && Math.abs(h2 - h1 / 2) < 1e-9, 'twice as close');
  assert.ok(Math.abs(sx + w2 - 3000) < 1e-9 && Math.abs(sy + h2 - 1000) < 1e-9, 'to the right and bottom edges');
  assert.deepEqual(photoCrop(3000, 1000, 0.5, 0.5, 99), photoCrop(3000, 1000, 0.5, 0.5, ZOOM_MAX), 'kept in range');
});

test('in the theme’s colours: dark to the darker colour, light to the lighter, the fade toward the background', () => {
  const d = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]);
  photoTint(d, { background: '#D8D4C8', text: '#202020' }, 0);   // (Retro: light glass, dark ink)
  assert.deepEqual([...d.slice(0, 3)], [32, 32, 32], 'black: the ink');
  assert.deepEqual([...d.slice(4, 7)], [216, 212, 200], 'white: the glass');
  const f = new Uint8ClampedArray([0, 0, 0, 255]);
  photoTint(f, { background: '#101010', text: '#F0F0F0' }, 1);
  assert.deepEqual([...f.slice(0, 3)], [16, 16, 16], 'faded all the way: the background');
});

test('zoomed out: the whole picture, smaller, placed by the sliders; 1 fills the screen', () => {
  const [x1, y1, w1, h1] = photoPlace(3000, 1000, 0.5, 0.5, 1);
  assert.ok(Math.abs(h1 - PHOTO_H) < 1e-9 && w1 >= PHOTO_W, 'zoom 1: the height fills, the width is cut');
  assert.ok(x1 <= 0 && Math.abs(y1) < 1e-9);
  const [x, y, w, h] = photoPlace(3000, 1000, 0, 1, 0.5);
  assert.ok(Math.abs(h - PHOTO_H / 2) < 1e-9, 'half as high');
  assert.ok(Math.abs(y - PHOTO_H / 2) < 1e-9, 'at the bottom');
  assert.equal(x, 0, 'at the left');
  assert.deepEqual(photoPlace(800, 800, 0.5, 0.5, 0.01), photoPlace(800, 800, 0.5, 0.5, ZOOM_MIN), 'kept in range');
});
