'use strict';

const rateLimit = require('express-rate-limit');

/** Tight limiter for auth endpoints (login/register/password-reset). */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,                  // per IP per window across auth routes
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'rate_limited', message: 'Too many attempts. Please wait and try again.' },
});

/** Looser general API limiter. */
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'rate_limited', message: 'Too many requests. Please slow down.' },
});

module.exports = { authLimiter, apiLimiter };
