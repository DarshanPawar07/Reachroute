import './env.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { setTimeout as sleep } from 'node:timers/promises';
import { config } from '../src/config.js';
import { User, EmailCampaign, EmailRecipient, ListContact } from '../src/models.js';
import { emailEngine } from '../src/engine/channels.js';
import { quotaRoom, quotaSummary } from '../src/plans/quota.js';
import { DEFAULT_PLANS } from '../src/plans/defaults.js';
import { ensureRazorpayPlan, setFetch } from '../src/billing/razorpay.js';
import { sendSystemEmail } from '../src/utils/systemMail.js';

const uri = process.env.TEST_MONGO_URI;
const db = { skip: !uri };
const id = () => new mongoose.Types.ObjectId();
const userId = id();
const old = new Date(Date.now() - 120 * 86400000);
config.bulkEmailEnabled = false;
config.retentionDays = 90;
before(async () => {
  if (!uri) return;
  assert.match(new URL(uri).pathname, /test/i);
  await mongoose.connect(uri);
  await User.collection.insertOne({ _id: userId, email: userId + '@example.com', limitOverrides: { monthlyCap: 5000 } });
});
after(async () => {
  if (!uri) return;
  await emailEngine.stop();
  for (const Model of [ListContact, EmailRecipient, EmailCampaign]) await Model.deleteMany({ userId });
  await User.deleteOne({ _id: userId });
  await mongoose.disconnect();
});

test('transactional HTTPS mail stays independent of campaign dispatch and handles rejection', async t => {
  config.resendApiKey = 'mock';
  config.transactionalFrom = 'sender@example.com';
  const msg = { to: 'owner@example.com', subject: 'Reset', text: 'test' };
  const request = t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(opts.headers.Authorization, 'Bearer mock');
    assert.deepEqual(JSON.parse(opts.body).to, [msg.to]);
    return Response.json({ id: 'accepted' });
  });
  assert.equal((await sendSystemEmail(msg)).sent, true);
  request.mock.mockImplementation(async () => Response.json({}, { status: 429 }));
  await assert.rejects(sendSystemEmail(msg), /429/);
  config.resendApiKey = '';
});

test('new Razorpay plans replace stale cached prices for both periods without real charges', async () => {
  Object.assign(config.razorpay, { keyId: 'mock', keySecret: 'mock' });
  const amounts = [];
  setFetch(async (_, opts) => {
    amounts.push(JSON.parse(opts.body).item.amount);
    return Response.json({ id: 'mock_plan' });
  });
  try {
    for (const p of DEFAULT_PLANS.slice(1)) for (const interval of ['month', 'year']) {
      const plan = { ...p, razorpay: { [interval]: { id: 'legacy', amount: 69900 } } };
      const result = await ensureRazorpayPlan(plan, interval, async next => { plan.razorpay = next; });
      assert.equal(result.id, 'mock_plan');
      assert.equal(plan.razorpay[interval].amount, result.amount);
    }
    assert.deepEqual(amounts, [39900, 399000, 79900, 799000]);
  } finally { setFetch(null); }
});

test('paused email queue frees WhatsApp quota while previous sends still count', db, async () => {
  const campaignId = id();
  await EmailCampaign.collection.insertOne({ _id: campaignId, userId, status: 'paused' });
  await EmailRecipient.collection.insertMany(['sent','pending','sending','pending'].map((status, i) =>
    ({ userId, campaignId, status, email: i + '@example.com', sentAt: new Date(), claimedAt: new Date() })));
  assert.equal((await quotaRoom(userId, 'whatsapp')).room, 4999);
  assert.equal((await quotaSummary(userId)).month.used, 1);
  config.bulkEmailEnabled = true;
  try { assert.equal((await quotaRoom(userId, 'whatsapp')).room, 4996); }
  finally { config.bulkEmailEnabled = false; }
});

test('paused worker runs retention but never dispatches', db, async () => {
  const campaignId = id();
  await EmailCampaign.collection.insertOne({ _id: campaignId, userId, status: 'completed', updatedAt: old });
  await EmailRecipient.collection.insertOne({ campaignId, userId, email: 'expired@example.com', status: 'sent' });
  emailEngine.start({ dispatch: false });
  for (let n = 0; n < 100 && await EmailCampaign.exists({ _id: campaignId }); n++) await sleep(50);
  await emailEngine.stop();
  assert.equal(await EmailCampaign.exists({ _id: campaignId }), null);
  assert.equal(await EmailRecipient.exists({ campaignId }), null);
  assert.equal(await EmailRecipient.countDocuments({ userId, status: 'pending' }), 2);
});

test('paused maintenance reconciles stale sends and removes abandoned reservations without retry', db, async () => {
  const campaignId = id(), abandoned = id(), listClaim = id();
  await EmailCampaign.collection.insertMany([{ _id: campaignId, userId, status: 'paused' },
    { _id: abandoned, userId, listClaim, status: 'preparing', createdAt: old }]);
  await ListContact.collection.insertOne({ userId, listId: id(), value: 'test@example.com', reservation: listClaim });
  await EmailRecipient.collection.insertOne({ campaignId, userId, email: 'stale@example.com', status: 'sending', claimedAt: old });
  await emailEngine.reap();
  const row = await EmailRecipient.findOne({ campaignId });
  assert.equal(row.status, 'failed');
  assert.equal(row.ambiguous, true);
  assert.equal(row.scheduledFor, null);
  assert.equal(await EmailCampaign.exists({ _id: abandoned }), null);
  assert.equal(await ListContact.exists({ reservation: listClaim }), null);
});
