// The bundle editor (docs/PLAN.md 5.5, phase 3): a colour theme and the layout that goes with it, edited
// together with one live preview (the layout drawn in the theme's colours), saved as two files: the
// theme in its Look's folder, the layout in GILB/LAYOUTS, both <Name>.txt. The layout may be the Look's
// built-in one (no layout file). Save to player also selects the layout in GILB.CFG (safe today, 8.1);
// the theme is picked on the player (8.3) until the firmware rescans themes after USB (F2).
//
// The page is a studio: the bundle's name and Look on top, the player preview on the left (sticky), and
// four steps on the right: Start (a starter or a bundle on the player), Colours, Layout, Finish.
import { state, esc, render, needWrite, toast } from './app.js';
import { getDir, writeFileData, listTxt, readTextFile, downloadText, canOpenFolders } from './player.js';
import { TOKENS, GRAD_KEYS, gradsOf, selStyle, mix, BUILTINS, derive, themeFileText, parseThemeFile, readability, shown, RETRO_KEYS, RETRO_BUILTINS,
  retroDerive, retroFileText, parseRetroFile, retroReadability } from './themes.js';
import { PREVIEW_W, PREVIEW_H } from './themepreview.js';
import { LAYOUT_DIR, BUILTIN_LAYOUTS, layoutFileText, drawLayout, drawList, drawScreen, SCREENS as LAY_SCREENS, CHECK_SCREENS,
  COVERS, setCover, coverPick, coverImage, withCover } from './layouts.js';
import { themeEd, layEd, layoutParts, layoutProps, layoutUnder, wireLayout, isOther, layFile, pictureBlock, setupPicture,
  SIMPLE, pick4 } from './editor.js';
import { lintBundle } from './gallerylint.js';
import { themeDirOf, downloadNames, FOLDER_MAX, fileKind, nameFromFile } from './gallery.js';
import { installBundle } from './install.js';
import { shareHtml, setupShare, loadMe } from './account.js';
import { PHOTO_DIR, PHOTO_FADE, ZOOM_MIN, ZOOM_MAX, photoFile, renderPhoto, loadPicture, photoJpeg } from './photo.js';
import { setIdlePhoto } from './layouts.js';

const DRAFT_KEY = 'gilbs-land.draft';
const lookName = (look) => (look === 'retro' ? 'Retro' : 'Modern');
const STEPS = [['start', 'Start'], ['colours', 'Colours'], ['layout', 'Layout'], ['finish', 'Finish']];

/** The bundle being edited (the theme's colours live in themeEd, the layout's parts in layEd). */
export const bun = {
  name: 'My bundle',
  look: 'modern',
  layout: 'builtin',             // 'builtin': the Look's own layout, no file; 'own': layEd's
  theme: 'own',                  // 'own': themeEd's colours, a theme file; 'builtin': themeBuiltin, no file (layout makers)
  themeBuiltin: 'Classic',       // the built-in theme of the Look, when theme is 'builtin'
  full: null,                    // { dir, max, files } after a save found that folder full (Finish lists it, with Delete)
  tab: 'start',                // the step shown: start, colours, layout, finish
  screen: 'np',                  // the preview: a layout screen, or 'check' (every colour role)
  from: 's:modern:Pink',         // s:<look>:<starter>, p:<name> (a bundle on the player)
  useLayout: true,               // Save to player also selects its layout (GILB.CFG)
  onPlayer: null,                // { themes: [{ name, file }], layouts: [...] } for the bundle's Look
  scannedFor: null,
  scannedLook: null,
  status: '',
};

// ---- the theme's colours as the player shows them, for the preview ----
const builtinList = () => (bun.look === 'retro' ? RETRO_BUILTINS : BUILTINS);
const builtinName = () => (builtinList().some((b) => b.name === bun.themeBuiltin) ? bun.themeBuiltin : builtinList()[0].name);
function rawColors() {
  if (bun.theme === 'builtin') {
    const n = builtinName();
    return bun.look === 'retro' ? retroDerive(RETRO_BUILTINS.find((b) => b.name === n)) : BUILTINS.find((b) => b.name === n).colors;
  }
  return bun.look === 'retro' ? retroDerive(themeEd.retro.c, themeEd.retro.extra) : themeEd.colors;
}
const shownColors = () => Object.fromEntries(Object.entries(rawColors()).map(([k, v]) => [k, /^#/.test(v) ? shown(v) : v]));
layEd.colorsFn = shownColors;

/** The theme file's text, or null: a built-in theme has no file. */
const themeText = () => (bun.theme === 'builtin' ? null : bun.look === 'retro'
  ? retroFileText(bun.name, themeEd.retro.c, themeEd.retro.extra) : themeFileText(bun.name, themeEd.colors));
const layoutText = () => (bun.layout === 'own' ? layoutFileText(bun.name, layFile()) : null);
const lint = () => lintBundle({ name: bun.name, look: bun.look,
  theme: bun.theme === 'builtin' ? { builtin: builtinName() } : { text: themeText() },
  layout: bun.layout === 'own' ? { text: layoutText() } : { builtin: true } }, []);

function useBuiltinLayout() {
  Object.assign(layEd, layoutParts(BUILTIN_LAYOUTS[lookName(bun.look)], lookName(bun.look)));
  layEd.sel = -1;
}

export function startFromStarter(look, name) {
  bun.look = look;
  if (look === 'retro') {
    const b = RETRO_BUILTINS.find((x) => x.name === name) || RETRO_BUILTINS[0];
    themeEd.retro.c = { glass: b.glass, ink: b.ink, highlight: b.highlight };
    themeEd.retro.extra = {};
  } else {
    const b = BUILTINS.find((x) => x.name === name) || BUILTINS[0];
    themeEd.colors = { ...b.colors };
    themeEd.base = pick4(themeEd.colors);
  }
  bun.layout = 'builtin';
  bun.theme = 'own';
  useBuiltinLayout();
  bun.name = `${name} copy`.replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 23);
}

/** One of the layout's screens (its id: np, list, header, or one of LAY_SCREENS) on a canvas, in colours c. */
function paintScreen(to, scr, c, s = -1) {
  const L = layEd;
  if (scr === 'np') drawLayout(to, L.els, c, s, undefined, L.header);
  else if (isOther(scr)) drawScreen(to, scr, L[scr], L.header, L.list, c, s);
  else drawList(to, L.list, L.header, c, scr === 'list' ? s : -1);
}

/** The shared picture (Approvals, the Discord posts): the Colour check's screens 2 by 2 at twice the player's
 *  size, with the picked cover and the idle photo, as a JPEG data URL under 230 KB (the server's limit: 240). */
function shareSheet() {
  const W = PREVIEW_W * 2, H = PREVIEW_H * 2, G = 12;
  const out = document.createElement('canvas');
  out.width = 2 * W + G;
  out.height = 2 * H + G;
  const g = out.getContext('2d');
  g.fillStyle = '#0a0a0a';
  g.fillRect(0, 0, out.width, out.height);
  const col = shownColors();
  if (photo.p) photoRender();
  setIdlePhoto(photo.out?.canvas);
  CHECK_SCREENS.forEach(([id], i) => {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    paintScreen(cv, id, col);
    g.drawImage(cv, (i % 2) * (W + G), (i >> 1) * (H + G));
  });
  for (const q of [0.9, 0.82, 0.72, 0.6]) {
    const url = out.toDataURL('image/jpeg', q);
    if (url.length * 0.75 < 230 * 1024) return url;
  }
  return out.toDataURL('image/jpeg', 0.5);
}

/** The cover that goes with an upload (the gallery draws Now Playing with it): the user's own picture as a small
 *  JPEG, a sample's name, or nothing for the default stripes. */
function shareCover() {
  const pick = coverPick(), img = coverImage();
  if (pick === 'mine' && img) {
    for (const q of [0.88, 0.78, 0.65, 0.5]) {
      const url = img.toDataURL('image/jpeg', q);
      if (url.length * 0.75 < 44 * 1024) return url;
    }
    return undefined;
  }
  return pick !== 'stripes' && pick !== 'mine' ? pick : undefined;
}

/** What the share box uploads: the bundle as the server's checks take it, with its picture (shareSheet). */
function sharePayload() {
  return { look: bun.look, name: bun.name,
    theme: bun.theme === 'builtin' ? { builtin: builtinName() } : { text: themeText() },
    layout: bun.layout === 'own' ? { text: layoutText() } : { builtin: true },
    preview: shareSheet(),
    ...(shareCover() ? { cover: shareCover() } : {}),
    ...(photo.p && photo.img?.complete ? { photo: photoJpeg(photo.img, photo.p, rawColors()) } : {}) };
}

/** A gallery bundle into the editor (the gallery's Remix): its colours (or built-in theme) and layout (or
 *  Built-in), named "<name> remix", on the Colours step. b: galleryPage.js's shape. */
export function remixFrom(b) {
  photoSet(null);
  if (b.photoUrl) {
    fetch(b.photoUrl).then((r) => r.blob()).then((bl) => new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(bl); }))
      .then((src) => { photoSet({ src, x: 0.5, y: 0.5, fade: 0 }); render(); }).catch(() => {});
  }
  if (b.starter) {
    startFromStarter(b.look, b.themeBuiltin);
    bun.from = `s:${b.look}:${b.themeBuiltin}`;
  } else {
    bun.look = b.look;
    if (b.themeText != null) {
      bun.theme = 'own';
      if (b.look === 'retro') ({ colors: themeEd.retro.c, extra: themeEd.retro.extra } = parseRetroFile(b.themeText));
      else { themeEd.colors = parseThemeFile(b.themeText).colors; themeEd.base = pick4(themeEd.colors); }
    } else {
      bun.theme = 'builtin';
      bun.themeBuiltin = b.themeBuiltin;
    }
    if (b.layoutText != null) {
      Object.assign(layEd, layoutParts(b.layoutText, lookName(b.look)));
      bun.layout = 'own';
    } else {
      bun.layout = 'builtin';
      useBuiltinLayout();
    }
    bun.from = '';
  }
  bun.name = `${b.name} remix`.slice(0, 23).trim();
  bun.tab = 'colours';
  bun.screen = 'np';
  bun.status = '';
  bun.full = null;
  layEd.sel = -1;
  markOrigin(b.name);
}

