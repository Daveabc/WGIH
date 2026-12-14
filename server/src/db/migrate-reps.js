'use strict';

/**
 * Idempotent production migration: country representatives homepage section.
 *
 * Run ONCE after the Dec 2026 frontend deploy on the production server:
 *   DB_PATH=/opt/wgih-api/data/wgih.db node /opt/wgih-api/src/db/migrate-reps.js
 *
 * What it does (all additive — nothing is deleted, overwritten or hidden):
 *   1. Adds the 'reps' row to homepage_sections if it does not already exist.
 *   2. Corrects the display_order for Nigeria (4 → 5) and South Africa (5 → 6)
 *      only when they still hold the duplicate value from the Dec 3 migration.
 *   3. Verifies that all six country representative rows exist and are published.
 *      Reports which ones are missing; does NOT auto-create them (manual insertion
 *      of real profile data is required for any missing country).
 *
 * Safe to re-run: every step checks before writing.
 */

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const dbPath = process.env.DB_PATH;
if (!dbPath) throw new Error('DB_PATH is required. Set it before running this script.');
if (!fs.existsSync(dbPath)) throw new Error('Database not found: ' + dbPath);

// Back up before making any changes.
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const backupDir = path.join(path.dirname(dbPath), 'backups');
fs.mkdirSync(backupDir, { recursive: true });
const backupPath = path.join(backupDir, 'wgih-pre-migrate-reps-' + stamp + '.db');
fs.copyFileSync(dbPath, backupPath);
console.log('[migrate-reps] backup:', backupPath);

const db = new Database(dbPath);

// ── 1. Add 'reps' homepage section ──────────────────────────────────────────
const existing = db.prepare("SELECT id FROM homepage_sections WHERE section_key = 'reps'").get();
if (existing) {
  console.log('[migrate-reps] homepage_sections.reps already exists — skipping insert');
} else {
  db.prepare(
    "INSERT INTO homepage_sections (section_key, title, visible, display_order) VALUES ('reps', 'Country Representatives', 1, 13)"
  ).run();
  console.log('[migrate-reps] homepage_sections.reps inserted');
}

// ── 2. Fix display_order collisions ─────────────────────────────────────────
// Before the fix, both Rwanda and Nigeria had display_order = 4,
// and South Africa had display_order = 5.  Correct target: NG=5, ZA=6.
const nigeria = db.prepare("SELECT display_order FROM countries WHERE id = 'nigeria'").get();
if (nigeria && nigeria.display_order === 4) {
  db.prepare("UPDATE countries SET display_order = 5, updated_at = datetime('now') WHERE id = 'nigeria'").run();
  console.log('[migrate-reps] nigeria display_order corrected: 4 → 5');
} else {
  console.log('[migrate-reps] nigeria display_order already correct (' + (nigeria && nigeria.display_order) + ')');
}

const southAfrica = db.prepare("SELECT display_order FROM countries WHERE id = 'south-africa'").get();
if (southAfrica && southAfrica.display_order === 5) {
  db.prepare("UPDATE countries SET display_order = 6, updated_at = datetime('now') WHERE id = 'south-africa'").run();
  console.log('[migrate-reps] south-africa display_order corrected: 5 → 6');
} else {
  console.log('[migrate-reps] south-africa display_order already correct (' + (southAfrica && southAfrica.display_order) + ')');
}

// ── 3. Verify all six reps ───────────────────────────────────────────────────
const REQUIRED = [
  { id: 'ethiopia',     rep_name: 'Dawit Kassaw', rep_photo: 'images/reps/dawit-kassaw.jpg' },
  { id: 'ghana',        rep_name: 'Teddy Guh',    rep_photo: 'images/reps/teddy-guh.jpg' },
  { id: 'kenya',        rep_name: 'Ruth',          rep_photo: 'images/reps/ruth.jpg' },
  { id: 'rwanda',       rep_name: 'Yvonne',        rep_photo: 'images/reps/Yvonne.jpg' },
  { id: 'nigeria',      rep_name: 'Glory',         rep_photo: 'images/reps/glory.jpg' },
  { id: 'south-africa', rep_name: 'Maryline',      rep_photo: 'images/reps/maryline.jpg' },
];

let warnings = 0;
for (const r of REQUIRED) {
  const row = db.prepare("SELECT id, rep_name, rep_photo, published, status FROM countries WHERE id = ?").get(r.id);
  if (!row) {
    console.warn('[migrate-reps] WARNING: ' + r.id + ' not found in database — insert it manually');
    warnings++;
    continue;
  }
  if (!row.published || row.status !== 'active') {
    console.warn('[migrate-reps] WARNING: ' + r.id + ' is not publicly visible (published=' + row.published + ', status=' + row.status + ')');
    warnings++;
  }
  if (row.rep_name !== r.rep_name) {
    console.warn('[migrate-reps] WARNING: ' + r.id + ' rep_name is "' + row.rep_name + '", expected "' + r.rep_name + '"');
    warnings++;
  }
  if (row.rep_photo !== r.rep_photo) {
    console.warn('[migrate-reps] WARNING: ' + r.id + ' rep_photo is "' + row.rep_photo + '", expected "' + r.rep_photo + '"');
    warnings++;
  }
  if (!warnings) console.log('[migrate-reps]   OK ' + r.id + ': ' + row.rep_name);
}

// ── Done ─────────────────────────────────────────────────────────────────────
db.close();

if (warnings) {
  console.log('\n[migrate-reps] completed with ' + warnings + ' warning(s). Review above before serving traffic.');
  process.exit(0); // warnings are not fatal — existing content is never deleted
} else {
  console.log('\n[migrate-reps] all checks passed. Production database is ready.');
}
