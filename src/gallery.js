// Installing a bundle on the player (docs/PLAN.md 6.4 and 8.2): what to write, decided for both files
// before either is written, and the one-line edit of GILB.CFG that selects its layout. Pure (no browser):
// the editor and the tests use the same functions.
import { THEME_DIR, RETRO_DIR, FILE_MAX, KEYS } from './themes.js';
import { LAYOUT_DIR, LAYOUT_FILES } from './layouts.js';

export const CFG_FILE = 'GILB.CFG';
/** How many files each folder's list takes on the player: THEME_MAX 16 less 5 built-ins, 10 less 4, LAY_FILES. */
export const FOLDER_MAX = { [THEME_DIR]: 11, [RETRO_DIR]: 6, [LAYOUT_DIR]: LAYOUT_FILES };

export const themeDirOf = (look) => (look === 'retro' ? RETRO_DIR : THEME_DIR);
export const layoutKeyOf = (look) => (look === 'retro' ? 'retro_layout' : 'layout');
export const themeKeyOf = (look) => (look === 'retro' ? 'retro_theme' : 'theme');

/**
 * What installing a bundle does. bundle: { name, look, themeText (or null: a built-in theme), layoutText
 * (or null: Built-in) }. onPlayer: { [dir]: [{ name, file, text }] } for the theme's folder and LAYOUT_DIR
 * (text: the file's, to tell the same bytes from others).
 * Returns { writes: [{ dir, file, text, remove }], same: [dir], replace: [dir], full: [{ dir, max, files }] }:
 * writes is empty when a folder is full (nothing is half-installed); replace lists the folders where a
 * file of that name has other bytes (ask before writing); remove: an old file to delete first (its name
 * differs only in case or extension).
 */
export function installPlan(bundle, onPlayer = {}) {
  const parts = [[themeDirOf(bundle.look), bundle.themeText], [LAYOUT_DIR, bundle.layoutText]];
  const writes = [], same = [], replace = [], full = [];
  const file = `${bundle.name}.txt`;
  for (const [dir, text] of parts) {
    if (text == null) continue;
    const list = onPlayer[dir] || [];
    const old = list.find((p) => p.name.toLowerCase() === bundle.name.toLowerCase());
    if (old && old.text === text && old.file === file) { same.push(dir); continue; }
    if (old) replace.push(dir);
    else if (list.length >= FOLDER_MAX[dir]) full.push({ dir, max: FOLDER_MAX[dir], files: list.map((p) => p.file) });
    writes.push({ dir, file, text, remove: old && old.file !== file ? old.file : null });
  }
  return { writes: full.length ? [] : writes, same, replace, full };
}

/**
 * GILB.CFG with one key set (value) or removed (null): every other line, its order and its line ends
 * kept; a key named twice ends up once. Returns { text, error } (error: the result is over the 1023
 * bytes the player reads, or the value can't be one).
 */
export function cfgEdit(text, key, value) {
  const src = String(text ?? '');
  const eol = /\r\n/.test(src) ? '\r\n' : '\n';
  const lines = src.length ? src.split(/\r?\n/) : [];
  if (lines.length && lines[lines.length - 1] === '') lines.pop();   // (the last line's end)
  if (value != null && (/[\r\n]/.test(value) || String(value).length > 23)) return { text: src, error: `“${value}” can’t be a ${key}.` };
  const isKey = (l) => { const eq = l.indexOf('='); return eq > 0 && l.slice(0, eq).trim() === key; };
  const out = [];
  let done = false;
  for (const l of lines) {
    if (!isKey(l)) { out.push(l); continue; }
    if (value != null && !done) out.push(`${key}=${value}`);
    done = true;
  }
  if (value != null && !done) out.push(`${key}=${value}`);
  const result = out.length ? out.join(eol) + eol : '';
  if (new TextEncoder().encode(result).length > FILE_MAX) return { text: src, error: `${CFG_FILE} would be over ${FILE_MAX} bytes: the player would cut it.` };
  return { text: result, error: '' };
}

export const LOOK_DIR = 'GILB';
export const LOOK_FILE = 'LOOK.TXT';
/**
 * GILB/LOOK.TXT: what the player switches to after the USB session (GILB 2026-12-01 and later: it applies
 * the file once the session ends, then deletes it; older firmware leaves it). A web page may not write
 * GILB.CFG: Chrome's File System Access refuses that name (the user's test, 2026-11-30: "Name is not
 * allowed"), and hides it from listings too. bundle: { name, look, theme: own name or a built-in's,
 * layout: own name, or null for the Look's built-in (an empty layout= is Built-in on the player) }.
 */
export function lookFileText({ look, theme, layout }) {
  const r = look === 'retro';
  return ["# GILB's Land: switch to this bundle (the player applies this file, then deletes it)",
    `look=${r ? 'retro' : 'modern'}`, `${r ? 'retro_theme' : 'theme'}=${theme}`, `${r ? 'retro_layout' : 'layout'}=${layout ?? ''}`]
    .join('\r\n') + '\r\n';
}

/** The download names of a bundle's two files (the same name in two folders, so the downloads say which). */
export const downloadNames = (name) => ({ theme: `${name} (theme).txt`, layout: `${name} (layout).txt` });

// ---- files opened from the computer (the editor's Start step) ----
const LAYOUT_SECTION = /^\s*\[(np|list|header|question|slider|info|lyrics|next|spectrum|eq|rename)\]\s*$/m;
/** What a file is: 'layout', 'retro' (a Retro theme: glass/ink/highlight and no background), 'modern', or null. */
export function fileKind(text) {
  if (LAYOUT_SECTION.test(text)) return 'layout';
  const keys = new Set(String(text).split('\n').map((l) => l.trim()).filter((l) => l && !/^[#;]/.test(l) && l.includes('='))
    .map((l) => l.slice(0, l.indexOf('=')).trim().toLowerCase()));
  if (['glass', 'ink', 'highlight'].some((k) => keys.has(k)) && !keys.has('background')) return 'retro';
  return [...keys].some((k) => KEYS.includes(k) || k === 'bg') ? 'modern' : null;
}
/** The bundle's name from a file's: "Dusk.txt", "Dusk (theme).txt" (our downloads) -> "Dusk". */
export const nameFromFile = (f) => String(f).replace(/\.txt$/i, '').replace(/\s*\((theme|layout)\)$/i, '')
  .replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 23).trim();
