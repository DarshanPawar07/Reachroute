import { ListContact } from '../models.js';
import { bad } from '../utils/http.js';

// Compare the delivery history observed when the recipient was selected. Resetting
// the visible "last sent" date never rewinds the underlying delivery counter.
export async function reserveAgain({ userId, rows, contactField, claim, previousClaim, createdAt }) {
  const linked = rows.filter(row => row.listContactId);
  if (!linked.length) return async () => {};
  // A paused or still-running campaign keeps its failed recipients reserved.
  // Restore only reservations actually moved by this attempt if another row conflicts.
  const alreadyHeld = await ListContact.distinct('_id', {
    userId, reservation: previousClaim, _id: { $in: linked.map(row => row.listContactId) },
  });
  const held = new Set(alreadyHeld.map(String));
  const acquired = linked.map(row => row.listContactId).filter(id => !held.has(String(id)));
  const rollback = async () => {
    if (acquired.length) await ListContact.updateMany({ userId, _id: { $in: acquired }, reservation: claim },
      { $unset: { reservation: 1 } });
    if (alreadyHeld.length && String(previousClaim) !== String(claim)) {
      await ListContact.updateMany({ userId, _id: { $in: alreadyHeld }, reservation: claim },
        { $set: { reservation: previousClaim } });
    }
  };
  const ops = linked.map(row => {
    const filter = { _id: row.listContactId, userId, value: row[contactField],
      reservation: held.has(String(row.listContactId)) || row.ambiguous ? previousClaim : null };
    if (row.listVersion != null) {
      const expected = row.listVersion + (row.status === 'sent' ? 1 : 0);
      filter.deliveryVersion = expected || { $in: [0, null] };
    } else {
      // Pre-upgrade rows have only dates. Refuse a new delivery after their original selection.
      filter.$or = [{ lastCampaignAt: null }, { lastCampaignAt: { $lte: row.sentAt || createdAt } }];
    }
    return { updateOne: { filter, update: { $set: { reservation: claim } } } };
  });
  try {
    const result = await ListContact.bulkWrite(ops);
    if (result.matchedCount !== ops.length) throw bad('Some contacts changed, were sent again or are reserved elsewhere. Review the list before retrying.', 409);
    return rollback;
  } catch (err) {
    await rollback();
    throw err;
  }
}
