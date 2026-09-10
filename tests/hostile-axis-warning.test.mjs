import test from 'node:test';
import assert from 'node:assert/strict';
import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';
import { HostileAttackDirector, hostileAttackIntersectsRect, updateHostileAttackEntity } from '../js/game/hostile-attack-system.js';
import { updateProjectiles } from '../js/game/motion-system.js';

function beginAxisCast(dx, dy) {
  const profile = getHostileAttackProfile('null_knight');
  const source = { id: 'axis-source', attackProfileId: profile.id, x: 380, y: 280, width: 40, height: 40,
    health: 100, maxHealth: 100, damage: 20, attackTelegraphs: [] };
  const frame = { sources: [source], player: { x: 390 + dx, y: 290 + dy, width: 20, height: 20 },
    projectiles: [], deltaMs: 0, timeState: {} };
  const director = new HostileAttackDirector();
  director.update(frame);
  source.attackState.cooldownMs = 0;
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  return { source, frame, director, pattern: profile.patterns.axis_break };
}

for (const [name, dx, dy, direction] of [
  ['right', 200, 80, { x: 1, y: 0 }], ['left', -200, 80, { x: -1, y: 0 }],
  ['down', 80, 200, { x: 0, y: 1 }], ['up', 80, -200, { x: 0, y: -1 }]
]) {
  test(`axis break ${name}: final warning, charge and delayed floor retain the same horizontal or vertical axis`, () => {
    const { source, frame, director, pattern } = beginAxisCast(dx, dy);
    // Ordinary enemy AI can move the source during windup. Moving the player
    // across the other axis must not change the already chosen cut direction.
    source.x += 30; source.y += 25;
    frame.player.x = 100; frame.player.y = 100;
    director.update({ ...frame, deltaMs: pattern.telegraphMs - 1 });
    const origin = { x: 430, y: 325 };
    const expected = direction.x
      ? [{ type: 'rect', x: 0, y: 265, width: 800, height: 120 }]
      : [{ type: 'rect', x: 370, y: 0, width: 120, height: 600 }];
    const chargeWarning = source.attackTelegraphs.find(w => w.actionIndex === 0);
    assert.deepEqual(chargeWarning.points, [origin,
      { x: origin.x + direction.x * 215, y: origin.y + direction.y * 215 }]);
    assert.deepEqual(source.attackTelegraphs.find(w => w.actionIndex === 1).shapes, expected);
    director.update({ ...frame, deltaMs: 1 });
    const charge = frame.projectiles.find(e => e.primitive === 'charge');
    assert.ok(Math.abs(charge.vx - direction.x * 430) < 1e-9);
    assert.ok(Math.abs(charge.vy - direction.y * 430) < 1e-9);
    updateProjectiles(frame.projectiles, 420, frame.player, { sources: frame.sources, targets: frame.sources });
    director.update({ ...frame, deltaMs: 420 });
    const zone = frame.projectiles.find(e => e.visualKind === 'axis_reverse_pull');
    assert.ok(zone);
    assert.deepEqual(zone.attackTelegraph.shapes, expected, 'the return lane must not retarget after charging');
    const outside = direction.x ? { x: 760, y: 480, width: 20, height: 20 } : { x: 660, y: 540, width: 20, height: 20 };
    updateHostileAttackEntity(zone, zone.pulseOffsetMs, outside, frame.sources, { projectiles: frame.projectiles });
    assert.deepEqual(zone.collisionShapes, expected);
    const inside = direction.x ? { x: 40, y: 320, width: 10, height: 10 } : { x: 425, y: 40, width: 10, height: 10 };
    assert.ok(hostileAttackIntersectsRect(zone, inside), 'the far end of the lane is part of the visible floor');
    assert.equal(hostileAttackIntersectsRect(zone, outside), false);
    assert.equal(zone.damage * zone.remainingHits, source.damage * pattern.actions[1].damageShare);
  });
}

test('axis return pull survives the preceding charge ending, but never pulls outside its lane', () => {
  const { source, frame, director, pattern } = beginAxisCast(-200, 80);
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  updateProjectiles(frame.projectiles, 420, frame.player, { sources: frame.sources, targets: frame.sources });
  director.update({ ...frame, deltaMs: 420 });
  const zone = frame.projectiles.find(e => e.primitive === 'zone');
  const safe = { x: 40, y: 500, width: 10, height: 10 };
  updateProjectiles(frame.projectiles, 100, safe, { sources: frame.sources, targets: frame.sources });
  assert.equal(frame.projectiles.some(e => e.primitive === 'charge'), false, 'real motion has expired the short charge');
  assert.deepEqual(safe, { x: 40, y: 500, width: 10, height: 10 });
  const player = { x: 40, y: 295, width: 10, height: 10 };
  updateHostileAttackEntity(zone, 100, player, frame.sources, { projectiles: frame.projectiles });
  assert.ok(Math.abs(player.x - 48.2) < 1e-9, 'the authored 82px/s return continues along its remembered axis');
  assert.equal(player.y, 295);
  zone.damageExhausted = true;
  updateHostileAttackEntity(zone, 100, player, frame.sources, { projectiles: frame.projectiles });
  assert.ok(Math.abs(player.x - 48.2) < 1e-9, 'an exhausted floor cannot continue pulling');
});

test('axis lane warning is clipped to the arena at an edge', () => {
  const { source, frame, director } = beginAxisCast(200, 80);
  source.y = -10;
  director.update({ ...frame, deltaMs: 1 });
  assert.deepEqual(source.attackTelegraphs.find(w => w.actionIndex === 1).shapes,
    [{ type: 'rect', x: 0, y: 0, width: 800, height: 70 }]);
});
