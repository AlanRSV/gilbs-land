// The uploads on the volume (docs/PLAN.md 7.3): /data/bundles/<id>.json (the bundle: its files' text inline,
// each under 5 KB), /data/previews/<id>.png and <id>.next.png, /data/photos/<id>.jpg and <id>.next.jpg (the
// idle screen's photo, when the bundle has one), /data/sessions/<sid>.json, /data/log.jsonl.
// Every write goes to a temporary file, then a rename, so a crash never leaves half a file. All bundles are
// in memory (a few KB each).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function openStore(dir) {
  for (const d of ['bundles', 'previews', 'photos', 'covers', 'sessions']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  const bundles = new Map();
  for (const f of fs.readdirSync(path.join(dir, 'bundles'))) {
    if (!f.endsWith('.json')) continue;
    try { const b = JSON.parse(fs.readFileSync(path.join(dir, 'bundles', f), 'utf8')); bundles.set(b.id, b); } catch { /* (skipped) */ }
  }
  const write = (rel, data) => {
    const full = path.join(dir, rel), tmp = `${full}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, full);
  };
  const safe = (s) => /^[A-Za-z0-9_-]{6,40}$/.test(s);
  return {
    bundles,
    save(b) { bundles.set(b.id, b); write(path.join('bundles', `${b.id}.json`), JSON.stringify(b, null, 1)); },
    newId() {
      let id;
      do id = crypto.randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
      while (id.length < 6 || bundles.has(id));
      return id;
    },
    putPreview(id, png, next = false) { write(path.join('previews', `${id}${next ? '.next' : ''}.png`), png); },
    getPreview(id, next = false) {
      if (!safe(id)) return null;
      try { return fs.readFileSync(path.join(dir, 'previews', `${id}${next ? '.next' : ''}.png`)); } catch { return null; }
    },
    movePreview(id) {                                    // (an approved new version's picture becomes the live one)
      try { fs.renameSync(path.join(dir, 'previews', `${id}.next.png`), path.join(dir, 'previews', `${id}.png`)); } catch { /* none */ }
    },
    // the idle screen's photo (a JPEG, already cropped to 320 x 170 and faded): as the previews
    putPhoto(id, jpg, next = false) { write(path.join('photos', `${id}${next ? '.next' : ''}.jpg`), jpg); },
    getPhoto(id, next = false) {
      if (!safe(id)) return null;
      try { return fs.readFileSync(path.join(dir, 'photos', `${id}${next ? '.next' : ''}.jpg`)); } catch { return null; }
    },
    dropPhoto(id, next = false) { try { fs.unlinkSync(path.join(dir, 'photos', `${id}${next ? '.next' : ''}.jpg`)); } catch { /* none */ } },
    movePhoto(id) {
      try { fs.renameSync(path.join(dir, 'photos', `${id}.next.jpg`), path.join(dir, 'photos', `${id}.jpg`)); } catch { /* none */ }
    },
    // the Now Playing cover the maker picked (their own picture, a square JPEG): as the photos
    putCover(id, jpg, next = false) { write(path.join('covers', `${id}${next ? '.next' : ''}.jpg`), jpg); },
    getCover(id, next = false) {
      if (!safe(id)) return null;
      try { return fs.readFileSync(path.join(dir, 'covers', `${id}${next ? '.next' : ''}.jpg`)); } catch { return null; }
    },
    dropCover(id, next = false) { try { fs.unlinkSync(path.join(dir, 'covers', `${id}${next ? '.next' : ''}.jpg`)); } catch { /* none */ } },
    moveCover(id) {
      try { fs.renameSync(path.join(dir, 'covers', `${id}.next.jpg`), path.join(dir, 'covers', `${id}.jpg`)); } catch { /* none */ }
    },
    session(sid) {
      if (!safe(sid)) return null;
      try { return JSON.parse(fs.readFileSync(path.join(dir, 'sessions', `${sid}.json`), 'utf8')); } catch { return null; }
    },
    saveSession(sid, s) { if (safe(sid)) write(path.join('sessions', `${sid}.json`), JSON.stringify(s)); },
    dropSession(sid) { if (safe(sid)) try { fs.unlinkSync(path.join(dir, 'sessions', `${sid}.json`)); } catch { /* gone */ } },
    log(entry) { fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n'); },
  };
}
