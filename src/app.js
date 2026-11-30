// What the page's parts share: the open player, rendering, small helpers.
import { ensureWritePermission } from './player.js';

export const state = {
  root: null,                    // the open player's (or folder's) directory handle
  fw: { id: null },              // fw.id 'rechord' when the folder is a GILB player (GILB.CFG or a GILB folder)
};

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let renderFn = () => {};
/** main.js sets the page's render; the editors call render() after a change. */
export const setRender = (fn) => { renderFn = fn; };
export const render = () => renderFn();

export function toast(msg, ms = 3200) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), ms);
}

export async function needWrite() {
  const ok = await ensureWritePermission(state.root);
  if (!ok) toast('Permission to edit files was not granted.');
  return ok;
}
