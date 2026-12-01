'use strict';

/**
 * OTP / email-verification codes. Codes are 6 digits, stored only as bcrypt
 * hashes, expiring after OTP_TTL_MINUTES, with a per-code attempt cap.
 *
 * Delivery: if SMTP is configured the code is emailed; otherwise (DISABLED mode)
 * the code is written to the server log so the flow is still testable. The
 * return value always states how it was delivered — we never claim an email was
 * sent when it wasn't.
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const otpRepo = require('../repositories/otp.repo');
const mailer = require('./mailer');
const smser = require('./smser');

const TTL_MIN = Number(process.env.OTP_TTL_MINUTES || 10);
const MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS || 5);

const SUBJECTS = {
  verify_email: 'Verify your WGIH email',
  verify_phone: 'Verify your WGIH phone',
  login_otp: 'Your WGIH login code',
  password_reset: 'Your WGIH password reset code',
};

function generateCode() {
  // 6-digit, zero-padded, crypto-strong.
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

/**
 * Pick the delivery channel. Explicit `channel` wins; otherwise prefer whatever
 * contact the user has (email first, then phone).
 */
function resolveChannel(user, channel) {
  if (channel === 'sms' || channel === 'email') return channel;
  if (user.email) return 'email';
  if (user.phone) return 'sms';
  return 'email';
}

/**
 * Issue a fresh code for user+purpose, invalidating any prior outstanding one.
 * Delivers by email or SMS. If the chosen channel isn't configured, the code is
 * logged server-side (never silently "sent"); the return value states how it went.
 */
async function issue(user, purpose, channel) {
  const code = generateCode();
  const codeHash = bcrypt.hashSync(code, 10);
  const expiresAt = new Date(Date.now() + TTL_MIN * 60000)
    .toISOString().replace('T', ' ').slice(0, 19);

  otpRepo.invalidatePrior(user.id, purpose);
  otpRepo.create({ user_id: user.id, purpose, code_hash: codeHash, expires_at: expiresAt });

  const ch = resolveChannel(user, channel);
  const text = `Your WGIH verification code is ${code}. It expires in ${TTL_MIN} minutes.`;
  let result;
  if (ch === 'sms') {
    result = await smser.send({ to: user.phone, text });
  } else {
    result = await mailer.send({ to: user.email, subject: SUBJECTS[purpose] || 'Your WGIH code', text });
  }

  if (!result.sent) {
    // DISABLED / failed — surface the code via the server log so the flow is testable.
    console.warn(
      `[otp] ${ch.toUpperCase()} NOT SENT (${result.reason}). purpose=${purpose} user=${user.username} ` +
      `to=${ch === 'sms' ? user.phone : user.email} code=${code} (expires ${TTL_MIN}m)`
    );
  }
  return { delivered: result.sent, via: result.sent ? ch : 'log', channel: ch };
}

/**
 * Verify a submitted code. Returns { ok } or { ok:false, reason }.
 * Enforces expiry and the attempt cap; consumes the code on success.
 */
function verify(user, purpose, submittedCode) {
  const row = otpRepo.latestActive(user.id, purpose);
  if (!row) return { ok: false, reason: 'no-active-code' };
  if (row.attempts >= MAX_ATTEMPTS) return { ok: false, reason: 'too-many-attempts' };

  const match = bcrypt.compareSync(String(submittedCode || ''), row.code_hash);
  otpRepo.incrementAttempts(row.id);
  if (!match) return { ok: false, reason: 'incorrect' };

  otpRepo.markConsumed(row.id);
  return { ok: true };
}

module.exports = { issue, verify };
