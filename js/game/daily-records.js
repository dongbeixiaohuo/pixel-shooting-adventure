import { DAILY_RULE_VERSION, normalizeDailyChallenge } from './daily-challenge.js';

export const DAILY_RECORDS_KEY = `prism-era-daily-records-${DAILY_RULE_VERSION}`;

const SCHEMA_VERSION = 1;
const MAX_TEXT_LENGTH = 1024 * 1024;

function isStorage(storage) {
  return !!storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function';
}

function cloneRecord(record) {
  return {
    day: record.day,
    ruleVersion: record.ruleVersion,
    bestScore: record.bestScore,
    completed: record.completed
  };
}

function validRecord(record, now) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  if (Object.keys(record).length !== 4 || Object.keys(record).some((key) => !['day', 'ruleVersion', 'bestScore', 'completed'].includes(key))) return null;
  const challenge = normalizeDailyChallenge({ day: record.day, ruleVersion: record.ruleVersion }, now);
  if (!challenge || !Number.isSafeInteger(record.bestScore) || record.bestScore < 0 || typeof record.completed !== 'boolean') return null;
  return { ...challenge, bestScore: record.bestScore, completed: record.completed };
}

function validDocument(value, now) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).length !== 2 || Object.keys(value).some((key) => !['version', 'records'].includes(key))
    || value.version !== SCHEMA_VERSION || !Array.isArray(value.records)) return null;
  const records = [];
  const keys = new Set();
  for (const item of value.records) {
    const record = validRecord(item, now);
    if (!record || keys.has(`${record.day}|${record.ruleVersion}`)) return null;
    keys.add(`${record.day}|${record.ruleVersion}`);
    records.push(record);
  }
  return records;
}

function sortRecords(records) {
  return records.sort((left, right) => right.day.localeCompare(left.day) || right.ruleVersion.localeCompare(left.ruleVersion));
}

function cloneState(records, readable) {
  return { records: records.map(cloneRecord), readable };
}

function localRecords(state, now) {
  if (!state || typeof state !== 'object' || !Array.isArray(state.records)) return [];
  const document = validDocument({ version: SCHEMA_VERSION, records: state.records }, now);
  return document || [];
}

function mergeRecords(...groups) {
  const merged = new Map();
  for (const group of groups) {
    for (const record of group) {
      const key = `${record.day}|${record.ruleVersion}`;
      const previous = merged.get(key);
      merged.set(key, previous ? {
        ...record,
        bestScore: Math.max(previous.bestScore, record.bestScore),
        completed: previous.completed || record.completed
      } : cloneRecord(record));
    }
  }
  return sortRecords([...merged.values()]);
}

function read(storage, now) {
  if (!isStorage(storage)) return { records: [], readable: false };
  try {
    const text = storage.getItem(DAILY_RECORDS_KEY);
    if (text === null) return { records: [], readable: true };
    if (typeof text !== 'string' || text.length > MAX_TEXT_LENGTH) return { records: [], readable: false };
    const records = validDocument(JSON.parse(text), now);
    return records ? { records: sortRecords(records), readable: true } : { records: [], readable: false };
  } catch {
    return { records: [], readable: false };
  }
}

export function loadDailyRecords(storage, now = Date.now()) {
  const loaded = read(storage, now);
  return cloneState(loaded.records, loaded.readable);
}

export function getDailyRecord(state, challenge) {
  const normalized = normalizeDailyChallenge(challenge);
  if (!normalized) return null;
  const record = localRecords(state, Date.now()).find((item) => item.day === normalized.day && item.ruleVersion === normalized.ruleVersion);
  return record ? cloneRecord(record) : null;
}

export function saveDailyResult(storage, state, challenge, result, now = Date.now()) {
  const normalized = normalizeDailyChallenge(challenge, now);
  if (!normalized || !result || typeof result !== 'object' || Array.isArray(result)
    || !Number.isSafeInteger(result.score) || result.score < 0 || typeof result.completed !== 'boolean') {
    return {
      state: cloneState(localRecords(state, now), state?.readable === true),
      best: null,
      saved: false,
      newBest: false
    };
  }

  const local = localRecords(state, now);
  const disk = read(storage, now);
  const before = mergeRecords(local, disk.records).find((record) => record.day === normalized.day && record.ruleVersion === normalized.ruleVersion) || null;
  const candidate = { ...normalized, bestScore: result.score, completed: result.completed };
  const records = mergeRecords(local, disk.records, [candidate]);
  const best = records.find((record) => record.day === normalized.day && record.ruleVersion === normalized.ruleVersion);
  const nextState = cloneState(records, disk.readable);
  const newBest = !before || best.bestScore > before.bestScore;

  if (!disk.readable) return { state: nextState, best: cloneRecord(best), saved: false, newBest };
  const text = JSON.stringify({ version: SCHEMA_VERSION, records });
  if (text.length > MAX_TEXT_LENGTH) return { state: nextState, best: cloneRecord(best), saved: false, newBest };
  try {
    storage.setItem(DAILY_RECORDS_KEY, text);
    return { state: nextState, best: cloneRecord(best), saved: true, newBest };
  } catch {
    return { state: nextState, best: cloneRecord(best), saved: false, newBest };
  }
}
