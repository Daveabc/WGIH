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

// Admin edits must show up on the next page view: browsers revalidate (ETag) instead of reusing a stale copy.
router.use((req, res, next) => { res.set('Cache-Control', 'no-cache'); next(); });

// Media-aware, ordered, published-only public endpoints (registered BEFORE the generic /:type).
const REP_PUBLIC = ['id', 'name', 'iso', 'flag', 'city', 'intro', 'blurb', 'phone', 'email', 'hero', 'display_order',
  'rep_name', 'rep_title', 'rep_bio', 'rep_photo', 'map_x', 'map_y', 'details'];

router.get('/countries', (req, res) => {
  const rows = db.prepare("SELECT * FROM countries WHERE published = 1 AND status = 'active' ORDER BY display_order, name").all();
  const items = rows.map((c) => {
    const o = {}; for (const k of REP_PUBLIC) o[k] = c[k];
    if (c.public_contact) { o.rep_email = c.rep_email; o.rep_phone = c.rep_phone; }
    try { o.details = c.details ? JSON.parse(c.details) : {}; } catch (_) { o.details = {}; }
    return o;
  });
  res.json({ ok: true, items });
});

router.get('/hero_slides', (req, res) => {
  res.json({ ok: true, items: db.prepare('SELECT * FROM hero_slides WHERE published = 1 ORDER BY display_order, id').all() });
});

router.get('/partners', (req, res) => {
  res.json({ ok: true, items: db.prepare('SELECT id, name, logo, url, category, description, display_order FROM partners WHERE published = 1 ORDER BY display_order, id').all() });
});

// Gallery: published uploads + (optionally) photos collected from approved events/programs/articles.
router.get('/galleries', (req, res) => {
  const items = db.prepare("SELECT id, title, image, caption, country_id, kind, display_order FROM galleries WHERE published = 1 ORDER BY display_order, id DESC").all();
  res.json({ ok: true, items });
});

// Public downloadable attachments for a record (private/non-downloadable files are never listed).
router.get('/attachments/:type/:id', (req, res) => {
  const type = contentTypes.get(req.params.type);
  if (!type) return res.status(404).json({ error: 'unknown_type' });
  const row = repo.getById(type, req.params.id);
  const live = row && (row.published === undefined || row.published === 1) && (!row.approval_status || row.approval_status === 'approved');
  if (!live) return res.json({ ok: true, items: [] });
  const items = db.prepare(`SELECT a.id, a.title, a.description, m.ext, m.size, m.mime, m.public_url AS url
    FROM content_attachments a JOIN media m ON m.id = a.media_id
    WHERE a.content_type = ? AND a.content_id = ? AND a.downloadable = 1 AND m.visibility = 'public' ORDER BY a.display_order, a.id`)
    .all(req.params.type, String(req.params.id));
  res.json({ ok: true, items });
});

const PUBLIC_STRIP = new Set([
  'submitted_by', 'contact_person', 'contact_phone', 'contact_email',
  'contact_wechat', 'contact_address', 'approval_status',
]);

function sanitize(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) if (!PUBLIC_STRIP.has(k)) out[k] = v;
  return out;
}

// GET /api/public/homepage/sections — visible homepage sections in order.
router.get('/homepage/sections', (req, res) => {
  const rows = db.prepare(
    'SELECT section_key, title, visible, display_order FROM homepage_sections WHERE visible = 1 ORDER BY display_order ASC'
  ).all();
  res.json({ ok: true, sections: rows });
});

// GET /api/public/:type — published + approved rows only.
router.get('/:type', (req, res) => {
  const type = contentTypes.get(req.params.type);
  if (!type) return res.status(404).json({ error: 'unknown_type' });
  const where = {};
  if (req.query.country) where.country_id = req.query.country;
  if (req.query.id) where.id = String(req.query.id);
  if (req.query.group_key) where.group_key = String(req.query.group_key);
  const items = repo.list(type, { where, includeUnpublished: false, limit: Math.min(Number(req.query.limit) || 500, 500) }).map(sanitize);
  res.json({ ok: true, items });
});

module.exports = router;
