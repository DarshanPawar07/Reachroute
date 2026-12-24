import { isLidUser, isPnUser } from '@whiskeysockets/baileys';
import { isBanSignal } from './restriction.js';

function badRequest(err) {
  return !isBanSignal(err) && (/^bad[- ]request$/i.test(err?.message || '') ||
    Number(err?.output?.statusCode ?? err?.statusCode ?? err?.data) === 400);
}

// Resolve only a verified phone number. Baileys owns the mapping, device
// enumeration and session negotiation. Never construct a LID from phone digits.
async function resolveAddress(sock, result) {
  if (isLidUser(result.jid)) return result.jid;
  if (!isPnUser(result.jid)) throw new Error('No valid WhatsApp recipient address');
  const mapping = sock.signalRepository?.lidMapping;
  const lid = result.lid || await mapping?.getLIDForPN(result.jid);
  if (lid && !isLidUser(lid)) throw new Error('Unexpected WhatsApp identity format');
  return lid || result.jid;
}

export async function sendVerified(sock, phone, contents, { log, wait, remember, notRegistered }) {
  let stage = 'lookup';
  let last = null;
  let sentParts = 0;
  let jid;
  let composing = false;
  let media;
  let retriedUpload = false;
  try {
    const matches = await sock.onWhatsApp(phone + '@s.whatsapp.net');
    if (!Array.isArray(matches)) throw new Error('No response from WhatsApp number lookup');
    const result = matches[0];
    if (!result?.exists) throw notRegistered();
    stage = 'recipient identity';
    jid = await resolveAddress(sock, result);
    stage = 'presence';
    try {
      await sock.presenceSubscribe(jid);
      await sock.sendPresenceUpdate('composing', jid);
      composing = true;
    } catch (err) {
      if (!badRequest(err)) throw err;
      log.warn({ stage }, 'WhatsApp rejected optional typing indicator');
    }
    await wait();
    for (const content of contents) {
      stage = content.text !== undefined ? 'text' : 'attachment';
      if (stage === 'attachment' && typeof sock.waUploadToServer === 'function') {
        const kind = ['image', 'video', 'audio', 'document'].find(k => content[k]);
        media = { kind, bytes: content[kind]?.length, mime: content.mimetype };
        // Baileys invokes this callback before the message can be relayed.
        // Only the upload may be repeated. Never repeat sendMessage.
        const upload = async (path, options) => {
          stage = 'media connection';
          await sock.refreshMediaConn();
          stage = 'media upload';
          let result;
          try {
            result = await sock.waUploadToServer(path, options);
          } catch (err) {
            if (retriedUpload || err.message !== 'Media upload failed on all hosts' || isBanSignal(err)) throw err;
            retriedUpload = true;
            log.warn({ stage, ...media }, 'Refreshing failed WhatsApp media upload connection');
            stage = 'media connection';
            await sock.refreshMediaConn(true);
            stage = 'media upload';
            result = await sock.waUploadToServer(path, options);
          }
          stage = 'attachment relay';
          return result;
        };
        last = await sock.sendMessage(jid, content, { upload });
      } else {
        last = await sock.sendMessage(jid, content);
      }
      if (!last?.key?.id) {
        stage = 'unconfirmed';
        throw new Error('WhatsApp returned no message ID');
      }
      sentParts++;
      remember(last);
    }
    return { id: last?.key?.id || null };
  } catch (err) {
    if (err.code === 'NOT_ON_WHATSAPP') throw err;
    const status = Number(err.output?.statusCode ?? err.statusCode ?? err.data);
    const frames = (err.stack || '').split('\n').slice(1)
      .map(line => line.match(/\/lib\/(Socket|Utils)\/([a-z-]+\.js:\d+)/i)?.[2]).filter(Boolean).slice(0, 5);
    // An error thrown while establishing device sessions precedes relay.
    // Never classify a generic 400 or an unconfirmed send as safe to retry.
    if (['text', 'attachment relay'].includes(stage) &&
        (/\bat (?:async )?(?:\S+\.)?(?:assertSessions|assertSessionsForSend|getUSyncDevices)\b/.test(err.stack || '') ||
          err.message === 'All encryptions failed')) stage = 'device sessions';
    log.warn({ stage, addressType: jid ? (isLidUser(jid) ? 'lid' : 'phone') : undefined, status: status || undefined, sentParts, badRequest: badRequest(err), media, retriedUpload, frames }, 'WhatsApp delivery failed');
    if (badRequest(err) || sentParts || (!isBanSignal(err) && (media || ['lookup', 'recipient identity', 'device sessions', 'unconfirmed', 'text'].includes(stage)))) {
      err.waStage = stage;
      err.waPartial = sentParts > 0;
    }
    throw err;
  } finally {
    if (composing) {
      try { await sock.sendPresenceUpdate('paused', jid); } catch { /* best effort */ }
    }
  }
}
