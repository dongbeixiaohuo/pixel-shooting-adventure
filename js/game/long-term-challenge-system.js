export const RESONANCE_EFFECTIVE_CAP = 10;

export const LONG_TERM_CHALLENGES = Object.freeze([
  challenge('runs-3', '再次校准', '完成 3 局', 'runs', 3, 1),
  challenge('runs-10', '稳定回路', '完成 10 局', 'runs', 10, 2),
  challenge('runs-30', '时间常客', '完成 30 局', 'runs', 30, 4),
  challenge('campaign-1', '世界的下一秒', '完成 1 次普通战役', 'campaignClears', 1, 2),
  challenge('campaign-3', '三次改写', '完成 3 次普通战役', 'campaignClears', 3, 3),
  challenge('rift-1', '镜外坐标', '完成 1 次隐藏试炼', 'hiddenClears', 1, 3),
  challenge('rift-3', '裂隙常驻', '完成 3 次隐藏试炼', 'hiddenClears', 3, 5),
  challenge('survival-20', '压力层二十', '生存模式到达等级 20', 'survivalBestLevel', 20, 2),
  challenge('survival-40', '压力层四十', '生存模式到达等级 40', 'survivalBestLevel', 40, 4),
  challenge('dodges-50', '逆时五十', '累计完成 50 次完美闪避', 'totalPerfectDodges', 50, 2),
  challenge('dodges-200', '弹幕失效者', '累计完成 200 次完美闪避', 'totalPerfectDodges', 200, 4),
  challenge('combo-50', '五十连协议', '单局最大连击达到 50', 'bestCombo', 50, 2),
  challenge('combo-100', '百连时刻', '单局最大连击达到 100', 'bestCombo', 100, 4)
]);

export function createLongTermProgress(source = {}) {
  return {
    runs: normalizeCount(source.runs),
    survivalBestLevel: normalizeCount(source.survivalBestLevel),
    totalPerfectDodges: normalizeCount(source.totalPerfectDodges),
    bestCombo: normalizeCount(source.bestCombo),
    resonanceCores: normalizeCount(source.resonanceCores),
    claimedChallenges: Array.isArray(source.claimedChallenges)
      ? [...new Set(source.claimedChallenges.filter((id) => LONG_TERM_CHALLENGES.some((challenge) => challenge.id === id)))]
      : []
  };
}

export function recordLongTermRun(profile, result = {}) {
  profile.longTerm = createLongTermProgress(profile.longTerm);
  profile.longTerm.runs += 1;
  if (result.mode === 'survival') {
    profile.longTerm.survivalBestLevel = Math.max(
      profile.longTerm.survivalBestLevel,
      normalizeCount(result.level)
    );
  }
  profile.longTerm.totalPerfectDodges += normalizeCount(result.perfectDodges);
  profile.longTerm.bestCombo = Math.max(profile.longTerm.bestCombo, normalizeCount(result.maxCombo));
  return profile.longTerm;
}

export function getLongTermChallengeState(profile) {
  const progress = createLongTermProgress(profile?.longTerm);
  const metrics = {
    runs: progress.runs,
    campaignClears: normalizeCount(profile?.campaign?.completions),
    hiddenClears: normalizeCount(profile?.hiddenTrial?.clears),
    survivalBestLevel: progress.survivalBestLevel,
    totalPerfectDodges: progress.totalPerfectDodges,
    bestCombo: progress.bestCombo
  };
  const claimed = new Set(progress.claimedChallenges);
  const challenges = LONG_TERM_CHALLENGES.map((definition) => {
    const current = metrics[definition.metric] ?? 0;
    const complete = current >= definition.target;
    return {
      ...definition,
      current,
      progress: Math.min(1, current / definition.target),
      complete,
      claimed: claimed.has(definition.id),
      claimable: complete && !claimed.has(definition.id)
    };
  });
  return {
    resonanceCores: progress.resonanceCores,
    completedCount: challenges.filter((entry) => entry.complete).length,
    claimedCount: challenges.filter((entry) => entry.claimed).length,
    totalCount: challenges.length,
    challenges
  };
}

export function claimLongTermChallenge(profile, challengeId) {
  profile.longTerm = createLongTermProgress(profile.longTerm);
  const challenge = getLongTermChallengeState(profile).challenges
    .find((entry) => entry.id === challengeId);
  if (!challenge) return { ok: false, reason: 'unknown' };
  if (challenge.claimed) return { ok: false, reason: 'claimed' };
  if (!challenge.complete) return { ok: false, reason: 'incomplete' };
  profile.longTerm.claimedChallenges.push(challenge.id);
  profile.longTerm.resonanceCores += challenge.reward;
  return { ok: true, challengeId: challenge.id, reward: challenge.reward };
}

export function investResonance(profile, weaponId) {
  profile.longTerm = createLongTermProgress(profile.longTerm);
  profile.resonance ??= {};
  if (!profile.unlockedWeapons?.includes(weaponId)) return { ok: false, reason: 'locked' };
  const state = getResonanceInvestment(profile, weaponId);
  if (state.maxed) return { ok: false, reason: 'maxed' };
  if (!state.canInvest) return { ok: false, reason: 'cores' };
  profile.longTerm.resonanceCores -= state.cost;
  profile.resonance[weaponId] = state.points + 1;
  return {
    ok: true,
    weaponId,
    points: state.points + 1,
    spent: state.cost,
    bonuses: getResonanceBonuses(state.points + 1)
  };
}

export function getResonanceInvestment(profile, weaponId) {
  const points = normalizeCount(profile?.resonance?.[weaponId]);
  const effectivePoints = Math.min(RESONANCE_EFFECTIVE_CAP, points);
  const maxed = effectivePoints >= RESONANCE_EFFECTIVE_CAP;
  const cost = maxed ? 0 : 1 + Math.floor(effectivePoints / 3);
  return {
    points,
    effectivePoints,
    cost,
    canInvest: Boolean(profile?.unlockedWeapons?.includes(weaponId))
      && !maxed
      && normalizeCount(profile?.longTerm?.resonanceCores) >= cost,
    maxed,
    bonuses: getResonanceBonuses(points)
  };
}

export function getResonanceBonuses(points) {
  const effectivePoints = Math.min(RESONANCE_EFFECTIVE_CAP, normalizeCount(points));
  const damagePercent = effectivePoints * 1.5;
  const cooldownPercent = effectivePoints * 0.75;
  const projectileSpeedPercent = effectivePoints * 0.5;
  return {
    effectivePoints,
    damagePercent,
    cooldownPercent,
    projectileSpeedPercent,
    modifiers: {
      damageMultiplier: 1 + damagePercent / 100,
      cooldownMultiplier: 1 - cooldownPercent / 100,
      projectileSpeedMultiplier: 1 + projectileSpeedPercent / 100
    }
  };
}

function challenge(id, name, summary, metric, target, reward) {
  return Object.freeze({ id, name, summary, metric, target, reward });
}

function normalizeCount(value) {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}
