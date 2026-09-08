import test from 'node:test';
import assert from 'node:assert/strict';
import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';
import { spawnHostileActionEntities, updateHostileAttackEntity } from '../js/game/hostile-attack-system.js';
import { updateProjectiles } from '../js/game/motion-system.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

function spawnZone(profileId, patternId, actionIndex, target = { x: 600, y: 300 }) {
  const profile = getHostileAttackProfile(profileId), pattern = profile.patterns[patternId];
  const source = { id: profileId, x: 380, y: 280, width: 40, height: 40, damage: 20 };
  const [zone] = spawnHostileActionEntities({
    source, profile, pattern, action: pattern.actions[actionIndex], actionIndex,
    state: { castId: 'force-cast', targetSnapshot: target, history: [] },
    frame: { projectiles: [], player: { x: target.x - 10, y: target.y - 10, width: 20, height: 20 } },
    allocateEntityId: () => 1
  });
  assert.equal(zone.primitive, 'zone');
  return zone;
}

for (const [profile, pattern, index, y] of [
  ['fallen_star_twins', 'north_tide', 0, 0],
  ['fallen_star_twins', 'south_tide', 0, 572],
  ['null_regent', 'gravity_gate_final', 1, 0]
]) {
  test(`${profile}/${pattern}: gravity cannot pull the player's full body through the arena edge`, () => {
    const zone = spawnZone(profile, pattern, index);
    const player = { x: 200, y, width: 36, height: 28 };
    const before = { ...player };
    updateHostileAttackEntity(zone, 300, player);
    assert.deepEqual(player, before);
  });
}

for (const [direction, target, position] of [
  ['left', { x: 600, y: 300 }, { x: 0, y: 290 }],
  ['right', { x: 200, y: 300 }, { x: 780, y: 290 }],
  ['up', { x: 400, y: 500 }, { x: 390, y: 0 }],
  ['down', { x: 400, y: 100 }, { x: 390, y: 580 }]
]) {
  test(`null knight reverse pull ${direction} stops at the arena boundary`, () => {
    const zone = spawnZone('null_knight', 'axis_break', 1, target);
    const player = { ...position, width: 20, height: 20 };
    const before = { ...player };
    updateHostileAttackEntity(zone, 360, player);
    assert.deepEqual(player, before);
  });
}

test('multiple active pull sources stay bounded through the actual projectile update', () => {
  const zones = Array.from({ length: 3 }, () => spawnZone('fallen_star_twins', 'north_tide', 0));
  const player = { x: 200, y: 1, width: 20, height: 20 };
  updateProjectiles(zones, 300, player);
  assert.equal(player.y, 0);
  assert.equal(player.x, 200);
});

test('an interior pull preserves authored strength, while stopped or exhausted fields do not move the player', () => {
  const zone = spawnZone('fallen_star_twins', 'north_tide', 0);
  const player = { x: 200, y: 150, width: 20, height: 20 };
  updateHostileAttackEntity(zone, 300, player);
  assert.ok(Math.abs(player.y - 126.6) < 1e-9);
  const afterPull = { ...player };
  updateHostileAttackEntity(zone, 0, player);
  assert.deepEqual(player, afterPull, 'a frozen world cannot integrate force');
  zone.damageExhausted = true;
  updateHostileAttackEntity(zone, 50, player);
  assert.deepEqual(player, afterPull, 'an exhausted field cannot integrate force');
  const safe = { x: 200, y: 500, width: 20, height: 20 };
  updateHostileAttackEntity(spawnZone('fallen_star_twins', 'north_tide', 0), 300, safe);
  assert.equal(safe.y, 500, 'the lower safe half must remain unaffected');
});

test('a pull at the edge never turns the next idle engine frame into player movement', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  engine.enemies = engine.enemies.slice(0, 1); engine.boss = null;
  engine.enemies[0].attackInitialDelayMs = 100000;
  engine.enemies[0].familyAbilityEnabled = false;
  engine.player.x = 200; engine.player.y = 0; engine.player.invulnerableMs = 100000;
  const zone = spawnZone('fallen_star_twins', 'north_tide', 0);
  engine.enemyProjectiles = [zone];
  engine.input.setVirtualMovement(1, 0);
  engine.update(300);
  assert.equal(engine.state, 'playing');
  assert.equal(engine.player.y, 0, 'the complete engine must finish its update inside the arena');
  engine.input.setVirtualMovement(0, 0);
  const before = { x: engine.player.x, y: engine.player.y, worldMs: engine.worldTimeMs };
  engine.update(16);
  assert.equal(engine.lastMovementDistance, 0);
  assert.deepEqual({ x: engine.player.x, y: engine.player.y, worldMs: engine.worldTimeMs }, before);
});
