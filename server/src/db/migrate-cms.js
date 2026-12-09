'use strict';

/**
 * CMS migration (idempotent, additive only — never deletes or overwrites data):
 *  1. verified pre-migration backup (VACUUM INTO + integrity check) on first run
 *  2. additive columns for media-aware content
 *  3. import every existing static asset into the media library (by source_path)
 *  4. fill EMPTY country/representative fields from the six built-in profiles
 *  5. reconcile users.country_id <-> countries.rep_user_id
 * Run via `npm run migrate` (called from migrate.js) or `npm run migrate-cms`.
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const svc = require('../services/media.service');

const NAME = '2026-12-cms-media-v1';
const COLS = {
  countries: ['rep_name TEXT', 'rep_title TEXT', 'rep_bio TEXT', 'rep_photo TEXT', 'rep_email TEXT', 'rep_phone TEXT',
    'public_contact INTEGER NOT NULL DEFAULT 0', 'details TEXT', 'map_x TEXT', 'map_y TEXT'],
  galleries: ['source_type TEXT', 'source_id TEXT', "kind TEXT NOT NULL DEFAULT 'image'"],
  hero_slides: ['description TEXT'],
  partners: ['description TEXT'],
  articles: ['headline TEXT', 'link TEXT', 'featured INTEGER NOT NULL DEFAULT 0'],
  programs: ['description TEXT', 'link TEXT', 'featured INTEGER NOT NULL DEFAULT 0'],
  events: ['description TEXT', 'link TEXT', 'featured INTEGER NOT NULL DEFAULT 0'],
  companies: ['logo TEXT', 'website TEXT', 'featured INTEGER NOT NULL DEFAULT 0'],
  universities: ['link TEXT', 'registration_link TEXT', 'featured INTEGER NOT NULL DEFAULT 0'],
};
const SCAN_EXT = new Set(Object.keys(svc.TYPES));
const SKIP_DIRS = new Set(['node_modules', '.git', '.github', 'server', 'workspace', 'uploads']);

function ensureColumn(db, table, ddl) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)) return;
  const name = ddl.split(' ')[0];
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

function walk(dir, root, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full, root, out); }
    else if (SCAN_EXT.has(svc.extOf(e.name))) out.push(path.relative(root, full).split(path.sep).join('/'));
  }
}

function backup(db) {
  const dir = path.join(path.dirname(db.name), 'backups');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `wgih-pre-cms-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const b = new Database(file, { readonly: true });
  const ok = b.pragma('integrity_check', { simple: true });
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name);
  for (const t of tables) {
    const a = db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
    const c = b.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
    if (a !== c) throw new Error(`backup verification failed for ${t}`);
  }
  b.close();
  if (ok !== 'ok') throw new Error('backup integrity check failed');
  console.log(`[migrate-cms] verified backup: ${file}`);
}

function importAssets(db) {
  const roots = [...new Set([process.env.STATIC_ROOT, '/var/www/wgih', '/var/www/wgih-staging', path.resolve(__dirname, '..', '..', '..')]
    .filter((r) => r && fs.existsSync(path.join(r, 'images'))))];
  const ins = db.prepare(`INSERT OR IGNORE INTO media (original_name, stored_name, storage, mime, ext, size, category, visibility, source_path, public_url)
    VALUES (?, ?, 'static', ?, ?, ?, ?, 'public', ?, ?)`);
  let added = 0; let seen = 0;
  for (const root of roots) {
    const files = []; walk(root, root, files);
    for (const rel of files) {
      seen++;
      const ext = svc.extOf(rel);
      const size = fs.statSync(path.join(root, rel)).size;
      added += ins.run(path.basename(rel), rel, svc.TYPES[ext].mime, ext, size, svc.categoryFor('/' + rel), rel, '/' + rel).changes;
    }
  }
  console.log(`[migrate-cms] static assets scanned=${seen} newly imported=${added}`);
}

function importCountries(db) {
  const profiles = JSON.parse(fs.readFileSync(path.join(__dirname, 'country-profiles.json'), 'utf8'));
  const has = db.prepare('SELECT * FROM countries WHERE id = ?');
  const ins = db.prepare(`INSERT INTO countries (id, name, iso, flag, city, intro, blurb, phone, email, hero, display_order, published, status)
    VALUES (@id,@name,@iso,@flag,@city,@intro,@blurb,@phone,@email,@hero,@display_order,1,'active')`);
  for (const p of profiles) {
    let row = has.get(p.id);
    if (!row) { ins.run(p); row = has.get(p.id); }
    const fill = { details: JSON.stringify(p.details) };
    for (const k of ['rep_name', 'rep_title', 'rep_photo', 'map_x', 'map_y', 'iso', 'flag', 'city', 'intro', 'blurb', 'phone', 'email']) fill[k] = p[k];
    const sets = []; const params = { id: p.id };
    for (const [k, v] of Object.entries(fill)) if (v && !row[k]) { sets.push(`${k} = @${k}`); params[k] = v; }
    if (sets.length) db.prepare(`UPDATE countries SET ${sets.join(', ')} WHERE id = @id`).run(params);
  }
}

/** users.country_id (country_rep) and countries.rep_user_id must agree. */
function syncAssignments(db) {
  db.transaction(() => {
    db.exec(`UPDATE countries SET rep_user_id = NULL WHERE rep_user_id IS NOT NULL AND rep_user_id NOT IN
      (SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'country_rep')`);
    db.exec(`UPDATE users SET country_id = (SELECT c.id FROM countries c WHERE c.rep_user_id = users.id)
      WHERE id IN (SELECT rep_user_id FROM countries WHERE rep_user_id IS NOT NULL)
        AND IFNULL(country_id,'') != IFNULL((SELECT c.id FROM countries c WHERE c.rep_user_id = users.id),'')`);
    db.exec(`UPDATE countries SET rep_user_id = (SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
        WHERE r.name = 'country_rep' AND u.country_id = countries.id AND u.status != 'suspended' ORDER BY u.id LIMIT 1)
      WHERE rep_user_id IS NULL`);
  })();
}

function migrateCms(db) {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  const done = db.prepare('SELECT 1 FROM schema_migrations WHERE name = ?').get(NAME);
  const hasUsers = db.prepare('SELECT COUNT(*) n FROM users').get().n > 0;
  if (!done && hasUsers && process.env.SKIP_BACKUP !== '1') backup(db);
  for (const [t, cols] of Object.entries(COLS)) cols.forEach((c) => ensureColumn(db, t, c));
  importAssets(db);   // re-scanned every run; INSERT OR IGNORE on source_path => no duplicates
  importCountries(db);
  syncAssignments(db);
  db.prepare('INSERT OR IGNORE INTO schema_migrations (name) VALUES (?)').run(NAME);
  console.log('[migrate-cms] done');
}

module.exports = migrateCms;
module.exports.syncAssignments = syncAssignments;
if (require.main === module) migrateCms(require('./index'));
