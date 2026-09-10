import { normalizeCampaignCheckpoint } from './campaign-checkpoint.js';

export const CAMPAIGN_SAVE_KEY = 'prism-era-campaign-checkpoint-v1';

export function readCampaignSave(storage) {
  try {
    const raw = storage.getItem(CAMPAIGN_SAVE_KEY);
    if (raw === null || raw === 'null') return { raw, checkpoint: null, status: 'empty', error: null };
    const checkpoint = normalizeCampaignCheckpoint(raw);
    return { raw, checkpoint, status: checkpoint ? 'ready' : 'invalid', error: null };
  } catch {
    return { raw: null, checkpoint: null, status: 'unavailable', error: 'read' };
  }
}

export function writeCampaignSave(storage, point, expectedRaw) {
  const previous = readCampaignSave(storage);
  if (previous.error) return previous;
  // Protect sequential stale-tab writes. localStorage is not a cross-tab transaction.
  if (previous.raw !== expectedRaw) return { ...previous, error: 'conflict' };
  const checkpoint = point === null ? null : normalizeCampaignCheckpoint(point);
  if (checkpoint?.testOnly) return { ...previous, error: 'test-checkpoint' };
  if (point !== null && !checkpoint) return { ...previous, error: 'invalid-checkpoint' };
  const raw = JSON.stringify(checkpoint);
  try {
    storage.setItem(CAMPAIGN_SAVE_KEY, raw);
    if (storage.getItem(CAMPAIGN_SAVE_KEY) !== raw) return { ...readCampaignSave(storage), error: 'write' };
    return { raw, checkpoint, status: checkpoint ? 'ready' : 'empty', error: null };
  } catch {
    return { ...previous, error: 'write' };
  }
}
