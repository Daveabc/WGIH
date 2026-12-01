'use strict';

/**
 * Seeds the Phase-2 demonstration data as REAL database rows (idempotent — never
 * duplicates). Creates the Ethiopia country office and three sample accounts with
 * secure bcrypt hashes and must_change_password = 1 (forced change at first login).
 *
 * Credentials are passed here for provisioning only; they are stored solely as
 * bcrypt hashes and are never written to logs in plaintext by the app.
 *
 * Run with: npm run seed:samples
 */

require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./index');

function roleId(name) {
  const r = db.prepare('SELECT id FROM roles WHERE name = ?').get(name);
  if (!r) throw new Error(`role ${name} missing — run migrate first`);
  return r.id;
}

function ensureCountry(id, fields) {
  const existing = db.prepare('SELECT id FROM countries WHERE id = ?').get(id);
  if (existing) { console.log(`[seed] country "${id}" already exists — leaving as is.`); return id; }
  const cols = Object.keys(fields);
  db.prepare(`INSERT INTO countries (id, ${cols.join(', ')}) VALUES (@id, ${cols.map((c) => '@' + c).join(', ')})`)
    .run({ id, ...fields });
  console.log(`[seed] country "${id}" created.`);
  return id;
}

/** Create a user if absent. Returns the user id either way. Never duplicates. */
function ensureUser({ username, email, password, role, countryId = null }) {
  const existing = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email);
  if (existing) { console.log(`[seed] user "${username}" already exists (id ${existing.id}) — not modified.`); return existing.id; }
  const hash = bcrypt.hashSync(password, 12);
  const info = db.prepare(
    `INSERT INTO users (username, email, password_hash, role_id, country_id, status, must_change_password, email_verified)
     VALUES (?, ?, ?, ?, ?, 'active', 1, 1)`
  ).run(username, email, hash, roleId(role), countryId);
  console.log(`[seed] user "${username}" created (id ${info.lastInsertRowid}, role ${role}${countryId ? ', country ' + countryId : ''}).`);
  return info.lastInsertRowid;
}

const run = db.transaction(() => {
  // Ethiopia country office (mirrors the content.js shape).
  ensureCountry('ethiopia', {
    name: 'Ethiopia', iso: 'et', flag: '🇪🇹', city: 'Addis Ababa',
    intro: 'WGIH Ethiopia country office — connecting local institutions with the global geospatial community.',
    blurb: 'Connecting Ethiopia to the Global Geospatial Community.',
    phone: '+251 11 123 4567', email: 'ethiopia@wgih.org',
    display_order: 1, published: 1, status: 'active',
  });

  // Admin. Email differs from the Super Admin's (admin@wgih.net) to avoid a
  // unique-email collision; the login username is still "admin" per the spec.
  ensureUser({ username: 'admin', email: 'admin.sample@wgih.net', password: 'admin123!', role: 'admin' });

  // Ethiopia Country Representative — assigned to the ethiopia country record.
  const repId = ensureUser({ username: 'Ethiopia', email: 'rep.ethiopia@wgih.net', password: 'Ethiopia123', role: 'country_rep', countryId: 'ethiopia' });

  // Link the country's rep_user_id to this representative (if not already set).
  const country = db.prepare('SELECT rep_user_id FROM countries WHERE id = ?').get('ethiopia');
  if (country && !country.rep_user_id) {
    db.prepare('UPDATE countries SET rep_user_id = ? WHERE id = ?').run(repId, 'ethiopia');
    console.log('[seed] assigned Ethiopia representative to the Ethiopia country record.');
  }

  // Member
  ensureUser({ username: 'member', email: 'member@wgih.net', password: 'Member123!', role: 'member' });
});

run();
console.log('[seed] sample data complete. All sample accounts require a password change at first login.');
