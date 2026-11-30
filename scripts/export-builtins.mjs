// The firmware's built-in themes and layouts, read from the GILB source, for the site and the starters.
//
//   node scripts/export-builtins.mjs [--firmware ../ReChord] [--check]
//
// Reads firmware/theme/themes_builtin.c (the five Modern tables: each field's RGB565 value and its
// /* RRGGBB */ comment; the four Retro rows) and firmware/ui/layout_text.c (the Modern and Retro
// built-in layouts). Each #RRGGBB comment must cut to its RGB565 value, else it stops.
// Writes src/builtins.gen.js, the starter files in gallery/starters/ and gallery/starters/starters.json.
// --check: write nothing, exit 1 if a committed file differs (test/builtins.test.js does the same).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MIN_FIRMWARE = 'v2026.11.25';

// the theme keys, in the site's order (themes.js TOKENS)
const KEYS = ['background', 'surface', 'header_bg', 'divider', 'scroll', 'text', 'text_dim', 'text_off', 'value', 'accent',
  'on_accent', 'sel_bg', 'sel_text', 'bar_track', 'bar_fill', 'badge_bg', 'badge_text', 'hires', 'keybar_bg', 'key_text',
  'key_hold', 'key_press', 'danger', 'success', 'warn'];

const to565 = (hex) => {
  const v = parseInt(hex.replace('#', ''), 16);
  return (((v >> 16) >> 3) << 11) | ((((v >> 8) & 255) >> 2) << 5) | ((v & 255) >> 3);
};

function fail(msg) { throw new Error(`export-builtins: ${msg}`); }

