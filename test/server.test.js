// The upload path with a fake Discord (docs/PLAN.md 11): sign-in, membership, the cap and the role, the
// checks, the admin page, approve / reject / remove / new versions, the webhooks, restarts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp, configFromEnv } from '../server/app.js';
import { themeFileText, BUILTINS } from '../src/themes.js';

const old = (ms) => String((BigInt(ms - 1420070400000) << 22n) + 7n);   // a Discord id made at that time
const USERS = {
  member: { id: old(Date.UTC(2020, 0, 1)), username: 'nya', roles: [] },
  maker: { id: old(Date.UTC(2020, 1, 1)), username: 'maker', roles: ['ROLE'] },
  outsider: { id: old(Date.UTC(2020, 2, 1)), username: 'outsider', roles: null },
  admin: { id: old(Date.UTC(2019, 0, 1)), username: 'aranrv', roles: [] },
  young: { id: old(Date.now() - 86400e3), username: 'new', roles: [] },
  sheetmaker: { id: old(Date.UTC(2020, 3, 1)), username: 'sheetmaker', roles: ['ROLE'] },
  covermaker: { id: old(Date.UTC(2020, 4, 1)), username: 'covermaker', roles: ['ROLE'] },
};
const calls = [];
let fake, app, base, dataDir, cfg, msgN = 0;

function listen(handler) {
  return new Promise((ok) => { const s = http.createServer(handler).listen(0, '127.0.0.1', () => ok(s)); });
}

before(async () => {
  fake = await listen(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString();
    const who = (req.headers.authorization || '').replace('Bearer tok-', '');
    calls.push({ method: req.method, path: u.pathname, query: u.search, body });
    const j = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.pathname === '/oauth2/token') return j(200, { access_token: `tok-${new URLSearchParams(body).get('code')}`, refresh_token: 'r', expires_in: 3600 });
    if (u.pathname === '/users/@me') return USERS[who] ? j(200, { id: USERS[who].id, username: USERS[who].username }) : j(401, {});
    if (u.pathname === '/users/@me/guilds/GUILD/member') return !USERS[who] ? j(401, {}) : USERS[who].roles ? j(200, { roles: USERS[who].roles }) : j(404, {});
    if (u.pathname.startsWith('/webhooks/') && req.method === 'POST') return u.search.includes('wait=true') ? j(200, { id: `m${++msgN}` }) : j(204, {});
    if (u.pathname.startsWith('/webhooks/') && req.method === 'DELETE') { res.writeHead(204); return res.end(); }
    if (req.headers.authorization === 'Bot BOT') {                     // (phase 5b: the bot)
      const mm = u.pathname.match(/^\/guilds\/GUILD\/members\/(\d+)$/);
      if (mm) { const x = Object.values(USERS).find((v) => v.id === mm[1]); return x?.roles ? j(200, { roles: x.roles }) : j(404, {}); }
      if (u.pathname === '/channels/QCH/messages' && req.method === 'POST') return j(200, { id: `q${++msgN}` });
      if (u.pathname.startsWith('/channels/QCH/messages/') && req.method === 'PATCH') return j(200, {});
    }
    j(404, {});
  });
  const fb = `http://127.0.0.1:${fake.address().port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gilbs-land-'));
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'gilbs-dist-'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>GILB’s Land</title>');
  cfg = { ...configFromEnv({}), dist, dataDir, clientId: 'CID', clientSecret: 'SECRET', guildId: 'GUILD', makerRole: 'ROLE',
    adminId: USERS.admin.id, webhook: `${fb}/webhooks/pub`, queueWebhook: `${fb}/webhooks/queue`, sessionSecret: 'test',
    api: fb, authorizeUrl: `${fb}/authorize`, perHour: 100, perDay: 100, ipPerHour: 1000, signinsPerHour: 1000 };
  app = await listen(createApp(cfg));
  base = `http://127.0.0.1:${app.address().port}`;
  cfg.baseUrl = base;                                   // (the origin check and the redirect: this server)
});
after(() => { fake.close(); app.close(); });

