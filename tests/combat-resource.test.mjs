import test from 'node:test';
import assert from 'node:assert/strict';

import { applyPlayerDamage, projectileIntersectsTarget, resolveIncomingDamage, resolvePlayerProjectileHits } from '../js/game/combat-system.js';
import {
  addGems,
  collectGems,
  createGemDrop,
  createWeaponGemDrop,
  getBossGemDrops,
  getEnemyGemDrops,
  getWeaponGemPickupPreview
} from '../js/game/resource-system.js';

test('shield charge absorbs one player hit before health is reduced', () => {
  const player = { health: 100, shieldCharges: 1, invulnerableMs: 0 };
  const progression = { shieldCharges: 1 };

  const shielded = applyPlayerDamage({ player, progression, amount: 30 });
  assert.equal(shielded.result, 'shielded');
  assert.equal(player.health, 100);
  assert.equal(player.shieldCharges, 0);
  assert.equal(progression.shieldCharges, 0);
  assert.ok(player.invulnerableMs > 0);

  player.invulnerableMs = 0;
  const damaged = applyPlayerDamage({ player, progression, amount: 30 });
  assert.equal(damaged.result, 'damaged');
  assert.equal(player.health, 70);
});

test('player damage reports death when health reaches zero', () => {
  const player = { health: 20, shieldCharges: 0, invulnerableMs: 0 };
  const progression = { shieldCharges: 0 };

  const outcome = applyPlayerDamage({ player, progression, amount: 25 });
  assert.equal(outcome.result, 'dead');
  assert.equal(player.health, 0);
});

test('direct projectiles apply curse and shield multipliers to bosses', () => {
  const boss = createMultiplierBoss();
  const projectiles = [{
    owner: 'player',
    x: 0,
    y: 0,
    width: 8,
    height: 8,
    damage: 100,
    pierceLeft: 1,
    collides: true
  }];

  resolvePlayerProjectileHits({ projectiles, enemies: [], boss });

  assert.equal(boss.health, 850);
});

test('blast damage applies curse and shield multipliers to bosses', () => {
  const boss = createMultiplierBoss({ x: 40 });
  const enemy = { x: 0, y: 0, width: 20, height: 20, health: 1000, maxHealth: 1000 };
  const projectiles = [{
    owner: 'player',
    x: 0,
    y: 0,
    width: 8,
    height: 8,
    damage: 100,
    pierceLeft: 1,
    blastRadius: 100,
    collides: true
  }];

  resolvePlayerProjectileHits({ projectiles, enemies: [enemy], boss });

  assert.equal(boss.health, 913);
});

test('zone damage applies curse and shield multipliers to bosses', () => {
  const boss = createMultiplierBoss();
  const projectiles = [{
    owner: 'player',
    x: 0,
    y: 0,
    width: 8,
    height: 8,
    damage: 100,
    pierceLeft: 1,
    zoneRadius: 100,
    zonePulseCount: 0,
    zonePulseLimit: 1,
    zoneTickMs: 100,
    lastZonePulseAt: -Infinity,
    ageMs: 1000,
    collides: true
  }];

  resolvePlayerProjectileHits({ projectiles, enemies: [], boss });

  assert.equal(boss.health, 850);
});

test('contact damage reports the hostile source that performed the attack', () => {
  const player = { x: 10, y: 10, width: 20, height: 20, health: 100, shieldCharges: 0, invulnerableMs: 0 };
  const enemy = { x: 12, y: 12, width: 20, height: 20, damage: 12 };
  const contacts = [];

  resolveIncomingDamage({
    player,
    progression: { shieldCharges: 0 },
    enemies: [enemy],
    enemyProjectiles: [],
    boss: null,
    onContactAttack: (event) => contacts.push(event)
  });

  assert.equal(contacts.length, 1);
  assert.strictEqual(contacts[0].source, enemy);
  assert.strictEqual(contacts[0].target, player);
  assert.equal(contacts[0].outcome.result, 'damaged');
});

test('gem drops use metadata and collection mutates inventory and map', () => {
  const gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0 };
  const gemsOnMap = [createGemDrop(10, 10, 'ultimate')];
  const player = { x: 0, y: 0, width: 30, height: 30 };

  const collected = collectGems({ player, gemsOnMap, gems });
  assert.equal(collected.length, 1);
  assert.equal(collected[0].type, 'ultimate');
  assert.equal(gems.ultimate, 1);
  assert.equal(gemsOnMap.length, 0);
});

test('relic drops behave like rare collectible inventory instead of upgrade currency', () => {
  const gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
  const gemsOnMap = [createGemDrop(10, 10, 'relic', () => 0)];
  const player = { x: 0, y: 0, width: 30, height: 30 };

  const collected = collectGems({ player, gemsOnMap, gems });

  assert.equal(collected.length, 1);
  assert.equal(collected[0].type, 'relic');
  assert.equal(collected[0].rarity, 'rare');
  assert.equal(gems.relic, 1);
  assert.equal(gemsOnMap.length, 0);
});

