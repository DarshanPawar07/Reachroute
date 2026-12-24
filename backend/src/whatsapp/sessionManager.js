import { sendVerified } from './outbound.js';
import { EventEmitter } from 'node:events';
import { socketProvider } from './socketProvider.js';
import { Browsers, DisconnectReason, makeCacheableSignalKeyStore, proto } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { OptOut, SessionLease, WaSentCopy } from '../models.js';
import { bad } from '../utils/http.js';
import { logger } from '../utils/logger.js';
import { rand } from '../utils/template.js';
import { clearAuthState, useMongoAuthState, usersWithSavedLogin } from './authState.js';
import { recordDelivery } from './delivery.js';
import { extractIncoming } from './incoming.js';
import { buildContents } from './media.js';
import { recordReply } from './replies.js';
import { restrictedUserIds, restrictionEvents } from './restriction.js';

const log = logger.child({ mod: 'whatsapp' });
const baileysLog = logger.child({ mod: 'baileys' }, { level: 'warn' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Emits 'ended' { userId, reason, pause?, byUser? } whenever a user's WhatsApp session stops (logout, lost, replaced). byUser = they pressed Disconnect themselves. */
export const sessionEvents = new EventEmitter();

/**
 * Sessions THIS instance owns, by userId:
 *   { sock, status: 'connecting' | 'qr' | 'connected' | 'closed', qr, retries, stopped, phone }
 * A lease document in MongoDB says which instance owns a user's session, so only one process ever
 * holds a given WhatsApp login (two at once makes WhatsApp kick both off).
 */
const sessions = new Map();
const failures = new Map();
const releasing = new Map();

// Keep only a short-lived user-facing reason, never the socket or its auth state.
const cooldownMs = 300_000;
async function retire(userId, entry, detail, replaced = false) {
  if (sessions.get(userId) !== entry || entry.stopped) return;
  entry.stopped = true;
  entry.status = 'closed';
  entry.detail = detail;
  sessions.delete(userId);
  const failure = { detail };
  failures.set(userId, failure);
  setTimeout(() => {
    if (failures.get(userId) === failure) failures.delete(userId);
  }, cooldownMs).unref();
  // Serialize retries with the owner-scoped delete. On DB failure the lease
  // will expire naturally since it is no longer renewed.
  const filter = { _id: userId, owner: config.instanceId };
  // Atomically replace ownership with a non-renewable cooldown. The shared
  // record survives restarts and contains no phone number or QR data.
  const release = (replaced
    ? SessionLease.updateOne(filter, { $set: {
        owner: 'cooldown', status: 'closed', expiresAt: new Date(Date.now() + cooldownMs),
        command: null, qr: null, phone: null,
      } })
    : SessionLease.deleteOne(filter))
    .catch(err => log.warn({ err, userId }, 'lease release failed'));
  releasing.set(userId, release);
  try { await release; } finally { releasing.delete(userId); }
}

// Copies of the messages we sent recently. WhatsApp sometimes asks the sender to send a message again (the other phone could not
// decrypt it the first time); without a copy to hand back, the other side is left with "Waiting for this message. This may take a while".
// The copy is kept in memory (fast) and in the database (so it survives a restart or a move to another server).
const SENT_KEEP_MS = 24 * 60 * 60_000;
const SENT_KEEP_MAX = 3000;
const sentCopies = new Map(); // `${userId}:${messageId}` -> { message, at }
function rememberSent(userId, sent) {
  const id = sent?.key?.id;
  if (!id || !sent.message) return;
  sentCopies.set(`${userId}:${id}`, { message: sent.message, at: Date.now() });
  for (const [k, v] of sentCopies) {
    if (sentCopies.size <= SENT_KEEP_MAX && Date.now() - v.at < SENT_KEEP_MS) break; // oldest come first
    sentCopies.delete(k);
  }
  try {
    const data = Buffer.from(proto.Message.encode(proto.Message.fromObject(sent.message)).finish());
    WaSentCopy.updateOne({ userId: String(userId), messageId: id }, { $setOnInsert: { data, createdAt: new Date() } }, { upsert: true }).catch((err) =>
      log.warn({ err: err.message }, 'could not save a copy of a sent message')
    );
  } catch (err) {
    log.warn({ err: err.message }, 'could not encode a sent message for safekeeping');
  }
}

/** The message WhatsApp wants again: from memory, or from the database after a restart. */
async function findSent(userId, key) {
  const hit = sentCopies.get(`${userId}:${key.id}`);
  if (hit) return hit.message;
  try {
    const row = await WaSentCopy.findOne({ userId: String(userId), messageId: key.id }).select('data').lean();
    if (!row) return undefined;
    const message = proto.Message.decode(row.data.buffer ? Buffer.from(row.data.buffer) : row.data);
    sentCopies.set(`${userId}:${key.id}`, { message, at: Date.now() });
    return message;
  } catch (err) {
    log.warn({ err: err.message }, 'could not read back a sent message');
    return undefined;
  }
}
const timers = [];
let shuttingDown = false;

export class NotOnWhatsAppError extends Error {
  constructor(phone) {
    super(`${phone} is not on WhatsApp`);
    this.code = 'NOT_ON_WHATSAPP';
  }
}
export class SessionNotConnectedError extends Error {
  constructor() {
    super('WhatsApp is not connected for this account');
    this.code = 'NOT_CONNECTED';
  }
}

const OPT_OUT_RE = /^\s*(stop|unsubscribe|opt[\s-]?out)\s*[.!]?\s*$/i;
const leaseUntil = () => new Date(Date.now() + config.waLeaseMs);

// ------------------------------------------------------------------ leases

/** true if this instance now owns (or already owned) the user's session lease. */
async function acquireLease(userId, automatic = false) {
  try {
    const doc = await SessionLease.findOneAndUpdate(
      { _id: userId, $or: [
        { owner: config.instanceId, status: { $ne: 'closed' } },
        { expiresAt: { $lte: new Date() } },
        // Only a deliberate user action can end the cooldown early.
        ...(!automatic ? [{ owner: 'cooldown', status: 'closed' }] : []),
      ] },
      { $set: { owner: config.instanceId, expiresAt: leaseUntil(), status: 'connecting', qr: null, command: null } },
      { upsert: true, returnDocument: 'after' }
    );
    return Boolean(doc);
  } catch (err) {
    if (err.code === 11000) return false; // someone else holds a live lease
    throw err;
  }
}

// ------------------------------------------------------------------ incoming messages (opt-outs and replies)

export async function handleIncoming(userId, messages, mapping) {
  for (const m of messages) {
    let input = m;
    if (mapping && !m?.key?.fromMe && m?.key?.remoteJid?.endsWith('@lid') &&
        !m.key.remoteJidAlt?.endsWith('@s.whatsapp.net')) {
      const phoneJid = await mapping.getPNForLID(m.key.remoteJid).catch(() => null);
      if (phoneJid) input = { ...m, key: { ...m.key, remoteJidAlt: phoneJid } };
    }
    const msg = extractIncoming(input); // null for our own messages, groups, reactions and the like
    if (!msg) continue;
    const optOut = msg.kind === 'text' && OPT_OUT_RE.test(msg.text);
    if (optOut) {
      try {
        await OptOut.updateOne({ userId, phone: msg.phone }, { $setOnInsert: { userId, phone: msg.phone } }, { upsert: true });
      } catch (err) {
        log.error({ err }, 'failed to record opt-out');
      }
    }
    // Kept only when it comes from someone this account messaged in a campaign; other chats are never stored.
    try {
      await recordReply(userId, msg, { optOut });
    } catch (err) {
      log.error({ err }, 'failed to record reply');
    }
  }
}

// ------------------------------------------------------------------ connection lifecycle

// Publish the barrier before logout can emit another connection event.
const closing = new Map();
function endSession(userId, options) {
  if (!closing.has(userId)) {
    const task = Promise.resolve().then(() => finishLogout(userId, options))
      .finally(() => closing.delete(userId));
    closing.set(userId, task);
  }
  return closing.get(userId);
}

async function finishLogout(userId, { wipe, reason, byUser = false }) {
  // Block new starts immediately, including when a prior start is awaiting Mongo.
  if (byUser && starting.has(userId)) await starting.get(userId).catch(() => {});
  if (releasing.has(userId)) await releasing.get(userId);
  failures.delete(userId);
  // Reserve even a dormant account during the wipe so a different server
  // cannot adopt its saved credentials halfway through deletion.
  if (!sessions.has(userId) && !await acquireLease(userId)) {
    const active = { _id: userId, status: { $ne: 'closed' }, expiresAt: { $gt: new Date() } };
    const remote = await SessionLease.findOneAndUpdate(active, { $set: { command: 'logout' } });
    if (!remote) throw bad('Connection changed. Please retry disconnecting.', 409);
    const until = Date.now() + 15000;
    while (await SessionLease.exists({ _id: userId, owner: remote.owner, command: 'logout' })) {
      if (Date.now() >= until) throw bad('Disconnect still pending. Check the connection before retrying.', 503);
      await sleep(250);
    }
    return;
  }
  const entry = sessions.get(userId);
  if (entry) {
    entry.stopped = true;
    try {
      if (wipe) await entry.sock?.logout();
      else entry.sock?.end(undefined);
    } catch {
      // the socket may already be closed
    }
    await entry.flush?.();
  }
  try {
    if (wipe) await clearAuthState(userId);
  } finally {
    sessions.delete(userId);
    await SessionLease.deleteOne({ _id: userId, owner: config.instanceId });
  }
  sessionEvents.emit('ended', { userId, reason, byUser });
}

async function onConnectionUpdate(userId, entry, sock, update) {
  if (entry.sock !== sock) return; // event from a socket we already replaced
  const { connection, lastDisconnect, qr } = update;

  if (qr) {
    entry.status = 'qr';
    entry.qr = qr;
    log.info({ userId }, 'WhatsApp QR code ready to scan');
  }
  if (connection === 'open') {
    entry.status = 'connected';
    entry.qr = null;
    entry.retries = 0;
    entry.phone = (sock.user?.id || '').split(':')[0].split('@')[0] || null;
    entry.detail = null;
    log.info({ userId, phone: entry.phone }, 'WhatsApp connected');
  }
  if (connection !== 'close') return;

  entry.sock = null;
  entry.qr = null; // the old QR code is dead once the connection closes: never keep showing it
  const code = lastDisconnect?.error?.output?.statusCode;
  const why = lastDisconnect?.error?.message;
  log.info({ userId, code, why, stopped: entry.stopped, retries: entry.retries }, 'WhatsApp connection closed');
  if (entry.stopped) {
    entry.status = 'closed';
    return;
  }
  if (code === DisconnectReason.loggedOut) {
    // The user removed this device from their phone: forget the login.
    log.info({ userId }, 'logged out from phone');
    return endSession(userId, { wipe: true, reason: 'You logged this device out of WhatsApp. Link it again to continue.' });
  }
  if (code === DisconnectReason.connectionReplaced) {
    // Another client opened the same login. Fighting for it would get the account flagged: stand down.
    await retire(userId, entry, 'This WhatsApp account was opened somewhere else.', true);
    sessionEvents.emit('ended', { userId, reason: 'This WhatsApp account was opened somewhere else.' });
    return;
  }

  if (code === DisconnectReason.forbidden) {
    // WhatsApp refuses this number (restricted or banned). Reconnecting again and again only makes it worse: stop, keep the
    // saved login (it may work again later) and let the restriction handler pause the campaigns and tell the owner.
    await retire(userId, entry, 'WhatsApp refused this number. It may be restricted or banned for a while.');
    restrictionEvents.emit('detected', { userId, phone: entry.phone, source: 'connection', code, reason: why || '' });
    return;
  }

  entry.status = 'connecting';
  entry.retries += 1;
  if (entry.retries > 8) {
    await retire(userId, entry, 'WhatsApp could not reconnect. Link your account again.');
    sessionEvents.emit('ended', { userId, reason: 'WhatsApp connection was lost. Reconnect and resume.' });
    return;
  }

  // Make sure everything WhatsApp just gave us (the new login, right after a QR scan) is in the database BEFORE
  // reconnecting, because the new connection reads it back from there.
  await entry.flush?.();

  // WhatsApp's server can end the connection with its own generic 500 ("Stream Errored", for example right after it did not like a
  // message). That is the same number as "bad session" but says nothing about the saved login, which is fine: just reconnect.
  const streamError = /^stream errored/i.test(why || '');
  if (streamError) log.warn({ userId, code, why }, 'WhatsApp ended the connection; reconnecting and keeping the saved login');

  if (!streamError && (code === DisconnectReason.badSession || code === DisconnectReason.multideviceMismatch)) {
    // The saved login is damaged. Start over with a fresh QR code instead of looping on it.
    log.warn({ userId, code }, 'saved WhatsApp login is unusable; clearing it so a new QR can be scanned');
    await clearAuthState(userId);
    await sleep(500);
    if (!entry.stopped && sessions.get(userId) === entry) await connect(userId, entry);
    return;
  }

  // restartRequired happens right after scanning the QR and is expected
  const wait = code === DisconnectReason.restartRequired ? 500 : Math.min(30_000, 1000 * 2 ** entry.retries) + rand(0, 500);
  await sleep(wait);
  if (!entry.stopped && sessions.get(userId) === entry) await connect(userId, entry);
}

async function connect(userId, entry) {
  try {
    const { state, saveCreds, flush } = await useMongoAuthState(userId);
    entry.flush = flush;
    const { version } = await socketProvider.version().catch(() => ({ version: undefined }));
    if (entry.stopped || sessions.get(userId) !== entry || shuttingDown) return;
    const sock = socketProvider.create({
      version,
      // The cached key store keeps the encryption keys of this connection in memory and writes every change through, so a message being
      // read while another is being sent never sees half-saved keys. Baileys recommends it for any real use.
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, baileysLog) },
      logger: baileysLog,
      browser: Browsers.macOS('Chrome'),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      // Hands WhatsApp the original message when it asks for a re-send (see sentCopies above).
      getMessage: (key) => findSent(userId, key),
    });
    entry.sock = sock;
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('messages.upsert', ({ messages, type }) => {
      if (type === 'notify') handleIncoming(userId, messages, sock.signalRepository?.lidMapping).catch(() => {});
    });
    // The contact's phone confirming it received (and later read) a message we sent.
    sock.ev.on('messages.update', (updates) => {
      recordDelivery(userId, updates).catch(() => {});
    });
    sock.ev.on('connection.update', (update) => {
      onConnectionUpdate(userId, entry, sock, update).catch((err) => log.error({ err, userId }, 'connection update failed'));
    });
  } catch (err) {
    log.error({ err, userId }, 'could not start WhatsApp socket');
    entry.sock = null;
    await retire(userId, entry, 'Could not start WhatsApp. Please try again shortly.');
  }
}

