// The strict checks for shared files (docs/PLAN.md sections 10.1 and 11), used by the editor before an
// upload, by the server on upload, and by the tests. Strict on purpose: a file that passes reads the
// same on the player and in the previews, even where the two parsers could differ.
//
// Each lint returns { errors: [{ line, msg }], warnings: [{ line, msg }] } (line 0: the whole file).
import { KEYS, GRAD_KEYS, BUILTINS, RETRO_BUILTINS, FILE_MAX, NAME_MAX, to565, readability, retroReadability, parseThemeFile,
  parseRetroFile, contrast } from './themes.js';
import { parseLine, OPTS, SCREEN_IDS, LAYOUT_MAX, LROW_MAX, LHDR_MAX, LSCR_MAX } from './layouts.js';

export const LAYOUT_BYTES = 16384;       // the most of a layout file a lint lets through (the player reads it a line at a time: no limit of its own)
export const LAYOUT_LINE = 159;          // layout.c parse(): line[160]
const LAY_STR = 160, LSCR_STR = 48;      // own words' bytes: [np], other screens (layout.h)

const enc = new TextEncoder();
const bytes = (s) => enc.encode(s).length;
const isAscii = (s) => /^[\x20-\x7E\t]*$/.test(s);

/** Rules every shared file follows: UTF-8 with no byte-order mark, ASCII outside comments, a size limit. */
function common(text, max, errors) {
  if (text.charCodeAt(0) === 0xFEFF) errors.push({ line: 1, msg: 'Starts with a byte-order mark: save it as UTF-8 without one.' });
  if (bytes(text) > max) errors.push({ line: 0, msg: `${bytes(text)} bytes: the player reads only the first ${max}.` });
  if (text.includes('\0')) errors.push({ line: 0, msg: 'Contains a NUL character.' });
}

// ---- names ----
const BUILTIN_NAMES = [...BUILTINS, ...RETRO_BUILTINS].map((b) => b.name.toLowerCase());

/** Why a bundle's name can't be used, or '': the file-name rules (5.2) and the taken names (lower case). */
export function nameRule(name, taken = []) {
  const n = String(name ?? '');
  if (!n.trim()) return 'Give it a name.';
  if (n !== n.trim()) return 'No spaces at its start or end.';
  if (!/^[A-Za-z0-9 _-]+$/.test(n)) return 'Only letters, digits, spaces, - and _.';
  if (/\s{2}/.test(n)) return 'No double spaces.';
  if (n.length > NAME_MAX) return `${n.length} characters: ${NAME_MAX} at most (the player cuts longer names).`;
  const low = n.toLowerCase();
  if (BUILTIN_NAMES.includes(low)) return `“${n}” is a built-in theme’s name.`;
  if (low === 'built-in') return '“Built-in” is the Layout picker’s own entry.';
  if (taken.map((t) => t.toLowerCase()).includes(low)) return `“${n}” is already taken (Modern or Retro: their layouts share one folder).`;
  return '';
}

/** A file name's checks: '<Name>.txt' with a valid name. */
function fileNameRule(fileName, errors) {
  if (!fileName) return;
  const m = /^(.*)\.txt$/.exec(fileName);
  if (!m) return errors.push({ line: 0, msg: `${fileName}: the file must end in .txt (lower case).` });
  const p = nameRule(m[1]);
  if (p) errors.push({ line: 0, msg: `${fileName}: ${p}` });
}

// ---- themes ----
/**
 * A theme file, Modern or Retro (look). Modern: all 25 colour keys, each once, as #RRGGBB, and optionally
 * the gradients' background2 and header_bg2 (themes.js GRAD_KEYS) and the selected row's sel_bg2, sel_line and
 * sel_style (flat, gradient or outline), nothing else.
 * Retro: glass, ink and highlight, each once, as #RRGGBB, nothing else. Comments on their own line, from #.
 * Also returns colors: what the player shows (Modern: the 25; Retro: { glass, ink, highlight }).
 */
