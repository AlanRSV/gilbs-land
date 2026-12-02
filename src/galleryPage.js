// The gallery (docs/PLAN.md 6, phase 4): every bundle as a card, previewed in its own colours and its own
// layout; filters, search, sort; a detail view with every screen, the files, Add to player, Download and
// Remix. The starters (GILB's built-ins, generated from the firmware: scripts/export-builtins.mjs) are part
// of the site; uploads come from the server's /api/bundles (none until phase 5).
import { state, esc, render, needWrite, toast } from './app.js';
import { downloadText } from './player.js';
import { BUILTINS, RETRO_BUILTINS, parseThemeFile, parseRetroFile, retroDerive, shown, isDark } from './themes.js';
import { PREVIEW_W, PREVIEW_H } from './themepreview.js';
import { BUILTIN_LAYOUTS, fullLayout, drawLayout, drawList, drawScreen, SCREENS as LAY_SCREENS, CHECK_SCREENS, setIdlePhoto, withCover } from './layouts.js';
import { photoFromUrl, photoFile } from './photo.js';
import { downloadNames, themeDirOf } from './gallery.js';
import { installBundle } from './install.js';
import { remixFrom } from './bundle.js';
import { report } from './account.js';
import starters from '../gallery/starters/starters.json';

const STARTER_TEXT = import.meta.glob('../gallery/starters/**/*.txt', { query: '?raw', import: 'default', eager: true });
const lookName = (look) => (look === 'retro' ? 'Retro' : 'Modern');

/** A bundle as the page uses it: { id, name, look, starter, about, author, tags, added, themeText | themeBuiltin,
 *  layoutText (null: the Look's built-in), files: { theme, layout } (their text, to view) }. */
function fromStarter(s) {
  const f = (p) => STARTER_TEXT[`../gallery/starters/${p}`] ?? '';
  return { id: s.id, name: s.name, look: s.look, starter: true, about: s.about, author: s.author?.name || 'GILB',
    tags: s.tags || [], added: '', themeText: null, themeBuiltin: s.theme.builtin, layoutText: null,
    files: { theme: f(s.theme.file), layout: f(s.layout.file) } };
}
function fromUpload(u) {                                  // (phase 5's shape: docs/PLAN.md 6.2, the files' text inline)
  return { id: u.id, name: u.name, look: u.look, starter: false, about: u.about || '', author: u.author?.name || '',
    tags: u.tags || [], added: u.added || '', themeText: u.theme?.text ?? null, themeBuiltin: u.theme?.builtin || null,
    layoutText: u.layout?.text ?? null, files: { theme: u.theme?.text || '', layout: u.layout?.text || '' },
    photoUrl: u.photo || null, coverUrl: u.cover || null, coverSample: u.coverSample || null };
}

export const gal = {
  items: starters.map(fromStarter),
  fetched: false,
  look: 'all', tone: 'all', kind: 'all', q: '', sort: 'starters',
  open: null,                    // the id in the detail view
  screen: 'np',
  status: '',
};

// ---- a bundle's colours and layout ----
const cache = new Map();
function view(b) {
  if (cache.has(b.id)) return cache.get(b.id);
  let raw;
  if (b.themeText != null) {
    if (b.look === 'retro') { const r = parseRetroFile(b.themeText); raw = retroDerive(r.colors, r.extra); }
    else raw = parseThemeFile(b.themeText).colors;
  } else if (b.look === 'retro') raw = retroDerive(RETRO_BUILTINS.find((x) => x.name === b.themeBuiltin) || RETRO_BUILTINS[0]);
  else raw = (BUILTINS.find((x) => x.name === b.themeBuiltin) || BUILTINS[0]).colors;
  const colors = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, /^#/.test(v) ? shown(v) : v]));   // (sel_style: a word)
  const parts = fullLayout(b.layoutText ?? BUILTIN_LAYOUTS[lookName(b.look)], lookName(b.look));
  const v = { raw, colors, parts, dark: isDark(colors.background) };
  cache.set(b.id, v);
  return v;
}

