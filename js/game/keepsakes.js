import { normalizeDailyChallenge } from './daily-challenge.js';

export const KEEPSAKES_KEY = 'prism-era-keepsakes-v1';
export const KEEPSAKES = Object.freeze([
  Object.freeze({ id: 'first_clear', title: '时间学徒', symbol: '◇', requirement: '通关 1 次轻松短局' }),
  Object.freeze({ id: 'steady_hunter', title: '从容猎手', symbol: '✦', requirement: '短局累计 3 胜' }),
  Object.freeze({ id: 'daily_wanderer', title: '棱镜旅人', symbol: '☆', requirement: '任意每日挑战首通' })
]);
const IDS = KEEPSAKES.map(item => item.id);
const empty = () => ({ version: 1, unlocked: [], selected: '' });

function read(storage) {
  try {
    if (!storage?.getItem || !storage?.setItem) throw new Error('Storage unavailable');
    const raw = storage.getItem(KEEPSAKES_KEY);
    if (raw === null) return { value: empty(), readable: true };
    if (typeof raw !== 'string' || raw.length > 4096) throw new Error('Invalid save');
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1
      || Object.keys(value).length !== 3 || !Array.isArray(value.unlocked)
      || value.unlocked.some(id => !IDS.includes(id)) || new Set(value.unlocked).size !== value.unlocked.length
      || typeof value.selected !== 'string' || (value.selected !== '' && !value.unlocked.includes(value.selected))) {
      throw new Error('Invalid save');
    }
    return { value: { version: 1, unlocked: IDS.filter(id => value.unlocked.includes(id)), selected: value.selected }, readable: true };
  } catch {
    // Never replace a corrupt or newer document with an empty one.
    return { value: empty(), readable: false };
  }
}

function earned({ quick, daily } = {}) {
  const wins = Number.isSafeInteger(quick?.completions) && quick.completions >= 0 ? quick.completions : 0;
  const dailyWin = Array.isArray(daily?.records) && daily.records.some(record => record?.completed === true
    && Number.isSafeInteger(record.bestScore) && record.bestScore >= 0
    && normalizeDailyChallenge({ day: record.day, ruleVersion: record.ruleVersion }));
  return [wins >= 1 && 'first_clear', wins >= 3 && 'steady_hunter', dailyWin && 'daily_wanderer'].filter(Boolean);
}

// Only menu/result actions call this; no storage reads or writes in the frame loop.
// LocalStorage permits merging sequential tabs, not a transaction across simultaneous writes.
export function updateKeepsakes(storage, previous, progress, selection) {
  const disk = read(storage);
  const before = new Set([...disk.value.unlocked, ...(previous?.unlocked ?? []).filter(id => IDS.includes(id))]);
  const newlyUnlocked = earned(progress).filter(id => !before.has(id));
  const unlocked = IDS.filter(id => before.has(id) || newlyUnlocked.includes(id));
  if (selection !== undefined && selection !== '' && !unlocked.includes(selection)) throw new RangeError('Locked or invalid keepsake');
  const preferred = selection !== undefined ? selection
    : !disk.readable || previous?.saved === false ? previous?.selected : disk.value.selected;
  const selected = unlocked.includes(preferred) ? preferred : '';
  const result = { unlocked, selected, newlyUnlocked, saved: false, error: null };
  if (!disk.readable) return { ...result, error: 'read' };
  const next = JSON.stringify({ version: 1, unlocked, selected });
  try {
    if (next !== JSON.stringify(disk.value)) storage.setItem(KEEPSAKES_KEY, next);
    return { ...result, saved: true };
  } catch {
    return { ...result, error: 'write' };
  }
}

export function getKeepsakesView(state) {
  const items = KEEPSAKES.map(item => ({ ...item, unlocked: state?.unlocked?.includes(item.id) ?? false }));
  return { items, selected: items.find(item => item.unlocked && item.id === state?.selected) ?? null,
    saved: state?.saved === true, error: state?.error ?? null };
}
