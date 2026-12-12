import { fusionOf } from './quick-synergy.js';
import { rushView } from './quick-rush.js';

// Local short runs only. Energy is earned in combat, never by waiting.
// A brief, genuine stop arms the next action on keyboard, pointer or touch.
export const SHARDS = 5;
export const STOP_MS = 180;

export function createTimebreak() {
  return { charge: 0, rest: 0, casts: 0, hits: 0, bossHits: 0, power: 0, pierce: 0, vitality: 0,
    shots: 0, echo: null, sunAt: 0, mirrorAt: 0 };
}

export function gainShards(meter, count = 1) {
  if (!meter || meter.charge >= SHARDS) return false;
  meter.charge = Math.min(SHARDS, meter.charge + count);
  return meter.charge === SHARDS;
}

export function advanceTimebreak(meter, deltaMs, stopped, acted, player, enemies, boss) {
  if (meter.echo && (meter.echo.left -= deltaMs) <= 0) meter.echo = null;
  if (meter.charge < SHARDS) return;
  if (stopped) {
    meter.rest = Math.min(STOP_MS, meter.rest + deltaMs);
    return;
  }
  if (meter.rest < STOP_MS) meter.rest = 0;
  if (!meter.rest || !acted) return;
  const x = player.x + player.width / 2, y = player.y + player.height / 2;
  const targets = (boss ? [...enemies, boss] : enemies)
    .filter(target => target.health > 0)
    .map(target => ({ target, x: target.x + target.width / 2, y: target.y + target.height / 2 }));
  if (!targets.length) return;
  const distance = p => (p.x - x) ** 2 + (p.y - y) ** 2;
  targets.sort((a, b) => distance(a) - distance(b));
  targets.length = Math.min(targets.length, 4);
  meter.casts++;
  meter.rest = meter.charge = 0;
  meter.echo = { x, y, left: 410, cuts: targets.map(({ x, y }) => ({ x, y })) };
  // Resolve with the ordinary damage, shield, death and scoring callbacks.
  // Lock one blade per living target so stacked targets cannot multiply a hit.
  return targets.map(({ target, x, y }) => ({
    owner: 'player', weaponId: 'basic_knife', attackId: 'rift-' + meter.casts, triggered: true,
    x: x - 12, y: y - 12, width: 24, height: 24, vx: 0, vy: 0, lifeMs: 100, ageMs: 0,
    targetOnly: target, timebreak: true, hiddenProjectile: true, color: '#84fff3',
    damage: target === boss ? 38 : 21, pierceLeft: 1
  }));
}

export function timebreakView(meter) {
  if (!meter) return null;
  return { charge: meter.charge, ready: meter.charge === SHARDS, armed: meter.rest >= STOP_MS,
    casts: meter.casts, loadout: meter.loadout, fusion: fusionOf(meter)?.name,
    sun: Boolean(meter.power && meter.vitality), rush: rushView(meter.rush),
    finale: meter.finale && meter.finishMs > 0 ? { ...meter.finale, left: meter.finishMs } : null,
    echo: meter.echo && { ...meter.echo, cuts: meter.echo.cuts.map(p => ({ ...p })) } };
}

export function empowerBlade(meter, projectile) {
  const { power, pierce } = meter;
  projectile.sweep = true;
  if (power && ++meter.shots % (5 - power) === 0) {
    projectile.blastRadius = 100;
    projectile.color = '#ff9749';
    projectile.flare = true;
    if (power > 1 && Number.isFinite(projectile.damage)) projectile.damage *= 1 + (power - 1) * 0.4;
  }
  if (pierce) {
    projectile.chainJumps = pierce;
    projectile.chainRadius = 175;
    if (pierce > 1) {
      projectile.homingStrength = pierce * 2;
      projectile.homingRange = 400;
    }
    if (!projectile.flare) projectile.color = '#a48cff';
  }
}

export const PATH_NAMES = { power: '焰轮', pierce: '弧电', vitality: '镜甲' };

// Only describe benefits available with the short run's fixed blade.
const RELIC_HINTS = {
  stillness_charge: '停时蓄力，起步释放冲击',
  restart_echo: '停住再走，在原地引爆回声',
  afterglow_cell: '余辉多 0.24 秒，恢复快 75%',
  pressure_cycle: '连射 1.2 秒，伤害最多 +35%',
  dodge_capacitor: '完美闪避恢复 0.12 秒余辉',
  path_fold: '重走 0.8 秒前的路触发冲击'
};

export function shortRunOptions(choices, meter, relics) {
  if (!meter) return choices;
  const rank = id => meter[id] + 1;
  return choices.map(({ id }, index) => {
    const tier = rank(id);
    const [description, stat] = {
      power: ['每 ' + (5 - tier) + ' 刃爆炸' + (tier > 1 ? '，爆炸刃增伤 ' + (tier - 1) * 40 + '%' : '，波及周围敌人'), '伤害 +30%'],
      pierce: [(tier > 1 ? '飞刃追踪，' : '命中后，') + '电弧跳向附近 ' + tier + ' 个敌人', '穿透 +1 · 刃宽 +10%'],
      vitality: ['获得 ' + tier + ' 层盾' + (tier > 1 ? '，裂时斩后无敌 ' + tier * 4 / 10 + ' 秒' : '，额外恢复 30 生命'), tier > 1 ? '生命上限 +30 · 回复 +30' : '生命上限 +30']
    }[id];
    const relic = relics?.[index];
    const fusion = fusionOf({ ...meter, [id]: tier });
    return { id, title: PATH_NAMES[id], tier, description, stat, fusion, canAwaken: Boolean(meter.rush), retained: fusion === fusionOf(meter),
      relic: relic && { ...relic, description: RELIC_HINTS[relic.id] ?? relic.description } };
  });
}
