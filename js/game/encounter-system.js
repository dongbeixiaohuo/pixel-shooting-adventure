import { randomBetween } from '../core/math.js';
import { ENEMY_TYPES, THEMES, WORLD } from './world-data.js';
import { buildEnemyTypePlan, getBossSpec, getEncounterRecipe, getEnemyRole } from './encounter-grammar.js';
import { createHostileVisual } from './hostile-visual-system.js';
import { getChapterTheme } from './narrative-data.js';

export function getThemeForLevel(level) {
  return getChapterTheme(level);
}

export function buildEncounter({ level, mode }) {
  const theme = getThemeForLevel(level);
  const recipe = getEncounterRecipe(level);
  const bossLevel = level % 5 === 0;
  const baseCount = mode === 'survival'
    ? Math.min(20, 7 + level * 2)
    : Math.min(20, 5 + Math.floor(level * 1.15));
  const enemyCount = bossLevel ? Math.max(4, Math.floor(baseCount * 0.55)) : baseCount;
  const enemies = [];
  const enemyTypePlan = buildEnemyTypePlan({ level, mode, count: enemyCount });

  for (let index = 0; index < enemyTypePlan.length; index += 1) {
    enemies.push(createEnemy(enemyTypePlan[index], {
      level,
      index,
      theme,
      encounterRule: recipe.environmentRule ?? null
    }));
  }

  const boss = bossLevel ? createBoss({ level, theme, spec: getBossSpec(level, theme) }) : null;

  return {
    theme,
    recipeId: recipe.id,
    environmentRule: recipe.environmentRule ?? 'standard',
    enemies,
    boss,
    message: boss
      ? `${theme.protocol}异常：${boss.name} 出现。${recipe.summary}`
      : `${theme.name}，第 ${level} 关：${recipe.summary}`
  };
}

export function pickEnemyType(level) {
  const pool = ['charger', 'dodger', 'speedster'];
  if (level >= 3) pool.push('sniper');
  if (level >= 5) pool.push('tank');
  if (level >= 7) pool.push('support');
  if (level >= 8) pool.push('shield_guard');
  if (level >= 9) pool.push('hazard');
  if (level >= 10) pool.push('splitter');
  if (level >= 12) pool.push('time_warper');
  return pool[Math.floor(Math.random() * pool.length)];
}

export function createEnemy(typeId, { level, index, theme, encounterRule = null }) {
  const base = ENEMY_TYPES[typeId];
  if (!base) {
    throw new Error(`Unknown enemy type: ${typeId}`);
  }

  const scale = 1
    + Math.min(level, 20) * 0.045
    + Math.max(0, level - 20) * 0.025;
  const size = base.size;
  const rule = getEncounterRuleModifiers(encounterRule);
  const maxHealth = Math.round(base.health * scale * rule.healthMultiplier);
  const laneY = encounterRule === 'gravity_lanes'
    ? 78 + (index % 5) * 102
    : randomBetween(70, WORLD.height - 70);
  const x = randomBetween(WORLD.width + 30, WORLD.width + 300) + index * 12;
  const y = laneY;

  return {
    id: createId(),
    type: typeId,
    name: base.name,
    rank: base.rank,
    role: getEnemyRole(typeId),
    x,
    y,
    width: size,
    height: size,
    health: maxHealth,
    maxHealth,
    speed: base.speed * (1 + level * 0.012) * rule.speedMultiplier,
    damage: base.damage,
    shape: base.shape,
    color: base.color ?? theme.enemyColor,
    outline: base.outline,
    abilities: [...(base.abilities ?? [])],
    shieldActive: base.abilities?.includes('shield') ?? false,
    shieldDamageReduction: base.shieldDamageReduction ?? 0,
    splitChildren: base.splitChildren ?? 0,
    splitGeneration: 0,
    telegraph: null,
    fireCooldownMs: randomBetween(900, 2200) * rule.fireCooldownMultiplier,
    specialCooldownMs: randomBetween(1400, 3600),
    phase: Math.random() * Math.PI * 2,
    facingX: -1,
    visual: createHostileVisual(x, y),
    encounterRule
  };
}

function getEncounterRuleModifiers(ruleId) {
  return {
    heat_lanes: { healthMultiplier: 0.94, speedMultiplier: 1.12, fireCooldownMultiplier: 0.72 },
    echo_tides: { healthMultiplier: 1.08, speedMultiplier: 0.94, fireCooldownMultiplier: 1.08 },
    memory_current: { healthMultiplier: 1.02, speedMultiplier: 1.08, fireCooldownMultiplier: 0.92 },
    gravity_faults: { healthMultiplier: 1.18, speedMultiplier: 0.82, fireCooldownMultiplier: 1.16 },
    gravity_lanes: { healthMultiplier: 1.24, speedMultiplier: 0.76, fireCooldownMultiplier: 1.28 },
    entropy_surge: { healthMultiplier: 0.92, speedMultiplier: 1.28, fireCooldownMultiplier: 0.68 },
    protocol_shift: { healthMultiplier: 1.12, speedMultiplier: 1.02, fireCooldownMultiplier: 0.84 },
    null_pressure: { healthMultiplier: 1.3, speedMultiplier: 1.18, fireCooldownMultiplier: 0.62 }
  }[ruleId] ?? { healthMultiplier: 1, speedMultiplier: 1, fireCooldownMultiplier: 1 };
}

export function createBoss({ level, theme, spec = getBossSpec(level, theme) }) {
  const themeIndex = Math.max(0, THEMES.findIndex((candidate) => candidate.name === theme.name));
  const maxHealth = 180 + level * 34 + themeIndex * 80;
  const x = WORLD.width + 80;
  const y = WORLD.height / 2 - 40;
  return {
    name: spec.name,
    rank: 'boss',
    archetype: spec.archetype,
    visualId: spec.visualId ?? spec.archetype,
    timeRule: spec.timeRule,
    x,
    y,
    width: 72,
    height: 72,
    health: maxHealth,
    maxHealth,
    damage: 22 + level,
    color: spec.color ?? theme.enemyColor,
    phase: 1,
    telegraphs: [],
    fireCooldownMs: 900,
    summonCooldownMs: 4200,
    rotation: 0,
    facingX: -1,
    visual: createHostileVisual(x, y)
  };
}

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `enemy-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
