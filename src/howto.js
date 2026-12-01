// GILB's Land: the "How to share" page (#share; docs/PLAN.md section 10).
import { acct } from './account.js';

const INVITE = 'https://discord.gg/v25caFa5RT';

export function renderHowto() {
  const signedIn = acct.me?.signedIn;
  return `
    <div class="howto">
      <h1 class="page-title">How to share</h1>
      <p class="muted lead">Share a bundle (a colour theme and its layout) in the Gallery, so anyone can put it on their player in
        one click.</p>

      <section class="card">
        <h2>Steps</h2>
        <ol class="steps">
          <li><b>Join GILB Testers</b>, the GILB Discord, if you haven’t: <a href="${INVITE}" target="_blank" rel="noopener">join here</a>.
            Uploads are for its members.</li>
          <li><b>Make or remix a bundle</b> in <a href="#create">Create</a>, or press Remix on any bundle in the
            <a href="#gallery">Gallery</a>. Keep the built-in layout if you only changed the colours.</li>
          <li><b>Go to the Finish step</b> and ${signedIn ? 'find' : 'press <b>Sign in with Discord</b> in'} the “Share in the Gallery”
            box.</li>
          <li><b>Add one line about it</b> (140 characters, no links) and up to 5 tags, tick the CC0 box, and press
            <b>Upload for approval</b>. If the editor lists problems, fix them first.</li>
          <li><b>Wait for approval.</b> Once it’s approved it shows in the Gallery and is posted in #theme-gallery.
            If it isn’t, <a href="#mine">My uploads</a> says why; fix it and upload again.</li>
        </ol>
        <p class="hint">You can have <b>2 uploads</b> waiting or live at a time. Delete one in My uploads to make room, or ask for
          the <b>Theme maker</b> role in GILB Testers for no limit. To change a bundle you shared, open it in Create under the
          same name and upload again: the live one stays up until the new version is approved.</p>
      </section>

      <section class="card">
        <h2>What gets approved</h2>
        <ul>
          <li>Every screen reads well: no text you can’t see, no clashing colours (check the Colour check).</li>
          <li>Something of your own, not a near-copy of a starter or another bundle.</li>
          <li>A decent name and description: no brand names, nothing aimed at anyone.</li>
          <li>A layout made for its Look that works on the player.</li>
        </ul>
        <p class="hint">See something that shouldn’t be there? Open it in the Gallery and press <b>Report</b>.</p>
      </section>

      <section class="card">
        <h2>Licence</h2>
        <p>Everything shared here is <b>CC0 1.0</b>: free for anyone to use, change and share, with no credit needed. The Gallery
          still shows the maker’s name. Remixing a gallery bundle is fine; saying so in its description is polite.</p>
      </section>

      <section class="card">
        <h2>Making files by hand</h2>
        <p class="hint">The editor follows all of these; they matter only for files you write yourself.</p>
        <ul>
          <li>A bundle is one name, one Look (Modern or Retro), a theme file and a layout file, both <span class="mono">&lt;Name&gt;.txt</span>.
            One of them may be the built-in, not both.</li>
          <li>Names: letters, digits, spaces, <span class="mono">-</span> and <span class="mono">_</span>; 23 characters at most; not
            a built-in’s name (Classic, Paper, Night, Contrast, Pink, LCD, Amber, Green LCD, Mono) and not <span class="mono">Built-in</span>.</li>
          <li>Comments go on their own line, starting with <span class="mono">#</span>. A comment after a value makes the player skip
            that line.</li>
          <li>Plain text (UTF-8, no byte-order mark), 1023 bytes at most for a theme.</li>
          <li>Modern themes: all 25 colour keys once each, as <span class="mono">#RRGGBB</span>. Retro themes: only
            <span class="mono">glass</span>, <span class="mono">ink</span> and <span class="mono">highlight</span>.</li>
          <li>Layouts: the sections in <a href="https://github.com/AlanRSV/GILB/blob/main/docs/LAYOUTS.md" target="_blank"
            rel="noopener">LAYOUTS.md</a>, nothing else.</li>
        </ul>
        <p class="hint">The player lists up to 11 Modern and 6 Retro theme files, and 8 layout files.</p>
      </section>

      <section class="card">
        <h2>What the site keeps</h2>
        <ul>
          <li>Making, saving to your player and downloading all happen in your browser; nothing is sent anywhere.</li>
          <li>Signing in with Discord keeps your Discord ID, your name and a sign-in token for 30 days (or until you sign out), only
            to check that you’re in GILB Testers and whether you have the Theme maker role.</li>
          <li>An upload keeps its files, its description, tags and preview picture, and your Discord name as its maker. Deleting
            it in My uploads takes it out of the Gallery and deletes its #theme-gallery post.</li>
        </ul>
      </section>
    </div>`;
}
