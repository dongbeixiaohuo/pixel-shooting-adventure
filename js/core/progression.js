export const UPGRADE_DEFINITIONS = {
  speed: {
    label: '锚点步幅',
    gemType: 'normal',
    cost: 3
  },
  bulletSize: {
    label: '时间刃尺寸',
    gemType: 'normal',
    cost: 2
  },
  weapon: {
    label: '武器升级',
    gemType: 'ultimate',
    cost: 2
  },
  shootingSpeed: {
    label: '释放间隔',
    gemType: 'ultimate',
    cost: 2
  },
  health: {
    label: '生命容器',
    gemType: 'advanced',
    cost: 1
  },
  shield: {
    label: '静滞护盾',
    gemType: 'shield',
    cost: 1
  }
};

export function createPlayerProgression() {
  return {
    maxHealth: 100,
    health: 100,
    speed: 200,
    shootCooldownMs: 200,
    bulletSizeBonus: 0,
    weaponLevel: 1,
    shieldCharges: 0,
    speedLevel: 1,
    bulletSizeLevel: 1,
    shootingSpeedLevel: 1,
    healthLevel: 1
  };
}

export function applyUpgrade(progression, gems, upgradeId) {
  const definition = UPGRADE_DEFINITIONS[upgradeId];
  if (!definition) {
    return { applied: false, reason: 'unknown-upgrade' };
  }

  if (upgradeId === 'weapon' && progression.weaponLevel >= 5) {
    return {
      applied: false,
      reason: 'max-level',
      required: definition
    };
  }

  if ((gems[definition.gemType] ?? 0) < definition.cost) {
    return {
      applied: false,
      reason: 'not-enough-gems',
      required: definition
    };
  }

  gems[definition.gemType] -= definition.cost;

  switch (upgradeId) {
    case 'speed':
      progression.speedLevel += 1;
      progression.speed += 24;
      break;
    case 'bulletSize':
      progression.bulletSizeLevel += 1;
      progression.bulletSizeBonus += 2;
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
      progression.shieldCharges += 1;
      break;
  }

  return {
    applied: true,
    upgrade: definition
  };
}
