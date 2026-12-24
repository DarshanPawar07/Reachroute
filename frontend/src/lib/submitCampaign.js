import { api } from '../api.js';

const digest = async bytes => {
  const result = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, '0')).join('');
};

// Store only a request digest and a random ID, never message text or contact data.
// Re-selecting the same upload after a reload must not depend on its modification time.
export async function submitCampaign(path, data) {
  const form = data instanceof FormData;
  const fields = [];
  for (const [key, value] of form ? data.entries() : Object.entries(data)) {
    fields.push([key, value instanceof File ? [value.name, await digest(await value.arrayBuffer())] : value]);
  }
  fields.sort(([a], [b]) => a.localeCompare(b));
  const scope = [localStorage.getItem('email'), path, fields];
  const key = 'campaign.pending.' + await digest(new TextEncoder().encode(JSON.stringify(scope)));
  let submissionId;
  try {
    submissionId = sessionStorage.getItem(key) || crypto.randomUUID();
    sessionStorage.setItem(key, submissionId);
  } catch {
    throw new Error('Cannot save a retry ID in this tab. Enable browser storage before submitting.');
  }

  if (form) data.set('submissionId', submissionId);
  const payload = form ? { form: data } : { body: { ...data, submissionId } };
  const response = await api(path, { method: 'POST', ...payload });
  if (!response?.campaign?._id) throw new Error('Could not confirm the campaign. Retry in this tab with the same details.');
  try {
    if (sessionStorage.getItem(key) === submissionId) sessionStorage.removeItem(key);
  } catch {
    // The server already accepted the request. Keep showing its result.
  }
  return response;
}
