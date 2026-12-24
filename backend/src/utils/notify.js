import { sendSystemEmail } from './systemMail.js';
import { config } from '../config.js';
import { getSender } from '../email/mailer.js';
import { Notification, User } from '../models.js';
import { logger } from './logger.js';

const log = logger.child({ mod: 'notify' });
const DEDUPE_MS = 2 * 60_000; // the same alert is not repeated within 2 minutes
const EMAIL_GAP_MS = 30 * 60_000; // at most one email per alert type every 30 minutes (never flood an inbox)
const frontendUrl = () => (config.corsOrigins[0] || '').replace(/\/$/, '');

/** Email the account owner about an alert. Quietly does nothing if no SMTP is available. */
async function emailOwner(userId, alert) {
  const recent = await Notification.exists({
    userId,
    type: alert.type,
    emailed: true,
    createdAt: { $gte: new Date(Date.now() - EMAIL_GAP_MS) },
  });
  if (recent) return;

  const [user, sender] = await Promise.all([
    User.findById(userId).select('email emailVerified').lean(),
    config.bulkEmailEnabled ? getSender(userId, { allowUnverified: true }) : null,
  ]);
  if (!user || (config.isProd && user.emailVerified === false) || (!sender && !config.platformSmtp && !config.resendApiKey)) return;

  const link = alert.link ? `\n\nOpen it here: ${frontendUrl()}${alert.link}` : '';
  const mail = {
    to: user.email,
    subject: `[Reachroute] ${alert.title}`,
    text: `${alert.message}${link}\n\nYou get this email because alerts are switched on for this app.`,
  };
  if (sender) await sender.transport.sendMail({ ...mail, from: sender.from });
  else await sendSystemEmail(mail);
  await Notification.updateOne({ _id: alert._id }, { $set: { emailed: true } });
}

/**
 * Save an alert for a user (shown in the app) and, when `email` is true, email it to the account owner too.
 * Never throws: a failing alert must not break whatever triggered it.
 */
export async function notify(userId, { type, level = 'info', title, message = '', link = '', dedupeKey = null, email = false }) {
  try {
    if (dedupeKey) {
      const duplicate = await Notification.exists({ userId, dedupeKey, createdAt: { $gte: new Date(Date.now() - DEDUPE_MS) } });
      if (duplicate) return null;
    }
    const alert = await Notification.create({
      userId,
      type,
      level,
      title: String(title).slice(0, 200),
      message: String(message).slice(0, 1000),
      link,
      dedupeKey,
    });
    if (email && config.alertEmails) {
      emailOwner(userId, alert).catch((err) => log.warn({ err: err.message, userId: String(userId) }, 'could not email alert'));
    }
    return alert;
  } catch (err) {
    log.error({ err: err.message, userId: String(userId), type }, 'could not save alert');
    return null;
  }
}
