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
const usersRepo = require('../repositories/users.repo');
const rolesRepo = require('../repositories/roles.repo');
const audit = require('../repositories/audit.repo');
const { requireAdmin, requireSuperAdmin } = require('../middleware/auth.mw');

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
    country_id: countryId || null, full_name: fullName || null,
    status: 'active', must_change_password: 1, email_verified: 1, created_by: actor.id,
  });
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

  usersRepo.setRole(id, roleRow.id, role === 'country_rep' ? (countryId || target.country_id) : null);
  audit.log({ actorUserId: actor.id, action: 'user.role_change', targetType: 'user', targetId: id, detail: { from: target.role, to: role }, ip: clientIp(req) });
  res.json({ ok: true, user: usersRepo.toPublic(usersRepo.getById(id)) });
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