async function signIn(who) {
  const r1 = await fetch(`${base}/auth/discord`, { redirect: 'manual' });
  assert.equal(r1.status, 302);
  const state = new URL(r1.headers.get('location')).searchParams.get('state');
  const stateCookie = r1.headers.get('set-cookie').split(';')[0];
  const r2 = await fetch(`${base}/auth/discord/callback?code=${who}&state=${state}`, { redirect: 'manual', headers: { cookie: stateCookie } });
  assert.equal(r2.status, 302, `sign-in ${who}`);
  return r2.headers.getSetCookie().find((c) => c.startsWith('gl_sid=')).split(';')[0];
}
const api = (cookie, p, method = 'GET', body) => fetch(`${base}${p}`, { method, headers: { cookie: cookie || '', 'Content-Type': 'application/json', Origin: base },
  body: body ? JSON.stringify(body) : undefined });
const PNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]).toString('base64');
const bundle = (name, extra = {}) => ({ look: 'modern', name, about: 'Pink and bright.', tags: ['pink'], cc0: true,
  theme: { text: themeFileText(name, BUILTINS[4].colors) }, layout: { builtin: true }, preview: PNG, ...extra });
const queuePosts = () => calls.filter((c) => c.path === '/webhooks/queue' && c.method === 'POST').length;

test('signed out: /api/me says so, uploading needs sign-in', async () => {
  assert.deepEqual(await (await api('', '/api/me')).json(), { signedIn: false, signinReady: true });
  assert.equal((await api('', '/api/uploads', 'POST', bundle('X'))).status, 401);
});

test('not a member: told so, with the invite; can’t upload', async () => {
  const c = await signIn('outsider');
  const me = await (await api(c, '/api/me')).json();
  assert.equal(me.member, false);
  assert.equal(me.canUpload, false);
  const r = await api(c, '/api/uploads', 'POST', bundle('Outside'));
  assert.equal(r.status, 403);
  assert.match((await r.json()).invite, /discord\.gg/);
});

test('a member: two uploads wait for approval, a third is refused; nothing public yet', async () => {
  const c = await signIn('member');
  const q0 = queuePosts();
  const r1 = await api(c, '/api/uploads', 'POST', bundle('Pinkie Pie'));
  assert.equal(r1.status, 201);
  assert.equal((await r1.json()).status, 'pending');
  assert.equal(queuePosts(), q0 + 1, 'a notice in #gallery-queue');
  assert.equal((await api(c, '/api/uploads', 'POST', bundle('Dusk'))).status, 201);
  const r3 = await api(c, '/api/uploads', 'POST', bundle('Third'));
  assert.equal(r3.status, 403);
  assert.match((await r3.json()).error, /2 uploads/);
  assert.deepEqual(await (await api('', '/api/bundles')).json(), [], 'nothing listed before approval');
  const me = await (await api(c, '/api/me')).json();
  assert.equal(me.count, 2);
  assert.equal(me.canUpload, false);
});

test('the Theme maker role lifts the cap', async () => {
  const c = await signIn('maker');
  for (const n of ['M One', 'M Two', 'M Three']) assert.equal((await api(c, '/api/uploads', 'POST', bundle(n))).status, 201, n);
  assert.equal((await (await api(c, '/api/me')).json()).canUpload, true);
});

test('the checks: bad files, a taken or built-in name, links, no CC0, a young account, another origin', async () => {
  const c = await signIn('maker');
  const r = await api(c, '/api/uploads', 'POST', bundle('Broken', { theme: { text: 'background=#000000 # dark\n' } }));
  assert.equal(r.status, 400);
  assert.ok((await r.json()).issues.length);
  assert.match((await (await api(c, '/api/uploads', 'POST', bundle('Pinkie Pie'))).json()).issues[0].msg, /taken/);
  assert.match((await (await api(c, '/api/uploads', 'POST', bundle('Classic'))).json()).issues[0].msg, /built-in/);
  assert.match((await (await api(c, '/api/uploads', 'POST', bundle('Linky', { about: 'see https://x.y' }))).json()).error, /links/);
  assert.match((await (await api(c, '/api/uploads', 'POST', bundle('NoCC0', { cc0: false }))).json()).error, /CC0/);
  assert.equal((await api(c, '/api/uploads', 'POST', bundle('BadPng', { preview: 'data:image/png;base64,AAAA' }))).status, 400);
  const y = await signIn('young');
  assert.match((await (await api(y, '/api/uploads', 'POST', bundle('Young'))).json()).error, /younger/);
  const f = await fetch(`${base}/api/uploads`, { method: 'POST', headers: { cookie: c, Origin: 'https://evil.example' }, body: '{}' });
  assert.equal(f.status, 403);
});

