// GILB's Land: the page (docs/PLAN.md). Two views: Create, the bundle editor (phase 3: a theme and its layout
// together), and Gallery (#gallery, phase 4); the player opened here to save, list and delete files.
import { state, esc, setRender, toast } from './app.js';
import { canOpenFolders, pickPlayer, isGilbPlayer } from './player.js';
import { bun, renderBundle, setupBundle, loadDraft, startFromStarter } from './bundle.js';
import { renderGallery, setupGallery, gal, remixLink } from './galleryPage.js';
import { acct, loadMe, accountBox, signOut, renderMine, setupMine } from './account.js';
import { renderHowto } from './howto.js';

// #create, #gallery, #gallery/<id> (one bundle: the Discord posts link there), #mine (My uploads), #how-to-share
const page = () => (location.hash.startsWith('#gallery') ? 'gallery' : location.hash === '#mine' ? 'mine'
  : location.hash === '#how-to-share' ? 'howto' : 'create');
function followHash() {
  const r = location.hash.match(/^#remix\/([a-z0-9-]+)$/);   // (a gallery bundle's editor link: Copy editor link)
  if (r) return remixLink(r[1]);
  const m = location.hash.match(/^#gallery\/([a-z0-9-]+)$/);
  if (m) { gal.open = m[1]; gal.screen = 'np'; }
  else if (location.hash === '#gallery') gal.open = null;
}

const app = document.getElementById('app');

const isBrave = !!navigator.brave;
const isPhone = navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);   // (iPads say they're Macs)

const LOGO = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#121316" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A4.6 4.6 0 0 0 21 9.8C21 6 17 3 12 3z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/></svg>';

const ECHO_LIBRARY = 'https://musicorganizer-production.up.railway.app/';

function playerBox() {
  if (state.root) {
    const gilb = state.fw.id === 'rechord';
    return `<div class="player-pill" title="${gilb ? 'GILB player connected' : 'No GILB found in this folder: nothing is saved here'}">
        <span class="dot ${gilb ? '' : 'off'}"></span><b>${esc(state.root.name || 'Player')}</b>${gilb ? '' : '<span class="faint">no GILB</span>'}
        <button class="btn ghost small" data-action="pick">Change</button>
        <button class="btn ghost small" data-action="close" aria-label="Disconnect">✕</button>
      </div>`;
  }
  if (canOpenFolders) return '<button class="btn small primary" data-action="pick">Connect player</button>';
  return '';
}

function notice() {
  if (state.root || canOpenFolders) return '';
  const why = isBrave
    ? 'Brave turns folder access off by default: enable <span class="mono">brave://flags/#file-system-access-api</span>, restart Brave and reload, or use Chrome or Edge.'
    : isPhone
      ? 'This browser can’t write to the player. Make and download themes here, then copy them to the player from a computer.'
      : 'This browser can’t write to the player (use Chrome or Edge on a computer for that). You can still make and download themes and layouts.';
  return `<div class="warn">${why}</div>`;
}

function render() {
  app.innerHTML = `
    <header class="topbar"><div class="topbar-in">
      <div class="brand"><span class="logo">${LOGO}</span>GILB’s Land</div>
      <nav class="nav" aria-label="Sections">
        <a href="#create" ${page() === 'create' ? 'aria-current="page"' : ''}>Create</a>
        <a href="#gallery" ${page() === 'gallery' ? 'aria-current="page"' : ''}>Gallery</a>
        ${acct.me?.signedIn ? `<a href="#mine" ${page() === 'mine' ? 'aria-current="page"' : ''}>My uploads</a>` : ''}
        <a href="#how-to-share" ${page() === 'howto' ? 'aria-current="page"' : ''}>How to share</a>
      </nav>
      <span class="spacer"></span>
      ${accountBox()}
      ${playerBox()}
    </div></header>
    <main class="page">
      ${notice()}
      ${page() === 'gallery' ? renderGallery() : page() === 'mine' ? renderMine() : page() === 'howto' ? renderHowto() : renderBundle()}
      <p class="foot">Themes and layouts for <b>GILB</b>, the firmware for the SNOWSKY Echo Mini. Made in your browser; nothing is
        uploaded unless you share it. Covers, tags and playlists: <a href="${ECHO_LIBRARY}" target="_blank" rel="noopener">Echo Library</a>.</p>
    </main>`;
  if (page() === 'gallery') setupGallery();
  else if (page() === 'mine') setupMine();
  else if (page() === 'howto') { /* (links only) */ }
  else setupBundle();
}
setRender(render);
window.addEventListener('hashchange', () => { followHash(); render(); window.scrollTo({ top: 0 }); });

app.addEventListener('click', async (e) => {
  const el = e.target.closest('button[data-action]');
  if (!el) return;
  if (el.dataset.action === 'pick') {
    let root;
    try {
      root = await pickPlayer();
    } catch (err) {
      return toast(`Couldn’t open the folder: ${err.message}`);
    }
    if (!root) return;
    state.root = root;
    state.fw = { id: (await isGilbPlayer(root)) ? 'rechord' : null };
    if (!state.fw.id) toast('No GILB found there (no GILB.CFG or GILB folder). Pick the player’s internal storage.', 5000);
    render();
  } else if (el.dataset.action === 'signout') {
    signOut();
  } else if (el.dataset.action === 'close') {
    state.root = null;
    state.fw = { id: null };
    render();
  }
});

loadDraft();
followHash();
loadMe();
// ?look=retro starts a Retro bundle (links from Echo Library and the GILB site)
const look = new URLSearchParams(location.search).get('look');
if (look === 'retro' && bun.look !== 'retro') { startFromStarter('retro', 'LCD'); bun.from = 's:retro:LCD'; }
render();
