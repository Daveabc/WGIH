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
// E.164-ish: optional +, 7–15 digits. Spaces/dashes are stripped before checking.
const PHONE_RE = /^\+?[0-9]{7,15}$/;

function normalizePhone(p) {
  if (!p) return null;
  const cleaned = String(p).replace(/[\s().-]/g, '');
  return cleaned || null;
}

/**
 * Validate signup input. Username + password are always required; the user must
 * provide at least ONE contact — email or phone. Returns the cleaned values.
 */
function validateRegistration({ username, email, phone, password }) {
  if (!USERNAME_RE.test(username || '')) {
    throw new AuthError('invalid_username', 'Username must be 3–32 chars: letters, numbers, . _ -');
  }
  const cleanPhone = normalizePhone(phone);
  const cleanEmail = email ? String(email).trim() : null;
  if (!cleanEmail && !cleanPhone) {
    throw new AuthError('contact_required', 'Provide an email address or a phone number.');
  }
  if (cleanEmail && !EMAIL_RE.test(cleanEmail)) {
    throw new AuthError('invalid_email', 'A valid email address is required.');
  }
  if (cleanPhone && !PHONE_RE.test(cleanPhone)) {
    throw new AuthError('invalid_phone', 'Enter a valid phone number (7–15 digits, optional +).');
  }
  if (!password || password.length < 8) {
    throw new AuthError('weak_password', 'Password must be at least 8 characters.');
  }
  return { username, email: cleanEmail, phone: cleanPhone, password };
}

/** Public self-registration. ALWAYS creates a `member`. Email OR phone accepted. */
async function register(input, ip) {
  const { username, email, phone, password } = validateRegistration(input || {});

  if (usersRepo.getByUsername(username)) {
    throw new AuthError('username_taken', 'That username is already taken.');
  }
  if (email && usersRepo.getByEmail(email)) {
    throw new AuthError('email_taken', 'That email is already registered.');
  }
  if (phone && usersRepo.getByPhone(phone)) {
    throw new AuthError('phone_taken', 'That phone number is already registered.');
  }

  const memberRole = rolesRepo.getByName('member');
  const hash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
  const verifyOn = REQUIRE_EMAIL_VERIFICATION; // same toggle gates contact verification
  const status = verifyOn ? 'pending' : 'active';

  const info = usersRepo.create({
    username, email, phone, password_hash: hash, role_id: memberRole.id, status,
  });
  const user = usersRepo.getById(info.lastInsertRowid);
  audit.log({ actorUserId: user.id, action: 'user.register', targetType: 'user', targetId: user.id, detail: { via: email ? 'email' : 'phone' }, ip });

  let verification = null;
  if (verifyOn) {
    // Verify whichever contact they gave (phone → SMS, else email).
    verification = await otpService.issue(user, phone && !email ? 'verify_phone' : 'verify_email', phone && !email ? 'sms' : 'email');
  }
  return { user: usersRepo.toPublic(user), requiresVerification: verifyOn, verification };
}

/**
 * Forgot-password step 1: issue a reset code to the account matching the given
 * identifier (username, email or phone). To avoid leaking which accounts exist,
 * the ROUTE always returns a generic success regardless of this result.
 */
async function requestPasswordReset(identifier, ip) {
  const user = usersRepo.getByIdentifier(String(identifier || '').trim());
  if (!user) return { issued: false };
  const channel = user.email ? 'email' : (user.phone ? 'sms' : 'email');
  const delivery = await otpService.issue(user, 'password_reset', channel);
  audit.log({ actorUserId: user.id, action: 'user.request_reset', targetType: 'user', targetId: user.id, detail: { channel }, ip });
  return { issued: true, delivery };
}

/**
 * Forgot-password step 2: verify the reset code and set a new password.
 * Clears must_change_password so the new password is immediately usable.
 */
function resetPassword({ identifier, code, newPassword }, ip) {
  const user = usersRepo.getByIdentifier(String(identifier || '').trim());
  if (!user) throw new AuthError('invalid_reset', 'Invalid or expired reset request.');
  if (!newPassword || newPassword.length < 8) {
    throw new AuthError('weak_password', 'New password must be at least 8 characters.');
  }
  const check = otpService.verify(user, 'password_reset', code);
  if (!check.ok) {
    throw new AuthError('invalid_reset', 'The reset code is incorrect or has expired.');
  }
  usersRepo.setPassword(user.id, bcrypt.hashSync(newPassword, BCRYPT_ROUNDS));
  audit.log({ actorUserId: user.id, action: 'user.reset_password', targetType: 'user', targetId: user.id, ip });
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
    throw new AuthError('contact_unverified', 'Please verify your email or phone before logging in.');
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

/** Update own profile (username/email/phone/full_name), with uniqueness checks. */
function updateProfile(userId, { username, email, phone, fullName }, ip) {
  const user = usersRepo.getById(userId);
  if (!user) throw new AuthError('not_found', 'User not found.');

  const nextUsername = username || user.username;
  // email/phone: allow explicit clearing with '' but keep existing when undefined.
  const nextEmail = email === undefined ? user.email : (String(email).trim() || null);
  const nextPhone = phone === undefined ? user.phone : normalizePhone(phone);

  if (!USERNAME_RE.test(nextUsername)) throw new AuthError('invalid_username', 'Invalid username.');
  if (nextEmail && !EMAIL_RE.test(nextEmail)) throw new AuthError('invalid_email', 'Invalid email.');
  if (nextPhone && !PHONE_RE.test(nextPhone)) throw new AuthError('invalid_phone', 'Invalid phone number.');
  if (!nextEmail && !nextPhone) throw new AuthError('contact_required', 'Keep at least an email or a phone number.');

  const uClash = usersRepo.getByUsername(nextUsername);
  if (uClash && uClash.id !== userId) throw new AuthError('username_taken', 'That username is already taken.');
  if (nextEmail) { const c = usersRepo.getByEmail(nextEmail); if (c && c.id !== userId) throw new AuthError('email_taken', 'That email is already registered.'); }
  if (nextPhone) { const c = usersRepo.getByPhone(nextPhone); if (c && c.id !== userId) throw new AuthError('phone_taken', 'That phone number is already registered.'); }

  usersRepo.updateProfile({ id: userId, username: nextUsername, email: nextEmail, phone: nextPhone, full_name: fullName ?? user.full_name });
  audit.log({ actorUserId: userId, action: 'user.update_profile', targetType: 'user', targetId: userId, ip });
  return usersRepo.toPublic(usersRepo.getById(userId));
}

/** Shape a user row for storing in the session (no secrets). */
function sessionView(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email || null,
    phone: user.phone || null,
    role: user.role,
    countryId: user.country_id || null,
    mustChangePassword: !!user.must_change_password,
  };
}

module.exports = {
  AuthError,
  register,
  requestPasswordReset,
  resetPassword,
  verifyLogin,
  changePassword,
  updateProfile,
  sessionView,
};
