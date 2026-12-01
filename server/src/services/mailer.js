'use strict';

/**
 * Email delivery wrapper around nodemailer.
 *
 * If SMTP_HOST is not configured, the mailer runs in DISABLED mode: it does NOT
 * pretend to send. send() returns { sent: false, reason: 'smtp-not-configured' }
 * and the caller is responsible for the fallback (we log codes to the server
 * console in that case). This keeps the "never fake email" guarantee explicit.
 */

const nodemailer = require('nodemailer');

const SMTP_HOST = process.env.SMTP_HOST || '';
const enabled = Boolean(SMTP_HOST);

let transporter = null;
if (enabled) {
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false') === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
}

const FROM = process.env.MAIL_FROM || 'WGIH <no-reply@wgih.net>';

async function send({ to, subject, text, html }) {
  if (!enabled) {
    return { sent: false, reason: 'smtp-not-configured' };
  }
  try {
    const info = await transporter.sendMail({ from: FROM, to, subject, text, html });
    return { sent: true, id: info.messageId };
  } catch (err) {
    console.error('[mailer] send failed:', err.message);
    return { sent: false, reason: 'send-error', error: err.message };
  }
}

module.exports = { send, isEnabled: () => enabled };
