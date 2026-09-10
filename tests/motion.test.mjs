import test from 'node:test';
import assert from 'node:assert/strict';

import { ATTACK_PRIMITIVE, COUNTER_KIND, HOSTILE_ATTACK_PROFILES, defineAction } from '../js/game/hostile-attack-data.js';
import * as hostileAttackSystem from '../js/game/hostile-attack-system.js';
import { updateGems, updateProjectiles } from '../js/game/motion-system.js';

function hostileProjectile(primitive = ATTACK_PRIMITIVE.AIMED, params = {}) {
  const action = defineAction({
    primitive,
    counterKind: COUNTER_KIND.PARRY,
    visualKind: `${primitive}-motion-test`,
    damageShare: 1,
    params
  });
  return hostileAttackSystem.spawnHostileActionEntities({
    source: { id: 'motion-source', x: -4, y: -4, width: 8, height: 8, damage: 10 },
    profile: { id: 'motion-profile' },
    pattern: { id: 'motion-pattern', threatCost: 1, fullScreen: false },
    action,
    actionIndex: 0,
    state: { castId: 'motion-cast', targetSnapshot: { x: 100, y: 0 }, history: [] },
    frame: { projectiles: [] },
    allocateEntityId: () => 1
  })[0];
}

function hostileProjectilesForFrame(primitive, params, projectiles, allocateEntityId) {
  const action = defineAction({
    primitive,
    counterKind: COUNTER_KIND.PARRY,
    visualKind: `${primitive}-capacity-test`,
    damageShare: 1,
    params
  });
  return hostileAttackSystem.spawnHostileActionEntities({
    source: { id: 'capacity-source', x: -4, y: -4, width: 8, height: 8, damage: 10 },
    profile: { id: 'capacity-profile' },
    pattern: { id: 'capacity-pattern', threatCost: 1, fullScreen: false },
    action,
    actionIndex: 0,
    state: { castId: 'capacity-cast', targetSnapshot: { x: 100, y: 0 }, history: [] },
    frame: { projectiles },
    allocateEntityId
  });
}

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

test('mixed legacy and hostile projectiles each move exactly once with legacy semantics unchanged', () => {
  const legacy = { x: 0, y: 0, vx: 100, vy: 50, width: 4, height: 4, lifeMs: 1000, ageMs: 0 };
  const hostile = hostileProjectile(ATTACK_PRIMITIVE.AIMED, { speed: 100, lifeMs: 1000, size: 8 });
  hostile.x = 0;
  hostile.y = 0;
  hostile.vx = 100;
  hostile.vy = 50;
  const projectiles = [legacy, hostile];

  updateProjectiles(projectiles, 100, { x: 0, y: 0, width: 20, height: 20 });

  assert.deepEqual({ x: legacy.x, y: legacy.y, ageMs: legacy.ageMs, lifeMs: legacy.lifeMs }, {
    x: 10, y: 5, ageMs: 100, lifeMs: 900
  });
  assert.deepEqual({ x: hostile.x, y: hostile.y, ageMs: hostile.ageMs, lifeMs: hostile.lifeMs }, {
    x: 10, y: 5, ageMs: 100, lifeMs: 900
  });
});

test('hostile life, explicit expiration, and invalid motion notify once with a reason', () => {
  const reasons = [];
  const ended = hostileProjectile(ATTACK_PRIMITIVE.AIMED, { speed: 100, lifeMs: 10, size: 8 });
  const explicit = hostileProjectile(ATTACK_PRIMITIVE.AIMED, { speed: 100, lifeMs: 1000, size: 8 });
  explicit.attackEntityId = 'hae-explicit';
  explicit.expired = true;
  explicit.expiredReason = 'source-defeated';
  const expired = hostileProjectile(ATTACK_PRIMITIVE.AIMED, { speed: 100, lifeMs: 1000, size: 8 });
  expired.attackEntityId = 'hae-expired';
  expired.expired = true;
  const invalid = hostileProjectile(ATTACK_PRIMITIVE.AIMED, { speed: 100, lifeMs: 1000, size: 8 });
  invalid.attackEntityId = 'hae-invalid';
  invalid.vx = Number.NaN;
  const projectiles = [ended, explicit, expired, invalid];
  const onExpire = (entity, reason) => reasons.push([entity.attackEntityId, reason]);

  updateProjectiles(projectiles, 10, { x: 0, y: 0, width: 20, height: 20 }, { onExpire });
  updateProjectiles(projectiles, 10, { x: 0, y: 0, width: 20, height: 20 }, { onExpire });

  assert.deepEqual(projectiles, []);
  assert.deepEqual(Object.fromEntries(reasons), {
    'hae-1': 'life-ended',
    'hae-explicit': 'source-defeated',
    'hae-expired': 'expired',
    'hae-invalid': 'invalid-motion'
  });
});