test('weapon gems are collected without mutating currency inventory', () => {
  const gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0 };
  const gemsOnMap = [createWeaponGemDrop(10, 10, 'combat_knife', () => 0)];
  const player = { x: 0, y: 0, width: 30, height: 30 };

  const collected = collectGems({ player, gemsOnMap, gems });

  assert.equal(collected.length, 1);
  assert.equal(collected[0].type, 'weapon');
  assert.equal(collected[0].weaponId, 'combat_knife');
  assert.deepEqual(gems, { normal: 0, ultimate: 0, advanced: 0, shield: 0 });
  assert.equal(gemsOnMap.length, 0);
});

function createMultiplierBoss(overrides = {}) {
  return {
    x: 0,
    y: 0,
    width: 24,
    height: 24,
    health: 1000,
    maxHealth: 1000,
    curseMs: 1000,
    damageTakenMultiplier: 2,
    shieldActive: true,
    shieldDamageReduction: 0.25,
    ...overrides
  };
}

test('weapon gem drops carry a readable weapon identity before pickup', () => {
  const gem = createWeaponGemDrop(10, 10, 'combat_knife', () => 0);

  assert.equal(gem.weaponName, '棱镜战斗刃');
  assert.equal(gem.branchName, '奥术系');
  assert.equal(gem.label, '棱镜战斗刃宝石');
  assert.ok(Math.hypot(gem.vx, gem.vy) > 0);
});

test('common gems drift faster while rare and weapon drops keep a longer pickup window', () => {
  const normal = createGemDrop(10, 10, 'normal', () => 0);
  const relic = createGemDrop(10, 10, 'relic', () => 0);
  const weapon = createWeaponGemDrop(10, 10, 'combat_knife', () => 0);

  assert.ok(Math.hypot(normal.vx, normal.vy) > Math.hypot(relic.vx, relic.vy));
  assert.ok(Math.hypot(normal.vx, normal.vy) > Math.hypot(weapon.vx, weapon.vy));
});

test('weapon gem preview warns when a different weapon will lower the equipped level', () => {
  const newWeapon = getWeaponGemPickupPreview({
    weaponId: 'combat_knife',
    activeWeaponId: 'basic_knife',
    weaponLevels: { basic_knife: 5, combat_knife: 1 },
    unlockedWeapons: ['basic_knife']
  });
  assert.equal(newWeapon.mode, 'unlock');
  assert.equal(newWeapon.currentLevel, 5);
  assert.equal(newWeapon.targetLevel, 4);
  assert.equal(newWeapon.levelDrop, 1);
  assert.equal(newWeapon.tone, 'danger');
  assert.equal(newWeapon.detail, '切换后 Lv.5 → Lv.4（下降 1）');

  const ownedWeapon = getWeaponGemPickupPreview({
    weaponId: 'combat_knife',
    activeWeaponId: 'basic_knife',
    weaponLevels: { basic_knife: 5, combat_knife: 2 },
    unlockedWeapons: ['basic_knife', 'combat_knife']
  });
  assert.equal(ownedWeapon.mode, 'switch');
  assert.equal(ownedWeapon.targetLevel, 2);
  assert.equal(ownedWeapon.levelDrop, 3);
  assert.equal(ownedWeapon.detail, '切换后 Lv.5 → Lv.2（下降 3）');
});

test('same weapon gem preview clearly promises conversion without a level loss', () => {
  const preview = getWeaponGemPickupPreview({
    weaponId: 'basic_knife',
    activeWeaponId: 'basic_knife',
    weaponLevels: { basic_knife: 5 },
    unlockedWeapons: ['basic_knife']
  });

  assert.equal(preview.mode, 'convert');
  assert.equal(preview.tone, 'safe');
  assert.equal(preview.levelDrop, 0);
  assert.match(preview.detail, /不切换/);
});

test('boss drops rotate weapon branch gems by boss tier', () => {
  const firstBossDrops = getBossGemDrops(5);
  const secondBossDrops = getBossGemDrops(10);

  assert.equal(firstBossDrops.find((drop) => drop.type === 'weapon')?.weaponId, 'combat_knife');
  assert.equal(secondBossDrops.find((drop) => drop.type === 'weapon')?.weaponId, 'pierce_lance');
  assert.equal(firstBossDrops.filter((drop) => drop.type === 'ultimate').length, 2);
  assert.equal(secondBossDrops.filter((drop) => drop.type === 'ultimate').length, 1);
  assert.equal(firstBossDrops.filter((drop) => drop.type === 'shield').length, 2);
  assert.equal(secondBossDrops.filter((drop) => drop.type === 'shield').length, 2);
});

