// The editors' shared parts, used by the bundle editor (bundle.js): the theme state, colours from a picture,
// the layout's state, its element settings panel, its Add bar and its canvas wiring. Moved from Echo Library's
// src/main.js (AlanRSV/musicorganizer 233135a); the Retro theme's other keys (r.extra) added.
import { state, esc, render, needWrite } from './app.js';
import { getDir, writeFileData } from './player.js';
import { TOKENS, BUILTINS, THEME_DIR, derive, nameProblem, cleanName, fileNameOf, themeFileText, parseThemeFile,
  readability, shown, RETRO_DIR, RETRO_KEYS, RETRO_BUILTINS, RETRO_FILES_MAX, retroDerive, retroNameProblem,
  retroFileText, parseRetroFile, retroReadability, pictureColours, themesFromPicture } from './themes.js';
import { SCREENS, RETRO_SCREENS, PREVIEW_W, PREVIEW_H, drawPreview } from './themepreview.js';
import { LAYOUT_DIR, LAYOUT_MAX, LAYOUT_FILES, BAND_Y, KINDS as LAYOUT_KINDS, FIELDS, FONTS, ROLES, BUILTIN_LAYOUTS,
  fullLayout, layoutFileText, newElement, drawLayout, hitTest, drawList, ROW_KINDS, LROW_MAX, LIST_Y, LIST_H, ROW_MIN,
  ROW_MAXH, PARTS, newRowElement, SCREENS as LAY_SCREENS, SCREEN_KINDS, LSCR_MAX, drawScreen, newScreenElement,
  ICON_NAMES, listY, listRows, hdrH, HDR_MIN, HDR_MAXH, LHDR_MAX } from './layouts.js';

// ----- GILB themes (src/themes.js, src/themepreview.js) -----
const SIMPLE = [['background', 'Background'], ['text', 'Text'], ['accent', 'Accent'], ['sel_bg', 'Selected row']];
const pick4 = (c) => Object.fromEntries(SIMPLE.map(([k]) => [k, c[k]]));
const themeEd = {
  look: 'modern',                // which Look's themes the page edits: modern or retro
  retro: {                       // Look: Retro's editor: three colours (themes.js retroDerive)
    name: 'My Retro theme',
    from: 'LCD',
    c: { glass: RETRO_BUILTINS[0].glass, ink: RETRO_BUILTINS[0].ink, highlight: RETRO_BUILTINS[0].highlight },
    extra: {},                   // a file's other colours (themes.js parseRetroFile), kept as they are
    onPlayer: [],                // [{ name, file }]: GILB/THEMES/RETRO/ on the open player
    scannedFor: null,
    status: '',
  },
  name: 'My theme',
  mode: 'simple',                // simple: four colours make the rest; all: each of the 25
  from: 'Pink',                  // the built-in or player file it started from
  colors: { ...BUILTINS[4].colors },
  base: pick4(BUILTINS[4].colors),
  onPlayer: [],                  // [{ name, file }]: GILB/THEMES/ on the open player
  scannedFor: null,
  status: '',
};

// ----- colours from a picture (themes.js themesFromPicture): read here, in the browser; nothing is uploaded -----
const themePic = { name: '', suggestions: [], status: '' };

async function readPicture(file) {
  const bmp = await createImageBitmap(file);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;                         // (enough to find its main colours)
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, 64, 64);
  bmp.close?.();
  return themesFromPicture(pictureColours(g.getImageData(0, 0, 64, 64).data));
}

// The button and, once a picture is read, its suggestions: each a chip of its colours (`look`: which ones).
function pictureBlock(prefix, look) {
  const p = themePic;
  const dots = (cs) => cs.map((c) => `<span style="display:inline-block;width:14px;height:14px;border-radius:3px;background:${c};border:1px solid #0004"></span>`).join('');
  return `<div style="display:flex;flex-direction:column;gap:6px">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <button type="button" class="btn small" id="${prefix}-pic-btn">Colours from a picture…</button>
        <input type="file" id="${prefix}-pic" accept="image/*" hidden>
        ${p.name ? `<span class="faint" style="font-size:12px">${esc(p.name)}</span>` : ''}
      </div>
      ${p.suggestions.length ? `<div class="chips">${p.suggestions.map((s, i) => {
        const cs = look === 'retro' ? [s.retro.glass, s.retro.ink] : [s.modern.background, s.modern.text, s.modern.accent, s.modern.sel_bg];
        return `<button type="button" class="chip" data-${prefix}-sug="${i}" style="display:inline-flex;gap:6px;align-items:center">${dots(cs)} ${esc(s.label)}</button>`;
      }).join('')}</div>` : ''}
      ${p.status ? `<div class="faint" style="font-size:12px">${esc(p.status)}</div>` : ''}
    </div>`;
}

// Wires the button and the chips: apply(suggestion) puts one in the editor.
function setupPicture(prefix, apply) {
  const btn = document.getElementById(`${prefix}-pic-btn`), inp = document.getElementById(`${prefix}-pic`);
  if (!btn || !inp) return;
  btn.addEventListener('click', () => inp.click());
  inp.addEventListener('change', async () => {
    const f = inp.files?.[0];
    if (!f) return;
    try {
      themePic.suggestions = await readPicture(f);
      themePic.name = f.name;
      themePic.status = themePic.suggestions.length ? 'Pick one; you can still change any colour after.' : 'No colours found in it.';
      if (themePic.suggestions.length) return apply(themePic.suggestions[0]);
    } catch (err) {
      themePic.status = `Couldn’t read that picture: ${err.message}`;
    }
    render();
  });
  for (const b of document.querySelectorAll(`[data-${prefix}-sug]`)) {
    b.addEventListener('click', () => apply(themePic.suggestions[+b.getAttribute(`data-${prefix}-sug`)]));
  }
}

