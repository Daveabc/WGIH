'use strict';

const { AuthError } = require('../services/auth.service');

// Map stable service error codes → HTTP status.
const STATUS = {
  invalid_username: 400,
  invalid_email: 400,
  invalid_phone: 400,
  contact_required: 400,
  weak_password: 400,
  username_taken: 409,
  email_taken: 409,
  phone_taken: 409,
  invalid_credentials: 401,
  account_suspended: 403,
  email_unverified: 403,
  contact_unverified: 403,
  invalid_reset: 400,
  not_found: 404,
};

function notFound(req, res) {
  res.status(404).json({ error: 'not_found', message: 'Endpoint not found.' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // CSRF library error shape.
  if (err && err.code === 'EBADCSRFTOKEN') {
    return res.status(403).json({ error: 'bad_csrf', message: 'Invalid or missing CSRF token.' });
  }
  if (err instanceof AuthError) {
    return res.status(STATUS[err.code] || 400).json({ error: err.code, message: err.message });
  }
  console.error('[error]', err && err.stack ? err.stack : err);
  return res.status(500).json({ error: 'server_error', message: 'Something went wrong.' });
}

module.exports = { notFound, errorHandler };
