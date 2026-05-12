import { randomBetween } from '../core/math.js';
import { ENEMY_TYPES, THEMES, WORLD } from './world-data.js';
import { buildEnemyTypePlan, getBossSpec, getEncounterRecipe, getEnemyRole } from './encounter-grammar.js';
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
    enemies.push(createEnemy(enemyTypePlan[index], { level, index, theme }));
  }

  const boss = bossLevel ? createBoss({ level, theme, spec: getBossSpec(level, theme) }) : null;

  return {
    theme,
    recipeId: recipe.id,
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

export function createEnemy(typeId, { level, index, theme }) {
  const base = ENEMY_TYPES[typeId];
  if (!base) {
    throw new Error(`Unknown enemy type: ${typeId}`);
  }

  const scale = 1 + level * 0.08;
  const size = base.size;
  const maxHealth = Math.round(base.health * scale);

  return {
    id: createId(),
    type: typeId,
    name: base.name,
    rank: base.rank,
    role: getEnemyRole(typeId),
    x: randomBetween(WORLD.width + 30, WORLD.width + 300) + index * 12,
    y: randomBetween(70, WORLD.height - 70),
    width: size,
    height: size,
    health: maxHealth,
    maxHealth,
    speed: base.speed * (1 + level * 0.012),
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
    fireCooldownMs: randomBetween(900, 2200),
    specialCooldownMs: randomBetween(1400, 3600),
    phase: Math.random() * Math.PI * 2
  };
}

export function createBoss({ level, theme, spec = getBossSpec(level, theme) }) {
  const themeIndex = Math.max(0, THEMES.findIndex((candidate) => candidate.name === theme.name));
  const maxHealth = 180 + level * 34 + themeIndex * 80;
  return {
    name: spec.name,
    rank: 'boss',
    archetype: spec.archetype,
    timeRule: spec.timeRule,
    x: WORLD.width + 80,
    y: WORLD.height / 2 - 40,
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
    rotation: 0
  };
}

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `enemy-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