// ----- GILB layouts (src/layouts.js, firmware docs/LAYOUTS.md): Now Playing, moved, resized, added to -----
const layEd = {
  name: 'My layout',
  from: 'b:Modern',
  ...layoutParts(BUILTIN_LAYOUTS.Modern),
  screen: 'np',                   // the screen being edited: np, list, header
  sel: -1,
  colors: 'm:Classic',            // the preview's colours: a Modern theme or a Retro one
  onPlayer: [],
  scannedFor: null,
  status: '',
};

// a layout's three screens, for the editor (a section the file lacks: the built-in's of base)
function layoutParts(text, base = 'Modern') {
  const f = fullLayout(text, base);
  return { els: f.np, list: f.list, header: f.header, question: f.question, slider: f.slider, info: f.info, lyrics: f.lyrics,
    next: f.next, spectrum: f.spectrum, eq: f.eq, rename: f.rename, idle: f.idle };
}
const isOther = (s) => LAY_SCREENS.some(([id]) => id === s);   // question, slider, info
// the elements the screen's canvas edits, and where their y counts from
const layCur = () => (layEd.screen === 'list' ? { els: layEd.list.els, off: listY(layEd.header), row: layEd.list.row }
  : layEd.screen === 'np' ? { els: layEd.els, off: 0, row: 0 }
    : layEd.screen === 'info' ? { els: layEd.info.els, off: 0, row: 0 }
      : isOther(layEd.screen) ? { els: layEd[layEd.screen], off: 0, row: 0 } : { els: [], off: 0, row: 0 });
const layFile = () => ({ np: layEd.els, list: layEd.list, header: layEd.header, question: layEd.question, slider: layEd.slider, info: layEd.info,
  lyrics: layEd.lyrics, next: layEd.next, spectrum: layEd.spectrum, eq: layEd.eq, rename: layEd.rename, idle: layEd.idle });

const ROW_KIND_NAMES = { select: 'Cursor', mark: 'Mark', label: 'Name', value: 'Value', chev: 'Arrow', scroll: 'Scroll bar', box: 'Box', frame: 'Frame' };

