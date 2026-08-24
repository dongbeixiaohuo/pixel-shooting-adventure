import { randomBetween } from '../core/math.js';
import { ENEMY_TYPES, THEMES, WORLD } from './world-data.js';
import { buildEnemyTypePlan, getBossSpec, getEncounterRecipe, getEnemyRole } from './encounter-grammar.js';
import { createHostileVisual } from './hostile-visual-system.js';
import { getChapterTheme } from './narrative-data.js';
import { getBossEcosystemForLevel } from './boss-ecosystem-data.js';

export function getThemeForLevel(level) {
  return getChapterTheme(level);
}

export function buildEncounter({ level, mode }) {
  const theme = getThemeForLevel(level);
  const recipe = getEncounterRecipe(level);
  const ecosystem = getBossEcosystemForLevel(level);
  const bossLevel = level % 5 === 0;
  const ecosystemTier = ecosystem.bossLevel / 5 - 1;
  const normalCount = [6, 8, 10, 12, 5][recipe.stage - 1] + Math.floor(ecosystemTier * 0.7);
  const enemyCount = mode === 'survival'
    ? Math.min(24, normalCount + 3 + Math.floor(ecosystemTier / 2))
    : Math.min(20, normalCount);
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

  const boss = bossLevel ? createBoss({ level, theme, spec: getBossSpec(level, theme), ecosystem }) : null;

  return {
    theme,
    recipeId: recipe.id,
    ecosystemId: ecosystem.id,
    ecosystemName: ecosystem.name,
    ecosystemStage: recipe.stage,
    environmentRule: recipe.environmentRule ?? 'standard',
    enemies,
    boss,
    message: boss
      ? `${theme.protocol}异常：${boss.name} 出现。${recipe.summary}`
      : `${theme.name}，第 ${level} 关：${recipe.summary}`
  };
}

export function pickEnemyType(level) {
  const pool = getBossEcosystemForLevel(level).minions.map((minion) => minion.id);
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
  const behaviorType = base.behaviorType ?? typeId;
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
    behaviorType,
    visualId: base.visualId ?? typeId,
    attackProfileId: base.visualId ?? typeId,
    attackInitialDelayMs: index % 6 * 140,
    attackState: null,
    attackTelegraphs: [],
    name: base.name,
    rank: base.rank,
    role: getEnemyRole(behaviorType),
    ecosystemId: base.ecosystemId ?? null,
    ecosystemRole: base.ecosystemRole ?? null,
    familyMechanic: base.familyMechanic ?? null,
    familyAccent: base.familyAccent ?? base.color ?? theme.enemyColor,
    familySecondary: base.familySecondary ?? base.outline ?? '#f7fbff',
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
    familyCooldownMs: 1500 + index * 130 + randomBetween(0, 900),
    familyAbilityEnabled: Boolean(base.familyMechanic) && index % 6 === 0,
    familyTelegraphs: [],
    familyMemory: [],
    phase: Math.random() * Math.PI * 2,
    facingX: -1,
    visual: createHostileVisual(x, y),
    encounterRule
  };
}

function getEncounterRuleModifiers(ruleId) {
  return {
    pressure_vines: { healthMultiplier: 0.96, speedMultiplier: 1.06, fireCooldownMultiplier: 0.96 },
    life_afterimage: { healthMultiplier: 1.08, speedMultiplier: 0.94, fireCooldownMultiplier: 1.08 },
    solar_sniper_lines: { healthMultiplier: 0.94, speedMultiplier: 1.12, fireCooldownMultiplier: 0.72 },
    heat_debt: { healthMultiplier: 0.96, speedMultiplier: 1.1, fireCooldownMultiplier: 0.76 },
    anchor_echo: { healthMultiplier: 1.08, speedMultiplier: 0.94, fireCooldownMultiplier: 1.08 },
    memory_barrage: { healthMultiplier: 1.02, speedMultiplier: 1.02, fireCooldownMultiplier: 0.92 },
    gravity_split: { healthMultiplier: 1.18, speedMultiplier: 0.82, fireCooldownMultiplier: 1.16 },
    gravity_gate: { healthMultiplier: 1.24, speedMultiplier: 0.76, fireCooldownMultiplier: 1.28 },
    entropy_overload: { healthMultiplier: 0.92, speedMultiplier: 1.28, fireCooldownMultiplier: 0.68 },
    protocol_collapse: { healthMultiplier: 1.12, speedMultiplier: 1.02, fireCooldownMultiplier: 0.84 },
    null_regent: { healthMultiplier: 1.3, speedMultiplier: 1.18, fireCooldownMultiplier: 0.62 },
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

export function createBoss({ level, theme, spec = getBossSpec(level, theme), ecosystem = getBossEcosystemForLevel(level) }) {
  const themeIndex = Math.max(0, THEMES.findIndex((candidate) => candidate.name === theme.name));
  const maxHealth = 180 + level * 34 + themeIndex * 80;
  const x = WORLD.width + 80;
  const y = WORLD.height / 2 - 40;
  return {
    id: createId(),
    name: spec.name,
    rank: 'boss',
    archetype: spec.archetype,
    visualId: spec.visualId ?? spec.archetype,
    attackProfileId: spec.visualId ?? spec.archetype,
    attackInitialDelayMs: 0,
    attackState: null,
    attackTelegraphs: [],
    timeRule: spec.timeRule,
    ecosystemId: ecosystem.id,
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
