import { getBossSpecForLevel } from './narrative-data.js';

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
  },
  {
    minLevel: 16,
    maxLevel: 19,
    id: 'solar_hunt_lanes',
    environmentRule: 'heat_lanes',
    summary: '灼热射线压缩移动窗口，高速敌人从侧翼逼近。',
    types: ['sniper', 'speedster', 'hazard', 'dodger', 'sniper', 'charger']
  },
  {
    minLevel: 20,
    maxLevel: 20,
    id: 'heat_debt_trial',
    environmentRule: 'heat_lanes',
    summary: '每段移动都会积累热债，停步选线才能避开清算。',
    types: ['hazard', 'sniper', 'speedster', 'shield_guard', 'hazard', 'support']
  },
  {
    minLevel: 21,
    maxLevel: 24,
    id: 'echo_current',
    environmentRule: 'echo_tides',
    summary: '回声潮让敌群交替快慢，旧弹道会封锁返程。',
    types: ['time_warper', 'dodger', 'splitter', 'support', 'sniper', 'time_warper']
  },
  {
    minLevel: 25,
    maxLevel: 25,
    id: 'anchor_echo_trial',
    environmentRule: 'echo_tides',
    summary: '锚点会复写上一轮攻击，连续同向移动会被夹击。',
    types: ['time_warper', 'shield_guard', 'splitter', 'sniper', 'support', 'dodger']
  },
  {
    minLevel: 26,
    maxLevel: 29,
    id: 'memory_undertow',
    environmentRule: 'memory_current',
    summary: '敌群沿玩家刚走过的路径回流，迫使路线不断改写。',
    types: ['dodger', 'time_warper', 'speedster', 'splitter', 'sniper', 'support']
  },
  {
    minLevel: 30,
    maxLevel: 30,
    id: 'memory_barrage_trial',
    environmentRule: 'memory_current',
    summary: '记忆弹幕瞄准旧位置，停留越久，回声火力越密。',
    types: ['time_warper', 'sniper', 'splitter', 'hazard', 'support', 'shield_guard']
  },
  {
    minLevel: 31,
    maxLevel: 34,
    id: 'gravity_fault',
    environmentRule: 'gravity_faults',
    summary: '断层敌群重装推进，安全区在交错火线间迁移。',
    types: ['tank', 'shield_guard', 'charger', 'hazard', 'sniper', 'splitter']
  },
  {
    minLevel: 35,
    maxLevel: 35,
    id: 'gravity_split_trial',
    environmentRule: 'gravity_faults',
    summary: '双重引力将弹幕分成上下两极，中央不再恒定安全。',
    types: ['shield_guard', 'hazard', 'time_warper', 'tank', 'splitter', 'sniper']
  },
  {
    minLevel: 36,
    maxLevel: 39,
    id: 'gravity_lattice',
    environmentRule: 'gravity_lanes',
    summary: '重力栅格固定敌群纵向车道，破口只短暂出现。',
    types: ['shield_guard', 'sniper', 'tank', 'time_warper', 'hazard', 'support']
  },
  {
    minLevel: 40,
    maxLevel: 40,
    id: 'gravity_gate_trial',
    environmentRule: 'gravity_lanes',
    summary: '重力门横扫战场，只留下跟随玩家变化的狭窄缺口。',
    types: ['shield_guard', 'tank', 'sniper', 'hazard', 'time_warper', 'splitter']
  },
  {
    minLevel: 41,
    maxLevel: 44,
    id: 'entropy_forge',
    environmentRule: 'entropy_surge',
    summary: '熵炉令敌群越战越快，拖延会把普通波次推成弹幕潮。',
    types: ['speedster', 'hazard', 'splitter', 'sniper', 'charger', 'time_warper']
  },
  {
    minLevel: 45,
    maxLevel: 45,
    id: 'entropy_overload_trial',
    environmentRule: 'entropy_surge',
    summary: '过载节拍同时追踪移动与行动脉冲，贪射会加速清算。',
    types: ['speedster', 'hazard', 'time_warper', 'splitter', 'sniper', 'shield_guard']
  },
  {
    minLevel: 46,
    maxLevel: 49,
    id: 'protocol_ruins',
    environmentRule: 'protocol_shift',
    summary: '五大协议残片轮换生效，敌群职责不断交换。',
    types: ['support', 'sniper', 'shield_guard', 'time_warper', 'speedster', 'hazard', 'splitter']
  },
  {
    minLevel: 50,
    maxLevel: 50,
    id: 'protocol_collapse_trial',
    environmentRule: 'protocol_shift',
    summary: '协议逐段崩塌，瞄准、散射与封路攻击按周期切换。',
    types: ['support', 'shield_guard', 'sniper', 'hazard', 'time_warper', 'tank', 'splitter']
  },
  {
    minLevel: 51,
    maxLevel: 54,
    id: 'null_procession',
    environmentRule: 'null_pressure',
    summary: '零点军势压缩所有缓冲，精英单位以短周期连续进场。',
    types: ['tank', 'time_warper', 'shield_guard', 'hazard', 'sniper', 'speedster', 'support']
  },
  {
    minLevel: 55,
    maxLevel: 55,
    id: 'null_regent_trial',
    environmentRule: 'null_pressure',
    summary: '零点王座复合此前所有时间考题，只有持续改线才能存活。',
    types: ['time_warper', 'shield_guard', 'hazard', 'sniper', 'splitter', 'tank', 'support', 'speedster']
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
  return getBossSpecForLevel(level, theme);
}

export function getEnemyRole(type) {
  return ENEMY_ROLES[type] ?? 'force_movement';
}
