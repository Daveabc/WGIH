'use strict';

/**
 * SMS delivery wrapper. Mirrors mailer.js: if no SMS provider is configured
 * (SMS_PROVIDER empty), it runs in DISABLED mode and does NOT pretend to send —
 * send() returns { sent:false, reason:'sms-not-configured' } and the caller logs
 * the code instead. This keeps the "never fake delivery" guarantee for phone too.
 *
 * Wiring a real provider later (e.g. Twilio, Alibaba Cloud SMS, Vonage) means
 * filling the SMS_* env vars and implementing the one `deliver()` branch — no
 * other code changes. Left as a single integration point on purpose.
 */

const PROVIDER = (process.env.SMS_PROVIDER || '').toLowerCase();
const enabled = Boolean(PROVIDER);

async function deliver(to, text) {
  // Integration point. Example (Twilio) is documented in server/README.md.
  // Until a provider is implemented we treat "configured but unimplemented" as
  // a send error rather than a silent success.
  throw new Error(`SMS provider "${PROVIDER}" is configured but not implemented yet`);
}

async function send({ to, text }) {
  if (!enabled) return { sent: false, reason: 'sms-not-configured' };
  if (!to) return { sent: false, reason: 'no-recipient' };
  try {
    await deliver(to, text);
    return { sent: true };
  } catch (err) {
    console.error('[smser] send failed:', err.message);
    return { sent: false, reason: 'send-error', error: err.message };
  }
}

module.exports = { send, isEnabled: () => enabled };
