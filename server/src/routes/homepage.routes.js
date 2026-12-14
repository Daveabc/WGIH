'use strict';

/**
 * Homepage CMS.
 *  pub   GET /api/public/homepage            one payload for the whole public homepage
 *        GET /api/public/homepage/sections   (kept for compatibility)
 *  admin /api/dashboard/gallery-auto         automatic gallery collection: settings + candidates
 *
 * Everything is read-only and limited to published + approved rows. Private contact columns are
 * never selected. The frontend keeps its static markup if this endpoint is empty or unreachable.
 */

const express = require('express');
const db = require('../db');
const audit = require('../repositories/audit.repo');
const { requireAdmin } = require('../middleware/auth.mw');

const pub = express.Router();
const admin = express.Router();

const LIVE = "published = 1 AND approval_status = 'approved'";

// Public homepage representative card: office facts only — private contact columns never leave the server.
const REP_CARD = 'SELECT id, name, iso, flag, city, blurb, hero, rep_name, rep_title, rep_photo FROM countries WHERE published = 1 AND status = \'active\' ORDER BY display_order ASC, name ASC';
const DEFAULT_GALLERY = { auto: false, sources: ['events', 'programs'], max: 6 };
const VIDEO_RE = /\.(mp4|webm)(\?|$)/i;

function has(table, col) {
  try { return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col); } catch (_) { return false; }
}
function rows(sql, ...p) { try { return db.prepare(sql).all(...p); } catch (e) { console.warn('[homepage]', e.message); return []; } }

function galleryConfig() {
  const r = db.prepare("SELECT config FROM homepage_sections WHERE section_key = 'gallery'").get();
  let c = {}; try { c = r && r.config ? JSON.parse(r.config) : {}; } catch (_) { c = {}; }
  const sources = Array.isArray(c.sources) ? c.sources.filter((s) => ['events', 'programs'].includes(s)) : DEFAULT_GALLERY.sources;
  return { auto: c.auto === true, sources, max: Math.min(Math.max(parseInt(c.max, 10) || DEFAULT_GALLERY.max, 1), 60) };
}

/** Event/program photographs that could be shown, with their current gallery state. */
function candidates(cfg) {
  const known = new Map(db.prepare('SELECT image, published FROM galleries').all().map((g) => [String(g.image).toLowerCase(), g.published]));
  const out = []; const seen = new Set();
  const add = (table, type, titleCol) => {
    if (!has(table, 'image')) return;
    const where = has(table, 'approval_status') ? LIVE : 'published = 1';
    for (const r of rows(`SELECT id, ${titleCol} AS title, image FROM ${table} WHERE ${where} AND image IS NOT NULL AND image != '' ORDER BY display_order ASC, rowid DESC`)) {
      const key = String(r.image).toLowerCase(); if (seen.has(key)) continue; seen.add(key);
      let state = 'available'; // not in the gallery yet
      if (known.has(key)) state = known.get(key) ? 'pinned' : 'hidden';
      else if (cfg.auto && cfg.sources.includes(type)) state = 'auto';
      out.push({ image: r.image, title: r.title, source_type: type, source_id: String(r.id), state });
    }
  };
  add('events', 'events', 'title');
  add('programs', 'programs', 'title');
  return out;
}

function galleryItems(cfg) {
  const manual = rows("SELECT id, title, image, caption, kind, display_order FROM galleries WHERE published = 1 ORDER BY display_order ASC, id ASC")
    .map((g) => ({ title: g.title, image: g.image, caption: g.caption, kind: VIDEO_RE.test(g.image) ? 'video' : (g.kind || 'image'), auto: false }));
  const auto = cfg.auto ? candidates(cfg).filter((c) => c.state === 'auto').map((c) => ({ title: c.title, image: c.image, caption: null, kind: 'image', auto: true })) : [];
  return manual.concat(auto);
}

