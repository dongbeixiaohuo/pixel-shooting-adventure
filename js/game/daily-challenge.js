// Bump this version whenever challenge combat, starting stats or scoring changes.
// Old, unsupported links must be rejected, never relabelled with current rules.
export const DAILY_RULE_VERSION = 'daily-v1';

export function getChallengeDay(now = Date.now()) {
  const time = now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(time)) return null;
  const date = new Date(time + 8 * 60 * 60 * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}

export function normalizeDailyChallenge(input, now = Date.now()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  if (Object.keys(input).some((key) => !['day', 'ruleVersion'].includes(key))) return null;
  if (input.ruleVersion !== DAILY_RULE_VERSION || !/^\d{4}-\d{2}-\d{2}$/.test(input.day)) return null;
  const date = new Date(`${input.day}T00:00:00.000Z`);
  const today = getChallengeDay(now);
  if (!today || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== input.day
      || input.day < '2026-01-01' || input.day > today) return null;
  return Object.freeze({ day: input.day, ruleVersion: input.ruleVersion });
}

export function createChallengeRandom(challenge, stage, pack) {
  // This is reproducible encounter variation, not a security or anti-cheat token.
  let state = 2166136261;
  for (const char of `${challenge.ruleVersion}|${challenge.day}|${stage}|${pack}`) {
    state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0;
  }
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function readWebUrl(value) {
  try {
    if (typeof value !== 'string' || value.length > 4096) return null;
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch { return null; }
}

export function getDailyChallengeEntry(address, now = Date.now()) {
  const url = readWebUrl(address);
  const invalid = { status: 'invalid', fromLink: true, challenge: null, message: '挑战链接无效或日期尚未到来。你仍可以开始普通短局。' };
  if (!url) return invalid;
  const params = url.searchParams;
  const fromLink = params.has('daily') || params.has('rules');
  if (fromLink && (params.getAll('daily').length !== 1 || params.getAll('rules').length !== 1)) return invalid;
  const ruleVersion = fromLink ? params.get('rules') : DAILY_RULE_VERSION;
  if (ruleVersion !== DAILY_RULE_VERSION) {
    return { status: 'unsupported', fromLink: true, challenge: null, message: '这个链接的规则版本暂不支持，不能保证同一局。你仍可以开始普通短局。' };
  }
  const challenge = normalizeDailyChallenge({ day: fromLink ? params.get('daily') : getChallengeDay(now), ruleVersion }, now);
  return challenge ? { status: 'ready', fromLink, challenge, message: '' } : invalid;
}

export function createDailyChallengeUrl(input, address) {
  const challenge = normalizeDailyChallenge(input);
  const url = readWebUrl(address);
  if (!challenge || !url) return null;
  url.search = '';
  url.hash = '';
  url.searchParams.set('daily', challenge.day);
  url.searchParams.set('rules', challenge.ruleVersion);
  return url.href;
}

export async function copyDailyChallengeLink(challenge, address, clipboard = globalThis.navigator?.clipboard) {
  const url = createDailyChallengeUrl(challenge, address);
  if (!url) return null;
  try {
    if (typeof clipboard?.writeText !== 'function') return { url, copied: false };
    await clipboard.writeText(url);
    return { url, copied: true };
  } catch { return { url, copied: false }; }
}

export function createDailyChallengeActions({ game, ui, getAddress = () => globalThis.location.href,
  getNow = () => Date.now(), clipboard = globalThis.navigator?.clipboard }) {
  let entry = null;
  const refresh = () => {
    entry = getDailyChallengeEntry(getAddress(), getNow());
    entry.best = entry.challenge ? game.getDailyBest(entry.challenge) : null;
    ui.updateDailyChallenge(entry);
    return entry;
  };
  return {
    refresh,
    start: (name) => {
      const current = refresh();
      if (current.status !== 'ready') return false;
      return game.start('quick', name, { dailyChallenge: current.challenge });
    },
    share: (fromResult = false) => {
      const challenge = fromResult ? (game.state === 'gameover' ? game.quickRun?.challenge : null) : entry?.challenge;
      return challenge ? copyDailyChallengeLink(challenge, getAddress(), clipboard) : null;
    }
  };
}
