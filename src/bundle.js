// The bundle editor (docs/PLAN.md 5.5, phase 3): a colour theme and the layout that goes with it, edited
// together with one live preview (the layout drawn in the theme's colours), saved as two files: the
// theme in its Look's folder, the layout in GILB/LAYOUTS, both <Name>.txt. The layout may be the Look's
// built-in one (no layout file). Save to player also selects the layout in GILB.CFG (safe today, 8.1);
// the theme is picked on the player (8.3) until the firmware rescans themes after USB (F2).
import { state, esc, render, needWrite } from './app.js';
import { getDir, writeFileData, listTxt, readTextFile, downloadText } from './player.js';
import { TOKENS, BUILTINS, derive, themeFileText, parseThemeFile, readability, shown, RETRO_KEYS, RETRO_BUILTINS,
  retroDerive, retroFileText, parseRetroFile, retroReadability } from './themes.js';
import { SCREENS, RETRO_SCREENS, PREVIEW_W, PREVIEW_H, drawPreview } from './themepreview.js';
import { LAYOUT_DIR, BUILTIN_LAYOUTS, layoutFileText, drawLayout, drawList, drawScreen, SCREENS as LAY_SCREENS } from './layouts.js';
import { themeEd, layEd, layoutParts, layoutProps, layoutUnder, wireLayout, isOther, layFile, pictureBlock, setupPicture,
  SIMPLE, pick4 } from './editor.js';
import { lintBundle } from './gallerylint.js';
import { installPlan, cfgEdit, CFG_FILE, themeDirOf, layoutKeyOf, downloadNames, FOLDER_MAX } from './gallery.js';

const DRAFT_KEY = 'gilbs-land.draft';
const lookName = (look) => (look === 'retro' ? 'Retro' : 'Modern');

/** The bundle being edited (the theme's colours live in themeEd, the layout's parts in layEd). */
export const bun = {
  name: 'My bundle',
  look: 'modern',
  layout: 'builtin',             // 'builtin': the Look's own layout, no file; 'own': layEd's
  tab: 'colours',                // the panel: colours or layout
  screen: 'np',                  // the preview: a layout screen, or 'check' (every colour role)
  from: 's:modern:Pink',         // s:<look>:<starter>, p:<name> (a bundle on the player)
  useLayout: true,               // Save to player also selects its layout (GILB.CFG)
  onPlayer: null,                // { themes: [{ name, file }], layouts: [...] } for the bundle's Look
  scannedFor: null,
  status: '',
};

// ---- the theme's colours as the player shows them, for the preview ----
const rawColors = () => (bun.look === 'retro' ? retroDerive(themeEd.retro.c, themeEd.retro.extra) : themeEd.colors);
const shownColors = () => Object.fromEntries(Object.entries(rawColors()).map(([k, v]) => [k, shown(v)]));
layEd.colorsFn = shownColors;

const themeText = () => (bun.look === 'retro'
  ? retroFileText(bun.name, themeEd.retro.c, themeEd.retro.extra) : themeFileText(bun.name, themeEd.colors));
const layoutText = () => (bun.layout === 'own' ? layoutFileText(bun.name, layFile()) : null);
const lint = () => lintBundle({ name: bun.name, look: bun.look, theme: { text: themeText() },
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
  useBuiltinLayout();
  bun.name = `${name} copy`.replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 23);
}

// ---- the draft, kept in this browser ----
function saveDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      name: bun.name, look: bun.look, layout: bun.layout, from: bun.from, useLayout: bun.useLayout,
      colors: themeEd.colors, base: themeEd.base, mode: themeEd.mode, retro: { c: themeEd.retro.c, extra: themeEd.retro.extra },
      parts: bun.layout === 'own' ? layFile() : null,
    }));
  } catch { /* (no storage: the draft is just not kept) */ }
}
export function loadDraft() {
  let d;
  try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch { d = null; }
  if (!d || typeof d !== 'object') return startFromStarter('modern', 'Pink');
  Object.assign(bun, { name: d.name ?? bun.name, look: d.look === 'retro' ? 'retro' : 'modern', from: d.from || '', useLayout: d.useLayout !== false });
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
}