pub.get('/', (req, res) => {
  const cfg = galleryConfig();
  const sections = rows('SELECT section_key AS key, title, visible, display_order FROM homepage_sections ORDER BY display_order ASC, id ASC');
  const feat = (t) => (has(t, 'featured') ? 'featured DESC, ' : '');
  const news = rows(`SELECT id, title, headline, image, cat, date, link FROM articles WHERE ${LIVE} ORDER BY ${feat('articles')}display_order ASC, rowid DESC LIMIT 3`);
  const events = rows(`SELECT id, title, date, where_text, image, link FROM events WHERE ${LIVE} ORDER BY ${feat('events')}display_order ASC, rowid DESC LIMIT 3`);
  const companies = has('companies', 'logo') ? rows(`SELECT id, name, logo, website FROM companies WHERE ${LIVE} AND featured = 1 AND logo IS NOT NULL AND logo != '' ORDER BY display_order ASC, rowid ASC LIMIT 24`) : [];
  const training = [];
  if (has('programs', 'featured')) rows(`SELECT id, title, image, link FROM programs WHERE ${LIVE} AND featured = 1 AND image IS NOT NULL AND image != '' ORDER BY display_order ASC, rowid DESC LIMIT 6`)
    .forEach((p) => training.push({ title: p.title, image: p.image, link: p.link || `program.html?id=${encodeURIComponent(p.id)}` }));
  if (has('universities', 'featured')) rows(`SELECT id, name, image, link FROM universities WHERE ${LIVE} AND featured = 1 AND image IS NOT NULL AND image != '' ORDER BY display_order ASC, rowid DESC LIMIT 6`)
    .forEach((u) => training.push({ title: u.name, image: u.image, link: u.link || 'academy.html' }));
  const partners = rows('SELECT id, name, logo, url FROM partners WHERE published = 1 AND logo IS NOT NULL AND logo != \'\' ORDER BY display_order ASC, id ASC LIMIT 30');
  const slides = rows('SELECT id, image, heading, subheading, description, primary_label, primary_href, secondary_label, secondary_href FROM hero_slides WHERE published = 1 ORDER BY display_order ASC, id ASC');
  const announcements = rows(`SELECT id, title, link FROM announcements WHERE ${LIVE} AND (starts_at IS NULL OR starts_at = '' OR starts_at <= date('now')) AND (ends_at IS NULL OR ends_at = '' OR ends_at >= date('now')) ORDER BY display_order ASC, rowid DESC LIMIT 1`);
  const reps = rows(REP_CARD);
  res.set('Cache-Control', 'no-cache');
  res.json({ ok: true, sections, slides, news, announcements, companies, training, events, partners, reps,
    gallery: { max: cfg.max, items: galleryItems(cfg) } });
});

pub.get('/sections', (req, res) => {
  res.json({ ok: true, sections: rows('SELECT section_key, title, visible, display_order FROM homepage_sections WHERE visible = 1 ORDER BY display_order ASC') });
});

/* ------------------------------------------------------------------ admin */
admin.get('/', requireAdmin, (req, res) => {
  const cfg = galleryConfig();
  res.json({ ok: true, config: cfg, candidates: candidates(cfg) });
});

admin.put('/', requireAdmin, (req, res) => {
  const b = req.body || {};
  const cfg = { auto: !!b.auto, sources: (Array.isArray(b.sources) ? b.sources : []).filter((s) => ['events', 'programs'].includes(s)), max: Math.min(Math.max(parseInt(b.max, 10) || 6, 1), 60) };
  const row = db.prepare("SELECT config FROM homepage_sections WHERE section_key = 'gallery'").get();
  if (!row) return res.status(404).json({ error: 'not_found', message: 'Gallery section is not set up. Run the migration.' });
  let old = {}; try { old = row.config ? JSON.parse(row.config) : {}; } catch (_) { old = {}; }
  db.prepare("UPDATE homepage_sections SET config = ?, updated_at = datetime('now') WHERE section_key = 'gallery'").run(JSON.stringify({ ...old, ...cfg }));
  audit.log({ actorUserId: req.session.user.id, action: 'gallery.auto_config', targetType: 'homepage_sections', targetId: 'gallery', detail: cfg, ip: req.ip || null });
  res.json({ ok: true, config: galleryConfig() });
});

// pin = keep this photo in the gallery permanently; hide = never auto-show it; restore = back to automatic.
// Only the gallery row is touched — the source event/program is never modified or deleted.
admin.post('/:action(pin|hide)', requireAdmin, (req, res) => {
  const { image, title, source_type: st, source_id: sid } = req.body || {};
  if (!image) return res.status(400).json({ error: 'missing_field', message: 'image is required.' });
  const published = req.params.action === 'pin' ? 1 : 0;
  const existing = db.prepare('SELECT id FROM galleries WHERE lower(image) = lower(?)').get(image);
  if (existing) db.prepare('UPDATE galleries SET published = ? WHERE id = ?').run(published, existing.id);
  else {
    const max = db.prepare('SELECT COALESCE(MAX(display_order),0) m FROM galleries').get().m;
    db.prepare("INSERT INTO galleries (title, image, source_type, source_id, kind, published, display_order) VALUES (?,?,?,?,'image',?,?)")
      .run(title || null, image, ['events', 'programs'].includes(st) ? st : null, sid ? String(sid) : null, published, max + 1);
  }
  audit.log({ actorUserId: req.session.user.id, action: `gallery.${req.params.action}`, targetType: 'galleries', targetId: image, ip: req.ip || null });
  res.json({ ok: true });
});

admin.post('/restore', requireAdmin, (req, res) => {
  const { image } = req.body || {};
  if (!image) return res.status(400).json({ error: 'missing_field', message: 'image is required.' });
  // Only rows that were created from an event/program (source_type set) are removed — never manually uploaded gallery items.
  const n = db.prepare('DELETE FROM galleries WHERE lower(image) = lower(?) AND source_type IS NOT NULL').run(image).changes;
  res.json({ ok: true, removed: n });
});

module.exports = { pub, admin, galleryConfig };
