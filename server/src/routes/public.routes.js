'use strict';

/**
 * Public, read-only, unauthenticated endpoints that expose ONLY published +
 * approved content for the live website to consume (progressive enhancement).
 * No private fields: contact columns and submitter ids are stripped.
 */

const express = require('express');
const contentTypes = require('../content/contentTypes');
const repo = require('../repositories/content.repo');
const db = require('../db');

const router = express.Router();

const PUBLIC_STRIP = new Set([
  'submitted_by', 'contact_person', 'contact_phone', 'contact_email',
  'contact_wechat', 'contact_address', 'approval_status',
]);

function sanitize(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) if (!PUBLIC_STRIP.has(k)) out[k] = v;
  return out;
}

// GET /api/public/:type — published + approved rows only.
router.get('/:type', (req, res) => {
  const type = contentTypes.get(req.params.type);
  if (!type) return res.status(404).json({ error: 'unknown_type' });
  const where = {};
  if (req.query.country) where.country_id = req.query.country;
  const items = repo.list(type, { where, includeUnpublished: false }).map(sanitize);
  res.json({ ok: true, items });
});

// GET /api/public/homepage/sections — visible homepage sections in order.
router.get('/homepage/sections', (req, res) => {
  const rows = db.prepare(
    'SELECT section_key, title, visible, display_order FROM homepage_sections WHERE visible = 1 ORDER BY display_order ASC'
  ).all();
  res.json({ ok: true, sections: rows });
});

module.exports = router;
