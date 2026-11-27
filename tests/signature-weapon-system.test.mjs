import test from 'node:test';
import assert from 'node:assert/strict';

import {
  absorbIntoSingularities,
  guideRecalledBlades,
  recordSpearTrack,
  requestBladeRecall
} from '../js/game/signature-weapon-system.js';

test('a second attack recalls only airborne blades and strengthens their return', () => {
  const young = { weaponId: 'basic_knife', ageMs: 20, damage: 4 };
  const blade = { weaponId: 'basic_knife', ageMs: 100, damage: 4, pierceLeft: 1 };
  const other = { weaponId: 'combat_knife', ageMs: 100 };
  assert.equal(requestBladeRecall([young, blade, other]), 1);
  assert.equal(blade.recalling, true);
  assert.equal(blade.damage, 6);
  assert.equal(blade.pierceLeft, 3);
  assert.equal(young.recalling, undefined);
  assert.equal(requestBladeRecall([blade]), 0, 'one blade cannot be empowered twice');
  assert.equal(blade.damage, 6);
});

test('recalled blades home toward the player and are collected at the body', () => {
  const player = { x: 90, y: 90, width: 20, height: 20 };
  const blade = { recalling: true, x: 290, y: 96, width: 8, height: 8, vx: -100, vy: 0 };
  guideRecalledBlades([blade], player);
  assert.ok(blade.vx < -520 || blade.vx === -520);
  assert.equal(blade.vy, 0);
  blade.x = 98;
  guideRecalledBlades([blade], player);
  assert.equal(blade.removed, true);
});

test('a singularity absorbs real hostile shots into bounded damage and blast growth', () => {
  const singularity = { weaponId: 'singularity_lotus', persistentType: 'singularity', ageMs: 280,
    x: 96, y: 96, width: 8, height: 8, damage: 10, blastRadius: 20 };
  const inside = { x: 120, y: 100, width: 4, height: 4, damage: 2 };
  const outside = { x: 400, y: 100, width: 4, height: 4 };
  const absorbed = absorbIntoSingularities([singularity], [inside, outside]);
  assert.deepEqual(absorbed, [inside]);
  assert.equal(inside.removed, true);
  assert.equal(outside.removed, undefined);
  assert.equal(singularity.storedShots, 1);
  assert.equal(singularity.blastRadius, 24);
  assert.equal(singularity.damage, 10.4);
  assert.deepEqual(absorbIntoSingularities([singularity], [inside, outside]), []);
});

test('time spear retains exactly the latest three aimed tracks', () => {
  let tracks = [];
  for (let index = 0; index < 5; index += 1) tracks = recordSpearTrack(tracks, { id: index });
  assert.deepEqual(tracks.map(track => track.id), [2, 3, 4]);
});
