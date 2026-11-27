import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTimeRelicDraft,
  createTimeRelicState,
  advanceTimeRelics,
  getTimeRelicEffects,
} from '../js/game/time-relic-system.js';

test('stillness charge releases one bounded burst on real movement, then enters world-time cooldown', () => {
  const state = createTimeRelicState();
  const player = { x: 200, y: 200 };
  for (let index = 0; index < 6; index += 1) {
    const events = advanceTimeRelics(state, {
      relicIds: ['stillness_charge'],
      realDeltaMs: 200,
      worldDeltaMs: 0,
      movementDistance: 0,
      attacking: false,
      hasEnemies: true,
      player,
      worldTimeMs: 0,
    });
    assert.deepEqual(events, []);
  }
  assert.equal(state.stillnessChargeMs, 1200);

  const events = advanceTimeRelics(state, {
    relicIds: ['stillness_charge'],
    realDeltaMs: 16.67,
    worldDeltaMs: 16.67,
    movementDistance: 3.3,
    attacking: false,
    hasEnemies: true,
    player,
    worldTimeMs: 16.67,
  });
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], {
    type: 'stillness_burst',
    x: 200,
    y: 200,
    radius: 140,
    damage: 43,
  });
  assert.equal(state.stillnessChargeMs, 0);
  assert.equal(state.cooldowns.stillness_charge, 6016.67);

  const repeated = advanceTimeRelics(state, {
    relicIds: ['stillness_charge'],
    realDeltaMs: 16.67,
    worldDeltaMs: 16.67,
    movementDistance: 3.3,
    attacking: false,
    hasEnemies: true,
    player,
    worldTimeMs: 33.34,
  });
  assert.deepEqual(repeated, []);
});

test('restart echo fires at the last frozen position only after an observed pause', () => {
  const state = createTimeRelicState();
  const frozenPlayer = { x: 160, y: 180 };
  advanceTimeRelics(state, {
    relicIds: ['restart_echo'],
    realDeltaMs: 250,
    worldDeltaMs: 0,
    movementDistance: 0,
    attacking: false,
    hasEnemies: true,
    player: frozenPlayer,
    worldTimeMs: 0,
  });
  const events = advanceTimeRelics(state, {
    relicIds: ['restart_echo'],
    realDeltaMs: 20,
    worldDeltaMs: 20,
    movementDistance: 4,
    attacking: false,
    hasEnemies: true,
    player: { x: 220, y: 180 },
    worldTimeMs: 20,
  });
  assert.deepEqual(events, [{
    type: 'restart_echo',
    x: 160,
    y: 180,
    radius: 84,
    damage: 16,
  }]);
  assert.equal(state.cooldowns.restart_echo, 1820);
});
test('afterglow cell extends capacity and recharge without changing other relic schools', () => {
  const state = createTimeRelicState();
  assert.deepEqual(getTimeRelicEffects(state, []), {
    afterglowCapacityBonusMs: 0,
    afterglowRechargeMultiplier: 1,
  });
  assert.deepEqual(getTimeRelicEffects(state, ['afterglow_cell']), {
    afterglowCapacityBonusMs: 240,
    afterglowRechargeMultiplier: 1.75,
  });
});

test('pressure cycle builds bounded sustained-fire damage and cools while actions continue', () => {
  const state = createTimeRelicState();
  const step = (attacking, worldDeltaMs) => advanceTimeRelics(state, {
    relicIds: ['pressure_cycle'], realDeltaMs: worldDeltaMs, worldDeltaMs,
    movementDistance: 0, attacking, hasEnemies: true,
    player: { x: 100, y: 100 }, worldTimeMs: 2000,
  });
  step(true, 600);
  assert.ok(Math.abs(getTimeRelicEffects(state, ['pressure_cycle']).attackDamageMultiplier - 1.175) < 1e-9);
  step(true, 1200);
  assert.equal(state.attackHeatMs, 1200);
  assert.equal(getTimeRelicEffects(state, ['pressure_cycle']).attackDamageMultiplier, 1.35);
  step(false, 600);
  assert.equal(state.attackHeatMs, 900);
});

test('dodge capacitor converts each perfect dodge into skill and afterglow recovery', () => {
  const state = createTimeRelicState();
  const events = advanceTimeRelics(state, {
    relicIds: ['dodge_capacitor'], realDeltaMs: 16, worldDeltaMs: 16,
    movementDistance: 4, attacking: false, hasEnemies: true,
    perfectDodgeCount: 1, player: { x: 100, y: 100 }, worldTimeMs: 1000,
  });
  assert.deepEqual(events, [{
    type: 'dodge_capacitor', skillCooldownReductionMs: 900, afterglowRestoreMs: 120,
  }]);
  assert.deepEqual(advanceTimeRelics(state, {
    relicIds: ['dodge_capacitor'], realDeltaMs: 16, worldDeltaMs: 16,
    movementDistance: 0, attacking: false, hasEnemies: true,
    perfectDodgeCount: 0, player: { x: 100, y: 100 }, worldTimeMs: 1016,
  }), []);
});

test('path fold rewards revisiting an older real position instead of stationary farming', () => {
  const state = createTimeRelicState();
  const input = (player, worldTimeMs) => ({
    relicIds: ['path_fold'],
    realDeltaMs: 16,
    worldDeltaMs: 16,
    movementDistance: 3,
    attacking: false,
    hasEnemies: true,
    player,
    worldTimeMs,
  });
  assert.deepEqual(advanceTimeRelics(state, input({ x: 100, y: 100 }, 16)), []);
  assert.deepEqual(advanceTimeRelics(state, input({ x: 400, y: 100 }, 1000)), []);
  const events = advanceTimeRelics(state, input({ x: 106, y: 100 }, 2000));
  assert.deepEqual(events, [{
    type: 'path_fold',
    x: 100,
    y: 100,
    radius: 96,
    damage: 22,
    skillCooldownReductionMs: 600,
  }]);
  assert.equal(state.cooldowns.path_fold, 4400);

  state.path = [];
  assert.deepEqual(advanceTimeRelics(state, {
    ...input({ x: 100, y: 100 }, 4400),
    worldDeltaMs: 0,
    movementDistance: 0,
  }), []);
});

test('relic draft offers three unowned relics and dries up at the collection boundary', () => {
  const draft = createTimeRelicDraft(['stillness_charge'], () => 0.5);
  assert.equal(draft.length, 3);
  assert.equal(new Set(draft).size, 3);
  assert.ok(!draft.includes('stillness_charge'));
  const remaining = createTimeRelicDraft([
    'stillness_charge', 'restart_echo', 'afterglow_cell', 'pressure_cycle', 'dodge_capacitor',
  ]);
  assert.deepEqual(remaining, ['path_fold']);
  assert.deepEqual(createTimeRelicDraft([...remaining, 'stillness_charge', 'restart_echo', 'afterglow_cell', 'pressure_cycle', 'dodge_capacitor']), []);
});
