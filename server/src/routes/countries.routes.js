'use strict';

/**
 * Country office records.
 *  - admin/super_admin : list all, create, update any, (re)assign reps.
 *  - country_rep       : read + update ONLY their own assigned country.
 *  - member            : read list (public-ish office info) but not mutate.
 */

const express = require('express');
const countries = require('../repositories/countries.repo');
const db = require('../db');
const audit = require('../repositories/audit.repo');
const { requireAuth, requireAdmin } = require('../middleware/auth.mw');

const router = express.Router();
const isAdmin = (u) => u.role === 'admin' || u.role === 'super_admin';
const clientIp = (req) => req.ip || null;

// GET /api/countries — list (any authenticated user).
router.get('/', requireAuth, (req, res) => {
  res.json({ ok: true, countries: countries.list() });
});

// GET /api/countries/:id
router.get('/:id', requireAuth, (req, res) => {
  const c = countries.getById(req.params.id);
  if (!c) return res.status(404).json({ error: 'not_found', message: 'Country not found.' });
  res.json({ ok: true, country: c });
});

// POST /api/countries — admin only.
router.post('/', requireAdmin, (req, res) => {
  if (!req.body || !req.body.name) return res.status(400).json({ error: 'missing_field', message: 'name is required.' });
  const c = countries.create(req.body);
  audit.log({ actorUserId: req.session.user.id, action: 'country.create', targetType: 'country', targetId: c.id, ip: clientIp(req) });
  res.status(201).json({ ok: true, country: c });
});

// PUT /api/countries/:id — admin: any; rep: only own country, limited fields.
router.put('/:id', requireAuth, (req, res) => {
  const user = req.session.user;
  const c = countries.getById(req.params.id);
  if (!c) return res.status(404).json({ error: 'not_found', message: 'Country not found.' });

  if (!isAdmin(user)) {
    if (user.role !== 'country_rep' || user.countryId !== c.id) {
      return res.status(403).json({ error: 'forbidden', message: 'You can only manage your assigned country.' });
    }
    // Reps may only edit office/profile/contact fields — never assignment, visibility, status or order.
    const safe = {};
    for (const k of countries.REP_EDITABLE) if (req.body && req.body[k] !== undefined) safe[k] = req.body[k];
    req.body = safe;
  }
  if (isAdmin(user) && req.body && req.body.rep_user_id !== undefined) {
    const out = countries.assignRep(c.id, req.body.rep_user_id || null);
    if (!out.ok) return res.status(400).json({ error: 'assign_failed', message: out.error });
    delete req.body.rep_user_id;
  }
  if (req.body && req.body.details && typeof req.body.details !== 'string') req.body.details = JSON.stringify(req.body.details);
  const updated = countries.update(req.params.id, req.body || {});
  audit.log({ actorUserId: user.id, action: 'country.update', targetType: 'country', targetId: req.params.id, ip: clientIp(req) });
  res.json({ ok: true, country: updated });
});

// PUT /api/countries/:id/representative — assign/reassign/unassign (admin). body: { userId | null }
router.put('/:id/representative', requireAdmin, (req, res) => {
  const out = countries.assignRep(req.params.id, (req.body || {}).userId || null);
  if (!out.ok) return res.status(400).json({ error: 'assign_failed', message: out.error });
  audit.log({ actorUserId: req.session.user.id, action: 'country.assign_rep', targetType: 'country', targetId: req.params.id, detail: { userId: (req.body || {}).userId || null }, ip: clientIp(req) });
  res.json({ ok: true, country: countries.getById(req.params.id) });
});

// DELETE /api/countries/:id — admin. Blocked while content still belongs to the country unless ?force=1.
router.delete('/:id', requireAdmin, (req, res) => {
  const id = req.params.id;
  if (!countries.getById(id)) return res.status(404).json({ error: 'not_found', message: 'Country not found.' });
  const tables = ['companies', 'investors', 'programs', 'events', 'articles', 'announcements', 'galleries', 'opportunities'];
  let used = 0;
  for (const t of tables) { try { used += db.prepare(`SELECT COUNT(*) n FROM ${t} WHERE country_id = ?`).get(id).n; } catch (_) { /* table lacks column */ } }
  if (used && req.query.force !== '1') return res.status(409).json({ error: 'in_use', message: `${used} content item(s) belong to this country. Reassign them or confirm forced deletion.` });
  countries.remove(id);
  audit.log({ actorUserId: req.session.user.id, action: 'country.delete', targetType: 'country', targetId: id, ip: clientIp(req) });
  res.json({ ok: true });
});

module.exports = router;