// ------------------------------------------------------------------ public API

/**
 * Start a session if nobody owns it. Returns the entry if this instance owns it, or null if another instance does.
 */
const starting = new Map();
let acquiring = 0;

function atCapacity() {
  return acquiring + sessions.size >= config.waMaxSessions;
}

export async function startSession(userId, { automatic = false } = {}) {
  const key = String(userId);
  if (closing.has(key)) {
    if (automatic) return null;
    await closing.get(key);
  }
  if (!starting.has(key)) starting.set(key, openSession(key, automatic).finally(() => starting.delete(key)));
  return starting.get(key);
}

async function openSession(userId, automatic) {
  userId = String(userId);
  if (releasing.has(userId)) await releasing.get(userId);
  const existing = sessions.get(userId);
  if (existing) return existing;
  if (atCapacity()) {
    throw bad('This server is at its WhatsApp session capacity. Try again later.', 503);
  }
  // Count this user before yielding to another start. The transition to a
  // connecting entry below is synchronous, so the slot cannot be taken twice.
  acquiring++;
  try {
    if (!(await acquireLease(userId, automatic))) return null;
  } finally {
    acquiring--;
  }

  failures.delete(userId);
  const entry = { sock: null, status: 'connecting', qr: null, retries: 0, stopped: false, phone: null, flush: null, detail: null };
  sessions.set(userId, entry);
  await connect(userId, entry);
  return entry;
}