// ---- the page ----
function colourPanel() {
  if (bun.look === 'retro') {
    const r = themeEd.retro;
    return `${pictureBlock('bc', 'retro')}
      <div>${RETRO_KEYS.map((k) => swatch('data-bc-retro', k.key, r.c[k.key], `${k.label}`, k.hint)).join('')}</div>
      ${Object.keys(r.extra).length ? `<div class="faint" style="font-size:12px">Also in the file it came from: ${Object.keys(r.extra).map(esc).join(', ')} (kept; the gallery takes glass, ink and highlight only).</div>` : ''}`;
  }
  const t = themeEd;
  const groups = [...new Set(TOKENS.map((x) => x.group))];
  const controls = t.mode === 'simple'
    ? `<div class="faint" style="font-size:13px">Pick four colours; the other 21 follow from them. <b>All colours</b> fine-tunes any of them.</div>
       ${SIMPLE.map(([k, label]) => swatch('data-bc-base', k, t.base[k], label)).join('')}`
    : groups.map((g) => `<div style="margin-top:6px"><b style="font-size:13px">${esc(g)}</b>
        ${TOKENS.filter((x) => x.group === g).map((x) => swatch('data-bc-key', x.key, t.colors[x.key], x.label, x.hint)).join('')}</div>`).join('');
  return `${pictureBlock('bc', 'modern')}
    <div class="chips">
      <button type="button" class="chip" data-bc-mode="simple" aria-pressed="${t.mode === 'simple'}">Simple</button>
      <button type="button" class="chip" data-bc-mode="all" aria-pressed="${t.mode === 'all'}">All colours</button>
    </div>
    <div style="max-height:460px;overflow:auto;padding-right:4px">${controls}</div>`;
}

function swatch(attr, key, value, label, hint = '') {
  return `<label style="display:flex;align-items:center;gap:10px;padding:4px 0" title="${esc(hint)}">
      <input type="color" ${attr}="${key}" value="${String(value).toLowerCase()}" style="width:40px;height:28px;padding:0;border:0;background:none;cursor:pointer">
      <span style="flex:1">${esc(label)}</span><span class="mono faint" style="font-size:12px" data-bc-hex="${key}">${esc(String(value).toUpperCase())}</span>
    </label>`;
}

function layoutPanel() {
  const radio = (v, label, sub) => `<label style="display:flex;gap:8px;align-items:flex-start;font-size:14px">
      <input type="radio" name="bc-layout" value="${v}" ${bun.layout === v ? 'checked' : ''} style="margin-top:3px">
      <span><b>${label}</b><br><span class="faint" style="font-size:12px">${sub}</span></span></label>`;
  return `${radio('builtin', 'Built-in', `The ${lookName(bun.look)} look’s own layout. Only the colours change; no layout file.`)}
    ${radio('own', 'My own layout', 'Move, resize and add to what the screens show. Saved as a layout file of the same name.')}
    ${bun.layout === 'own' ? `<div class="card" style="display:flex;flex-direction:column;gap:8px;padding:10px;margin:0">${layoutProps()}</div>` : ''}`;
}

function screenChips() {
  const list = [['np', 'Now Playing'], ['list', 'Lists'], ['header', 'Header'], ...LAY_SCREENS.map(([id, n]) => [id, n]), ['check', 'Colour check']];
  return `<div class="chips" role="group" aria-label="Screen">${list.map(([v, n]) =>
    `<button type="button" class="chip" data-bc-screen="${v}" aria-pressed="${bun.screen === v}">${n}</button>`).join('')}</div>`;
}

function preview() {
  if (bun.screen === 'check') {
    const screens = bun.look === 'retro' ? RETRO_SCREENS : SCREENS;
    return `<div class="faint" style="font-size:12px">Every colour of the theme, on GILB’s ${lookName(bun.look)} screens (the built-in layout).</div>
      ${screens.map(([id, label]) => `<div style="display:flex;flex-direction:column;gap:4px">
        <span class="faint" style="font-size:12px">${esc(label)}</span>
        <canvas data-bc-check="${id}" width="${PREVIEW_W * 2}" height="${PREVIEW_H * 2}"
          style="width:${PREVIEW_W * 1.5}px;max-width:100%;border-radius:8px;background:#000"></canvas></div>`).join('')}`;
  }
  const own = bun.layout === 'own';
  return `<canvas id="ly-cv" tabindex="0" width="${320 * 3}" height="${170 * 3}"
      style="width:${320 * 2}px;max-width:100%;border-radius:8px;background:#000;touch-action:none;cursor:${own && bun.screen !== 'header' ? 'crosshair' : 'default'};outline:none"
      aria-label="The ${esc(bun.screen)} screen in this bundle"></canvas>
    ${own ? layoutUnder() : `<div class="faint" style="font-size:12px">The built-in layout, in your colours. To move things, pick <b>My own layout</b> in the Layout tab.</div>`}`;
}

