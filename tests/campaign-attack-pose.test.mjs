import assert from 'node:assert/strict';
import test from 'node:test';
import { getCharacterAnimationSpec } from '../js/game/character-animation-data.js';
import { CharacterSpriteRenderer } from '../js/game/character-sprite-renderer.js';
import { buildEncounter } from '../js/game/encounter-system.js';
import { HostileAttackDirector } from '../js/game/hostile-attack-system.js';
import { advanceHostileVisual, setHostileVisualState } from '../js/game/hostile-visual-system.js';

// Check the frame submitted to canvas. A sprite sheet can contain perfect
// anticipation art while the live director only ever displays its idle row.
for (const kind of ['enemy', 'boss']) {
  test(`chapter ${kind} shows the live windup, freezes with it and releases on spawn`, () => {
    const encounter = buildEncounter({ level: 5, mode: 'normal' });
    const actor = kind === 'boss' ? encounter.boss : encounter.enemies.find(e => e.type === 'vine_duelist');
    const subject = { kind, id: actor.visualId };
    const spec = getCharacterAnimationSpec(subject);
    const director = new HostileAttackDirector();
    const renderer = new CharacterSpriteRenderer(() => ({ complete: true, naturalWidth: 1 }));
    let drawn;
    const ctx = {
      save() {}, restore() {}, translate() {}, scale() {},
      drawImage(_sprite, x, y) { drawn = [x / spec.frameWidth, y / spec.frameHeight]; }
    };
    const draw = () => { renderer.draw(ctx, { ...actor }, subject); return drawn; };
    const frame = { sources: [actor], projectiles: [], player: { x: 300, y: 260, width: 20, height: 20 } };
    const tick = deltaMs => {
      advanceHostileVisual(actor, deltaMs);
      director.update({ ...frame, deltaMs });
    };
    tick(2000);
    const duration = actor.attackTelegraphs[0].chargeMs;
    assert.deepEqual(draw(), [0, spec.states.windup.row]);
    tick(duration * 0.8);
    const armed = [spec.states.windup.frames.at(-1), spec.states.windup.row];
    assert.deepEqual(draw(), armed);
    tick(0);
    assert.deepEqual(draw(), armed);
    setHostileVisualState(actor, 'hurt');
    assert.equal(draw()[1], spec.states.hurt.row);
    advanceHostileVisual(actor, spec.states.hurt.frameMs * spec.states.hurt.frames.length);
    assert.deepEqual(draw(), armed);
    assert.equal(frame.projectiles.length, 0);
    tick(duration * 0.2 + 1);
    assert.ok(frame.projectiles.length > 0);
    assert.deepEqual(draw(), [0, spec.states.attack.row]);
    tick(spec.states.attack.frameMs + 1);
    assert.deepEqual(draw(), [1, spec.states.attack.row]);
  });
}
