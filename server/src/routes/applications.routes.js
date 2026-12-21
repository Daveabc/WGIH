'use strict';

/**
 * Public partner enquiry intake + private admin review.
 * Enquiries are stored in the existing applications table; the supplier's
 * direct sales/contact channels are intentionally not exposed on showcase pages.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const audit = require('../repositories/audit.repo');
const { requireAdmin } = require('../middleware/auth.mw');

const router = express.Router();

const submitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'rate_limited', message: 'Too many enquiries were submitted from this connection. Please try again later.' },
});

const clean = (value, max) => String(value == null ? '' : value)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  .trim()
  .slice(0, max);

// POST /api/applications — public WGIH-coordinated partner enquiry.
// The route is intentionally limited to the partner enquiry type; users cannot
// submit arbitrary database kinds or assign themselves to a country/user.
router.post('/', submitLimiter, (req, res) => {
  const body = req.body || {};

  // Honeypot: quietly acknowledge bot submissions without storing them.
  if (clean(body.website, 200)) {
    return res.status(202).json({ ok: true, message: 'Your enquiry has been received by WGIH.' });
  }

  const name = clean(body.name, 120);
  const email = clean(body.email, 180).toLowerCase();
  const org = clean(body.org, 180);
  const message = clean(body.message, 5000);
  const refType = clean(body.refType || 'company', 40);
  const refId = clean(body.refId || 'star-vision', 80);

  if (name.length < 2) {
    return res.status(400).json({ error: 'invalid_name', message: 'Please enter your name.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'invalid_email', message: 'Please enter a valid email address.' });
  }
  if (message.length < 12) {
    return res.status(400).json({ error: 'message_too_short', message: 'Please provide a little more detail about your enquiry.' });
  }
  if (refType !== 'company' || !/^[a-z0-9-]{2,80}$/i.test(refId)) {
    return res.status(400).json({ error: 'invalid_reference', message: 'The company enquiry reference is invalid.' });
  }

  const result = db.prepare(
    `INSERT INTO applications (kind, name, email, org, message, ref_type, ref_id, handled)
     VALUES ('partner_inquiry', @name, @email, @org, @message, @refType, @refId, 0)`
  ).run({ name, email, org: org || null, message, refType, refId });

  audit.log({
    actorUserId: null,
    action: 'application.partner_inquiry_received',
    targetType: 'application',
    targetId: result.lastInsertRowid,
    detail: { company: refId, category: 'partner_inquiry' },
    ip: req.ip || null,
  });

  return res.status(201).json({
    ok: true,
    id: result.lastInsertRowid,
    message: 'Your enquiry has been submitted to WGIH for review and coordination.',
  });
});

// GET /api/applications — administrators only.
router.get('/', requireAdmin, (req, res) => {
  const rows = db.prepare(
    `SELECT id, name, email, org, message, ref_type, ref_id, handled, created_at
       FROM applications
      WHERE kind = 'partner_inquiry'
      ORDER BY id DESC
      LIMIT 200`
  ).all();
  res.json({ ok: true, items: rows });
});

// PATCH /api/applications/:id/handled — administrators only.
router.patch('/:id/handled', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const handled = req.body && req.body.handled ? 1 : 0;
  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ error: 'invalid_id', message: 'Invalid enquiry identifier.' });
  }
  const result = db.prepare(
    `UPDATE applications SET handled = @handled
      WHERE id = @id AND kind = 'partner_inquiry'`
  ).run({ id, handled });
  if (!result.changes) {
    return res.status(404).json({ error: 'not_found', message: 'Partner enquiry not found.' });
  }
  audit.log({
    actorUserId: req.session.user.id,
    action: handled ? 'application.partner_inquiry_handled' : 'application.partner_inquiry_reopened',
    targetType: 'application',
    targetId: id,
    ip: req.ip || null,
  });
  res.json({ ok: true, id, handled });
});

module.exports = router;
