const RECIPES = [
  {
    minLevel: 1,
    maxLevel: 3,
    id: 'movement_training',
    summary: '练习停下观察和短距离移动。',
    types: ['charger', 'dodger', 'speedster', 'charger', 'dodger']
  },
  {
    minLevel: 4,
    maxLevel: 4,
    id: 'sniper_intro',
    summary: '狙击线开始惩罚盲目移动。',
    types: ['charger', 'sniper', 'dodger', 'speedster', 'sniper', 'charger']
  },
  {
    minLevel: 5,
    maxLevel: 5,
    id: 'rhythm_gatekeeper',
    summary: 'Boss 会考移动、静止和射击节奏。',
    types: ['charger', 'sniper', 'dodger', 'speedster']
  },
  {
    minLevel: 6,
    maxLevel: 8,
    id: 'priority_lanes',
    summary: '支援和盾卫要求先处理目标优先级。',
    types: ['support', 'shield_guard', 'charger', 'dodger', 'splitter', 'support']
  },
  {
    minLevel: 9,
    maxLevel: 9,
    id: 'time_pollution_intro',
    summary: '时间扭曲者和高速敌人制造节奏错位。',
    types: ['time_warper', 'speedster', 'sniper', 'charger', 'speedster', 'time_warper']
  },
  {
    minLevel: 10,
    maxLevel: 10,
    id: 'time_combo_gate',
    summary: 'Boss 会把狙击线和时间扭曲组合起来。',
    types: ['time_warper', 'shield_guard', 'sniper', 'support', 'speedster']
  },
  {
    minLevel: 11,
    maxLevel: 14,
    id: 'environment_pressure',
    summary: '场地压迫会改变安全路线。',
    types: ['hazard', 'sniper', 'shield_guard', 'support', 'splitter', 'time_warper']
  },
  {
    minLevel: 15,
    maxLevel: 15,
    id: 'forest_guardian_trial',
    summary: '主题 Boss 会把场地封锁和时间压力合在一起。',
    types: ['hazard', 'time_warper', 'support', 'shield_guard', 'splitter', 'sniper']
  }
];

const FALLBACK_RECIPE = {
  id: 'late_cycle',
  summary: '高压组合轮换。',
  types: ['charger', 'speedster', 'sniper', 'shield_guard', 'support', 'splitter', 'time_warper', 'hazard']
};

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
  return RECIPES.find((recipe) => level >= recipe.minLevel && level <= recipe.maxLevel) ?? FALLBACK_RECIPE;
}

export function buildEnemyTypePlan({ level, mode, count }) {
  const recipe = getEncounterRecipe(level);
  const types = [];
  const survivalExtra = mode === 'survival' ? ['speedster', 'charger', 'hazard'] : [];
  const pattern = [...recipe.types, ...survivalExtra];

  while (types.length < count) {
    types.push(...pattern);
  }

  return types.slice(0, count);
}

export function getBossSpec(level, theme) {
  if (level === 5) {
    return {
      name: '节奏守门人',
      archetype: 'rhythm_gatekeeper',
      color: '#ffcd54',
      timeRule: 'shooting_charges_boss'
    };
  }

  if (level === 10) {
    return {
      name: '时间裂隙守卫',
      archetype: 'time_combo_gate',
      color: '#ffd166',
      timeRule: 'warped_sniper_lines'
    };
  }

  if (level === 15) {
    return {
      name: '森林守护者',
      archetype: 'forest_guardian_trial',
      color: '#31d17f',
      timeRule: 'pressure_vines'
    };
  }

  return {
    name: theme.boss,
    archetype: 'theme_boss',
    color: theme.enemyColor,
    timeRule: 'phase_barrage'
  };
}

export function getEnemyRole(type) {
  return ENEMY_ROLES[type] ?? 'force_movement';
}