function fromOptions() {
  const o = (v, label) => `<option value="${esc(v)}" ${bun.from === v ? 'selected' : ''}>${esc(label)}</option>`;
  const p = bun.onPlayer;
  return `<option value="" ${bun.from ? '' : 'selected'} disabled>Pick one…</option>
    <optgroup label="Modern starters">${BUILTINS.map((b) => o(`s:modern:${b.name}`, b.name)).join('')}</optgroup>
    <optgroup label="Retro starters">${RETRO_BUILTINS.map((b) => o(`s:retro:${b.name}`, b.name)).join('')}</optgroup>
    ${p?.themes.length ? `<optgroup label="On the player (${lookName(bun.look)})">${p.themes.map((t) => o(`p:${t.name}`,
      t.name + (p.layouts.some((l) => l.name.toLowerCase() === t.name.toLowerCase()) ? ' (with its layout)' : ''))).join('')}</optgroup>` : ''}`;
}

export function renderBundle() {
  if (bun.screen !== 'check') layEd.screen = bun.screen;
  const canSave = !!state.root && state.fw.id === 'rechord';
  const L = lint();
  const onP = bun.from.startsWith('p:') && bun.onPlayer?.themes.some((t) => 'p:' + t.name === bun.from);
  const tab = (v, n) => `<button type="button" class="chip" data-bc-tab="${v}" aria-pressed="${bun.tab === v}">${n}</button>`;
  const issues = [...L.errors.map((e) => ['err', e]), ...L.warnings.map((e) => ['warn', e])];
  return `
    <div class="head"><div><h1>Make a bundle</h1>
      <div class="sub">A colour theme and the layout that goes with it, seen together as the player will show them. Saved as
        two files of the same name: <span class="mono">${themeDirOf(bun.look)}/&lt;name&gt;.txt</span> and
        <span class="mono">${LAYOUT_DIR}/&lt;name&gt;.txt</span>.</div></div></div>
    <div class="card" id="bc-ed" style="display:flex;flex-direction:column;gap:16px">
      <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end">
        <label style="display:flex;flex-direction:column;gap:4px;flex:2 1 220px"><b>Name</b>
          <input class="input" id="bc-name" maxlength="40" value="${esc(bun.name)}" autocomplete="off"></label>
        <div style="display:flex;flex-direction:column;gap:4px"><b>Look</b>
          <div class="chips" role="group" aria-label="Look">
            <button type="button" class="chip" data-bc-look="modern" aria-pressed="${bun.look === 'modern'}">Modern</button>
            <button type="button" class="chip" data-bc-look="retro" aria-pressed="${bun.look === 'retro'}">Retro</button></div></div>
        <label style="display:flex;flex-direction:column;gap:4px;flex:1 1 200px"><b>Start from</b>
          <select class="input" id="bc-from">${fromOptions()}</select></label>
      </div>
      <div style="display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start">
        <div style="display:flex;flex-direction:column;gap:8px;flex:1 1 420px;min-width:0">
          ${screenChips()}
          ${preview()}
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;flex:1 1 300px;min-width:260px">
          <div class="chips" role="tablist">${tab('colours', 'Colours')}${tab('layout', 'Layout')}</div>
          ${bun.tab === 'colours' ? colourPanel() : layoutPanel()}
        </div>
      </div>
      <div id="bc-lint" style="font-size:13px;display:flex;flex-direction:column;gap:2px">
        ${issues.length ? issues.map(([k, e]) => `<div style="color:${k === 'err' ? 'var(--bad)' : 'var(--warn, #c80)'}">${k === 'err' ? '✕' : '!'}
          ${e.part === 'name' || e.part === 'bundle' ? '' : `<b>${e.part === 'theme' ? 'Colours' : 'Layout'}</b>${e.line ? ` (line ${e.line})` : ''}: `}${esc(e.msg)}</div>`).join('')
          : '<span style="color:var(--ok)">Ready: both files read the same on the player.</span>'}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        ${canSave ? `<button type="button" class="btn primary" id="bc-save">Save to player</button>` : ''}
        <button type="button" class="btn ${canSave ? '' : 'primary'}" id="bc-download">Download ${bun.layout === 'own' ? 'both files' : 'the theme file'}</button>
        ${canSave && onP ? `<button type="button" class="btn danger" id="bc-delete">Delete “${esc(bun.from.slice(2))}” from the player</button>` : ''}
        ${canSave ? `<label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" id="bc-use" ${bun.useLayout ? 'checked' : ''}>
          Use its layout on the player${bun.layout === 'builtin' ? ' (Built-in)' : ''}</label>` : ''}
      </div>
      <div class="faint" id="bc-status" style="font-size:13px;min-height:1em">${esc(bun.status)}</div>
    </div>
    <div class="card" style="font-size:14px">
      <b>Using it on the player</b> (GILB)
      <ol style="margin:6px 0 0 18px;padding:0;display:flex;flex-direction:column;gap:4px">
        <li>${canSave ? '<b>Save to player</b>, then eject the player. Its layout is selected for you.'
          : `Download, then copy the theme to <span class="mono">${themeDirOf(bun.look)}</span> and the layout to <span class="mono">${LAYOUT_DIR}</span>
             (rename both to <span class="mono">&lt;name&gt;.txt</span>), then eject.`}</li>
        <li>${bun.look === 'retro' ? 'With <b>Settings › Display › Look</b> on Retro: ' : 'On the player: '}<b>Settings › Display › Refresh themes</b>,
          then <b>Settings › Display › Theme</b> and pick it.${canSave ? '' : ' Then <b>Settings › Display › Layout</b> and pick its layout.'}</li>
      </ol>
      <div class="faint" style="font-size:13px;margin-top:6px">The player lists up to ${FOLDER_MAX[themeDirOf(bun.look)]} ${bun.look === 'retro' ? 'Retro ' : ''}theme files
        and ${FOLDER_MAX[LAYOUT_DIR]} layout files. A close sketch: the player draws in its own fonts.</div>
    </div>`;
}