test('split children append after iteration and do not move in their birth frame', () => {
  const parent = hostileProjectile(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 450,
    childCount: 4,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  });
  const projectiles = [parent];
  const expired = [];

  updateProjectiles(projectiles, 450, { x: 0, y: 0, width: 20, height: 20 }, {
    onExpire: (entity, reason) => expired.push([entity.attackEntityId, reason])
  });

  assert.equal(projectiles.length, 4);
  assert.deepEqual(expired, [[parent.attackEntityId, 'split']]);
  assert.ok(projectiles.every((child) => child.ageMs === 0 && child.lifeMs >= 800));
  const birthPositions = projectiles.map((child) => ({ x: child.x, y: child.y }));

  updateProjectiles(projectiles, 100, { x: 0, y: 0, width: 20, height: 20 });
  assert.ok(projectiles.every((child, index) => (
    child.ageMs === 100
    && (child.x !== birthPositions[index].x || child.y !== birthPositions[index].y)
  )));
});

test('split capacity stays atomic while the parent expiration callback re-enters spawning', () => {
  const projectiles = [];
  let nextEntityId = 1;
  const [parent] = hostileProjectilesForFrame(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 0,
    childCount: 159,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  }, projectiles, () => nextEntityId++);
  projectiles.push(parent);
  let acceptedAimed = 0;
  let splitExpirations = 0;
  const onExpire = (entity, reason) => {
    if (reason !== 'split') return;
    splitExpirations += 1;
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const aimed = hostileProjectilesForFrame(ATTACK_PRIMITIVE.AIMED, {
        speed: 300,
        lifeMs: 2000,
        size: 8
      }, projectiles, () => nextEntityId++);
      if (aimed === null) break;
      acceptedAimed += aimed.length;
      projectiles.push(...aimed);
    }
  };

  updateProjectiles(projectiles, 0, { x: 0, y: 0, width: 20, height: 20 }, { onExpire });

  assert.equal(splitExpirations, 1);
  assert.equal(acceptedAimed, 1);
  assert.equal(projectiles.length, 160);
  assert.equal(new Set(projectiles.map((entity) => entity.attackEntityId)).size, 160);
  assert.ok(projectiles.every((entity) => !Object.hasOwn(entity, 'splitChildrenPending')));

  const ids = projectiles.map((entity) => entity.attackEntityId);
  updateProjectiles(projectiles, 0, { x: 0, y: 0, width: 20, height: 20 }, { onExpire });
  assert.equal(splitExpirations, 1);
  assert.deepEqual(projectiles.map((entity) => entity.attackEntityId), ids);
});

test('split pending slots remain visible while child expiration callbacks re-enter spawning', () => {
  const projectiles = [];
  let nextEntityId = 1;
  const [parent] = hostileProjectilesForFrame(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 0,
    childCount: 159,
    childSpeed: 260,
    lifeMs: 1000,
    size: 12
  }, projectiles, () => nextEntityId++);
  projectiles.push(parent);
  let childExpirations = 0;
  let acceptedAimed = 0;
  const onExpire = (_entity, reason) => {
    if (reason !== 'life-ended') return;
    childExpirations += 1;
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const aimed = hostileProjectilesForFrame(ATTACK_PRIMITIVE.AIMED, {
        speed: 300,
        lifeMs: 2000,
        size: 8
      }, projectiles, () => nextEntityId++);
      if (aimed === null) break;
      acceptedAimed += aimed.length;
      projectiles.push(...aimed);
    }
  };

  updateProjectiles(projectiles, 1000, { x: 0, y: 0, width: 20, height: 20 }, { onExpire });

  assert.equal(childExpirations, 159);
  assert.equal(acceptedAimed, 1);
  assert.equal(projectiles.length, 1);
  assert.equal(new Set(projectiles.map((entity) => entity.attackEntityId)).size, 1);
});

test('split children that exhaust life in the remaining frame expire once without being appended', () => {
  const parent = hostileProjectile(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 450,
    childCount: 4,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  });
  const projectiles = [parent];
  const expired = [];
  const onExpire = (entity, reason) => expired.push([entity.attackEntityId, reason]);

  updateProjectiles(projectiles, 3000, { x: 0, y: 0, width: 20, height: 20 }, { onExpire });
  assert.deepEqual(projectiles, []);
  assert.equal(expired.length, 5);
  assert.deepEqual(expired.map((entry) => entry[1]).sort(), [
    'life-ended', 'life-ended', 'life-ended', 'life-ended', 'split'
  ]);

  updateProjectiles(projectiles, 0, { x: 0, y: 0, width: 20, height: 20 }, { onExpire });
  assert.equal(expired.length, 5);
});

test('boss transition fade neither moves nor collides and expires at zero', () => {
  const entity = hostileProjectile(ATTACK_PRIMITIVE.AIMED, { speed: 100, lifeMs: 1000, size: 8 });
  entity.fadeMs = 100;
  entity.expired = true;
  entity.lifeMs = 0;
  entity.collides = false;
  const start = { x: entity.x, y: entity.y, ageMs: entity.ageMs, lifeMs: entity.lifeMs };
  const projectiles = [entity];
  const reasons = [];

  updateProjectiles(projectiles, 50, { x: 0, y: 0, width: 20, height: 20 }, {
    onExpire: (expired, reason) => reasons.push([expired, reason])
  });
  assert.equal(projectiles.length, 1);
  assert.deepEqual({ x: entity.x, y: entity.y, ageMs: entity.ageMs, lifeMs: entity.lifeMs }, start);
  assert.equal(entity.collides, false);
  assert.equal(entity.fadeMs, 50);

  updateProjectiles(projectiles, 50, { x: 0, y: 0, width: 20, height: 20 }, {
    onExpire: (expired, reason) => reasons.push([expired, reason])
  });
  assert.equal(projectiles.length, 0);
  assert.equal(reasons.length, 1);
  assert.equal(reasons[0][0], entity);
  assert.equal(reasons[0][1], 'boss-phase-transition');
});

