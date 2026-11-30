// The player on the computer (File System Access): open it, find GILB on it, read, write and delete
// files. Copied from Echo Library's src/fsops.js and main.js (which keeps its own for music).

/** Can this browser open folders and write to them? (Chrome, Edge, Opera on a computer.) */
export const canOpenFolders = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

/** The folder relDir ('GILB/THEMES') under root; create: make the folders that are missing. */
export async function getDir(root, relDir, create = false) {
  let d = root;
  for (const part of relDir.split('/').filter(Boolean)) {
    d = await d.getDirectoryHandle(part, { create });
  }
  return d;
}

/** A file's text, or null when it isn't there. */
export async function readTextFile(root, name) {
  try {
    const h = await root.getFileHandle(name);
    return await (await h.getFile()).text();
  } catch {
    return null;
  }
}

export async function writeFileData(handle, data) {
  const w = await handle.createWritable();
  await w.write(data);
  await w.close();
}

export async function ensureWritePermission(handle) {
  const opts = { mode: 'readwrite' };
  if ((await handle.queryPermission?.(opts)) === 'granted') return true;
  return (await handle.requestPermission?.(opts)) === 'granted';
}

/** Is this folder a GILB player's internal storage? (its settings file or its GILB folder; the old names too) */
export async function isGilbPlayer(root) {
  const has = async (name, dir) => {
    try { await (dir ? root.getDirectoryHandle(name) : root.getFileHandle(name)); return true; } catch { return false; }
  };
  return (await has('GILB.CFG')) || (await has('GILB', true)) || (await has('RECHORD.CFG')) || (await has('RECHORD', true));
}

/** Ask for the player's folder; null when the user cancels. */
export async function pickPlayer() {
  try {
    return await window.showDirectoryPicker({ id: 'gilbs-land', mode: 'readwrite' });
  } catch (e) {
    if (e.name === 'AbortError') return null;
    throw e;
  }
}

/** The .txt files in a folder of the player: [{ name, file }] by name; [] when the folder isn't there. */
export async function listTxt(root, relDir) {
  const found = [];
  try {
    const d = await getDir(root, relDir);
    for await (const [file, h] of d.entries()) {
      if (h.kind === 'file' && /\.txt$/i.test(file) && !file.startsWith('.')) found.push({ name: file.slice(0, -4), file });
    }
  } catch { /* no folder yet */ }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

/** A download of text (the fallback where the browser can't write to the player). */
export function downloadText(fileName, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
