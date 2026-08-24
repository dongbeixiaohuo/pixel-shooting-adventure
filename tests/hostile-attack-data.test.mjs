import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ALL_HOSTILE_SOURCE_IDS,
  ATTACK_PRIMITIVE,
  COUNTER_KIND,
  HOSTILE_ATTACK_PROFILES,
  HostileAttackProfileError,
  createHostileAttackRegistry,
  defineAction,
  defineAttackProfile,
  definePattern,
  getAttackFingerprint,
  getHostileAttackProfile,
  getPatternTelegraphMs,
  validateHostileAttackProfiles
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

function validTwoPatternProfile(id = 'fixture') {
  const profile = validProfile(id);
  const secondPattern = {
    ...profile.patterns[0],
    id: 'burst',
    actions: [{ ...profile.patterns[0].actions[0], visualKind: 'fixture_burst' }]
  };
  return {
    ...profile,
    rotation: ['shot', 'burst'],
    patterns: [profile.patterns[0], secondPattern]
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
      telegraph: { kind: 'wall', safeGap: 64 },
      actions: [{
        primitive: ATTACK_PRIMITIVE.WALL,
        counterKind: COUNTER_KIND.DODGE,
        visualKind: 'fixture_wall',
        damageShare: 1,
        params: { gapSize: 63 }
      }]
    }),
    HostileAttackProfileError
  );
  assert.throws(
    () => definePattern({
      id: 'over-budget',
      telegraphMs: 550,
      recoverMs: 0,
      threatCost: 1,
      actions: [
        {
          primitive: ATTACK_PRIMITIVE.AIMED,
          counterKind: COUNTER_KIND.PARRY,
          visualKind: 'fixture_one',
          damageShare: 0.6
        },
        {
          primitive: ATTACK_PRIMITIVE.SPREAD,
          counterKind: COUNTER_KIND.DODGE,
          visualKind: 'fixture_two',
          damageShare: 0.6
        }
      ]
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
    () => defineAction({
      primitive: ATTACK_PRIMITIVE.AIMED,
      counterKind: COUNTER_KIND.PARRY,
      visualKind: 'negative_damage',
      damageShare: -0.01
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

test('fingerprints change for each mechanic and phase mutation', () => {
  const baseInput = validTwoPatternProfile();
  const base = defineAttackProfile(baseInput);
  const fingerprintOf = (mutate) => {
    const input = validTwoPatternProfile();
    mutate(input);
    return getAttackFingerprint(defineAttackProfile(input));
  };

  assert.notEqual(fingerprintOf((input) => {
    input.patterns[0].actions[0].primitive = ATTACK_PRIMITIVE.SPREAD;
  }), getAttackFingerprint(base));
  assert.notEqual(fingerprintOf((input) => {
    input.patterns[0].actions[0].visualKind = 'fixture_changed_visual';
  }), getAttackFingerprint(base));
  assert.notEqual(fingerprintOf((input) => {
    input.patterns[0].actions[0].counterKind = COUNTER_KIND.DODGE;
  }), getAttackFingerprint(base));
  assert.notEqual(fingerprintOf((input) => {
    input.rotation = ['burst', 'shot'];
  }), getAttackFingerprint(base));
  assert.notEqual(fingerprintOf((input) => {
    input.phases = [{ id: 'phase-one', rotation: ['shot'] }];
  }), getAttackFingerprint(base));

  const withPhase = defineAttackProfile({
    ...baseInput,
    phases: [{ id: 'phase-one', rotation: ['shot', 'burst'] }]
  });
  const phaseRotationChanged = defineAttackProfile({
    ...baseInput,
    phases: [{ id: 'phase-one', rotation: ['burst', 'shot'] }]
  });
  assert.notEqual(getAttackFingerprint(withPhase), getAttackFingerprint(phaseRotationChanged));
});

test('profile IDs and lookups are safe against inherited property names', () => {
  assert.throws(
    () => defineAttackProfile({ ...validProfile(), rotation: ['toString'] }),
    HostileAttackProfileError
  );
  assert.equal(getHostileAttackProfile('toString'), null);

  const registry = createHostileAttackRegistry([validProfile('toString')]);
  assert.equal(Object.prototype.hasOwnProperty.call(registry, 'toString'), true);
  assert.equal(registry.toString.id, 'toString');
});

test('JSON __proto__ params stay own frozen data without inherited runtime leaks', () => {
  const params = JSON.parse('{"__proto__":{"trackUntilRelease":true}}');
  const action = defineAction({
    primitive: ATTACK_PRIMITIVE.AIMED,
    counterKind: COUNTER_KIND.PARRY,
    visualKind: 'proto-safe',
    damageShare: 1,
    params
  });

  assert.equal(Object.prototype.hasOwnProperty.call(action.params, '__proto__'), true);
  assert.equal(Object.getPrototypeOf(action.params), Object.prototype);
  assert.equal(Object.isFrozen(action.params.__proto__), true);
  assert.equal(action.params.trackUntilRelease, undefined);
  assert.equal('trackUntilRelease' in action.params, false);
});

test('unknown attackProfileId does not fall through to lower-priority inherited lookup names', () => {
  assert.equal(
    getHostileAttackProfile({ attackProfileId: 'missing', visualId: 'toString', type: 'constructor' }),
    null
  );
});

test('sparse action arrays are rejected with HostileAttackProfileError', () => {
  const actions = [];
  actions.length = 1;
  assert.throws(
    () => definePattern({ id: 'sparse', telegraphMs: 550, recoverMs: 0, threatCost: 1, actions }),
    HostileAttackProfileError
  );
});

test('fingerprints preserve non-finite params while unsupported values are rejected', () => {
  const fingerprintWithSpeed = (speed) => {
    const input = validProfile();
    input.patterns[0].actions[0].params.speed = speed;
    return getAttackFingerprint(defineAttackProfile(input));
  };
  assert.notEqual(fingerprintWithSpeed(NaN), fingerprintWithSpeed(null));
  assert.notEqual(fingerprintWithSpeed(Infinity), fingerprintWithSpeed(null));
  assert.notEqual(fingerprintWithSpeed(Infinity), fingerprintWithSpeed(-Infinity));

  for (const value of [undefined, () => {}]) {
    assert.throws(
      () => defineAction({
        primitive: ATTACK_PRIMITIVE.AIMED,
        counterKind: COUNTER_KIND.PARRY,
        visualKind: 'invalid-param',
        damageShare: 1,
        params: { speed: value }
      }),
      HostileAttackProfileError
    );
  }
});

test('cyclic nested action params fail with HostileAttackProfileError', () => {
  const cadenceSequence = [];
  cadenceSequence.push(cadenceSequence);

  assert.throws(
    () => defineAction({
      primitive: ATTACK_PRIMITIVE.AIMED,
      counterKind: COUNTER_KIND.PARRY,
      visualKind: 'cyclic-param',
      damageShare: 1,
      params: { cadenceSequence }
    }),
    HostileAttackProfileError
  );
});

test('cyclic telegraph and phase metadata fail with HostileAttackProfileError', () => {
  const telegraph = {};
  telegraph.self = telegraph;
  assert.throws(
    () => definePattern({
      id: 'cyclic-telegraph',
      telegraphMs: 550,
      recoverMs: 0,
      threatCost: 1,
      telegraph,
      actions: []
    }),
    HostileAttackProfileError
  );

  const phase = { rotation: ['shot'] };
  phase.metadata = phase;
  assert.throws(
    () => defineAttackProfile({ ...validProfile(), phases: [phase] }),
    HostileAttackProfileError
  );
});

test('action params reject non-plain object instances without data loss', () => {
  for (const value of [new Date(0), new Map(), new Set(), /attack/u, new (class Fixture {})()]) {
    assert.throws(
      () => defineAction({
        primitive: ATTACK_PRIMITIVE.AIMED,
        counterKind: COUNTER_KIND.PARRY,
        visualKind: 'non-plain-param',
        damageShare: 1,
        params: { cadenceSequence: value }
      }),
      HostileAttackProfileError
    );
  }
});

test('revoked and hostile Proxy inputs fail with HostileAttackProfileError', () => {
  const revocable = Proxy.revocable({}, {});
  revocable.revoke();
  assert.throws(() => defineAction(revocable.proxy), HostileAttackProfileError);

  const hostileParams = new Proxy({}, {
    ownKeys() {
      throw new Error('hostile ownKeys trap');
    }
  });
  assert.throws(
    () => defineAction({
      primitive: ATTACK_PRIMITIVE.AIMED,
      counterKind: COUNTER_KIND.PARRY,
      visualKind: 'hostile-proxy-param',
      damageShare: 1,
      params: hostileParams
    }),
    HostileAttackProfileError
  );
  assert.throws(() => createHostileAttackRegistry(hostileParams), HostileAttackProfileError);
  assert.throws(() => validateHostileAttackProfiles(hostileParams), HostileAttackProfileError);

  for (const key of ['patterns', 'phases']) {
    const hostileCollection = new Proxy({}, {
      ownKeys() {
        throw new Error(`hostile ${key} ownKeys trap`);
      }
    });
    assert.throws(
      () => defineAttackProfile({ ...validProfile(), [key]: hostileCollection }),
      HostileAttackProfileError
    );
  }
});

test('all 44 sources have complete, frozen, unique, fair attack profiles', () => {
  assert.equal(ALL_HOSTILE_SOURCE_IDS.length, 44);
  assert.deepEqual(Object.keys(HOSTILE_ATTACK_PROFILES), ALL_HOSTILE_SOURCE_IDS);
  assert.doesNotThrow(() => createHostileAttackRegistry(Object.values(HOSTILE_ATTACK_PROFILES), { requireAll: true }));
  assert.deepEqual(validateHostileAttackProfiles(), { profileCount: 44, fingerprintCount: 44, primitiveCount: 12 });
  const primitives = new Set();
  const fingerprints = new Set();
  for (const profile of Object.values(HOSTILE_ATTACK_PROFILES)) {
    assert.ok(Object.isFrozen(profile));
    assert.ok(Object.isFrozen(profile.patterns));
    const fingerprint = getAttackFingerprint(profile);
    assert.equal(fingerprints.has(fingerprint), false, profile.id);
    fingerprints.add(fingerprint);
    for (const entry of Object.values(profile.patterns)) {
      const counters = new Set(entry.actions.map((action) => action.counterKind));
      const counterMinimum = counters.has('reposition') ? 700 : 550;
      const firstUseMinimum = profile.boss ? 800 : counterMinimum;
      assert.ok(entry.telegraphMs >= firstUseMinimum, `${profile.id}:${entry.id}`);
      assert.ok(getPatternTelegraphMs(entry, false) >= counterMinimum, `${profile.id}:${entry.id}:repeat`);
      assert.ok(entry.repeatTelegraphScale >= 0.75, `${profile.id}:${entry.id}`);
      assert.ok(entry.actions.reduce((sum, action) => sum + action.damageShare, 0) <= 1.000001);
      assert.ok(entry.threatCost >= 1 && entry.threatCost <= 4);
      for (const action of entry.actions) {
        primitives.add(action.primitive);
        if (action.primitive === 'wall') assert.ok(action.params.gapSize >= 64);
      }
    }
  }
  assert.deepEqual(primitives, new Set(Object.values(ATTACK_PRIMITIVE)));
  assert.equal(fingerprints.size, 44);
});