test('the admin page: only ADMIN_ID; approve posts publicly, reject frees the slot, remove deletes the post', async () => {
  const m = await signIn('member'), a = await signIn('admin');
  assert.equal((await api(m, '/admin')).status, 404, 'not for others');
  assert.equal((await api(m, '/admin/approve/abc', 'POST', {})).status, 404);
  const page = await (await api(a, '/admin')).text();
  assert.match(page, /Pinkie Pie/);
  const my = await (await api(m, '/api/my')).json();
  const pinkie = my.find((b) => b.name === 'Pinkie Pie'), dusk = my.find((b) => b.name === 'Dusk');

  assert.equal((await api(a, `/admin/approve/${pinkie.id}`, 'POST', {})).status, 200);
  const pub = calls.filter((x) => x.path === '/webhooks/pub' && x.method === 'POST');
  assert.ok(pub.at(-1).query.includes('wait=true'));
  assert.match(pub.at(-1).body, /Pinkie Pie/);
  const listed = await (await api('', '/api/bundles')).json();
  assert.deepEqual(listed.map((b) => b.name), ['Pinkie Pie']);
  assert.equal(listed[0].author.name, 'nya');
  assert.equal(listed[0].author.discordId, undefined, 'no Discord id in public');
  assert.equal((await fetch(`${base}${listed[0].preview}`)).headers.get('content-type'), 'image/png');

  assert.equal((await api(a, `/admin/reject/${dusk.id}`, 'POST', { reason: 'Too dark to read.' })).status, 200);
  const mine = await (await api(m, '/api/my')).json();
  assert.equal(mine.find((b) => b.name === 'Dusk').reason, 'Too dark to read.');
  assert.equal((await (await api(m, '/api/me')).json()).canUpload, true, 'a rejected one frees its slot');

  assert.equal((await api(a, `/admin/remove/${pinkie.id}`, 'POST', { reason: 'Report' })).status, 200);
  assert.ok(calls.some((x) => x.method === 'DELETE' && x.path.startsWith('/webhooks/pub/messages/')), 'the post deleted');
  assert.deepEqual(await (await api('', '/api/bundles')).json(), []);
});

test('a new version of a live bundle waits; approving it bumps the version and replaces the post', async () => {
  const k = await signIn('maker'), a = await signIn('admin');
  const one = (await (await api(k, '/api/my')).json()).find((b) => b.name === 'M One');
  await api(a, `/admin/approve/${one.id}`, 'POST', {});
  const r = await api(k, `/api/uploads/${one.id}`, 'PUT', bundle('M One', { about: 'Better.' }));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).pendingVersion, true);
  assert.equal((await (await api('', '/api/bundles')).json()).find((b) => b.id === one.id).about, 'Pink and bright.', 'the live one stays');
  assert.equal((await api(k, `/api/uploads/${one.id}`, 'PUT', bundle('Renamed'))).status, 400, 'a version keeps its name');
  const dels = calls.filter((x) => x.method === 'DELETE').length;
  await api(a, `/admin/approve/${one.id}`, 'POST', {});
  const live = (await (await api('', '/api/bundles')).json()).find((b) => b.id === one.id);
  assert.equal(live.about, 'Better.');
  assert.equal(live.version, 2);
  assert.equal(calls.filter((x) => x.method === 'DELETE').length, dels + 1, 'the old post replaced');
});

test('deleting your own frees the slot; someone else’s is not yours to delete', async () => {
  const m = await signIn('member'), k = await signIn('maker');
  const dusk = (await (await api(m, '/api/my')).json()).find((b) => b.name === 'Dusk');
  assert.equal((await api(k, `/api/uploads/${dusk.id}`, 'DELETE')).status, 404);
  assert.equal((await api(m, `/api/uploads/${dusk.id}`, 'DELETE')).status, 200);
  assert.ok(!(await (await api(m, '/api/my')).json()).some((b) => b.name === 'Dusk'));
});

