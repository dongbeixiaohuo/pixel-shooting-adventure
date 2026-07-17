import test from 'node:test';
import assert from 'node:assert/strict';

import {
  advanceCharacterVisual,
  advanceDeathVisuals,
  createDeathVisual,
  setCharacterVisualState
} from '../js/game/character-visual-system.js';

test('hurt lock rejects base movement until it expires', () => {
  const entity = { x: 10, y: 0 };

  assert.equal(setCharacterVisualState(entity, 'hurt', 160), true);

  entity.x = 20;
  advanceCharacterVisual(entity, 80);
  assert.equal(entity.visual.state, 'hurt');
  assert.equal(entity.visual.elapsedMs, 80);

  entity.x = 21;
  advanceCharacterVisual(entity, 80);
  assert.equal(entity.visual.state, 'move');
  assert.equal(entity.visual.facingX, 1);
});

test('zero delta does not advance attack elapsed or lock', () => {
  const entity = { x: 4, y: 8 };

  setCharacterVisualState(entity, 'attack', 120);
  advanceCharacterVisual(entity, 0);

  assert.equal(entity.visual.elapsedMs, 0);
  assert.equal(entity.visual.lockMs, 120);
});

test('charger death visual expires at its authored duration', () => {
  const visuals = [createDeathVisual(
    { x: 10, y: 20, width: 32, height: 32, color: '#fff' },
    { kind: 'enemy', id: 'charger' }
  )];

  assert.notEqual(visuals[0], null);
  advanceDeathVisuals(visuals, 359);
  assert.equal(visuals.length, 1);

  advanceDeathVisuals(visuals, 1);
  assert.equal(visuals.length, 0);
});