// a bundle's own Now Playing cover, once loaded: id -> canvas | null (until then, and without one: its sample, or stripes)
const covers = new Map(), coverImgs = new Map();
function coverOf(b) {
  if (!b.coverUrl) return Promise.resolve(null);
  if (!covers.has(b.id)) {
    covers.set(b.id, fetch(b.coverUrl).then((r) => (r.ok ? r.blob() : Promise.reject())).then(createImageBitmap).then((bmp) => {
      const c = document.createElement('canvas');
      c.width = c.height = 224;
      c.getContext('2d').drawImage(bmp, 0, 0, 224, 224);
      coverImgs.set(b.id, c);
      return c;
    }).catch(() => null));
  }
  return covers.get(b.id);
}
/** fn() drawn with the bundle's cover; redraw() once its own picture has loaded (when it wasn't yet). */
function withBundleCover(b, fn, redraw) {
  const img = coverImgs.get(b.id);
  if (b.coverUrl && !img) coverOf(b).then((c) => { if (c) redraw(); });
  return withCover(img ? 'mine' : b.coverSample || 'stripes', fn, img || null);
}

/** A card: Now Playing at 2x on the left, Lists and Up Next at 1x stacked beside it (canvas 968 x 340). */
function drawCard(cv, b) {
  const v = view(b), p = v.parts, g = cv.getContext('2d');
  const one = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c); return c; };
  g.fillStyle = '#000';
  g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(one(640, 340, (c) => withBundleCover(b, () => drawLayout(c, p.np, v.colors, -1, undefined, p.header),
    () => { if (cv.isConnected) drawCard(cv, b); })), 0, 0);
  g.drawImage(one(320, 170, (c) => drawList(c, p.list, p.header, v.colors, -1)), 648, 0, 320, 166);
  g.drawImage(one(320, 170, (c) => drawScreen(c, 'next', p.next, p.header, p.list, v.colors, -1)), 648, 174, 320, 166);
}

// a bundle's idle screen photo, as the player shows it (photo.js), once loaded: id -> { canvas, bytes } | null
const photos = new Map();
function photoOf(b) {
  if (!b.photoUrl) return Promise.resolve(null);
  if (!photos.has(b.id)) photos.set(b.id, photoFromUrl(b.photoUrl).catch(() => null));
  return photos.get(b.id);
}

function drawDetail(cv, b, screen) {
  const v = view(b), p = v.parts;
  if (screen === 'idle') {                          // (its photo behind the clock, when it has one)
    setIdlePhoto(null);
    photoOf(b).then((ph) => { if (ph && gal.open === b.id && (gal.screen === 'idle' || gal.screen === 'check')) { setIdlePhoto(ph.canvas); drawScreen(cv, 'idle', p.idle, p.header, p.list, v.colors, -1); } });
  }
  if (screen === 'np') withBundleCover(b, () => drawLayout(cv, p.np, v.colors, -1, undefined, p.header), () => { if (cv.isConnected) drawDetail(cv, b, screen); });
  else if (screen === 'list' || screen === 'header') drawList(cv, p.list, p.header, v.colors, -1);
  else drawScreen(cv, screen, p[screen], p.header, p.list, v.colors, -1);
}

// ---- filters ----
function shownItems() {
  const q = gal.q.trim().toLowerCase();
  const list = gal.items.filter((b) => {
    if (gal.look !== 'all' && b.look !== gal.look) return false;
    if (gal.tone !== 'all' && (view(b).dark ? 'dark' : 'light') !== gal.tone) return false;
    if (gal.kind === 'starters' && !b.starter) return false;
    if (gal.kind === 'uploads' && b.starter) return false;
    if (gal.kind === 'layout' && b.layoutText == null) return false;
    if (q && ![b.name, b.author, ...b.tags].some((s) => String(s).toLowerCase().includes(q))) return false;
    return true;
  });
  const byName = (a, b) => a.name.localeCompare(b.name);
  if (gal.sort === 'name') list.sort(byName);
  else if (gal.sort === 'newest') list.sort((a, b) => (b.added || '').localeCompare(a.added || '') || byName(a, b));
  return list;                                           // ('starters': the starters' own order first, as listed)
}

