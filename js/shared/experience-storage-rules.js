import { normalizeExperienceBatch } from './experience-metrics.js';

export const EXPERIENCE_CAPACITY = 50000;
export const EXPERIENCE_PARTICIPANT_LIMIT = 500;
export function experienceError(statusCode, message) { return Object.assign(new Error(message), { statusCode }); }
export function canonicalExperience(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalExperience).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonicalExperience(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
export function experienceRows(payload, now) {
  const batch = normalizeExperienceBatch(payload, { now });
  return batch.events.map(event => ({ participantId: batch.participantId, event }));
}
export function experienceWindow(now) {
  const dayStart = Date.parse(new Date(now).toISOString().slice(0, 10));
  return { dayStart, firstDay: new Date(dayStart - 29 * 86400000).toISOString().slice(0, 10) };
}

// Network addresses only live in this bounded, minute-long ingress guard.
// They are never written to event storage or included in analysis output.
export function createExperienceIngressLimiter(now = Date.now) {
  const buckets = new Map();
  return (address) => {
    const time = now();
    for (const [key, value] of buckets) if (value.until <= time) buckets.delete(key);
    const key = String(address).slice(0, 64);
    let bucket = buckets.get(key);
    if (!bucket) {
      if (buckets.size >= 512) return false;
      bucket = { until: time + 60000, count: 0 };
      buckets.set(key, bucket);
    }
    return ++bucket.count <= 60;
  };
}