test('after a restart every bundle is still there; the export has them all', async () => {
  const again = createApp({ ...cfg });
  const s2 = await listen(again);
  const live = await (await fetch(`http://127.0.0.1:${s2.address().port}/api/bundles`)).json();
  s2.close();
  assert.ok(live.some((b) => b.name === 'M One'));
  const a = await signIn('admin');
  const all = await (await api(a, '/admin/export')).json();
  assert.equal(all.length, 5, 'Pinkie Pie (removed), Dusk (deleted), M One, M Two, M Three');
});

test('signing out ends the session', async () => {
  const c = await signIn('member');
  assert.equal((await api(c, '/auth/logout', 'POST')).status, 200);
  assert.equal((await (await api(c, '/api/me')).json()).signedIn, false);
});

test('the rate limit: a 6th upload in an hour is refused', async () => {
  const limitedApp = createApp({ ...cfg, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gilbs-rl-')), perHour: 5 });
  const s = await listen(limitedApp);
  const b2 = `http://127.0.0.1:${s.address().port}`;
  const r1 = await fetch(`${b2}/auth/discord`, { redirect: 'manual' });
  const state = new URL(r1.headers.get('location')).searchParams.get('state');
  const r2 = await fetch(`${b2}/auth/discord/callback?code=maker&state=${state}`, { redirect: 'manual', headers: { cookie: r1.headers.get('set-cookie').split(';')[0] } });
  const c = r2.headers.getSetCookie().find((x) => x.startsWith('gl_sid=')).split(';')[0];
  const codes = [];
  for (let i = 0; i < 6; i++) {
    codes.push((await fetch(`${b2}/api/uploads`, { method: 'POST', headers: { cookie: c, 'Content-Type': 'application/json' },
      body: JSON.stringify(bundle(`Rate ${i}`)) })).status);
  }
  s.close();
  assert.deepEqual(codes, [201, 201, 201, 201, 201, 429]);
});

test('phase 5b: the bot checks membership (no user token kept), posts buttons; only the admin’s signed clicks decide', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pubHex = publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('hex');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gilbs-bot-'));
  const s = await listen(createApp({ ...cfg, dataDir: dir, botToken: 'BOT', publicKey: pubHex, queueChannel: 'QCH' }));
  const b2 = `http://127.0.0.1:${s.address().port}`;
  const signInHere = async (who) => {
    const r1 = await fetch(`${b2}/auth/discord`, { redirect: 'manual' });
    assert.equal(new URL(r1.headers.get('location')).searchParams.get('scope'), 'identify', 'only identify with the bot');
    const state = new URL(r1.headers.get('location')).searchParams.get('state');
    const r2 = await fetch(`${b2}/auth/discord/callback?code=${who}&state=${state}`, { redirect: 'manual', headers: { cookie: r1.headers.get('set-cookie').split(';')[0] } });
    return r2.headers.getSetCookie().find((x) => x.startsWith('gl_sid=')).split(';')[0];
  };
  const call = (c, p, method = 'GET', body) => fetch(`${b2}${p}`, { method, headers: { cookie: c, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined });
  const click = async (payload, sign = true) => {
    const raw = JSON.stringify(payload), ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto.sign(null, Buffer.from(ts + raw), privateKey).toString('hex');
    return fetch(`${b2}/discord/interactions`, { method: 'POST', body: raw,
      headers: { 'Content-Type': 'application/json', 'X-Signature-Ed25519': sign ? sig : '0'.repeat(128), 'X-Signature-Timestamp': ts } });
  };
  try {
    const m = await signInHere('member');
    for (const f of fs.readdirSync(path.join(dir, 'sessions'))) {
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'sessions', f), 'utf8')).access, undefined, 'no user token stored');
    }
    assert.equal((await (await call(m, '/api/me')).json()).member, true);
    const o = await signInHere('outsider');
    assert.equal((await (await call(o, '/api/me')).json()).member, false);

    const before = calls.length;
    const one = await (await call(m, '/api/uploads', 'POST', bundle('Bot One'))).json();
    const two = await (await call(m, '/api/uploads', 'POST', bundle('Bot Two'))).json();
    const posts = calls.slice(before).filter((x) => x.path === '/channels/QCH/messages');
    assert.equal(posts.length, 2);
    assert.match(posts[0].body, /approve:/);
    assert.match(posts[0].body, /reject:/);
    assert.equal(calls.slice(before).filter((x) => x.path === '/webhooks/queue').length, 0, 'the bot, not the webhook');

    assert.equal((await click({ type: 1 }, false)).status, 401, 'an unsigned call refused');
    assert.deepEqual(await (await click({ type: 1 })).json(), { type: 1 }, 'PING');

    const admin = { user: { id: USERS.admin.id } }, nya = { user: { id: USERS.member.id } };
    const msg = { id: 'q1', content: 'New upload waiting: **Bot One**' };
    const denied = await (await click({ type: 3, member: nya, data: { custom_id: `approve:${one.id}` }, message: msg })).json();
    assert.equal(denied.type, 4);
    assert.equal(denied.data.flags, 64);
    assert.equal((await (await call(m, '/api/my')).json()).find((b) => b.id === one.id).status, 'pending', 'not by anyone else');

    const ok = await (await click({ type: 3, member: admin, data: { custom_id: `approve:${one.id}` }, message: msg })).json();
    assert.equal(ok.type, 7);
    assert.deepEqual(ok.data.components, []);
    assert.match(ok.data.content, /Approved/);
    assert.deepEqual((await (await fetch(`${b2}/api/bundles`)).json()).map((b) => b.name), ['Bot One']);
    const again = await (await click({ type: 3, member: admin, data: { custom_id: `approve:${one.id}` }, message: msg })).json();
    assert.equal(again.type, 4, 'a second click: already decided');

    const modal = await (await click({ type: 3, member: admin, data: { custom_id: `reject:${two.id}` }, message: { id: 'q2', content: 'x' } })).json();
    assert.equal(modal.type, 9);
    assert.equal(modal.data.custom_id, `reject:${two.id}`);
    const rej = await (await click({ type: 5, member: admin, message: { id: 'q2', content: 'x' },
      data: { custom_id: `reject:${two.id}`, components: [{ type: 1, components: [{ type: 4, custom_id: 'reason', value: 'Too dark.' }] }] } })).json();
    assert.equal(rej.type, 7);
    const mine = await (await call(m, '/api/my')).json();
    assert.equal(mine.find((b) => b.id === two.id).status, 'rejected');
    assert.equal(mine.find((b) => b.id === two.id).reason, 'Too dark.');

    // decided on the admin page: the notice loses its buttons
    const three = await (await call(m, '/api/uploads', 'POST', bundle('Bot Three'))).json();
    const a = await signInHere('admin');
    const n = calls.length;
    assert.equal((await fetch(`${b2}/admin/approve/${three.id}`, { method: 'POST', headers: { cookie: a, 'Content-Type': 'application/json' }, body: '{}' })).status, 200);
    const edit = calls.slice(n).find((x) => x.method === 'PATCH' && x.path.startsWith('/channels/QCH/messages/'));
    assert.ok(edit, 'the notice edited');
    assert.deepEqual(JSON.parse(edit.body).components, []);
  } finally { s.close(); }
});

