import { clamp, normalize, rotate } from './math.js';

export const WEAPONS = {
  basic_knife: {
    id: 'basic_knife',
    name: '符文投射刃',
    branchName: '生命系',
    branchColor: '#5ee7ff',
    baseDamage: 5,
    baseCooldownMs: 200,
    baseProjectileSpeed: 800,
    baseSize: 4,
    color: '#f7d84a',
    catalyst: 'attack_core',
    evolution: {
      id: 'wind_blade_array',
      name: '绿焰刀阵',
      color: '#96fff0'
    }
  },
  combat_knife: {
    id: 'combat_knife',
    name: '棱镜战斗刃',
    branchName: '奥术系',
    branchColor: '#ffcd54',
    baseDamage: 8,
    baseCooldownMs: 180,
    baseProjectileSpeed: 1000,
    baseSize: 5,
    color: '#d9e2f1',
    catalyst: 'speed_core',
    evolution: {
      id: 'silver_tempest',
      name: '棱镜风暴',
      color: '#f3f7ff'
    }
  },
  pierce_lance: {
    id: 'pierce_lance',
    name: '炎阳断刃',
    branchName: '炎阳系',
    branchColor: '#ff8a5c',
    baseDamage: 12,
    baseCooldownMs: 320,
    baseProjectileSpeed: 900,
    baseSize: 5,
    color: '#ff8a5c',
    pierce: 3,
    catalyst: 'precision_core',
    evolution: {
      id: 'void_lance',
      name: '裂空长枪',
      color: '#ff5caa'
    }
  },
  orbit_blade: {
    id: 'orbit_blade',
    name: '回声轮刃',
    branchName: '回声系',
    branchColor: '#8d7cff',
    baseDamage: 7,
    baseCooldownMs: 420,
    baseProjectileSpeed: 620,
    baseSize: 7,
    color: '#67ff7a',
    returns: true,
    catalyst: 'magnet_core',
    evolution: {
      id: 'permanent_orbit',
      name: '永续回声环',
      color: '#42ffac'
    }
  }
};

export const WEAPON_ORDER = ['basic_knife', 'combat_knife', 'pierce_lance', 'orbit_blade'];

export function getWeaponStats(weaponId, level = 1, modifiers = {}) {
  const weapon = getWeapon(weaponId);
  const safeLevel = clamp(Math.floor(level), 1, 5);
  const cooldownMultiplier = modifiers.cooldownMultiplier ?? 1;

  return {
    id: weapon.id,
    name: weapon.name,
    branchName: weapon.branchName,
    branchColor: weapon.branchColor,
    level: safeLevel,
    damage: weapon.baseDamage + (safeLevel - 1) * 5,
    cooldownMs: Math.max(80, Math.round((weapon.baseCooldownMs - (safeLevel - 1) * 18) * cooldownMultiplier)),
    projectileSpeed: weapon.baseProjectileSpeed + (safeLevel - 1) * 100,
    projectileSize: weapon.baseSize + Math.floor((safeLevel - 1) / 2),
    projectileCount: Math.min(3, safeLevel),
    color: weapon.color,
    pierce: weapon.pierce ?? 1,
    returns: Boolean(weapon.returns)
  };
}

export function applyWeaponGemPickup(loadout, weaponId) {
  const weapon = getWeapon(weaponId);
  const currentId = loadout.activeWeaponId;
  const currentLevel = clamp(Math.floor(loadout.weaponLevels[currentId] ?? 1), 1, 5);

  if (weaponId === currentId) {
    const nextLevel = Math.min(5, currentLevel + 1);
    loadout.weaponLevels[weaponId] = nextLevel;
    return {
      mode: nextLevel === currentLevel ? 'overflow' : 'reinforce',
      weaponId,
      level: nextLevel,
      weapon
    };
  }

  const switchedLevel = Math.max(1, currentLevel - 1);
  loadout.activeWeaponId = weaponId;
  loadout.weaponLevels[weaponId] = switchedLevel;

  return {
    mode: 'switch',
    weaponId,
    previousWeaponId: currentId,
    level: switchedLevel,
    weapon
  };
}

export function createProjectiles(options) {
  const stats = getWeaponStats(options.weaponId, options.level, options.modifiers);
  const direction = normalize(options.direction ?? { x: 1, y: 0 });
  const count = stats.projectileCount;
  const spread = count === 1 ? [0] : count === 2 ? [-0.1, 0.1] : [-0.16, 0, 0.16];
  const origins = options.dualWield ? [-6, 6] : [0];

  return origins.flatMap((originOffset) => {
    return spread.map((angle) => {
      const shotDirection = rotate(direction, angle);
      return {
        owner: options.owner ?? 'player',
        weaponId: stats.id,
        x: options.origin.x,
        y: options.origin.y + originOffset,
        width: stats.projectileSize,
        height: stats.projectileSize,
        radius: stats.projectileSize,
        vx: shotDirection.x * stats.projectileSpeed,
        vy: shotDirection.y * stats.projectileSpeed,
        damage: stats.damage,
        color: stats.color,
        lifeMs: 3000,
        pierceLeft: stats.pierce,
        returns: stats.returns,
        ageMs: 0
      };
    });
  });
}

export function tryEvolveWeapon(weaponId, level, catalysts = []) {
  const weapon = getWeapon(weaponId);
  if (level < 5 || !weapon.catalyst || !catalysts.includes(weapon.catalyst)) {
    return null;
  }

  return weapon.evolution;
}

export function getNextWeaponId(currentWeaponId) {
  const index = WEAPON_ORDER.indexOf(currentWeaponId);
  return WEAPON_ORDER[(index + 1) % WEAPON_ORDER.length];
}

function getWeapon(weaponId) {
  const weapon = WEAPONS[weaponId];
  if (!weapon) {
    throw new Error(`Unknown weapon: ${weaponId}`);
  }

  return weapon;
}