// the header's parts: shown or not, in order, each one's look
function renderHeaderParts() {
  const H = layEd.header;
  const roles = (v, dflt) => `<option value="" ${!v ? 'selected' : ''}>(${esc(dflt)})</option>` + ROLES.map((r) => `<option ${v === r ? 'selected' : ''}>${r}</option>`).join('');
  const fonts = (v, none) => (none ? `<option value="" ${!v ? 'selected' : ''}>${esc(none)}</option>` : '') +
    FONTS.map(([f, n]) => `<option value="${f}" ${v === f ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const field = (i, k, label, html) => `<label style="display:flex;flex-direction:column;gap:2px;font-size:11px">${label}${html.replace('<select', `<select data-lh="${i}:${k}"`).replace('<input', `<input data-lh="${i}:${k}"`)}</label>`;
  const numIn = (v, w = 52) => `<input class="input" type="number" value="${esc(v ?? '')}" placeholder="0" style="width:${w}px">`;
  const sel = (html) => `<select class="input" style="max-width:120px">${html}</select>`;
  const words = new Set(['percent', 'clock', 'volume', 'play']);
  const shown = H.map((e, i) => [e, i]).filter(([e]) => e.kind === 'part');
  const hidden = PARTS.filter(([p]) => !H.some((e) => e.part === p));
  const ti = H.findIndex((e) => e.kind === 'title'), t = H[ti];
  const rows = shown.map(([e, i], n) => `
    <div style="display:flex;gap:6px;align-items:flex-end;flex-wrap:wrap;border-top:1px solid var(--line,#8883);padding-top:6px">
      <label style="display:flex;gap:6px;align-items:center;min-width:120px;font-size:13px">
        <input type="checkbox" data-lh-show="${e.part}" checked> ${esc((PARTS.find(([p]) => p === e.part) || [, e.part])[1])}</label>
      <button type="button" class="btn small" data-lh-move="${i}:-1" ${n === 0 ? 'disabled' : ''} title="Further right">→</button>
      <button type="button" class="btn small" data-lh-move="${i}:1" ${n === shown.length - 1 ? 'disabled' : ''} title="Further left">←</button>
      ${field(i, 'gap', 'Gap', numIn(e.gap))}
      ${words.has(e.part) ? field(i, 'font', 'Font', sel(fonts(e.font || 'b13'))) + field(i, 'y', 'Y', numIn(e.y)) : ''}
      ${field(i, 'color', 'Colour', sel(roles(e.color, e.part === 'volume' ? 'text' : 'text_dim')))}
    </div>`).join('');
  const shapes = H.map((e, i) => [e, i]).filter(([e]) => e.kind === 'box' || e.kind === 'frame');
  const full = H.filter((e) => e.kind !== 'height').length >= LHDR_MAX;
  const toastMode = t?.toast === 'dialog' ? 'dialog' : t?.toast ? 'cell' : '';
  return `<b>Header</b>
    <label style="display:flex;gap:8px;align-items:center;font-size:13px">Height
      <input class="input" type="number" id="ly-hdr-h" min="${HDR_MIN}" max="${HDR_MAXH}" value="${hdrH(H)}" style="width:70px">
      <span class="faint">${HDR_MIN} to ${HDR_MAXH} px; lists start under it, and the built-in screens move down with it</span></label>
    <div class="faint" style="font-size:12px">From the right edge, in this order. Gap: the room to its right. Y: the baseline (icons follow it).</div>
    ${rows}
    ${hidden.length ? `<div style="display:flex;gap:10px;flex-wrap:wrap;border-top:1px solid var(--line,#8883);padding-top:6px">${hidden.map(([p, n]) => `
      <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-lh-show="${p}"> ${esc(n)}</label>`).join('')}</div>` : ''}
    ${t ? `<div style="display:flex;gap:6px;align-items:flex-end;flex-wrap:wrap;border-top:1px solid var(--line,#8883);padding-top:6px">
      <b style="min-width:120px;font-size:13px">Title</b>
      ${field(ti, 'font', 'Font', sel(fonts(t.font || 'b13')))}
      ${t.font === 'px' ? field(ti, 'alt', 'When pixel lacks a letter', sel(fonts(t.alt, '(Regular)'))) : ''}
      ${field(ti, 'y', 'Y', numIn(t.y))}
      ${field(ti, 'color', 'Colour', sel(roles(t.color, 'text')))}
      ${field(ti, 'on', 'Icon', sel(roles(t.on, 'text_dim')))}
      <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-lh-np="${ti}" ${t.np === 'volume' ? 'checked' : ''}> Now Playing: play mark and volume (as Retro)</label>
    </div>
    <div style="display:flex;gap:6px;align-items:flex-end;flex-wrap:wrap">
      ${field(ti, 'x', 'Words’ X (empty: after the icon)', numIn(t.x, 70))}
      ${t.x ? field(ti, 'ix', 'Icon X', numIn(t.ix)) + field(ti, 'iy', 'Icon Y', numIn(t.iy)) : ''}
      ${field(ti, 'count', 'List place “3/17”: baseline (empty: none)', numIn(t.count, 70))}
    </div>
    <div style="display:flex;gap:6px;align-items:flex-end;flex-wrap:wrap">
      <label style="display:flex;flex-direction:column;gap:2px;font-size:11px">Messages (toasts)
        <select class="input" data-lh-toast="${ti}" style="max-width:220px">
          <option value="" ${toastMode === '' ? 'selected' : ''}>In the header, as before</option>
          <option value="cell" ${toastMode === 'cell' ? 'selected' : ''}>The header becomes the message, a colour cell at its left</option>
          <option value="dialog" ${toastMode === 'dialog' ? 'selected' : ''}>A box over the screen</option></select></label>
      ${toastMode === 'cell' ? field(ti, 'toast', 'Cell width', numIn(t.toast)) : ''}
    </div>` : ''}
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--line,#8883);padding-top:6px">
      <b style="font-size:13px">Boxes and frames</b>
      <span class="faint" style="font-size:12px">drawn under the parts: a cell, a rule; a frame 0 0 320 170 rims every screen but the idle one</span>
      <button type="button" class="btn small" data-lh-add="box" ${full ? 'disabled' : ''}>Add box</button>
      <button type="button" class="btn small" data-lh-add="frame" ${full ? 'disabled' : ''}>Add frame</button>
    </div>
    ${shapes.map(([e, i]) => `
    <div style="display:flex;gap:6px;align-items:flex-end;flex-wrap:wrap">
      <b style="min-width:50px;font-size:13px;text-transform:capitalize">${e.kind}</b>
      ${field(i, 'x', 'X', numIn(e.x))}${field(i, 'y', 'Y', numIn(e.y))}${field(i, 'w', 'Width', numIn(e.w))}${field(i, 'h', 'Height', numIn(e.h))}
      ${field(i, 'color', 'Colour', sel(roles(e.color, 'divider')))}
      ${e.kind === 'box' ? `<label style="display:flex;gap:4px;align-items:center;font-size:12px"><input type="checkbox" data-lh-dots="${i}" ${e.style === 'dots' ? 'checked' : ''}> Dotted</label>` : ''}
      <button type="button" class="btn small danger" data-lh-del="${i}">Remove</button>
    </div>`).join('')}`;
}

// the selected element's settings (or the header's parts), for the panel beside the screen
function layoutProps() {
  const L = layEd;
  const canSave = !!state.root && state.fw.id === 'rechord';
  const cur = layCur();
  const e = cur.els[L.sel];
  const opt = (list, v) => list.map(([val, label]) => `<option value="${esc(val)}" ${String(v ?? '') === val ? 'selected' : ''}>${esc(label)}</option>`).join('');
  const roles = (v, dflt) => `<option value="" ${!v ? 'selected' : ''}>(${esc(dflt)})</option>` + ROLES.map((r) => `<option ${v === r ? 'selected' : ''}>${r}</option>`).join('');
  const num = (k, label) => `<label style="display:flex;flex-direction:column;gap:2px;font-size:12px">${label}
      <input class="input" type="number" data-ly-num="${k}" value="${e[k] ?? 0}" style="width:70px"></label>`;
  const sel = (k, label, html) => `<label style="display:flex;flex-direction:column;gap:2px;font-size:12px">${label}
      <select class="input" data-ly-opt="${k}">${html}</select></label>`;
  const chk = (k, label, on = '1') => `<label style="display:flex;gap:6px;align-items:center;font-size:13px">
      <input type="checkbox" data-ly-chk="${k}" data-on="${on}" ${e[k] === on ? 'checked' : ''}> ${label}</label>`;
  let props = `<div class="faint" style="font-size:13px">Click something on the screen to change it, drag it to move it, drag its pink corner to resize it (arrow keys nudge it). Or add something.${L.screen === 'list' ? ' A row’s places count from its top-left: change the first row, every row follows.' : ''}</div>`;
  const fontsOr = (none) => [['', none], ...FONTS];
  // the new options (the redesign): seven-segment digits, dotted boxes, named icons
  const segCtl = () => chk('seg', 'Seven-segment digits (times, the clock)', e.seg || '16x28x3') +
    (e.seg ? `<label style="display:flex;flex-direction:column;gap:2px;font-size:12px">Digit width × height × stroke (Y: their bottom)
      <input class="input" data-ly-seg value="${esc(e.seg)}" placeholder="16x28x3" style="width:110px"></label>` +
      sel('track', 'Unlit segments (the same as the colour: none)', roles(e.track, 'surface')) : '');
  const dotsCtl = () => chk('style', 'Dotted (every other pixel)', 'dots');
  const iconCtl = (dflt) => sel('name', 'Icon', opt([...(dflt ? [['', dflt]] : []), ...ICON_NAMES], e.name || '')) +
    sel('color', 'Colour', roles(e.color, e.name ? 'text_dim' : 'the question’s'));
  if (L.screen === 'header') {
    props = renderHeaderParts();
  } else if (e && isOther(L.screen)) {
    const k = e.kind, words = (LAY_SCREENS.find(([id]) => id === L.screen) || LAY_SCREENS[0])[2];
    const place = k === 'icon' ? num('x', 'X') + num('y', 'Y')
      : k === 'text' ? num('x', 'X') + num('y', 'Y (baseline)') + num('w', 'Width') : num('x', 'X') + num('y', 'Y') + num('w', 'Width') + num('h', 'Height');
    let own = '';
    const ownWords = e.text !== undefined && e.text !== '';
    if (k === 'text' && e.seg) {
      own = sel('field', 'Shows', opt([...words, ['', 'Words of my own']], ownWords ? '' : e.field)) +
        segCtl() + sel('color', 'Colour', roles(e.color, 'text'));
    } else if (k === 'text') {
      own = sel('field', 'Shows', opt([...words, ['', 'Words of my own']], ownWords ? '' : e.field)) + segCtl() +
        (ownWords || e.field === '' ? `<label style="display:flex;flex-direction:column;gap:2px;font-size:12px">Words
          <input class="input" data-ly-words value="${esc(e.text ?? '')}" maxlength="40"></label>` : '') +
        (['lyric', 'upnext', 'upnum', 'letter'].includes(e.field) ? num('at', e.field === 'lyric' ? 'Line (0: now, −1: before, 1: after)' : e.field === 'letter' ? 'Letter (0: the chosen one)' : 'Song (0: the next)') : '') +
        sel('font', 'Font', opt(FONTS, e.font || 'b13')) +
        (e.font === 'px' ? sel('alt', 'When the pixel font lacks a letter', opt(fontsOr('(Regular)'), e.alt || '')) +
          chk('wide', 'That font too when the line is too wide (else it is cut)', 'alt') : '') +
        sel('align', 'Align', opt([['l', 'Left'], ['c', 'Centre'], ['r', 'Right']], e.align || 'l')) + sel('color', 'Colour', roles(e.color, 'text')) +
        chk('wrap', 'Two lines when long', '2') +
        (e.wrap === '2' ? `<div style="display:flex;gap:8px;flex-wrap:wrap">${num('up', 'First line up by')}${num('pitch', 'Line pitch (0: the font’s)')}${num('grow', 'Later ones down by')}</div>` : '') +
        chk('flow', 'Moves down when a two-line text wraps') + chk('caps', 'In capitals');
    } else if (k === 'bar' && e.barkind === 'spectrum') {
      own = `<div class="faint" style="font-size:12px">The Spectrum’s 24 bars, a bar every width / 24 px.</div>` +
        sel('style', 'Style', opt([['', 'Bars and peaks'], ['steps', 'LCD segments']], e.style || '')) +
        sel('color', 'Bars', roles(e.color, 'accent')) + sel('track', 'Peaks', roles(e.track, 'text')) +
        (e.style === 'steps' ? sel('off', 'Unlit segments', roles(e.off, 'text_off')) : '') + sel('back', 'Background', roles(e.back, 'background'));
    } else if (k === 'bar' && e.barkind === 'eq') {
      own = `<div class="faint" style="font-size:12px">The ten bands, one every width / 10 px; 0 dB at its middle.</div>` +
        sel('style', 'Style', opt([['', 'Track and fill'], ['steps', 'LCD segments']], e.style || '')) +
        num('labels', 'Labels’ baseline (170: none)') + sel('font', 'Labels’ font', opt(FONTS, e.font || 'b13')) +
        sel('color', e.style === 'steps' ? 'Lit' : 'Fill', roles(e.color, e.style === 'steps' ? 'text' : 'bar_fill')) +
        sel('track', e.style === 'steps' ? 'Unlit' : 'Track', roles(e.track, e.style === 'steps' ? 'text_off' : 'bar_track'));
    } else if (k === 'bar') {
      own = sel('style', 'Style', opt([['', 'Track and fill'], ['outline', 'Outlined'], ['steps', 'A box a step']], e.style || '')) +
        (e.style === 'steps' ? '' : chk('ticks', 'A tick a step under it')) +
        sel('color', 'Fill', roles(e.color, 'bar_fill')) + (e.style === 'steps' ? '' : sel('track', e.style === 'outline' ? 'Outline' : 'Track', roles(e.track, e.style === 'outline' ? 'text' : 'bar_track')));
    } else if (k === 'icon') {
      own = iconCtl(L.screen === 'question' ? 'The question’s (a warning or a tick)' : '');
    } else {
      own = sel('color', 'Colour', roles(e.color, 'divider')) +
        (k === 'box' ? dotsCtl() + sel('field', 'Only while it has words', opt([['', '(always)'], ...words], e.field || '')) +
          (e.field ? num('at', 'Its line (at=)') : '') + chk('stretch', 'Taller when a two-line text wraps') : '');
    }
    props = `<div style="display:flex;justify-content:space-between;align-items:center"><b style="text-transform:capitalize">${esc(k)}</b>
        <span style="display:flex;gap:6px">
          <button type="button" class="btn small" data-ly-act="back" title="Draw it under the others">Back</button>
          <button type="button" class="btn small" data-ly-act="front" title="Draw it over the others">Front</button>
          <button type="button" class="btn small danger" data-ly-act="del">Remove</button></span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${place}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;flex-direction:column">${own}</div>`;
  } else if (e && L.screen === 'list') {
    const k = e.kind;
    const place = k === 'scroll' ? num('x', 'X') : k === 'mark' || k === 'chev' ? num('x', 'X') + num('y', k === 'chev' && e.style === 'text' ? 'Y (baseline)' : 'Y')
      : k === 'label' || k === 'value' ? num('x', 'X') + num('y', 'Y (baseline)') + num('w', 'Width')
        : num('x', 'X') + num('y', 'Y') + num('w', 'Width') + num('h', 'Height');
    let own = '';
    const onCtl = () => sel('on', 'Colour on the cursor’s row', roles(e.on, 'sel_text'));
    if (k === 'select') own = sel('color', 'Colour', roles(e.color, 'sel_bg')) + chk('style', 'Only its outline (a 1 px frame)', 'outline');
    else if (k === 'box' || k === 'frame') own = sel('color', 'Colour', roles(e.color, 'divider'));
    else if (k === 'mark') {
      own = `<div class="faint" style="font-size:12px">The row’s icon, the playing speaker, a radio mark, or a track’s number (in its own box):</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">${num('numx', 'Number X')}${num('numw', 'Number width')}${num('numy', 'Number Y (baseline)')}</div>` +
        sel('numfont', 'Number font', opt(FONTS, e.numfont || 'b13')) + chk('icons', 'No section icons (only the marks)', '0') +
        sel('color', 'Colour', roles(e.color, 'text_dim')) + sel('on', 'Colour when on or playing', roles(e.on, 'accent'));
    } else if (k === 'label') {
      own = sel('font', 'Font', opt(FONTS, e.font || 'b13')) + sel('bold', 'Font of a bold row', opt(fontsOr('(the same)'), e.bold || '')) +
        num('after', 'Indent after a mark') + sel('color', 'Colour', roles(e.color, 'text')) + onCtl();
    } else if (k === 'value') {
      own = sel('font', 'Font', opt(FONTS, e.font || 'b13')) + `<div style="display:flex;gap:8px;flex-wrap:wrap">${num('gap', 'Room before it')}${num('max', 'Widest (0: any)')}</div>` +
        sel('color', 'Colour', roles(e.color, 'value')) + onCtl();
    } else if (k === 'chev') {
      own = sel('style', 'Style', opt([['', 'Arrow icon'], ['text', 'A “>” in a font']], e.style || '')) +
        (e.style === 'text' ? sel('font', 'Font', opt(FONTS, e.font || 'b13')) : '') +
        num('take', 'Room it takes from the right') + sel('color', 'Colour', roles(e.color, 'text_dim')) + onCtl();
    } else if (k === 'scroll') {
      own = sel('style', 'Style', opt([['', 'A line'], ['outline', 'Outlined']], e.style || '')) +
        sel('color', 'Thumb', roles(e.color, e.style === 'outline' ? 'text' : 'scroll')) +
        sel('track', e.style === 'outline' ? 'Outline' : 'Track', roles(e.track, e.style === 'outline' ? 'text' : 'divider'));
    }
    props = `<div style="display:flex;justify-content:space-between;align-items:center"><b style="text-transform:capitalize">${esc(ROW_KIND_NAMES[k] || k)}</b>
        <span style="display:flex;gap:6px">
          <button type="button" class="btn small" data-ly-act="back" title="Draw it under the others">Back</button>
          <button type="button" class="btn small" data-ly-act="front" title="Draw it over the others">Front</button>
          <button type="button" class="btn small danger" data-ly-act="del">Remove</button></span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${place}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;flex-direction:column">${own}</div>`;
  } else if (e) {
    const place = e.kind === 'badge' ? num('x', 'X (−1: after the badge before)') + num('y', 'Y')
      : e.kind === 'icon' ? num('x', 'X') + num('y', 'Y')
        : num('x', 'X') + num('y', e.kind === 'text' ? 'Y (baseline)' : 'Y') + num('w', e.kind === 'cover' ? 'Size' : 'Width') +
          (e.kind === 'text' || e.kind === 'cover' ? '' : num('h', 'Height'));
    let own = '';
    if (e.kind === 'icon') {
      own = iconCtl('');
    } else if (e.kind === 'text' && e.seg) {
      const words = e.text !== undefined && e.text !== '';
      own = sel('field', 'Shows', opt(FIELDS, words ? '' : e.field)) + segCtl() + sel('color', 'Colour', roles(e.color, 'text')) +
        chk('flow', 'Moves down when a two-line text above wraps');
    } else if (e.kind === 'text') {
      const words = e.text !== undefined && e.text !== '';
      own = sel('field', 'Shows', opt(FIELDS, words ? '' : e.field)) + segCtl() +
        (words || e.field === '' ? `<label style="display:flex;flex-direction:column;gap:2px;font-size:12px">Words
          <input class="input" data-ly-words value="${esc(e.text ?? '')}" maxlength="40"></label>` : '') +
        sel('font', 'Font', opt(FONTS, e.font || 'b13')) +
        sel('align', 'Align', opt([['l', 'Left'], ['c', 'Centre'], ['r', 'Right']], e.align || 'l')) +
        sel('color', 'Colour', roles(e.color, 'text')) +
        chk('wrap', 'Two lines when long', '2') + chk('flow', 'Moves down when a two-line text above wraps') +
        (e.wrap === '2' ? num('up', 'First line up by') + num('grow', 'Later ones down by') : '') +
        (e.font === 'px' ? chk('alt', 'Large font when the pixel font lacks a letter', 't17') : '');
    } else if (e.kind === 'cover') {
      own = chk('tint', 'In the theme’s two colours (Retro)') + chk('pause', 'Paused mark on its corner') +
        sel('noart', 'No picture', opt([['hue', 'The album’s colour'], ['solid', 'A block of its colour']], e.noart || 'hue')) +
        sel('color', 'Its colour (no picture)', roles(e.color, 'text'));
    } else if (e.kind === 'box' || e.kind === 'frame') {
      own = sel('color', 'Colour', roles(e.color, 'text')) + (e.kind === 'box' ? dotsCtl() : '');
    } else if (e.kind === 'bar') {
      own = sel('barkind', 'Shows', opt([['progress', 'Progress'], ['volume', 'Volume']], e.barkind || 'progress')) +
        sel('style', 'Style', opt([['line', 'Track and fill'], ['outline', 'Outlined'], ['steps', 'Cells (6 px, 2 apart)']], e.style || 'line')) +
        sel('color', 'Fill', roles(e.color, 'bar_fill')) + sel('track', e.style === 'outline' ? 'Outline' : e.style === 'steps' ? 'Unlit cells' : 'Track',
          roles(e.track, e.style === 'outline' ? 'text' : e.style === 'steps' ? 'surface' : 'bar_track'));
    } else if (e.kind === 'badge') {
      own = sel('field', 'Shows', opt([['codec', 'Format (FLAC)'], ['format', 'Bits/rate (24/96)']], e.field || 'codec')) +
        sel('style', 'Style', opt([['fill', 'Filled'], ['outline', 'Outlined']], e.style || 'fill')) +
        chk('hires', 'Hi-res colour for hi-res tracks') + sel('color', 'Colour', roles(e.color, 'badge_bg'));
    }
    props = `<div style="display:flex;justify-content:space-between;align-items:center"><b style="text-transform:capitalize">${esc(e.kind)}</b>
        <span style="display:flex;gap:6px">
          <button type="button" class="btn small" data-ly-act="back" title="Draw it under the others">Back</button>
          <button type="button" class="btn small" data-ly-act="front" title="Draw it over the others">Front</button>
          <button type="button" class="btn small danger" data-ly-act="del">Remove</button></span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${place}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;flex-direction:column">${own}</div>`;
  }
  return props;
}

