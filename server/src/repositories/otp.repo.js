'use strict';

const db = require('../db');

const insert = db.prepare(
  `INSERT INTO otp_codes (user_id, purpose, code_hash, expires_at)
   VALUES (@user_id, @purpose, @code_hash, @expires_at)`
);

// Most recent unconsumed, unexpired code for a user+purpose.
const latestActive = db.prepare(
  `SELECT * FROM otp_codes
   WHERE user_id = @user_id AND purpose = @purpose AND consumed_at IS NULL
     AND expires_at > datetime('now')
   ORDER BY id DESC LIMIT 1`
);

const incAttempts = db.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?');
const consume = db.prepare("UPDATE otp_codes SET consumed_at = datetime('now') WHERE id = ?");
// Invalidate any prior outstanding codes of the same purpose before issuing a new one.
const invalidatePrior = db.prepare(
  "UPDATE otp_codes SET consumed_at = datetime('now') WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL"
);

module.exports = {
  create: (row) => insert.run(row),
  latestActive: (userId, purpose) => latestActive.get({ user_id: userId, purpose }),
  incrementAttempts: (id) => incAttempts.run(id),
  markConsumed: (id) => consume.run(id),
  invalidatePrior: (userId, purpose) => invalidatePrior.run(userId, purpose),
};
