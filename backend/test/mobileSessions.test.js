import './env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { SessionLease, WaAuth } from '../src/models.js';
import { startSession, getStatus, ownedUserIds } from '../src/whatsapp/sessionManager.js';
import { useMongoAuthState } from '../src/whatsapp/authState.js';
import { encrypt } from '../src/utils/crypto.js';

function simulateFailure(t) {
  const old = config.waMaxSessions;
  config.waMaxSessions = 1;
  t.after(() => { config.waMaxSessions = old; });
  t.mock.method(SessionLease, 'findOneAndUpdate', async () => true);
  t.mock.method(SessionLease, 'deleteOne', async () => ({}));
  t.mock.method(WaAuth, 'findOne', () => { throw new Error('simulated init failure'); });
}

test('a closed WhatsApp session releases capacity for a different user', async t => {
  simulateFailure(t);
  assert.equal((await startSession('failed')).status, 'closed');
  assert.equal((await startSession('replacement')).status, 'closed');
  assert.equal(SessionLease.findOneAndUpdate.mock.callCount(), 2);
});

test('failed sessions release only their own lease and yield to a new owner', async t => {
  simulateFailure(t);
  const id = 'abandoned';
  let remote = null;
  t.mock.method(SessionLease, 'findOne', () => ({ lean: async () => remote }));
  await startSession(id);
  assert.equal(ownedUserIds().includes(id), false);
  assert.deepEqual(SessionLease.deleteOne.mock.calls[0].arguments[0], { _id: id, owner: config.instanceId });
  const status = await getStatus(id);
  assert.equal(status.status, 'closed');
  assert.match(status.detail, /Could not start/);
  remote = { status: 'connected' };
  assert.equal((await getStatus(id)).status, 'connected');
});

test('an immediate retry cannot acquire a lease during a pending release', async t => {
  simulateFailure(t);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  SessionLease.deleteOne.mock.mockImplementationOnce(() => pending);
  const first = startSession('slow-release');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(SessionLease.deleteOne.mock.callCount(), 1);
  const retry = startSession('slow-release');
  assert.equal(SessionLease.findOneAndUpdate.mock.callCount(), 1);
  release();
  await Promise.all([first, retry]);
  await startSession('slow-release');
  assert.equal(SessionLease.findOneAndUpdate.mock.callCount(), 2);
});

test('concurrent starts reserve capacity before awaiting the lease', async t => {
  simulateFailure(t);
  const results = await Promise.allSettled([startSession('one'), startSession('two'), startSession('one')]);
  assert.equal(results[1].reason.status, 503);
  assert.equal(results[0].value.status, 'closed');
  assert.equal(results[2].value, results[0].value);
  assert.equal(SessionLease.findOneAndUpdate.mock.callCount(), 1);
  // Reopening an existing closed session must respect the same limit.
  const retry = startSession('two');
  await assert.rejects(startSession('one'), e => e.status === 503);
  await retry;
});

test('abandoned phone pairing is ignored on restart, completed logins survive without a code', async t => {
  let doc = { value: encrypt(JSON.stringify({ me: { id: 'pending' }, pairingCode: 'TEST1234' })) };
  t.mock.method(WaAuth, 'findOne', () => ({ lean: async () => doc }));
  t.mock.method(WaAuth, 'deleteOne', async () => { doc = null; });
  t.mock.method(WaAuth, 'updateOne', async (_, update) => { doc = update.$set; });
  const auth = await useMongoAuthState('sample');
  assert.equal(auth.state.creds.me, undefined);
  assert.equal(doc, null);
  Object.assign(auth.state.creds, { me: { id: 'pending' }, pairingCode: 'TEST1234' });
  await auth.saveCreds();
  assert.equal(doc, null);
  auth.state.creds.account = { details: Buffer.from('sample') };
  auth.state.creds.me = { id: 'approved' };
  await auth.saveCreds();
  assert.equal(auth.state.creds.pairingCode, 'TEST1234');
  const restored = await useMongoAuthState('sample');
  assert.equal(restored.state.creds.me.id, 'approved');
  assert.equal(restored.state.creds.pairingCode, undefined);
});
