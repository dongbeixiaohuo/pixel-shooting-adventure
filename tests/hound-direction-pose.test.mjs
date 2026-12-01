import test from 'node:test';
import assert from 'node:assert/strict';
import { getCharacterAnimationSpec } from '../js/game/character-animation-data.js';
import { CharacterSpriteRenderer } from '../js/game/character-sprite-renderer.js';
import { resolveQuickHoundAttackPose, trackQuickHoundCharge } from '../js/game/hostile-visual-system.js';

for (const id of ['thorn_hound', 'quick_thorn_hound']) {
  test(`${id} faces its locked vertical path and releases its pose`, () => {
    const spec = getCharacterAnimationSpec({ kind: 'enemy', id });
    const entity = { visualId: id, x: 0, y: 0, width: 20, height: 20, health: 10,
      visual: { state: 'idle', facingX: 1, windupMs: 700 },
      attackState: { phase: 'telegraph', elapsedMs: 350, castId: 'cast' },
      attackTelegraphs: [{ visualKind: 'thorn_leap', ageMs: 350, points: [{x: 0, y: 0}, {x: 0, y: -100}] }] };
    const renderer = new CharacterSpriteRenderer(() => ({ complete: true, naturalWidth: 1 }));
    let angle = 0;
    const ctx = { save() {}, restore() {}, translate() {}, scale() {}, rotate(a) { angle = a; }, drawImage() {} };
    const draw = () => { angle = 0; renderer.draw(ctx, entity, { kind: 'enemy', id }); return angle; };
    const up = draw();
    assert.notEqual(up, 0);
    assert.equal(draw(), up, 'unchanged clock freezes the pose');
    entity.attackTelegraphs[0].points[1].y = 100;
    assert.equal(draw(), -up, 'downward and upward travel have distinct poses');
    entity.attackState.phase = 'active';
    const charge = { castId: 'cast', ageMs: 120, vx: 0, vy: -200, lifeMs: 300 };
    trackQuickHoundCharge(entity, charge);
    assert.equal(resolveQuickHoundAttackPose(entity, spec).state, 'attack');
    assert.equal(draw(), up);
    entity.attackState.castId = null;
    assert.equal(resolveQuickHoundAttackPose(entity, spec), null, 'cancelled cast releases charge pose');
    entity.attackState.castId = 'cast';
    entity.visual.state = 'death';
    assert.equal(resolveQuickHoundAttackPose(entity, spec), null);
    entity.visual.state = 'idle';
    charge.expired = true;
    assert.equal(resolveQuickHoundAttackPose(entity, spec), null);
  });
}