test('enemy gem drop policy is deterministic when random is injected', () => {
  const eliteDrops = getEnemyGemDrops({ rank: 'elite', type: 'sniper' }, () => 0.2);
  assert.deepEqual(eliteDrops, ['ultimate']);

  const hazardDrops = getEnemyGemDrops({ rank: 'hazard', type: 'hazard' }, () => 0.1);
  assert.deepEqual(hazardDrops, ['advanced', 'shield']);

  const timeWarperDrops = getEnemyGemDrops({ rank: 'hazard', type: 'time_warper' }, () => 0.1);
  assert.deepEqual(timeWarperDrops, ['advanced', 'shield']);
});

test('elite enemies can roll rare relic drops before ordinary currency drops', () => {
  const drops = getEnemyGemDrops({ rank: 'elite', type: 'sniper' }, () => 0.01);

  assert.deepEqual(drops, ['relic', 'ultimate']);
});

test('gems can be awarded from combo rewards', () => {
  const gems = { normal: 0, ultimate: 1, advanced: 0, shield: 0 };
  addGems(gems, { normal: 5, ultimate: 2, advanced: 1, shield: 0 });

  assert.deepEqual(gems, { normal: 5, ultimate: 3, advanced: 1, shield: 0 });
});

test('player projectiles damage and remove defeated enemies', () => {
  const projectiles = [{ x: 10, y: 10, width: 6, height: 6, damage: 20, pierceLeft: 1 }];
  const enemies = [{ x: 8, y: 8, width: 20, height: 20, health: 15, maxHealth: 15, rank: 'basic' }];
  const defeated = [];

  resolvePlayerProjectileHits({
    projectiles,
    enemies,
    boss: null,
    onEnemyDefeated: (enemy) => defeated.push(enemy),
    onDamageText: () => {}
  });

  assert.equal(projectiles.length, 0);
  assert.equal(enemies.length, 0);
  assert.equal(defeated.length, 1);
});

test('arc and line projectiles use geometric collision instead of their bounding box', () => {
  const target = { x: 88, y: 88, width: 24, height: 24 };
  assert.equal(projectileIntersectsTarget({
    shape: 'arc',
    centerX: 50,
    centerY: 100,
    arcRadius: 58,
    arcWidth: Math.PI / 2,
    angle: 0
  }, target), true);

  assert.equal(projectileIntersectsTarget({
    shape: 'line',
    startX: 0,
    startY: 0,
    endX: 120,
    endY: 0,
    lineWidth: 8
  }, { x: 50, y: 20, width: 8, height: 8 }), false);
});

test('projectile hit intervals prevent accidental frame-by-frame damage on one target', () => {
  const target = { x: 8, y: 8, width: 20, height: 20, health: 100, maxHealth: 100 };
  const projectile = {
    x: 10,
    y: 10,
    width: 6,
    height: 6,
    damage: 10,
    pierceLeft: 99,
    ageMs: 0,
    hitIntervalMs: 100,
    hitTimes: new Map()
  };

  resolvePlayerProjectileHits({ projectiles: [projectile], enemies: [target], boss: null });
  projectile.ageMs = 50;
  resolvePlayerProjectileHits({ projectiles: [projectile], enemies: [target], boss: null });
  assert.equal(target.health, 90);

  projectile.ageMs = 100;
  resolvePlayerProjectileHits({ projectiles: [projectile], enemies: [target], boss: null });
  assert.equal(target.health, 80);
});

test('chain feedback carries source and target coordinates', () => {
  const effects = [];
  const projectiles = [{
    owner: 'player',
    weaponId: 'thunder_bow',
    x: 10,
    y: 10,
    width: 6,
    height: 6,
    damage: 10,
    pierceLeft: 1,
    chainJumps: 1,
    chainRadius: 80
  }];
  const enemies = [
    { x: 8, y: 8, width: 20, height: 20, health: 100, maxHealth: 100 },
    { x: 48, y: 8, width: 20, height: 20, health: 100, maxHealth: 100 }
  ];

  resolvePlayerProjectileHits({
    projectiles,
    enemies,
    boss: null,
    onImpactEffect: (effect) => effects.push(effect)
  });
  const chain = effects.find((effect) => effect.kind === 'chain');
  assert.ok(chain);
  assert.deepEqual(
    Object.keys(chain).filter((key) => ['sourceX', 'sourceY', 'targetX', 'targetY'].includes(key)).sort(),
    ['sourceX', 'sourceY', 'targetX', 'targetY']
  );
});

