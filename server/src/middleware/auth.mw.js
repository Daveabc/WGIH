'use strict';

/**
 * Server-side authorization. These guards are the real enforcement — the
 * frontend only hides buttons. Role checks read from the signed session, not
 * from anything the client can set.
 */

function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.status(401).json({ error: 'auth_required', message: 'Please log in.' });
}

/** Allow only the listed roles. Usage: requireRole('admin', 'super_admin'). */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.status(401).json({ error: 'auth_required', message: 'Please log in.' });
    }
    if (!roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'You do not have permission to do that.' });
    }
    return next();
  };
}

/** Convenience: admin OR super_admin. */
const requireAdmin = requireRole('admin', 'super_admin');
/** Convenience: super_admin only (protected system-level controls). */
const requireSuperAdmin = requireRole('super_admin');

/**
 * Block data mutations while a user still owes a forced password change.
 * They may read and change their password, but not create/edit content until
 * they have set a real password. Keeps demonstration accounts secure.
 */
function blockIfMustChangePassword(req, res, next) {
  if (req.session && req.session.user && req.session.user.mustChangePassword) {
    return res.status(403).json({
      error: 'must_change_password',
      message: 'Please change your temporary password before continuing.',
    });
  }
  return next();
}

module.exports = { requireAuth, requireRole, requireAdmin, requireSuperAdmin, blockIfMustChangePassword };
