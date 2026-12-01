'use strict';

/**
 * Single shared better-sqlite3 connection.
 * The DB file lives at DB_PATH (outside the public web root). Directory is
 * created on first use and the file is chmod 0600 so it is never world-readable.
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'wgih.db');

const dir = path.dirname(DB_PATH);
if (!fs.existsSync(dir)) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}

const db = new Database(DB_PATH);

// WAL improves concurrent read/write; foreign keys enforced for integrity.
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Restrict permissions on the DB file (best-effort; no-op on platforms without chmod).
try {
  fs.chmodSync(DB_PATH, 0o600);
} catch (_) {
  /* ignore on Windows / unsupported FS */
}

module.exports = db;
module.exports.DB_PATH = DB_PATH;
