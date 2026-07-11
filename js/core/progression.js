export const UPGRADE_DEFINITIONS = {
  speed: {
    label: '锚点步幅',
    gemType: 'normal',
    costs: [3, 5, 8],
    maxLevel: 4,
    levelKey: 'speedLevel',
    sourceHint: '普通敌人和连击奖励稳定产出'
  },
  bulletSize: {
    label: '棱镜刃幅',
    gemType: 'normal',
    costs: [2, 4, 7],
    maxLevel: 4,
    levelKey: 'bulletSizeLevel',
    sourceHint: '普通敌人和连击奖励稳定产出'
  },
  weapon: {
    label: '武器锻造',
    gemType: 'ultimate',
    costs: [2, 2, 2, 2],
    maxLevel: 5,
    levelKey: 'weaponLevel',
    sourceHint: '精英有概率掉落，Boss 必掉 1 枚'
  },
  shootingSpeed: {
    label: '释放间隔',
    gemType: 'ultimate',
    costs: [2, 4, 6],
    maxLevel: 4,
    levelKey: 'shootingSpeedLevel',
    sourceHint: '精英有概率掉落，Boss 必掉 1 枚'
  },
  health: {
    label: '生命容器',
    gemType: 'advanced',
    costs: [1, 2, 3],
    maxLevel: 4,
    levelKey: 'healthLevel',
    sourceHint: '支援与危险敌人概率掉落，Boss 必掉 1 枚'
  },
  shield: {
    label: '静滞护盾',
    gemType: 'shield',
    costs: [1, 2, 3],
    maxLevel: 4,
    levelKey: 'shieldLevel',
    sourceHint: '危险敌人与时间扭曲者概率掉落，Boss 必掉 1 枚'
  }
};

export const REGULAR_UPGRADE_IDS = ['speed', 'bulletSize', 'shootingSpeed', 'health', 'shield'];

const BLADE_GROWTH = [
  { sizeMultiplier: 1, damageMultiplier: 1, pierceBonus: 0 },
  { sizeMultiplier: 1.2, damageMultiplier: 1.1, pierceBonus: 0 },
  { sizeMultiplier: 1.45, damageMultiplier: 1.2, pierceBonus: 1 },
  { sizeMultiplier: 1.75, damageMultiplier: 1.35, pierceBonus: 2 }
];

export function createPlayerProgression() {
  return {
    maxHealth: 100,
    health: 100,
    speed: 200,
    shootCooldownMs: 200,
    bulletSizeBonus: 0,
    bladeSizeMultiplier: 1,
    bladeDamageMultiplier: 1,
    bladePierceBonus: 0,
    weaponLevel: 1,
    shieldCharges: 0,
    shieldLevel: 1,
    speedLevel: 1,
    bulletSizeLevel: 1,
    shootingSpeedLevel: 1,
    healthLevel: 1
  };
}

export function getUpgradeQuote(progression, gems, upgradeId) {
  const definition = UPGRADE_DEFINITIONS[upgradeId];
  if (!definition) {
    return null;
  }

  const level = progression[definition.levelKey] ?? 1;
  const capped = level >= definition.maxLevel;
  const cost = definition.costs[Math.min(level - 1, definition.costs.length - 1)];
  const held = gems[definition.gemType] ?? 0;

  return {
    id: upgradeId,
    ...definition,
    level,
    cost,
    held,
    missing: capped ? 0 : Math.max(0, cost - held),
    capped,
    affordable: !capped && held >= cost,
    currentValue: getUpgradeValue(upgradeId, progression, level),
    nextValue: capped ? null : getUpgradeValue(upgradeId, progression, level + 1)
  };
}

export function createUpgradeDraft(level, progression) {
  const available = REGULAR_UPGRADE_IDS.filter((upgradeId) => {
    const definition = UPGRADE_DEFINITIONS[upgradeId];
    return (progression[definition.levelKey] ?? 1) < definition.maxLevel;
  });

  if (available.length <= 3) {
    return available;
  }

  const offset = Math.max(0, level - 2) % available.length;
  return Array.from({ length: 3 }, (_, index) => available[(offset + index) % available.length]);
}

export function applyUpgrade(progression, gems, upgradeId) {
  const definition = UPGRADE_DEFINITIONS[upgradeId];
  if (!definition) {
    return { applied: false, reason: 'unknown-upgrade' };
  }

  const quote = getUpgradeQuote(progression, gems, upgradeId);
  if (quote.capped) {
    return {
      applied: false,
      reason: 'max-level',
      required: quote
    };
  }

  if (!quote.affordable) {
    return {
      applied: false,
      reason: 'not-enough-gems',
      required: quote
    };
  }

  gems[definition.gemType] -= quote.cost;

  switch (upgradeId) {
    case 'speed':
      progression.speedLevel += 1;
      progression.speed += 24;
      break;
    case 'bulletSize':
      progression.bulletSizeLevel += 1;
      progression.bulletSizeBonus = (progression.bulletSizeLevel - 1) * 2;
      applyBladeGrowth(progression);
      break;
    case 'weapon':
      progression.weaponLevel = Math.min(5, progression.weaponLevel + 1);
      break;
    case 'shootingSpeed':
      progression.shootingSpeedLevel += 1;
      progression.shootCooldownMs = Math.max(90, progression.shootCooldownMs - 18);
      break;
    case 'health':
      progression.healthLevel += 1;
      progression.maxHealth += 20;
      progression.health = Math.min(progression.maxHealth, progression.health + 20);
      break;
    case 'shield':
      progression.shieldLevel += 1;
      progression.shieldCharges += 1;
      break;
  }

  return {
    applied: true,
    upgrade: quote
  };
}

function applyBladeGrowth(progression) {
  const growth = BLADE_GROWTH[Math.min(BLADE_GROWTH.length - 1, progression.bulletSizeLevel - 1)];
  progression.bladeSizeMultiplier = growth.sizeMultiplier;
  progression.bladeDamageMultiplier = growth.damageMultiplier;
  progression.bladePierceBonus = growth.pierceBonus;
}

function getUpgradeValue(upgradeId, progression, level) {
  if (upgradeId === 'speed') return `${200 + (level - 1) * 24} px/s`;
  if (upgradeId === 'bulletSize') {
    const growth = BLADE_GROWTH[Math.min(BLADE_GROWTH.length - 1, level - 1)];
    return `刃幅 x${growth.sizeMultiplier.toFixed(2)} / 伤害 x${growth.damageMultiplier.toFixed(2)} / 贯穿 +${growth.pierceBonus}`;
  }
  if (upgradeId === 'weapon') return `武器 Lv.${level}`;
  if (upgradeId === 'shootingSpeed') return `${Math.max(90, 200 - (level - 1) * 18)}ms`;
  if (upgradeId === 'health') return `${100 + (level - 1) * 20} 生命`;
  if (upgradeId === 'shield') return `${Math.max(0, level - 1)} 次护盾强化`;
  return '';
}
