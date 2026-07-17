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

test('locked visual states enforce priority without mutating rejected transitions', () => {
  const entity = { x: 10, y: 20 };

  setCharacterVisualState(entity, 'hurt', 160);
  advanceCharacterVisual(entity, 40);
  const lockedHurt = { state: 'hurt', elapsedMs: 40, lockMs: 120 };

  assert.equal(setCharacterVisualState(entity, 'move', 500), false);
  assert.deepEqual(
    { state: entity.visual.state, elapsedMs: entity.visual.elapsedMs, lockMs: entity.visual.lockMs },
    lockedHurt
  );

  for (const state of ['missing', 'constructor']) {
    assert.equal(setCharacterVisualState(entity, state, 500), false, state);
    assert.deepEqual(
      { state: entity.visual.state, elapsedMs: entity.visual.elapsedMs, lockMs: entity.visual.lockMs },
      lockedHurt,
      state
    );
  }

  assert.equal(setCharacterVisualState(entity, 'phase', 80), true);
  assert.deepEqual(
    { state: entity.visual.state, elapsedMs: entity.visual.elapsedMs, lockMs: entity.visual.lockMs },
    { state: 'phase', elapsedMs: 0, lockMs: 120 }
  );

  assert.equal(setCharacterVisualState(entity, 'death', 200), true);
  assert.deepEqual(
    { state: entity.visual.state, elapsedMs: entity.visual.elapsedMs, lockMs: entity.visual.lockMs },
    { state: 'death', elapsedMs: 0, lockMs: 200 }
  );

  assert.equal(setCharacterVisualState(entity, 'move', 0, { force: true }), true);
  assert.deepEqual(
    { state: entity.visual.state, elapsedMs: entity.visual.elapsedMs, lockMs: entity.visual.lockMs },
    { state: 'move', elapsedMs: 0, lockMs: 200 }
  );
});

test('charger death visual expires at its authored duration', () => {
  const entity = {
    x: 10,
    y: 20,
    width: 32,
    height: 30,
    color: '#fff',
    rotation: 0.25,
    facingX: 1,
    visual: { facingX: -1 }
  };
  const deathVisual = createDeathVisual(entity, { kind: 'enemy', id: 'charger' });

  assert.notEqual(deathVisual, null);
  assert.deepEqual(
    {
      kind: deathVisual.kind,
      id: deathVisual.id,
      x: deathVisual.x,
      y: deathVisual.y,
      width: deathVisual.width,
      height: deathVisual.height,
      color: deathVisual.color,
      rotation: deathVisual.rotation,
      durationMs: deathVisual.durationMs
    },
    {
      kind: 'enemy',
      id: 'charger',
      x: 10,
      y: 20,
      width: 32,
      height: 30,
      color: '#fff',
      rotation: 0.25,
      durationMs: 360
    }
  );
  assert.deepEqual(deathVisual.visual, {
    state: 'death',
    elapsedMs: 0,
    lockMs: 0,
    facingX: -1,
    lastX: 10,
    lastY: 20
  });

  entity.x = 99;
  entity.visual.facingX = 1;
  assert.equal(deathVisual.x, 10);
  assert.equal(deathVisual.visual.facingX, -1);
  assert.equal(createDeathVisual(entity, { kind: 'enemy', id: 'unknown' }), null);

  const visuals = [deathVisual];

  advanceDeathVisuals(visuals, 359);
  assert.equal(visuals.length, 1);

  advanceDeathVisuals(visuals, 1);
  assert.equal(visuals.length, 0);
});

test('death visual updates preserve list identity and remove adjacent expirations', () => {
  const subject = { kind: 'enemy', id: 'charger' };
  const survivor = createDeathVisual({ x: 1, y: 1 }, subject);
  const expiredFirst = createDeathVisual({ x: 2, y: 2 }, subject);
  const expiredSecond = createDeathVisual({ x: 3, y: 3 }, subject);
  expiredFirst.visual.elapsedMs = 359;
  expiredSecond.visual.elapsedMs = 359;
  const visuals = [survivor, expiredFirst, expiredSecond];
  const elapsedBeforeNoOp = visuals.map((entry) => entry.visual.elapsedMs);

  assert.strictEqual(advanceDeathVisuals(visuals, 0), visuals);
  assert.strictEqual(advanceDeathVisuals(visuals, -1), visuals);
  assert.deepEqual(visuals.map((entry) => entry.visual.elapsedMs), elapsedBeforeNoOp);

  assert.strictEqual(advanceDeathVisuals(visuals, 1), visuals);
  assert.deepEqual(visuals, [survivor]);
  assert.equal(survivor.visual.elapsedMs, 1);
});
