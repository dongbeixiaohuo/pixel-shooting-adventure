import assert from 'node:assert/strict';
import test from 'node:test';

import {
  measureBalanceSuite,
  measureWeaponMatrix,
  simulateEconomyTrial,
  simulateWeaponDuel
} from '../scripts/combat-balance-sim.mjs';
import { TimeController } from '../js/core/time-controller.js';

test('production combat sampler is deterministic and resolves a real projectile kill', () => {
  const options = {
    weaponId: 'basic_knife',
    weaponLevel: 1,
    targetRank: 'normal',
    seed: 0x12345678
  };
  const first = simulateWeaponDuel(options);
  const second = simulateWeaponDuel(options);

  assert.deepEqual(second, first);
  assert.equal(first.killed, true);
  assert.equal(first.censored, false);
  assert.ok(first.hits > 0);
  assert.ok(first.attacks > 0);
  assert.ok(first.ttkSeconds > 0);
});

test('all weapon, level and target-rank combinations produce real TTK samples', () => {
  const metrics = measureWeaponMatrix({ samples: 1 });

  assert.equal(metrics.length, 15 * 3 * 2);
  assert.equal(metrics.every((entry) => Number.isFinite(entry.value)), true);
  assert.equal(metrics.every((entry) => entry.details.censored === 0), true);
});

test('economy sampler uses deterministic encounter drops and production upgrade costs', () => {
  const first = simulateEconomyTrial({ seed: 0xabcdef01, maxLevel: 25 });
  const second = simulateEconomyTrial({ seed: 0xabcdef01, maxLevel: 25 });

  assert.deepEqual(second, first);
  assert.ok(first.maxLevels.weapon >= 1 && first.maxLevels.weapon <= 26);
  assert.ok(first.weaponShortfallAtLevel5 >= 0);
});

test('sustained stationary fire causes backlash without advancing world time', () => {
  const time = new TimeController({ stillnessGraceMs: 100, stationaryBacklashDamage: 2 });
  let damage = 0;

  for (let elapsed = 0; elapsed < 1300; elapsed += 20) {
    time.recordShot();
    const state = time.update(20, { movementDistance: 0 });
    damage += state.stationaryBacklashDamage;
    assert.equal(state.worldDeltaMs, 0);
  }

  assert.equal(damage, 2);
  assert.equal(time.worldTimeMs, 0);
  const moving = time.update(20, { movementDistance: 4 });
  assert.equal(moving.stationaryBacklashDamage, 0);
});

test('committed production balance converges every measured target', () => {
  const result = measureBalanceSuite();
  const failures = result.metrics.filter((entry) => !entry.converged);

  assert.deepEqual(failures, []);
  assert.equal(result.summary.converged, result.summary.total);
  assert.equal(result.summary.total, 108);
});
