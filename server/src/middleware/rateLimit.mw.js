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
const isPublicRead = (req) => req.method === 'GET' && (req.path.startsWith('/public') || req.path.startsWith('/files'));
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  skip: isPublicRead, // public website reads use publicLimiter below
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'rate_limited', message: 'Too many requests. Please slow down.' },
});

/** Public site reads (homepage, lists, images served by the API). Higher ceiling: many visitors can share one
 *  office/campus IP, and one page view can issue several of these requests. */
const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3000,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !isPublicRead(req),
  message: { error: 'rate_limited', message: 'Too many requests. Please slow down.' },
});

module.exports = { authLimiter, apiLimiter, publicLimiter };
