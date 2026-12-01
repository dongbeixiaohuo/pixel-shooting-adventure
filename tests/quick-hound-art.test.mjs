import test from 'node:test';
import assert from 'node:assert/strict';

import { QUICK_THORN_HOUND_VISUAL_ID } from '../js/game/character-animation-data.js';
import { CharacterSpriteRenderer } from '../js/game/character-sprite-renderer.js';
import { createDeathVisual } from '../js/game/character-visual-system.js';
import { buildEncounter } from '../js/game/encounter-system.js';
import { HostileAttackDirector } from '../js/game/hostile-attack-system.js';
import { setHostileVisualState } from '../js/game/hostile-visual-system.js';
import { updateProjectiles } from '../js/game/motion-system.js';
import { getQuickAttackProfile } from '../js/game/quick-attack-data.js';
import { buildQuickEncounter } from '../js/game/quick-run-system.js';

const houndSubject = { kind: 'enemy', id: QUICK_THORN_HOUND_VISUAL_ID };

test('only ordinary quick stage one selects the new hound art', () => {
  const challenge = { day: '2026-09-06', ruleVersion: 1 };
  const quick = buildQuickEncounter(1, 0);
  const daily = buildQuickEncounter(1, 0, undefined, challenge, { combatPacing: true });
  assert.equal(quick.enemies[0].visualId, QUICK_THORN_HOUND_VISUAL_ID);
  assert.equal(daily.enemies[0].visualId, 'thorn_hound');
  for (const key of ['type', 'behaviorType', 'width', 'height', 'damage', 'maxHealth', 'speed', 'attackProfileId']) {
    assert.equal(quick.enemies[0][key], daily.enemies[0][key], key);
  }
  for (let pack = 0; pack < 4; pack += 1) {
    const { enemies } = buildQuickEncounter(1, pack, undefined, null, { combatPacing: true });
    assert.ok(enemies.every((enemy) => enemy.visualId === QUICK_THORN_HOUND_VISUAL_ID));
    assert.ok(enemies.every((enemy) => (enemy.visualScale ?? 1) === (enemy.quickFodder ? 0.65 : 1)));
  }
  assert.equal(buildQuickEncounter(2).enemies[0].visualId, 'vine_duelist');
  assert.ok(buildEncounter({ level: 1, mode: 'normal' }).enemies
    .every((enemy) => enemy.visualId !== QUICK_THORN_HOUND_VISUAL_ID));
});

test('the hound draws its crouch and pounce from the live warning and charge', () => {
  const [hound] = buildQuickEncounter(1).enemies;
  const player = { x: 0, y: hound.y, width: 24, height: 24 };
  const director = new HostileAttackDirector({ profileLookup: getQuickAttackProfile });
  const frame = { sources: [hound], player, projectiles: [] };
  const renderer = new CharacterSpriteRenderer(() => ({ complete: true, naturalWidth: 384 }));
  let drawn;
  let mirrored;
  const ctx = {
    save() {},
    translate() {},
    rotate() {},
    scale(x) { mirrored = x === -1; },
    drawImage(_image, x, y) { drawn = [x, y]; },
    restore() {}
  };
  const spriteFrame = (entity = hound) => {
    mirrored = false;
    assert.equal(renderer.draw(ctx, { ...entity }, houndSubject), true);
    return { drawn, mirrored };
  };
  const tick = (deltaMs) => director.update({ ...frame, deltaMs });
  const advanceCharge = (deltaMs) => updateProjectiles(frame.projectiles, deltaMs, player, {
    targets: [hound],
    onExpire: (entity) => director.onEntityRemoved(entity)
  });

  assert.equal(setHostileVisualState(hound, 'attack'), false, 'touch damage does not create a visual pounce');
  assert.deepEqual(spriteFrame().drawn, [0, 0]);
  tick(1400);
  assert.equal(frame.projectiles.length, 0);
  assert.deepEqual(spriteFrame(), { drawn: [0, 112], mirrored: true });
  tick(640);
  assert.deepEqual(spriteFrame(), { drawn: [192, 112], mirrored: true });

  // Player crosses the hound after the target is locked. The artwork follows the actual charge.
  player.x = hound.x + 240;
  hound.facingX = hound.visual.facingX = 1;
  tick(360);
  const [charge] = frame.projectiles;
  assert.equal(charge.visualKind, 'thorn_leap');
  assert.equal(charge.primitive, 'charge');
  assert.ok(charge.vx < 0);
  assert.equal(hound.attackTelegraphs.length, 0);
  assert.deepEqual(spriteFrame(), { drawn: [0, 168], mirrored: true });
  advanceCharge(235);
  assert.deepEqual(spriteFrame(), { drawn: [192, 168], mirrored: true });
  advanceCharge(120);
  assert.deepEqual(spriteFrame(), { drawn: [288, 168], mirrored: true });
  advanceCharge(105);
  assert.equal(frame.projectiles.length, 0);
  assert.deepEqual(spriteFrame(), { drawn: [0, 0], mirrored: false });

  setHostileVisualState(hound, 'hurt');
  assert.deepEqual(spriteFrame().drawn, [0, 224]);
  const death = createDeathVisual(hound, houndSubject);
  assert.equal(death.durationMs, 360);
  assert.deepEqual(spriteFrame(death).drawn, [0, 280]);
});
