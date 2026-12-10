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

/**
 * Rebuild the users table to make `email` optional and add `phone` /
 * `phone_verified`, for databases created before those existed. SQLite cannot
 * drop a NOT NULL constraint in place, so we rebuild: create the new shape,
 * copy every row (ids preserved so all FKs stay valid), swap, re-index.
 * Guarded (only runs if `phone` is missing) and transactional with a row-count
 * check that aborts the swap on any mismatch.
 */
function rebuildUsersForPhone() {
  const cols = db.prepare('PRAGMA table_info(users)').all();
  if (!cols.length) return;                       // fresh DB: schema.sql already made the new shape
  if (cols.some((c) => c.name === 'phone')) return; // already migrated

  db.pragma('foreign_keys = OFF');
  const run = db.transaction(() => {
    db.exec(`
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        email TEXT UNIQUE,
        phone TEXT UNIQUE,
        password_hash TEXT NOT NULL,
        role_id INTEGER NOT NULL,
        country_id TEXT,
        full_name TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        must_change_password INTEGER NOT NULL DEFAULT 0,
        email_verified INTEGER NOT NULL DEFAULT 0,
        phone_verified INTEGER NOT NULL DEFAULT 0,
        created_by INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (role_id) REFERENCES roles(id),
        FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE SET NULL,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      )`);
    db.exec(`
      INSERT INTO users_new (id, username, email, password_hash, role_id, country_id,
                             full_name, status, must_change_password, email_verified, created_by, created_at, updated_at)
      SELECT id, username, email, password_hash, role_id, country_id,
             full_name, status, must_change_password, email_verified, created_by, created_at, updated_at
      FROM users`);
    const before = db.prepare('SELECT COUNT(*) n FROM users').get().n;
    const after = db.prepare('SELECT COUNT(*) n FROM users_new').get().n;
    if (before !== after) throw new Error(`users rebuild aborted: row count ${before} != ${after}`);
    db.exec('DROP TABLE users');
    db.exec('ALTER TABLE users_new RENAME TO users');
    db.exec('CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_users_country ON users(country_id)');
  });
  run();
  db.pragma('foreign_keys = ON');
  console.log('[migrate] rebuilt users table: email now optional, phone added');
}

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

  // Make email optional + add phone for pre-existing databases.
  rebuildUsersForPhone();

  // Additive migrations for pre-existing content tables (approval workflow).
  const CONTENT_TABLES = [
    'companies', 'investors', 'programs', 'events', 'articles',
    'announcements', 'galleries', 'opportunities', 'solutions', 'universities', 'ventures',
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

  // Homepage CMS additions (additive only, safe to re-run).
  ensureColumn('hero_slides', 'description', 'description TEXT');
  ensureColumn('articles', 'headline', 'headline TEXT');
  ensureColumn('articles', 'link', 'link TEXT');
  ensureColumn('articles', 'featured', "featured INTEGER NOT NULL DEFAULT 0");
  ensureColumn('programs', 'featured', "featured INTEGER NOT NULL DEFAULT 0");
  ensureColumn('galleries', 'kind', "kind TEXT NOT NULL DEFAULT 'image'");
  ensureColumn('events', 'description', 'description TEXT');
  ensureColumn('events', 'link', 'link TEXT');
  ensureColumn('events', 'featured', "featured INTEGER NOT NULL DEFAULT 0");

  // Legacy hard-coded content seeds (migrate-content + phase4). They run AT MOST ONCE per
  // database, and only when the database holds no content yet (fresh install). A marker row
  // in schema_migrations records the decision, so deleting content in the Admin Dashboard
  // (e.g. removing every slide or partner) can never cause content to be wiped or re-seeded.
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  const SEED_MARK = 'legacy-content-seed-v1';
  if (!db.prepare('SELECT 1 FROM schema_migrations WHERE name = ?').get(SEED_MARK)) {
    const migrateContent = require('./migrate-content');
    const hasContent = migrateContent.SEEDED_TABLES.concat(['announcements', 'galleries']).some((t) => {
      try { return db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n > 0; } catch (_) { return false; }
    });
    if (hasContent) {
      console.log('[migrate] existing content detected — legacy seeds skipped permanently (nothing deleted or re-inserted).');
    } else {
      migrateContent(db);
      require('./migrate-phase4')(db);
    }
    db.prepare('INSERT OR IGNORE INTO schema_migrations (name) VALUES (?)').run(SEED_MARK);
  }

  // CMS: backup, media columns, asset import, country/rep profiles, assignment sync.
  require('./migrate-cms')(db);

  // Full content import: idempotent, adds missing content without overwriting.
  require('./migrate-full-content')(db);

  const seed = db.transaction(() => {
    const insertRole = db.prepare('INSERT OR IGNORE INTO roles (name) VALUES (?)');
    for (const name of ROLES) insertRole.run(name);

    const insertSection = db.prepare(
      'INSERT OR IGNORE INTO homepage_sections (section_key, title, visible, display_order) VALUES (?, ?, 1, ?)'
    );
    for (const [key, title, order] of HOMEPAGE_SECTIONS) insertSection.run(key, title, order);
  });
  seed();

  // Homepage CMS: import the current static homepage content (once), new section keys, layout order.
  require('./migrate-homepage')(db);

  const roleCount = db.prepare('SELECT COUNT(*) AS n FROM roles').get().n;
  const sectionCount = db.prepare('SELECT COUNT(*) AS n FROM homepage_sections').get().n;
  console.log(`[migrate] schema applied; roles=${roleCount}; homepage_sections=${sectionCount}`);
  console.log(`[migrate] database: ${db.DB_PATH}`);
}

migrate();
