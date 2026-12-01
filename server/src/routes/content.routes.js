'use strict';

/**
 * Generic content CRUD for all types in contentTypes.js. One handler set,
 * uniform server-side authorization:
 *
 *   - admin / super_admin : full access to every type and every row; their
 *     creates are auto-approved; they alone can approve/reject/publish.
 *   - country_rep         : may CRUD country-scoped types, but ONLY rows whose
 *     country_id equals their own. Their creates start as 'pending'.
 *   - member              : may CRUD user-owned types, but ONLY their own rows
 *     (submitted_by = them). Their creates start as 'pending'.
 *
 * adminOnly types (partners, hero_slides) reject reps/members outright.
 */

const express = require('express');
const contentTypes = require('../content/contentTypes');
const repo = require('../repositories/content.repo');
const audit = require('../repositories/audit.repo');
const { requireAuth } = require('../middleware/auth.mw');

const router = express.Router();
const isAdmin = (u) => u.role === 'admin' || u.role === 'super_admin';
const clientIp = (req) => req.ip || null;

// Resolve :type → config or 404.
router.param('type', (req, res, next, typeName) => {
  const type = contentTypes.get(typeName);
  if (!type) return res.status(404).json({ error: 'unknown_type', message: 'Unknown content type.' });
  req.contentType = type;
  next();
});

/** Can this user act on this row? Returns {ok} or {ok:false, status, msg}. */
function authorize(user, type, row, { forWrite }) {
  if (isAdmin(user)) return { ok: true };
  if (type.adminOnly) return { ok: false, status: 403, msg: 'Administrators only.' };

  if (user.role === 'country_rep') {
    if (!type.countryScoped) return { ok: false, status: 403, msg: 'Not permitted for your role.' };
    if (!user.countryId) return { ok: false, status: 403, msg: 'No country assigned to your account.' };
    if (row && row.country_id !== user.countryId) {
      return { ok: false, status: 403, msg: 'You can only manage your own country’s records.' };
    }
    return { ok: true };
  }
  if (user.role === 'member') {
    if (!type.userOwned) return { ok: false, status: 403, msg: 'Not permitted for your role.' };
    if (forWrite && row && row.submitted_by !== user.id) {
      return { ok: false, status: 403, msg: 'You can only manage your own submissions.' };
    }
    return { ok: true };
  }
  return { ok: false, status: 403, msg: 'Not permitted.' };
}

// GET /api/content/:type  — scoped listing for the dashboards.
router.get('/:type', requireAuth, (req, res) => {
  const type = req.contentType;
  const user = req.session.user;
  const where = {};

  if (!isAdmin(user)) {
    if (type.adminOnly) return res.status(403).json({ error: 'forbidden', message: 'Administrators only.' });
    if (user.role === 'country_rep') {
      if (!type.countryScoped) return res.status(403).json({ error: 'forbidden', message: 'Not permitted.' });
      where.country_id = user.countryId;
    } else if (user.role === 'member') {
      if (!type.userOwned) return res.status(403).json({ error: 'forbidden', message: 'Not permitted.' });
      where.submitted_by = user.id;
    }
  } else if (req.query.country) {
    where.country_id = req.query.country;
  }
  if (req.query.status) where.approval_status = req.query.status;

  res.json({ ok: true, items: repo.list(type, { where }) });
});

// POST /api/content/:type  — create. Reps/members → pending; admins → approved.
router.post('/:type', requireAuth, (req, res) => {
  const type = req.contentType;
  const user = req.session.user;
  const input = req.body || {};

  // Country scoping: reps are forced onto their own country.
  if (type.countryScoped) {
    if (user.role === 'country_rep') input.country_id = user.countryId;
  }
  const auth = authorize(user, type, null, { forWrite: true });
  if (!auth.ok) return res.status(auth.status).json({ error: 'forbidden', message: auth.msg });

  for (const r of type.required || []) {
    if (!input[r]) return res.status(400).json({ error: 'missing_field', message: `${r} is required.` });
  }

  const approvalStatus = isAdmin(user) ? 'approved' : 'pending';
  const row = repo.create(type, input, { submittedBy: user.id, approvalStatus });
  audit.log({ actorUserId: user.id, action: 'content.create', targetType: type.table, targetId: row.id, detail: { approvalStatus }, ip: clientIp(req) });
  res.status(201).json({ ok: true, item: row });
});

// PUT /api/content/:type/:id  — update an existing row.
router.put('/:type/:id', requireAuth, (req, res) => {
  const type = req.contentType;
  const user = req.session.user;
  const row = repo.getById(type, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found', message: 'Record not found.' });

  const auth = authorize(user, type, row, { forWrite: true });
  if (!auth.ok) return res.status(auth.status).json({ error: 'forbidden', message: auth.msg });

  const input = req.body || {};
  // Reps/members cannot move a row to another country or change ownership.
  if (!isAdmin(user)) {
    delete input.country_id;
    delete input.submitted_by;
  }
  // A non-admin edit re-enters the approval queue.
  const updated = repo.update(type, req.params.id, input);
  let finalRow = updated;
  if (!isAdmin(user) && repo.columnsOf(type).approval_status) {
    finalRow = repo.setFlags(type, req.params.id, { approvalStatus: 'pending' });
  }
  audit.log({ actorUserId: user.id, action: 'content.update', targetType: type.table, targetId: req.params.id, ip: clientIp(req) });
  res.json({ ok: true, item: finalRow });
});

// PATCH /api/content/:type/:id/status — approve/reject/publish (ADMIN ONLY).
router.patch('/:type/:id/status', requireAuth, (req, res) => {
  const type = req.contentType;
  const user = req.session.user;
  if (!isAdmin(user)) return res.status(403).json({ error: 'forbidden', message: 'Only administrators can review content.' });

  const row = repo.getById(type, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found', message: 'Record not found.' });

  const { approvalStatus, published, displayOrder } = req.body || {};
  if (approvalStatus && !['draft', 'pending', 'approved', 'rejected'].includes(approvalStatus)) {
    return res.status(400).json({ error: 'invalid_status', message: 'Invalid approval status.' });
  }
  const updated = repo.setFlags(type, req.params.id, { approvalStatus, published, displayOrder });
  audit.log({ actorUserId: user.id, action: 'content.review', targetType: type.table, targetId: req.params.id, detail: { approvalStatus, published }, ip: clientIp(req) });
  res.json({ ok: true, item: updated });
});

// DELETE /api/content/:type/:id
router.delete('/:type/:id', requireAuth, (req, res) => {
  const type = req.contentType;
  const user = req.session.user;
  const row = repo.getById(type, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found', message: 'Record not found.' });

  const auth = authorize(user, type, row, { forWrite: true });
  if (!auth.ok) return res.status(auth.status).json({ error: 'forbidden', message: auth.msg });

  repo.remove(type, req.params.id);
  audit.log({ actorUserId: user.id, action: 'content.delete', targetType: type.table, targetId: req.params.id, ip: clientIp(req) });
  res.json({ ok: true });
});

module.exports = router;