test('an idle screen photo goes along: shown to the admin, served once live, dropped by a new version without one', async () => {
  const k = await signIn('maker'), a = await signIn('admin');
  const JPG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(200)]).toString('base64');
  assert.equal((await api(k, '/api/uploads', 'POST', bundle('Photo One', { photo: 'data:image/jpeg;base64,AAAA' }))).status, 400, 'not a JPEG');
  const r = await api(k, '/api/uploads', 'POST', bundle('Photo One', { photo: JPG }));
  assert.equal(r.status, 201);
  const up = await r.json();
  assert.ok(calls.at(-1).body.includes('with an idle screen photo') || calls.some((c) => c.body.includes('Photo One') && c.body.includes('idle screen photo')));
  assert.match(await (await api(a, '/admin')).text(), new RegExp(`/admin/photo/${up.id}`));
  assert.equal((await api(a, `/admin/photo/${up.id}`)).headers.get('content-type'), 'image/jpeg');
  assert.equal((await fetch(`${base}/api/bundles/${up.id}/photo.jpg`)).status, 404, 'not public while waiting');
  await api(a, `/admin/approve/${up.id}`, 'POST', {});
  const live = (await (await api('', '/api/bundles')).json()).find((b) => b.id === up.id);
  assert.equal(live.photo, `/api/bundles/${up.id}/photo.jpg`);
  const got = await fetch(`${base}${live.photo}`);
  assert.equal(got.headers.get('content-type'), 'image/jpeg');
  assert.equal(Buffer.from(await got.arrayBuffer())[0], 0xFF);
  // a new version without a photo: the live one keeps its photo until it's approved, then has none
  await api(k, `/api/uploads/${up.id}`, 'PUT', bundle('Photo One', { about: 'No photo now.' }));
  assert.equal((await fetch(`${base}${live.photo}`)).status, 200, 'still the live one\'s');
  await api(a, `/admin/approve/${up.id}`, 'POST', {});
  const after = (await (await api('', '/api/bundles')).json()).find((b) => b.id === up.id);
  assert.equal(after.photo, null);
  assert.equal((await fetch(`${base}/api/bundles/${up.id}/photo.jpg`)).status, 404);
});

