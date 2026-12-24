import { reserveAgain } from '../engine/listReservations.js';
import { renderEmail } from '../utils/emailTemplate.js';
import { renderMessage } from '../utils/template.js';
import { withLock } from '../utils/mutex.js';
import { createHash } from 'node:crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { markUsed, resolveForCampaign } from '../attachments/store.js';
import { config } from '../config.js';
import { readSchedule } from '../engine/window.js';
import { assertAcceptedTerms } from '../legal/consent.js';
import { ContactList, ListContact, OptOut, EmailOptOut } from '../models.js';
import { resolveLimits } from '../plans/limits.js';
import { assertVerified } from '../utils/authTokens.js';
import { csvLine, safeDownloadName } from '../utils/csv.js';
import { bad, validId } from '../utils/http.js';
import { blankValues, checkTemplate, columnsOf } from '../utils/template.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 20 } });

const isTrue = (v) => v === true || v === 'true';
const isFalse = (v) => v === false || v === 'false';

/**
 * Pick the contacts for a campaign from a saved list.
 *   listId     the list
 *   onlyNew    (default true) only people who were never part of a campaign from this list
 *   limit      how many to take (default and maximum: what is left of the daily limit around the campaign's start)
 * In "only new" mode the chosen contacts are claimed straight away, so two campaigns started at the same moment
 * can never pick the same people. If the campaign cannot be created, the claim is given back.
 */
async function claimFromList(req, channel, engine, atMs) {
  const { listId } = req.body;
  if (!mongoose.isValidObjectId(listId)) throw bad('That list was not found', 404);
  const list = await ContactList.findOne({ _id: listId, userId: req.userId, kind: channel.name }).lean();
  if (!list) throw bad('That list was not found', 404);

  const onlyNew = !isFalse(req.body.onlyNew);
  const remaining = await engine.remainingToday(req.userId, atMs);
  if (remaining === 0) {
    await engine.checkQuota?.(req.userId, 1); // the plan's totals say it better when they are what ran out
    throw bad(`You have used today's limit of ${channel.limits.dailyCap}. Try again later.`, 429);
  }

  let take = remaining;
  let capped = false;
  if (req.body.limit !== undefined && req.body.limit !== '') {
    const wanted = Number(req.body.limit);
    if (!Number.isInteger(wanted) || wanted < 1) throw bad('How many contacts? Enter a whole number, 1 or more.');
    take = Math.min(wanted, remaining);
    capped = wanted > remaining;
  }

  const group = typeof req.body.group === 'string' ? req.body.group.trim().toLowerCase() : '';
  const filter = { listId: list._id, ...(group ? { groups: group } : {}), reservation: null, ...(onlyNew ? { lastCampaignAt: null } : {}) };
  // Suppressed addresses must not repeatedly fill the first batch of a saved list.
  const suppressed = channel.name === 'email' ? EmailOptOut : OptOut;
  const picked = await ListContact.aggregate([
    { $match: filter },
    { $sort: { _id: 1 } },
    { $lookup: {
      from: suppressed.collection.name, localField: 'value', foreignField: channel.contactField,
      pipeline: [{ $match: { userId: list.userId } }, { $project: { _id: 1 } }], as: 'suppression',
    } },
    { $match: { 'suppression.0': { $exists: false } } },
    { $limit: take },
    { $project: { _id: 1 } },
  ]);
  if (!picked.length) {
    if (group) throw bad(onlyNew ? `Everyone in the group "${group}" has already been messaged, or the group has nobody in it.` : `Nobody is in the group "${group}".`);
    throw bad(
      onlyNew
        ? 'Everyone in this list has already been messaged, is reserved, or opted out.'
        : 'This list has no available contacts.'
    );
  }
  const ids = picked.map((p) => p._id);
  const reservation = new mongoose.Types.ObjectId();
  await ListContact.updateMany({ ...filter, _id: { $in: ids } }, { $set: { reservation } });
  const rows = await ListContact.find({ reservation })
    .sort({ _id: 1 })
    .select('name value fields deliveryVersion')
    .lean();

  return {
    list,
    capped,
    reservation,
    contacts: rows.map((r) => ({ listContactId: r._id, listVersion: r.deliveryVersion || 0, name: r.name, [channel.contactField]: r.value, ...(r.fields ? { fields: r.fields } : {}) })),
    release: async () => ListContact.updateMany({ reservation }, { $unset: { reservation: 1 } }),
  };
}

