import assert from 'node:assert/strict';
import test from 'node:test';

import {
  measureBalanceSuite,
  measureWeaponMatrix,
  simulateEconomyTrial,
  simulateWeaponDuel
} from '../scripts/combat-balance-sim.mjs';
import { getActionTimeMs } from '../js/core/action-cost-table.js';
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

test('stationary firing advances world time for both the shot pulse and held input', () => {
  const time = new TimeController();
  time.queueActionTime(getActionTimeMs('shoot'));

  const released = time.update(16.67, { movementDistance: 0, actionActive: true });
  const held = time.update(16.67, { movementDistance: 0, actionActive: true });
  const idle = time.update(16.67, { movementDistance: 0, actionActive: false });

  assert.equal(released.actionPulseMs, 36);
  assert.equal(released.worldDeltaMs, 36);
  assert.equal(held.worldDeltaMs, 16.67);
  assert.equal(idle.worldDeltaMs, 0);
  assert.equal(time.worldTimeMs, 52.67);
});

test('committed production balance converges every measured target', () => {
  const result = measureBalanceSuite();
  const failures = result.metrics.filter((entry) => !entry.converged);

  assert.deepEqual(failures, []);
  assert.equal(result.summary.converged, result.summary.total);
  assert.equal(result.summary.total, 108);
});
