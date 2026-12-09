/**
 * File upload & media management
 * POST /api/upload — save file + return URL
 * POST /api/analytics/pageview — log visitor + page view
 */

'use strict';

const express = require('express');
const router = express.Router();

// NOTE: the former unauthenticated POST /api/upload (public/uploads) was removed;
// uploads now go through the authenticated Media Library (/api/media).

// POST /api/analytics/pageview
router.post('/analytics/pageview', (req, res) => {
  const { page, referrer, userAgent } = req.body;
  if (!page) return res.status(400).json({ error: 'page required' });

  // Log to database (analytics table)
  const db = require('../db');
  try {
    db.prepare(`
      INSERT INTO analytics (page, referrer, user_agent, ip, timestamp)
      VALUES (?, ?, ?, ?, datetime('now'))
    `).run(page, referrer || null, userAgent || null, req.ip || null);

    res.json({ ok: true });
  } catch (e) {
    console.warn('[analytics] insert failed:', e.message);
    res.json({ ok: true }); // Don't fail if analytics insert fails
  }
});

// GET /api/analytics/dashboard — admin dashboard stats
router.get('/analytics/dashboard', (req, res) => {
  if (!req.user || req.user.role.name !== 'admin') return res.status(403).json({ error: 'forbidden' });

  const db = require('../db');
  try {
    const pageViews = db.prepare(`
      SELECT page, COUNT(*) as count FROM analytics
      WHERE timestamp > datetime('now', '-30 days')
      GROUP BY page ORDER BY count DESC LIMIT 10
    `).all();

    const totalViews = db.prepare(`
      SELECT COUNT(*) as total FROM analytics
      WHERE timestamp > datetime('now', '-30 days')
    `).get();

    const totalUsers = db.prepare(`
      SELECT COUNT(DISTINCT ip) as count FROM analytics
      WHERE timestamp > datetime('now', '-30 days')
    `).get();

    res.json({
      ok: true,
      totalViews: totalViews.total,
      uniqueUsers: totalUsers.count,
      topPages: pageViews,
    });
  } catch (e) {
    console.error('[analytics] dashboard error:', e.message);
    res.status(500).json({ error: 'server_error' });
  }
});

module.exports = router;