// ---- the page ----
const seg = (key, opts) => `<div class="seg" role="group">${opts.map(([v, n]) =>
  `<button type="button" data-gal-f="${key}" data-v="${v}" aria-pressed="${gal[key] === v}">${n}</button>`).join('')}</div>`;

function badges(b) {
  return `<span class="tag">${lookName(b.look)}</span>
    <span class="tag">${b.layoutText != null ? 'Own layout' : 'Built-in layout'}</span>
    ${b.starter ? '<span class="tag">Starter</span>' : ''}`;
}

function renderGrid() {
  const items = shownItems();
  return `
    <div class="gal-head">
      <div><h1 class="page-title">Gallery</h1>
        <p class="muted" style="margin:4px 0 0">Bundles: a colour theme and its layout, ready for your player. Open one to see every
          screen, add it to your player, or remix it.</p></div>
    </div>
    <div class="gal-filters">
      ${seg('look', [['all', 'All'], ['modern', 'Modern'], ['retro', 'Retro']])}
      ${seg('tone', [['all', 'Any'], ['dark', 'Dark'], ['light', 'Light']])}
      ${seg('kind', [['all', 'All'], ['starters', 'Starters'], ['uploads', 'Uploads'], ['layout', 'Own layout']])}
      <input class="input gal-search" id="gal-q" type="search" placeholder="Search names, makers, tags" value="${esc(gal.q)}" autocomplete="off">
      <select class="input" id="gal-sort" aria-label="Sort">
        ${[['starters', 'Starters first'], ['name', 'By name'], ['newest', 'Newest']].map(([v, n]) =>
          `<option value="${v}" ${gal.sort === v ? 'selected' : ''}>${n}</option>`).join('')}
      </select>
    </div>
    ${items.length ? `<div class="gal-grid">${items.map((b) => `
      <button type="button" class="gal-card" data-gal-open="${esc(b.id)}" aria-label="${esc(b.name)}">
        <canvas data-gal-cv="${esc(b.id)}" width="968" height="340"></canvas>
        <span class="gal-meta"><b>${esc(b.name)}</b><span class="muted">by ${esc(b.author)}</span></span>
        <span class="gal-tags">${badges(b)}</span>
      </button>`).join('')}</div>`
    : `<div class="card empty-gal">${gal.kind === 'uploads' && !gal.items.some((b) => !b.starter)
      ? 'No uploads yet. Be the first: <a href="#how-to-share">How to share</a>.' : 'Nothing matches: try other filters.'}</div>`}`;
}