// under the screen: the Add buttons and the notes for the screen shown
function layoutUnder() {
  const L = layEd;
  return `
        ${L.screen === 'np' ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <span class="faint" style="font-size:13px">Add:</span>
          ${LAYOUT_KINDS.map((k) => `<button type="button" class="btn small" data-ly-add="${k}" style="text-transform:capitalize">${k === 'bar' ? 'Progress bar' : k}</button>`).join('')}
          <span class="faint" style="font-size:12px;margin-left:auto">${L.els.length} of ${LAYOUT_MAX}</span>
        </div>
        <div class="faint" style="font-size:12px">From y ${BAND_Y} down is the band: a VOL press or a held skip shows the volume or seek bar there
          for a moment, over what starts there (a panel reaching into it stays, under the bar).</div>` : L.screen === 'list' ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <span class="faint" style="font-size:13px">Add:</span>
          ${ROW_KINDS.filter((k) => ['box', 'frame'].includes(k) || !L.list.els.some((x) => x.kind === k)).map((k) => `<button type="button" class="btn small" data-ly-add="${k}">${ROW_KIND_NAMES[k]}</button>`).join('')}
          <span class="faint" style="font-size:12px;margin-left:auto">${L.list.els.length} of ${LROW_MAX}</span>
        </div>
        <label style="display:flex;gap:8px;align-items:center;font-size:13px">Row height
          <input class="input" type="number" id="ly-row" min="${ROW_MIN}" max="${ROW_MAXH}" value="${L.list.row}" style="width:70px">
          <span class="faint">${listRows(L.header, L.list.row)} rows on the screen</span></label>
        <div class="faint" style="font-size:12px">Every list uses these rows: Home, Library, Folders, Settings, options and pickers. The sample shows a cursor row, the playing song, a track number, radio marks, a bold row and an off row.</div>` : isOther(L.screen) ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <span class="faint" style="font-size:13px">Add:</span>
          ${SCREEN_KINDS.map((k) => `<button type="button" class="btn small" data-ly-add="${k}" style="text-transform:capitalize">${k === 'bar' ? (L.screen === 'slider' ? 'Level bar' : 'Bar') : k}</button>`).join('')}
          <span class="faint" style="font-size:12px;margin-left:auto">${layCur().els.length} of ${LSCR_MAX}</span>
        </div>
        ${L.screen === 'info' ? `<label style="display:flex;gap:8px;align-items:center;font-size:13px">Line pitch
          <input class="input" type="number" id="ly-pitch" min="10" max="60" value="${L.info.row}" style="width:70px">
          <span class="faint">8 lines a page; place the first line, the rest follow</span></label>` : ''}
        <div class="faint" style="font-size:12px">${L.screen === 'question' ? 'Questions: Restore defaults, the power menu, the cable question, deleting a playlist. Their choices below are list rows. The question’s icon and its “tone” colour: the warning colour for a warning, else the accent (tone: the text colour then).'
    : L.screen === 'slider' ? 'Sliders: Brightness, Screen off after and the other number settings. The level bar shows the value from lowest to highest.'
      : ({ info: 'Info pages: About, track info, storage. “tone”: the value’s colour, the warning colour when something is off.',
        lyrics: 'Now Playing’s Lyrics view (BACK from the cover). A lyric line’s “at”: 0 the line now, −1 the one before, 1, 2 the ones after. A two-line line moves the flow=1 ones down; a box with “stretch” grows with it. In the pixel font: “-” between title and artist, “...” for a gap, “No lyrics”.',
        next: 'Now Playing’s Up Next view. A song to come’s “at”: 0 the next. Words of your own for headings; “In capitals” for SHUFFLE.',
        spectrum: 'Now Playing’s Spectrum view: its bar of kind “spectrum” draws the 24 bars; words and boxes around it are yours.',
        eq: 'Settings › Playback › EQ › Custom: its bar of kind “eq” draws the ten bands and their labels.',
        rename: 'The name entry (Rename playlist): the name so far, the letters (at=: from the chosen one), the keys’ hint.' })[L.screen] || ''}</div>` : `
        <div class="faint" style="font-size:12px">The header’s parts sit from the right edge in their order; the title takes what is left. The preview shows a list’s header; Now Playing’s is on the Now Playing screen.</div>`}
  `;
}

// ----- Look: Retro's themes: three colours (glass, ink, highlight), GILB/THEMES/RETRO/ -----

export { themeEd, layEd, layoutParts, layoutProps, layoutUnder, wireLayout, layCur, isOther, layFile,
  pictureBlock, setupPicture, SIMPLE, pick4, ROW_KIND_NAMES };


// The screen and the panel's controls: select, drag to move, the corner to resize, arrows to nudge; Add,
// Back/Front/Remove, the screen chips, row height, line pitch, the header's parts, the element's settings.
function wireLayout(cv, draw, status) {
  const L = layEd;
  const $ = (id) => document.getElementById(id);
  const at = (ev) => {
    const r = cv.getBoundingClientRect();
    return [(ev.clientX - r.left) * 320 / r.width, (ev.clientY - r.top) * 170 / r.height];
  };
  let drag = null;
  cv.addEventListener('pointerdown', (ev) => {
    if (L.screen === 'header') return;
    const [x, y] = at(ev), C = layCur();
    const h = hitTest(C.els, x, y - C.off, C.row);
    const was = L.sel;
    L.sel = h.i;
    if (h.i >= 0) {
      const e = C.els[h.i];
      drag = { x, y, ex: e.x, ey: e.y, ew: e.w, eh: e.h, handle: h.handle };
      cv.setPointerCapture(ev.pointerId);
    }
    cv.focus();
    if (was !== L.sel) render(); else draw();
  });
  cv.addEventListener('pointermove', (ev) => {
    if (!drag || L.sel < 0) return;
    const [x, y] = at(ev), e = layCur().els[L.sel], dx = Math.round(x - drag.x), dy = Math.round(y - drag.y);
    if (!e) return;
    if (drag.handle) {
      e.w = Math.max(4, drag.ew + dx);
      if (e.kind === 'cover') e.h = e.w;
      else if (!['text', 'label', 'value'].includes(e.kind)) e.h = Math.max(1, drag.eh + dy);
    } else {
      e.x = Math.max(e.kind === 'badge' && drag.ex < 0 ? -1 : 0, Math.min(319, drag.ex + dx));
      if (e.kind !== 'scroll') e.y = Math.max(0, Math.min(169, drag.ey + dy));
    }
    draw();
  });
  cv.addEventListener('pointerup', () => { if (drag) { drag = null; render(); } });
  cv.addEventListener('keydown', (ev) => {
    const els = layCur().els, e = els[L.sel];
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (!e) return;
    if (d) {
      ev.preventDefault();
      const k = ev.shiftKey ? 5 : 1;
      e.x += d[0] * k;
      if (e.kind !== 'scroll') e.y += d[1] * k;
      draw();
    } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
      ev.preventDefault();
      els.splice(L.sel, 1);
      L.sel = -1;
      render();
    }
  });
  cv.addEventListener('blur', () => { if (L.sel >= 0) render(); });   // (the nudged numbers into the panel)

  for (const b of document.querySelectorAll('[data-ly-add]')) {
    b.addEventListener('click', () => {
      const els = layCur().els, max = L.screen === 'list' ? LROW_MAX : isOther(L.screen) ? LSCR_MAX : LAYOUT_MAX;
      if (els.length >= max) return status(`The player draws up to ${max} elements here.`);
      els.push(L.screen === 'list' ? newRowElement(b.dataset.lyAdd) : isOther(L.screen) ? newScreenElement(b.dataset.lyAdd, L.screen)
        : newElement(b.dataset.lyAdd));
      L.sel = els.length - 1;
      render();
    });
  }
  for (const b of document.querySelectorAll('[data-ly-act]')) {
    b.addEventListener('click', () => {
      const els = layCur().els, i = L.sel, a = b.dataset.lyAct;
      if (i < 0) return;
      if (a === 'del') { els.splice(i, 1); L.sel = -1; }
      else if (a === 'front' && i < els.length - 1) { els.push(els.splice(i, 1)[0]); L.sel = els.length - 1; }
      else if (a === 'back' && i > 0) { els.unshift(els.splice(i, 1)[0]); L.sel = 0; }
      render();
    });
  }
  for (const b of document.querySelectorAll('[data-ly-screen]')) {
    b.addEventListener('click', () => { L.screen = b.dataset.lyScreen; L.sel = -1; render(); });
  }
  $('ly-pitch')?.addEventListener('change', (ev) => {
    const v = parseInt(ev.target.value, 10);
    if (!Number.isNaN(v)) L.info.row = Math.max(10, Math.min(60, v));
    render();
  });
  $('ly-row')?.addEventListener('change', (ev) => {
    const v = parseInt(ev.target.value, 10);
    if (Number.isNaN(v)) return render();
    const was = L.list.row;
    L.list.row = Math.max(ROW_MIN, Math.min(ROW_MAXH, v));
    for (const x of L.list.els) if (x.kind === 'select' && x.y === 0 && x.h === was) x.h = L.list.row;   // (the cursor: the row's height)
    render();
  });
  // the header's parts
  const H = L.header;
  for (const c of document.querySelectorAll('[data-lh-show]')) {
    c.addEventListener('change', () => {
      const p = c.dataset.lhShow, i = H.findIndex((x) => x.part === p);
      if (c.checked && i < 0) {
        const ti = H.findIndex((x) => x.kind === 'title');
        const part = { kind: 'part', part: p, gap: '8' };
        if (['percent', 'clock'].includes(p)) Object.assign(part, { font: 's8', y: '13' });
        else if (['volume', 'play'].includes(p)) Object.assign(part, { font: 'b13', y: '14' });
        H.splice(ti < 0 ? H.length : ti, 0, part);
      } else if (!c.checked && i >= 0) H.splice(i, 1);
      render();
    });
  }
  for (const b of document.querySelectorAll('[data-lh-move]')) {
    b.addEventListener('click', () => {
      const [i, d] = b.dataset.lhMove.split(':').map(Number);
      let j = i + d;
      while (j >= 0 && j < H.length && H[j].kind !== 'part') j += d;
      if (j < 0 || j >= H.length) return;
      [H[i], H[j]] = [H[j], H[i]];
      render();
    });
  }
  for (const inp of document.querySelectorAll('[data-lh]')) {
    inp.addEventListener('change', () => {
      const [i, k] = inp.dataset.lh.split(':');
      const el = H[+i];
      if (!el) return;
      if (inp.value === '') delete el[k];
      else el[k] = (el.kind === 'box' || el.kind === 'frame') && 'xywh'.includes(k) ? parseInt(inp.value, 10) || 0 : inp.value;
      render();
    });
  }
  $('ly-hdr-h')?.addEventListener('change', (ev) => {   // the header's height: a `height` line, none at 20
    const v = Math.max(HDR_MIN, Math.min(HDR_MAXH, parseInt(ev.target.value, 10) || HDR_MIN)), i = H.findIndex((x) => x.kind === 'height');
    if (i >= 0) H.splice(i, 1);
    if (v !== HDR_MIN) H.unshift({ kind: 'height', h: v });
    render();
  });
  for (const b of document.querySelectorAll('[data-lh-add]')) {
    b.addEventListener('click', () => {
      if (H.filter((x) => x.kind !== 'height').length >= LHDR_MAX) return status(`The player draws up to ${LHDR_MAX} things in the header.`);
      const box = b.dataset.lhAdd === 'box', at = H.findIndex((x) => x.kind === 'part' || x.kind === 'title');
      H.splice(at < 0 ? H.length : at, 0, box ? { kind: 'box', x: 0, y: 0, w: 26, h: hdrH(H), color: 'surface' }
        : { kind: 'frame', x: 0, y: 0, w: 320, h: 170, color: 'text' });
      render();
    });
  }
  for (const b of document.querySelectorAll('[data-lh-del]')) b.addEventListener('click', () => { H.splice(+b.dataset.lhDel, 1); render(); });
  for (const c of document.querySelectorAll('[data-lh-dots]')) {
    c.addEventListener('change', () => { const el = H[+c.dataset.lhDots]; if (c.checked) el.style = 'dots'; else delete el.style; render(); });
  }
  document.querySelector('[data-lh-toast]')?.addEventListener('change', (ev) => {
    const el = H[+ev.target.dataset.lhToast], v = ev.target.value;
    if (v === 'dialog') el.toast = 'dialog';
    else if (v === 'cell') el.toast = String(hdrH(H));
    else delete el.toast;
    render();
  });
  document.querySelector('[data-lh-np]')?.addEventListener('change', (ev) => {
    const el = H[+ev.target.dataset.lhNp];
    if (ev.target.checked) el.np = 'volume'; else delete el.np;
    render();
  });
  const e = layCur().els[L.sel];
  for (const inp of document.querySelectorAll('[data-ly-num]')) {
    inp.addEventListener('input', () => {
      const v = parseInt(inp.value, 10);
      if (!Number.isNaN(v)) { e[inp.dataset.lyNum] = v; if (e.kind === 'cover' && inp.dataset.lyNum === 'w') e.h = v; draw(); }
    });
  }
  for (const s of document.querySelectorAll('[data-ly-opt]')) {
    s.addEventListener('change', () => {
      const k = s.dataset.lyOpt;
      if (k === 'field' && e.kind === 'text') {
        if (s.value === '') { e.text = e.text || 'My words'; delete e.field; }
        else { e.field = s.value; delete e.text; }
      } else if (s.value === '') delete e[k];
      else e[k] = s.value;
      render();
    });
  }
  for (const c of document.querySelectorAll('[data-ly-chk]')) {
    c.addEventListener('change', () => {
      const k = c.dataset.lyChk;
      if (c.checked) e[k] = c.dataset.on;
      else delete e[k];
      if (k === 'wrap' && c.checked && e.up === undefined) { e.up = 6; e.grow = 12; }
      render();
    });
  }
  document.querySelector('[data-ly-words]')?.addEventListener('input', (ev) => { e.text = ev.target.value; draw(); });
  document.querySelector('[data-ly-seg]')?.addEventListener('input', (ev) => {
    if (/^\d+x\d+(x\d+)?$/.test(ev.target.value.trim())) { e.seg = ev.target.value.trim(); draw(); }
  });
}