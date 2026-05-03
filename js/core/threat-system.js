import { clamp, roundTo } from './math.js';

const RANK_WEIGHTS = {
  basic: 0.35,
  elite: 1.1,
  support: 0.75,
  hazard: 0.9,
  boss: 2.4
};

export function calculateThreat(snapshot) {
  const level = snapshot.level ?? 1;
  const enemies = snapshot.enemies ?? [];
  const projectiles = snapshot.projectiles ?? [];
  const boss = snapshot.boss ?? null;
  const timePressure = snapshot.timePressure ?? 0;

  const enemyScore = enemies.reduce((total, enemy) => {
    return total + (RANK_WEIGHTS[enemy.rank] ?? RANK_WEIGHTS.basic);
  }, 0);

  const projectileScore = Math.min(projectiles.length, 40) * 0.06;
  const bossScore = boss ? RANK_WEIGHTS.boss + (boss.phase ?? 1) * 0.35 : 0;
  const levelScore = Math.min(level, 40) * 0.08;
  const pressureScore = timePressure * 0.65;

  const score = roundTo(clamp(enemyScore + projectileScore + bossScore + levelScore + pressureScore, 0, 10), 2);

  return {
    score,
    label: getThreatLabel(score),
    modifiers: {
      playerSpeedMultiplier: roundTo(1 + score * 0.025, 3),
      playerCooldownMultiplier: roundTo(clamp(1 - score * 0.025, 0.72, 1), 3),
      enemyAggression: roundTo(1 + score * 0.08, 3),
      specialAbilityChance: roundTo(clamp(0.02 + score * 0.012, 0.02, 0.16), 3)
    },
    visuals: {
      shake: roundTo(score >= 4 ? (score - 3) * 0.6 : 0, 2),
      dangerAlpha: roundTo(clamp(score / 12, 0, 0.82), 2),
      pulseRate: roundTo(0.8 + score * 0.12, 2)
    }
  };
}

function getThreatLabel(score) {
  if (score >= 8.5) return '致命威胁';
  if (score >= 6.5) return '高威胁';
  if (score >= 4) return '中威胁';
  if (score >= 1.5) return '低威胁';
  return '安全';
}
