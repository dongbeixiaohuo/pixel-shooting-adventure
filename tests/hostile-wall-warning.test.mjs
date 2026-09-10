import test from 'node:test';
import assert from 'node:assert/strict';
import { HOSTILE_ATTACK_PROFILES } from '../js/game/hostile-attack-data.js';
import { HostileAttackDirector } from '../js/game/hostile-attack-system.js';

function startCast(profile, pattern) {
  const source = { id: profile.id, attackProfileId: profile.id, x: 600, y: 260, w: 40, h: 40,
    health: 1, maxHealth: 100, damage: 20, attackTelegraphs: [] };
  const frame = { sources: [source], player: { x: 170, y: 140, w: 20, h: 20 },
    projectiles: [], deltaMs: 0, timeState: { playerAttackCount: 1, actionPulseMs: 1 } };
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.setBossMode(true);
  director.update(frame);
  const rotation = profile.phases.at(-1)?.rotation ?? profile.rotation;
  source.attackState.rotationIndex = rotation.indexOf(pattern.id);
  source.attackState.cooldownMs = 0;
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(source.attackState.patternId, pattern.id);
  return { source, frame, director };
}

for (const profile of Object.values(HOSTILE_ATTACK_PROFILES)) {
  for (const pattern of Object.values(profile.patterns)) {
    if (!pattern.actions.some(a => a.primitive === 'wall')) continue;
    test(`${profile.id}/${pattern.id} warns every actual wall boundary and safe gap before release`, () => {
      const { source, frame, director } = startCast(profile, pattern);
      const actionIndex = pattern.actions.findIndex(a => a.primitive === 'wall');
      const action = pattern.actions[actionIndex];
      director.update({ ...frame, deltaMs: pattern.telegraphMs - 1 });
      const pending = () => source.attackTelegraphs.filter(w => w.actionIndex === actionIndex
        || (actionIndex === 0 && w.actionIndex === undefined && w.kind === 'wall'));
      let warnings = structuredClone(pending());
      assert.ok(warnings.length, 'each wall action needs an independent warning, including a delayed wall');
      if (action.atMs > 0) {
        director.update({ ...frame, deltaMs: 1 });
        source.x += 25;
        director.update({ ...frame, deltaMs: action.atMs - 1 });
        warnings = structuredClone(pending());
      }
      director.update({ ...frame, deltaMs: 1 });
      const walls = frame.projectiles.filter(e => e.primitive === 'wall');
      assert.equal(warnings.length, walls.length, 'multiple walls cannot collapse to one central line');
      walls.forEach((wall, index) => {
        const warning = warnings[index];
        assert.equal(warning.kind, 'wall');
        assert.deepEqual(warning.shapes, wall.collisionShapes);
        assert.equal(warning.safeGap, wall.gapSize);
        assert.equal(warning.direction, wall.direction);
        if (wall.attachedToSource) {
          assert.ok(wall.x > 500, 'the attached wall must not be replaced with a middle-of-field wall');
        } else {
          assert.ok(warning.entryCue, 'offscreen spawning must retain a visible incoming direction cue');
          assert.ok(warning.entryCue.x >= 0 && warning.entryCue.x <= 800);
          assert.ok(warning.entryCue.y >= 0 && warning.entryCue.y <= 600);
        }
      });
      assert.ok(!source.attackTelegraphs.some(w => w.actionIndex === actionIndex), 'released walls leave no pending warning');
    });
  }
}

test('a delayed cooling wall remains warned while capacity is full and clears only on actual release', () => {
  const profile = HOSTILE_ATTACK_PROFILES.helion,
    pattern = profile?.patterns.debt_clear;
  assert.ok(pattern, 'the actual cooling-wall profile must be selected');
  const { source, frame, director } = startCast(profile, pattern);
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  while (frame.projectiles.length < 160) frame.projectiles.push({ hostileAttack: true, removed: false });
  director.update({ ...frame, deltaMs: 220 });
  assert.ok(source.attackTelegraphs.some(w => w.actionIndex === 1 && w.kind === 'wall'));
  assert.ok(!source.attackState.firedActionIndexes.includes(1));
  frame.projectiles.pop();
  director.update({ ...frame, deltaMs: 1 });
  assert.ok(source.attackState.firedActionIndexes.includes(1));
  assert.ok(!source.attackTelegraphs.some(w => w.actionIndex === 1));
  assert.equal(frame.projectiles.filter(e => e.primitive === 'wall').length, 1);
});

for (const direction of ['left', 'right', 'up', 'down']) {
  for (const attachedToSource of [false, true]) {
    test(`three ${direction} walls have exact independent positions (attached=${attachedToSource})`, () => {
      const profile = structuredClone(HOSTILE_ATTACK_PROFILES.fault_ram), pattern = profile.patterns.ram_wall;
      pattern.actions = pattern.actions.filter(action => action.primitive === 'wall');
      Object.assign(pattern.actions[0].params, { direction, attachedToSource, wallCount: 3 });
      const { source, frame, director } = startCast(profile, pattern);
      source.x += 25; source.y += 15;
      director.update({ ...frame, deltaMs: pattern.telegraphMs - 1 });
      const warnings = structuredClone(source.attackTelegraphs);
      assert.equal(warnings.length, 3);
      director.update({ ...frame, deltaMs: 1 });
      const walls = frame.projectiles.filter(e => e.primitive === 'wall');
      assert.equal(walls.length, 3);
      const horizontal = direction === 'left' || direction === 'right';
      const positive = direction === 'right' || direction === 'down';
      walls.forEach((wall, index) => {
        const origin = horizontal ? source.x + 20 : source.y + 20;
        const expected = attachedToSource ? origin - 15 + (positive ? -60 : 60) * index
          : positive ? -30 - 60 * index : (horizontal ? 800 : 600) + 60 * index;
        assert.equal(horizontal ? wall.x : wall.y, expected);
        assert.deepEqual(warnings[index].shapes, wall.collisionShapes);
        if (!attachedToSource) {
          const paths = warnings[index].entryCue.paths;
          assert.equal(paths.length, 2);
          for (const point of paths.flat()) {
            assert.ok(point.x >= 0 && point.x <= 800 && point.y >= 0 && point.y <= 600);
            const cross = horizontal ? point.y : point.x;
            assert.ok(cross <= wall.gapCenter - wall.gapSize/2 || cross >= wall.gapCenter + wall.gapSize/2);
          }
        }
      });
    });
  }
}
