'use strict';

/**
 * Dashboard support endpoints shared by the three dashboards:
 *  - GET  /api/dashboard/stats          role-aware counts
 *  - GET  /api/dashboard/notifications  current user's notifications
 *  - POST /api/dashboard/notifications/:id/read
 *  - GET  /api/dashboard/homepage-sections   (admin) manage section visibility/order
 *  - PUT  /api/dashboard/homepage-sections/:key (admin)
 */

const express = require('express');
const db = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth.mw');

const router = express.Router();
const isAdmin = (u) => u.role === 'admin' || u.role === 'super_admin';

const CONTENT_TABLES = ['companies', 'investors', 'programs', 'events', 'articles', 'announcements', 'galleries', 'opportunities'];

// GET /api/dashboard/stats
router.get('/stats', requireAuth, (req, res) => {
  const user = req.session.user;
  const stats = {};

  if (isAdmin(user)) {
    stats.users = db.prepare("SELECT COUNT(*) n FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name != 'super_admin'").get().n;
    stats.countries = db.prepare('SELECT COUNT(*) n FROM countries').get().n;
    stats.pending = 0;
    for (const t of CONTENT_TABLES) {
      const hasApproval = db.prepare(`PRAGMA table_info(${t})`).all().some((c) => c.name === 'approval_status');
      if (hasApproval) stats.pending += db.prepare(`SELECT COUNT(*) n FROM ${t} WHERE approval_status='pending'`).get().n;
    }
    stats.companies = db.prepare('SELECT COUNT(*) n FROM companies').get().n;
    stats.events = db.prepare('SELECT COUNT(*) n FROM events').get().n;
    stats.newPartnerInquiries = db.prepare("SELECT COUNT(*) n FROM applications WHERE kind='partner_inquiry' AND handled=0").get().n;
    stats.news = db.prepare('SELECT COUNT(*) n FROM articles').get().n;
  } else if (user.role === 'country_rep') {
    const cid = user.countryId;
    stats.companies = db.prepare('SELECT COUNT(*) n FROM companies WHERE country_id=?').get(cid).n;
    stats.events = db.prepare('SELECT COUNT(*) n FROM events WHERE country_id=?').get(cid).n;
    stats.opportunities = db.prepare('SELECT COUNT(*) n FROM opportunities WHERE country_id=?').get(cid).n;
    stats.pending = db.prepare("SELECT COUNT(*) n FROM companies WHERE country_id=? AND approval_status='pending'").get(cid).n;
  } else {
    stats.companies = db.prepare('SELECT COUNT(*) n FROM companies WHERE submitted_by=?').get(user.id).n;
    stats.opportunities = db.prepare('SELECT COUNT(*) n FROM opportunities WHERE submitted_by=?').get(user.id).n;
    stats.applications = db.prepare('SELECT COUNT(*) n FROM applications WHERE email=(SELECT email FROM users WHERE id=?)').get(user.id).n;
  }
  stats.unreadNotifications = db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read_at IS NULL').get(user.id).n;
  res.json({ ok: true, role: user.role, stats });
});

// GET /api/dashboard/notifications
router.get('/notifications', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100').all(req.session.user.id);
  res.json({ ok: true, notifications: rows });
});

// POST /api/dashboard/notifications/:id/read
router.post('/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare("UPDATE notifications SET read_at=datetime('now') WHERE id=? AND user_id=?").run(Number(req.params.id), req.session.user.id);
  res.json({ ok: true });
});

// GET /api/dashboard/homepage-sections (admin)
router.get('/homepage-sections', requireAdmin, (req, res) => {
  const rows = db.prepare('SELECT * FROM homepage_sections ORDER BY display_order ASC').all();
  res.json({ ok: true, sections: rows });
});

// PUT /api/dashboard/homepage-sections/:key (admin)
router.put('/homepage-sections/:key', requireAdmin, (req, res) => {
  const { visible, displayOrder, title } = req.body || {};
  const sets = [];
  const params = { key: req.params.key };
  if (visible !== undefined) { sets.push('visible=@visible'); params.visible = visible ? 1 : 0; }
  if (displayOrder !== undefined) { sets.push('display_order=@display_order'); params.display_order = displayOrder; }
  if (title !== undefined) { sets.push('title=@title'); params.title = title; }
  if (!sets.length) return res.json({ ok: true });
  db.prepare(`UPDATE homepage_sections SET ${sets.join(', ')}, updated_at=datetime('now') WHERE section_key=@key`).run(params);
  res.json({ ok: true });
});

module.exports = router;
