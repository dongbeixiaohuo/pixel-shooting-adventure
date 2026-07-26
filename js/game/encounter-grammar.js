import {
  getBossEcosystemForLevel,
  getEcosystemStage
} from './boss-ecosystem-data.js';
import { getBossSpecForLevel } from './narrative-data.js';

export const ENEMY_ROLES = Object.freeze({
  charger: 'force_movement',
  speedster: 'force_movement',
  dodger: 'force_movement',
  sniper: 'punish_blind_movement',
  tank: 'priority_target',
  support: 'priority_target',
  shield_guard: 'priority_target',
  splitter: 'priority_target',
  time_warper: 'disrupt_timing',
  hazard: 'disrupt_timing'
});

export function getEncounterRecipe(level) {
  const ecosystem = getBossEcosystemForLevel(level);
  const stage = getEcosystemStage(level);
  const types = ecosystem.stagePatterns[stage - 1];

  return {
    id: `${ecosystem.id}_${stage === 5 ? 'boss' : `stage_${stage}`}`,
    summary: getStageSummary(ecosystem, stage),
    types,
    stage,
    ecosystemId: ecosystem.id,
    bossLevel: ecosystem.bossLevel,
    environmentRule: ecosystem.mechanic
  };
}

export function buildEnemyTypePlan({ level, mode, count }) {
  const ecosystem = getBossEcosystemForLevel(level);
  const recipe = getEncounterRecipe(level);
  const survivalExtra = mode === 'survival'
    ? ecosystem.minions.map((minion) => minion.id)
    : [];
  const pattern = [...recipe.types, ...survivalExtra];
  const types = [];

  while (types.length < count) {
    types.push(...pattern);
  }

  return types.slice(0, count);
}

export function getBossSpec(level, theme) {
  return getBossSpecForLevel(level, theme);
}

export function getEnemyRole(type) {
  return ENEMY_ROLES[type] ?? 'force_movement';
}

function getStageSummary(ecosystem, stage) {
  const [assault, control, support] = ecosystem.minions;
  return [
    `${ecosystem.name}先遣出现：${assault.name}${assault.lesson}。`,
    `${control.name}加入战线，与${assault.name}形成第一次机制组合。`,
    `${support.name}补齐生态职责，三种单位开始协同。`,
    `${ecosystem.name}完成 Boss 战预演：${ecosystem.thesis}`,
    `${ecosystem.name}全部归阵，Boss 将接管此前四关学到的机制。`
  ][stage - 1];
}
