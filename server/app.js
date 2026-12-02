// GILB's Land's server (docs/PLAN.md 7): the built site, Discord sign-in, the gallery's uploads with the
// user's approval, and the two webhook posts. No dependencies (node:http, node:crypto, fetch).
//
//   GET  /api/bundles, /api/bundles/:id/preview.png     the live bundles (public); /photo.jpg its idle photo, /cover.jpg its cover
//   GET  /auth/discord, /auth/discord/callback; POST /auth/logout
//   GET  /api/me, /api/my                               who is signed in, may they upload; their bundles
//   POST /api/uploads; PUT /api/uploads/:id; DELETE /api/uploads/:id; POST /api/report/:id
//   GET  /admin, /admin/preview/:id, /admin/export; POST /admin/approve|reject|remove/:id   (ADMIN_ID only)
//   POST /discord/interactions                          the queue's buttons (phase 5b; signed by Discord)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.js';
import * as discord from './discord.js';
import { lintBundle } from '../src/gallerylint.js';
import { BUILTINS, RETRO_BUILTINS, parseThemeFile, parseRetroFile, retroDerive, to565, from565 } from '../src/themes.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
};
const SECURITY = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY' };
const SAMPLE_COVERS = ['sunset', 'night', 'ocean'];    // (layouts.js COVERS: the editor's samples; stripes is the default)
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const imageType = (buf) => (buf[0] === 0xFF && buf[1] === 0xD8 ? 'image/jpeg' : 'image/png');   // (a preview: the sheet's JPEG, or an older PNG)
const MIN_FIRMWARE = 'v2026.11.25';
const INVITE = 'https://discord.gg/v25caFa5RT';

export function configFromEnv(env = process.env) {
  const n = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
  return {
    dist: env.DIST || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist'),
    dataDir: env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.resolve('data')),
    baseUrl: (env.BASE_URL || 'https://gilbs-land-production.up.railway.app').replace(/\/$/, ''),
    clientId: env.DISCORD_CLIENT_ID || '', clientSecret: env.DISCORD_CLIENT_SECRET || '',
    guildId: env.DISCORD_GUILD_ID || '', makerRole: env.THEME_MAKER_ROLE_ID || '', adminId: env.ADMIN_ID || '',
    webhook: env.DISCORD_WEBHOOK_URL || '', queueWebhook: env.DISCORD_QUEUE_WEBHOOK_URL || '',
    botToken: env.DISCORD_BOT_TOKEN || '', publicKey: env.DISCORD_PUBLIC_KEY || '', queueChannel: env.DISCORD_QUEUE_CHANNEL_ID || '',
    sessionSecret: env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
    api: env.DISCORD_API || 'https://discord.com/api/v10', authorizeUrl: env.DISCORD_AUTHORIZE || 'https://discord.com/oauth2/authorize',
    cap: n(env.UPLOAD_CAP, 2), minAgeDays: n(env.MIN_ACCOUNT_DAYS, 7),
    perHour: n(env.UPLOADS_PER_HOUR, 5), perDay: n(env.UPLOADS_PER_DAY, 20), ipPerHour: n(env.WRITES_PER_IP_HOUR, 30),
    signinsPerHour: n(env.SIGNINS_PER_IP_HOUR, 20), mockBundles: env.MOCK_BUNDLES || '',
  };
}

