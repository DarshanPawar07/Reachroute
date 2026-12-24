import './env.js';
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import mongoose from 'mongoose';
import { DisconnectReason } from '@whiskeysockets/baileys';
import { SessionLease, WaAuth } from '../src/models.js';
import { socketProvider } from '../src/whatsapp/socketProvider.js';
import * as first from '../src/whatsapp/sessionManager.js';
import * as other from '../src/whatsapp/sessionManager.js?other';

const uri = process.env.TEST_MONGO_URI;
if (uri && !/test/i.test(uri)) throw new Error('Use a disposable test database');
const options = { skip: !uri, timeout: 30000 };
before(async () => { if (uri) await mongoose.connect(uri); });
after(async () => { if (uri) await mongoose.disconnect(); });

function setup(t) {
  const id = new mongoose.Types.ObjectId().toString();
  t.mock.method(socketProvider, 'version', async () => ({}));
  t.mock.method(socketProvider, 'create', () => ({ ev: new EventEmitter(), logout: async () => {} }));
  t.after(async () => { await SessionLease.deleteOne({ _id: id }); });
  return id;
}

test('reconnect waits for the old logout and retains its new lease', options, async t => {
  const id = setup(t);
  await first.startSession(id);
  let finish, entered;
  const clearing = new Promise(resolve => { entered = resolve; });
  const hold = new Promise(resolve => { finish = resolve; });
  t.mock.method(WaAuth, 'deleteMany', async () => { entered(); await hold; });
  const stop = first.disconnect(id);
  await clearing;
  const retry = first.startSession(id);
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(socketProvider.create.mock.callCount(), 1);
    assert.equal(await first.startSession(id, { automatic: true }), null);
  } finally { finish(); }
  await stop;
  const next = await retry;
  assert.equal(next.stopped, false);
  assert.equal(socketProvider.create.mock.callCount(), 2);
  assert.ok(await SessionLease.exists({ _id: id, expiresAt: { $gt: new Date() } }));
  await first.disconnect(id);
});

test('a retry during initial connection waits behind an already requested logout', options, async t => {
  const id = setup(t);
  let resume;
  const pending = new Promise(resolve => { resume = resolve; });
  socketProvider.version.mock.mockImplementationOnce(() => pending);
  const original = first.startSession(id);
  const stop = first.disconnect(id);
  const retry = first.startSession(id);
  resume({});
  const [old, , current] = await Promise.all([original, stop, retry]);
  assert.notEqual(old, current);
  assert.equal(old.stopped, true);
  assert.equal(current.stopped, false);
  assert.ok(await SessionLease.exists({ _id: id }));
  await first.disconnect(id);
});

for (const manual of [false, true]) {
  test('replacement blocks another manager until ' + (manual ? 'manual retry' : 'expiry'), options, async t => {
    const id = setup(t);
    const entry = await first.startSession(id);
    const ended = once(first.sessionEvents, 'ended');
    entry.sock.ev.emit('connection.update', { connection: 'close',
      lastDisconnect: { error: { output: { statusCode: DisconnectReason.connectionReplaced } } } });
    await ended;
    const lease = await SessionLease.findById(id).lean();
    assert.equal(lease.status, 'closed');
    assert.ok(lease.expiresAt > new Date());
    assert.equal(first.ownedUserIds().includes(id), false);
    assert.equal(await other.startSession(id, { automatic: true }), null);
    assert.equal(socketProvider.create.mock.callCount(), 1);
    if (!manual) await SessionLease.updateOne({ _id: id }, { $set: { expiresAt: new Date(0) } });
    assert.ok(await other.startSession(id, { automatic: !manual }));
    assert.equal(socketProvider.create.mock.callCount(), 2);
    await other.disconnect(id);
  });
}

test('v7 device and identity mapping records survive a database reload', options, async t => {
  const { useMongoAuthState, clearAuthState } = await import('../src/whatsapp/authState.js');
  const id = setup(t);
  t.after(() => clearAuthState(id));
  const initial = await useMongoAuthState(id);
  const sample = {
    'lid-mapping': { sample: '123456789012345' },
    'device-list': { sample: ['0', '3'] },
    tctoken: { sample: { token: Buffer.from('fixture'), timestamp: '123' } },
  };
  await initial.state.keys.set(sample);
  const loaded = await useMongoAuthState(id);
  for (const type of Object.keys(sample)) {
    assert.deepEqual(await loaded.state.keys.get(type, ['sample']), sample[type]);
  }
});

test('a secure session rejection pauses the real channel before sending either text or PDF', options, async t => {
  const { whatsappChannel } = await import('../src/engine/channels.js');
  const id = setup(t);
  const entry = await first.startSession(id);
  const lid = '123456789012345@lid';
  const phone = '919876543210';
  let attempts = 0;
  Object.assign(entry.sock, {
    user: { id: '919000000001@s.whatsapp.net' },
    onWhatsApp: async () => [{ exists: true, jid: phone + '@s.whatsapp.net' }],
    signalRepository: { lidMapping: { getLIDForPN: async () => lid } },
    presenceSubscribe: async () => {},
    sendPresenceUpdate: async () => {},
    refreshMediaConn: async () => {},
    waUploadToServer: async () => ({}),
    sendMessage: async (to, content, opts) => {
      attempts++;
      assert.equal(to, lid);
      if (content.document) await opts.upload('fixture', {});
      function assertSessions() { throw new Error('bad-request'); }
      assertSessions();
    },
  });
  entry.sock.ev.emit('connection.update', { connection: 'open' });
  const res = await whatsappChannel.deliver({ campaign: { template: 'Hello' }, recipient: { userId: id, phone } });
  assert.match(res.pause, /secure connection/);
  await assert.rejects(first.sendMessage(id, phone, 'hello', {
    buffer: Buffer.alloc(26289), name: 'test.pdf', mime: 'application/pdf', kind: 'document',
  }), e => e.waStage === 'device sessions' && !e.waPartial);
  assert.equal(attempts, 2);
  await first.disconnect(id);
});

test('offline Baileys sockets resolve the same phone and LID after a restart', options, async t => {
  const { useMongoAuthState, clearAuthState } = await import('../src/whatsapp/authState.js');
  const { makeCacheableSignalKeyStore } = await import('@whiskeysockets/baileys');
  const { logger } = await import('../src/utils/logger.js');
  const id = new mongoose.Types.ObjectId().toString();
  t.after(() => clearAuthState(id));
  const pn = '919876543210@s.whatsapp.net';
  const lid = '123456789012345@lid';
  async function offline() {
    const { state } = await useMongoAuthState(id);
    return socketProvider.create({
      ...await socketProvider.version(),
      autoConnect: false, reconnect: false, logger,
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
    });
  }
  const writer = await offline();
  try {
    await writer.signalRepository.lidMapping.storeLIDPNMappings([{ pn, lid }]);
  } finally { await writer.destroy(); }
  const reader = await offline();
  try {
    const store = reader.signalRepository.lidMapping;
    assert.equal(await store.getLIDForPN(pn, { useUSync: false }), lid);
    const { extractIncoming } = await import('../src/whatsapp/incoming.js');
    const remoteJidAlt = await store.getPNForLID(lid);
    const incoming = extractIncoming({ key: { remoteJid: lid, remoteJidAlt, id: 'offline' },
      message: { conversation: 'STOP' }, messageTimestamp: 1700000000 });
    assert.equal(incoming.phone, '919876543210');
    assert.equal(incoming.text, 'STOP');
  } finally { await reader.destroy(); }
});