/** The Modern built-ins: [{ name, colors: { key: '#RRGGBB' } }], in the firmware's order. */
export function readModern(src) {
  const body = src.match(/builtin_themes\[\]\s*=\s*\{([\s\S]*?)\n\};/);
  if (!body) fail('builtin_themes[] not found in themes_builtin.c');
  const out = [];
  for (const m of body[1].matchAll(/\{\s*\.name\s*=\s*"([^"]+)",([\s\S]*?)\n\s*\}/g)) {
    const colors = {};
    for (const f of m[2].matchAll(/\.(\w+)\s*=\s*0x([0-9A-Fa-f]{1,4}),?\s*\/\*\s*([0-9A-Fa-f]{6})\s*\*\//g)) {
      const [, key, v565, hex] = f;
      if (!KEYS.includes(key)) continue;
      if (to565(hex) !== parseInt(v565, 16)) fail(`${m[1]}.${key}: /* ${hex} */ cuts to 0x${to565(hex).toString(16)}, the table has 0x${v565}`);
      colors[key] = '#' + hex.toUpperCase();
    }
    const missing = KEYS.filter((k) => !colors[k]);
    if (missing.length) fail(`${m[1]}: no ${missing.join(', ')}`);
    out.push({ name: m[1], colors: Object.fromEntries(KEYS.map((k) => [k, colors[k]])) });
  }
  if (out.length < 1) fail('no Modern themes read');
  return out;
}

/** The Retro built-ins: [{ name, glass, ink, highlight }]. */
export function readRetro(src) {
  const body = src.match(/retro_themes\[\]\s*=\s*\{([\s\S]*?)\n\};/);
  if (!body) fail('retro_themes[] not found in themes_builtin.c');
  const out = [];
  for (const m of body[1].matchAll(/\{\s*"([^"]+)",\s*0x([0-9A-Fa-f]+),\s*0x([0-9A-Fa-f]+),\s*0x([0-9A-Fa-f]+)\s*\},?\s*\/\*\s*([^*]*?)\s*\*\//g)) {
    const [, name, g, i, h, comment] = m;
    const hexes = comment.split(/[,\s]+/).filter(Boolean).map((x) => '#' + x.toUpperCase());
    const [glass, ink] = hexes;
    const v = [g, i, h].map((x) => parseInt(x, 16));
    if (!glass || !ink || to565(glass) !== v[0] || to565(ink) !== v[1]) fail(`Retro ${name}: its comment ${comment} doesn't match 0x${g}, 0x${i}`);
    let highlight = ink;                                  // (a comment without a highlight: the ink's)
    if (v[2] !== v[1]) {
      highlight = hexes[2];
      if (!highlight || to565(highlight) !== v[2]) fail(`Retro ${name}: its highlight 0x${h} has no matching colour in the comment`);
    }
    out.push({ name, glass, ink, highlight });
  }
  if (out.length < 1) fail('no Retro themes read');
  return out;
}

/** The built-in layouts' text: { Modern, Retro }. */
export function readLayouts(src) {
  const out = {};
  for (const [name, v] of [['Modern', 'k_lay_modern'], ['Retro', 'k_lay_retro']]) {
    const m = src.match(new RegExp(`const char ${v}\\[\\] =([\\s\\S]*?);\\r?\\n`));
    if (!m) fail(`${v} not found in layout_text.c`);
    out[name] = [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\')).join('');
  }
  return out;
}

const themeText = (name, colors) => [`# ${name}: GILB's built-in Modern theme (firmware/theme/themes_builtin.c)`,
  ...KEYS.map((k) => `${k}=${colors[k]}`)].join('\r\n') + '\r\n';
const retroText = (b) => [`# ${b.name}: GILB's built-in Retro theme (firmware/theme/themes_builtin.c)`,
  `glass=${b.glass}`, `ink=${b.ink}`, `highlight=${b.highlight}`].join('\r\n') + '\r\n';
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** Everything the script writes, in memory: { 'relative/path': text }. */
export function exportBuiltins(firmwareDir) {
  const read = (p) => fs.readFileSync(path.join(firmwareDir, p), 'utf8');
  const modern = readModern(read('firmware/theme/themes_builtin.c'));
  const retro = readRetro(read('firmware/theme/themes_builtin.c'));
  const layouts = readLayouts(read('firmware/ui/layout_text.c'));

  const files = {};
  files['src/builtins.gen.js'] = `// GENERATED by scripts/export-builtins.mjs from the GILB firmware: don't edit. Run \`npm run builtins\`
// after a change to firmware/theme/themes_builtin.c or firmware/ui/layout_text.c.

/** The Modern built-in themes, in the player's order: [{ name, colors: { key: '#RRGGBB' } }]. */
export const BUILTIN_THEMES = ${JSON.stringify(modern, null, 2)};

/** The Retro built-in themes: [{ name, glass, ink, highlight }]. */
export const BUILTIN_RETRO = ${JSON.stringify(retro, null, 2)};

/** The built-in layouts' text, as the player has it. */
export const BUILTIN_LAYOUTS = ${JSON.stringify(layouts, null, 2)};
`;
  const starters = [];
  for (const [look, list, layout] of [['modern', modern, 'Modern'], ['retro', retro, 'Retro']]) {
    files[`gallery/starters/${look}/built-in.layout.txt`] = layouts[layout];
    for (const b of list) {
      const id = `${look}-${slug(b.name)}`;
      files[`gallery/starters/${look}/${slug(b.name)}.theme.txt`] = look === 'modern' ? themeText(b.name, b.colors) : retroText(b);
      starters.push({
        id, name: b.name, look, starter: true,
        theme: { builtin: b.name, file: `${look}/${slug(b.name)}.theme.txt` },
        layout: { builtin: true, file: `${look}/built-in.layout.txt` },
        about: `GILB's built-in ${look === 'modern' ? 'Modern' : 'Retro'} theme ${b.name}, with the ${layout} look's built-in layout.`,
        author: { name: 'GILB' }, license: 'CC0-1.0', version: 1, minFirmware: MIN_FIRMWARE, tags: ['built-in'], status: 'live',
      });
    }
  }
  files['gallery/starters/starters.json'] = JSON.stringify(starters, null, 2) + '\n';
  return files;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const fi = args.indexOf('--firmware');
  const fw = path.resolve(fi >= 0 ? args[fi + 1] : path.join(HERE, '..', 'ReChord'));
  const files = exportBuiltins(fw);
  let differ = 0;
  for (const [rel, text] of Object.entries(files)) {
    const full = path.join(HERE, rel);
    const old = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
    if (old === text) continue;
    differ++;
    if (args.includes('--check')) { console.log(`differs: ${rel}`); continue; }
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
    console.log(`wrote ${rel}`);
  }
  if (args.includes('--check') && differ) process.exit(1);
  console.log(differ ? `${differ} file(s) ${args.includes('--check') ? 'differ' : 'written'}` : 'all up to date');
}