function renderDetail(b) {
  const canSave = !!state.root && state.fw.id === 'rechord';
  const screens = [['np', 'Now Playing'], ['list', 'Lists'], ...LAY_SCREENS.map(([id, n]) => [id, n]), ['check', 'Colour check']];
  const isCheck = gal.screen === 'check';
  const file = (label, path, text, builtin) => `<details class="gal-file"><summary>${label}
      ${builtin ? `<span class="faint">the ${lookName(b.look)} look’s built-in</span><span class="tag">already on every player</span>`
        : `<span class="mono faint">${esc(path)}</span>`}</summary><pre class="mono">${esc(text || '(empty)')}</pre></details>`;
  return `
    <button type="button" class="btn ghost small" data-gal-back>← Gallery</button>
    <div class="studio gal-detail">
      <section class="stage"><div class="stage-card">
        <div class="screens" role="group" aria-label="Screen">${screens.map(([v, n]) =>
          `<button type="button" class="chip" data-gal-screen="${v}" aria-pressed="${gal.screen === v}">${n}</button>`).join('')}</div>
        ${isCheck ? `<div class="checks quad">${CHECK_SCREENS.map(([id, label]) => `<figure>
            <canvas data-gal-check="${id}" width="${PREVIEW_W * 3}" height="${PREVIEW_H * 3}"></canvas><figcaption>${esc(label)}</figcaption></figure>`).join('')}</div>`
          : `<div class="device"><canvas id="gal-cv" width="960" height="510" aria-label="${esc(b.name)}"></canvas></div>`}
      </div></section>
      <section class="inspector"><div class="panel">
        <div class="panel-head"><h2>${esc(b.name)}</h2><p>by ${esc(b.author)}</p></div>
        <div class="gal-tags">${badges(b)}</div>
        ${b.about ? `<p style="margin:0">${esc(b.about)}</p>` : ''}
        ${canSave ? `<button type="button" class="btn primary block" id="gal-add">${b.starter ? 'Use on my player' : 'Add to my player'}</button>`
          : '<p class="hint">Connect your player (top right) to add it straight to it.</p>'}
        <div class="row">
          <button type="button" class="btn small" id="gal-remix">Remix in the editor</button>
          <button type="button" class="btn small ghost" id="gal-link" title="A link that opens this bundle in the editor">Copy editor link</button>
          ${b.starter ? '' : '<button type="button" class="btn small" id="gal-dl">Download</button><button type="button" class="btn small ghost" id="gal-report">Report</button>'}
        </div>
        <div class="status" id="gal-status" role="status">${esc(gal.status)}</div>
        <h3>Files</h3>
        ${file('Theme', `${themeDirOf(b.look)}/${b.name}.txt`, b.files.theme, b.themeText == null)}
        ${file('Layout', `GILB/LAYOUTS/${b.name}.txt`, b.files.layout, b.layoutText == null)}
        <p class="hint">${b.starter ? 'A starter is one of GILB’s own: it’s already on every player, so using it only switches the player to it.'
          : 'CC0: free to use, change and share.'}</p>
      </div></section>
    </div>`;
}

export function renderGallery() {
  const b = gal.open && gal.items.find((x) => x.id === gal.open);
  if (b) return renderDetail(b);
  const note = gal.loaded === 'failed' ? '<div class="warn">Couldn’t load the uploads (the server didn’t answer): only the starters are shown. Reload to try again.</div>'
    : gal.open && gal.loaded ? '<div class="warn">That bundle isn’t in the Gallery: it may have been taken down, or not approved yet.</div>' : '';
  return note + renderGrid();
}

// ---- events ----
let io = null;
/** The uploads from the server, once (the starters are built in): a promise, settled when they're in. */
let loading = null;
function loadItems() {
  if (!loading) {
    gal.fetched = true;
    loading = fetch('/api/bundles').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((list) => {
      gal.loaded = true;
      if (Array.isArray(list) && list.length) gal.items = [...starters.map(fromStarter), ...list.filter((u) => u.status === 'live').map(fromUpload)];
    }).catch(() => { gal.loaded = 'failed'; });            // (offline, or the dev server: the starters alone)
  }
  return loading;
}

/** A #remix/<id> link: that bundle in the editor (as its Remix button), then the editor. */
export async function remixLink(id) {
  await loadItems();
  const b = gal.items.find((x) => x.id === id);
  history.replaceState(null, '', '#create');
  if (b) {
    remixFrom(b);
    toast(`“${b.name}” is in the editor: make it yours.`);
  } else toast('That bundle isn’t in the Gallery: it may have been taken down.', 5000);
  render();
}