export function lintTheme(text, look = 'modern', fileName = '') {
  text = String(text ?? '');
  const errors = [], warnings = [];
  common(text, FILE_MAX, errors);
  fileNameRule(fileName, errors);
  const want = look === 'retro' ? ['glass', 'ink', 'highlight'] : KEYS;
  const seen = new Map();
  text.split('\n').forEach((raw, i) => {
    const line = i + 1, s = raw.replace(/\r$/, '');
    if (!s.trim()) return;
    if (/^\s*#/.test(s)) return;                                  // a comment line (any text)
    if (/^\s*;/.test(s)) return errors.push({ line, msg: 'Start comments with #.' });
    if (!isAscii(s)) return errors.push({ line, msg: 'Only plain ASCII outside comments.' });
    const m = /^([a-z_][a-z0-9_]*)=(.*)$/.exec(s);
    if (!m) return errors.push({ line, msg: 'Write key=#RRGGBB, with no spaces (or a comment line starting with #).' });
    const [, key, value] = m;
    const extra = look !== 'retro' && (GRAD_KEYS.some((g) => g.key === key) || ['sel_bg2', 'sel_line', 'sel_style'].includes(key));
    if (!want.includes(key) && !extra) {
      return errors.push({ line, msg: look === 'retro'
        ? `“${key}”: a Retro theme names only glass, ink and highlight.`
        : `“${key}”: not one of the 25 colour keys${['bg', 'ok', 'glass', 'ink', 'highlight'].includes(key) ? ' (write the full key, not an alias)' : ''}.` });
    }
    if (seen.has(key)) return errors.push({ line, msg: `“${key}” again (first on line ${seen.get(key)}).` });
    seen.set(key, line);
    if (key === 'sel_style') {
      if (!['flat', 'gradient', 'outline'].includes(value)) errors.push({ line, msg: 'sel_style is flat, gradient or outline.' });
      return;
    }
    if (!/^#[0-9A-Fa-f]{6}$/.test(value)) {
      errors.push({ line, msg: /[#;]/.test(value.slice(1)) || /\s/.test(value)
        ? 'A comment after a value makes the player skip the line: put comments on their own line.'
        : `“${value}”: write the colour as #RRGGBB.` });
    }
  });
  for (const k of want) if (!seen.has(k)) errors.push({ line: 0, msg: `No ${k}=.` });

  let colors;
  if (look === 'retro') {
    const r = parseRetroFile(text);
    colors = r.colors;
    if (seen.has('glass') && seen.has('ink') && to565(colors.glass) === to565(colors.ink)) errors.push({ line: 0, msg: 'Glass and ink are the same colour on the player.' });
    const hlLine = seen.get('highlight');
    const hlRaw = hlLine ? text.split('\n')[hlLine - 1].replace(/\r$/, '').split('=')[1] : null;
    if (hlRaw && /^#[0-9A-Fa-f]{6}$/.test(hlRaw) && to565(hlRaw) === 1) errors.push({ line: hlLine, msg: 'This highlight reads as “not named” on the player (RGB565 0x0001): pick another.' });
    if (!errors.length) for (const p of retroReadability(colors)) warnings.push({ line: 0, msg: `${p.label}: contrast ${p.ratio.toFixed(1)}, aim for ${p.want}+.` });
  } else {
    colors = parseThemeFile(text).colors;
    const same = (a, b) => to565(colors[a]) === to565(colors[b]);
    if (seen.has('text') && same('text', 'background')) errors.push({ line: seen.get('text'), msg: 'Text is the background’s colour on the player.' });
    if (seen.has('accent') && same('accent', 'background')) errors.push({ line: seen.get('accent'), msg: 'Accent is the background’s colour on the player.' });
    if (seen.has('danger') && same('danger', 'success')) errors.push({ line: seen.get('danger'), msg: 'Danger and OK are the same colour on the player.' });
    if (!errors.length) for (const p of readability(colors)) warnings.push({ line: 0, msg: `${p.label}: contrast ${p.ratio.toFixed(1)}, aim for ${p.want}+.` });
  }
  return { errors, warnings, colors };
}

// ---- layouts ----
const SECTIONS = ['np', 'list', 'header', 'header20', ...SCREEN_IDS];   // ([header20]: the built-ins' old header; the player reads it as [header])
const OPTION_KEYS = new Set([...OPTS, 'kind']);
const limitOf = (sec) => (sec === 'np' ? LAYOUT_MAX : sec === 'list' ? LROW_MAX : sec.startsWith('header') ? LHDR_MAX : LSCR_MAX);

/** A layout file: only the known sections, every line in them understood by the player, within its limits. */
export function lintLayout(text, fileName = '') {
  text = String(text ?? '');
  const errors = [], warnings = [];
  common(text, LAYOUT_BYTES, errors);
  fileNameRule(fileName, errors);
  let sec = null;
  const count = {}, words = {}, had = new Set();
  text.split('\n').forEach((raw, i) => {
    const line = i + 1, s0 = raw.replace(/\r$/, '');
    if (bytes(s0) > LAYOUT_LINE) errors.push({ line, msg: `${bytes(s0)} bytes: the player reads ${LAYOUT_LINE} of a line.` });
    // a comment: # at the start or after a space, not in quotes (layout.c parse)
    const s = s0.replace(/(^|\s)#(?=(?:[^"]*"[^"]*")*[^"]*$).*$/, '').trim();
    if (!s) return;
    if (!isAscii(s)) return errors.push({ line, msg: 'Only plain ASCII outside comments.' });
    if (s[0] === '[') {
      const m = /^\[([a-z0-9]+)\]$/.exec(s);
      if (!m || !SECTIONS.includes(m[1])) return errors.push({ line, msg: `${s}: not a section the player knows (${SECTIONS.map((x) => `[${x}]`).join(' ')}).` });
      sec = m[1];
      if (had.has(sec)) errors.push({ line, msg: `[${sec}] again: the player uses the last one only.` });
      had.add(sec);
      count[sec] = 0;
      words[sec] = 0;
      return;
    }
    if (!sec) return errors.push({ line, msg: 'Before any section: the player skips it.' });
    if ((sec === 'list' || sec === 'info') && /^row\s/.test(s)) {
      if (!/^row\s+\d+$/.test(s)) errors.push({ line, msg: 'Write row and a number.' });
      return;
    }
    if (sec.startsWith('header') && /^height\s/.test(s)) {
      if (!/^height\s+\d+$/.test(s)) errors.push({ line, msg: 'Write height and a number (20 to 32).' });
      else if (+s.slice(7) < 20 || +s.slice(7) > 32) warnings.push({ line, msg: 'The header is 20 to 32 px high: the player takes the nearest.' });
      return;
    }
    const e = parseLine(s, sec === 'header20' ? 'header' : sec);
    if (!e) return errors.push({ line, msg: `Not an element of [${sec}] (its kind or its numbers).` });
    const opts = [...s.matchAll(/(\w+)=("[^"]*"|\S*)/g)];
    for (const [, k, v] of opts) {
      if (!OPTION_KEYS.has(k)) errors.push({ line, msg: `${k}=: not an option the player knows.` });
      else if (k === 'text') {
        if (sec === 'list' || sec.startsWith('header')) errors.push({ line, msg: 'Words of your own only in [np] and the screens.' });
        else if (!/^"[^"]*"$/.test(v)) errors.push({ line, msg: 'Put words of your own in quotes: text="...".' });
        else words[sec] += bytes(v.slice(1, -1)) + 1;
      }
    }
    if (++count[sec] === limitOf(sec) + 1) errors.push({ line, msg: `More than ${limitOf(sec)} elements in [${sec}]: the player drops the rest.` });
  });
  for (const sec of Object.keys(words)) {
    const max = sec === 'np' ? LAY_STR : LSCR_STR;
    if (words[sec] > max) errors.push({ line: 0, msg: `[${sec}]: ${words[sec]} bytes of your own words, the player keeps ${max}.` });
  }
  if (!had.size) errors.push({ line: 0, msg: 'No sections: an empty layout (keep the built-in one instead).' });
  return { errors, warnings };
}

// ---- bundles ----
/**
 * A bundle (section 5): { name, look, theme: { text } | { builtin }, layout: { text } | { builtin: true } }.
 * taken: names other bundles have (starters, pending and live ones). Returns { errors, warnings } with a
 * part ('name', 'theme', 'layout' or 'bundle') on each.
 */
export function lintBundle(b, taken = []) {
  const errors = [], warnings = [];
  const add = (part, r) => { for (const x of r.errors) errors.push({ part, ...x }); for (const x of r.warnings) warnings.push({ part, ...x }); };
  if (!['modern', 'retro'].includes(b?.look)) errors.push({ part: 'bundle', line: 0, msg: 'Its Look is Modern or Retro.' });
  const np = nameRule(b?.name, taken);
  if (np) errors.push({ part: 'name', line: 0, msg: np });
  const ownTheme = typeof b?.theme?.text === 'string', ownLayout = typeof b?.layout?.text === 'string';
  if (!ownTheme && !ownLayout) errors.push({ part: 'bundle', line: 0, msg: 'A bundle needs a theme or a layout of its own.' });
  if (ownTheme) add('theme', lintTheme(b.theme.text, b.look));
  else if (b?.theme?.builtin) {
    const list = b.look === 'retro' ? RETRO_BUILTINS : BUILTINS;
    if (!list.some((x) => x.name === b.theme.builtin)) errors.push({ part: 'theme', line: 0, msg: `${b.theme.builtin}: not a built-in ${b.look} theme.` });
  } else errors.push({ part: 'theme', line: 0, msg: 'No theme: its own, or a built-in.' });
  if (ownLayout) add('layout', lintLayout(b.layout.text));
  else if (b?.layout?.builtin !== true) errors.push({ part: 'layout', line: 0, msg: 'No layout: its own, or Built-in.' });
  return { errors, warnings };
}

export { contrast };
