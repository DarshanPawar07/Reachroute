import test from 'node:test';
import assert from 'node:assert/strict';
import { pairingNumber, requestLinkCode } from '../src/whatsapp/pairing.js';

test('pairing accepts international numbers and rejects incomplete input', () => {
  assert.equal(pairingNumber('+91 98765 43210'), '919876543210');
  assert.equal(pairingNumber('1 (415) 555-0123'), '14155550123');
  for (const v of ['', '123', '+91 ABC', '0000000', null, {}]) assert.throws(() => pairingNumber(v), e => e.status === 400);
});

test('pairing waits for the socket, rejects duplicate taps and never saves the returned code on the entry', async () => {
  const entry = { status: 'connecting', sock: { requestPairingCode: async n => {
    assert.equal(n, '919876543210');
    return 'ABCD1234';
  } } };
  const first = requestLinkCode(entry, '919876543210');
  await assert.rejects(requestLinkCode(entry, '919876543210'), e => e.status === 409);
  entry.status = 'qr';
  assert.equal(await first, 'ABCD1234');
  assert.ok(!JSON.stringify(entry).includes('ABCD1234'));
  assert.equal(entry.pairing, false);
});

test('pairing refuses stale, closed, remote and registered sessions', async () => {
  for (const entry of [null, { status: 'connected' }, { status: 'closed' },
    { status: 'qr', sock: { authState: { creds: { registered: true } } } }]) {
    await assert.rejects(requestLinkCode(entry, '919876543210'), e => [409, 503].includes(e.status));
  }
  const entry = { status: 'qr', sock: { requestPairingCode: async () => {
    entry.stopped = true;
    return 'ABCD1234';
  } } };
  await assert.rejects(requestLinkCode(entry, '919876543210'), e => e.status === 503);
});