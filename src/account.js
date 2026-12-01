// The signed-in maker (docs/PLAN.md 7): who they are (/api/me), their uploads (/api/my, the "My uploads" page),
// the share box in the editor's Finish step, and the top bar's sign-in / sign-out. Signing in is Discord's
// (server/app.js); nothing here sees a token.
import { esc, render, toast } from './app.js';

export const acct = { me: null, my: null, loading: false, busy: false, status: '' };

export async function loadMe(force = false) {
  if (acct.loading || (acct.me && !force)) return;
  acct.loading = true;
  try {
    const r = await fetch('/api/me', { credentials: 'same-origin' });
    acct.me = r.ok ? await r.json() : { signedIn: false, signinReady: false };
    acct.my = acct.me.signedIn ? await (await fetch('/api/my', { credentials: 'same-origin' })).json().catch(() => []) : null;
  } catch {
    acct.me = { signedIn: false, signinReady: false };   // (no server: the dev server, or offline)
  }
  acct.loading = false;
  render();
}

const send = async (method, url, body) => {
  const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `HTTP ${r.status}`), { issues: j.issues, invite: j.invite });
  return j;
};

// ---- the top bar ----
export function accountBox() {
  const m = acct.me;
  if (!m?.signedIn) return m?.signinReady ? '<a class="btn ghost small" href="/auth/discord?return=create">Sign in</a>' : '';
  return `<div class="acct">
      <a href="#mine" class="btn ghost small" title="Your uploads">${esc(m.user.name)}</a>
      ${m.admin ? '<a class="btn ghost small" href="/admin">Approvals</a>' : ''}
      <button type="button" class="btn ghost small" data-action="signout">Sign out</button></div>`;
}

export async function signOut() {
  try { await send('POST', '/auth/logout'); } catch { /* (gone anyway) */ }
  acct.me = { signedIn: false, signinReady: true };
  acct.my = null;
  render();
}

