// Discord, as GILB's Land uses it (docs/PLAN.md 7.2, 7.4): OAuth2 sign-in with the scopes identify and
// guilds.members.read, the user's own member object in GILB Testers (roles, or 404: not a member), and the
// two webhooks (the public #theme-gallery, the private #gallery-queue). cfg.api / cfg.authorizeUrl are
// Discord's own unless a test points them at a fake.

export const SCOPES = 'identify guilds.members.read';

export function authorizeUrl(cfg, state) {
  const q = new URLSearchParams({ client_id: cfg.clientId, redirect_uri: `${cfg.baseUrl}/auth/discord/callback`,
    response_type: 'code', scope: SCOPES, state, prompt: 'none' });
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

/** A webhook post; with a PNG, as an attachment (multipart). wait: Discord answers with the message (its id). */
export async function post(url, payload, png, wait = false) {
  if (!url) return null;
  const target = wait ? `${url}${url.includes('?') ? '&' : '?'}wait=true` : url;
  let body, headers = {};
  if (png) {
    body = new FormData();
    body.append('payload_json', JSON.stringify({ ...payload, attachments: [{ id: 0, filename: 'preview.png' }] }));
    body.append('files[0]', new Blob([png], { type: 'image/png' }), 'preview.png');
  } else {
    body = JSON.stringify(payload);
    headers = { 'Content-Type': 'application/json' };
  }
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