export function setupGallery() {
  if (!gal.fetched) loadItems().then(render);
  const $ = (id) => document.getElementById(id);
  const b = gal.open && gal.items.find((x) => x.id === gal.open);

  if (!b) {
    io?.disconnect();
    io = new IntersectionObserver((entries) => {        // (cards drawn as they come into view)
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        io.unobserve(en.target);
        const it = gal.items.find((x) => x.id === en.target.dataset.galCv);
        if (it) drawCard(en.target, it);
      }
    }, { rootMargin: '300px' });
    for (const cv of document.querySelectorAll('[data-gal-cv]')) io.observe(cv);
    for (const el of document.querySelectorAll('[data-gal-f]')) {
      el.addEventListener('click', () => { gal[el.dataset.galF] = el.dataset.v; render(); });
    }
    $('gal-q')?.addEventListener('input', (ev) => {
      gal.q = ev.target.value;
      const pos = ev.target.selectionStart;
      render();
      const q = $('gal-q');
      q.focus();
      q.setSelectionRange(pos, pos);
    });
    $('gal-sort')?.addEventListener('change', (ev) => { gal.sort = ev.target.value; render(); });
    for (const el of document.querySelectorAll('[data-gal-open]')) {
      el.addEventListener('click', () => {
        gal.status = '';
        location.hash = `#gallery/${el.dataset.galOpen}`;   // (main.js follows it: Back and shared links work)
      });
    }
    return;
  }

  // the detail view
  const cv = $('gal-cv');
  if (cv) drawDetail(cv, b, gal.screen);
  for (const x of document.querySelectorAll('[data-gal-check]')) drawDetail(x, b, x.dataset.galCheck);   // (the layout's own screens)
  document.querySelector('[data-gal-back]')?.addEventListener('click', () => { location.hash = '#gallery'; });
  $('gal-report')?.addEventListener('click', async () => {
    const why = prompt(`What’s wrong with “${b.name}”? (GILB’s team reads this)`);
    if (why === null) return;
    try { await report(b.id, why); status('Thanks: the report was sent.'); } catch (err) { status(`Couldn’t send it: ${err.message}`); }
  });
  for (const el of document.querySelectorAll('[data-gal-screen]')) {
    el.addEventListener('click', () => { gal.screen = el.dataset.galScreen; render(); });
  }
  const status = (s) => { gal.status = s; const el = $('gal-status'); if (el) el.textContent = s; };
  $('gal-remix')?.addEventListener('click', () => {
    remixFrom(b);
    location.hash = '#create';
    toast(`“${b.name}” is in the editor: make it yours.`);
  });
  $('gal-link')?.addEventListener('click', async () => {
    const url = `${location.origin}/#remix/${b.id}`;
    try { await navigator.clipboard.writeText(url); status(`Copied: ${url}`); } catch { status(`The link: ${url}`); }
  });
  $('gal-dl')?.addEventListener('click', () => {
    const n = downloadNames(b.name);
    if (b.themeText != null) downloadText(b.layoutText != null ? n.theme : `${b.name}.txt`, b.themeText);
    if (b.layoutText != null) setTimeout(() => downloadText(b.themeText != null ? n.layout : `${b.name}.txt`, b.layoutText), 300);
    status(b.themeText != null && b.layoutText != null
      ? `Downloaded both. Rename them to “${b.name}.txt”: the theme into ${themeDirOf(b.look)}, the layout into GILB/LAYOUTS.`
      : `Downloaded ${b.name}.txt.`);
  });
  $('gal-add')?.addEventListener('click', async () => {
    if (!(await needWrite())) return;
    try {
      const ph = await photoOf(b), themeName = b.themeText != null ? b.name : b.themeBuiltin;
      const r = await installBundle(state.root, { name: b.name, look: b.look, themeText: b.themeText, layoutText: b.layoutText,
        selectTheme: themeName, select: true, photo: ph?.bytes || null, photoFile: photoFile(themeName) },
      async (dirs) => confirm(`“${b.name}” is already on the player (${dirs.join(' and ')}) with other contents. Replace it?`));
      if (r.full) return status(`${r.full.dir} is full (${r.full.max} files: ${r.full.files.join(', ')}). Delete one in the editor’s Finish step, or on the player, then try again. Nothing was written.`);
      if (r.cancelled) return status('Nothing was changed.');
      status(r.switched ? `✓ ${b.starter ? 'Set' : 'Added'}. Eject the player: it switches to “${b.name}” by itself (GILB from December 2026 on; older: Settings › Display › Look).`
        : `✓ Added, but it couldn’t be set to switch by itself (${r.switchError?.message}): pick it in Settings › Display › Look.`);
    } catch (err) {
      if (err?.name === 'NotFoundError' || err?.name === 'NotReadableError') {
        state.root = null;
        state.fw = { id: null };
        gal.status = 'The player isn’t connected any more (ejected, unplugged or restarted). Plug it in and press “Connect player” again.';
        return render();
      }
      status(`Couldn’t add it: ${err.message}`);
    }
  });
}
