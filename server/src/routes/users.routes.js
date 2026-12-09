'use strict';

/**
 * User administration. Authorization rules (server-enforced):
 *  - List/view: admin or super_admin. Admins NEVER see super_admin rows.
 *  - Create admin/country_rep, change roles, suspend/restore: super_admin only.
 *  - Admins may create/suspend members and country_reps but cannot touch admins
 *    or super_admins, and can never grant super_admin.
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const usersRepo = require('../repositories/users.repo');
const rolesRepo = require('../repositories/roles.repo');
const audit = require('../repositories/audit.repo');
const { requireAdmin, requireSuperAdmin } = require('../middleware/auth.mw');

// Tables whose rows reference a user and must be DETACHED (never deleted) when
// that user is removed. We null the references explicitly in a transaction so
// behaviour is identical regardless of how each column's FK was created.
const USER_REF_COLUMNS = [
  ['countries', 'rep_user_id'],
  ['companies', 'submitted_by'],
  ['investors', 'submitted_by'],
  ['programs', 'submitted_by'],
  ['events', 'submitted_by'],
  ['articles', 'submitted_by'],
  ['announcements', 'submitted_by'],
  ['galleries', 'submitted_by'],
  ['opportunities', 'submitted_by'],
];

function columnExists(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
}

// Detach all of a user's references (set them NULL), preserving the rows, then
// delete the user — all atomically.
const detachAndDelete = db.transaction((userId) => {
  for (const [table, col] of USER_REF_COLUMNS) {
    if (columnExists(table, col)) {
      db.prepare(`UPDATE ${table} SET ${col} = NULL WHERE ${col} = ?`).run(userId);
    }
  }
  usersRepo.remove(userId);
});

const router = express.Router();
const clientIp = (req) => req.ip || null;
const ASSIGNABLE_BY_ADMIN = ['member', 'country_rep'];

// GET /api/users  (admin+). The Super Admin account never appears in this
// management listing for ANY caller — it is a private control account.
router.get('/', requireAdmin, (req, res) => {
  const rows = usersRepo.list({
    includeSuper: false,
    roleName: req.query.role || null,
    countryId: req.query.country || null,
  });
  res.json({ ok: true, users: rows });
});

// GET /api/users/:id  (admin+). Admins cannot view a super_admin record.
router.get('/:id', requireAdmin, (req, res) => {
  const u = usersRepo.getById(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'not_found', message: 'User not found.' });
  if (u.role === 'super_admin' && req.session.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'forbidden', message: 'Not permitted.' });
  }
  res.json({ ok: true, user: usersRepo.toPublic(u) });
});

// POST /api/users  — create an account with an assigned temp password.
router.post('/', requireAdmin, (req, res) => {
  const actor = req.session.user;
  const { username, email, role, tempPassword, countryId, fullName } = req.body || {};

  if (!username || !email || !tempPassword) {
    return res.status(400).json({ error: 'missing_fields', message: 'username, email and tempPassword are required.' });
  }
  if (tempPassword.length < 8) {
    return res.status(400).json({ error: 'weak_password', message: 'Temporary password must be at least 8 characters.' });
  }

  const targetRoleName = role || 'member';
  if (targetRoleName === 'super_admin') {
    return res.status(403).json({ error: 'forbidden', message: 'super_admin accounts cannot be created here.' });
  }
  // Admins may only assign member/country_rep; only super_admin may create admins.
  if (actor.role !== 'super_admin' && !ASSIGNABLE_BY_ADMIN.includes(targetRoleName)) {
    audit.log({ actorUserId: actor.id, action: 'user.create_denied', targetType: 'role', targetId: targetRoleName, ip: clientIp(req) });
    return res.status(403).json({ error: 'forbidden', message: 'You cannot create that role.' });
  }

  const roleRow = rolesRepo.getByName(targetRoleName);
  if (!roleRow) return res.status(400).json({ error: 'invalid_role', message: 'Unknown role.' });

  if (usersRepo.getByUsername(username)) return res.status(409).json({ error: 'username_taken', message: 'Username already exists.' });
  if (usersRepo.getByEmail(email)) return res.status(409).json({ error: 'email_taken', message: 'Email already exists.' });

  const hash = bcrypt.hashSync(tempPassword, 12);
  const info = usersRepo.create({
    username, email, password_hash: hash, role_id: roleRow.id,
    country_id: null, full_name: fullName || null,
    status: 'active', must_change_password: 1, email_verified: 1, created_by: actor.id,
  });
  if (targetRoleName === 'country_rep' && countryId) {
    const out = require('../repositories/countries.repo').assignRep(countryId, Number(info.lastInsertRowid));
    if (!out.ok) return res.status(400).json({ error: 'assign_failed', message: out.error + ' The account was created without a country.' });
  }
  audit.log({ actorUserId: actor.id, action: 'user.create', targetType: 'user', targetId: info.lastInsertRowid, detail: { role: targetRoleName }, ip: clientIp(req) });
  res.status(201).json({ ok: true, user: usersRepo.toPublic(usersRepo.getById(info.lastInsertRowid)) });
});

// PATCH /api/users/:id/role  — change a user's role (super_admin only).
router.patch('/:id/role', requireSuperAdmin, (req, res) => {
  const actor = req.session.user;
  const id = Number(req.params.id);
  const { role, countryId } = req.body || {};
  const target = usersRepo.getById(id);
  if (!target) return res.status(404).json({ error: 'not_found', message: 'User not found.' });

  if (target.role === 'super_admin') {
    return res.status(403).json({ error: 'forbidden', message: 'The Super Admin role cannot be changed here.' });
  }
  if (role === 'super_admin') {
    return res.status(403).json({ error: 'forbidden', message: 'Cannot promote to Super Admin.' });
  }
  const roleRow = rolesRepo.getByName(role);
  if (!roleRow) return res.status(400).json({ error: 'invalid_role', message: 'Unknown role.' });

  usersRepo.setRole(id, roleRow.id, null);
  const countriesRepo = require('../repositories/countries.repo');
  if (role === 'country_rep' && (countryId || target.country_id)) {
    const out = countriesRepo.assignRep(countryId || target.country_id, id);
    if (!out.ok) return res.status(400).json({ error: 'assign_failed', message: out.error });
  } else {
    require('../db').prepare('UPDATE countries SET rep_user_id = NULL WHERE rep_user_id = ?').run(id);
  }
  audit.log({ actorUserId: actor.id, action: 'user.role_change', targetType: 'user', targetId: id, detail: { from: target.role, to: role }, ip: clientIp(req) });
  res.json({ ok: true, user: usersRepo.toPublic(usersRepo.getById(id)) });
});

// PUT /api/users/:id  — edit an account (username, email, full name, and for
// representatives the assigned country). Works for ANY country — the country is
// just a value admins set. Admins cannot edit admins/super_admins; only a
// super_admin can. Changing country only rewrites users.country_id; it never
// touches the country office record or any content.
router.put('/:id', requireAdmin, (req, res) => {
  const actor = req.session.user;
  const id = Number(req.params.id);
  const target = usersRepo.getById(id);
  if (!target) return res.status(404).json({ error: 'not_found', message: 'User not found.' });

  if (target.role === 'super_admin') {
    return res.status(403).json({ error: 'forbidden', message: 'The Super Admin account cannot be modified.' });
  }
  if (actor.role !== 'super_admin' && target.role === 'admin') {
    return res.status(403).json({ error: 'forbidden', message: 'Only a Super Admin can modify an Admin.' });
  }

  const { username, email, fullName, countryId } = req.body || {};
  const nextUsername = username || target.username;
  const nextEmail = email || target.email;

  const uClash = usersRepo.getByUsername(nextUsername);
  if (uClash && uClash.id !== id) return res.status(409).json({ error: 'username_taken', message: 'Username already exists.' });
  const eClash = usersRepo.getByEmail(nextEmail);
  if (eClash && eClash.id !== id) return res.status(409).json({ error: 'email_taken', message: 'Email already exists.' });

  usersRepo.updateProfile({ id, username: nextUsername, email: nextEmail, phone: target.phone || null, full_name: fullName ?? target.full_name });

  // Country (re)assignment applies to representatives. Setting it for a
  // representative moves which country's data they manage — nothing is deleted.
  if (countryId !== undefined && target.role === 'country_rep') {
    const countriesRepo = require('../repositories/countries.repo');
    if (countryId) {
      const out = countriesRepo.assignRep(countryId, id);
      if (!out.ok) return res.status(400).json({ error: 'assign_failed', message: out.error });
    } else {
      require('../db').prepare('UPDATE countries SET rep_user_id = NULL WHERE rep_user_id = ?').run(id);
      usersRepo.setCountry(id, null);
    }
  }
  audit.log({ actorUserId: actor.id, action: 'user.update', targetType: 'user', targetId: id, detail: { countryId }, ip: clientIp(req) });
  res.json({ ok: true, user: usersRepo.toPublic(usersRepo.getById(id)) });
});

// DELETE /api/users/:id  — remove an account. Thanks to ON DELETE SET NULL on
// countries.rep_user_id and content.submitted_by, deleting a representative
// detaches them from their country office and submissions but DELETES NO
// country data or content. Admins cannot delete admins/super_admins or self.
router.delete('/:id', requireAdmin, (req, res) => {
  const actor = req.session.user;
  const id = Number(req.params.id);
  const target = usersRepo.getById(id);
  if (!target) return res.status(404).json({ error: 'not_found', message: 'User not found.' });

  if (target.role === 'super_admin') {
    return res.status(403).json({ error: 'forbidden', message: 'The Super Admin account cannot be deleted.' });
  }
  if (actor.role !== 'super_admin' && target.role === 'admin') {
    return res.status(403).json({ error: 'forbidden', message: 'Only a Super Admin can delete an Admin.' });
  }
  if (target.id === actor.id) {
    return res.status(400).json({ error: 'self_action', message: 'You cannot delete your own account.' });
  }

  // Detach the user from its country office and any content (set references
  // NULL), then delete the account. Country data and content are preserved.
  detachAndDelete(id);
  audit.log({ actorUserId: actor.id, action: 'user.delete', targetType: 'user', targetId: id, detail: { username: target.username, role: target.role, country_id: target.country_id }, ip: clientIp(req) });
  res.json({ ok: true });
});

// PATCH /api/users/:id/status  — suspend/restore.
router.patch('/:id/status', requireAdmin, (req, res) => {
  const actor = req.session.user;
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!['active', 'suspended'].includes(status)) {
    return res.status(400).json({ error: 'invalid_status', message: 'status must be active or suspended.' });
  }
  const target = usersRepo.getById(id);
  if (!target) return res.status(404).json({ error: 'not_found', message: 'User not found.' });

  // Protect super_admin and restrict admins from acting on admins.
  if (target.role === 'super_admin') {
    return res.status(403).json({ error: 'forbidden', message: 'The Super Admin account cannot be modified.' });
  }
  if (actor.role !== 'super_admin' && target.role === 'admin') {
    return res.status(403).json({ error: 'forbidden', message: 'Only a Super Admin can modify an Admin.' });
  }
  if (target.id === actor.id) {
    return res.status(400).json({ error: 'self_action', message: 'You cannot change your own status.' });
  }

  usersRepo.setStatus(id, status);
  audit.log({ actorUserId: actor.id, action: 'user.status_change', targetType: 'user', targetId: id, detail: { status }, ip: clientIp(req) });
  res.json({ ok: true });
});

module.exports = router;
