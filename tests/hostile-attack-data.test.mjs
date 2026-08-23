import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ATTACK_PRIMITIVE,
  COUNTER_KIND,
  HostileAttackProfileError,
  createHostileAttackRegistry,
  defineAction,
  defineAttackProfile,
  definePattern,
  getAttackFingerprint,
  getHostileAttackProfile,
  getPatternTelegraphMs
} from '../js/game/hostile-attack-data.js';

function validProfile(id = 'fixture') {
  return {
    id,
    name: '测试攻击',
    rotation: ['shot'],
    patterns: [{
      id: 'shot',
      telegraphMs: 550,
      recoverMs: 900,
      threatCost: 1,
      telegraph: { kind: 'line', color: '#7ffcff' },
      actions: [{
        atMs: 0,
        primitive: ATTACK_PRIMITIVE.AIMED,
        counterKind: COUNTER_KIND.PARRY,
        visualKind: 'fixture_bolt',
        damageShare: 1,
        params: { speed: 300, lifeMs: 1800, size: 8, targetRule: 'snapshot' }
      }]
    }]
  };
}

test('profile helpers return deeply frozen definitions', () => {
  const profile = defineAttackProfile(validProfile());

  assert.equal(Object.isFrozen(profile), true);
  assert.equal(Object.isFrozen(profile.patterns), true);
  assert.equal(Object.isFrozen(profile.patterns.shot), true);
  assert.equal(Object.isFrozen(profile.patterns.shot.actions), true);
  assert.equal(Object.isFrozen(profile.patterns.shot.actions[0].params), true);
  assert.equal(Object.isFrozen(profile.rotation), true);
});

test('constructors reject unsafe timing, damage, threat, and wall gaps', () => {
  assert.throws(
    () => definePattern({ id: 'too-short', telegraphMs: 549, recoverMs: 0, threatCost: 1, actions: [] }),
    HostileAttackProfileError
  );
  assert.throws(
    () => definePattern({
      id: 'wall',
      telegraphMs: 699,
      recoverMs: 100,
      threatCost: 4,
      telegraph: { kind: 'wall', safeGap: 63 },
      actions: [{
        primitive: ATTACK_PRIMITIVE.WALL,
        counterKind: COUNTER_KIND.DODGE,
        visualKind: 'fixture_wall',
        damageShare: 1.01,
        params: { gapSize: 63 }
      }]
    }),
    HostileAttackProfileError
  );
  assert.throws(
    () => defineAction({
      primitive: ATTACK_PRIMITIVE.AIMED,
      counterKind: COUNTER_KIND.PARRY,
      visualKind: 'bad_damage',
      damageShare: 1.01
    }),
    HostileAttackProfileError
  );
  assert.throws(
    () => definePattern({ id: 'bad-threat', telegraphMs: 550, recoverMs: 0, threatCost: 5, actions: [] }),
    HostileAttackProfileError
  );
  assert.throws(
    () => definePattern({
      id: 'bad-reposition',
      telegraphMs: 699,
      recoverMs: 0,
      threatCost: 1,
      actions: [{
        primitive: ATTACK_PRIMITIVE.AIMED,
        counterKind: COUNTER_KIND.REPOSITION,
        visualKind: 'fixture_reposition',
        damageShare: 1
      }]
    }),
    HostileAttackProfileError
  );
});

test('registry rejects duplicate profile mechanics even when IDs differ', () => {
  const first = defineAttackProfile(validProfile('first'));
  const second = defineAttackProfile(validProfile('second'));

  assert.throws(
    () => createHostileAttackRegistry([first, second]),
    HostileAttackProfileError
  );
  assert.throws(
    () => createHostileAttackRegistry([first, { ...second, id: 'first' }]),
    HostileAttackProfileError
  );
});

test('fingerprints ignore profile identity but retain mechanic order and timing', () => {
  const first = defineAttackProfile(validProfile('first'));
  const second = defineAttackProfile({ ...validProfile('second'), name: '另一名称' });

  assert.equal(getAttackFingerprint(first), getAttackFingerprint(second));
  assert.notEqual(
    getAttackFingerprint(first),
    getAttackFingerprint(defineAttackProfile({
      ...validProfile('third'),
      patterns: [{ ...validProfile().patterns[0], telegraphMs: 551 }]
    }))
  );
  assert.equal(getPatternTelegraphMs(first.patterns.shot, true), 550);
  assert.equal(getPatternTelegraphMs(first.patterns.shot, false), 550);
  assert.equal(getHostileAttackProfile({ attackProfileId: 'missing', visualId: 'first' }), null);
});
