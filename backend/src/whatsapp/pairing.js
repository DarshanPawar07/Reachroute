import { setTimeout as sleep } from 'node:timers/promises';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { bad } from '../utils/http.js';

export function pairingNumber(raw) {
  const number = typeof raw === 'string' ? raw.trim().replace(/[\s().-]/g, '') : '';
  const parsed = /^\+?[1-9]\d{6,14}$/.test(number) && parsePhoneNumberFromString('+' + number.replace(/^\+/, ''));
  if (!parsed || !parsed.isValid()) throw bad('Enter your WhatsApp number with the country code, for example +91 98765 43210.');
  return parsed.number.slice(1);
}

// Baileys is ready for a pairing request after its first QR event.
// Keep the code in the requesting browser only, outside status polling and the shared lease.
export async function requestLinkCode(entry, digits) {
  if (!entry) throw bad('Another server is linking this account. Use the QR option or try again shortly.', 409);
  if (entry.pairing) throw bad('A linking request is already in progress.', 409);
  entry.pairing = true;
  let timeout;
  try {
    const until = Date.now() + 15000;
    while (!entry.stopped && entry.status === 'connecting' && Date.now() < until) await sleep(200);
    const sock = entry.sock;
    if (entry.status === 'connected' || sock?.authState?.creds?.registered) throw bad('This account is already linked. Refresh the connection status.', 409);
    if (entry.stopped || entry.status !== 'qr' || !sock) throw bad('WhatsApp is not ready yet. Wait a few seconds and try again.', 503);
    const code = await Promise.race([
      sock.requestPairingCode(digits),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('timeout')), 15000); }),
    ]).catch(() => null);
    if (entry.stopped || entry.sock !== sock || entry.status !== 'qr' || typeof code !== 'string' || !/^[A-Z0-9]{8}$/i.test(code)) {
      throw bad('Could not get a linking code. Check the number and try again, or use the QR option.', 503);
    }
    return code;
  } finally {
    clearTimeout(timeout);
    entry.pairing = false;
  }
}
