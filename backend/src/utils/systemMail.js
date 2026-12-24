import { config } from '../config.js';
import { buildTransport } from '../email/mailer.js';
import { logger } from './logger.js';

const log = logger.child({ mod: 'systemMail' });

/** Emails the app itself sends (password reset, verification). HTTPS is preferred when configured. */
let transport = null;
const getTransport = () => {
  if (!transport) {
    const { host, port, secure, user, pass } = config.platformSmtp;
    transport = buildTransport({ host, port, secure, user, pass });
  }
  return transport;
};

/** The last few emails that could not be sent because no SMTP is configured. Used by tests and local development. */
export const outbox = [];

/**
 * Send one plain-text email.
 * Returns { sent: true } on provider acceptance. Without a provider it returns { sent: false }:
 * in development the message (with its link) is printed to the backend terminal so you can still click it.
 * Throws on provider failure.
 */
export async function sendSystemEmail({ to, subject, text }) {
  if (config.resendApiKey) {
    // A timed-out request may already have been accepted. Never retry via SMTP.
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + config.resendApiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'ReachRoute <' + config.transactionalFrom + '>', to: [to], subject, text }),
    });
    if (!response.ok || !(await response.json())?.id) throw new Error('Transactional email rejected (' + response.status + ')');
    return { sent: true };
  }
  const smtp = config.platformSmtp;
  if (!smtp) {
    if (!config.isProd) outbox.push({ to, subject, text, at: Date.now() });
    if (outbox.length > 20) outbox.shift();
    if (config.isProd) log.warn({ subject }, 'no platform SMTP configured (SMTP_HOST): email not sent');
    else log.info(`\n---- email (not sent: SMTP_HOST is not set) ----\nTo: ${to}\nSubject: ${subject}\n\n${text}\n------------------------------------------------\n`);
    return { sent: false };
  }
  await getTransport().sendMail({ from: { name: 'Reachroute', address: smtp.fromEmail }, to, subject, text });
  return { sent: true };
}
