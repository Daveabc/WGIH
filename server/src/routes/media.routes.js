/**
 * File upload & media management
 * POST /api/upload — save file + return URL
 * POST /api/analytics/pageview — log visitor + page view
 */

'use strict';

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const router = express.Router();

// Setup file storage: public/uploads/ with timestamp-based names
const storage = multer.diskStorage({
  destination(req, file, cb) {
    const dir = path.join(__dirname, '../../public/uploads');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname);
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${ext}`;
    cb(null, name);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
  fileFilter(req, file, cb) {
    const allowed = /\.(jpg|jpeg|png|gif|webp|pdf|mp4|webm)$/i;
    if (allowed.test(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('File type not allowed'));
    }
  },
});

// POST /api/upload
router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  res.json({
    ok: true,
    url: `/uploads/${req.file.filename}`,
    originalName: req.file.originalname,
    size: req.file.size,
  });
});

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
