// GILB's Land's server: the built site (dist/, from `npm run build`). No dependencies (node:http).
// Phase 5 adds the upload API, Discord sign-in and the approval queue here (docs/PLAN.md section 7).
//
// Env: PORT (default 3000; Railway gives it).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT) || 3000;
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
};
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
};

function send(res, code, body, type, extra = {}) {
  res.writeHead(code, { 'Content-Type': type, ...SECURITY, ...extra });
  res.end(body);
}

/** A file of dist/ for a URL path, or null (never outside dist/). */
function fileFor(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath); } catch { return null; }
  const full = path.join(DIST, path.normalize(p));
  if (full !== DIST && !full.startsWith(DIST + path.sep)) return null;
  try { return fs.statSync(full).isFile() ? full : null; } catch { return null; }
}

export function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain', { Allow: 'GET, HEAD' });
  if (url.pathname === '/healthz') return send(res, 200, 'ok', 'text/plain');
  // The gallery's uploaded bundles (docs/PLAN.md 7.3): none until phase 5's uploads; the starters are part of
  // the site. Same shape then: [{ id, name, look, theme, layout, about, author, ... status: 'live' }].
  if (url.pathname === '/api/bundles') {
    const mock = process.env.MOCK_BUNDLES;               // (testing: a JSON file of bundles in their place)
    let body = '[]';
    if (mock) try { body = fs.readFileSync(mock, 'utf8'); } catch { /* (no file: none) */ }
    return send(res, 200, body, TYPES['.json'], { 'Cache-Control': 'no-cache' });
  }
  const file = url.pathname === '/' ? null : fileFor(url.pathname);
  const target = file || path.join(DIST, 'index.html');       // (one page: any other path gets it)
  fs.readFile(target, (err, data) => {
    if (err) return send(res, 500, 'The site is not built (npm run build).', 'text/plain; charset=utf-8');
    const hashed = file && url.pathname.startsWith('/assets/');  // (Vite's file names change with their content)
    send(res, 200, req.method === 'HEAD' ? undefined : data, TYPES[path.extname(target)] || 'application/octet-stream',
      { 'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache' });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  http.createServer(handler).listen(PORT, () => console.log(`GILB's Land on port ${PORT}`));
}
