export const LEADERBOARD_LIMIT = 10;
export const RUN_TICKET_TTL_MS = 8 * 60 * 60 * 1000;
export const SCORE_ARCHIVE_LIMIT = 500;
export const TICKET_RATE_WINDOW_MS = 60 * 60 * 1000;
export const DEVICE_TICKET_LIMIT = 20;
export const IP_TICKET_LIMIT = 60;
export const RANKING_RULE_VERSION = 'ranked-v2';
export const LEGACY_RULE_VERSION = 'legacy-v1';

export function normalizeLeaderboardSelection({ mode = 'normal', ruleVersion = RANKING_RULE_VERSION } = {}) {
  if (!['normal', 'survival'].includes(mode) || ![RANKING_RULE_VERSION, LEGACY_RULE_VERSION].includes(ruleVersion)) {
    throw createRuleError(400, '排行榜模式或规则版本无效。');
  }
  return { mode, ruleVersion };
}

export function matchesLeaderboardSelection(entry, selection) {
  return (entry.mode ?? 'normal') === selection.mode
    && (entry.ruleVersion ?? LEGACY_RULE_VERSION) === selection.ruleVersion;
}

export function trimLeaderboardArchive(entries, limit = SCORE_ARCHIVE_LIMIT) {
  const counts = new Map();
  return [...entries].sort((left, right) => right.score - left.score || left.createdAt - right.createdAt).filter((entry) => {
    const key = `${entry.mode ?? 'normal'}:${entry.ruleVersion ?? LEGACY_RULE_VERSION}`;
    const count = counts.get(key) ?? 0;
    counts.set(key, count + 1);
    return count < limit;
  });
}

const WEEKLY_RULES = Object.freeze([
  Object.freeze({
    key: 'combo',
    title: '连击猎场',
    summary: '本周榜分 = 本局分数 + 最大连击 x40。',
    rankScore(entry) {
      return entry.score + entry.maxCombo * 40;
    }
  }),
  Object.freeze({
    key: 'dodge',
    title: '逆时闪避',
    summary: '本周榜分 = 本局分数 + 完美闪避 x250。',
    rankScore(entry) {
      return entry.score + entry.perfectDodges * 250;
    }
  }),
  Object.freeze({
    key: 'depth',
    title: '深层推进',
    summary: '本周榜分 = 本局分数 + 到达等级 x200。',
    rankScore(entry) {
      return entry.score + entry.level * 200;
    }
  })
]);

export function getWeeklyChallenge(now = Date.now()) {
  const current = new Date(Number(now) || 0);
  const day = current.getUTCDay() || 7;
  const monday = Date.UTC(
    current.getUTCFullYear(),
    current.getUTCMonth(),
    current.getUTCDate() - day + 1
  );
  const start = new Date(monday);
  const date = start.toISOString().slice(0, 10);
  const weekIndex = Math.floor(monday / (7 * 24 * 60 * 60 * 1000));
  const rule = WEEKLY_RULES[((weekIndex % WEEKLY_RULES.length) + WEEKLY_RULES.length) % WEEKLY_RULES.length];
  return {
    id: `WEEKLY-${date}`,
    title: rule.title,
    summary: rule.summary,
    scoring: rule.key,
    startsAt: monday,
    endsAt: monday + 7 * 24 * 60 * 60 * 1000
  };
}

export function createRunTicket(payload, options = {}) {
  const now = normalizeTimestamp(options.now ?? Date.now());
  if (payload?.ruleVersion !== RANKING_RULE_VERSION) {
    throw createRuleError(400, '请刷新页面后使用当前规则开始新的排名赛程。');
  }
  if (!['normal', 'survival'].includes(payload?.mode)) throw createRuleError(400, '排名赛程模式无效。');
  const { mode, ruleVersion } = normalizeLeaderboardSelection(payload);
  const challenge = getWeeklyChallenge(now);
  const runId = options.runId ?? globalThis.crypto?.randomUUID?.();
  if (!runId) throw createRuleError(500, '无法生成赛程票据。');
  return {
    runId,
    mode,
    ruleVersion,
    deviceId: sanitizeText(payload?.deviceId, 80, 'anonymous-device'),
    challengeId: challenge.id,
    issuedAt: now,
    expiresAt: now + RUN_TICKET_TTL_MS,
    usedAt: null
  };
}

