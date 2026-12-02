// Installing a bundle on the open player (docs/PLAN.md 6.4): used by the editor's Save to player and the
// gallery's Add to player. Decides for both files before writing either (gallery.js installPlan), writes
// them, then GILB/LOOK.TXT, which the player applies after the USB session (GILB 2026-12-01 on).
import { getDir, listTxt, readTextFile, writeFileData } from './player.js';
import { installPlan, themeDirOf, lookFileText, LOOK_DIR, LOOK_FILE } from './gallery.js';
import { LAYOUT_DIR } from './layouts.js';
import { PHOTO_DIR } from './photo.js';

/**
 * b: { name, look, themeText (null: a built-in theme), layoutText (null: Built-in), selectTheme (the
 * theme's name for LOOK.TXT: the bundle's, or a built-in's), select (write LOOK.TXT), photo (the idle screen's
 * .RGB bytes, or null) and photoFile (its name in GILB/PHOTOS) }.
 * askReplace(dirs): true to replace files of that name already there (with other bytes).
 * Returns { full } (a folder is full: nothing written), { cancelled }, or { wrote, switched, switchError }.
 * A dead folder handle (the player went away) throws: the caller says so.
 */
export async function installBundle(root, b, askReplace) {
  const dirs = [...(b.themeText != null ? [themeDirOf(b.look)] : []), ...(b.layoutText != null ? [LAYOUT_DIR] : [])];
  const onPlayer = {};
  for (const dir of dirs) {                               // (each folder's files; the text of the one of this name)
    const list = await listTxt(root, dir);
    const same = list.find((p) => p.name.toLowerCase() === b.name.toLowerCase());
    if (same) same.text = await readTextFile(await getDir(root, dir), same.file);
    onPlayer[dir] = list;
  }
  const plan = installPlan({ name: b.name, look: b.look, themeText: b.themeText, layoutText: b.layoutText }, onPlayer);
  if (plan.full.length) return { full: plan.full[0] };
  if (plan.replace.length && !(await askReplace(plan.replace))) return { cancelled: true };
  for (const w of plan.writes) {
    const d = await getDir(root, w.dir, true);
    if (w.remove) await d.removeEntry(w.remove);
    await writeFileData(await d.getFileHandle(w.file, { create: true }), w.text);
  }
  if (b.photo) {                                         // the idle screen's photo (photo.js), named as its theme
    await writeFileData(await (await getDir(root, PHOTO_DIR, true)).getFileHandle(b.photoFile, { create: true }), b.photo);
  }
  let switched = false, switchError = null;
  if (b.select) {                                        // (its own try: the files are saved whatever happens here)
    try {
      const text = lookFileText({ look: b.look, theme: b.selectTheme, layout: b.layoutText != null ? b.name : null });
      await writeFileData(await (await getDir(root, LOOK_DIR, true)).getFileHandle(LOOK_FILE, { create: true }), text);
      switched = true;
    } catch (err) {
      if (err?.name === 'NotFoundError' || err?.name === 'NotReadableError') throw err;
      switchError = err;
    }
  }
  return { wrote: plan.writes.length + (b.photo ? 1 : 0), switched, switchError };
}
