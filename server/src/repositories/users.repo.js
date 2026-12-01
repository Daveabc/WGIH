'use strict';

const db = require('../db');

/**
 * All queries use prepared statements (parameterized) — no string concatenation,
 * so SQL injection is not possible through these paths. A joined `role` name is
 * included for convenience; callers must still enforce authorization.
 */

const SELECT_WITH_ROLE = `
  SELECT u.*, r.name AS role
  FROM users u
  JOIN roles r ON r.id = u.role_id
`;

const byId = db.prepare(`${SELECT_WITH_ROLE} WHERE u.id = ?`);
const byUsername = db.prepare(`${SELECT_WITH_ROLE} WHERE u.username = ?`);
const byEmail = db.prepare(`${SELECT_WITH_ROLE} WHERE u.email = ?`);
const byPhone = db.prepare(`${SELECT_WITH_ROLE} WHERE u.phone = ?`);
// For password reset: match a single identifier against username, email or phone.
const byIdentifier = db.prepare(`${SELECT_WITH_ROLE} WHERE u.username = @v OR u.email = @v OR u.phone = @v`);

const insert = db.prepare(
  `INSERT INTO users (username, email, phone, password_hash, role_id, country_id, full_name, status, must_change_password, email_verified, phone_verified, created_by)
   VALUES (@username, @email, @phone, @password_hash, @role_id, @country_id, @full_name, @status, @must_change_password, @email_verified, @phone_verified, @created_by)`
);

const updatePassword = db.prepare(
  "UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = datetime('now') WHERE id = ?"
);
const updateProfile = db.prepare(
  "UPDATE users SET username = @username, email = @email, phone = @phone, full_name = @full_name, updated_at = datetime('now') WHERE id = @id"
);
const updateStatus = db.prepare(
  "UPDATE users SET status = ?, updated_at = datetime('now') WHERE id = ?"
);
const updateCountry = db.prepare(
  "UPDATE users SET country_id = ?, updated_at = datetime('now') WHERE id = ?"
);
const deleteById = db.prepare('DELETE FROM users WHERE id = ?');
const updateRole = db.prepare(
  "UPDATE users SET role_id = ?, country_id = ?, updated_at = datetime('now') WHERE id = ?"
);
const setEmailVerified = db.prepare(
  "UPDATE users SET email_verified = 1, status = CASE WHEN status = 'pending' THEN 'active' ELSE status END, updated_at = datetime('now') WHERE id = ?"
);

/**
 * List users, optionally filtered by role name or country. Super admins are
 * EXCLUDED unless includeSuper is explicitly true (only the super admin's own
 * tooling passes that). Password hashes are never selected here.
 */
function list({ includeSuper = false, roleName = null, countryId = null, limit = 200, offset = 0 } = {}) {
  const clauses = [];
  const params = {};
  if (!includeSuper) clauses.push("r.name != 'super_admin'");
  if (roleName) { clauses.push('r.name = @roleName'); params.roleName = roleName; }
  if (countryId) { clauses.push('u.country_id = @countryId'); params.countryId = countryId; }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  params.limit = limit;
  params.offset = offset;
  const sql = `
    SELECT u.id, u.username, u.email, u.full_name, u.status, u.must_change_password,
           u.email_verified, u.country_id, u.created_at, r.name AS role
    FROM users u JOIN roles r ON r.id = u.role_id
    ${where}
    ORDER BY u.id DESC
    LIMIT @limit OFFSET @offset`;
  return db.prepare(sql).all(params);
}

/** Strip sensitive fields before returning a user to any client. */
function toPublic(u) {
  if (!u) return null;
  const { password_hash, ...safe } = u;
  return safe;
}

module.exports = {
  getById: (id) => byId.get(id),
  getByUsername: (username) => byUsername.get(username),
  getByEmail: (email) => byEmail.get(email),
  getByPhone: (phone) => byPhone.get(phone),
  getByIdentifier: (v) => byIdentifier.get({ v }),
  create: (row) => insert.run({
    email: null,
    phone: null,
    full_name: null,
    country_id: null,
    status: 'active',
    must_change_password: 0,
    email_verified: 0,
    phone_verified: 0,
    created_by: null,
    ...row,
  }),
  setPassword: (id, hash) => updatePassword.run(hash, id),
  updateProfile: (row) => updateProfile.run(row),
  setStatus: (id, status) => updateStatus.run(status, id),
  setRole: (id, roleId, countryId = null) => updateRole.run(roleId, countryId, id),
  setCountry: (id, countryId) => updateCountry.run(countryId, id),
  remove: (id) => deleteById.run(id),
  markEmailVerified: (id) => setEmailVerified.run(id),
  list,
  toPublic,
};
