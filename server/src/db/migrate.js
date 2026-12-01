'use strict';

/**
 * Applies schema.sql (idempotent — all CREATE ... IF NOT EXISTS), performs
 * additive column migrations for tables that already existed before a feature
 * was added, seeds the four roles, and seeds the default homepage sections.
 * Safe to run on every deploy. Run with: npm run migrate
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('./index');

const ROLES = ['super_admin', 'admin', 'country_rep', 'member'];

// Homepage sections the Admin can toggle/reorder (seeded once, then managed).
const HOMEPAGE_SECTIONS = [
  ['hero', 'Hero Slider', 1],
  ['announcements', 'Announcements', 2],
  ['news', 'Pulse News Today', 3],
  ['events', 'Upcoming Events', 4],
  ['companies', 'Featured Companies', 5],
  ['investors', 'Featured Investors', 6],
  ['programs', 'Training & Academy', 7],
  ['opportunities', 'Business Opportunities', 8],
  ['gallery', 'Media Gallery', 9],
  ['partners', 'Our Partners', 10],
];

/** Add a column only if the table exists and the column is missing. */
function ensureColumn(table, column, ddl) {
  const exists = db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?"
  ).get(table);
  if (!exists) return;
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
    console.log(`[migrate] +column ${table}.${column}`);
  }
}

function migrate() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);

  // Additive migrations for pre-existing content tables (approval workflow).
  const CONTENT_TABLES = [
    'companies', 'investors', 'programs', 'events', 'articles',
    'announcements', 'galleries', 'opportunities',
  ];
  for (const t of CONTENT_TABLES) {
    ensureColumn(t, 'approval_status', "approval_status TEXT NOT NULL DEFAULT 'approved'");
  }
  // Tables that may predate submitter/country ownership columns.
  ensureColumn('investors', 'country_id', 'country_id TEXT');
  ensureColumn('programs', 'country_id', 'country_id TEXT');
  ensureColumn('programs', 'submitted_by', 'submitted_by INTEGER');
  ensureColumn('events', 'country_id', 'country_id TEXT');
  ensureColumn('events', 'submitted_by', 'submitted_by INTEGER');
  ensureColumn('announcements', 'submitted_by', 'submitted_by INTEGER');
  ensureColumn('announcements', 'country_id', 'country_id TEXT');

  const seed = db.transaction(() => {
    const insertRole = db.prepare('INSERT OR IGNORE INTO roles (name) VALUES (?)');
    for (const name of ROLES) insertRole.run(name);

    const insertSection = db.prepare(
      'INSERT OR IGNORE INTO homepage_sections (section_key, title, visible, display_order) VALUES (?, ?, 1, ?)'
    );
    for (const [key, title, order] of HOMEPAGE_SECTIONS) insertSection.run(key, title, order);
  });
  seed();

  const roleCount = db.prepare('SELECT COUNT(*) AS n FROM roles').get().n;
  const sectionCount = db.prepare('SELECT COUNT(*) AS n FROM homepage_sections').get().n;
  console.log(`[migrate] schema applied; roles=${roleCount}; homepage_sections=${sectionCount}`);
  console.log(`[migrate] database: ${db.DB_PATH}`);
}

migrate();
