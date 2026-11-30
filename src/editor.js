// The theme, Retro theme and layout editors: moved from Echo Library's src/main.js (its last commit
// with them: AlanRSV/musicorganizer 233135a), unchanged but for the Retro theme's other keys
// (r.extra: a file's colours beyond glass, ink and highlight, which the player applies on top).
import { state, esc, render, needWrite } from './app.js';
import { getDir, writeFileData } from './player.js';
import { TOKENS, BUILTINS, THEME_DIR, derive, nameProblem, cleanName, fileNameOf, themeFileText, parseThemeFile,
  readability, shown, RETRO_DIR, RETRO_KEYS, RETRO_BUILTINS, RETRO_FILES_MAX, retroDerive, retroNameProblem,
  retroFileText, parseRetroFile, retroReadability, pictureColours, themesFromPicture } from './themes.js';
import { SCREENS, RETRO_SCREENS, PREVIEW_W, PREVIEW_H, drawPreview } from './themepreview.js';
import { LAYOUT_DIR, LAYOUT_MAX, LAYOUT_FILES, BAND_Y, KINDS as LAYOUT_KINDS, FIELDS, FONTS, ROLES, BUILTIN_LAYOUTS,
  fullLayout, layoutFileText, newElement, drawLayout, hitTest, drawList, ROW_KINDS, LROW_MAX, LIST_Y, LIST_H, ROW_MIN,
  ROW_MAXH, PARTS, newRowElement, SCREENS as LAY_SCREENS, SCREEN_KINDS, LSCR_MAX, drawScreen, newScreenElement } from './layouts.js';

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
const PLAYER_FILE_THEMES = 11;   // THEME_MAX (16) less the five built-ins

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

// The Look switch at the top of the page: Modern and Retro keep separate themes on the player.
function themeLookChips() {
  const t = themeEd;
  return `<div class="chips" style="margin-top:8px" role="group" aria-label="Which look">
    <button type="button" class="chip" data-th-look="modern" aria-pressed="${t.look === 'modern'}">Modern</button>
    <button type="button" class="chip" data-th-look="retro" aria-pressed="${t.look === 'retro'}">Retro</button>
    <button type="button" class="chip" data-th-look="layout" aria-pressed="${t.look === 'layout'}">Layouts</button></div>`;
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
    next: f.next, spectrum: f.spectrum, eq: f.eq, rename: f.rename };
}
const isOther = (s) => LAY_SCREENS.some(([id]) => id === s);   // question, slider, info
// the elements the screen's canvas edits, and where their y counts from
const layCur = () => (layEd.screen === 'list' ? { els: layEd.list.els, off: LIST_Y, row: layEd.list.row }
  : layEd.screen === 'np' ? { els: layEd.els, off: 0, row: 0 }
    : layEd.screen === 'info' ? { els: layEd.info.els, off: 0, row: 0 }
      : isOther(layEd.screen) ? { els: layEd[layEd.screen], off: 0, row: 0 } : { els: [], off: 0, row: 0 });
const layFile = () => ({ np: layEd.els, list: layEd.list, header: layEd.header, question: layEd.question, slider: layEd.slider, info: layEd.info,
  lyrics: layEd.lyrics, next: layEd.next, spectrum: layEd.spectrum, eq: layEd.eq, rename: layEd.rename });

