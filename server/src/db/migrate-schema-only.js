'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const dbPath = process.env.DB_PATH;
if (!dbPath) {
  throw new Error('DB_PATH is required. Refusing to use a default database.');
}
if (!fs.existsSync(dbPath)) {
  throw new Error(`Database file not found: ${dbPath}`);
}

const schemaPath = path.join(__dirname, 'schema.sql');
const schema = fs.readFileSync(schemaPath, 'utf8');

const executableSql = schema
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/--.*$/gm, '');

if (/^\s*(INSERT|UPDATE|DELETE|REPLACE|DROP|TRUNCATE)\b/im.test(executableSql)) {
  throw new Error('schema.sql contains a data-changing or destructive statement. Stopping.');
}

const requiredTables = [
  'solutions',
  'universities',
  'ventures',
  'analytics',
  'media',
  'content_attachments'
];

const additions = {
  countries: [
    'rep_name TEXT',
    'rep_title TEXT',
    'rep_bio TEXT',
    'rep_photo TEXT',
    'rep_email TEXT',
    'rep_phone TEXT',
    'public_contact INTEGER NOT NULL DEFAULT 0',
    'details TEXT',
    'map_x TEXT',
    'map_y TEXT'
  ],
  companies: [
    'logo TEXT',
    'website TEXT',
    'featured INTEGER NOT NULL DEFAULT 0'
  ],
  articles: [
    'headline TEXT',
    'link TEXT',
    'featured INTEGER NOT NULL DEFAULT 0'
  ],
  events: [
    'description TEXT',
    'link TEXT',
    'featured INTEGER NOT NULL DEFAULT 0'
  ],
  programs: [
    'description TEXT',
    'link TEXT',
    'featured INTEGER NOT NULL DEFAULT 0'
  ],
  hero_slides: [
    'description TEXT'
  ],
  partners: [
    'description TEXT'
  ],
  galleries: [
    "kind TEXT NOT NULL DEFAULT 'image'",
    'source_type TEXT',
    'source_id TEXT'
  ],
  universities: [
    'link TEXT',
    'registration_link TEXT',
    'featured INTEGER NOT NULL DEFAULT 0'
  ]
};

const quote = value => `"${value.replace(/"/g, '""')}"`;

const db = new Database(dbPath, { fileMustExist: true });
const addedColumns = [];

function tableNames() {
  return db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  ).all().map(row => row.name);
}

function tableExists(table) {
  return tableNames().includes(table);
}

function rowCount(table) {
  return db.prepare(`SELECT COUNT(*) AS count FROM ${quote(table)}`).get().count;
}

function ensureColumns() {
  for (const [table, definitions] of Object.entries(additions)) {
    if (!tableExists(table)) continue;

    const existing = new Set(
      db.pragma(`table_info(${quote(table)})`).map(column => column.name)
    );

    for (const definition of definitions) {
      const column = definition.trim().split(/\s+/, 1)[0];

      if (!existing.has(column)) {
        db.exec(`ALTER TABLE ${quote(table)} ADD COLUMN ${definition}`);
        addedColumns.push(`${table}.${column}`);
        existing.add(column);
      }
    }
  }
}

try {
  db.pragma('foreign_keys = ON');

  const initialIntegrity = db.pragma('integrity_check', { simple: true });
  if (initialIntegrity !== 'ok') {
    throw new Error(`Initial integrity check failed: ${initialIntegrity}`);
  }

  const beforeTables = tableNames();
  const beforeCounts = new Map(beforeTables.map(name => [name, rowCount(name)]));
  const beforeForeignKeys = new Set(
    db.pragma('foreign_key_check').map(row => JSON.stringify(row))
  );

  const migrate = db.transaction(() => {
    // Add fields to existing tables before schema indexes are created.
    ensureColumns();

    // Create any missing tables and indexes from the DDL file.
    db.exec(schema);

    // Add extra CMS fields to tables newly created by schema.sql.
    ensureColumns();

    const afterTables = tableNames();

    for (const table of requiredTables) {
      if (!afterTables.includes(table)) {
        throw new Error(`Required table was not created: ${table}`);
      }
    }

    // Existing record counts must remain exactly unchanged.
    for (const table of beforeTables) {
      if (!afterTables.includes(table)) {
        throw new Error(`An existing table disappeared: ${table}`);
      }
      if (rowCount(table) !== beforeCounts.get(table)) {
        throw new Error(`Existing record count changed in table: ${table}`);
      }
    }

    // Newly created CMS tables must contain no imported records.
    for (const table of requiredTables) {
      if (!beforeTables.includes(table) && rowCount(table) !== 0) {
        throw new Error(`Unexpected records found in new table: ${table}`);
      }
    }

    const afterForeignKeys = db.pragma('foreign_key_check');
    const newForeignKeyIssues = afterForeignKeys.filter(
      row => !beforeForeignKeys.has(JSON.stringify(row))
    );

    if (newForeignKeyIssues.length) {
      throw new Error(`New foreign-key violations detected: ${JSON.stringify(newForeignKeyIssues)}`);
    }

    const integrity = db.pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') {
      throw new Error(`Integrity check failed after repair: ${integrity}`);
    }
  });

  migrate();

  const newTables = tableNames().filter(name => !beforeTables.includes(name));

  console.log('\nSCHEMA-ONLY REPAIR PASSED');
  console.log('Database:', dbPath);
  console.log('New tables:', newTables.length ? newTables.join(', ') : 'None');
  console.log('Added columns:', addedColumns.length ? addedColumns.join(', ') : 'None');
  console.log('Existing table record counts: unchanged');
  console.log('New CMS tables: empty');
  console.log('Integrity check: ok');
  console.log('Foreign-key check: no new violations');
} finally {
  db.close();
}
