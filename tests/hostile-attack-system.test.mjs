import test from 'node:test';
import assert from 'node:assert/strict';

import { HostileThreatBudget } from '../js/game/hostile-attack-system.js';

test('threat budget enforces normal and boss limits plus one full-screen cast', () => {
  const budget = new HostileThreatBudget();

  assert.equal(budget.reserve({ castId: 'a', cost: 4, fullScreen: true }), true);
  assert.equal(budget.reserve({ castId: 'b', cost: 4, fullScreen: true }), false);
  assert.equal(budget.reserve({ castId: 'heavy', cost: 2 }), false);

  for (let index = 0; index < 12; index += 1) {
    assert.equal(budget.reserve({ castId: `light-${index}`, cost: 1 }), true);
  }
  assert.equal(budget.reserve({ castId: 'light-overflow', cost: 1 }), false);

  budget.setBossMode(true);
  for (let index = 0; index < 6; index += 1) {
    assert.equal(budget.reserve({ castId: `boss-light-${index}`, cost: 1 }), true);
  }
  assert.equal(budget.reserved, 22);
  assert.equal(budget.reserve({ castId: 'boss-overflow', cost: 1 }), false);
});

test('a full-screen cast waits for existing heavy casts to finish', () => {
  const budget = new HostileThreatBudget();

  assert.equal(budget.reserve({ castId: 'heavy', cost: 2 }), true);
  assert.equal(budget.reserve({ castId: 'wall', cost: 4, fullScreen: true }), false);
  assert.equal(budget.release('heavy'), true);
  assert.equal(budget.reserve({ castId: 'wall', cost: 4, fullScreen: true }), true);
});

test('reservation release is idempotent and reset clears every token', () => {
  const budget = new HostileThreatBudget();

  assert.equal(budget.reserve({ castId: 'cast', cost: 3 }), true);
  assert.equal(budget.release('cast'), true);
  assert.equal(budget.release('cast'), false);
  assert.equal(budget.reserved, 0);

  assert.equal(budget.reserve({ castId: 'fullscreen', cost: 4, fullScreen: true }), true);
  budget.reset();
  assert.equal(budget.reserved, 0);
  assert.equal(budget.fullScreenCastId, null);
  assert.equal(budget.reservations.size, 0);
});
