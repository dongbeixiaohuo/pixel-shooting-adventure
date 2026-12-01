import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHARACTER_ANIMATION_SPECS,
  getCharacterAnimationDuration,
  getCharacterAnimationSpec,
  resolveCharacterAnimationFrame
} from '../js/game/character-animation-data.js';
import { WEAPON_ORDER } from '../js/core/weapon-system.js';
import { BOSS_MINION_DEFINITIONS } from '../js/game/boss-ecosystem-data.js';

const playerSpec = () => ({
  size: [48, 48],
  grid: [6, 6],
  draw: [48, 48],
  anchor: { x: 24, y: 43 },
  states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
});

const expectedSpecs = {
  ...Object.fromEntries(WEAPON_ORDER.map((weaponId) => [`player:${weaponId}`, playerSpec()])),
  'enemy:quick_thorn_hound': {
    size: [96, 56],
    grid: [4, 6],
    draw: [88, 51],
    anchor: { x: 48, y: 49 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
  },
  'enemy:charger': {
    size: [32, 32],
    grid: [4, 6],
    draw: [58, 58],
    anchor: { x: 16, y: 29 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
  },
  'enemy:dodger': {
    size: [32, 32],
    grid: [4, 6],
    draw: [52, 52],
    anchor: { x: 16, y: 29 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
  },
  'enemy:sniper': {
    size: [32, 32],
    grid: [4, 6],
    draw: [56, 56],
    anchor: { x: 16, y: 29 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
  },
  'enemy:tank': {
    size: [48, 48],
    grid: [4, 6],
    draw: [76, 76],
    anchor: { x: 24, y: 43 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
  },
  'enemy:speedster': {
    size: [32, 32],
    grid: [4, 6],
    draw: [48, 48],
    anchor: { x: 16, y: 29 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
  },
  'enemy:support': {
    size: [40, 40],
    grid: [4, 6],
    draw: [58, 58],
    anchor: { x: 20, y: 36 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
  },
  'enemy:shield_guard': {
    size: [48, 48],
    grid: [4, 6],
    draw: [72, 72],
    anchor: { x: 24, y: 43 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
  },
  'enemy:hazard': {
    size: [40, 40],
    grid: [4, 6],
    draw: [62, 62],
    anchor: { x: 20, y: 36 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
  },
  'enemy:splitter': {
    size: [40, 40],
    grid: [4, 6],
    draw: [58, 58],
    anchor: { x: 20, y: 36 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
  },
  'enemy:time_warper': {
    size: [40, 40],
    grid: [4, 6],
    draw: [62, 62],
    anchor: { x: 20, y: 36 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'death']
  },
  'boss:rhythm_gatekeeper': {
    size: [96, 96],
    grid: [8, 7],
    draw: [96, 96],
    anchor: { x: 48, y: 86 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
  },
  'boss:forest_guardian': {
    size: [128, 128],
    grid: [8, 7],
    draw: [128, 128],
    anchor: { x: 64, y: 118 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
  },
  'boss:helion': {
    size: [128, 128],
    grid: [8, 7],
    draw: [118, 124],
    anchor: { x: 64, y: 118 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
  },
  'boss:mnemosyne': {
    size: [128, 128],
    grid: [8, 7],
    draw: [148, 112],
    anchor: { x: 64, y: 118 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
  },
  'boss:atlas_gatekeeper': {
    size: [128, 128],
    grid: [8, 7],
    draw: [136, 136],
    anchor: { x: 64, y: 118 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
  },
  'boss:vulcan_executor': {
    size: [128, 128],
    grid: [8, 7],
    draw: [138, 138],
    anchor: { x: 64, y: 118 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
  },
  'boss:null_regent': {
    size: [128, 128],
    grid: [8, 7],
    draw: [136, 148],
    anchor: { x: 64, y: 118 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
  },
  'boss:solar_sniper_array': {
    size: [128, 128],
    grid: [8, 7],
    draw: [152, 112],
    anchor: { x: 64, y: 118 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
  },
  'boss:seventh_anchor': {
    size: [128, 128],
    grid: [8, 7],
    draw: [138, 138],
    anchor: { x: 64, y: 118 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
  },
  'boss:fallen_star_twins': {
    size: [128, 128],
    grid: [8, 7],
    draw: [130, 146],
    anchor: { x: 64, y: 118 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
  },
  'boss:null_vanguard': {
    size: [128, 128],
    grid: [8, 7],
    draw: [142, 132],
    anchor: { x: 64, y: 118 },
    states: ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
  }
};

test('visual slice declares exact logical sizes and required states', () => {
  assert.equal(Object.isFrozen(CHARACTER_ANIMATION_SPECS), true);
  assert.equal(
    Object.keys(CHARACTER_ANIMATION_SPECS).length,
    Object.keys(expectedSpecs).length + BOSS_MINION_DEFINITIONS.length
  );

  for (const [key, expected] of Object.entries(expectedSpecs)) {
    const spec = CHARACTER_ANIMATION_SPECS[key];

    assert.deepEqual([spec.frameWidth, spec.frameHeight], expected.size, `${key} frame size`);
    assert.deepEqual([spec.columns, spec.rows], expected.grid, `${key} grid`);
    assert.deepEqual([spec.drawWidth, spec.drawHeight], expected.draw, `${key} draw size`);
    assert.deepEqual(spec.anchor, expected.anchor, `${key} anchor`);
    assert.deepEqual(Object.keys(spec.states), expected.states, `${key} states`);
  }
});

test('animation resolver loops idle and falls back to idle for unknown states', () => {
  const subject = { kind: 'player', weaponId: 'basic_knife' };
  const first = resolveCharacterAnimationFrame({ ...subject, state: 'idle', elapsedMs: 0 });
  const wrapped = resolveCharacterAnimationFrame({ ...subject, state: 'idle', elapsedMs: 640 });
  const fallback = resolveCharacterAnimationFrame({ ...subject, state: 'missing', elapsedMs: 160 });

  assert.equal(first.frameIndex, 0);
  assert.equal(wrapped.frameIndex, 0);
  assert.equal(wrapped.sourceX, 0);
  assert.equal(fallback.state, 'idle');
  assert.equal(fallback.frameIndex, 1);
});

test('animation resolver rejects inherited state names', () => {
  const subject = { kind: 'player', weaponId: 'basic_knife', elapsedMs: 160 };

  for (const state of ['constructor', 'toString']) {
    const frame = resolveCharacterAnimationFrame({ ...subject, state });
    assert.equal(frame.state, 'idle', state);
    assert.equal(frame.frameIndex, 1, state);
  }
});

test('animation duration rejects inherited state names', () => {
  const subject = { kind: 'player', weaponId: 'basic_knife' };

  for (const state of ['constructor', 'toString']) {
    assert.equal(getCharacterAnimationDuration(subject, state), 0, state);
  }
});

test('animation resolver clamps death on its final source position', () => {
  const playerDeath = resolveCharacterAnimationFrame({
    kind: 'player', weaponId: 'basic_knife', state: 'death', elapsedMs: 9999
  });
  const bossDeath = resolveCharacterAnimationFrame({
    kind: 'boss', id: 'rhythm_gatekeeper', state: 'death', elapsedMs: 9999
  });

  assert.deepEqual(
    {
      frameIndex: playerDeath.frameIndex,
      sourceX: playerDeath.sourceX,
      sourceY: playerDeath.sourceY
    },
    { frameIndex: 5, sourceX: 5 * 48, sourceY: 5 * 48 }
  );
  assert.deepEqual(
    {
      frameIndex: bossDeath.frameIndex,
      sourceX: bossDeath.sourceX,
      sourceY: bossDeath.sourceY
    },
    { frameIndex: 7, sourceX: 7 * 96, sourceY: 6 * 96 }
  );
});

test('the full weapon and enemy rosters resolve while unknown subjects return null', () => {
  for (const weaponId of WEAPON_ORDER) {
    const spec = getCharacterAnimationSpec({ kind: 'player', weaponId });
    assert.equal(spec.weaponId, weaponId);
    assert.equal(spec.image, `assets/sprites/characters/hunter-${weaponId.replaceAll('_', '-')}.png`);
    assert.ok(resolveCharacterAnimationFrame({ kind: 'player', weaponId, state: 'attack' }));
  }

  for (const minion of BOSS_MINION_DEFINITIONS) {
    const variant = CHARACTER_ANIMATION_SPECS[`enemy:${minion.id}`];
    const base = CHARACTER_ANIMATION_SPECS[`enemy:${minion.baseType}`];
    assert.ok(variant, minion.id);
    assert.deepEqual(
      [variant.frameWidth, variant.frameHeight, variant.drawWidth, variant.drawHeight],
      [base.frameWidth, base.frameHeight, base.drawWidth, base.drawHeight],
      minion.id
    );
    assert.deepEqual(Object.keys(variant.states), Object.keys(base.states), minion.id);
  }
  assert.equal(getCharacterAnimationSpec({ kind: 'enemy', id: 'dodger' }).id, 'dodger');
  for (const minion of BOSS_MINION_DEFINITIONS) {
    assert.equal(getCharacterAnimationSpec({ kind: 'enemy', id: minion.id }).id, minion.id);
  }
  assert.equal(getCharacterAnimationSpec({ kind: 'enemy', id: 'missing' }), null);
  assert.equal(resolveCharacterAnimationFrame({ kind: 'player', weaponId: 'missing' }), null);
  assert.equal(getCharacterAnimationDuration({ kind: 'enemy', id: 'charger' }, 'death'), 360);
  assert.equal(getCharacterAnimationDuration({ kind: 'enemy', id: 'charger' }, 'missing'), 0);
});

test('enemy roles form a readable visual size hierarchy around the player', () => {
  const drawSize = (id) => CHARACTER_ANIMATION_SPECS[`enemy:${id}`].drawHeight;
  const enemyDrawSizes = Object.values(CHARACTER_ANIMATION_SPECS)
    .filter((spec) => spec.kind === 'enemy')
    .map((spec) => spec.drawHeight);

  assert.ok(drawSize('speedster') >= CHARACTER_ANIMATION_SPECS['player:basic_knife'].drawHeight);
  assert.ok(drawSize('dodger') > drawSize('speedster'));
  assert.ok(drawSize('charger') > drawSize('dodger'));
  assert.ok(drawSize('hazard') > drawSize('charger'));
  assert.ok(drawSize('shield_guard') > drawSize('hazard'));
  assert.ok(drawSize('tank') > drawSize('shield_guard'));
  assert.ok(CHARACTER_ANIMATION_SPECS['boss:rhythm_gatekeeper'].drawHeight > drawSize('tank'));
  assert.ok(new Set(enemyDrawSizes).size >= 7);
});
