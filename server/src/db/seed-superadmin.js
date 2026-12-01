'use strict';

/**
 * Creates (or updates the password of) the single Super Admin account from
 * environment variables. Credentials are NEVER hardcoded or committed.
 *
 * Usage (one-time, on the server):
 *   SUPERADMIN_USERNAME=... SUPERADMIN_EMAIL=... SUPERADMIN_PASSWORD=... \
 *     npm run seed:superadmin
 *
 * Re-running with the same username updates the password (recovery path).
 */

require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./index');

const username = process.env.SUPERADMIN_USERNAME;
const email = process.env.SUPERADMIN_EMAIL;
const password = process.env.SUPERADMIN_PASSWORD;

if (!username || !email || !password) {
  console.error('[seed] Missing SUPERADMIN_USERNAME / SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD env vars.');
  process.exit(1);
}
if (password.length < 10) {
  console.error('[seed] Refusing: SUPERADMIN_PASSWORD must be at least 10 characters.');
  process.exit(1);
}

const role = db.prepare("SELECT id FROM roles WHERE name = 'super_admin'").get();
if (!role) {
  console.error('[seed] super_admin role missing — run `npm run migrate` first.');
  process.exit(1);
}

const hash = bcrypt.hashSync(password, 12);
const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);

if (existing) {
  db.prepare(
    "UPDATE users SET password_hash = ?, email = ?, role_id = ?, status = 'active', must_change_password = 0, email_verified = 1, updated_at = datetime('now') WHERE id = ?"
  ).run(hash, email, role.id, existing.id);
  console.log(`[seed] Super Admin "${username}" updated (id ${existing.id}).`);
} else {
  const info = db.prepare(
    "INSERT INTO users (username, email, password_hash, role_id, status, must_change_password, email_verified) VALUES (?, ?, ?, ?, 'active', 0, 1)"
  ).run(username, email, hash, role.id);
  console.log(`[seed] Super Admin "${username}" created (id ${info.lastInsertRowid}).`);
}

console.log('[seed] Done. Remove SUPERADMIN_* values from .env now.');
