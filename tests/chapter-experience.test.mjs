import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHAPTER_BEATS, SUPPLY_OFFERS, applySupplyOffer, chapterBeat, createSupplyAltars, isSupplyLevel
} from '../js/game/chapter-experience-data.js';

test('all 55 levels follow encounter, crossfire, supply, elite and boss beats', () => {
  for (let level = 1; level <= 55; level += 1) {
    assert.equal(chapterBeat(level), CHAPTER_BEATS[(level - 1) % 5], `level ${level}`);
    assert.equal(isSupplyLevel(level), level % 5 === 3, `level ${level}`);
  }
  assert.deepEqual([3, 8, 13, 18, 23, 28, 33, 38, 43, 48, 53].filter(isSupplyLevel),
    [3, 8, 13, 18, 23, 28, 33, 38, 43, 48, 53]);
  for (const level of [0, 56, -1, 1.5, Number.NaN]) assert.equal(chapterBeat(level), null);
});

test('supply offers are spatially separated and have distinct real build effects', () => {
  assert.equal(SUPPLY_OFFERS.length, 3);
  assert.equal(new Set(SUPPLY_OFFERS.map(offer => offer.id)).size, 3);
  assert.equal(new Set(SUPPLY_OFFERS.map(offer => offer.x)).size, 3);
  for (const offer of SUPPLY_OFFERS) {
    assert.ok(offer.name && offer.detail && offer.color);
    assert.ok(offer.x > 100 && offer.x < 700);
  }
});

test('each supply altar applies its advertised effect exactly once through the shared state', () => {
  const altars = createSupplyAltars();
  const base = () => ({
    player: { health: 40, maxHealth: 100, shieldCharges: 0 },
    progression: { shieldCharges: 0 },
    afterglow: { remainingMs: 100, capacityMs: 360 },
    afterglowCapacityMs: 360
  });
  const repair = base();
  assert.match(applySupplyOffer(altars[0], repair).message, /35/);
  assert.equal(repair.player.health, 75);

  const capacitor = base();
  assert.equal(applySupplyOffer(altars[1], capacitor).afterglowCapacityMs, 420);
  assert.equal(capacitor.afterglow.remainingMs, 420);

  const guard = base();
  applySupplyOffer(altars[2], guard);
  assert.equal(guard.player.shieldCharges, 1);
  assert.equal(guard.progression.shieldCharges, 1);
  assert.equal(applySupplyOffer(null, base()), null);
});