// ---- the idle screen's photo (photo.js): { src (a JPEG data URL), x, y, fade } or null; kept in this browser
// on its own (not in Undo's steps); rendered as the player shows it into the preview (layouts.js setIdlePhoto) ----
const PHOTO_KEY = 'gilbs-land.photo';
const photo = { p: null, img: null, out: null, key: '' };
function photoSave() {
  try { if (photo.p) localStorage.setItem(PHOTO_KEY, JSON.stringify(photo.p)); else localStorage.removeItem(PHOTO_KEY); }
  catch { /* (too big for this browser's storage: kept until the page closes) */ }
}
function photoRender() {                          // (again when the settings, or a tinted one's colours, change)
  const c = photo.p ? rawColors() : null;              // (the background round a zoomed-out photo; a tinted one's colours)
  const key = photo.p && photo.img?.complete ? JSON.stringify([photo.p.x, photo.p.y, photo.p.fade, photo.p.zoom, photo.p.tint,
    photo.img.src.length, c && [c.background, c.text]]) : '';
  if (key && key === photo.key && photo.out) return;
  photo.key = key;
  photo.out = key ? renderPhoto(photo.img, photo.p, c) : null;
  setIdlePhoto(photo.out?.canvas);
}
function photoSet(p) {
  photo.p = p;
  if (!p) { photo.img = null; photoRender(); photoSave(); return; }
  if (!photo.img || photo.img.src !== p.src) {
    photo.img = new Image();
    photo.img.onload = () => { photoRender(); render(); };
    photo.img.src = p.src;
  }
  photoRender();
  photoSave();
}
try { const p = JSON.parse(localStorage.getItem(PHOTO_KEY) || 'null'); if (p?.src) photoSet(p); } catch { /* (none) */ }
/** The photo's file name on the player: the name of the theme the player will show (the bundle's own, or the built-in). */
const photoName = () => photoFile(bun.theme === 'builtin' ? builtinName() : bun.name);

function photoBlock() {
  const p = photo.p, pct = (v) => Math.round(v * 100);
  return `<div class="group-title">Idle screen photo</div>
    <p class="hint">Shown behind the clock while nothing plays (GILB newer than v2026.12.01), faded so the time stays readable.
      Saved with the bundle as <span class="mono">${esc(PHOTO_DIR)}/${esc(photoName())}</span>.</p>
    <div class="row"><button type="button" class="btn small" id="bc-photo-btn">${p ? 'Another photo…' : 'Choose a photo…'}</button>
      <input type="file" id="bc-photo" accept="image/*" hidden>
      ${p ? '<button type="button" class="btn small ghost" id="bc-photo-rm">Remove</button>' : ''}</div>
    ${p ? `<label class="field">Fade <span class="faint">${pct(p.fade)}%</span>
        <input type="range" id="bc-photo-fade" min="0" max="0.8" step="0.05" value="${p.fade}"></label>
      <label class="field">Left – right <input type="range" id="bc-photo-x" min="0" max="1" step="0.01" value="${p.x}"></label>
      <label class="field">Up – down <input type="range" id="bc-photo-y" min="0" max="1" step="0.01" value="${p.y}"></label>
      <label class="field">Zoom <span class="faint">${(p.zoom || 1).toFixed(2)}× (under 1: the whole photo, the background round it)</span>
        <input type="range" id="bc-photo-zoom" min="${ZOOM_MIN}" max="${ZOOM_MAX}" step="0.05" value="${p.zoom || 1}"></label>
      <label class="row" style="gap:8px;font-size:13px"><input type="checkbox" id="bc-photo-tint" ${p.tint ? 'checked' : ''}>
        In the theme’s colours <span class="faint">(its background and text; the fade then goes toward the background)</span></label>` : ''}`;
}

// ---- the draft, kept in this browser; and Undo / Redo (the same snapshot) ----
const snapshot = () => ({
  name: bun.name, look: bun.look, layout: bun.layout, from: bun.from, theme: bun.theme, themeBuiltin: bun.themeBuiltin,
  colors: themeEd.colors, base: themeEd.base, mode: themeEd.mode, retro: { c: themeEd.retro.c, extra: themeEd.retro.extra },
  parts: bun.layout === 'own' ? layFile() : null,
});
function saveDraft(merge = false) {
  record(merge);
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...snapshot(), useLayout: bun.useLayout, tab: bun.tab }));
  } catch { /* (no storage: the draft is just not kept) */ }
}

// every change is a step back (a colour dragged, a name typed: one step for the burst)
const hist = { list: [], i: -1, at: 0, origin: null, originName: '' };
function record(merge) {
  const s = JSON.stringify(snapshot());
  if (hist.list[hist.i] === s) return;
  const now = Date.now();
  if (merge && hist.i > 0 && now - hist.at < 800) hist.list[hist.i] = s;
  else {
    hist.list = hist.list.slice(0, hist.i + 1);
    hist.list.push(s);
    if (hist.list.length > 200) hist.list.shift();
    hist.i = hist.list.length - 1;
  }
  hist.at = merge ? now : 0;
  histButtons();
}
function histButtons() {
  const u = document.getElementById('bc-undo'), r = document.getElementById('bc-redo');
  if (u) u.disabled = hist.i <= 0;
  if (r) r.disabled = hist.i >= hist.list.length - 1;
}
/** Where Reset goes: the starting point just picked (a starter, a bundle on the player, a remix). */
function markOrigin(label) {
  hist.origin = JSON.stringify(snapshot());
  hist.originName = label;
}
function undo(step) {
  const j = hist.i + step;
  if (j < 0 || j >= hist.list.length) return;
  hist.i = j;
  applyState(JSON.parse(hist.list[j]));
  render();
}
function resetBundle() {
  if (!hist.origin) return;
  const name = bun.name;
  applyState(JSON.parse(hist.origin));
  bun.name = name;                                        // (Reset is the colours and layout; the name stays)
  render();
}