export async function getStatus(userId) {
  userId = String(userId);
  const entry = sessions.get(userId);
  let status = 'disconnected';
  let qr = null;
  let detail = null;
  if (entry) {
    ({ status, qr } = entry);
    detail = entry.detail || null;
  } else {
    // Another instance may own it: its status is mirrored into the lease every few seconds.
    const lease = await SessionLease.findOne({ _id: userId, expiresAt: { $gt: new Date() } }).lean();
    if (lease) {
      ({ status, qr } = lease);
      if (lease.owner === 'cooldown' && status === 'closed') detail = 'This WhatsApp account was opened somewhere else.';
    }
    else if (failures.has(userId)) {
      status = 'closed';
      detail = failures.get(userId).detail;
    }
  }
  return { status, detail, qr: qr ? await QRCode.toDataURL(qr, { margin: 1, width: 280 }) : null };
}

/** Log out and forget the login. If another instance owns the session, ask it to do so. */
export async function disconnect(userId) {
  const key = String(userId);
  if (closing.has(key)) return closing.get(key);
  return endSession(key, { wipe: true, reason: 'You disconnected WhatsApp.', byUser: true });
}

export const sessionState = (userId) => sessions.get(String(userId))?.status || null;
export const isConnected = (userId) => sessions.get(String(userId))?.status === 'connected';
export const ownPhone = (userId) => sessions.get(String(userId))?.phone || null;
export const ownedUserIds = () => [...sessions.keys()];

