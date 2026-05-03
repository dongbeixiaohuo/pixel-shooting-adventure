import test from 'node:test';
import assert from 'node:assert/strict';

import { TimeController } from '../js/core/time-controller.js';
import { calculateThreat } from '../js/core/threat-system.js';
import { createProjectiles, getWeaponStats, tryEvolveWeapon } from '../js/core/weapon-system.js';
import { applyUpgrade, createPlayerProgression } from '../js/core/progression.js';
import { ComboTracker } from '../js/core/combo-tracker.js';

test('world time advances only while movement input is active', () => {
  const time = new TimeController();

  const frozen = time.update(100, { moving: false, sprinting: false });
  assert.equal(frozen.scale, 0);
  assert.equal(frozen.label, '时间静止');
  assert.equal(time.worldTimeMs, 0);

  const flowing = time.update(100, { moving: true, sprinting: false });
  assert.equal(flowing.scale, 1);
  assert.equal(flowing.label, '时间流动中...');
  assert.equal(time.worldTimeMs, 100);

  const sprinting = time.update(100, { moving: true, sprinting: true });
  assert.equal(sprinting.scale, 1.35);
  assert.equal(time.worldTimeMs, 235);
});

test('stillness pressure accumulates without advancing world time', () => {
  const time = new TimeController({ stillnessGraceMs: 500 });

  time.update(400, { moving: false });
  assert.equal(time.worldTimeMs, 0);
  assert.equal(time.pressure, 0);

  time.update(300, { moving: false });
  assert.equal(time.worldTimeMs, 0);
  assert.equal(time.pressure, 0.2);

  time.update(100, { moving: true });
  assert.equal(time.pressure, 0);
});

test('threat score increases with boss, elites, projectiles, and time pressure', () => {
  const low = calculateThreat({
    level: 1,
    enemies: [{ rank: 'basic' }],
    projectiles: [],
    boss: null,
    timePressure: 0
  });

  const high = calculateThreat({
    level: 16,
    enemies: [
      { rank: 'elite' },
      { rank: 'elite' },
      { rank: 'basic' },
      { rank: 'support' },
      { rank: 'hazard' }
    ],
    projectiles: Array.from({ length: 24 }, () => ({})),
    boss: { phase: 2 },
    timePressure: 4
  });

  assert.ok(low.score >= 0 && low.score <= 10);
  assert.ok(high.score > low.score);
  assert.ok(high.score <= 10);
  assert.ok(high.modifiers.playerSpeedMultiplier > low.modifiers.playerSpeedMultiplier);
  assert.ok(high.modifiers.enemyAggression > low.modifiers.enemyAggression);
  assert.ok(high.visuals.shake > low.visuals.shake);
});

test('weapon levels add damage, speed, and capped multishot projectiles', () => {
  const stats = getWeaponStats('basic_knife', 5);

  assert.equal(stats.damage, 25);
  assert.equal(stats.projectileSpeed, 1200);
  assert.equal(stats.projectileCount, 3);

  const bullets = createProjectiles({
    weaponId: 'basic_knife',
    level: 5,
    origin: { x: 100, y: 200 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  });

  assert.equal(bullets.length, 3);
  assert.deepEqual(bullets.map((bullet) => bullet.damage), [25, 25, 25]);
  assert.ok(bullets[0].vy < bullets[1].vy);
  assert.ok(bullets[2].vy > bullets[1].vy);
});

test('weapon evolution requires the paired catalyst and max weapon level', () => {
  assert.equal(tryEvolveWeapon('basic_knife', 4, ['attack_core']), null);
  assert.equal(tryEvolveWeapon('basic_knife', 5, []), null);

  const evolved = tryEvolveWeapon('basic_knife', 5, ['attack_core']);
  assert.equal(evolved.id, 'wind_blade_array');
  assert.equal(evolved.name, '疾风刀阵');
});

test('upgrades consume the correct gem type and refuse unaffordable upgrades', () => {
  const progression = createPlayerProgression();
  const gems = { normal: 5, ultimate: 1, advanced: 0, shield: 0 };

  const speedUpgrade = applyUpgrade(progression, gems, 'speed');
  assert.equal(speedUpgrade.applied, true);
  assert.equal(gems.normal, 2);
  assert.equal(progression.speedLevel, 2);
  assert.ok(progression.speed > 200);

  const failedHealthUpgrade = applyUpgrade(progression, gems, 'health');
  assert.equal(failedHealthUpgrade.applied, false);
  assert.equal(gems.advanced, 0);
  assert.equal(progression.maxHealth, 100);
});

test('combo tracker grants milestone rewards and resets after the combo window', () => {
  const combo = new ComboTracker({ windowMs: 3000 });
  let reward = null;

  for (let i = 0; i < 4; i += 1) {
    reward = combo.recordKill(1000 + i * 100);
    assert.equal(reward, null);
  }

  reward = combo.recordKill(1500);
  assert.deepEqual(reward, { normal: 2, ultimate: 0, advanced: 0, shield: 0 });
  assert.equal(combo.count, 5);

  combo.update(4601);
  assert.equal(combo.count, 0);
});