function applyState(d) {
  Object.assign(bun, { name: d.name ?? bun.name, look: d.look === 'retro' ? 'retro' : 'modern', from: d.from || '' });
  bun.theme = d.theme === 'builtin' ? 'builtin' : 'own';
  if (typeof d.themeBuiltin === 'string') bun.themeBuiltin = d.themeBuiltin;
  if (d.colors) themeEd.colors = { ...themeEd.colors, ...d.colors };
  if (d.base) themeEd.base = d.base;
  if (d.mode) themeEd.mode = d.mode;
  if (d.retro?.c) { themeEd.retro.c = d.retro.c; themeEd.retro.extra = d.retro.extra || {}; }
  if (d.layout === 'own' && d.parts) {
    bun.layout = 'own';
    useBuiltinLayout();                                   // (sections the draft lacks)
    const p = d.parts;
    Object.assign(layEd, { els: p.np || layEd.els, list: p.list || layEd.list, header: p.header || layEd.header });
    for (const [id] of LAY_SCREENS) if (p[id]) layEd[id] = p[id];
  } else {
    bun.layout = 'builtin';
    useBuiltinLayout();
  }
  layEd.sel = -1;
  bun.full = null;
}
export function loadDraft() {
  let d;
  try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch { d = null; }
  try { setCover(localStorage.getItem('gilbs-land.cover') || 'stripes'); } catch { /* (none) */ }
  if (!d || typeof d !== 'object') { startFromStarter('modern', 'Pink'); return markOrigin('Pink'); }
  applyState(d);
  bun.useLayout = d.useLayout !== false;
  if (STEPS.some(([s]) => s === d.tab)) bun.tab = d.tab;
  if (bun.from.startsWith('s:')) {                        // (Reset: the starter it came from)
    const keep = snapshot(), [, look, n] = bun.from.split(':');
    startFromStarter(look, n);
    markOrigin(n);
    applyState(keep);
  }
}
let showNums = true;
try { showNums = localStorage.getItem('gilbs-land.nums') !== '0'; } catch { /* (default) */ }

