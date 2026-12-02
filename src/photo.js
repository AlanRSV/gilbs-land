// The idle screen's photo (GILB newer than v2026.12.01, firmware ui/idle.c): GILB/PHOTOS/<bundle name>.RGB,
// 320 x 170 pixels of RGB565, little-endian, rows top down, no header (the boot splash's format), shown
// behind the clock while nothing plays. Made here from any picture: cropped to the screen's shape (pos x, y:
// 0 left/top .. 1 right/bottom), faded toward black (fade 0..1; the user's pick: 0.4), and dithered into
// RGB565's few steps (a 4 x 4 ordered pattern, as the firmware's gradients), so the player only shows it.
export const PHOTO_W = 320, PHOTO_H = 170, PHOTO_BYTES = PHOTO_W * PHOTO_H * 2;
export const PHOTO_DIR = 'GILB/PHOTOS';
export const photoFile = (name) => `${name}.RGB`;
export const PHOTO_FADE = 0.4;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/**
 * RGBA pixels (PHOTO_W x PHOTO_H, a canvas' ImageData.data) faded and dithered: { bytes (the .RGB file),
 * shown (RGBA of what the player shows, for the preview) }.
 */
export function photoPixels(data, fade = PHOTO_FADE) {
  const bytes = new Uint8Array(PHOTO_BYTES), shown = new Uint8ClampedArray(PHOTO_W * PHOTO_H * 4);
  const k = 1 - Math.min(1, Math.max(0, fade));
  for (let y = 0, i = 0; y < PHOTO_H; y++) {
    for (let x = 0; x < PHOTO_W; x++, i++) {
      const d = BAYER[(y & 3) * 4 + (x & 3)] / 16;          // (0 .. 15/16 of a step)
      const q = (v, bits) => Math.min((1 << bits) - 1, Math.floor((v * k) / 255 * ((1 << bits) - 1) + d));
      const r = q(data[i * 4], 5), g = q(data[i * 4 + 1], 6), b = q(data[i * 4 + 2], 5);
      const px = (r << 11) | (g << 5) | b;
      bytes[i * 2] = px & 0xFF;
      bytes[i * 2 + 1] = px >> 8;
      shown[i * 4] = (r << 3) | (r >> 2);
      shown[i * 4 + 1] = (g << 2) | (g >> 4);
      shown[i * 4 + 2] = (b << 3) | (b >> 2);
      shown[i * 4 + 3] = 255;
    }
  }
  return { bytes, shown };
}

/** The crop: the part of an iw x ih picture that fills the screen, at pos (0..1 each way): [sx, sy, sw, sh]. */
export function photoCrop(iw, ih, px = 0.5, py = 0.5) {
  const s = Math.max(PHOTO_W / iw, PHOTO_H / ih), sw = PHOTO_W / s, sh = PHOTO_H / s;
  return [(iw - sw) * px, (ih - sh) * py, sw, sh];
}

/** In the browser: the photo as the player shows it, from an <img> and its settings: { canvas, bytes }. */
export function renderPhoto(img, p) {
  const cv = document.createElement('canvas');
  cv.width = PHOTO_W;
  cv.height = PHOTO_H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const [sx, sy, sw, sh] = photoCrop(img.naturalWidth || img.width, img.naturalHeight || img.height, p.x, p.y);
  g.drawImage(img, sx, sy, sw, sh, 0, 0, PHOTO_W, PHOTO_H);
  const im = g.getImageData(0, 0, PHOTO_W, PHOTO_H);
  const { bytes, shown } = photoPixels(im.data, p.fade);
  im.data.set(shown);
  g.putImageData(im, 0, 0);
  return { canvas: cv, bytes };
}

/** A picture file, made small enough to keep in this browser (its longer side at most 960 px): a JPEG data URL. */
export async function loadPicture(file) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 960 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * s);
  cv.height = Math.round(bmp.height * s);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close?.();
  return cv.toDataURL('image/jpeg', 0.9);
}

/** For sharing: the crop, faded but not yet dithered, as a small JPEG data URL (the server keeps it; installing
 * dithers it: photoFromUrl). */
export function photoJpeg(img, p) {
  const cv = document.createElement('canvas');
  cv.width = PHOTO_W;
  cv.height = PHOTO_H;
  const g = cv.getContext('2d');
  const [sx, sy, sw, sh] = photoCrop(img.naturalWidth || img.width, img.naturalHeight || img.height, p.x, p.y);
  g.drawImage(img, sx, sy, sw, sh, 0, 0, PHOTO_W, PHOTO_H);
  g.fillStyle = `rgba(0,0,0,${Math.min(1, Math.max(0, p.fade))})`;   // (the fade: toward black, as photoPixels)
  g.fillRect(0, 0, PHOTO_W, PHOTO_H);
  for (const q of [0.92, 0.8, 0.65, 0.5]) {
    const url = cv.toDataURL('image/jpeg', q);
    if (url.length * 0.75 < 70 * 1024) return url;
  }
  return cv.toDataURL('image/jpeg', 0.4);
}

/** A shared photo (its URL: a 320 x 170 JPEG, already faded) as the player's file and a preview canvas. */
export async function photoFromUrl(url) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob());
  const cv = document.createElement('canvas');
  cv.width = PHOTO_W;
  cv.height = PHOTO_H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, PHOTO_W, PHOTO_H);
  bmp.close?.();
  const im = g.getImageData(0, 0, PHOTO_W, PHOTO_H);
  const { bytes, shown } = photoPixels(im.data, 0);
  im.data.set(shown);
  g.putImageData(im, 0, 0);
  return { canvas: cv, bytes };
}
