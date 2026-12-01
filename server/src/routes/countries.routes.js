'use strict';

/**
 * Country office records.
 *  - admin/super_admin : list all, create, update any, (re)assign reps.
 *  - country_rep       : read + update ONLY their own assigned country.
 *  - member            : read list (public-ish office info) but not mutate.
 */

const express = require('express');
const countries = require('../repositories/countries.repo');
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
    // Reps cannot reassign the representative, publish state, or status.
    delete req.body.rep_user_id;
    delete req.body.published;
    delete req.body.status;
    delete req.body.display_order;
  }
  const updated = countries.update(req.params.id, req.body || {});
  audit.log({ actorUserId: user.id, action: 'country.update', targetType: 'country', targetId: req.params.id, ip: clientIp(req) });
  res.json({ ok: true, country: updated });
});

module.exports = router;
