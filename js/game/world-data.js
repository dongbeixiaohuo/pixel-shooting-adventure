import { CHAPTERS } from './narrative-data.js';
import { BOSS_ECOSYSTEM_BY_ID, BOSS_MINION_DEFINITIONS } from './boss-ecosystem-data.js';

export const WORLD = {
  width: 800,
  height: 600
};

export const THEMES = CHAPTERS.map((chapter) => ({
  name: chapter.shortName,
  chapterName: chapter.name,
  region: chapter.region,
  protocol: chapter.protocol,
  thesis: chapter.thesis,
  summary: chapter.summary,
  backgroundA: chapter.colors.backgroundA,
  backgroundB: chapter.colors.backgroundB,
  grid: chapter.colors.grid,
  enemyColor: chapter.colors.enemyColor,
  boss: chapter.boss
}));

export const BASE_ENEMY_TYPES = Object.freeze({
  charger: { name: '裂根兽', rank: 'basic', health: 34, speed: 82, size: 24, damage: 12, shape: 'square', color: '#ff6f5c' },
  dodger: { name: '闪叶猎手', rank: 'basic', health: 20, speed: 120, size: 22, damage: 9, shape: 'diamond', color: '#8d7cff' },
  sniper: { name: '日冕观测者', rank: 'elite', health: 24, speed: 52, size: 26, damage: 16, shape: 'triangle', color: '#ffcd54' },
  tank: { name: '树甲守卫', rank: 'elite', health: 72, speed: 42, size: 32, damage: 18, shape: 'circle', color: '#f05c8a' },
  speedster: { name: '绿焰幼体', rank: 'basic', health: 16, speed: 136, size: 18, damage: 10, shape: 'diamond', color: '#5ee7ff' },
  support: { name: '灵蜂祭司', rank: 'support', health: 38, speed: 58, size: 26, damage: 8, shape: 'cross', color: '#7dff9b', abilities: ['heal'] },
  shield_guard: {
    name: '晶盾矿卫',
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
  hazard: { name: '裂隙胃囊', rank: 'hazard', health: 44, speed: 44, size: 28, damage: 12, shape: 'circle', color: '#ff58d2', abilities: ['area_shot'] },
  splitter: {
    name: '回声复制体',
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
    name: '旧秒术士',
    rank: 'hazard',
    health: 46,
    speed: 40,
    size: 28,
    damage: 11,
    shape: 'circle',
    color: '#ffd166',
    abilities: ['time_warp']
  }
});

export const ENEMY_TYPES = Object.freeze({
  ...BASE_ENEMY_TYPES,
  ...Object.fromEntries(BOSS_MINION_DEFINITIONS.map((minion) => {
    const base = BASE_ENEMY_TYPES[minion.baseType];
    const ecosystem = BOSS_ECOSYSTEM_BY_ID[minion.ecosystemId];
    if (!base || !ecosystem) throw new Error(`Invalid boss minion definition: ${minion.id}`);
    return [minion.id, Object.freeze({
      ...base,
      name: minion.name,
      health: Math.round(base.health * minion.healthMultiplier),
      speed: Math.round(base.speed * minion.speedMultiplier),
      damage: Math.max(1, Math.round(base.damage * minion.damageMultiplier)),
      color: ecosystem.accent,
      outline: ecosystem.secondary,
      behaviorType: minion.baseType,
      visualId: minion.visualId,
      ecosystemId: minion.ecosystemId,
      ecosystemRole: minion.role,
      familyMechanic: minion.familyMechanic,
      familyAccent: ecosystem.accent,
      familySecondary: ecosystem.secondary
    })];
  }))
});

export const GEM_META = {
  normal: { color: '#35ff7f', size: 15, driftSpeed: 72 },
  ultimate: { color: '#49a7ff', size: 20, driftSpeed: 52 },
  advanced: { color: '#b56cff', size: 18, driftSpeed: 60 },
  shield: { color: '#5ee7ff', size: 22, driftSpeed: 56 },
  relic: { color: '#f7fbff', size: 24, rarity: 'rare', driftSpeed: 38 }
};
