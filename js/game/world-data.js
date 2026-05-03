export const WORLD = {
  width: 800,
  height: 600
};

export const THEMES = [
  { name: '森林', backgroundA: '#0a231a', backgroundB: '#123724', grid: '#2ae67f', enemyColor: '#31d17f', boss: '森林守护者' },
  { name: '沙漠', backgroundA: '#221b0a', backgroundB: '#47320d', grid: '#ffd36a', enemyColor: '#f0b14a', boss: '沙漠泰坦' },
  { name: '海洋', backgroundA: '#071f2f', backgroundB: '#0f4765', grid: '#58d6ff', enemyColor: '#4fc3ff', boss: '海洋利维坦' },
  { name: '山脉', backgroundA: '#181927', backgroundB: '#32344f', grid: '#aeb8ff', enemyColor: '#a7b0ff', boss: '山脉巨像' },
  { name: '火山', backgroundA: '#260b10', backgroundB: '#4c1014', grid: '#ff654d', enemyColor: '#ff4b3e', boss: '火山恶魔' }
];

export const ENEMY_TYPES = {
  charger: { name: '冲锋者', rank: 'basic', health: 34, speed: 82, size: 24, damage: 12, shape: 'square', color: '#ff6f5c' },
  dodger: { name: '闪避者', rank: 'basic', health: 20, speed: 120, size: 22, damage: 9, shape: 'diamond', color: '#8d7cff' },
  sniper: { name: '狙击手', rank: 'elite', health: 24, speed: 52, size: 26, damage: 16, shape: 'triangle', color: '#ffcd54' },
  tank: { name: '坦克', rank: 'elite', health: 72, speed: 42, size: 32, damage: 18, shape: 'circle', color: '#f05c8a' },
  speedster: { name: '疾行者', rank: 'basic', health: 16, speed: 170, size: 18, damage: 10, shape: 'diamond', color: '#5ee7ff' },
  support: { name: '支援者', rank: 'support', health: 38, speed: 58, size: 26, damage: 8, shape: 'cross', color: '#7dff9b', abilities: ['heal'] },
  shield_guard: {
    name: '盾卫',
    rank: 'elite',
    health: 58,
    speed: 48,
    size: 30,
    damage: 13,
    shape: 'square',
    color: '#74ffd6',
    outline: '#eafff8',
    abilities: ['shield'],
    shieldDamageReduction: 0.55
  },
  hazard: { name: '虚空扰动者', rank: 'hazard', health: 44, speed: 44, size: 28, damage: 12, shape: 'circle', color: '#ff58d2', abilities: ['area_shot'] },
  splitter: {
    name: '分裂者',
    rank: 'hazard',
    health: 34,
    speed: 78,
    size: 26,
    damage: 10,
    shape: 'diamond',
    color: '#44f5ff',
    abilities: ['split'],
    splitChildren: 2
  },
  time_warper: {
    name: '时间扭曲者',
    rank: 'hazard',
    health: 46,
    speed: 40,
    size: 28,
    damage: 11,
    shape: 'circle',
    color: '#ffd166',
    abilities: ['time_warp']
  }
};

export const GEM_META = {
  normal: { color: '#35ff7f', size: 15 },
  ultimate: { color: '#49a7ff', size: 20 },
  advanced: { color: '#b56cff', size: 18 },
  shield: { color: '#5ee7ff', size: 22 }
};
