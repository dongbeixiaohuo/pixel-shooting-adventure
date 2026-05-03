import test from 'node:test';
import assert from 'node:assert/strict';

import { updateGems, updateProjectiles } from '../js/game/motion-system.js';

test('projectiles move by velocity and expired projectiles are removed', () => {
  const projectiles = [
    { x: 0, y: 0, vx: 100, vy: 50, width: 4, height: 4, lifeMs: 1000, ageMs: 0 },
    { x: 0, y: 0, vx: 0, vy: 0, width: 4, height: 4, lifeMs: 10, ageMs: 0 }
  ];

  updateProjectiles(projectiles, 100, { x: 0, y: 0, width: 20, height: 20 });

  assert.equal(projectiles.length, 1);
  assert.equal(projectiles[0].x, 10);
  assert.equal(projectiles[0].y, 5);
  assert.equal(projectiles[0].lifeMs, 900);
});

test('returning projectile turns back toward the player after half life', () => {
  const projectiles = [
    { x: 200, y: 0, vx: 100, vy: 0, width: 4, height: 4, lifeMs: 1000, ageMs: 1200, returns: true }
  ];
  const player = { x: 0, y: 0, width: 20, height: 20 };

  updateProjectiles(projectiles, 100, player);

  assert.ok(projectiles[0].vx < 0);
  assert.ok(projectiles[0].vy > 0);
});

test('nearby gems rotate and move toward the player', () => {
  const gems = [{ x: 80, y: 0, width: 10, height: 10, rotation: 0 }];
  const player = { x: 0, y: 0, width: 20, height: 20 };

  updateGems(gems, 100, player);

  assert.ok(gems[0].rotation > 0);
  assert.ok(gems[0].x < 80);
});