function layColors() {
  const [k, n] = [layEd.colors.slice(0, 1), layEd.colors.slice(2)];
  const c = k === 'r' ? retroDerive(RETRO_BUILTINS.find((b) => b.name === n) || RETRO_BUILTINS[0])
    : (BUILTINS.find((b) => b.name === n) || BUILTINS[0]).colors;
  return Object.fromEntries(Object.entries(c).map(([key, v]) => [key, shown(v)]));
}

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
  return `<b>Header</b>
    <div class="faint" style="font-size:12px">From the right edge, in this order. Gap: the room to its right.</div>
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
    </div>` : ''}`;
}

function renderLayouts() {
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
  if (L.screen === 'header') {
    props = renderHeaderParts();
  } else if (e && isOther(L.screen)) {
    const k = e.kind, words = (LAY_SCREENS.find(([id]) => id === L.screen) || LAY_SCREENS[0])[2];
    const place = k === 'icon' ? num('x', 'X') + num('y', 'Y')
      : k === 'text' ? num('x', 'X') + num('y', 'Y (baseline)') + num('w', 'Width') : num('x', 'X') + num('y', 'Y') + num('w', 'Width') + num('h', 'Height');
    let own = '';
    const ownWords = e.text !== undefined && e.text !== '';
    if (k === 'text') {
      own = sel('field', 'Shows', opt([...words, ['', 'Words of my own']], ownWords ? '' : e.field)) +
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
      own = sel('color', 'Colour', roles(e.color, 'the question’s'));
    } else {
      own = sel('color', 'Colour', roles(e.color, 'divider')) +
        (k === 'box' ? sel('field', 'Only while it has words', opt([['', '(always)'], ...words], e.field || '')) +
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
    if (k === 'select') own = sel('color', 'Colour', roles(e.color, 'sel_bg'));
    else if (k === 'box' || k === 'frame') own = sel('color', 'Colour', roles(e.color, 'divider'));
    else if (k === 'mark') {
      own = `<div class="faint" style="font-size:12px">The row’s icon, the playing speaker, a radio mark, or a track’s number (in its own box):</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">${num('numx', 'Number X')}${num('numw', 'Number width')}${num('numy', 'Number Y (baseline)')}</div>` +
        sel('numfont', 'Number font', opt(FONTS, e.numfont || 'b13')) + chk('icons', 'No section icons (only the marks)', '0') +
        sel('color', 'Colour', roles(e.color, 'text_dim')) + sel('on', 'Colour when on or playing', roles(e.on, 'accent'));
    } else if (k === 'label') {
      own = sel('font', 'Font', opt(FONTS, e.font || 'b13')) + sel('bold', 'Font of a bold row', opt(fontsOr('(the same)'), e.bold || '')) +
        num('after', 'Indent after a mark') + sel('color', 'Colour', roles(e.color, 'text'));
    } else if (k === 'value') {
      own = sel('font', 'Font', opt(FONTS, e.font || 'b13')) + `<div style="display:flex;gap:8px;flex-wrap:wrap">${num('gap', 'Room before it')}${num('max', 'Widest (0: any)')}</div>` +
        sel('color', 'Colour', roles(e.color, 'value'));
    } else if (k === 'chev') {
      own = sel('style', 'Style', opt([['', 'Arrow icon'], ['text', 'A “>” in a font']], e.style || '')) +
        (e.style === 'text' ? sel('font', 'Font', opt(FONTS, e.font || 'b13')) : '') +
        num('take', 'Room it takes from the right') + sel('color', 'Colour', roles(e.color, 'text_dim'));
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
      : num('x', 'X') + num('y', e.kind === 'text' ? 'Y (baseline)' : 'Y') + num('w', e.kind === 'cover' ? 'Size' : 'Width') +
        (e.kind === 'text' || e.kind === 'cover' ? '' : num('h', 'Height'));
    let own = '';
    if (e.kind === 'text') {
      const words = e.text !== undefined && e.text !== '';
      own = sel('field', 'Shows', opt(FIELDS, words ? '' : e.field)) +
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
      own = sel('color', 'Colour', roles(e.color, 'text'));
    } else if (e.kind === 'bar') {
      own = sel('barkind', 'Shows', opt([['progress', 'Progress'], ['volume', 'Volume']], e.barkind || 'progress')) +
        sel('style', 'Style', opt([['line', 'Track and fill'], ['outline', 'Outlined']], e.style || 'line')) +
        sel('color', 'Fill', roles(e.color, 'bar_fill')) + sel('track', e.style === 'outline' ? 'Outline' : 'Track', roles(e.track, e.style === 'outline' ? 'text' : 'bar_track'));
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
  return `
    <div class="head"><div><h1>Themes</h1>
      <div class="sub">Layouts move, resize and add to what GILB’s Now Playing, lists and header show; the theme still gives the colours.
        Saved as <span class="mono">${LAYOUT_DIR}/&lt;name&gt;.txt</span> on the player. More screens come later.</div>${themeLookChips()}</div></div>
    <div class="card" id="ly-ed" style="display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start">
      <div style="display:flex;flex-direction:column;gap:8px;flex:1 1 420px;min-width:0">
        <div class="chips" role="group" aria-label="Screen">
          ${[['np', 'Now Playing'], ['list', 'Lists'], ['header', 'Header'], ...LAY_SCREENS.map(([id, n]) => [id, n])].map(([v, n]) => `<button type="button" class="chip" data-ly-screen="${v}" aria-pressed="${L.screen === v}">${n}</button>`).join('')}</div>
        <canvas id="ly-cv" tabindex="0" width="${320 * 3}" height="${170 * 3}"
          style="width:${320 * 2}px;max-width:100%;border-radius:8px;background:#000;touch-action:none;cursor:${L.screen === 'header' ? 'default' : 'crosshair'};outline:none" aria-label="${L.screen === 'np' ? 'Now Playing' : 'A list'} in this layout"></canvas>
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
          <span class="faint">${Math.min(8, Math.floor(LIST_H / L.list.row))} rows on the screen</span></label>
        <div class="faint" style="font-size:12px">Every list uses these rows: Home, Library, Folders, Settings, options and pickers. The sample shows a cursor row, the playing song, a track number, radio marks, a bold row and an off row.</div>` : isOther(L.screen) ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <span class="faint" style="font-size:13px">Add:</span>
          ${SCREEN_KINDS.filter((k) => k !== 'icon' || L.screen === 'question').map((k) => `<button type="button" class="btn small" data-ly-add="${k}" style="text-transform:capitalize">${k === 'bar' ? (L.screen === 'slider' ? 'Level bar' : 'Bar') : k}</button>`).join('')}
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
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;flex:1 1 280px;min-width:260px">
        <label style="display:flex;flex-direction:column;gap:4px"><b>Name</b>
          <input class="input" id="ly-name" maxlength="40" value="${esc(L.name)}" autocomplete="off"></label>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <label style="display:flex;flex-direction:column;gap:4px;flex:1"><b>Start from</b>
            <select class="input" id="ly-from">
              <optgroup label="Built-in">${Object.keys(BUILTIN_LAYOUTS).map((n) => `<option value="b:${n}" ${L.from === 'b:' + n ? 'selected' : ''}>${n}</option>`).join('')}</optgroup>
              ${L.onPlayer.length ? `<optgroup label="On the player">${L.onPlayer.map((p) => `<option value="p:${esc(p.name)}" ${L.from === 'p:' + p.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>` : ''}
            </select></label>
          <label style="display:flex;flex-direction:column;gap:4px;flex:1"><b>Preview colours</b>
            <select class="input" id="ly-colors">
              <optgroup label="Modern">${BUILTINS.map((b) => `<option value="m:${b.name}" ${L.colors === 'm:' + b.name ? 'selected' : ''}>${b.name}</option>`).join('')}</optgroup>
              <optgroup label="Retro">${RETRO_BUILTINS.map((b) => `<option value="r:${b.name}" ${L.colors === 'r:' + b.name ? 'selected' : ''}>${b.name}</option>`).join('')}</optgroup>
            </select></label>
        </div>
        <div class="card" style="display:flex;flex-direction:column;gap:8px;padding:10px;margin:0">${props}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${canSave ? `<button type="button" class="btn primary" id="ly-save">Save to player</button>` : ''}
          <button type="button" class="btn ${canSave ? '' : 'primary'}" id="ly-download">Download the file</button>
          ${canSave && L.from.startsWith('p:') && L.onPlayer.some((p) => 'p:' + p.name === L.from) ? `<button type="button" class="btn danger" id="ly-delete">Delete it from the player</button>` : ''}
        </div>
        <div class="faint" id="ly-status" style="font-size:13px;min-height:1em">${esc(L.status)}</div>
      </div>
    </div>
    <div class="card" style="font-size:14px">
      <b>Using it on the player</b> (GILB)
      <ol style="margin:6px 0 0 18px;padding:0;display:flex;flex-direction:column;gap:4px">
        <li>${canSave ? '<b>Save to player</b>, then eject the player.' : `Download the file and copy it to <span class="mono">${LAYOUT_DIR}</span> on the player, then eject.`}</li>
        <li>On the player: <b>Settings › Display › Layout</b> and pick it. Modern and Retro each keep their own; the Look’s theme gives the colours.</li>
        <li>Changed a layout you use? Save it again, then <b>Settings › Display › Refresh themes</b>.</li>
      </ol>
      <div class="faint" style="font-size:13px;margin-top:6px">The player lists up to ${LAYOUT_FILES} layout files. A close sketch: the player draws in its own fonts.</div>
    </div>`;
}

function setupLayouts() {
  const cv = document.getElementById('ly-cv');
  if (!cv) return;
  const L = layEd;
  const $ = (id) => document.getElementById(id);
  const canSave = !!state.root && state.fw.id === 'rechord';
  const draw = () => (L.screen === 'np' ? drawLayout(cv, L.els, layColors(), L.sel, undefined, L.header)
    : isOther(L.screen) ? drawScreen(cv, L.screen, L[L.screen], L.header, L.list, layColors(), L.sel)
      : drawList(cv, L.list, L.header, layColors(), L.screen === 'list' ? L.sel : -1));
  const status = (s) => { L.status = s; $('ly-status').textContent = s; };
  draw();

  if (canSave && L.scannedFor !== state.root) {     // the player's layout files, once per player
    L.scannedFor = state.root;
    (async () => {
      const found = [];
      try {
        const d = await getDir(state.root, LAYOUT_DIR);
        for await (const [file, h] of d.entries()) {
          if (h.kind === 'file' && /\.txt$/i.test(file) && !file.startsWith('.')) found.push({ name: file.slice(0, -4), file });
        }
      } catch { /* no folder yet */ }
      found.sort((a, b) => a.name.localeCompare(b.name));
      L.onPlayer = found;
      if (found.length && document.getElementById('ly-ed')) render();
    })();
  }

  // the screen: select, drag to move, the corner to resize, arrows to nudge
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
      else el[k] = inp.value;
      render();
    });
  }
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

  $('ly-name').addEventListener('input', (ev) => { L.name = ev.target.value; });
  $('ly-colors').addEventListener('change', (ev) => { L.colors = ev.target.value; draw(); });
  $('ly-from').addEventListener('change', async (ev) => {
    const v = ev.target.value, name = v.slice(2);
    if (v.startsWith('b:')) {
      Object.assign(L, layoutParts(BUILTIN_LAYOUTS[name], name));
      if (name === 'Retro' && L.colors.startsWith('m:')) L.colors = 'r:LCD';
      if (name === 'Modern' && L.colors.startsWith('r:')) L.colors = 'm:Classic';
    } else {
      const p = L.onPlayer.find((x) => x.name === name);
      try {
        const f = await (await (await getDir(state.root, LAYOUT_DIR)).getFileHandle(p.file)).getFile();
        Object.assign(L, layoutParts(await f.text(), L.colors.startsWith('r:') ? 'Retro' : 'Modern'));
        L.name = name;
      } catch (err) {
        return status(`Couldn’t read ${p.file}: ${err.message}`);
      }
    }
    L.from = v;
    L.sel = -1;
    L.status = '';
    render();
  });
  const problem = () => (!cleanName(L.name) ? 'Give it a name (letters, digits, spaces, - and _).' : '');
  $('ly-download').addEventListener('click', () => {
    if (problem()) return status(problem());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([layoutFileText(cleanName(L.name), layFile())], { type: 'text/plain' }));
    a.download = fileNameOf(L.name);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status(`Downloaded ${fileNameOf(L.name)}. Copy it to ${LAYOUT_DIR} on the player.`);
  });
  $('ly-save')?.addEventListener('click', async () => {
    if (problem()) return status(problem());
    const name = cleanName(L.name);
    const existing = L.onPlayer.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (!existing && L.onPlayer.length >= LAYOUT_FILES &&
        !confirm(`The player lists ${LAYOUT_FILES} layout files and already has ${L.onPlayer.length}: this one may not show. Save anyway?`)) return;
    if (existing && L.from !== 'p:' + existing.name && !confirm(`“${existing.name}” is already on the player. Replace it?`)) return;
    if (!(await needWrite())) return;
    try {
      const d = await getDir(state.root, LAYOUT_DIR, true);
      if (existing && existing.file !== fileNameOf(name)) await d.removeEntry(existing.file);
      await writeFileData(await d.getFileHandle(fileNameOf(name), { create: true }), layoutFileText(name, layFile()));
    } catch (err) {
      return status(`Couldn’t save it: ${err.message}`);
    }
    L.from = 'p:' + name;
    L.name = name;
    L.scannedFor = null;
    L.status = `Saved as ${LAYOUT_DIR}/${fileNameOf(name)}. On the player: eject, then Settings › Display › Layout.`;
    render();
  });
  $('ly-delete')?.addEventListener('click', async () => {
    const p = L.onPlayer.find((x) => 'p:' + x.name === L.from);
    if (!p || !confirm(`Delete ${LAYOUT_DIR}/${p.file} from the player? A Look using it goes back to Built-in.`)) return;
    if (!(await needWrite())) return;
    try {
      await (await getDir(state.root, LAYOUT_DIR)).removeEntry(p.file);
    } catch (err) {
      return status(`Couldn’t delete it: ${err.message}`);
    }
    L.onPlayer = L.onPlayer.filter((x) => x !== p);
    L.from = 'b:Modern';
    L.status = `Deleted ${p.file}.`;
    render();
  });
}

