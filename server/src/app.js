'use strict';

require('dotenv').config();

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const session = require('express-session');
const SqliteStore = require('better-sqlite3-session-store')(session);
const { doubleCsrf } = require('csrf-csrf');

const db = require('./db');
const { apiLimiter, publicLimiter } = require('./middleware/rateLimit.mw');
const { notFound, errorHandler } = require('./middleware/error.mw');

const authRoutes = require('./routes/auth.routes');
const usersRoutes = require('./routes/users.routes');
const healthRoutes = require('./routes/health.routes');
const contentRoutes = require('./routes/content.routes');
const countriesRoutes = require('./routes/countries.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const publicRoutes = require('./routes/public.routes');
const mediaRoutes = require('./routes/media.routes');
const library = require('./routes/library.routes');
const homepage = require('./routes/homepage.routes');
const applicationsRoutes = require('./routes/applications.routes');

const app = express();
const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '127.0.0.1';
const COOKIE_SECURE = String(process.env.COOKIE_SECURE || 'true') === 'true';

// Behind Nginx — trust the first proxy so secure cookies & req.ip work.
app.set('trust proxy', 1);

app.use(helmet());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser(process.env.SESSION_SECRET));

// --- Sessions (SQLite-backed, HTTP-only cookies) ---
app.use(session({
  name: 'wgih.sid',
  secret: process.env.SESSION_SECRET || 'dev-insecure-secret',
  resave: false,
  saveUninitialized: false,
  store: new SqliteStore({
    client: db,
    expired: { clear: true, intervalMs: 15 * 60 * 1000 },
  }),
  cookie: {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: 'lax',
    maxAge: Number(process.env.SESSION_MAX_AGE || 7 * 24 * 60 * 60 * 1000),
  },
}));

// --- CSRF (double-submit cookie pattern) ---
const { generateToken, doubleCsrfProtection } = doubleCsrf({
  getSecret: () => process.env.CSRF_SECRET || 'dev-insecure-csrf',
  cookieName: COOKIE_SECURE ? '__Host-wgih.x-csrf' : 'wgih.x-csrf',
  cookieOptions: { httpOnly: true, sameSite: 'lax', secure: COOKIE_SECURE, path: '/' },
  getTokenFromRequest: (req) => req.headers['x-csrf-token'],
});

// Token issuer for the frontend to read before POSTing.
app.get('/api/csrf-token', (req, res) => {
  res.json({ csrfToken: generateToken(req, res) });
});

app.use('/api', apiLimiter);
app.use('/api', publicLimiter);
app.use('/api', healthRoutes);

// Public, read-only content for the live website (no CSRF — safe GETs only).
app.use('/api/public/homepage', homepage.pub);  // single payload for the public homepage (must precede /:type)
app.use('/api/public', publicRoutes);

// Block content/country mutations (not GETs) while a forced password change is
// outstanding. Reads and /api/auth/change-password stay available.
const { blockIfMustChangePassword } = require('./middleware/auth.mw');
function guardWrites(req, res, next) {
  if (req.method === 'GET') return next();
  return blockIfMustChangePassword(req, res, next);
}

// Apply CSRF protection to state-changing routes.
app.use('/api/auth', doubleCsrfProtection, authRoutes);
app.use('/api/users', doubleCsrfProtection, usersRoutes);
app.use('/api/applications', doubleCsrfProtection, applicationsRoutes);
app.use('/api/content', doubleCsrfProtection, guardWrites, contentRoutes);
app.use('/api/countries', doubleCsrfProtection, guardWrites, countriesRoutes);
app.use('/api/dashboard/gallery-auto', doubleCsrfProtection, guardWrites, homepage.admin);
app.use('/api/dashboard', doubleCsrfProtection, dashboardRoutes);
app.use('/api', mediaRoutes);  // Analytics only (legacy unauthenticated /upload removed)
// Media Library (uploads stored outside the web root in MEDIA_DIR) + attachments.
app.use('/api/media', doubleCsrfProtection, guardWrites, library.media);
app.use('/api/attachments', doubleCsrfProtection, guardWrites, library.attachments);
app.use('/api/files', library.files);  // controlled delivery; private files need a session

app.use(notFound);
app.use(errorHandler);

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`[wgih-api] listening on http://${HOST}:${PORT}  (db: ${db.DB_PATH})`);
    console.log(`[wgih-api] cookie.secure=${COOKIE_SECURE}  email=${process.env.SMTP_HOST ? 'configured' : 'DISABLED (codes logged)'}`);
  });
}

module.exports = app;