export function normalizeLeaderboardSubmission(payload, ticket, now = Date.now()) {
  if (!ticket || ticket.usedAt != null) {
    throw createRuleError(409, '赛程票据不存在或已经结算。');
  }

  const submittedAt = normalizeTimestamp(now);
  if (ticket.expiresAt < submittedAt) {
    throw createRuleError(410, '赛程票据已经过期。');
  }
  if (payload?.runId !== ticket.runId || payload?.challengeId !== ticket.challengeId) {
    throw createRuleError(409, '赛程票据与本局记录不匹配。');
  }

  const mode = payload?.mode;
  const ruleVersion = ticket.ruleVersion ?? LEGACY_RULE_VERSION;
  if (![RANKING_RULE_VERSION, LEGACY_RULE_VERSION].includes(ruleVersion)) {
    throw createRuleError(409, '该赛程使用了当前服务不支持的规则版本。');
  }
  if (mode !== ticket.mode || (payload?.ruleVersion ?? LEGACY_RULE_VERSION) !== ruleVersion) {
    throw createRuleError(409, '游戏模式与赛程票据不匹配。');
  }

  const score = clampInteger(payload?.score, 0, 10_000_000, '成绩数值无效。');
  const level = clampInteger(payload?.level, 1, 999, '关卡数值无效。');
  const maxCombo = clampInteger(payload?.maxCombo, 0, 100_000, '连击数值无效。');
  const perfectDodges = clampInteger(payload?.perfectDodges, 0, 100_000, '闪避数值无效。');
  const durationMs = submittedAt - ticket.issuedAt;
  const minimumDurationMs = Math.max(3_000, level * 1_000);
  if (durationMs < minimumDurationMs) {
    throw createRuleError(422, '本局用时低于可验证下限。');
  }

  const maximumPlausibleScore = 5_000 + level * 7_500 + durationMs * 2;
  if (score > maximumPlausibleScore) {
    throw createRuleError(422, '本局分数超过可验证上限。');
  }

  // Coarse anomaly guards, not authoritative replay validation. Every kill awards
  // at least 20 points; a failed trial can remove 10%. Leave room for bursts and
  // legacy clients, and allow a full hostile volley in addition to the rate budget.
  const elapsedSeconds = durationMs / 1000;
  const comboLimit = Math.min(32 + Math.floor(score / 18), 32 + Math.floor(elapsedSeconds * 32));
  const dodgeLimit = 160 + Math.floor(elapsedSeconds * 48);
  if (maxCombo > comboLimit) {
    throw createRuleError(422, '本局连击数与分数或用时不符。');
  }
  if (perfectDodges > dodgeLimit) {
    throw createRuleError(422, '本局闪避数超过用时对应的上限。');
  }

  const challenge = getWeeklyChallenge(ticket.issuedAt);
  const base = {
    runId: ticket.runId,
    challengeId: ticket.challengeId,
    name: sanitizeText(payload?.name, 16, '匿名猎手'),
    build: sanitizeText(payload?.build, 160, '未记录构筑'),
    score,
    level,
    mode,
    ruleVersion,
    maxCombo,
    perfectDodges,
    outcome: sanitizeOutcome(payload?.outcome),
    durationMs,
    createdAt: submittedAt
  };
  return {
    ...base,
    rankScore: calculateWeeklyRankScore(base, challenge),
    buildCode: createBuildCode(base)
  };
}

export function calculateWeeklyRankScore(entry, challenge = getWeeklyChallenge(entry.createdAt)) {
  const rule = WEEKLY_RULES.find((candidate) => candidate.key === challenge.scoring) ?? WEEKLY_RULES[0];
  return Math.max(0, Math.round(rule.rankScore(entry)));
}

// A used ticket is a read-only receipt, never permission to write a second score.
// Re-normalize at the original acceptance time so retries cannot inflate duration.
export function getSubmissionReceipt(payload, ticket, now = Date.now()) {
  if (!ticket || ticket.usedAt == null) return null;
  if (ticket.expiresAt < now) throw createRuleError(410, '赛程票据已经过期。');
  if (!ticket.receipt) throw createRuleError(409, '赛程票据已经结算，无法补写。');
  const receipt = { ...ticket.receipt, ruleVersion: ticket.receipt.ruleVersion ?? LEGACY_RULE_VERSION };
  let normalized;
  try {
    normalized = normalizeLeaderboardSubmission(payload, { ...ticket, usedAt: null }, receipt.createdAt);
  } catch {
    throw createRuleError(409, '重试记录与已结算成绩不一致。');
  }
  if (!receipt.id || !Object.keys(normalized).every((key) => normalized[key] === receipt[key])) {
    throw createRuleError(409, '重试记录与已结算成绩不一致。');
  }
  return { ...receipt };
}

export function createBuildCode(entry) {
  const source = [
    entry.name,
    entry.score,
    entry.level,
    entry.mode,
    entry.maxCombo,
    entry.perfectDodges,
    entry.build
  ].join('|');
  let hash = 0x811c9dc5;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `PRISM-${(hash >>> 0).toString(16).padStart(8, '0').toUpperCase()}`;
}

export function sortLeaderboardEntries(entries, board, challengeId, selection = {}) {
  const partition = normalizeLeaderboardSelection(selection);
  const weekly = board !== 'all_time';
  return entries
    .filter((entry) => matchesLeaderboardSelection(entry, partition))
    .filter((entry) => !weekly || entry.challengeId === challengeId)
    .sort((left, right) => {
      const leftScore = weekly ? left.rankScore : left.score;
      const rightScore = weekly ? right.rankScore : right.score;
      return rightScore - leftScore || left.createdAt - right.createdAt;
    })
    .slice(0, LEADERBOARD_LIMIT)
    .map((entry) => ({ ...entry }));
}

export function sanitizeText(value, maxLength, fallback) {
  const sanitized = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return sanitized.slice(0, maxLength) || fallback;
}

export function createRuleError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function sanitizeOutcome(value) {
  return ['gameover', 'campaign_victory', 'hidden_victory', 'hidden_trial_failed'].includes(value)
    ? value
    : 'gameover';
}

function clampInteger(value, minimum, maximum, message) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw createRuleError(400, message);
  return Math.min(maximum, Math.max(minimum, Math.round(number)));
}

function normalizeTimestamp(value) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) ? Math.max(0, Math.round(timestamp)) : Date.now();
}