/**
 * Campaign endpoints, identical for both channels:
 *   POST /  GET /  GET /:id  PATCH /:id/schedule  POST /:id/pause|resume|cancel|retry
 * Scheduling fields on POST and PATCH: startAt (ISO time with offset), windowStart, windowEnd ("09:00"),
 * timezone ("Asia/Kolkata"), windowDays ("1,2,3,4,5", 0 = Sunday), removeWindow (PATCH only).
 * `channel` describes what differs (fields, contact file, opt-outs); `engine` does the work.
 * `limiter` (optional) throttles campaign creation per user.
 * A campaign's contacts come from an uploaded `file` or from a saved list (`listId`).
 */
/** A/B test: for each subject line, how many people got it and what happened. */
async function variantResults(Recipient, campaignId) {
  const rows = await Recipient.aggregate([{ $match: { campaignId } }, { $group: { _id: { v: '$variant', s: '$status', f: '$feedback' }, n: { $sum: 1 } } }]);
  const blank = () => ({ people: 0, sent: 0, failed: 0, skipped: 0, bounced: 0, complaints: 0, unsubscribed: 0 });
  const out = { A: blank(), B: blank() };
  for (const { _id: k, n } of rows) {
    const v = out[k.v];
    if (!v) continue;
    v.people += n;
    if (k.s === 'sent' || k.s === 'failed' || k.s === 'skipped') v[k.s] += n;
    if (k.f === 'bounced') v.bounced += n;
    if (k.f === 'complaint') v.complaints += n;
    if (k.f === 'unsubscribed') v.unsubscribed += n;
  }
  return out;
}

/**
 * Who of a finished campaign can be sent to again, in a new campaign:
 *   failed       the message did not go out (not those that may have been delivered anyway)
 *   maybe        failed, but it may have been delivered (a timeout at the wrong moment)
 *   unsent       never tried, because the campaign was cancelled
 * Other "skipped" people (opted out, not on WhatsApp, your own number) are left out on purpose.
 */
const RESENDABLE = {
  failed: { status: 'failed', ambiguous: { $ne: true } },
  maybe: { status: 'failed', ambiguous: true },
  unsent: { status: 'skipped', error: 'cancelled' },
};
// WhatsApp only: accepted by WhatsApp but the contact's phone never confirmed it, even many hours later.
const UNDELIVERED_AFTER_MS = 6 * 60 * 60_000;
const undelivered = () => ({ status: 'sent', waMessageId: { $type: 'string' }, deliveredAt: null, sentAt: { $lte: new Date(Date.now() - UNDELIVERED_AFTER_MS) } });
const resendFilters = (channelName) => ({ ...RESENDABLE, ...(channelName === 'whatsapp' ? { undelivered: undelivered() } : {}) });

async function resendableCounts(Recipient, campaignId, channelName) {
  const entries = await Promise.all(Object.entries(resendFilters(channelName)).map(async ([k, filter]) => [k, await Recipient.countDocuments({ campaignId, ...filter })]));
  return Object.fromEntries(entries);
}

