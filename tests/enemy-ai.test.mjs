import test from 'node:test';
import assert from 'node:assert/strict';

import { createEnemyShot, healNearbyEnemies, updateEnemies } from '../js/game/enemy-ai-system.js';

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

test('sniper enemy fires when its cooldown expires', () => {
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

  assert.equal(enemyProjectiles.length, 1);
  assert.ok(enemies[0].fireCooldownMs > 1);
});
