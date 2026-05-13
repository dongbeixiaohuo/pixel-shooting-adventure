import test from 'node:test';
import assert from 'node:assert/strict';

import { createEnemyShot, healNearbyEnemies, updateBoss, updateEnemies } from '../js/game/enemy-ai-system.js';

const threat = { modifiers: { enemyAggression: 1 } };

test('enemy shot is aimed from source center toward player center', () => {
  const shot = createEnemyShot(
    { x: 90, y: 90, width: 20, height: 20 },
    { x: 190, y: 90, width: 20, height: 20 },
    200,
    10,
    '#fff'
  );

  assert.equal(shot.damage, 10);
  assert.ok(shot.vx > 0);
  assert.equal(Math.round(shot.vy), 0);
});

test('support healing affects nearby enemies and caps at max health', () => {
  const source = { x: 0, y: 0 };
  const nearby = { x: 30, y: 0, health: 95, maxHealth: 100 };
  const far = { x: 300, y: 0, health: 50, maxHealth: 100 };

  const healed = healNearbyEnemies(source, [source, nearby, far]);
  assert.equal(healed, 1);
  assert.equal(nearby.health, 100);
  assert.equal(far.health, 50);
});

test('sniper enemy telegraphs before firing', () => {
  const enemies = [{
    type: 'sniper',
    x: 400,
    y: 100,
    width: 20,
    height: 20,
    speed: 0,
    damage: 16,
    fireCooldownMs: 1,
    phase: 0
  }];
  const enemyProjectiles = [];

  updateEnemies({
    enemies,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 16,
    enemyProjectiles
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.equal(enemies[0].telegraph.kind, 'sniper');
  assert.ok(enemies[0].telegraph.chargeMs > 0);

  updateEnemies({
    enemies,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: enemies[0].telegraph.chargeMs,
    enemyProjectiles
  });

  assert.equal(enemyProjectiles.length, 1);
  assert.equal(enemies[0].telegraph, null);
  assert.ok(enemies[0].fireCooldownMs > 1);
});

test('shield guard toggles shield state based on player distance', () => {
  const enemies = [{
    type: 'shield_guard',
    x: 400,
    y: 100,
    width: 30,
    height: 30,
    speed: 0,
    damage: 13,
    shieldActive: false,
    phase: 0
  }];

  updateEnemies({
    enemies,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 16,
    enemyProjectiles: []
  });

  assert.equal(enemies[0].shieldActive, true);
});

test('slow status reduces enemy movement and expires over time', () => {
  const slowed = [{
    type: 'basic',
    x: 400,
    y: 100,
    width: 20,
    height: 20,
    speed: 120,
    damage: 10,
    phase: 0,
    slowMs: 120,
    slowMultiplier: 0.4
  }];
  const normal = [{
    type: 'basic',
    x: 400,
    y: 100,
    width: 20,
    height: 20,
    speed: 120,
    damage: 10,
    phase: 0
  }];
  const player = { x: 100, y: 100, width: 20, height: 20 };

  updateEnemies({ enemies: slowed, player, threat, deltaMs: 100, enemyProjectiles: [] });
  updateEnemies({ enemies: normal, player, threat, deltaMs: 100, enemyProjectiles: [] });

  assert.ok(slowed[0].x > normal[0].x);
  assert.equal(slowed[0].slowMs, 20);

  updateEnemies({ enemies: slowed, player, threat, deltaMs: 40, enemyProjectiles: [] });

  assert.equal(slowed[0].slowMs, 0);
});

test('time warper telegraphs before firing a marked slow projectile', () => {
  const enemies = [{
    type: 'time_warper',
    x: 400,
    y: 100,
    width: 28,
    height: 28,
    speed: 0,
    damage: 11,
    fireCooldownMs: 1,
    phase: 0
  }];
  const enemyProjectiles = [];

  updateEnemies({
    enemies,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 16,
    enemyProjectiles
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.equal(enemies[0].telegraph.kind, 'time_warp');

  updateEnemies({
    enemies,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: enemies[0].telegraph.chargeMs,
    enemyProjectiles
  });

  assert.equal(enemyProjectiles.length, 1);
  assert.equal(enemyProjectiles[0].timeWarp, true);
  assert.equal(enemyProjectiles[0].width, 18);
  assert.ok(Math.hypot(enemyProjectiles[0].vx, enemyProjectiles[0].vy) < 200);
});

test('rhythm gatekeeper telegraphs before firing its volley', () => {
  const boss = createTestBoss({ fireCooldownMs: 1 });
  const enemyProjectiles = [];

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 16,
    worldTimeMs: 0,
    level: 5,
    theme: { enemyColor: '#ffcd54' },
    timeState: { actionPulseMs: 0 }
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.ok(boss.telegraphs.length >= 3);

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: boss.telegraphs[0].chargeMs,
    worldTimeMs: boss.telegraphs[0].chargeMs,
    level: 5,
    theme: { enemyColor: '#ffcd54' },
    timeState: { actionPulseMs: 0 }
  });

  assert.ok(enemyProjectiles.length >= 3);
  assert.deepEqual(boss.telegraphs, []);
});

test('rhythm gatekeeper gains extra charge from action pulses', () => {
  const boss = createTestBoss({ fireCooldownMs: 500 });

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles: [],
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 100,
    worldTimeMs: 100,
    level: 5,
    theme: { enemyColor: '#ffcd54' },
    timeState: { actionPulseMs: 80 }
  });

  assert.ok(boss.fireCooldownMs < 400);
});

function createTestBoss(overrides = {}) {
  return {
    name: '藤冠猎手',
    rank: 'boss',
    archetype: 'rhythm_gatekeeper',
    x: 700,
    y: 240,
    width: 72,
    height: 72,
    health: 350,
    maxHealth: 350,
    damage: 20,
    color: '#ffcd54',
    phase: 1,
    fireCooldownMs: 900,
    summonCooldownMs: 4200,
    rotation: 0,
    telegraphs: [],
    ...overrides
  };
}