/** The number linked right now (digits only), or null when nothing is connected. Works for a session held by another server too. */
export async function connectedPhone(userId) {
  userId = String(userId);
  const entry = sessions.get(userId);
  if (entry) return entry.status === 'connected' ? entry.phone || null : null;
  const lease = await SessionLease.findOne({ _id: userId, expiresAt: { $gt: new Date() }, status: 'connected' }).select('phone').lean();
  return lease?.phone || null;
}

/**
 * Send one message: the text, or a file (picture, video, sound, document) with its text.
 * Checks the number is on WhatsApp and mimics typing. `media` is { buffer, mime, name, kind } or null.
 * Returns { id }: WhatsApp's id of the (last) message sent.
 */
export async function sendMessage(userId, phone, text, media = null) {
  const entry = sessions.get(String(userId));
  if (!entry || entry.status !== 'connected' || !entry.sock) throw new SessionNotConnectedError();
  const { sock } = entry;

  return sendVerified(sock, phone, buildContents(text, media), {
    log: log.child({ userId }),
    wait: () => sleep(rand(1500, 4000)),
    remember: sent => rememberSent(userId, sent),
    notRegistered: () => new NotOnWhatsAppError(phone),
  });
}

/** Send one text message. */
export const sendText = (userId, phone, text) => sendMessage(userId, phone, text, null);

