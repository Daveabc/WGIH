'use strict';

/**
 * Applies schema.sql (idempotent — all CREATE ... IF NOT EXISTS) and seeds the
 * four fixed roles. Safe to run on every deploy. Run with: npm run migrate
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('./index');

const ROLES = ['super_admin', 'admin', 'country_rep', 'member'];

function migrate() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);

  const insertRole = db.prepare('INSERT OR IGNORE INTO roles (name) VALUES (?)');
  const seedRoles = db.transaction(() => {
    for (const name of ROLES) insertRole.run(name);
  });
  seedRoles();

  const count = db.prepare('SELECT COUNT(*) AS n FROM roles').get().n;
  console.log(`[migrate] schema applied; roles present: ${count} (${ROLES.join(', ')})`);
  console.log(`[migrate] database: ${db.DB_PATH}`);
}

migrate();
