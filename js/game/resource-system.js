import { rectsIntersect } from '../core/math.js';
import { WEAPONS, WEAPON_ORDER } from '../core/weapon-system.js';
import { GEM_LABELS } from './narrative-data.js';
import { GEM_META } from './world-data.js';

export function createGemDrop(x, y, type, random = Math.random) {
  const meta = GEM_META[type];
  if (!meta) {
    throw new Error(`Unknown gem type: ${type}`);
  }

  return {
    type,
    x,
    y,
    width: meta.size,
    height: meta.size,
    color: meta.color,
    rarity: meta.rarity ?? 'currency',
    rotation: random() * Math.PI * 2
  };
}

export function createWeaponGemDrop(x, y, weaponId, random = Math.random) {
  const weapon = WEAPONS[weaponId];
  if (!weapon) {
    throw new Error(`Unknown weapon gem: ${weaponId}`);
  }

  const size = 22;
  return {
    type: 'weapon',
    weaponId,
    x,
    y,
    width: size,
    height: size,
    color: weapon.branchColor ?? weapon.color,
    rotation: random() * Math.PI * 2
  };
}

export function collectGems({ player, gemsOnMap, gems }) {
  const collected = [];

  for (let i = gemsOnMap.length - 1; i >= 0; i -= 1) {
    const gem = gemsOnMap[i];
    if (rectsIntersect(player, gem)) {
      if (Object.hasOwn(gems, gem.type)) {
        gems[gem.type] += 1;
      }
      collected.push(gem);
      gemsOnMap.splice(i, 1);
    }
  }

  return collected;
}

export function addGems(gems, reward) {
  for (const [type, value] of Object.entries(reward)) {
    gems[type] += value;
  }
}

export function getEnemyGemDrops(enemy, random = Math.random) {
  const drops = [];
  const rareRoll = random();
  const behaviorType = enemy.behaviorType ?? enemy.type;

  if (enemy.rank === 'elite' && rareRoll < 0.04) {
    drops.push('relic');
  } else if ((behaviorType === 'time_warper' || behaviorType === 'splitter') && rareRoll < 0.025) {
    drops.push('relic');
  }

  if (enemy.rank === 'elite') {
    drops.push(random() < 0.33 ? 'ultimate' : 'normal');
  } else if (enemy.rank === 'support' || enemy.rank === 'hazard') {
    drops.push(random() < 0.2 ? 'advanced' : 'normal');
  } else if (random() < 0.32768) {
    drops.push('normal');
  }

  if ((behaviorType === 'hazard' || behaviorType === 'time_warper') && random() < 0.25) {
    drops.push('shield');
  }

  return drops;
}

export function getBossGemDrops(level = 5) {
  const bossIndex = Math.max(1, Math.floor(level / 5));
  const weaponId = WEAPON_ORDER[bossIndex % WEAPON_ORDER.length];

  return [
    { type: 'advanced', offsetX: 0, offsetY: 0 },
    { type: 'ultimate', offsetX: 24, offsetY: 12 },
    ...(level === 5 ? [{ type: 'ultimate', offsetX: 32, offsetY: -14 }] : []),
    { type: 'shield', offsetX: 42, offsetY: 24 },
    { type: 'shield', offsetX: 52, offsetY: -12 },
    { type: 'weapon', weaponId, offsetX: 64, offsetY: 8 }
  ];
}

export function getGemName(type) {
  return GEM_LABELS[type] ?? type;
}