export function createApp(cfg) {
  const store = openStore(cfg.dataDir);
  const sign = (v) => `${v}.${crypto.createHmac('sha256', cfg.sessionSecret).update(v).digest('base64url').slice(0, 32)}`;
  const unsign = (s) => { const i = String(s || '').lastIndexOf('.'); const v = s?.slice(0, i); return i > 0 && sign(v) === s ? v : null; };
  const cookies = (req) => Object.fromEntries(String(req.headers.cookie || '').split(';').map((c) => c.trim().split('=').map(decodeURIComponent)).filter((p) => p[0]));
  const secure = cfg.baseUrl.startsWith('https:') ? '; Secure' : '';
  const cookie = (name, value, maxAge) => `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;

  // ---- rate limits (in memory: a restart forgets them, which is fine) ----
  const hits = new Map();
  function limited(key, max, ms) {
    const now = Date.now(), list = (hits.get(key) || []).filter((t) => now - t < ms);
    if (list.length >= max) { hits.set(key, list); return true; }
    list.push(now);
    hits.set(key, list);
    return false;
  }

  // ---- responses ----
  const send = (res, code, body, type = 'text/plain; charset=utf-8', extra = {}) => {
    res.writeHead(code, { 'Content-Type': type, ...SECURITY, ...extra });
    res.end(body);
  };
  const json = (res, code, obj, extra = {}) => send(res, code, JSON.stringify(obj), TYPES['.json'], { 'Cache-Control': 'no-store', ...extra });
  const fail = (res, code, error, more = {}) => json(res, code, { error, ...more });
  const redirect = (res, to, extra = {}) => { res.writeHead(302, { Location: to, ...SECURITY, ...extra }); res.end(); };
  const notFound = (res) => send(res, 404, 'Not found');

  async function rawBody(req, max) {
    const chunks = [];
    let n = 0;
    for await (const c of req) {
      n += c.length;
      if (n > max) throw Object.assign(new Error('too large'), { code: 413 });
      chunks.push(c);
    }
    return Buffer.concat(chunks);
  }
  async function body(req, max = 640 * 1024) {        // (a preview picture and an idle photo JPEG, both base64)
    const raw = await rawBody(req, max);
    try { return JSON.parse(raw.toString('utf8') || '{}'); } catch { throw Object.assign(new Error('not JSON'), { code: 400 }); }
  }
  const sameOrigin = (req) => {
    const o = req.headers.origin;
    return !o || o === cfg.baseUrl || o === new URL(cfg.baseUrl).origin;
  };
  const ip = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

  // ---- sessions ----
  function sessionOf(req) {
    const sid = unsign(cookies(req).gl_sid);
    const s = sid && store.session(sid);
    return s ? { sid, ...s } : null;
  }
  /** The signed-in user's membership, asked now (a removed role or a member who left is seen at once). */
  async function checkMember(s) {
    if (cfg.botToken) {                                     // (phase 5b: the bot asks; no user token needed)
      const bm = await discord.botMember(cfg, s.user.id);
      return { member: bm.member, maker: bm.member && !!cfg.makerRole && bm.roles.includes(cfg.makerRole) };
    }
    if (!s.access) return { member: false, maker: false, expired: true };
    let m = await discord.membership(cfg, s.access);
    if (m.expired && s.refresh) {
      const t = await discord.refresh(cfg, s.refresh);
      Object.assign(s, { access: t.access, refresh: t.refresh, expires: t.expires });
      store.saveSession(s.sid, { user: s.user, access: s.access, refresh: s.refresh, expires: s.expires });
      m = await discord.membership(cfg, s.access);
    }
    if (m.expired) return { member: false, maker: false, expired: true };
    return { member: m.member, maker: m.member && !!cfg.makerRole && m.roles.includes(cfg.makerRole) };
  }

  // ---- bundles ----
  const counted = (uid) => [...store.bundles.values()].filter((b) => b.author.discordId === uid && (b.status === 'pending' || b.status === 'live'));
  const takenNames = (except) => [...store.bundles.values()]
    .filter((b) => b.id !== except && (b.status === 'pending' || b.status === 'live')).map((b) => b.name);
  const publicBundle = (b) => ({ id: b.id, name: b.name, look: b.look, status: b.status, added: b.added, updated: b.updated,
    version: b.version, author: { name: b.author.name }, about: b.about, tags: b.tags, theme: b.theme, layout: b.layout,
    license: b.license, minFirmware: b.minFirmware, preview: `/api/bundles/${b.id}/preview.png`,
    photo: b.photo ? `/api/bundles/${b.id}/photo.jpg` : null,
    cover: b.cover === 'own' ? `/api/bundles/${b.id}/cover.jpg` : null, coverSample: SAMPLE_COVERS.includes(b.cover) ? b.cover : null });
  const mine = (b) => ({ ...publicBundle(b), reason: b.reason || '', pendingVersion: !!b.next });
  function accentOf(b) {                                   // (the embed's colour: Modern's accent, Retro's ink)
    try {
      if (b.look === 'retro') {
        const c = b.theme.text != null ? parseRetroFile(b.theme.text).colors : RETRO_BUILTINS.find((x) => x.name === b.theme.builtin);
        return parseInt(from565(to565(c.ink)).slice(1), 16);
      }
      const c = b.theme.text != null ? parseThemeFile(b.theme.text).colors : BUILTINS.find((x) => x.name === b.theme.builtin).colors;
      return parseInt(from565(to565(c.accent)).slice(1), 16);
    } catch { return 0xf2f2f2; }
  }

  /** The upload's fields checked (7.3 step 4, 7.5): { bundle fields } or throws { code, error, issues }. */
  function checkUpload(p, except) {
    const bad = (error, issues) => { throw Object.assign(new Error(error), { code: 400, issues }); };
    if (p.cc0 !== true) bad('Tick the CC0 box: shared bundles are free for anyone.');
    const look = p.look === 'retro' ? 'retro' : p.look === 'modern' ? 'modern' : bad('Its Look is Modern or Retro.');
    const theme = typeof p.theme?.text === 'string' ? { text: p.theme.text } : typeof p.theme?.builtin === 'string' ? { builtin: p.theme.builtin } : null;
    const layout = typeof p.layout?.text === 'string' ? { text: p.layout.text } : p.layout?.builtin === true ? { builtin: true } : null;
    if (!theme || !layout) bad('A theme and a layout (each its own, or a built-in).');
    const about = String(p.about ?? '').trim();
    if (about.length > 140) bad('The description: 140 characters at most.');
    if (/https?:|www\.|discord\.gg/i.test(about)) bad('No links in the description.');
    const tags = Array.isArray(p.tags) ? p.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean) : [];
    if (tags.length > 5 || tags.some((t) => t.length > 20 || !/^[a-z0-9 -]+$/.test(t))) bad('Up to 5 tags, each 20 letters, digits or - at most.');
    const name = String(p.name ?? '');
    const lint = lintBundle({ name, look, theme, layout }, takenNames(except));
    if (lint.errors.length) bad('Fix the files first.', lint.errors);
    let png = null;                                       // the preview: a small PNG (before the sheet), or the sheet's JPEG
    if (typeof p.preview === 'string' && p.preview.startsWith('data:image/png;base64,')) {
      png = Buffer.from(p.preview.slice(22), 'base64');
      if (png.length > 60 * 1024 || !png.subarray(0, 8).equals(PNG_SIG)) bad('The preview picture is not a small PNG.');
    } else if (typeof p.preview === 'string' && p.preview.startsWith('data:image/jpeg;base64,')) {
      png = Buffer.from(p.preview.slice(23), 'base64');
      if (png.length > 240 * 1024 || !(png[0] === 0xFF && png[1] === 0xD8 && png[2] === 0xFF)) bad('The preview picture is not a small JPEG.');
    }
    let jpg = null;                                       // the idle screen's photo: a small JPEG (photo.js), or none
    if (typeof p.photo === 'string' && p.photo.startsWith('data:image/jpeg;base64,')) {
      jpg = Buffer.from(p.photo.slice(23), 'base64');
      if (jpg.length > 80 * 1024 || !(jpg[0] === 0xFF && jpg[1] === 0xD8 && jpg[2] === 0xFF)) bad('The idle screen photo is not a small JPEG.');
    } else if (p.photo != null) bad('The idle screen photo is not a small JPEG.');
    let cover = null, coverJpg = null;                    // the Now Playing cover: the maker's own (a square JPEG), a sample's name, or none
    if (typeof p.cover === 'string' && p.cover.startsWith('data:image/jpeg;base64,')) {
      coverJpg = Buffer.from(p.cover.slice(23), 'base64');
      if (coverJpg.length > 48 * 1024 || !(coverJpg[0] === 0xFF && coverJpg[1] === 0xD8 && coverJpg[2] === 0xFF)) bad('The cover is not a small JPEG.');
      cover = 'own';
    } else if (SAMPLE_COVERS.includes(p.cover)) cover = p.cover;
    else if (p.cover != null && p.cover !== 'stripes') bad('The cover is not a small JPEG.');
    return { name, look, theme, layout, about, tags, png, jpg, cover, coverJpg, warnings: lint.warnings };
  }

  // ---- the posts ----
  const withBot = () => !!(cfg.botToken && cfg.queueChannel);
  const button = (label, id, style) => ({ type: 2, style, label, custom_id: id });
  /** The private notice: from the bot with buttons (phase 5b), else the queue webhook. Its message id is kept
   *  (b.queueMsg) so a decision on the admin page can close it. acts: 'decide' (Approve, Reject) or 'remove'. */
  async function notifyQueue(text, png, b, acts) {
    try {
      if (withBot() && b) {
        const row = acts === 'remove' ? [button('Take down…', `remove:${b.id}`, 4)]
          : [button('Approve', `approve:${b.id}`, 3), button('Reject…', `reject:${b.id}`, 4)];
        const id = await discord.botPost(cfg, cfg.queueChannel, { content: text, allowed_mentions: { parse: [] },
          components: [{ type: 1, components: row }] }, png);
        if (acts !== 'remove') { b.queueMsg = id; store.save(b); }
      } else await discord.post(cfg.queueWebhook, { content: text, allowed_mentions: { parse: [] } }, png);
    } catch (err) { store.log({ what: 'queue post failed', error: err.message }); }
  }
  const outcome = (act, reason, by) => (act === 'approve' ? `✅ Approved by <@${by}>.`
    : act === 'reject' ? `❌ Not approved by <@${by}>: ${reason || 'Not approved.'}` : `🗑️ Taken down by <@${by}>: ${reason || 'Taken down.'}`);
  /** A notice decided elsewhere (the admin page, a delete, a newer version): its buttons go, the outcome is added. */
  async function closeNotice(b, text) {
    if (!withBot() || !b.queueMsg) return;
    const id = b.queueMsg;
    b.queueMsg = null;
    store.save(b);
    try { await discord.botEdit(cfg, cfg.queueChannel, id, { content: text, components: [], allowed_mentions: { parse: [] } }); }
    catch (err) { store.log({ what: 'queue edit failed', error: err.message }); }
  }
  const waiting = () => [...store.bundles.values()].filter((b) => b.status === 'pending' || b.next).length;
  async function announce(b, updated) {
    const png = store.getPreview(b.id);
    const msg = await discord.post(cfg.webhook, {
      content: `${updated ? 'Updated' : 'New'} in the gallery: **${b.name}** by <@${b.author.discordId}>`,
      allowed_mentions: { parse: [] },
      embeds: [{ title: b.name, url: `${cfg.baseUrl}/#gallery/${b.id}`, description: b.about || undefined, color: accentOf(b),
        fields: [{ name: 'Look', value: b.look === 'retro' ? 'Retro' : 'Modern', inline: true },
          { name: 'Layout', value: b.layout.text != null ? 'Its own' : 'Built-in', inline: true }],
        ...(png ? { image: { url: `attachment://${discord.previewName(png)}` } } : {}) }],
    }, png, true);
    return msg?.id || null;
  }

  // ---- decisions (the admin page and the Discord buttons) ----
  /** approve / reject / remove one bundle; throws { code: 409 } when there's nothing to do. */
  async function moderate(b, act, reason, by) {
    const now = new Date().toISOString();
    if (act === 'approve') {
      let updated = false;
      if (b.status === 'live' && b.next) {
        Object.assign(b, { theme: b.next.theme, layout: b.next.layout, about: b.next.about, tags: b.next.tags, look: b.next.look });
        if (b.next.photo) store.movePhoto(b.id); else store.dropPhoto(b.id);
        b.photo = !!b.next.photo;
        if (b.next.cover === 'own') store.moveCover(b.id); else store.dropCover(b.id);
        b.cover = b.next.cover || null;
        b.version += 1;
        b.next = null;
        store.movePreview(b.id);
        updated = true;
      } else if (b.status === 'pending') {
        b.status = 'live';
      } else throw Object.assign(new Error('Nothing to approve: it was decided already.'), { code: 409 });
      b.reason = '';
      b.updated = now;
      try {
        if (updated && b.messageId) await discord.deleteMessage(cfg.webhook, b.messageId);
        b.messageId = await announce(b, updated);
      } catch (err) { store.log({ what: 'public webhook failed', error: err.message }); }
      store.save(b);
    } else if (act === 'reject') {
      if (b.status === 'live' && b.next) b.next = null;   // (a new version refused: the live one stays)
      else if (b.status === 'pending') b.status = 'rejected';
      else throw Object.assign(new Error('Nothing to reject: it was decided already.'), { code: 409 });
      b.reason = reason || 'Not approved.';
      b.updated = now;
      store.save(b);
    } else {
      if (b.status !== 'live') throw Object.assign(new Error('Only a live bundle can be taken down.'), { code: 409 });
      if (b.messageId) await discord.deleteMessage(cfg.webhook, b.messageId).catch(() => {});
      Object.assign(b, { status: 'removed', reason: reason || 'Taken down.', messageId: null, next: null, updated: now });
      store.save(b);
    }
    store.log({ what: act, id: b.id, reason, by });
  }

  // ---- the Discord buttons (phase 5b) ----
  async function interaction(req, res) {
    const raw = await rawBody(req, 64 * 1024);
    if (!discord.verifyInteraction(cfg.publicKey, req.headers['x-signature-ed25519'], req.headers['x-signature-timestamp'], raw)) {
      return send(res, 401, 'Bad signature');
    }
    let i;
    try { i = JSON.parse(raw.toString('utf8')); } catch { return send(res, 400, 'Bad request'); }
    if (i.type === 1) return json(res, 200, { type: 1 });                                // (Discord's PING)
    const say = (content) => json(res, 200, { type: 4, data: { content, flags: 64 } });   // (only the clicker sees it)
    const by = String(i.member?.user?.id || i.user?.id || '');
    if (!cfg.adminId || by !== cfg.adminId) return say('Only the gallery’s admin can decide on uploads.');
    const [act, id] = String(i.data?.custom_id || '').split(':');
    const b = id && store.bundles.get(id);
    if (!['approve', 'reject', 'remove'].includes(act) || !b) return say('That bundle is gone.');
    if (i.type === 3 && act !== 'approve') {                                           // a reason first: the modal
      return json(res, 200, { type: 9, data: { custom_id: `${act}:${b.id}`, title: `${act === 'reject' ? 'Reject' : 'Take down'} ${b.name}`.slice(0, 45),
        components: [{ type: 1, components: [{ type: 4, custom_id: 'reason', style: 2, label: 'Why? (the maker sees this)', max_length: 300, required: false }] }] } });
    }
    if (i.type !== 3 && i.type !== 5) return say('Not something this button does.');
    const reason = i.type === 5 ? String(i.data.components?.[0]?.components?.[0]?.value || '').slice(0, 300) : '';
    try { await moderate(b, act, reason, by); } catch (err) { return say(err.message); }
    if (act !== 'remove' && b.queueMsg === i.message?.id) { b.queueMsg = null; store.save(b); }
    return json(res, 200, { type: 7, data: { content: `${i.message?.content || `**${b.name}**`}\n${outcome(act, reason, by)}`,
      components: [], allowed_mentions: { parse: [] } } });
  }

  // ---- the admin page ----
  const isAdmin = (s) => !!s && !!cfg.adminId && s.user.id === cfg.adminId;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function adminPage() {
    const all = [...store.bundles.values()];
    const queue = all.filter((b) => b.status === 'pending' || b.next).sort((a, b) => (a.updated || '').localeCompare(b.updated || ''));
    const live = all.filter((b) => b.status === 'live' && !b.next);
    const card = (b) => {
      const v = b.next && b.status === 'live' ? { ...b, ...b.next } : b;
      const others = all.filter((x) => x.author.discordId === b.author.discordId && x.id !== b.id).map((x) => `${esc(x.name)} (${x.status})`).join(', ');
      const nx = b.next && b.status === 'live', hasPhoto = nx ? b.next.photo : b.photo, hasCover = (nx ? b.next.cover : b.cover) === 'own';
      return `<article><div class="pics"><img src="/admin/preview/${b.id}${nx ? '?next=1' : ''}" alt="">
        ${hasPhoto ? `<img src="/admin/photo/${b.id}${nx ? '?next=1' : ''}" alt="" title="The idle screen's photo"><small>Idle screen photo: check it's theirs to share and fine to show</small>` : ''}
        ${hasCover ? `<img class="cover" src="/admin/cover/${b.id}${nx ? '?next=1' : ''}" alt="" title="The Now Playing cover"><small>Now Playing cover: fine to show in the gallery?</small>` : ''}</div>
        <div><h2>${esc(v.name)} <small>${b.status === 'live' ? 'new version of a live bundle' : 'new'} · ${v.look}</small></h2>
        <p>by <b>${esc(b.author.name)}</b> (${esc(b.author.discordId)})${others ? ` · their others: ${others}` : ''}</p>
        <p>${esc(v.about || '(no description)')}</p><p class="tags">${(v.tags || []).map(esc).join(', ')}</p>
        <details><summary>Theme ${v.theme.text != null ? 'file' : `(built-in ${esc(v.theme.builtin)})`}</summary><pre>${esc(v.theme.text ?? '')}</pre></details>
        <details><summary>Layout ${v.layout.text != null ? 'file' : '(built-in)'}</summary><pre>${esc(v.layout.text ?? '')}</pre></details>
        <p><button data-act="approve" data-id="${b.id}">Approve</button> <button data-act="reject" data-id="${b.id}">Reject…</button></p></div></article>`;
    };
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Approvals · GILB's Land</title><style>
body{margin:0;background:#0a0a0a;color:#f2f2f2;font:15px/1.5 Inter,system-ui,sans-serif;padding:24px;max-width:1000px;margin:auto}
h1{margin:0 0 4px}article{display:flex;gap:18px;flex-wrap:wrap;background:#141414;border:1px solid #2a2a2a;border-radius:14px;padding:16px;margin:14px 0}
article img{width:320px;max-width:100%;height:auto;image-rendering:pixelated;border-radius:8px;background:#000;display:block}
.pics{display:flex;flex-direction:column;gap:6px;align-self:flex-start;max-width:100%}.pics small{color:#999;max-width:320px}
.pics img:first-child{width:646px}.pics img.cover{width:160px}
article>div{flex:1 1 300px;min-width:0}h2{margin:0;font-size:18px}small{color:#999;font-weight:400}p{margin:6px 0}
pre{background:#000;border:1px solid #2a2a2a;padding:8px;border-radius:8px;max-height:200px;overflow:auto;font-size:12px}
button{background:#f2f2f2;color:#0a0a0a;border:0;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer}
button[data-act=reject],button[data-act=remove]{background:#262626;color:#f2f2f2}a{color:#fff}.tags{color:#999}
li{margin:6px 0}</style></head><body>
<h1>Approvals</h1><p>${queue.length} waiting · <a href="/admin/export">Export everything (JSON)</a> · <a href="/#gallery">Gallery</a></p>
${queue.map(card).join('') || '<p>Nothing waiting.</p>'}
<h2 style="margin-top:28px">Live (${live.length})</h2><ul>${live.map((b) => `<li>${esc(b.name)} by ${esc(b.author.name)}
 <button data-act="remove" data-id="${b.id}">Take down…</button></li>`).join('')}</ul>
<script>
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  let reason = '';
  if (b.dataset.act !== 'approve') { reason = prompt(b.dataset.act === 'reject' ? 'Why? (the maker sees this)' : 'Why take it down? (the maker sees this)'); if (reason === null) return; }
  b.disabled = true;
  const r = await fetch('/admin/' + b.dataset.act + '/' + b.dataset.id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { alert(j.error || r.status); b.disabled = false; return; }
  location.reload();
});
</script></body></html>`;
  }

  // ---- static files ----
  function fileFor(urlPath) {
    let p;
    try { p = decodeURIComponent(urlPath); } catch { return null; }
    const full = path.join(cfg.dist, path.normalize(p));
    if (full !== cfg.dist && !full.startsWith(cfg.dist + path.sep)) return null;
    try { return fs.statSync(full).isFile() ? full : null; } catch { return null; }
  }
  function serveStatic(req, res, url) {
    const file = url.pathname === '/' ? null : fileFor(url.pathname);
    const target = file || path.join(cfg.dist, 'index.html');
    fs.readFile(target, (err, data) => {
      if (err) return send(res, 500, 'The site is not built (npm run build).');
      const hashed = file && url.pathname.startsWith('/assets/');
      send(res, 200, req.method === 'HEAD' ? undefined : data, TYPES[path.extname(target)] || 'application/octet-stream',
        { 'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache' });
    });
  }

  // ---- routes ----
  async function route(req, res) {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname, m = req.method;
    let mt;

    if (p === '/healthz') return send(res, 200, 'ok');
    if (p === '/discord/interactions' && m === 'POST') {
      if (!cfg.publicKey) return notFound(res);
      return interaction(req, res);
    }

    // public
    if (p === '/api/bundles' && m === 'GET') {
      if (cfg.mockBundles) { try { return send(res, 200, fs.readFileSync(cfg.mockBundles, 'utf8'), TYPES['.json']); } catch { /* none */ } }
      return json(res, 200, [...store.bundles.values()].filter((b) => b.status === 'live').map(publicBundle));
    }
    if ((mt = p.match(/^\/api\/bundles\/([a-z0-9]+)\/photo\.jpg$/)) && m === 'GET') {
      const b = store.bundles.get(mt[1]), jpg = b && b.status === 'live' && b.photo ? store.getPhoto(b.id) : null;
      return jpg ? send(res, 200, jpg, 'image/jpeg', { 'Cache-Control': 'public, max-age=300' }) : notFound(res);
    }
    if ((mt = p.match(/^\/api\/bundles\/([a-z0-9]+)\/cover\.jpg$/)) && m === 'GET') {
      const b = store.bundles.get(mt[1]), jpg = b && b.status === 'live' && b.cover === 'own' ? store.getCover(b.id) : null;
      return jpg ? send(res, 200, jpg, 'image/jpeg', { 'Cache-Control': 'public, max-age=300' }) : notFound(res);
    }
    if ((mt = p.match(/^\/api\/bundles\/([a-z0-9]+)\/preview\.png$/)) && m === 'GET') {
      const b = store.bundles.get(mt[1]), png = b && b.status === 'live' ? store.getPreview(b.id) : null;
      return png ? send(res, 200, png, imageType(png), { 'Cache-Control': 'public, max-age=300' }) : notFound(res);
    }

    // sign-in
    if (p === '/auth/discord' && m === 'GET') {
      if (!cfg.clientId || !cfg.clientSecret) return send(res, 503, 'Sign-in is not set up on this server.');
      if (limited(`signin:${ip(req)}`, cfg.signinsPerHour, 3600e3)) return send(res, 429, 'Too many sign-ins: try again in an hour.');
      const state = crypto.randomBytes(16).toString('base64url');
      const back = url.searchParams.get('return') === 'mine' ? 'mine' : 'create';
      return redirect(res, discord.authorizeUrl(cfg, state), { 'Set-Cookie': cookie('gl_state', sign(`${state}:${back}`), 600) });
    }
    if (p === '/auth/discord/callback' && m === 'GET') {
      const st = unsign(cookies(req).gl_state);
      const [state, back] = (st || '').split(':');
      if (!state || url.searchParams.get('state') !== state) return send(res, 400, 'The sign-in expired or came from elsewhere: start again from the site.');
      if (!url.searchParams.get('code')) return redirect(res, `/#${back || 'create'}`);   // (the user said no)
      try {
        const t = await discord.exchangeCode(cfg, url.searchParams.get('code'));
        const user = await discord.me(cfg, t.access);
        const sid = crypto.randomBytes(18).toString('base64url');
        store.saveSession(sid, cfg.botToken ? { user } : { user, access: t.access, refresh: t.refresh, expires: t.expires });
        store.log({ what: 'sign-in', user: user.id });
        return redirect(res, `/#${back || 'create'}`, { 'Set-Cookie': [cookie('gl_sid', sign(sid), 30 * 86400), cookie('gl_state', '', 0)] });
      } catch (err) {
        return send(res, 502, `Discord didn't answer as expected (${err.message}). Try again.`);
      }
    }
    if (p === '/auth/logout' && m === 'POST') {
      if (!sameOrigin(req)) return fail(res, 403, 'Wrong origin.');
      const s = sessionOf(req);
      if (s) store.dropSession(s.sid);
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookie('gl_sid', '', 0) });
    }

    // the signed-in user
    const s = sessionOf(req);
    if (p === '/api/me' && m === 'GET') {
      if (!s) return json(res, 200, { signedIn: false, signinReady: !!(cfg.clientId && cfg.clientSecret) });
      let mem = { member: false, maker: false };
      try { mem = await checkMember(s); } catch (err) { return fail(res, 502, `Discord didn't answer (${err.message}).`); }
      const n = counted(s.user.id).length;
      return json(res, 200, { signedIn: true, user: { id: s.user.id, name: s.user.name }, member: mem.member, themeMaker: mem.maker,
        expired: !!mem.expired, count: n, cap: cfg.cap, canUpload: mem.member && (mem.maker || n < cfg.cap), admin: isAdmin(s), invite: INVITE });
    }
    if (p === '/api/my' && m === 'GET') {
      if (!s) return fail(res, 401, 'Sign in first.');
      return json(res, 200, [...store.bundles.values()].filter((b) => b.author.discordId === s.user.id && b.status !== 'deleted')
        .sort((a, b) => (b.updated || '').localeCompare(a.updated || '')).map(mine));
    }

    // writes
    if (/^\/(api|admin)\//.test(p) && m !== 'GET' && m !== 'HEAD') {
      if (!sameOrigin(req)) return fail(res, 403, 'Wrong origin.');
      if (limited(`ip:${ip(req)}`, cfg.ipPerHour, 3600e3)) return fail(res, 429, 'Too many changes from here: try again in an hour.');
    }
    if (p === '/api/uploads' && m === 'POST') {
      if (!s) return fail(res, 401, 'Sign in with Discord first.');
      if (limited(`u:${s.user.id}:h`, cfg.perHour, 3600e3) || limited(`u:${s.user.id}:d`, cfg.perDay, 86400e3)) return fail(res, 429, 'Too many uploads for now: try again later.');
      if (Date.now() - discord.createdAt(s.user.id) < cfg.minAgeDays * 86400e3) return fail(res, 403, `Discord accounts younger than ${cfg.minAgeDays} days can't upload yet.`);
      const mem = await checkMember(s).catch(() => null);
      if (!mem) return fail(res, 502, 'Discord didn’t answer: try again.');
      if (!mem.member) return fail(res, 403, 'Uploading is for members of GILB Testers.', { invite: INVITE });
      if (!mem.maker && counted(s.user.id).length >= cfg.cap) return fail(res, 403, `You have ${cfg.cap} uploads (waiting or live). Delete one, or ask for the Theme maker role in GILB Testers.`);
      let u;
      try { u = checkUpload(await body(req)); } catch (err) { return fail(res, err.code || 400, err.message, err.issues ? { issues: err.issues } : {}); }
      const now = new Date().toISOString(), id = store.newId();
      const b = { id, name: u.name, look: u.look, status: 'pending', theme: u.theme, layout: u.layout, about: u.about, tags: u.tags,
        author: { discordId: s.user.id, name: s.user.name }, license: 'CC0-1.0', version: 1, added: now, updated: now,
        minFirmware: MIN_FIRMWARE, next: null, messageId: null, reason: '' };
      store.save(b);
      if (u.png) store.putPreview(id, u.png);
      if (u.jpg) { store.putPhoto(id, u.jpg); b.photo = true; store.save(b); }
      if (u.cover) { if (u.coverJpg) store.putCover(id, u.coverJpg); b.cover = u.cover; store.save(b); }
      store.log({ what: 'upload', id, user: s.user.id, name: b.name });
      await notifyQueue(`New upload waiting: **${b.name}** by <@${s.user.id}>${u.jpg ? ', with an idle screen photo' : ''} (${waiting()} waiting). ${cfg.baseUrl}/admin`, u.png, b, 'decide');
      return json(res, 201, mine(b));
    }
    if ((mt = p.match(/^\/api\/uploads\/([a-z0-9]+)$/)) && (m === 'PUT' || m === 'DELETE')) {
      if (!s) return fail(res, 401, 'Sign in first.');
      const b = store.bundles.get(mt[1]);
      const admin = isAdmin(s);
      if (!b || b.status === 'deleted' || (b.author.discordId !== s.user.id && !(admin && m === 'DELETE'))) return fail(res, 404, 'No such bundle.');
      if (m === 'DELETE') {
        if (b.messageId) await discord.deleteMessage(cfg.webhook, b.messageId).catch(() => {});
        if (b.queueMsg) await closeNotice(b, `**${b.name}**: deleted.`);
        b.status = b.author.discordId === s.user.id ? 'deleted' : 'removed';
        b.next = null;
        b.messageId = null;
        b.updated = new Date().toISOString();
        store.save(b);
        store.log({ what: 'delete', id: b.id, by: s.user.id });
        return json(res, 200, { ok: true });
      }
      // a new version: a pending bundle is replaced; a live one waits as next (the live one stays up)
      if (b.status !== 'pending' && b.status !== 'live') return fail(res, 409, 'Only a waiting or live bundle takes a new version: upload it again instead.');
      const mem = await checkMember(s).catch(() => null);
      if (!mem?.member) return fail(res, 403, 'New versions are for members of GILB Testers.', { invite: INVITE });
      let u;
      try { u = checkUpload(await body(req), b.id); } catch (err) { return fail(res, err.code || 400, err.message, err.issues ? { issues: err.issues } : {}); }
      if (u.name.toLowerCase() !== b.name.toLowerCase()) return fail(res, 400, 'A new version keeps its name (the files on players are named after it).');
      const now = new Date().toISOString();
      if (b.status === 'pending') {
        Object.assign(b, { theme: u.theme, layout: u.layout, about: u.about, tags: u.tags, look: u.look, updated: now });
        if (u.png) store.putPreview(b.id, u.png);
        if (u.jpg) store.putPhoto(b.id, u.jpg); else store.dropPhoto(b.id);
        b.photo = !!u.jpg;
        if (u.coverJpg) store.putCover(b.id, u.coverJpg); else store.dropCover(b.id);
        b.cover = u.cover;
      } else {
        b.next = { theme: u.theme, layout: u.layout, about: u.about, tags: u.tags, look: u.look, at: now };
        b.updated = now;
        if (u.png) store.putPreview(b.id, u.png, true);
        if (u.jpg) store.putPhoto(b.id, u.jpg, true); else store.dropPhoto(b.id, true);
        b.next.photo = !!u.jpg;
        if (u.coverJpg) store.putCover(b.id, u.coverJpg, true); else store.dropCover(b.id, true);
        b.next.cover = u.cover;
      }
      store.save(b);
      store.log({ what: 'new version', id: b.id, user: s.user.id });
      if (b.queueMsg) await closeNotice(b, `**${b.name}**: replaced by a newer version (below).`);
      await notifyQueue(`New version waiting: **${b.name}** by <@${s.user.id}>${u.jpg ? ', with an idle screen photo' : ''} (${waiting()} waiting). ${cfg.baseUrl}/admin`, u.png, b, 'decide');
      return json(res, 200, mine(b));
    }
    if ((mt = p.match(/^\/api\/report\/([a-z0-9]+)$/)) && m === 'POST') {
      const b = store.bundles.get(mt[1]);
      if (!b || b.status !== 'live') return fail(res, 404, 'No such bundle.');
      let why = '';
      try { why = String((await body(req, 4096)).why || '').slice(0, 300); } catch { /* none */ }
      await notifyQueue(`Report on **${b.name}** (${cfg.baseUrl}/#gallery/${b.id})${why ? `: ${why}` : ''}`, null, b, 'remove');
      store.log({ what: 'report', id: b.id });
      return json(res, 200, { ok: true });
    }

    // the admin
    if (p === '/admin' || p.startsWith('/admin/')) {
      if (!isAdmin(s)) return notFound(res);
      if (p === '/admin' && m === 'GET') return send(res, 200, adminPage(), TYPES['.html'], { 'Cache-Control': 'no-store' });
      if (p === '/admin/export' && m === 'GET') return json(res, 200, [...store.bundles.values()], { 'Content-Disposition': 'attachment; filename="gilbs-land-export.json"' });
      if ((mt = p.match(/^\/admin\/cover\/([a-z0-9]+)$/)) && m === 'GET') {
        const jpg = store.getCover(mt[1], url.searchParams.get('next') === '1');
        return jpg ? send(res, 200, jpg, 'image/jpeg') : notFound(res);
      }
      if ((mt = p.match(/^\/admin\/photo\/([a-z0-9]+)$/)) && m === 'GET') {
        const jpg = store.getPhoto(mt[1], url.searchParams.get('next') === '1');
        return jpg ? send(res, 200, jpg, 'image/jpeg') : notFound(res);
      }
      if ((mt = p.match(/^\/admin\/preview\/([a-z0-9]+)$/)) && m === 'GET') {
        const png = store.getPreview(mt[1], url.searchParams.get('next') === '1') || store.getPreview(mt[1]);
        return png ? send(res, 200, png, imageType(png)) : notFound(res);
      }
      if ((mt = p.match(/^\/admin\/(approve|reject|remove)\/([a-z0-9]+)$/)) && m === 'POST') {
        const b = store.bundles.get(mt[2]);
        if (!b) return fail(res, 404, 'No such bundle.');
        let reason = '';
        try { reason = String((await body(req, 4096)).reason || '').slice(0, 300); } catch { /* none */ }
        try { await moderate(b, mt[1], reason, s.user.id); } catch (err) { return fail(res, err.code || 500, err.message); }
        await closeNotice(b, `**${b.name}**: ${outcome(mt[1], reason, s.user.id)}`);
        return json(res, 200, { ok: true, status: b.status });
      }
      return notFound(res);
    }

    if (p.startsWith('/api/')) return notFound(res);
    if (m !== 'GET' && m !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain', { Allow: 'GET, HEAD' });
    return serveStatic(req, res, url);
  }

  return async (req, res) => {
    try { await route(req, res); } catch (err) {
      store.log({ what: 'error', error: err.message });
      if (!res.headersSent) fail(res, err.code === 413 ? 413 : 500, err.code === 413 ? 'Too large.' : 'Something went wrong.');
    }
  };
}
