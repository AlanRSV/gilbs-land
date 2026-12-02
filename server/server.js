// GILB's Land's server: starts server/app.js with its settings from the environment (Railway's variables).
//
// Env: PORT (Railway gives it), BASE_URL (default the Railway address), DATA_DIR (default /data, the volume,
// else ./data), DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_GUILD_ID, THEME_MAKER_ROLE_ID, ADMIN_ID,
// DISCORD_WEBHOOK_URL (#theme-gallery), DISCORD_QUEUE_WEBHOOK_URL (#gallery-queue), SESSION_SECRET;
// optional: UPLOAD_CAP (2), MIN_ACCOUNT_DAYS (7), UPLOADS_PER_HOUR (5), UPLOADS_PER_DAY (20),
// WRITES_PER_IP_HOUR (30), SIGNINS_PER_IP_HOUR (20); for tests: DISCORD_API, DISCORD_AUTHORIZE, MOCK_BUNDLES.
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configFromEnv, createApp } from './app.js';

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const cfg = configFromEnv();
  const port = Number(process.env.PORT) || 3000;
  const server = http.createServer(createApp(cfg)).listen(port, () => console.log(`GILB's Land on port ${port} (data in ${cfg.dataDir}; sign-in ${cfg.clientId && cfg.clientSecret ? 'on' : 'off'})`));
  // Railway stops the old deployment with SIGTERM when a new one is live: finish the requests in hand and
  // leave cleanly (exit 0), so the stop isn't reported as a crash. (Every write to /data is a rename: a
  // stop never leaves half a file.)
  const stop = (sig) => {
    console.log(`${sig}: stopping`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}