test('the preview can be the Colour check sheet, a JPEG: kept, served and posted as one', async () => {
  const k = await signIn('sheetmaker'), a = await signIn('admin');
  const SHEET = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(100 * 1024)]).toString('base64');
  assert.equal((await api(k, '/api/uploads', 'POST', bundle('Sheet One', { preview: 'data:image/jpeg;base64,AAAA' }))).status, 400, 'not a JPEG');
  const big = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(260 * 1024)]).toString('base64');
  assert.equal((await api(k, '/api/uploads', 'POST', bundle('Sheet One', { preview: big }))).status, 400, 'too big');
  const r = await api(k, '/api/uploads', 'POST', bundle('Sheet One', { preview: SHEET }));
  assert.equal(r.status, 201);
  const up = await r.json();
  assert.equal((await api(a, `/admin/preview/${up.id}`)).headers.get('content-type'), 'image/jpeg');
  assert.ok(calls.some((c) => c.body.includes('Sheet One') && c.body.includes('preview.jpg')), 'posted as preview.jpg');
  await api(a, `/admin/approve/${up.id}`, 'POST', {});
  assert.equal((await fetch(`${base}/api/bundles/${up.id}/preview.png`)).headers.get('content-type'), 'image/jpeg');
});

test('a bundle’s cover goes along: its own picture (shown to the admin, served once live) or a sample’s name', async () => {
  const k = await signIn('covermaker'), a = await signIn('admin');
  const COVER = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(300)]).toString('base64');
  assert.equal((await api(k, '/api/uploads', 'POST', bundle('Cover One', { cover: 'data:image/jpeg;base64,AAAA' }))).status, 400, 'not a JPEG');
  assert.equal((await api(k, '/api/uploads', 'POST', bundle('Cover One', { cover: 'plaid' }))).status, 400, 'no such sample');
  const up = await (await api(k, '/api/uploads', 'POST', bundle('Cover One', { cover: COVER }))).json();
  assert.match(await (await api(a, '/admin')).text(), new RegExp(`/admin/cover/${up.id}`));
  assert.equal((await api(a, `/admin/cover/${up.id}`)).headers.get('content-type'), 'image/jpeg');
  assert.equal((await fetch(`${base}/api/bundles/${up.id}/cover.jpg`)).status, 404, 'not public while waiting');
  await api(a, `/admin/approve/${up.id}`, 'POST', {});
  const live = (await (await api('', '/api/bundles')).json()).find((b) => b.id === up.id);
  assert.equal(live.cover, `/api/bundles/${up.id}/cover.jpg`);
  assert.equal(live.coverSample, null);
  assert.equal((await fetch(`${base}${live.cover}`)).headers.get('content-type'), 'image/jpeg');
  // a new version with a sample instead: the own picture stays until it's approved, then goes
  await api(k, `/api/uploads/${up.id}`, 'PUT', bundle('Cover One', { cover: 'sunset' }));
  assert.equal((await fetch(`${base}${live.cover}`)).status, 200, 'still the live one\'s');
  await api(a, `/admin/approve/${up.id}`, 'POST', {});
  const after = (await (await api('', '/api/bundles')).json()).find((b) => b.id === up.id);
  assert.equal(after.cover, null);
  assert.equal(after.coverSample, 'sunset');
  assert.equal((await fetch(`${base}/api/bundles/${up.id}/cover.jpg`)).status, 404);
});
