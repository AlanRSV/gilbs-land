// Discord, as GILB's Land uses it (docs/PLAN.md 7.2, 7.4): OAuth2 sign-in, the user's member object in GILB
// Testers (roles, or 404: not a member), the two webhooks (the public #theme-gallery, the private
// #gallery-queue) and, with the app's bot (phase 5b), the queue's posts with Approve / Reject buttons and the
// signed interactions they send. With the bot the member object comes from the bot, so sign-in asks only for
// identify and keeps no user token. cfg.api / cfg.authorizeUrl are Discord's own unless a test points them at a fake.
import crypto from 'node:crypto';

export const SCOPES = 'identify guilds.members.read';

export function authorizeUrl(cfg, state) {
  const q = new URLSearchParams({ client_id: cfg.clientId, redirect_uri: `${cfg.baseUrl}/auth/discord/callback`,
    response_type: 'code', scope: cfg.botToken ? 'identify' : SCOPES, state, prompt: 'none' });
  return `${cfg.authorizeUrl}?${q}`;
}

async function token(cfg, form) {
  const r = await fetch(`${cfg.api}/oauth2/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...form }),
  });
  if (!r.ok) throw new Error(`Discord token ${r.status}`);
  const j = await r.json();
  return { access: j.access_token, refresh: j.refresh_token, expires: Date.now() + (j.expires_in || 604800) * 1000 - 60000 };
}

export const exchangeCode = (cfg, code) => token(cfg, { grant_type: 'authorization_code', code,
  redirect_uri: `${cfg.baseUrl}/auth/discord/callback` });
export const refresh = (cfg, rt) => token(cfg, { grant_type: 'refresh_token', refresh_token: rt });

export async function me(cfg, access) {
  const r = await fetch(`${cfg.api}/users/@me`, { headers: { Authorization: `Bearer ${access}` } });
  if (!r.ok) throw new Error(`Discord user ${r.status}`);
  const u = await r.json();
  return { id: String(u.id), name: u.global_name || u.username || 'someone', avatar: u.avatar || null };
}

/** The user's member object in the guild: { member: true, roles } or { member: false }; 401: { expired: true }. */
export async function membership(cfg, access) {
  const r = await fetch(`${cfg.api}/users/@me/guilds/${cfg.guildId}/member`, { headers: { Authorization: `Bearer ${access}` } });
  if (r.status === 404) return { member: false, roles: [] };
  if (r.status === 401) return { expired: true };
  if (!r.ok) throw new Error(`Discord member ${r.status}`);
  const m = await r.json();
  return { member: true, roles: (m.roles || []).map(String) };
}

/** A preview's file name: preview.jpg for the sheet (a JPEG), preview.png for one from before it. */
export const previewName = (buf) => (buf[0] === 0xFF && buf[1] === 0xD8 ? 'preview.jpg' : 'preview.png');

/** A message's body: with a preview picture, as an attachment (multipart). */
function messageBody(payload, png) {
  if (!png) return { body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' } };
  const body = new FormData(), name = previewName(png);
  body.append('payload_json', JSON.stringify({ ...payload, attachments: [{ id: 0, filename: name }] }));
  body.append('files[0]', new Blob([png], { type: name.endsWith('.jpg') ? 'image/jpeg' : 'image/png' }), name);
  return { body, headers: {} };
}

/** A webhook post. wait: Discord answers with the message (its id). */
export async function post(url, payload, png, wait = false) {
  if (!url) return null;
  const target = wait ? `${url}${url.includes('?') ? '&' : '?'}wait=true` : url;
  const { body, headers } = messageBody(payload, png);
  const r = await fetch(target, { method: 'POST', headers, body });
  if (!r.ok) throw new Error(`Discord webhook ${r.status}`);
  return wait ? r.json() : null;
}

export async function deleteMessage(url, id) {
  if (!url || !id) return;
  const r = await fetch(`${url}/messages/${id}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) throw new Error(`Discord webhook delete ${r.status}`);
}

/** When a Discord account was made (its id is a snowflake). */
export const createdAt = (id) => Number((BigInt(id) >> 22n) + 1420070400000n);

// ---- the bot (phase 5b) ----
const bot = (cfg) => ({ Authorization: `Bot ${cfg.botToken}` });

/** The member object through the bot: { member: true, roles } or { member: false }. */
export async function botMember(cfg, userId) {
  const r = await fetch(`${cfg.api}/guilds/${cfg.guildId}/members/${userId}`, { headers: bot(cfg) });
  if (r.status === 404) return { member: false, roles: [] };
  if (!r.ok) throw new Error(`Discord member ${r.status}`);
  const m = await r.json();
  return { member: true, roles: (m.roles || []).map(String) };
}

/** A message in a channel from the bot (the queue, with its buttons): the message's id. */
export async function botPost(cfg, channelId, payload, png) {
  const { body, headers } = messageBody(payload, png);
  const r = await fetch(`${cfg.api}/channels/${channelId}/messages`, { method: 'POST', headers: { ...headers, ...bot(cfg) }, body });
  if (!r.ok) throw new Error(`Discord bot post ${r.status}`);
  return String((await r.json()).id);
}

/** Changes a bot message (the queue's, once it's decided on the admin page). */
export async function botEdit(cfg, channelId, messageId, payload) {
  const r = await fetch(`${cfg.api}/channels/${channelId}/messages/${messageId}`, { method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...bot(cfg) }, body: JSON.stringify(payload) });
  if (!r.ok && r.status !== 404) throw new Error(`Discord bot edit ${r.status}`);
}

/** Is this interaction from Discord? Its Ed25519 signature over timestamp + body, with the app's public key (hex). */
export function verifyInteraction(publicKeyHex, signatureHex, timestamp, raw) {
  try {
    if (!/^[0-9a-f]{64}$/i.test(publicKeyHex) || !/^[0-9a-f]{128}$/i.test(signatureHex || '') || !timestamp) return false;
    const key = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(publicKeyHex, 'hex')]),
      format: 'der', type: 'spki' });
    return crypto.verify(null, Buffer.concat([Buffer.from(String(timestamp)), raw]), key, Buffer.from(signatureHex, 'hex'));
  } catch { return false; }
}