// ------------------------------------------------------------------ background loops

/** Every few seconds: renew leases, mirror status for other instances, obey 'logout' commands. */
async function leaseTick() {
  for (const [userId, entry] of sessions) {
    try {
      const lease = await SessionLease.findOneAndUpdate(
        { _id: userId, owner: config.instanceId },
        { $set: { expiresAt: leaseUntil(), status: entry.status, qr: entry.qr, phone: entry.phone || null } },
        { returnDocument: 'after' }
      );
      if (sessions.get(userId) !== entry || entry.stopped) continue;
      if (!lease) {
        // We lost ownership (long pause, network partition): stop touching this login.
        entry.stopped = true;
        try {
          entry.sock?.end(undefined);
        } catch {
          // ignore
        }
        sessions.delete(userId);
        // pause: false because the login is fine, another instance now holds it and keeps sending
        sessionEvents.emit('ended', { userId, reason: 'WhatsApp session moved to another server.', pause: false });
        continue;
      }
      if (lease.command === 'logout' && !closing.has(userId)) await endSession(userId, { wipe: true, reason: 'You disconnected WhatsApp.', byUser: true });
    } catch (err) {
      log.error({ err, userId }, 'lease renewal failed');
    }
  }
}

/** Every 30s: pick up saved logins nobody owns (after a restart, or when another instance died). */
async function adoptTick() {
  if (shuttingDown || atCapacity()) return;
  const saved = (await usersWithSavedLogin()).map(String);
  if (!saved.length) return;
  const live = new Set((await SessionLease.find({ expiresAt: { $gt: new Date() } }).select('_id').lean()).map((l) => String(l._id)));
  const restricted = new Set((await restrictedUserIds()).map(String)); // a refused number is not reconnected on its own
  for (const userId of saved) {
    if (failures.has(userId) || sessions.has(userId) || live.has(userId) || restricted.has(userId)) continue;
    if (atCapacity()) break;
    try {
      await startSession(userId, { automatic: true });
    } catch (err) {
      log.error({ err, userId }, 'could not adopt session');
    }
  }
}

export function startLoops() {
  const every = (fn, ms, label) => timers.push(setInterval(() => fn().catch((err) => log.error({ err }, `${label} failed`)), ms));
  every(leaseTick, 5_000, 'lease tick');
  every(adoptTick, 30_000, 'adopt tick');
  adoptTick().catch((err) => log.error({ err }, 'initial adopt failed'));
}

/** Close sockets without logging anyone out, and release leases so another instance can take over quickly. */
export async function shutdown() {
  shuttingDown = true;
  timers.splice(0).forEach(clearInterval);
  for (const entry of sessions.values()) {
    entry.stopped = true;
    try {
      entry.sock?.end(undefined);
    } catch {
      // ignore
    }
  }
  sessions.clear();
  await SessionLease.updateMany({ owner: config.instanceId }, { $set: { expiresAt: new Date(0) } }).catch(() => {});
}