// ---- pieces of the page ----
/** A colour's number: the same on the preview's spots (Modern: its place among the 25; Retro: 1 to 3). */
const numOf = (key) => (bun.look === 'retro' ? RETRO_KEYS.findIndex((k) => k.key === key) : TOKENS.findIndex((t) => t.key === key)) + 1;
/** What the player's 16-bit screen shows for a colour, when it isn't exactly that colour ('' when it is). */
const playerShows = (v) => { const p = /^#/.test(v) ? shown(v).toUpperCase() : ''; return p && p !== String(v).toUpperCase() ? `player ${p}` : ''; };
function swatch(attr, key, value, label, hint = '') {
  hint = hint || TOKENS.find((t) => t.key === key)?.hint || '';
  return `<label class="swatch" title="${esc(hint)}" data-bc-sw="${key}">
      ${numOf(key) ? `<span class="num">${numOf(key)}</span>` : '<span class="num blank"></span>'}
      <input type="color" ${attr}="${key}" value="${String(value).toLowerCase()}" aria-label="${esc(label)}">
      <span class="lbl">${esc(label)}${hint ? `<small>${esc(hint)}</small>` : ''}</span>
      <span class="hex"><span data-bc-hex="${key}">${esc(String(value).toUpperCase())}</span>
        <small class="shows" data-bc-shows="${key}" title="The player’s screen has 65,536 colours: this is the nearest">${playerShows(value)}</small></span>
    </label>`;
}

/** A starter's or bundle's colours, small: its background and three bars (text, accent, selection). */
function mini(bg, bars) {
  return `<div class="mini" style="background:${bg}">${bars.map((c, i) => `<i style="background:${c};width:${[70, 45, 85][i]}%"></i>`).join('')}</div>`;
}

function stepStart() {
  const card = (v, name, bg, bars, sub = '') => `<button type="button" class="starter" data-bc-start="${esc(v)}" aria-pressed="${bun.from === v}">
      ${mini(bg, bars)}<span>${esc(name)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
  const p = bun.onPlayer;
  const mine = p?.themes.length ? `<h3>On your player (${lookName(bun.look)})</h3>
    <div class="starters">${p.themes.map((t) => card(`p:${t.name}`, t.name, '#20242d', ['#7f8694', '#a7adb9', '#5b6170'],
      p.layouts.some((l) => l.name.toLowerCase() === t.name.toLowerCase()) ? 'with its layout' : 'colours')).join('')}</div>` : '';
  return `<div class="panel-head"><h2>Pick a starting point</h2>
      <p>Start from one of GILB’s built-in themes, then make it yours. Your work is kept in this browser as you go.</p></div>
    <div class="row"><button type="button" class="btn small" id="bc-open-btn">Open files from your computer…</button>
      <input type="file" id="bc-open" accept=".txt,text/plain" multiple hidden>
      <span class="faint" style="font-size:12px">A theme, a layout, or both (GILB/THEMES, GILB/LAYOUTS).</span></div>
    <h3>Modern</h3>
    <div class="starters">${BUILTINS.map((b) => card(`s:modern:${b.name}`, b.name, b.colors.background,
      [b.colors.text, b.colors.accent, b.colors.sel_bg])).join('')}</div>
    <h3>Retro</h3>
    <div class="starters">${RETRO_BUILTINS.map((b) => card(`s:retro:${b.name}`, b.name, b.glass, [b.ink, b.ink, b.highlight])).join('')}</div>
    ${mine}`;
}

function themeChoice() {
  const choice = (v, label, sub) => `<label class="choice">
      <input type="radio" name="bc-theme" value="${v}" ${bun.theme === v ? 'checked' : ''}>
      <span><b>${label}</b><span>${sub}</span></span></label>`;
  return `${choice('own', 'My own colours', 'Saved as a theme file of the bundle’s name.')}
    ${choice('builtin', 'A built-in theme', `One of the ${lookName(bun.look)} look’s own themes, no theme file: for a bundle that’s all about its layout.`)}`;
}

function stepColours() {
  if (bun.theme === 'builtin') {
    const cur = builtinName();
    return `<div class="panel-head"><h2>Colours</h2><p>Use one of GILB’s themes as it is, and make the layout yours.</p></div>
      ${themeChoice()}
      <div class="starters">${builtinList().map((b) => {
        const [bg, bars] = bun.look === 'retro' ? [b.glass, [b.ink, b.ink, b.highlight]] : [b.colors.background, [b.colors.text, b.colors.accent, b.colors.sel_bg]];
        return `<button type="button" class="starter" data-bc-builtin="${esc(b.name)}" aria-pressed="${b.name === cur}">${mini(bg, bars)}<span>${esc(b.name)}</span></button>`;
      }).join('')}</div>
      ${bun.layout === 'own' ? '' : '<p class="hint">A bundle needs something of its own: choose <b>My own layout</b> in the Layout step.</p>'}`;
  }
  const bad = bun.look === 'retro' ? retroReadability(themeEd.retro.c, themeEd.retro.extra) : readability(themeEd.colors);
  const readable = `<div class="readable" id="bc-readable">${bad.length
    ? `<b style="color:var(--warn)">May be hard to read:</b> ${bad.map((x) => `${esc(x.label)} (contrast ${x.ratio.toFixed(1)}, aim for ${x.want}+)`).join('; ')}.`
    : '<span style="color:var(--ok)">✓ Everything reads clearly.</span>'}</div>`;
  if (bun.look === 'retro') {
    const r = themeEd.retro;
    return `<div class="panel-head"><h2>Colours</h2><p>Three colours; the player works out the rest (faint segments, the darker panel, dim text).</p></div>
      ${themeChoice()}
      ${pictureBlock('bc', 'retro')}
      <div class="swatches">${RETRO_KEYS.map((k) => swatch('data-bc-retro', k.key, r.c[k.key], k.label, k.hint)).join('')}</div>
      ${Object.keys(r.extra).length ? `<p class="hint">Also in the file it came from: ${Object.keys(r.extra).map(esc).join(', ')} (kept; the gallery takes glass, ink and highlight only).</p>` : ''}
      ${readable}
      ${photoBlock()}`;
  }
  const t = themeEd;
  const groups = [...new Set(TOKENS.map((x) => x.group))];
  const controls = t.mode === 'simple'
    ? `<div class="swatches">${SIMPLE.map(([k, label]) => swatch('data-bc-base', k, t.base[k], label)).join('')}</div>
       <p class="hint">The other 21 colours follow from these four. Switch to <b>All colours</b> to fine-tune any of them.</p>`
    : `<div class="scroll">${groups.map((g) => `<div class="group-title">${esc(g)}</div><div class="swatches">
        ${TOKENS.filter((x) => x.group === g).map((x) => swatch('data-bc-key', x.key, t.colors[x.key], x.label, x.hint)).join('')}</div>`).join('')}</div>`;
  const grads = `<div class="group-title">Gradients</div>
    ${GRAD_KEYS.map((g) => `<label class="check-row"><input type="checkbox" data-bc-grad="${g.key}" ${t.colors[g.key] ? 'checked' : ''}>
      Fade the ${g.top === 'header_bg' ? 'header' : 'background'}</label>
      ${t.colors[g.key] ? `<div class="swatches">${swatch('data-bc-key', g.key, t.colors[g.key], g.label, g.hint)}</div>` : ''}`).join('')}
    <div class="group-title">Selected row</div>
    <div class="seg" role="group" aria-label="Selected row">${[['flat', 'Flat'], ['gradient', 'Gradient'], ['outline', 'Outline']].map(([v, n]) =>
      `<button type="button" data-bc-selstyle="${v}" aria-pressed="${selStyle(t.colors) === v}">${n}</button>`).join('')}</div>
    ${selStyle(t.colors) === 'gradient' ? `<div class="swatches">${swatch('data-bc-key', 'sel_bg2', t.colors.sel_bg2 || t.colors.sel_bg, 'Selected row, bottom', 'The row fades to this at its foot')}</div>` : ''}
    <label class="check-row"><input type="checkbox" data-bc-selline ${t.colors.sel_line ? 'checked' : ''}> A highlight line along its top</label>
    ${t.colors.sel_line ? `<div class="swatches">${swatch('data-bc-key', 'sel_line', t.colors.sel_line, 'Highlight line', 'One pixel along the row’s top edge')}</div>` : ''}
    <p class="hint">Gradients and row styles need GILB newer than v2026.12.01; older GILB draws them flat.</p>`;
  return `<div class="panel-head"><h2>Colours</h2><p>Pick colours and watch the player change. They’re shown as its 16-bit screen shows them.</p></div>
    ${themeChoice()}
    <div class="row" style="justify-content:space-between">
      <div class="seg" role="group" aria-label="How many colours">
        <button type="button" data-bc-mode="simple" aria-pressed="${t.mode === 'simple'}">Simple</button>
        <button type="button" data-bc-mode="all" aria-pressed="${t.mode === 'all'}">All 25</button></div>
    </div>
    ${pictureBlock('bc', 'modern')}
    ${controls}
    ${grads}
    ${readable}
    ${photoBlock()}`;
}

function stepLayout() {
  const choice = (v, label, sub) => `<label class="choice">
      <input type="radio" name="bc-layout" value="${v}" ${bun.layout === v ? 'checked' : ''}>
      <span><b>${label}</b><span>${sub}</span></span></label>`;
  return `<div class="panel-head"><h2>Layout</h2><p>Where things sit on each screen. Keep the built-in one if you only changed colours.</p></div>
    ${choice('builtin', 'Built-in', `The ${lookName(bun.look)} look’s own layout. No layout file is saved.`)}
    ${choice('own', 'My own layout', 'Move, resize and add to what the screens show, right on the preview.')}
    ${bun.layout === 'own' ? `<div class="sub-card">${bun.screen === 'check'
      ? '<p class="hint">Pick a screen above the preview (Now Playing, Lists…) to edit its layout.</p>' : layoutProps()}</div>` : ''}`;
}

function issuesHtml(L) {
  const all = [...L.errors.map((e) => ['err', '✕', e]), ...L.warnings.map((e) => ['wn', '!', e])];
  if (!all.length) return '<div class="issue ok">✓ Ready: both files read the same on the player.</div>';
  return all.map(([k, icon, e]) => `<div class="issue ${k}"><span>${icon}</span><span>${e.part === 'name' || e.part === 'bundle' ? ''
    : `<b>${e.part === 'theme' ? 'Colours' : 'Layout'}</b>${e.line ? ` (line ${e.line})` : ''}: `}${esc(e.msg)}</span></div>`).join('');
}
const badgeHtml = (L) => (L.errors.length
  ? `<button type="button" class="badge bad" id="bc-badge" data-bc-tab="finish">✕ ${L.errors.length} to fix</button>`
  : `<button type="button" class="badge ok" id="bc-badge" data-bc-tab="finish">✓ Ready</button>`);

function stepFinish(L) {
  const canSave = !!state.root && state.fw.id === 'rechord';
  const onP = bun.from.startsWith('p:') && bun.onPlayer?.themes.some((t) => 'p:' + t.name === bun.from);
  const ownT = bun.theme === 'own', ownL = bun.layout === 'own';
  const mono = (s) => `<span class="mono">${esc(s)}</span>`;
  const files = [ownT && themeDirOf(bun.look), ownL && LAYOUT_DIR].filter(Boolean);
  const connect = !canSave && canOpenFolders ? `<div class="connect-box">
      <span>Connect your Echo Mini by USB (Disk mode) to save straight to it.</span>
      <button type="button" class="btn primary" data-action="pick">Open the player</button></div>` : '';

  const switchTo = [ownL ? 'its layout' : 'the built-in layout',
    ...(ownT ? ['its theme'] : [`the ${builtinName()} theme`])].join(' and ');
  const full = bun.full ? `<div class="sub-card" id="bc-full">
      <b>${mono(bun.full.dir)} is full</b>
      <p class="hint">The player lists ${bun.full.max} files there. Delete one to make room, then press Save again. Nothing was written.</p>
      ${bun.full.files.map((f) => `<div class="row" style="justify-content:space-between"><span class="mono">${esc(f)}</span>
        <button type="button" class="btn small danger" data-bc-rmfile="${esc(f)}">Delete</button></div>`).join('')}
    </div>` : '';
  const steps = [];
  if (!canSave) {
    steps.push(files.length === 2
      ? `Copy the theme to ${mono(files[0])} and the layout to ${mono(files[1])} (rename both to ${mono(bun.name + '.txt')}), then eject.`
      : `Copy it to ${mono(files[0] || LAYOUT_DIR)}${files.length ? '' : ''}, then eject.`);
  } else steps.push('Eject the player.');
  if (canSave && bun.useLayout) {
    steps.push(`It switches to “${esc(bun.name)}” by itself (GILB from December 2026 on). It’s also in <b>Settings › Display › Look</b>.`);
    if (ownT) steps.push(`On older GILB: <b>Settings › Display › Refresh themes</b>, then <b>Theme</b> and pick “${esc(bun.name)}”.`);
  } else if (ownT) {
    steps.push(`${bun.look === 'retro' ? 'With <b>Settings › Display › Look</b> on Retro, open ' : 'Open '}<b>Settings › Display › Refresh themes</b>.`);
    steps.push(`Then <b>Settings › Display › Theme</b> and pick “${esc(bun.name)}”.${!canSave && ownL ? ' And <b>Layout</b> for its layout.' : ''}`);
  } else if (!canSave || !bun.useLayout) {
    steps.push(`<b>Settings › Display › Theme</b>: ${esc(builtinName())}; <b>Layout</b>: “${esc(bun.name)}”.`);
  }
  return `<div class="panel-head"><h2>Finish</h2><p>Save “${esc(bun.name || '…')}” as ${files.length === 2 ? 'two files' : 'one file'}: ${files.map(mono).join(' and ')}.</p></div>
    <div class="issues" id="bc-lint">${issuesHtml(L)}</div>
    ${full}
    ${canSave ? `<button type="button" class="btn primary block" id="bc-save">Save to player</button>
      <label class="check-row"><input type="checkbox" id="bc-use" ${bun.useLayout ? 'checked' : ''}> Switch the player to ${switchTo}</label>` : connect}
    <div class="row">
      <button type="button" class="btn ${canSave ? 'small' : ''}" id="bc-download">Download ${files.length === 2 ? 'both files' : 'the file'}</button>
      ${canSave && onP ? `<button type="button" class="btn small danger" id="bc-delete">Delete “${esc(bun.from.slice(2))}” from the player</button>` : ''}
    </div>
    <div class="status" id="bc-status" role="status">${esc(bun.status)}</div>
    ${shareHtml({ name: bun.name, look: bun.look, ok: !L.errors.length })}
    <div class="sub-card">
      <h3>Then, on the player</h3>
      <ol class="howto">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
      <p class="hint">The player lists up to ${FOLDER_MAX[themeDirOf(bun.look)]} ${bun.look === 'retro' ? 'Retro ' : ''}theme files and
        ${FOLDER_MAX[LAYOUT_DIR]} layout files. The preview is a close sketch: the player draws in its own fonts.</p>
    </div>`;
}

function stage() {
  const list = [['np', 'Now Playing'], ['list', 'Lists'], ['header', 'Header'], ...LAY_SCREENS.map(([id, n]) => [id, n]), ['check', 'Colour check']];
  const chips = `<div class="screens" role="group" aria-label="Screen">${list.map(([v, n]) =>
    `<button type="button" class="chip" data-bc-screen="${v}" aria-pressed="${bun.screen === v}">${n}</button>`).join('')}</div>`;
  if (bun.screen === 'check') {
    return `${chips}<div class="checks quad">${CHECK_SCREENS.map(([id, label]) => `<figure>
        <canvas data-bc-check="${id}" width="${PREVIEW_W * 3}" height="${PREVIEW_H * 3}" aria-label="${esc(label)}"></canvas>
        <figcaption>${esc(label)}</figcaption></figure>`).join('')}</div>
      <p class="hint">${bun.layout === 'own' ? 'Your layout’s' : `The ${lookName(bun.look)} look’s`} screens side by side, in these colours.</p>`;
  }
  const own = bun.layout === 'own';
  const spots = spotsOn();
  const covers = bun.screen === 'np' ? `<div class="cover-pick" role="group" aria-label="Sample cover"><span class="faint">Cover</span>
      ${COVERS.map(([id, n]) => `<button type="button" class="chip small" data-bc-cover="${id}" aria-pressed="${coverPick() === id}">${n}</button>`).join('')}
      <input type="file" id="bc-cover-file" accept="image/*" hidden></div>` : '';
  const nums = bun.tab === 'colours' && bun.theme === 'own'
    ? `<label class="check-row small"><input type="checkbox" id="bc-nums" ${showNums ? 'checked' : ''}> Show numbers (click one for its colour)</label>` : '';
  return `${chips}
    <div class="device"><div class="cv-wrap"><canvas id="ly-cv" tabindex="0" width="${320 * 3}" height="${170 * 3}"
      style="cursor:${own && bun.screen !== 'header' ? 'crosshair' : 'default'}" aria-label="The ${esc(bun.screen)} screen in this bundle"></canvas>
      ${spots ? '<div class="spots" id="bc-spots"></div>' : ''}</div></div>
    ${covers || nums ? `<div class="under-preview">${covers}${nums}</div>` : ''}
    ${bun.screen === 'idle' && bun.tab !== 'colours' ? `<p class="hint">${photo.p ? 'The photo behind the clock' : 'A photo behind the clock'}:
      <button type="button" class="btn small ghost" data-bc-photo>${photo.p ? 'Change the photo' : 'Add a photo'} (in Colours) →</button></p>` : ''}
    ${own ? `<div class="tools">${layoutUnder()}</div>`
    : `<p class="hint">The built-in layout in your colours. To move things around, choose <b>My own layout</b> in the Layout step.</p>`}`;
}

export function renderBundle() {
  if (bun.screen !== 'check') layEd.screen = bun.screen;
  const L = lint();
  const i = STEPS.findIndex(([s]) => s === bun.tab);
  const body = { start: stepStart, colours: stepColours, layout: stepLayout, finish: () => stepFinish(L) }[bun.tab]();
  return `
    <div class="bundle-bar">
      <input class="bundle-name" id="bc-name" maxlength="40" value="${esc(bun.name)}" autocomplete="off" aria-label="The bundle’s name" placeholder="Name your bundle">
      <div class="seg" role="group" aria-label="Look">
        <button type="button" data-bc-look="modern" aria-pressed="${bun.look === 'modern'}">Modern</button>
        <button type="button" data-bc-look="retro" aria-pressed="${bun.look === 'retro'}">Retro</button></div>
      <div class="hist" role="group" aria-label="History">
        <button type="button" class="btn ghost small" id="bc-undo" title="Undo (Ctrl+Z)" ${hist.i <= 0 ? 'disabled' : ''}>↶ Undo</button>
        <button type="button" class="btn ghost small" id="bc-redo" title="Redo (Ctrl+Shift+Z)" ${hist.i >= hist.list.length - 1 ? 'disabled' : ''}>↷ Redo</button>
        ${hist.origin ? `<button type="button" class="btn ghost small" id="bc-reset" title="Back to the starting point (the name stays; Undo brings it back)">Reset to ${esc(hist.originName)}</button>` : ''}
      </div>
      ${badgeHtml(L)}
    </div>
    <div class="studio" id="bc-ed">
      <section class="stage"><div class="stage-card">${stage()}</div></section>
      <section class="inspector">
        <div class="steps" role="tablist">${STEPS.map(([s, n], k) => `<button type="button" role="tab" data-bc-tab="${s}" aria-selected="${bun.tab === s}">
          <span class="n">${k + 1}</span>${n}</button>`).join('')}</div>
        <div class="panel">${body}</div>
        <div class="panel-foot">
          ${i > 0 ? `<button type="button" class="btn ghost small" data-bc-tab="${STEPS[i - 1][0]}">← ${STEPS[i - 1][1]}</button>` : '<span></span>'}
          ${i < STEPS.length - 1 ? `<button type="button" class="btn small" data-bc-tab="${STEPS[i + 1][0]}">${STEPS[i + 1][1]} →</button>` : ''}
        </div>
      </section>
    </div>`;
}

/**
 * The player went away under us: Chrome's handle to its folder is dead once the drive is ejected,
 * unplugged or the player restarts (a firmware update does: the user's 8 GB test, 2026-11-30, "A
 * requested file or directory could not be found"). Then: forget it and ask for it again. Returns true
 * when that was the error (the caller stops there).
 */
function lostPlayer(err) {
  if (err?.name !== 'NotFoundError' && err?.name !== 'NotReadableError') return false;
  state.root = null;
  state.fw = { id: null };
  bun.onPlayer = null;
  bun.scannedFor = null;
  bun.status = 'The player isn’t connected any more (ejected, unplugged or restarted since you opened it). '
    + 'Plug it in, press “Connect player” at the top and choose its drive again, then try again. Nothing was lost here.';
  bun.tab = 'finish';
  render();
  return true;
}

// ---- events ----
async function startFrom(v, status) {
  if (v.startsWith('s:')) {
    const [, look, name] = v.split(':');
    startFromStarter(look, name);
  } else if (v.startsWith('p:')) {
    const name = v.slice(2), p = bun.onPlayer;
    const t = p.themes.find((x) => x.name === name), l = p.layouts.find((x) => x.name.toLowerCase() === name.toLowerCase());
    try {
      const text = await readTextFile(await getDir(state.root, themeDirOf(bun.look)), t.file);
      if (bun.look === 'retro') ({ colors: themeEd.retro.c, extra: themeEd.retro.extra } = parseRetroFile(text));
      else { themeEd.colors = parseThemeFile(text).colors; themeEd.base = pick4(themeEd.colors); }
      if (l) {
        Object.assign(layEd, layoutParts(await readTextFile(await getDir(state.root, LAYOUT_DIR), l.file), lookName(bun.look)));
        bun.layout = 'own';
      } else {
        bun.layout = 'builtin';
        useBuiltinLayout();
      }
      bun.name = name;
      bun.theme = 'own';
    } catch (err) {
      return lostPlayer(err) || status(`Couldn’t read it: ${err.message}`);
    }
  }
  bun.from = v;
  bun.status = '';
  bun.full = null;
  layEd.sel = -1;
  markOrigin(v.split(':').pop());
  render();
}

// ---- files from the computer: a theme, a layout, or both (one bundle) ----

async function openFiles(files, status) {
  const read = await Promise.all([...files].map(async (f) => ({ name: f.name, text: await f.text() })));
  const theme = read.find((f) => fileKind(f.text) === 'modern' || fileKind(f.text) === 'retro');
  const layout = read.find((f) => fileKind(f.text) === 'layout');
  if (!theme && !layout) return status('Those aren’t GILB theme or layout files (a theme has key=#RRGGBB lines; a layout has [np], [list]… sections).');
  if (theme) {
    bun.look = fileKind(theme.text);
    bun.theme = 'own';
    if (bun.look === 'retro') ({ colors: themeEd.retro.c, extra: themeEd.retro.extra } = parseRetroFile(theme.text));
    else { themeEd.colors = parseThemeFile(theme.text).colors; themeEd.base = pick4(themeEd.colors); themeEd.mode = 'all'; }
  }
  if (layout) {
    Object.assign(layEd, layoutParts(layout.text, lookName(bun.look)));
    bun.layout = 'own';
  } else if (theme) {
    bun.layout = 'builtin';
    useBuiltinLayout();
  }
  bun.name = nameFromFile((theme || layout).name) || bun.name;
  bun.from = '';
  bun.full = null;
  bun.tab = theme ? 'colours' : 'layout';
  layEd.sel = -1;
  markOrigin(bun.name);
  bun.status = '';
  render();
  toast(`Opened ${[theme && 'the theme', layout && 'the layout'].filter(Boolean).join(' and ')} of “${bun.name}”.${read.length > (theme ? 1 : 0) + (layout ? 1 : 0) ? ' Other files were left out (one bundle at a time).' : ''}`, 4000);
}

// ---- the numbered spots: which colour paints what, found by watching the preview being drawn ----
const spotsOn = () => showNums && bun.tab === 'colours' && bun.theme === 'own' && bun.screen !== 'check';
/**
 * paint(colors) drawing on cv, with every fillRect / strokeRect / fillText noted as [{ x, y, w, h, key }] in the
 * screen's 320 x 170. key: the colour setting it was drawn in, as the drawing code read it (colors is watched:
 * the last setting read with that value, so two settings of the same value aren't confused); a colour not
 * from the theme (the hi-res badge's black text, the sample cover) has none and gets no spot.
 */
function watchDraw(cv, colors, paint) {
  const g = cv.getContext('2d', { willReadFrequently: true }), ops = [], lastRead = new Map();
  const watched = new Proxy(colors, { get(t, k) {
    const v = t[k];
    if (typeof v === 'string' && typeof k === 'string' && k in t) lastRead.set(v.toLowerCase(), k);
    return v;
  } });
  const note = (x, y, w, h, col) => {
    if (!(w > 0 && h > 0)) return;
    if (col && col._key) return ops.push({ x, y, w, h, key: col._key });   // (a gradient: layouts.js themeFill)
    if (typeof col !== 'string') return;
    const key = lastRead.get(col.toLowerCase());
    if (key) ops.push({ x, y, w, h, key });
  };
  g.fillRect = function (x, y, w, h) { note(x, y, w, h, this.fillStyle); return CanvasRenderingContext2D.prototype.fillRect.call(this, x, y, w, h); };
  g.strokeRect = function (x, y, w, h) { note(x, y, w, h, this.strokeStyle); return CanvasRenderingContext2D.prototype.strokeRect.call(this, x, y, w, h); };
  g.fillText = function (t, x, y, mw) {
    const w = this.measureText(t).width, px = parseFloat((this.font.match(/(\d+(?:\.\d+)?)px/) || [0, 12])[1]);
    const x0 = this.textAlign === 'center' ? x - w / 2 : this.textAlign === 'right' || this.textAlign === 'end' ? x - w : x;
    note(x0, y - px * 0.8, w, px, this.fillStyle);
    return CanvasRenderingContext2D.prototype.fillText.call(this, t, x, y, mw);
  };
  try { paint(watched); } finally { delete g.fillRect; delete g.strokeRect; delete g.fillText; }
  return ops;
}
/** The spots: one per colour setting on this screen, at the biggest thing it paints (small things placed first). */
function placeSpots(ops) {
  const box = document.getElementById('bc-spots');
  if (!box) return;
  // Retro: the player works the 25 out from three, so a setting counts as the one of the three it came out as
  const retro = bun.look === 'retro', col = shownColors();
  const editKey = (k) => (retro ? RETRO_KEYS.map((r) => r.key).find((r) => shown(themeEd.retro.c[r]).toLowerCase() === col[k]?.toLowerCase())
    : TOKENS.some((t) => t.key === k) ? k : null);   // (the extras, gradients' feet and the row's line, have no number)
  const best = new Map();                                 // setting -> its biggest op
  for (const o of ops) {
    const k = editKey(o.key);
    if (!k || o.x > 320 || o.y > 170) continue;
    const b = best.get(k);
    if (!b || o.w * o.h > b.w * b.h) best.set(k, o);
  }
  const placed = [];
  const free = (x, y) => placed.every((q) => Math.hypot(q.x - x, q.y - y) >= 15);
  const html = [];
  for (const [k, o] of [...best].sort((x, y) => x[1].w * x[1].h - y[1].w * y[1].h)) {
    const r = { x: Math.max(0, o.x), y: Math.max(0, o.y), w: Math.min(o.w, 320 - Math.max(0, o.x)), h: Math.min(o.h, 170 - Math.max(0, o.y)) };
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const tries = [[r.x + r.w + 7, cy], [cx, cy], [r.x + 7, r.y + 7], [r.x + r.w - 7, r.y + r.h - 7], [r.x - 7, cy], [cx, r.y - 7], [cx, r.y + r.h + 7],
      [r.x + r.w - 7, r.y + 7], [r.x + 7, r.y + r.h - 7]];
    const at = tries.map(([x, y]) => [Math.min(313, Math.max(7, x)), Math.min(163, Math.max(7, y))]).find(([x, y]) => free(x, y));
    if (!at) continue;
    placed.push({ x: at[0], y: at[1] });
    const label = (retro ? RETRO_KEYS : TOKENS).find((t) => t.key === k).label;
    html.push(`<button type="button" class="spot" data-bc-spot="${k}" style="left:${(at[0] / 320) * 100}%;top:${(at[1] / 170) * 100}%"
      title="${esc(label)}" aria-label="${esc(label)}">${numOf(k)}</button>`);
  }
  box.innerHTML = html.join('');
}
/** A spot clicked: its colour's swatch, shown and flashed (Modern's simple mode opens all 25 for one of the 21). */
function goToColour(key) {
  if (bun.look !== 'retro' && themeEd.mode === 'simple' && !SIMPLE.some(([k]) => k === key)) themeEd.mode = 'all';
  bun.tab = 'colours';
  render();
  const sw = document.querySelector(`[data-bc-sw="${key}"]`);
  if (!sw) return;
  sw.scrollIntoView({ behavior: 'smooth', block: 'center' });
  sw.classList.remove('flash');
  void sw.offsetWidth;
  sw.classList.add('flash');
}
let keysWired = false;

export function setupBundle() {
  const ed = document.getElementById('bc-ed');
  if (!ed) return;
  const $ = (id) => document.getElementById(id);
  const status = (s) => { bun.status = s; const el = $('bc-status'); if (el) el.textContent = s; else if (s) toast(s, 5000); };
  const canSave = !!state.root && state.fw.id === 'rechord';
  saveDraft();
  if (bun.tab === 'finish') {
    loadMe();
    setupShare(sharePayload);
  }

  // the preview
  const cv = $('ly-cv');
  const draw = () => {
    const L = layEd, col = shownColors(), sel = bun.layout === 'own' ? L.sel : -1;
    if (photo.p) photoRender();                        // (it follows the colours: round it, or all of it when tinted)
    setIdlePhoto(photo.out?.canvas);
    const paintOn = paintScreen;
    if (bun.screen === 'check') {                      // (the layout's own screens, its cover and photo: as the player)
      for (const x of ed.querySelectorAll('[data-bc-check]')) paintOn(x, x.dataset.bcCheck, col, -1);
      return;
    }
    const paint = (c) => paintOn(cv, L.screen, c, sel);
    if (spotsOn()) placeSpots(watchDraw(cv, col, paint)); else paint(col);
  };
  const lintNow = () => {                                 // (the badge, the issues and the readability, without a render)
    const L = lint();
    const badge = $('bc-badge');
    if (badge) { badge.outerHTML = badgeHtml(L); $('bc-badge').addEventListener('click', () => { bun.tab = 'finish'; render(); }); }
    const box = $('bc-lint');
    if (box) box.innerHTML = issuesHtml(L);
    const rd = $('bc-readable');
    if (rd) {
      const tmp = document.createElement('div');
      tmp.innerHTML = stepColours();
      rd.innerHTML = tmp.querySelector('#bc-readable').innerHTML;
    }
    saveDraft(true);
  };
  draw();
  histButtons();

  // undo, redo, reset (also Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y outside text boxes)
  $('bc-undo')?.addEventListener('click', () => undo(-1));
  $('bc-redo')?.addEventListener('click', () => undo(1));
  $('bc-reset')?.addEventListener('click', resetBundle);
  if (!keysWired) {
    keysWired = true;
    document.addEventListener('keydown', (ev) => {
      if (!document.getElementById('bc-ed') || !(ev.ctrlKey || ev.metaKey)) return;
      const t = ev.target, typing = t && (t.isContentEditable || (t.tagName === 'INPUT' && !['color', 'checkbox', 'radio', 'range'].includes(t.type)) || t.tagName === 'TEXTAREA');
      if (typing) return;
      const k = ev.key.toLowerCase();
      if (k === 'z' || k === 'y') { ev.preventDefault(); undo(k === 'y' || ev.shiftKey ? 1 : -1); }
    });
  }

  // the sample cover, and the numbered spots
  for (const b of ed.querySelectorAll('[data-bc-cover]')) {
    b.addEventListener('click', () => {
      if (b.dataset.bcCover === 'mine') return $('bc-cover-file').click();
      setCover(b.dataset.bcCover);
      try { localStorage.setItem('gilbs-land.cover', b.dataset.bcCover); } catch { /* (none) */ }
      render();
    });
  }
  $('bc-cover-file')?.addEventListener('change', async (ev) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    try {
      const img = await createImageBitmap(f), s = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = 224;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 224, 224);
      setCover('mine', c);                               // (kept in this page only; sharing sends it with the bundle)
      render();
    } catch { status('That picture couldn’t be read.'); }
  });
  $('bc-nums')?.addEventListener('change', (ev) => {
    showNums = ev.target.checked;
    try { localStorage.setItem('gilbs-land.nums', showNums ? '1' : '0'); } catch { /* (none) */ }
    render();
  });
  $('bc-spots')?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-bc-spot]'); if (b) goToColour(b.dataset.bcSpot); });
  if (cv && bun.layout === 'own') wireLayout(cv, () => { draw(); }, status);
  for (const b of document.querySelectorAll('[data-bc-screen]')) {
    b.addEventListener('click', () => { bun.screen = b.dataset.bcScreen; layEd.sel = -1; render(); });
  }

  // the bundle: name, Look, steps, start
  $('bc-name').addEventListener('input', (ev) => { bun.name = ev.target.value; lintNow(); });
  for (const b of document.querySelectorAll('[data-bc-look]')) {
    b.addEventListener('click', () => {
      if (bun.look === b.dataset.bcLook) return;
      bun.look = b.dataset.bcLook;
      if (bun.layout === 'builtin') useBuiltinLayout();
      bun.from = '';
      render();
    });
  }
  for (const b of document.querySelectorAll('[data-bc-tab]')) {
    b.addEventListener('click', () => {
      bun.tab = b.dataset.bcTab;
      if (bun.tab !== 'layout') layEd.sel = -1;            // (the selection box only while editing the layout)
      render();
      if (window.innerWidth <= 1020) document.querySelector('.inspector')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  for (const b of document.querySelectorAll('[data-bc-start]')) b.addEventListener('click', () => startFrom(b.dataset.bcStart, status));
  $('bc-open-btn')?.addEventListener('click', () => $('bc-open').click());
  $('bc-open')?.addEventListener('change', (ev) => { if (ev.target.files?.length) openFiles(ev.target.files, status); });

  // the colours
  setupPicture('bc', (s) => {
    if (bun.look === 'retro') { themeEd.retro.c = { ...s.retro }; themeEd.retro.extra = {}; }
    else {
      // (the gradients switched on take their bottom colours from the picture too: themes.js themesFromPicture)
      const extras = gradsOf(themeEd.colors);
      for (const k of ['background2', 'header_bg2', 'sel_bg2']) if (extras[k] && s.feet?.[k]) extras[k] = s.feet[k];
      themeEd.mode = 'simple';
      themeEd.base = { ...s.modern };
      themeEd.colors = { ...derive(themeEd.base), ...extras };
    }
    render();
  });
  const hex = (k, v) => {
    const el = ed.querySelector(`[data-bc-hex="${k}"]`), sh = ed.querySelector(`[data-bc-shows="${k}"]`);
    if (el) el.textContent = v;
    if (sh) sh.textContent = playerShows(v);
  };
  for (const inp of ed.querySelectorAll('[data-bc-base]')) {
    inp.addEventListener('input', () => {
      themeEd.base[inp.dataset.bcBase] = inp.value.toUpperCase();
      themeEd.colors = { ...derive(themeEd.base), ...gradsOf(themeEd.colors) };
      hex(inp.dataset.bcBase, inp.value.toUpperCase());
      draw(); lintNow();
    });
  }
  for (const inp of ed.querySelectorAll('[data-bc-key]')) {
    inp.addEventListener('input', () => {
      themeEd.colors[inp.dataset.bcKey] = inp.value.toUpperCase();
      hex(inp.dataset.bcKey, inp.value.toUpperCase());
      draw(); lintNow();
    });
  }
  for (const inp of ed.querySelectorAll('[data-bc-retro]')) {
    inp.addEventListener('input', () => {
      themeEd.retro.c[inp.dataset.bcRetro] = inp.value.toUpperCase();
      hex(inp.dataset.bcRetro, inp.value.toUpperCase());
      draw(); lintNow();
    });
  }
  for (const c of ed.querySelectorAll('[data-bc-grad]')) {
    c.addEventListener('change', () => {
      const g = GRAD_KEYS.find((x) => x.key === c.dataset.bcGrad);
      if (c.checked) themeEd.colors[g.key] = mix(themeEd.colors[g.top] || themeEd.colors.background, themeEd.colors.accent, 0.35);
      else delete themeEd.colors[g.key];
      render();
    });
  }
  $('bc-photo-btn')?.addEventListener('click', () => $('bc-photo').click());
  document.querySelector('[data-bc-photo]')?.addEventListener('click', () => {   // (the Idle screen's link: to the photo, in Colours)
    bun.tab = 'colours';
    render();
    document.getElementById('bc-photo-btn')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
  $('bc-photo')?.addEventListener('change', async (ev) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    try {
      photoSet({ src: await loadPicture(f), x: 0.5, y: 0.5, fade: photo.p?.fade ?? PHOTO_FADE });
      bun.screen = 'idle';                              // (where it shows)
      render();
    } catch { status('That picture couldn’t be read.'); }
  });
  $('bc-photo-rm')?.addEventListener('click', () => { photoSet(null); render(); });
  $('bc-photo-tint')?.addEventListener('change', (ev) => {
    photo.p = { ...photo.p, tint: ev.target.checked || undefined };
    photoRender();
    photoSave();
    render();
  });
  for (const [id, k] of [['bc-photo-fade', 'fade'], ['bc-photo-x', 'x'], ['bc-photo-y', 'y'], ['bc-photo-zoom', 'zoom']]) {
    $(id)?.addEventListener('input', (ev) => {
      photo.p = { ...photo.p, [k]: +ev.target.value };
      photoRender();
      draw();
      const lbl = ev.target.closest('label')?.querySelector('.faint');
      if (k === 'fade' && lbl) lbl.textContent = `${Math.round(photo.p.fade * 100)}%`;
      if (k === 'zoom' && lbl) lbl.textContent = `${photo.p.zoom.toFixed(2)}× (under 1: the whole photo, the background round it)`;
    });
    $(id)?.addEventListener('change', photoSave);
  }
  for (const b of ed.querySelectorAll('[data-bc-selstyle]')) {
    b.addEventListener('click', () => {
      const v = b.dataset.bcSelstyle, c = themeEd.colors;
      if (v === 'flat') { delete c.sel_style; delete c.sel_bg2; }
      else if (v === 'gradient') { c.sel_style = 'gradient'; c.sel_bg2 = c.sel_bg2 || mix(c.sel_bg, c.background, 0.55); }
      else { c.sel_style = 'outline'; delete c.sel_bg2; }
      render();
    });
  }
  ed.querySelector('[data-bc-selline]')?.addEventListener('change', (ev) => {
    if (ev.target.checked) themeEd.colors.sel_line = mix(themeEd.colors.sel_bg, '#FFFFFF', 0.45);
    else delete themeEd.colors.sel_line;
    render();
  });
  for (const b of ed.querySelectorAll('[data-bc-mode]')) {
    b.addEventListener('click', () => {
      themeEd.mode = b.dataset.bcMode;
      if (themeEd.mode === 'simple') themeEd.base = pick4(themeEd.colors);
      render();
    });
  }

  // the layout: built-in or own
  for (const r of ed.querySelectorAll('input[name="bc-layout"]')) {
    r.addEventListener('change', () => {
      bun.layout = r.value;
      if (bun.layout === 'builtin') useBuiltinLayout();      // (own: starts from what is shown, the built-in)
      if (bun.layout === 'own' && bun.screen === 'check') bun.screen = 'np';
      render();
    });
  }
  $('bc-use')?.addEventListener('change', (ev) => { bun.useLayout = ev.target.checked; saveDraft(); });

  // the theme: own colours or a built-in
  for (const r of ed.querySelectorAll('input[name="bc-theme"]')) {
    r.addEventListener('change', () => { bun.theme = r.value; bun.full = null; render(); });
  }
  for (const b of ed.querySelectorAll('[data-bc-builtin]')) {
    b.addEventListener('click', () => { bun.themeBuiltin = b.dataset.bcBuiltin; render(); });
  }

  // a full folder: delete one of its files to make room
  for (const b of ed.querySelectorAll('[data-bc-rmfile]')) {
    b.addEventListener('click', async () => {
      const f = b.dataset.bcRmfile, dir = bun.full?.dir;
      if (!dir || !confirm(`Delete ${dir}/${f} from the player? This can’t be undone.`)) return;
      if (!(await needWrite())) return;
      try {
        await (await getDir(state.root, dir)).removeEntry(f);
      } catch (err) {
        return lostPlayer(err) || status(`Couldn’t delete it: ${err.message}`);
      }
      bun.full = null;
      bun.scannedFor = null;
      bun.status = `Deleted ${f}. Now press Save to player again.`;
      render();
    });
  }

  // the player's files for this Look, once per player and Look
  if (canSave && (bun.scannedFor !== state.root || bun.scannedLook !== bun.look)) {
    bun.scannedFor = state.root;
    bun.scannedLook = bun.look;
    (async () => {
      bun.onPlayer = { themes: await listTxt(state.root, themeDirOf(bun.look)), layouts: await listTxt(state.root, LAYOUT_DIR) };
      if (document.getElementById('bc-ed')) render();
    })();
  }

  // out: download, save, delete
  const names = () => downloadNames(bun.name);
  $('bc-download')?.addEventListener('click', () => {
    const L = lint();
    if (L.errors.some((e) => e.part === 'name')) return status(L.errors.find((e) => e.part === 'name').msg);
    const t = themeText(), l = layoutText();
    if (t && l) {
      downloadText(names().theme, t);
      setTimeout(() => downloadText(names().layout, l), 300);
      status(`Downloaded ${names().theme} and ${names().layout}. Rename both to “${bun.name}.txt”: the theme into ${themeDirOf(bun.look)}, the layout into ${LAYOUT_DIR}.`);
    } else if (t) {
      downloadText(`${bun.name}.txt`, t);
      status(`Downloaded ${bun.name}.txt. Copy it to ${themeDirOf(bun.look)} on the player.`);
    } else if (l) {
      downloadText(`${bun.name}.txt`, l);
      status(`Downloaded ${bun.name}.txt. Copy it to ${LAYOUT_DIR} on the player.`);
    } else status('Nothing to download: pick your own colours or your own layout.');
    if (photo.out) {
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([photo.out.bytes], { type: 'application/octet-stream' }));
        a.download = photoName();
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }, 600);
      bun.status += ` And ${photoName()}: copy it to ${PHOTO_DIR}.`;
      status(bun.status);
    }
  });
  $('bc-save')?.addEventListener('click', async () => {
    const L = lint();
    if (L.errors.length) return status(`Fix this first: ${L.errors[0].msg}`);
    if (!(await needWrite())) return;
    try {
      // (src/install.js: both files decided first, written, then GILB/LOOK.TXT; the gallery uses it too)
      const r = await installBundle(state.root, { name: bun.name, look: bun.look, themeText: themeText(),
        layoutText: layoutText(), selectTheme: bun.theme === 'builtin' ? builtinName() : bun.name, select: bun.useLayout,
        photo: photo.out?.bytes || null, photoFile: photoName() },
      async (dirs) => bun.from === 'p:' + bun.name || confirm(`“${bun.name}” is already on the player (${dirs.join(' and ')}). Replace it?`));
      if (r.full) {
        bun.full = r.full;
        bun.status = '';
        return render();
      }
      bun.full = null;
      if (r.cancelled) return;
      const picked = r.switched ? ' The player switches to it after you eject.'
        : r.switchError ? ` It couldn’t be set to switch by itself (${r.switchError.message}): pick it in Settings › Display › Look.` : '';
      bun.from = 'p:' + bun.name;
      bun.scannedFor = null;
      bun.status = `✓ Saved${r.wrote ? '' : ' (no change: the player has these files)'}.${picked} Now eject and follow the steps below.`;
    } catch (err) {
      return lostPlayer(err) || status(`Couldn’t save it: ${err.message}`);
    }
    render();
  });
  $('bc-delete')?.addEventListener('click', async () => {
    const name = bun.from.slice(2), p = bun.onPlayer;
    const t = p.themes.find((x) => x.name === name), l = p.layouts.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!t || !confirm(`Delete ${themeDirOf(bun.look)}/${t.file}${l ? ` and ${LAYOUT_DIR}/${l.file}` : ''} from the player?`)) return;
    if (!(await needWrite())) return;
    try {
      await (await getDir(state.root, themeDirOf(bun.look))).removeEntry(t.file);
      if (l) await (await getDir(state.root, LAYOUT_DIR)).removeEntry(l.file);
    } catch (err) {
      return lostPlayer(err) || status(`Couldn’t delete it: ${err.message}`);
    }
    bun.from = '';
    bun.scannedFor = null;
    bun.status = `Deleted ${name}. If it was in use, the player goes back to the built-in theme and layout.`;
    render();
  });
}
