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

export const ZOOM_MIN = 0.25, ZOOM_MAX = 4;

/** The crop: the part of an iw x ih picture that fills the screen, at pos (0..1 each way) and zoom (1: the
 * whole picture's width or height, up to ZOOM_MAX): [sx, sy, sw, sh]. */
export function photoCrop(iw, ih, px = 0.5, py = 0.5, zoom = 1) {
  const z = Math.min(ZOOM_MAX, Math.max(1, +zoom || 1));
  const s = Math.max(PHOTO_W / iw, PHOTO_H / ih) * z, sw = PHOTO_W / s, sh = PHOTO_H / s;
  return [(iw - sw) * px, (ih - sh) * py, sw, sh];
}

/** Where the whole picture goes on the screen, at pos (0..1 each way) and zoom (ZOOM_MIN..ZOOM_MAX; 1 fills
 * the screen; under 1 it is smaller and the rest is the background): [dx, dy, dw, dh]. */
export function photoPlace(iw, ih, px = 0.5, py = 0.5, zoom = 1) {
  const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, +zoom || 1));
  const s = Math.max(PHOTO_W / iw, PHOTO_H / ih) * z, dw = iw * s, dh = ih * s;
  return [(PHOTO_W - dw) * px, (PHOTO_H - dh) * py, dw, dh];
}

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) || 0);
const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

/**
 * In the theme's colours (p.tint, an option): each pixel's brightness from the theme's darker colour to its
 * lighter one (its background and text: Retro's glass and ink), then faded toward the background, so the
 * clock reads as on a plain screen. RGBA pixels, in place.
 */
export function photoTint(data, colors, fade = PHOTO_FADE) {
  const bg = hexRgb(colors.background), fg = hexRgb(colors.text);
  const [dark, light] = lum(bg) <= lum(fg) ? [bg, fg] : [fg, bg];
  const f = Math.min(1, Math.max(0, fade));
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) { data[i] = bg[0]; data[i + 1] = bg[1]; data[i + 2] = bg[2]; data[i + 3] = 255; continue; }   // (round a smaller picture: the background)
    const l = (0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]) / 255;
    for (let k = 0; k < 3; k++) {
      const v = dark[k] + (light[k] - dark[k]) * l;
      data[i + k] = Math.round(v + (bg[k] - v) * f);
    }
  }
}

// the picture placed on a 320 x 170 canvas (transparent round it when zoomed out): [canvas, context]
function cropped(img, p) {
  const cv = document.createElement('canvas');
  cv.width = PHOTO_W;
  cv.height = PHOTO_H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const [dx, dy, dw, dh] = photoPlace(img.naturalWidth || img.width, img.naturalHeight || img.height, p.x, p.y, p.zoom);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, dx, dy, dw, dh);
  return [cv, g];
}

// round a zoomed-out picture: the theme's background (black without one); RGBA pixels, in place
function fillRound(data, colors) {
  const bg = hexRgb(colors?.background || '#000000');
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 255) {
    const a = data[i + 3] / 255;
    for (let k = 0; k < 3; k++) data[i + k] = Math.round(data[i + k] * a + bg[k] * (1 - a));
    data[i + 3] = 255;
  }
}

/** In the browser: the photo as the player shows it, from an <img>, its settings and the theme's colours
 * (for p.tint): { canvas, bytes }. */
export function renderPhoto(img, p, colors = null) {
  const [cv, g] = cropped(img, p);
  const im = g.getImageData(0, 0, PHOTO_W, PHOTO_H);
  const tint = p.tint && colors;
  if (tint) photoTint(im.data, colors, p.fade);
  else fillRound(im.data, colors);
  const { bytes, shown } = photoPixels(im.data, tint ? 0 : p.fade);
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
export function photoJpeg(img, p, colors = null) {
  const [cv, g] = cropped(img, p);
  if (p.tint && colors) {                                // (in the theme's colours, faded toward its background)
    const im = g.getImageData(0, 0, PHOTO_W, PHOTO_H);
    photoTint(im.data, colors, p.fade);
    g.putImageData(im, 0, 0);
  } else {
    const im = g.getImageData(0, 0, PHOTO_W, PHOTO_H);
    fillRound(im.data, colors);
    g.putImageData(im, 0, 0);
    g.fillStyle = `rgba(0,0,0,${Math.min(1, Math.max(0, p.fade))})`;   // (the fade: toward black, as photoPixels)
    g.fillRect(0, 0, PHOTO_W, PHOTO_H);
  }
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