test('zone pulse limits prevent persistent fields from over-damaging one target', () => {
  const enemy = { x: 90, y: 90, width: 20, height: 20, health: 100, maxHealth: 100 };
  const zone = {
    x: 70,
    y: 70,
    width: 60,
    height: 60,
    zoneRadius: 30,
    zoneTickMs: 0,
    zonePulseLimit: 2,
    zonePulseCount: 0,
    lastZonePulseAt: -Infinity,
    ageMs: 0,
    damage: 10,
    pierceLeft: 999
  };
  for (const ageMs of [0, 1, 2]) {
    zone.ageMs = ageMs;
    resolvePlayerProjectileHits({ projectiles: [zone], enemies: [enemy], boss: null });
  }
  assert.equal(enemy.health, 80);
});

test('delayed fields cannot damage slow or pull before activation', () => {
  const enemy = { x: 90, y: 90, width: 20, height: 20, health: 100, maxHealth: 100 };
  const zone = {
    x: 70,
    y: 70,
    width: 60,
    height: 60,
    zoneRadius: 30,
    zoneTickMs: 0,
    zonePulseLimit: 1,
    zonePulseCount: 0,
    lastZonePulseAt: -Infinity,
    activationDelayMs: 100,
    ageMs: 99,
    damage: 10,
    slowMs: 500,
    slowMultiplier: 0.5,
    pullRadius: 60,
    pullStrength: 20,
    pierceLeft: 999
  };

  resolvePlayerProjectileHits({ projectiles: [zone], enemies: [enemy], boss: null });
  assert.equal(enemy.health, 100);
  assert.equal(enemy.slowMs, undefined);
  assert.equal(enemy.x, 90);

  zone.ageMs = 100;
  resolvePlayerProjectileHits({ projectiles: [zone], enemies: [enemy], boss: null });
  assert.equal(enemy.health, 90);
  assert.equal(enemy.slowMs, 500);
});

test('near-miss enemy projectiles create a perfect dodge counter window', () => {
  const player = { x: 100, y: 100, width: 20, height: 20, health: 100, shieldCharges: 0, invulnerableMs: 0 };
  const progression = { shieldCharges: 0 };
  const enemyProjectiles = [{
    owner: 'enemy',
    x: 126,
    y: 104,
    width: 8,
    height: 8,
    damage: 20,
    ageMs: 200,
    lifeMs: 2000
  }];
  const dodges = [];

  const outcome = resolveIncomingDamage({
    player,
    progression,
    enemies: [],
    enemyProjectiles,
    boss: null,
    movementDistance: 18,
    onPerfectDodge: (event) => dodges.push(event)
  });

  assert.equal(outcome.dead, false);
  assert.equal(outcome.perfectDodges, 1);
  assert.equal(dodges.length, 1);
  assert.equal(player.counterWindowMs, 900);
  assert.equal(enemyProjectiles.length, 1, 'near-missed projectile should keep flying');
});

test('shield guard reduces player projectile damage while shield is active', () => {
  const projectiles = [{ x: 10, y: 10, width: 6, height: 6, damage: 20, pierceLeft: 1 }];
  const enemies = [{
    x: 8,
    y: 8,
    width: 24,
    height: 24,
    health: 30,
    maxHealth: 30,
    rank: 'elite',
    shieldActive: true,
    shieldDamageReduction: 0.5
  }];

  resolvePlayerProjectileHits({
    projectiles,
    enemies,
    boss: null,
    onDamageText: () => {}
  });

  assert.equal(projectiles.length, 0);
  assert.equal(enemies.length, 1);
  assert.equal(enemies[0].health, 20);
});

test('splitter enemy creates small children when defeated', () => {
  const projectiles = [{ x: 10, y: 10, width: 6, height: 6, damage: 20, pierceLeft: 1 }];
  const enemies = [{
    id: 'splitter-a',
    type: 'splitter',
    name: '分裂者',
    x: 8,
    y: 8,
    width: 26,
    height: 26,
    health: 15,
    maxHealth: 40,
    speed: 80,
    damage: 10,
    rank: 'hazard',
    color: '#44f5ff',
    splitChildren: 2,
    splitGeneration: 0,
    phase: 0
  }];
  const defeated = [];

  resolvePlayerProjectileHits({
    projectiles,
    enemies,
    boss: null,
    onEnemyDefeated: (enemy) => defeated.push(enemy),
    onDamageText: () => {}
  });

  assert.equal(defeated.length, 1);
  assert.equal(enemies.length, 2);
  assert.ok(enemies.every((enemy) => enemy.splitGeneration === 1));
  assert.ok(enemies.every((enemy) => enemy.splitChildren === 0));
  assert.ok(enemies.every((enemy) => enemy.visualScale === 0.62));
  assert.ok(enemies.every((enemy) => enemy.health < defeated[0].maxHealth));
  assert.ok(enemies.every((enemy) => enemy.visual.state === 'idle'));
  assert.notStrictEqual(enemies[0].visual, enemies[1].visual);
  assert.ok(enemies.every((enemy) => enemy.visual.lastX === enemy.x && enemy.visual.lastY === enemy.y));
});
