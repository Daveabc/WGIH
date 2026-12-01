'use strict';

const express = require('express');
const authService = require('../services/auth.service');
const usersRepo = require('../repositories/users.repo');
const audit = require('../repositories/audit.repo');
const { requireAuth } = require('../middleware/auth.mw');
const { authLimiter } = require('../middleware/rateLimit.mw');

const router = express.Router();

const clientIp = (req) => req.ip || req.connection?.remoteAddress || null;

// Regenerate the session on privilege change to prevent fixation.
function establishSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.user = authService.sessionView(user);
      req.session.save((err2) => (err2 ? reject(err2) : resolve()));
    });
  });
}

// POST /api/auth/register  (public — always creates a member)
router.post('/register', authLimiter, async (req, res, next) => {
  try {
    const { username, email, password } = req.body || {};
    const result = await authService.register({ username, email, password }, clientIp(req));
    res.status(201).json({
      ok: true,
      user: result.user,
      requiresVerification: result.requiresVerification,
      // Surface how a verification code was delivered, honestly (email vs server-log).
      verificationDelivery: result.verification ? result.verification.via : null,
    });
  } catch (err) { next(err); }
});

// POST /api/auth/login
router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const { username, password } = req.body || {};
    const user = authService.verifyLogin({ username, password }, clientIp(req));
    await establishSession(req, user);
    audit.log({ actorUserId: user.id, action: 'user.login', targetType: 'user', targetId: user.id, ip: clientIp(req) });
    res.json({ ok: true, user: authService.sessionView(user) });
  } catch (err) { next(err); }
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  const uid = req.session?.user?.id || null;
  req.session.destroy(() => {
    res.clearCookie('wgih.sid');
    if (uid) audit.log({ actorUserId: uid, action: 'user.logout', targetType: 'user', targetId: uid, ip: clientIp(req) });
    res.json({ ok: true });
  });
});

// GET /api/auth/me
router.get('/me', (req, res) => {
  if (req.session && req.session.user) return res.json({ ok: true, user: req.session.user });
  res.status(401).json({ ok: false, error: 'auth_required' });
});

// POST /api/auth/change-password
router.post('/change-password', requireAuth, (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    authService.changePassword(req.session.user.id, { currentPassword, newPassword }, clientIp(req));
    // Reflect cleared flag in the live session.
    req.session.user.mustChangePassword = false;
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// PATCH /api/auth/profile
router.patch('/profile', requireAuth, (req, res, next) => {
  try {
    const { username, email, fullName } = req.body || {};
    const updated = authService.updateProfile(req.session.user.id, { username, email, fullName }, clientIp(req));
    req.session.user.username = updated.username;
    req.session.user.email = updated.email;
    res.json({ ok: true, user: req.session.user });
  } catch (err) { next(err); }
});

module.exports = router;