// WhatsApp: of the messages WhatsApp accepted, how many reached the contact's phone, and how many were opened.
// `waiting` = no confirmation yet, but it has been under 15 minutes (phones can be off for a while); `notDelivered` = longer than that.
const GRACE_MS = 15 * 60_000;
async function deliveryStats(Recipient, campaignId) {
  const [row] = await Recipient.aggregate([
    { $match: { campaignId, status: 'sent' } },
    {
      $group: {
        _id: null,
        sent: { $sum: 1 },
        tracked: { $sum: { $cond: [{ $eq: [{ $type: '$waMessageId' }, 'string'] }, 1, 0] } },
        delivered: { $sum: { $cond: [{ $eq: [{ $type: '$deliveredAt' }, 'date'] }, 1, 0] } },
        read: { $sum: { $cond: [{ $eq: [{ $type: '$readAt' }, 'date'] }, 1, 0] } },
        notDelivered: {
          $sum: {
            $cond: [
              { $and: [{ $eq: [{ $type: '$waMessageId' }, 'string'] }, { $ne: [{ $type: '$deliveredAt' }, 'date'] }, { $lte: ['$sentAt', new Date(Date.now() - GRACE_MS)] }] },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);
  const r = row || { sent: 0, tracked: 0, delivered: 0, read: 0, notDelivered: 0 };
  return { tracked: r.tracked, delivered: r.delivered, read: r.read, notDelivered: r.notDelivered, waiting: Math.max(0, r.tracked - r.delivered - r.notDelivered) };
}

// One word for a row in the report: read, delivered, not delivered, or "sent" while it is too early to tell (or before tracking existed).
function deliveryLabel(r) {
  if (r.status !== 'sent') return '';
  if (!r.waMessageId) return '';
  if (r.readAt) return 'read';
  if (r.deliveredAt) return 'delivered';
  return r.sentAt && Date.now() - new Date(r.sentAt).getTime() > GRACE_MS ? 'not delivered' : 'sent';
}

export function campaignRouter(channel, engine, { createLimiter } = {}) {
  const router = Router();
  const { Campaign, Recipient, contactField } = channel;
  router.param('id', validId);

  router.post('/preview', (req, res) => {
    const fields = channel.readFields({ ...req.body, name: 'Preview' });
    const sample = { name: 'Alex Morgan', fields: { city: 'Mumbai', company: 'Example Ltd' } };
    if (channel.name === 'whatsapp') {
      return res.json({ text: renderMessage(fields.template, sample.name, { fields: sample.fields, appendOptOut: fields.appendOptOut }) });
    }
    const preview = renderEmail(fields, sample, '[sample link]');
    res.json({ subject: preview.subject, text: preview.text,
      subjectB: fields.subjectB ? renderEmail(fields, { ...sample, variant: 'B' }, '[sample link]').subject : undefined });
  });

  function publicCampaign(document) {
    const campaign = document.toObject();
    delete campaign.submissionFingerprint;
    return campaign;
  }

  function fingerprint(req) {
    const fields = Object.keys(req.body).filter(key => key !== 'submissionId').sort().map(key => [key, req.body[key]]);
    const hash = createHash('sha256').update(JSON.stringify([req.params.id || null, fields, req.file?.originalname]));
    if (req.file) hash.update(req.file.buffer);
    return hash.digest('hex');
  }

  const submitOnce = (handler) => async (req, res) => {
    const submissionId = req.body?.submissionId;
    if (!submissionId) return handler(req, res);
    if (typeof submissionId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(submissionId)) throw bad('Invalid submission ID');
    return withLock('submit:' + channel.name + ':' + req.userId + ':' + submissionId, async () => {
      req.submissionFingerprint = fingerprint(req);
      const campaign = await Campaign.findOne({ userId: req.userId, submissionId }).select('+submissionFingerprint').lean();
      if (!campaign) return handler(req, res);
      if (campaign.submissionFingerprint !== req.submissionFingerprint) {
        throw bad('This submission ID already belongs to a different or older request. Check your campaigns before starting another.', 409);
      }
      delete campaign.submissionFingerprint;
      if (campaign.status === 'preparing') throw bad('Still preparing this campaign. Check again shortly.', 409);
      res.json({ campaign, replayed: true, summary: { queued: campaign.total, invalid: [], duplicatesRemoved: 0, optedOutSkipped: 0, blankValues: [] } });
    });
  };
  const create = async (req, res) => {
    const fields = channel.readFields(req.body);
    fields.submissionId = req.body.submissionId || undefined;
    fields.submissionFingerprint = req.submissionFingerprint;
    const consent = isTrue(req.body.consentConfirmed);
    const fromList = Boolean(req.body.listId);
    if (!fromList && !req.file) throw bad('Upload a .csv, .xlsx or .json file of contacts, or choose a saved list');
    if (!consent) throw bad('You must confirm that everyone in the list has agreed to hear from you (consentConfirmed=true).');
    const when = readSchedule(req.body, { maxDays: config.maxScheduleDays });
    await assertVerified(req.userId);
    await assertAcceptedTerms(req.userId);
    await channel.requireReady(req.userId);
    const { limits: ownLimits } = await resolveLimits(req.userId);
    fields.attachments = await resolveForCampaign(req.userId, req.body.attachmentIds, channel.name, ownLimits);

    let contacts;
    let invalid = [];
    let duplicates = 0;
    let claim = null;
    if (fromList) {
      claim = await claimFromList(req, channel, engine, when.startAt ? when.startAt.getTime() : Date.now());
      contacts = claim.contacts;
      fields.listClaim = claim.reservation;
    } else {
      const { limits: own } = await resolveLimits(req.userId);
      const parsed = await channel.parseFile(req.file.buffer, req.file.originalname, own[channel.uploadLimit]);
      ({ contacts, invalid, duplicates } = parsed);
    }

    let committed = false;
    try {
      const { allowed, skipped } = await channel.filterOptOuts(req.userId, contacts);
      if (claim && skipped) await ListContact.updateMany({ reservation: claim.reservation, _id: { $nin: allowed.map(c => c.listContactId) } },
        { $unset: { reservation: 1 } });
      if (!allowed.length) {
        claim = null;
        return res.status(400).json({ error: 'No valid contacts to send to.', invalid });
      }

      // {{variables}} that cannot be filled in, or are written wrongly, would reach people as they are: stop before sending.
      const texts = channel.templateTexts(fields);
      const problems = checkTemplate(texts, columnsOf(allowed));
      if (problems.length) throw bad(problems.join(' '));

      const campaign = await engine.createCampaign({ userId: req.userId, fields, contacts: allowed, startAt: when.startAt ?? null, sendWindow: when.sendWindow ?? null });
      committed = true;
      await markUsed(fields.attachments).catch(() => {});

      const summary = { queued: allowed.length, invalid, duplicatesRemoved: duplicates, optedOutSkipped: skipped, blankValues: blankValues(texts, allowed) };
      if (claim) {
        summary.list = {
          name: claim.list.name,
          notMessagedYet: await ListContact.countDocuments({ listId: claim.list._id, lastCampaignAt: null, reservation: null }),
          cappedToDailyLimit: claim.capped,
        };
      }
      res.status(201).json({ campaign: publicCampaign(campaign), summary });
    } catch (err) {
      if (!committed) await claim?.release().catch(() => {});
      throw err;
    }
  };
  router.post('/', ...(createLimiter ? [createLimiter] : []), upload.single('file'), submitOnce(create));

  router.get('/', async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const query = { userId: req.userId };
    if (req.query.before) query.createdAt = { $lt: new Date(String(req.query.before)) };
    const campaigns = await Campaign.find(query).sort({ createdAt: -1 }).limit(limit).lean();
    res.json({ campaigns });
  });

  router.get('/:id', async (req, res) => {
    const campaign = await Campaign.findOne({ _id: req.params.id, userId: req.userId }).lean();
    if (!campaign) throw bad('Campaign not found', 404);
    // Counters come from the recipient rows themselves, so they are right even after a crash.
    const by = await engine.counts(campaign._id);
    Object.assign(campaign, { sentCount: by.sent || 0, failedCount: by.failed || 0, skippedCount: by.skipped || 0 });
    const recipients = await Recipient.find({ campaignId: campaign._id })
      .sort({ createdAt: 1, _id: 1 })
      .limit(1000)
      .select(`name ${contactField} status error ambiguous sentAt feedback variant${channel.name === 'whatsapp' ? ' waMessageId deliveredAt readAt' : ''}`)
      .lean();
    if (channel.name === 'whatsapp') {
      campaign.delivery = await deliveryStats(Recipient, campaign._id);
      for (const r of recipients) r.delivery = deliveryLabel(r) || null;
    }
    // Email: what happened after delivery (bounced later, reported spam, unsubscribed). Empty for WhatsApp.
    const after = await Recipient.aggregate([{ $match: { campaignId: campaign._id, feedback: { $ne: null } } }, { $group: { _id: '$feedback', n: { $sum: 1 } } }]);
    campaign.feedback = Object.fromEntries(after.map((r) => [r._id, r.n]));
    const next = await Recipient.findOne({ campaignId: campaign._id, status: 'pending', scheduledFor: { $ne: null } }).sort({ scheduledFor: 1 }).select('scheduledFor').lean();
    campaign.nextSendAt = campaign.status === 'running' && next ? next.scheduledFor : null; // when the next message goes out
    if (['completed', 'cancelled'].includes(campaign.status)) campaign.resendable = await resendableCounts(Recipient, campaign._id, channel.name); // who could get it again
    if (campaign.subjectB) campaign.variants = await variantResults(Recipient, campaign._id); // A/B test: how each subject line did
    // Replies: how many people wrote back, and (for A/B) which subject line they were answering.
    const replies = await channel.Reply.aggregate([{ $match: { userId: campaign.userId, campaignId: campaign._id } }, { $group: { _id: { v: '$variant', o: '$optOut' }, n: { $sum: 1 }, people: { $addToSet: '$recipientId' } } }]);
    campaign.replies = { total: 0, optOuts: 0, people: 0 };
    const peopleSeen = new Set();
    for (const r of replies) {
      campaign.replies.total += r.n;
      if (r._id.o) campaign.replies.optOuts += r.n;
      r.people.forEach((p) => peopleSeen.add(String(p)));
      if (campaign.variants && campaign.variants[r._id.v]) campaign.variants[r._id.v].replies = (campaign.variants[r._id.v].replies || 0) + r.n;
    }
    campaign.replies.people = peopleSeen.size; // people who wrote at least once
    res.json({ campaign, recipients });
  });

  // The whole campaign as a spreadsheet: one row per person (not only the first 1000 the page shows).
  router.get('/:id/report.csv', async (req, res) => {
    const campaign = await Campaign.findOne({ _id: req.params.id, userId: req.userId }).lean();
    if (!campaign) throw bad('Campaign not found', 404);
    const isEmail = channel.name === 'email';
    const label = { sent: 'sent', failed: 'failed', skipped: 'skipped', pending: 'waiting', sending: 'sending' };
    const head = ['Name', contactField === 'phone' ? 'Phone' : 'Email', 'Status', 'Detail', 'Sent at', ...(isEmail ? [] : ['Delivery', 'Delivered at', 'Read at']), ...(isEmail ? ['After delivery'] : []), ...(campaign.subjectB ? ['Subject version'] : [])];

    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeDownloadName(campaign.name)}-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.write('\uFEFF' + csvLine(head)); // the mark lets Excel read names in any language correctly
    const cursor = Recipient.find({ campaignId: campaign._id }).sort({ createdAt: 1, _id: 1 }).select(`name ${contactField} status error ambiguous sentAt feedback variant${isEmail ? '' : ' waMessageId deliveredAt readAt'}`).lean().cursor();
    try {
      for await (const r of cursor) {
        const detail = r.error || (r.ambiguous ? 'may have been delivered' : '');
        const ok = res.write(csvLine([r.name, r[contactField], label[r.status] || r.status, detail, r.sentAt, ...(isEmail ? [] : [deliveryLabel(r), r.deliveredAt, r.readAt]), ...(isEmail ? [r.feedback] : []), ...(campaign.subjectB ? [r.variant] : [])]));
        if (!ok) await new Promise((resolve) => res.once('drain', resolve)); // do not pile up memory for a slow download
      }
      res.end();
    } catch (err) {
      res.destroy(err); // the file is cut short rather than looking complete
    }
  });

  router.patch('/:id/schedule', async (req, res) => {
    const change = readSchedule(req.body, { maxDays: config.maxScheduleDays });
    if (change.startAt === undefined && change.sendWindow === undefined) throw bad('Send a start time or a send window to change.');
    res.json({ campaign: await engine.updateSchedule(req.userId, req.params.id, change) });
  });

  router.post('/:id/pause', async (req, res) => res.json({ campaign: await engine.pause(req.userId, req.params.id) }));
  router.post('/:id/resume', async (req, res) => {
    await channel.requireReady(req.userId);
    res.json({ campaign: await engine.resume(req.userId, req.params.id) });
  });
  router.post('/:id/cancel', async (req, res) => res.json({ campaign: await engine.cancel(req.userId, req.params.id) }));
  router.post('/:id/retry', async (req, res) => {
    await channel.requireReady(req.userId);
    const includeAmbiguous = req.body?.includeAmbiguous === true;
    res.json({ campaign: await engine.retryFailed(req.userId, req.params.id, { includeAmbiguous }) });
  });

  // Send a finished campaign again, as a NEW campaign, to the people it did not reach.
  // Body: who = "failed" | "unsent" | "both" (default "both"), includeMaybeDelivered (true/false), name (optional),
  // and the usual schedule fields (startAt, windowStart, ...). The message and attachments are copied from the original.
  router.post('/:id/resend', submitOnce(async (req, res) => {
    const source = await Campaign.findOne({ _id: req.params.id, userId: req.userId }).lean();
    if (!source) throw bad('Campaign not found', 404);
    if (!['completed', 'cancelled'].includes(source.status)) {
      throw bad('Send again is for finished campaigns. While this one is running, use "Retry failed" instead.', 409);
    }

    const who = req.body?.who ?? 'both';
    if (!['failed', 'unsent', 'both', 'none'].includes(who)) throw bad('Choose who to send to: failed, unsent or both.');
    const filters = resendFilters(channel.name);
    // "none" = only the people picked with includeUndelivered (WhatsApp: the phone never confirmed the message).
    const withFailed = who === 'failed' || who === 'both';
    const groups = [
      ...(withFailed ? ['failed'] : []),
      ...(who === 'unsent' || who === 'both' ? ['unsent'] : []),
      ...(isTrue(req.body?.includeMaybeDelivered) && withFailed ? ['maybe'] : []),
      ...(isTrue(req.body?.includeUndelivered) && filters.undelivered ? ['undelivered'] : []),
    ];
    if (!groups.length) throw bad('Choose who to send to.');
    const when = readSchedule(req.body ?? {}, { maxDays: config.maxScheduleDays });

    await assertVerified(req.userId);
    await assertAcceptedTerms(req.userId);
    await channel.requireReady(req.userId);

    const rows = await Recipient.find({ campaignId: source._id, $or: groups.map((g) => filters[g]) })
      .sort({ createdAt: 1, _id: 1 })
      .select(`name ${contactField} fields listContactId listVersion status sentAt ambiguous`)
      .lean();
    if (!rows.length) throw bad('There is nobody to send to again. Everyone either received it or cannot be messaged.');
    const contacts = rows;

    // People may have unsubscribed since the first round.
    const { allowed, skipped } = await channel.filterOptOuts(req.userId, contacts);
    if (!allowed.length) throw bad('Everyone left has opted out since, so there is nobody to send to.');

    const fields = channel.contentOf(source);
    fields.submissionId = req.body?.submissionId || undefined;
    fields.submissionFingerprint = req.submissionFingerprint;
    if (typeof req.body?.name === 'string' && req.body.name.trim()) fields.name = req.body.name.trim().slice(0, 100);
    else fields.name = `${source.name} (again)`.slice(0, 100);
    const { limits: own } = await resolveLimits(req.userId);
    try {
      fields.attachments = await resolveForCampaign(req.userId, (source.attachments || []).map((a) => String(a.attachmentId)), channel.name, own);
    } catch (err) {
      if (err.status === 404) throw bad('A file attached to the original campaign was deleted. Start a new campaign and attach it again.', 409);
      throw err;
    }

    const problems = checkTemplate(channel.templateTexts(fields), columnsOf(allowed));
    if (problems.length) throw bad(problems.join(' '));

    let rollback;
    if (source.listClaim) {
      fields.listClaim = new mongoose.Types.ObjectId();
      rollback = await reserveAgain({ userId: req.userId, rows: allowed, contactField,
        claim: fields.listClaim, previousClaim: source.listClaim, createdAt: source.createdAt });
      for (const row of allowed) if (row.status === 'sent' && row.listVersion != null) row.listVersion++;
    }
    let campaign;
    try {
      campaign = await engine.createCampaign({ userId: req.userId, fields, contacts: allowed, startAt: when.startAt ?? null, sendWindow: when.sendWindow ?? null });
    } catch (err) {
      await rollback?.();
      throw err;
    }
    await markUsed(fields.attachments).catch(() => {});
    res.status(201).json({ campaign: publicCampaign(campaign), summary: { queued: allowed.length, optedOutSkipped: skipped, from: { id: source._id, name: source.name } } });
  }));

  return router;
}