function renderThemes() {
  if (themeEd.look === 'layout') return renderLayouts();
  if (themeEd.look === 'retro') return renderRetroThemes();
  const t = themeEd;
  const canSave = !!state.root && state.fw.id === 'rechord';
  const swatch = (attr, key, value, label, hint = '') => `
    <label style="display:flex;align-items:center;gap:10px;padding:4px 0" title="${esc(hint)}">
      <input type="color" ${attr}="${key}" value="${String(value).toLowerCase()}" style="width:40px;height:28px;padding:0;border:0;background:none;cursor:pointer">
      <span style="flex:1">${esc(label)}</span><span class="mono faint" style="font-size:12px" data-hex="${key}">${esc(String(value).toUpperCase())}</span>
    </label>`;
  const groups = [...new Set(TOKENS.map((x) => x.group))];
  const controls = t.mode === 'simple'
    ? `<div class="faint" style="font-size:13px">Pick four colours; the other 21 follow from them. Switch to <b>All colours</b> to fine-tune any of them.</div>
       ${SIMPLE.map(([k, label]) => swatch('data-th-base', k, t.base[k], label)).join('')}`
    : groups.map((g) => `<div style="margin-top:6px"><b style="font-size:13px">${esc(g)}</b>
        ${TOKENS.filter((x) => x.group === g).map((x) => swatch('data-th-key', x.key, t.colors[x.key], x.label, x.hint)).join('')}</div>`).join('');
  return `
    <div class="head"><div><h1>Themes</h1>
      <div class="sub">Make a colour theme for GILB and see it as the player will show it (its 16-bit colour).
        Saved as <span class="mono">${THEME_DIR}/&lt;name&gt;.txt</span> on the player. These are the Modern look’s themes;
        Retro has its own.</div>${themeLookChips()}</div></div>
    <div class="card" id="th-ed" style="display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start">
      <div style="display:flex;flex-direction:column;gap:12px;flex:1 1 340px;min-width:0">
        ${SCREENS.map(([id, label]) => `
          <div style="display:flex;flex-direction:column;gap:4px">
            <span class="faint" style="font-size:12px">${esc(label)}</span>
            <canvas data-th-screen="${id}" width="${PREVIEW_W * 2}" height="${PREVIEW_H * 2}"
              style="width:${PREVIEW_W * 1.5}px;max-width:100%;border-radius:8px;background:#000" aria-label="${esc(label)} in this theme"></canvas>
          </div>`).join('')}
        <span class="faint" style="font-size:12px">A close sketch of GILB's screens: the player's own font and icons differ a little.</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;flex:1 1 300px;min-width:260px">
        <label style="display:flex;flex-direction:column;gap:4px"><b>Name</b>
          <input class="input" id="th-name" maxlength="40" value="${esc(t.name)}" autocomplete="off"></label>
        <div class="faint" id="th-name-warn" style="font-size:13px;color:var(--warn, #c80)">${esc(nameProblem(t.name))}</div>
        <label style="display:flex;flex-direction:column;gap:4px"><b>Start from</b>
          <select class="input" id="th-from">
            <optgroup label="Built-in">${BUILTINS.map((b) => `<option value="b:${b.name}" ${t.from === b.name ? 'selected' : ''}>${b.name}</option>`).join('')}</optgroup>
            ${t.onPlayer.length ? `<optgroup label="On the player">${t.onPlayer.map((p) => `<option value="p:${esc(p.name)}" ${t.from === p.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>` : ''}
          </select></label>
        ${pictureBlock('th', 'modern')}
        <div class="chips">
          <button type="button" class="chip" data-th-mode="simple" aria-pressed="${t.mode === 'simple'}">Simple</button>
          <button type="button" class="chip" data-th-mode="all" aria-pressed="${t.mode === 'all'}">All colours</button>
        </div>
        <div style="max-height:520px;overflow:auto;padding-right:4px">${controls}</div>
        <div id="th-warn" style="font-size:13px"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${canSave ? `<button type="button" class="btn primary" id="th-save">Save to player</button>` : ''}
          <button type="button" class="btn ${canSave ? '' : 'primary'}" id="th-download">Download the file</button>
          ${canSave && t.onPlayer.some((p) => p.name === t.from) ? `<button type="button" class="btn danger" id="th-delete">Delete “${esc(t.from)}” from the player</button>` : ''}
        </div>
        <div class="faint" id="th-status" style="font-size:13px;min-height:1em">${esc(t.status)}</div>
      </div>
    </div>
    <div class="card" style="font-size:14px">
      <b>Using it on the player</b> (GILB)
      <ol style="margin:6px 0 0 18px;padding:0;display:flex;flex-direction:column;gap:4px">
        <li>${canSave ? '<b>Save to player</b>, then eject the player.' : `Download the file and copy it to <span class="mono">${THEME_DIR}</span> on the player (create the folder if needed), then eject.`}</li>
        <li>On the player: <b>Settings › Display › Refresh themes</b>.</li>
        <li>Then <b>Settings › Display › Theme</b>: your theme is listed after the built-ins. Moving the cursor previews it; PLAY picks it.</li>
      </ol>
      <div class="faint" style="font-size:13px;margin-top:6px">Edited a theme you already use? Save it again and press Refresh themes: the new colours show at once.
        The player lists up to ${PLAYER_FILE_THEMES} theme files.</div>
    </div>`;
}

// ----- Look: Retro's themes: three colours (glass, ink, highlight), GILB/THEMES/RETRO/ -----
const PLAYER_RETRO_ON = 'Settings › Display › Theme (with Look on Retro)';

function renderRetroThemes() {
  const r = themeEd.retro;
  const canSave = !!state.root && state.fw.id === 'rechord';
  const swatch = (k) => `
    <label style="display:flex;align-items:center;gap:10px;padding:4px 0" title="${esc(k.hint)}">
      <input type="color" data-rt-key="${k.key}" value="${String(r.c[k.key]).toLowerCase()}" style="width:40px;height:28px;padding:0;border:0;background:none;cursor:pointer">
      <span style="flex:1">${esc(k.label)} <span class="faint" style="font-size:12px">${esc(k.hint)}</span></span>
      <span class="mono faint" style="font-size:12px" data-rt-hex="${k.key}">${esc(String(r.c[k.key]).toUpperCase())}</span>
    </label>`;
  return `
    <div class="head"><div><h1>Themes</h1>
      <div class="sub">Colours for GILB’s Retro look, kept apart from the Modern themes: three colours, the player works out
        the rest (faint segments, Now Playing’s darker panel, dim text). Saved as
        <span class="mono">${RETRO_DIR}/&lt;name&gt;.txt</span> on the player.</div>${themeLookChips()}</div></div>
    <div class="card" id="rt-ed" style="display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start">
      <div style="display:flex;flex-direction:column;gap:12px;flex:1 1 340px;min-width:0">
        ${RETRO_SCREENS.map(([id, label]) => `
          <div style="display:flex;flex-direction:column;gap:4px">
            <span class="faint" style="font-size:12px">${esc(label)}</span>
            <canvas data-rt-screen="${id}" width="${PREVIEW_W * 2}" height="${PREVIEW_H * 2}"
              style="width:${PREVIEW_W * 1.5}px;max-width:100%;border-radius:8px;background:#000" aria-label="${esc(label)} in this theme"></canvas>
          </div>`).join('')}
        <span class="faint" style="font-size:12px">A close sketch: the player draws Retro in its own pixel font.</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;flex:1 1 300px;min-width:260px">
        <label style="display:flex;flex-direction:column;gap:4px"><b>Name</b>
          <input class="input" id="rt-name" maxlength="40" value="${esc(r.name)}" autocomplete="off"></label>
        <div class="faint" id="rt-name-warn" style="font-size:13px;color:var(--warn, #c80)">${esc(retroNameProblem(r.name))}</div>
        <label style="display:flex;flex-direction:column;gap:4px"><b>Start from</b>
          <select class="input" id="rt-from">
            <optgroup label="Built-in">${RETRO_BUILTINS.map((b) => `<option value="b:${b.name}" ${r.from === b.name ? 'selected' : ''}>${b.name}</option>`).join('')}</optgroup>
            ${r.onPlayer.length ? `<optgroup label="On the player">${r.onPlayer.map((p) => `<option value="p:${esc(p.name)}" ${r.from === p.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>` : ''}
          </select></label>
        ${pictureBlock('rt', 'retro')}
        <div>${RETRO_KEYS.map(swatch).join('')}</div>
        <div id="rt-warn" style="font-size:13px"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${canSave ? `<button type="button" class="btn primary" id="rt-save">Save to player</button>` : ''}
          <button type="button" class="btn ${canSave ? '' : 'primary'}" id="rt-download">Download the file</button>
          ${canSave && r.onPlayer.some((p) => p.name === r.from) ? `<button type="button" class="btn danger" id="rt-delete">Delete “${esc(r.from)}” from the player</button>` : ''}
        </div>
        <div class="faint" id="rt-status" style="font-size:13px;min-height:1em">${esc(r.status)}</div>
      </div>
    </div>
    <div class="card" style="font-size:14px">
      <b>Using it on the player</b> (GILB)
      <ol style="margin:6px 0 0 18px;padding:0;display:flex;flex-direction:column;gap:4px">
        <li>${canSave ? '<b>Save to player</b>, then eject the player.' : `Download the file and copy it to <span class="mono">${RETRO_DIR}</span> on the player (create the folders if needed), then eject.`}</li>
        <li>On the player, with <b>Settings › Display › Look</b> on Retro: <b>Refresh themes</b>.</li>
        <li>Then <b>${PLAYER_RETRO_ON}</b>: your theme is listed after LCD, Amber, Green LCD and Mono. Moving the cursor previews it; PLAY picks it.
          The Modern look keeps its own theme.</li>
      </ol>
      <div class="faint" style="font-size:13px;margin-top:6px">The player lists up to ${RETRO_FILES_MAX} Retro theme files.</div>
    </div>`;
}

function setupRetroThemes() {
  const ed = document.getElementById('rt-ed');
  if (!ed) return;
  const r = themeEd.retro;
  const $ = (id) => document.getElementById(id);
  const canSave = !!state.root && state.fw.id === 'rechord';
  const draw = () => {
    const colors = retroDerive(r.c, r.extra);
    for (const cv of ed.querySelectorAll('[data-rt-screen]')) drawPreview(cv, cv.dataset.rtScreen, colors);
    const bad = retroReadability(r.c, r.extra);
    $('rt-warn').innerHTML = bad.length
      ? `<b style="color:var(--warn, #c80)">May be hard to read:</b> ${bad.map((p) => `${esc(p.label)} (contrast ${p.ratio.toFixed(1)}, aim for ${p.want}+)`).join('; ')}.`
      : '<span style="color:var(--ok)">Everything reads clearly.</span>';
  };
  const status = (s) => { r.status = s; $('rt-status').textContent = s; };
  draw();
  setupPicture('rt', (s) => {
    r.c = { ...s.retro };
    r.extra = {};
    r.from = '';
    r.status = '';
    render();
  });

  if (canSave && r.scannedFor !== state.root) {     // the player's Retro theme files, once per player
    r.scannedFor = state.root;
    (async () => {
      const found = [];
      try {
        const d = await getDir(state.root, RETRO_DIR);
        for await (const [file, h] of d.entries()) {
          if (h.kind === 'file' && /\.txt$/i.test(file) && !file.startsWith('.')) found.push({ name: file.slice(0, -4), file });
        }
      } catch { /* no folder yet */ }
      found.sort((a, b) => a.name.localeCompare(b.name));
      r.onPlayer = found;
      if (found.length && document.getElementById('rt-ed')) render();
    })();
  }

  $('rt-name').addEventListener('input', (e) => {
    r.name = e.target.value;
    $('rt-name-warn').textContent = retroNameProblem(r.name) || (cleanName(r.name) !== r.name.trim() ? `Saved as “${cleanName(r.name)}”.` : '');
  });
  for (const inp of ed.querySelectorAll('[data-rt-key]')) {
    inp.addEventListener('input', () => {
      r.c[inp.dataset.rtKey] = inp.value.toUpperCase();
      ed.querySelector(`[data-rt-hex="${inp.dataset.rtKey}"]`).textContent = inp.value.toUpperCase();
      draw();
    });
  }
  $('rt-from').addEventListener('change', async (e) => {
    const [kind, name] = [e.target.value.slice(0, 1), e.target.value.slice(2)];
    if (kind === 'b') {
      const b = RETRO_BUILTINS.find((x) => x.name === name);
      r.c = { glass: b.glass, ink: b.ink, highlight: b.highlight };
      r.extra = {};
    } else {
      const p = r.onPlayer.find((x) => x.name === name);
      try {
        const f = await (await (await getDir(state.root, RETRO_DIR)).getFileHandle(p.file)).getFile();
        ({ colors: r.c, extra: r.extra } = parseRetroFile(await f.text()));
        r.name = name;
      } catch (err) {
        return status(`Couldn’t read ${p.file}: ${err.message}`);
      }
    }
    r.from = name;
    r.status = '';
    render();
  });
  $('rt-download').addEventListener('click', () => {
    const problem = retroNameProblem(r.name);
    if (problem) return status(problem);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([retroFileText(r.name, r.c, r.extra)], { type: 'text/plain' }));
    a.download = fileNameOf(r.name);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status(`Downloaded ${fileNameOf(r.name)}. Copy it to ${RETRO_DIR} on the player.`);
  });
  $('rt-save')?.addEventListener('click', async () => {
    const problem = retroNameProblem(r.name);
    if (problem) return status(problem);
    const name = cleanName(r.name);
    const existing = r.onPlayer.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (!existing && r.onPlayer.length >= RETRO_FILES_MAX &&
        !confirm(`The player lists ${RETRO_FILES_MAX} Retro theme files and already has ${r.onPlayer.length}: this one may not show. Save anyway?`)) return;
    if (existing && r.from !== existing.name && !confirm(`“${existing.name}” is already on the player. Replace it?`)) return;
    if (!(await needWrite())) return;
    try {
      const d = await getDir(state.root, RETRO_DIR, true);
      if (existing && existing.file !== fileNameOf(name)) await d.removeEntry(existing.file);   // (its case or extension)
      await writeFileData(await d.getFileHandle(fileNameOf(name), { create: true }), retroFileText(name, r.c, r.extra));
    } catch (err) {
      return status(`Couldn’t save it: ${err.message}`);
    }
    r.from = name;
    r.name = name;
    r.scannedFor = null;               // (list the folder again)
    r.status = `Saved as ${RETRO_DIR}/${fileNameOf(name)}. On the player: eject, then (Look on Retro) Settings › Display › Refresh themes.`;
    render();
  });
  $('rt-delete')?.addEventListener('click', async () => {
    const p = r.onPlayer.find((x) => x.name === r.from);
    if (!p || !confirm(`Delete ${RETRO_DIR}/${p.file} from the player? If it's the Retro theme in use, the player goes back to LCD at the next Refresh themes.`)) return;
    if (!(await needWrite())) return;
    try {
      await (await getDir(state.root, RETRO_DIR)).removeEntry(p.file);
    } catch (err) {
      return status(`Couldn’t delete it: ${err.message}`);
    }
    r.onPlayer = r.onPlayer.filter((x) => x !== p);
    r.from = 'LCD';
    r.status = `Deleted ${p.file}.`;
    render();
  });
}

function setupThemes() {
  for (const b of document.querySelectorAll('[data-th-look]')) {
    b.addEventListener('click', () => {
      themeEd.look = b.dataset.thLook;
      render();
    });
  }
  if (themeEd.look === 'layout') return setupLayouts();
  if (themeEd.look === 'retro') return setupRetroThemes();
  const ed = document.getElementById('th-ed');
  if (!ed) return;
  const t = themeEd;
  const $ = (id) => document.getElementById(id);
  const canSave = !!state.root && state.fw.id === 'rechord';
  const draw = () => {
    for (const cv of ed.querySelectorAll('[data-th-screen]')) drawPreview(cv, cv.dataset.thScreen, t.colors);
    const bad = readability(t.colors);
    $('th-warn').innerHTML = bad.length
      ? `<b style="color:var(--warn, #c80)">May be hard to read:</b> ${bad.map((p) => `${esc(p.label)} (contrast ${p.ratio.toFixed(1)}, aim for ${p.want}+)`).join('; ')}.`
      : '<span style="color:var(--ok)">Everything reads clearly.</span>';
  };
  const status = (s) => { t.status = s; $('th-status').textContent = s; };
  draw();
  setupPicture('th', (s) => {
    t.mode = 'simple';
    t.base = { ...s.modern };
    t.colors = derive(t.base);
    t.from = '';
    t.status = '';
    render();
  });

  if (canSave && t.scannedFor !== state.root) {     // the player's theme files, once per player
    t.scannedFor = state.root;
    (async () => {
      const found = [];
      try {
        const d = await getDir(state.root, THEME_DIR);
        for await (const [file, h] of d.entries()) {
          if (h.kind === 'file' && /\.txt$/i.test(file) && !file.startsWith('.')) found.push({ name: file.slice(0, -4), file });
        }
      } catch { /* no folder yet */ }
      found.sort((a, b) => a.name.localeCompare(b.name));
      t.onPlayer = found;
      if (found.length && document.getElementById('th-ed')) render();
    })();
  }

  $('th-name').addEventListener('input', (e) => {
    t.name = e.target.value;
    $('th-name-warn').textContent = nameProblem(t.name) || (cleanName(t.name) !== t.name.trim() ? `Saved as “${cleanName(t.name)}”.` : '');
  });
  for (const inp of ed.querySelectorAll('[data-th-base]')) {
    inp.addEventListener('input', () => {
      t.base[inp.dataset.thBase] = inp.value.toUpperCase();
      t.colors = derive(t.base);
      ed.querySelector(`[data-hex="${inp.dataset.thBase}"]`).textContent = inp.value.toUpperCase();
      draw();
    });
  }
  for (const inp of ed.querySelectorAll('[data-th-key]')) {
    inp.addEventListener('input', () => {
      t.colors[inp.dataset.thKey] = inp.value.toUpperCase();
      ed.querySelector(`[data-hex="${inp.dataset.thKey}"]`).textContent = inp.value.toUpperCase();
      draw();
    });
  }
  for (const b of ed.querySelectorAll('[data-th-mode]')) {
    b.addEventListener('click', () => {
      t.mode = b.dataset.thMode;
      if (t.mode === 'simple') t.base = pick4(t.colors);   // (the rest stays until a colour changes)
      render();
    });
  }
  $('th-from').addEventListener('change', async (e) => {
    const [kind, name] = [e.target.value.slice(0, 1), e.target.value.slice(2)];
    if (kind === 'b') {
      t.colors = { ...BUILTINS.find((b) => b.name === name).colors };
    } else {
      const p = t.onPlayer.find((x) => x.name === name);
      try {
        const f = await (await (await getDir(state.root, THEME_DIR)).getFileHandle(p.file)).getFile();
        t.colors = parseThemeFile(await f.text()).colors;
        t.name = name;
      } catch (err) {
        return status(`Couldn’t read ${p.file}: ${err.message}`);
      }
    }
    t.from = name;
    t.base = pick4(t.colors);
    t.status = '';
    render();
  });
  $('th-download').addEventListener('click', () => {
    const problem = nameProblem(t.name);
    if (problem) return status(problem);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([themeFileText(t.name, t.colors)], { type: 'text/plain' }));
    a.download = fileNameOf(t.name);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status(`Downloaded ${fileNameOf(t.name)}. Copy it to ${THEME_DIR} on the player.`);
  });
  $('th-save')?.addEventListener('click', async () => {
    const problem = nameProblem(t.name);
    if (problem) return status(problem);
    const name = cleanName(t.name);
    const existing = t.onPlayer.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (!existing && t.onPlayer.length >= PLAYER_FILE_THEMES &&
        !confirm(`The player lists ${PLAYER_FILE_THEMES} theme files and already has ${t.onPlayer.length}: this one may not show. Save anyway?`)) return;
    if (existing && t.from !== existing.name && !confirm(`“${existing.name}” is already on the player. Replace it?`)) return;
    if (!(await needWrite())) return;
    try {
      const d = await getDir(state.root, THEME_DIR, true);
      if (existing && existing.file !== fileNameOf(name)) await d.removeEntry(existing.file);   // (its case or extension)
      await writeFileData(await d.getFileHandle(fileNameOf(name), { create: true }), themeFileText(name, t.colors));
    } catch (err) {
      return status(`Couldn’t save it: ${err.message}`);
    }
    t.from = name;
    t.name = name;
    t.scannedFor = null;               // (list the folder again)
    t.status = `Saved as ${THEME_DIR}/${fileNameOf(name)}. On the player: eject, then Settings › Display › Refresh themes.`;
    render();
  });
  $('th-delete')?.addEventListener('click', async () => {
    const p = t.onPlayer.find((x) => x.name === t.from);
    if (!p || !confirm(`Delete ${THEME_DIR}/${p.file} from the player? If it's the theme in use, the player goes back to Classic at the next Refresh themes.`)) return;
    if (!(await needWrite())) return;
    try {
      await (await getDir(state.root, THEME_DIR)).removeEntry(p.file);
    } catch (err) {
      return status(`Couldn’t delete it: ${err.message}`);
    }
    t.onPlayer = t.onPlayer.filter((x) => x !== p);
    t.from = 'Pink';
    t.status = `Deleted ${p.file}.`;
    render();
  });
}

export { themeEd, renderThemes, setupThemes };