// ---- the share box (the editor's Finish step) ----
/** b: { name, look, ok (the files pass the checks) }. */
export function shareHtml(b) {
  const m = acct.me;
  if (!m) return '';
  const head = '<h3>Share in the Gallery <a class="faint small-link" href="#how-to-share">How to share</a></h3>';
  if (!m.signedIn) {
    return m.signinReady ? `<div class="sub-card">${head}<p class="hint">Share it with everyone: sign in with Discord (members of the GILB
      Testers server). You approve nothing here: GILB's team checks each upload before it's listed.</p>
      <a class="btn small" href="/auth/discord?return=create">Sign in with Discord</a></div>` : '';
  }
  if (!m.member) {
    return `<div class="sub-card">${head}<p class="hint">Uploading is for members of GILB Testers, the GILB Discord.
      <a href="${esc(m.invite)}" target="_blank" rel="noopener">Join here</a>, then sign in again.</p>
      <a class="btn small" href="/auth/discord?return=create">Sign in again</a></div>`;
  }
  const own = (acct.my || []).find((x) => x.name.toLowerCase() === b.name.toLowerCase() && (x.status === 'pending' || x.status === 'live'));
  if (!own && !m.canUpload) {
    return `<div class="sub-card">${head}<p class="hint">You have ${m.count} uploads waiting or live (the limit is ${m.cap}). Delete one in
      <a href="#mine">My uploads</a>, or ask for the Theme maker role in GILB Testers.</p></div>`;
  }
  return `<div class="sub-card" id="share">${head}
    <p class="hint">${own ? `Upload this as a new version of your “${esc(own.name)}” (${own.status === 'live' ? 'the live one stays up until it’s approved' : 'it replaces the waiting one'}).`
      : `${m.themeMaker ? 'Theme maker: no upload limit.' : `${m.count} of ${m.cap} uploads used.`} It’s listed once it’s approved, and posted in #theme-gallery.`}</p>
    <label class="field">One line about it <span class="faint">(140 characters, no links)</span>
      <input class="input" id="share-about" maxlength="140" autocomplete="off" value="${esc(acct.about ?? own?.about ?? '')}"></label>
    <label class="field">Tags <span class="faint">(up to 5, commas between)</span>
      <input class="input" id="share-tags" maxlength="110" autocomplete="off" value="${esc(acct.tags ?? (own?.tags || []).join(', '))}"></label>
    <label class="check-row"><input type="checkbox" id="share-cc0"> I made this (or remixed a CC0 bundle) and give it away under CC0 1.0.</label>
    <button type="button" class="btn ${own ? '' : 'primary'} block" id="share-go" ${b.ok ? '' : 'disabled title="Fix the issues above first"'}>
      ${own ? 'Upload the new version' : 'Upload for approval'}</button>
    <div class="status" id="share-status" role="status">${esc(acct.status)}</div></div>`;
}

/** getPayload(): { look, name, theme, layout, preview } for the bundle in the editor. */
export function setupShare(getPayload) {
  const $ = (id) => document.getElementById(id);
  $('share-about')?.addEventListener('input', (e) => { acct.about = e.target.value; });
  $('share-tags')?.addEventListener('input', (e) => { acct.tags = e.target.value; });
  $('share-go')?.addEventListener('click', async () => {
    const st = (s) => { acct.status = s; const el = $('share-status'); if (el) el.textContent = s; };
    if (!$('share-cc0').checked) return st('Tick the CC0 box first: shared bundles are free for anyone.');
    if (acct.busy) return;
    acct.busy = true;
    st('Uploading…');
    const p = { ...getPayload(), about: $('share-about').value.trim(), cc0: true,
      tags: $('share-tags').value.split(',').map((t) => t.trim()).filter(Boolean) };
    const own = (acct.my || []).find((x) => x.name.toLowerCase() === p.name.toLowerCase() && (x.status === 'pending' || x.status === 'live'));
    try {
      await send(own ? 'PUT' : 'POST', own ? `/api/uploads/${own.id}` : '/api/uploads', p);
      acct.status = own ? '✓ New version sent: it waits for approval (My uploads shows it).' : '✓ Uploaded: it waits for approval. My uploads shows where it is.';
      acct.about = acct.tags = undefined;
      acct.busy = false;
      await loadMe(true);
    } catch (err) {
      acct.busy = false;
      st(`${err.message}${err.issues ? ' ' + err.issues.map((i) => i.msg).join(' ') : ''}`);
    }
  });
}

// ---- My uploads ----
const STATUS = { pending: 'Waiting for approval', live: 'Live in the gallery', rejected: 'Not approved', removed: 'Taken down' };
export function renderMine() {
  const m = acct.me;
  if (!m) return '<p class="muted">Loading…</p>';
  if (!m.signedIn) {
    return `<h1 class="page-title">My uploads</h1><div class="card empty-gal">Sign in with Discord to see your uploads.
      <p><a class="btn small" href="/auth/discord?return=mine">Sign in with Discord</a></p></div>`;
  }
  const list = acct.my || [];
  return `<div class="gal-head"><div><h1 class="page-title">My uploads</h1>
      <p class="muted" style="margin:4px 0 0">${m.themeMaker ? 'Theme maker: no limit.' : `${m.count} of ${m.cap} uploads waiting or live.`}
        Make or change one in <a href="#create">Create</a> (its Finish step uploads it).</p></div></div>
    ${list.length ? `<div class="mine">${list.map((b) => `<div class="mine-row">
        <img src="${b.status === 'live' ? esc(b.preview) : ''}" alt="" ${b.status === 'live' ? '' : 'hidden'}>
        <div class="mine-info"><b>${esc(b.name)}</b> <span class="tag">${b.look === 'retro' ? 'Retro' : 'Modern'}</span>
          <div class="muted">${STATUS[b.status] || b.status}${b.pendingVersion ? ' · a new version is waiting for approval' : ''}${b.version > 1 ? ` · version ${b.version}` : ''}</div>
          ${b.reason ? `<div class="issue wn">${esc(b.reason)}</div>` : ''}</div>
        <div class="row">${b.status === 'live' ? `<a class="btn small" href="#gallery/${esc(b.id)}">View</a>` : ''}
          <button type="button" class="btn small danger" data-mine-del="${esc(b.id)}">Delete</button></div></div>`).join('')}</div>`
      : '<div class="card empty-gal">Nothing yet. Make a bundle in Create; its Finish step uploads it.</div>'}
    <div class="status" id="mine-status">${esc(acct.status)}</div>`;
}

export function setupMine() {
  loadMe();
  for (const b of document.querySelectorAll('[data-mine-del]')) {
    b.addEventListener('click', async () => {
      const it = (acct.my || []).find((x) => x.id === b.dataset.mineDel);
      if (!it || !confirm(`Delete “${it.name}”${it.status === 'live' ? ' from the gallery' : ''}? This frees one of your uploads.`)) return;
      try {
        await send('DELETE', `/api/uploads/${it.id}`);
        toast(`Deleted ${it.name}.`);
        await loadMe(true);
      } catch (err) { toast(err.message, 5000); }
    });
  }
}

export async function report(id, why) { return send('POST', `/api/report/${id}`, { why }); }
