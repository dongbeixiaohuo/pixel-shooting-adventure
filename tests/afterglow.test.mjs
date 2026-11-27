import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AFTERGLOW_BASE_MS,
  createAfterglowState,
  advanceAfterglow,
} from '../js/game/afterglow-system.js';

test('afterglow starts full and ordinary world-time movement does not consume it', () => {
  const state = createAfterglowState();
  const result = advanceAfterglow(state, {
    worldDeltaMs: 50,
    realDeltaMs: 50,
    hasPlayerProjectiles: true,
  });
  assert.equal(result.projectileDeltaMs, 50);
  assert.equal(result.capacityMs, AFTERGLOW_BASE_MS);
  assert.equal(state.remainingMs, AFTERGLOW_BASE_MS);
});

test('frozen projectiles consume only the remaining afterglow and then hold position', () => {
  const state = createAfterglowState();
  const first = advanceAfterglow(state, {
    worldDeltaMs: 0,
    realDeltaMs: 100,
    hasPlayerProjectiles: true,
  });
  assert.equal(first.projectileDeltaMs, 100);
  assert.equal(state.remainingMs, 260);

  state.remainingMs = 40;
  const exhausted = advanceAfterglow(state, {
    worldDeltaMs: 0,
    realDeltaMs: 100,
    hasPlayerProjectiles: true,
  });
  assert.equal(exhausted.projectileDeltaMs, 40);
  assert.equal(state.remainingMs, 0);

  const held = advanceAfterglow(state, {
    worldDeltaMs: 0,
    realDeltaMs: 100,
    hasPlayerProjectiles: true,
  });
  assert.equal(held.projectileDeltaMs, 0);
  assert.equal(held.afterglowActive, false);
});

test('world action recharges afterglow without resetting it on each shot', () => {
  const state = createAfterglowState();
  state.remainingMs = 0;
  advanceAfterglow(state, {
    worldDeltaMs: 100,
    realDeltaMs: 100,
    hasPlayerProjectiles: true,
  });
  assert.equal(state.remainingMs, 35);
  advanceAfterglow(state, {
    worldDeltaMs: 0,
    realDeltaMs: 100,
    hasPlayerProjectiles: true,
  });
  assert.equal(state.remainingMs, 0);
});

test('an empty battlefield does not drain afterglow and relic bonuses have explicit caps', () => {
  const state = createAfterglowState();
  const idle = advanceAfterglow(state, {
    worldDeltaMs: 0,
    realDeltaMs: 100,
    hasPlayerProjectiles: false,
    capacityBonusMs: 240,
  });
  assert.equal(idle.projectileDeltaMs, 0);
  assert.equal(idle.capacityMs, 600);
  assert.equal(state.remainingMs, 360);

  state.remainingMs = 590;
  advanceAfterglow(state, {
    worldDeltaMs: 100,
    realDeltaMs: 100,
    hasPlayerProjectiles: true,
    capacityBonusMs: 240,
    rechargeMultiplier: 2,
  });
  assert.equal(state.remainingMs, 600);
});