test('chapter 6 recorded and reverse tide paths are independent point-for-point copies', () => {
  const history = Array.from({ length: 20 }, (_, index) => ({ x: 40 + index * 30, y: 60 + index * 20 }));
  const before = structuredClone(history);
  const bounded = before.slice(-8);
  const profile = HOSTILE_ATTACK_PROFILES.mnemosyne;
  const state = { castId: 'memory-tide-cast', targetSnapshot: { x: 110, y: 210 }, history };
  const frame = { projectiles: [] };
  let nextEntityId = 1;
  const spawn = (patternId) => {
    const pattern = profile.patterns[patternId];
    return hostileAttackSystem.spawnHostileActionEntities({
      source: { id: 'mnemosyne-source', x: 700, y: 260, w: 40, h: 40, damage: 100 },
      profile,
      pattern,
      action: pattern.actions[0],
      actionIndex: 0,
      state,
      frame,
      allocateEntityId: () => nextEntityId++
    });
  };

  const recorded = spawn('record_tide');
  const reversed = spawn('reverse_tide');
  assert.deepEqual(recorded[0].path, bounded);
  assert.deepEqual(reversed[0].path, bounded.toReversed());
  assert.deepEqual(history, before);
  assert.notEqual(recorded[0].path, history);
  assert.notEqual(reversed[0].path, recorded[0].path);
  for (let index = 0; index < bounded.length; index += 1) {
    assert.notEqual(recorded[0].path[index], history[history.length - bounded.length + index]);
    assert.notEqual(reversed[0].path[index], history[history.length - 1 - index]);
  }
  for (let entityIndex = 0; entityIndex < recorded.length; entityIndex += 1) {
    if (entityIndex > 0) assert.notEqual(recorded[entityIndex].path, recorded[0].path);
    for (let pointIndex = 0; pointIndex < bounded.length; pointIndex += 1) {
      assert.notEqual(recorded[entityIndex].path[pointIndex], history[history.length - bounded.length + pointIndex]);
      if (entityIndex > 0) assert.notEqual(recorded[entityIndex].path[pointIndex], recorded[0].path[pointIndex]);
    }
  }
});

test('chapter 7 north and south tides pull in opposite bounded directions for one second', () => {
  const profile = HOSTILE_ATTACK_PROFILES.fallen_star_twins;
  const simulate = (patternId, parts, initialY = patternId === 'south_tide' ? 400 : 200) => {
    const pattern = profile.patterns[patternId];
    const source = { id: `${patternId}-source`, x: 700, y: 260, w: 40, h: 40, damage: 100 };
    const player = { x: 100, y: initialY, width: 20, height: 20 };
    const projectiles = [];
    const entities = hostileAttackSystem.spawnHostileActionEntities({
      source,
      profile,
      pattern,
      action: pattern.actions[0],
      actionIndex: 0,
      state: { castId: `${patternId}-cast`, targetSnapshot: { x: 110, y: initialY + 10 }, history: [] },
      frame: { player, sources: [source], projectiles },
      allocateEntityId: () => `${patternId}-zone`
    });
    projectiles.push(...entities);
    assert.equal(hostileAttackSystem.commitHostileSpawnReservation(entities), true);
    for (const deltaMs of parts) {
      updateProjectiles(projectiles, deltaMs, player, { projectiles });
    }
    return player.y - initialY;
  };

  const northWhole = simulate('north_tide', [1000]);
  const northPulses = simulate('north_tide', Array.from({ length: 10 }, () => 100));
  const southWhole = simulate('south_tide', [1000]);
  const southPulses = simulate('south_tide', Array.from({ length: 10 }, () => 100));

  assert.ok(Number.isFinite(northWhole) && Number.isFinite(northPulses));
  assert.ok(Number.isFinite(southWhole) && Number.isFinite(southPulses));
  assert.ok(northWhole < 0 && northPulses < 0);
  assert.ok(southWhole > 0 && southPulses > 0);
  assert.ok(Math.abs(northWhole) <= 90 && Math.abs(northPulses) <= 90);
  assert.ok(Math.abs(southWhole) <= 90 && Math.abs(southPulses) <= 90);
  assert.ok(Math.abs(northWhole - northPulses) < 1e-9);
  assert.ok(Math.abs(southWhole - southPulses) < 1e-9);
  for (const parts of [[1000], Array.from({ length: 10 }, () => 100)]) {
    assert.equal(simulate('north_tide', parts, 400), 0, 'south half is outside the north tide');
    assert.equal(simulate('south_tide', parts, 200), 0, 'north half is outside the south tide');
  }
});
