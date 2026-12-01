'use strict';

/**
 * Authentication business logic: registration, login, password/profile changes,
 * and admin-created accounts. Separated from HTTP concerns (routes) and from
 * data access (repositories). Throws AuthError with a stable `.code` that routes
 * translate to HTTP status codes.
 */

const bcrypt = require('bcryptjs');
const usersRepo = require('../repositories/users.repo');
const rolesRepo = require('../repositories/roles.repo');
const audit = require('../repositories/audit.repo');
const otpService = require('./otp.service');

const BCRYPT_ROUNDS = 12;
const REQUIRE_EMAIL_VERIFICATION =
  String(process.env.REQUIRE_EMAIL_VERIFICATION || 'false') === 'true';

class AuthError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateCredentials({ username, email, password }) {
  if (!USERNAME_RE.test(username || '')) {
    throw new AuthError('invalid_username', 'Username must be 3–32 chars: letters, numbers, . _ -');
  }
  if (!EMAIL_RE.test(email || '')) {
    throw new AuthError('invalid_email', 'A valid email address is required.');
  }
  if (!password || password.length < 8) {
    throw new AuthError('weak_password', 'Password must be at least 8 characters.');
  }
}

/** Public self-registration. ALWAYS creates a `member` — role is never client-settable. */
async function register({ username, email, password }, ip) {
  validateCredentials({ username, email, password });

  if (usersRepo.getByUsername(username)) {
    throw new AuthError('username_taken', 'That username is already taken.');
  }
  if (usersRepo.getByEmail(email)) {
    throw new AuthError('email_taken', 'That email is already registered.');
  }

  const memberRole = rolesRepo.getByName('member');
  const hash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
  const status = REQUIRE_EMAIL_VERIFICATION ? 'pending' : 'active';

  const info = usersRepo.create({
    username,
    email,
    password_hash: hash,
    role_id: memberRole.id,
    status,
    email_verified: 0,
  });
  const user = usersRepo.getById(info.lastInsertRowid);
  audit.log({ actorUserId: user.id, action: 'user.register', targetType: 'user', targetId: user.id, ip });

  let verification = null;
  if (REQUIRE_EMAIL_VERIFICATION) {
    verification = await otpService.issue(user, 'verify_email');
  }
  return { user: usersRepo.toPublic(user), requiresVerification: REQUIRE_EMAIL_VERIFICATION, verification };
}

/** Validate username+password. Returns the full user row (caller sets the session). */
function verifyLogin({ username, password }, ip) {
  const user = usersRepo.getByUsername(username);
  // Constant-ish work whether or not the user exists (avoid user enumeration by timing).
  const hash = user ? user.password_hash : '$2a$12$0000000000000000000000000000000000000000000000000000';
  const ok = bcrypt.compareSync(password || '', hash);

  if (!user || !ok) {
    throw new AuthError('invalid_credentials', 'Incorrect username or password.');
  }
  if (user.status === 'suspended') {
    audit.log({ actorUserId: user.id, action: 'user.login_blocked_suspended', targetType: 'user', targetId: user.id, ip });
    throw new AuthError('account_suspended', 'This account is suspended. Contact an administrator.');
  }
  if (user.status === 'pending') {
    throw new AuthError('email_unverified', 'Please verify your email before logging in.');
  }
  return user;
}

/** Change own password (also clears the must_change_password flag). */
function changePassword(userId, { currentPassword, newPassword }, ip) {
  const user = usersRepo.getById(userId);
  if (!user) throw new AuthError('not_found', 'User not found.');
  if (!bcrypt.compareSync(currentPassword || '', user.password_hash)) {
    throw new AuthError('invalid_credentials', 'Current password is incorrect.');
  }
  if (!newPassword || newPassword.length < 8) {
    throw new AuthError('weak_password', 'New password must be at least 8 characters.');
  }
  usersRepo.setPassword(userId, bcrypt.hashSync(newPassword, BCRYPT_ROUNDS));
  audit.log({ actorUserId: userId, action: 'user.change_password', targetType: 'user', targetId: userId, ip });
}

/** Update own profile (username/email/full_name), with uniqueness checks. */
function updateProfile(userId, { username, email, fullName }, ip) {
  const user = usersRepo.getById(userId);
  if (!user) throw new AuthError('not_found', 'User not found.');

  const nextUsername = username || user.username;
  const nextEmail = email || user.email;
  if (!USERNAME_RE.test(nextUsername)) throw new AuthError('invalid_username', 'Invalid username.');
  if (!EMAIL_RE.test(nextEmail)) throw new AuthError('invalid_email', 'Invalid email.');

  const uClash = usersRepo.getByUsername(nextUsername);
  if (uClash && uClash.id !== userId) throw new AuthError('username_taken', 'That username is already taken.');
  const eClash = usersRepo.getByEmail(nextEmail);
  if (eClash && eClash.id !== userId) throw new AuthError('email_taken', 'That email is already registered.');

  usersRepo.updateProfile({ id: userId, username: nextUsername, email: nextEmail, full_name: fullName ?? user.full_name });
  audit.log({ actorUserId: userId, action: 'user.update_profile', targetType: 'user', targetId: userId, ip });
  return usersRepo.toPublic(usersRepo.getById(userId));
}

/** Shape a user row for storing in the session (no secrets). */
function sessionView(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    countryId: user.country_id || null,
    mustChangePassword: !!user.must_change_password,
  };
}

module.exports = {
  AuthError,
  register,
  verifyLogin,
  changePassword,
  updateProfile,
  sessionView,
};
