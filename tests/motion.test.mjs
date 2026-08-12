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

test('uncollected gems keep drifting and leave the map instead of becoming permanent clutter', () => {
  const gems = [{
    x: 400,
    y: 300,
    width: 12,
    height: 12,
    rotation: 0,
    vx: 80,
    vy: 0
  }];
  const distantPlayer = { x: 0, y: 0, width: 20, height: 20 };

  updateGems(gems, 1000, distantPlayer);
  assert.equal(gems[0].x, 480);

  updateGems(gems, 5000, distantPlayer);
  assert.equal(gems.length, 0);
});

test('gem magnetism overrides outward drift once the player enters pickup range', () => {
  const gems = [{
    x: 80,
    y: 0,
    width: 10,
    height: 10,
    rotation: 0,
    vx: 120,
    vy: 0
  }];
  const player = { x: 0, y: 0, width: 20, height: 20 };

  updateGems(gems, 100, player);

  assert.ok(gems[0].x < 80);
});

test('motion samples bounded trails, bottle height, and expiration callbacks', () => {
  const expired = [];
  const projectiles = [{
    x: 0,
    y: 0,
    vx: 100,
    vy: 0,
    width: 6,
    height: 6,
    ageMs: 0,
    lifeMs: 100,
    maxLifeMs: 100,
    pierceLeft: 1,
    trail: [],
    trailMaxSegments: 3,
    arcHeight: 30
  }];

  updateProjectiles(projectiles, 50, { x: 0, y: 0, width: 20, height: 20 }, {
    onExpire: (entry) => expired.push(entry)
  });
  assert.ok(projectiles[0].visualOffsetY < 0);
  assert.ok(projectiles[0].trail.length <= 3);

  updateProjectiles(projectiles, 60, { x: 0, y: 0, width: 20, height: 20 }, {
    onExpire: (entry) => expired.push(entry)
  });
  assert.equal(projectiles.length, 0);
  assert.equal(expired.length, 1);
});

test('spiral motion offsets its base path and returning projectiles expose inbound phase', () => {
  const spiral = [{
    x: 0,
    y: 0,
    vx: 100,
    vy: 0,
    width: 6,
    height: 6,
    ageMs: 0,
    lifeMs: 1000,
    maxLifeMs: 1000,
    pierceLeft: 1,
    spiralAmplitude: 24,
    spiralPhase: Math.PI / 4
  }];
  updateProjectiles(spiral, 100, { x: 0, y: 0, width: 20, height: 20 });
  assert.ok(Math.hypot(spiral[0].visualOffsetX ?? 0, spiral[0].visualOffsetY ?? 0) > 0);

  const returning = [{
    x: 200,
    y: 0,
    vx: 100,
    vy: 0,
    width: 4,
    height: 4,
    lifeMs: 400,
    maxLifeMs: 1000,
    ageMs: 600,
    returns: true,
    returnPhase: 'outbound',
    pierceLeft: 2,
    hitTimes: new Map([['old', 1]])
  }];
  updateProjectiles(returning, 16, { x: 0, y: 0, width: 20, height: 20 });
  assert.equal(returning[0].returnPhase, 'inbound');
  assert.equal(returning[0].hitTimes.size, 0);
});