export function setupBundle() {
  const ed = document.getElementById('bc-ed');
  if (!ed) return;
  const $ = (id) => document.getElementById(id);
  const status = (s) => { bun.status = s; const el = $('bc-status'); if (el) el.textContent = s; };
  const canSave = !!state.root && state.fw.id === 'rechord';
  saveDraft();

  // the preview
  const cv = $('ly-cv');
  const draw = () => {
    if (bun.screen === 'check') {
      const c = rawColors();
      for (const x of ed.querySelectorAll('[data-bc-check]')) drawPreview(x, x.dataset.bcCheck, c);
      return;
    }
    const L = layEd, col = shownColors(), sel = bun.layout === 'own' ? L.sel : -1;
    if (L.screen === 'np') drawLayout(cv, L.els, col, sel, undefined, L.header);
    else if (isOther(L.screen)) drawScreen(cv, L.screen, L[L.screen], L.header, L.list, col, sel);
    else drawList(cv, L.list, L.header, col, L.screen === 'list' ? sel : -1);
  };
  const lintNow = () => {                                 // (the issues, without a whole render)
    const box = $('bc-lint');
    if (!box) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = renderBundle();
    box.innerHTML = tmp.querySelector('#bc-lint').innerHTML;
    saveDraft();
  };
  if (bun.screen !== 'check') layEd.screen = bun.screen;
  draw();
  if (cv && bun.layout === 'own') wireLayout(cv, () => { draw(); }, status);
  for (const b of ed.querySelectorAll('[data-bc-screen]')) {
    b.addEventListener('click', () => { bun.screen = b.dataset.bcScreen; layEd.sel = -1; render(); });
  }

  // the bundle: name, Look, start from, tabs
  $('bc-name').addEventListener('input', (ev) => { bun.name = ev.target.value; lintNow(); });
  for (const b of ed.querySelectorAll('[data-bc-look]')) {
    b.addEventListener('click', () => {
      if (bun.look === b.dataset.bcLook) return;
      bun.look = b.dataset.bcLook;
      if (bun.layout === 'builtin') useBuiltinLayout();
      bun.from = '';
      bun.scannedFor = null;
      render();
    });
  }
  for (const b of ed.querySelectorAll('[data-bc-tab]')) b.addEventListener('click', () => { bun.tab = b.dataset.bcTab; render(); });
  $('bc-from').addEventListener('change', async (ev) => {
    const v = ev.target.value;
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
      } catch (err) {
        return status(`Couldn’t read it: ${err.message}`);
      }
    }
    bun.from = v;
    bun.status = '';
    layEd.sel = -1;
    render();
  });

  // the colours
  setupPicture('bc', (s) => {
    if (bun.look === 'retro') { themeEd.retro.c = { ...s.retro }; themeEd.retro.extra = {}; }
    else { themeEd.mode = 'simple'; themeEd.base = { ...s.modern }; themeEd.colors = derive(themeEd.base); }
    render();
  });
  const hex = (k, v) => { const el = ed.querySelector(`[data-bc-hex="${k}"]`); if (el) el.textContent = v; };
  for (const inp of ed.querySelectorAll('[data-bc-base]')) {
    inp.addEventListener('input', () => {
      themeEd.base[inp.dataset.bcBase] = inp.value.toUpperCase();
      themeEd.colors = derive(themeEd.base);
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
      render();
    });
  }
  $('bc-use')?.addEventListener('change', (ev) => { bun.useLayout = ev.target.checked; saveDraft(); });

  // the player's files for this Look, once per player and Look
  const key = state.root ? `${bun.look}` : null;
  if (canSave && (bun.scannedFor !== state.root || bun.scannedLook !== key)) {
    bun.scannedFor = state.root;
    bun.scannedLook = key;
    (async () => {
      bun.onPlayer = { themes: await listTxt(state.root, themeDirOf(bun.look)), layouts: await listTxt(state.root, LAYOUT_DIR) };
      if (document.getElementById('bc-ed')) render();
    })();
  }

  // out: download, save, delete
  const names = () => downloadNames(bun.name);
  $('bc-download').addEventListener('click', () => {
    const L = lint();
    if (L.errors.some((e) => e.part === 'name')) return status(L.errors.find((e) => e.part === 'name').msg);
    downloadText(bun.layout === 'own' ? names().theme : `${bun.name}.txt`, themeText());
    if (bun.layout === 'own') setTimeout(() => downloadText(names().layout, layoutText()), 300);
    status(bun.layout === 'own'
      ? `Downloaded ${names().theme} and ${names().layout}. Rename both to “${bun.name}.txt”: the theme into ${themeDirOf(bun.look)}, the layout into ${LAYOUT_DIR}.`
      : `Downloaded ${bun.name}.txt. Copy it to ${themeDirOf(bun.look)} on the player.`);
  });
  $('bc-save')?.addEventListener('click', async () => {
    const L = lint();
    if (L.errors.length) return status(`Fix this first: ${L.errors[0].msg}`);
    if (!(await needWrite())) return;
    try {
      const dirs = [themeDirOf(bun.look), ...(bun.layout === 'own' ? [LAYOUT_DIR] : [])];
      const onPlayer = {};
      for (const dir of dirs) {                           // (each folder's files; the text of the one of this name)
        const list = await listTxt(state.root, dir);
        const same = list.find((p) => p.name.toLowerCase() === bun.name.toLowerCase());
        if (same) same.text = await readTextFile(await getDir(state.root, dir), same.file);
        onPlayer[dir] = list;
      }
      const plan = installPlan({ name: bun.name, look: bun.look, themeText: themeText(), layoutText: layoutText() }, onPlayer);
      if (plan.full.length) {
        const f = plan.full[0];
        return status(`${f.dir} is full: the player lists ${f.max} files there and it has ${f.files.length} (${f.files.join(', ')}). Delete one first; nothing was written.`);
      }
      if (plan.replace.length && bun.from !== 'p:' + bun.name &&
          !confirm(`“${bun.name}” is already on the player (${plan.replace.join(' and ')}). Replace it?`)) return;
      for (const w of plan.writes) {
        const d = await getDir(state.root, w.dir, true);
        if (w.remove) await d.removeEntry(w.remove);
        await writeFileData(await d.getFileHandle(w.file, { create: true }), w.text);
      }
      let picked = '';
      if (bun.useLayout) {
        const old = await readTextFile(state.root, CFG_FILE);
        const r = cfgEdit(old, layoutKeyOf(bun.look), bun.layout === 'own' ? bun.name : null);
        if (r.error) picked = ` (its layout isn’t selected: ${r.error})`;
        else if (r.text !== (old ?? '')) {
          await writeFileData(await state.root.getFileHandle(CFG_FILE, { create: true }), r.text);
          picked = bun.layout === 'own' ? ' Its layout is selected.' : ' The built-in layout is selected.';
        }
      }
      bun.from = 'p:' + bun.name;
      bun.scannedFor = null;
      bun.status = `Saved${plan.writes.length ? '' : ' (no change: the player has these files)'}.${picked} Eject, then ` +
        `${bun.look === 'retro' ? '(Look on Retro) ' : ''}Settings › Display › Refresh themes, then Theme › ${bun.name}.`;
    } catch (err) {
      return status(`Couldn’t save it: ${err.message}`);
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
      return status(`Couldn’t delete it: ${err.message}`);
    }
    bun.from = '';
    bun.scannedFor = null;
    bun.status = `Deleted ${name}. If it was in use, the player goes back to the built-in theme and layout.`;
    render();
  });
}

/** For the tests: the texts a bundle saves. */
export const bundleTexts = () => ({ theme: themeText(), layout: layoutText(), readable: bun.look === 'retro'
  ? retroReadability(themeEd.retro.c, themeEd.retro.extra) : readability(themeEd.colors) });
