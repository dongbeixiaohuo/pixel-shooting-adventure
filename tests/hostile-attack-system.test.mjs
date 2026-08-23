import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ATTACK_PRIMITIVE,
  COUNTER_KIND,
  defineAction,
  defineAttackProfile,
  definePattern
} from '../js/game/hostile-attack-data.js';
import { createAttackState, HostileAttackDirector, HostileThreatBudget } from '../js/game/hostile-attack-system.js';

const LOCKED_ATTACK_STATE_KEYS = [
  'castId', 'cooldownMs', 'disabledReason', 'elapsedMs', 'firedActionIndexes',
  'firstUsePatternIds', 'history', 'historySampleMs', 'liveTags', 'patternId',
  'phase', 'phaseIndex', 'phaseTransitionMs', 'reservationCost', 'rotationIndex',
  'targetSnapshot'
].sort();

function aimedAction(params = {}) {
  return defineAction({
    primitive: ATTACK_PRIMITIVE.AIMED,
    counterKind: COUNTER_KIND.PARRY,
    visualKind: 'test-shot',
    damageShare: 1,
    params: { speed: 300, lifeMs: 1800, size: 8, targetMode: 'snapshot', ...params }
  });
}

function attackProfile({ id = 'test-profile', boss = false, initialCooldownMs = 600, rotation, phases = [], patterns } = {}) {
  const patternList = patterns ?? [definePattern({
    id: 'aimed-shot',
    telegraphMs: boss ? 800 : 550,
    recoverMs: 700,
    threatCost: 1,
    actions: [aimedAction()]
  })];
  return defineAttackProfile({
    id,
    name: id,
    boss,
    initialCooldownMs,
    rotation: rotation ?? [patternList[0].id],
    phases,
    patterns: patternList
  });
}

function sourceFor(profile, overrides = {}) {
  return {
    id: `source-${profile.id}`,
    attackProfileId: profile.id,
    x: 700,
    y: 260,
    w: 40,
    h: 40,
    damage: 20,
    health: 100,
    maxHealth: 100,
    attackTelegraphs: [],
    ...overrides
  };
}

function frameFor(source, overrides = {}) {
  return {
    deltaMs: 0,
    player: { x: 100, y: 200, w: 20, h: 20 },
    sources: [source],
    projectiles: [],
    ...overrides
  };
}

test('attack state uses the locked serializable field names', () => {
  assert.deepEqual(createAttackState(125), {
    phase: 'cooldown',
    elapsedMs: 0,
    cooldownMs: 125,
    rotationIndex: 0,
    phaseIndex: 0,
    patternId: null,
    castId: null,
    reservationCost: 0,
    targetSnapshot: null,
    firedActionIndexes: [],
    firstUsePatternIds: [],
    history: [],
    historySampleMs: 0,
    liveTags: [],
    phaseTransitionMs: 0,
    disabledReason: null
  });
  assert.equal(createAttackState().cooldownMs, 0);
});

test('director advances cooldown through telegraph and releases at a frozen aim snapshot', () => {
  const profile = attackProfile();
  const source = sourceFor(profile);
  const cues = [];
  const frame = frameFor(source, { deltaMs: 600, onCue: (cue) => cues.push(cue) });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.deepEqual(Object.keys(source.attackState).sort(), LOCKED_ATTACK_STATE_KEYS);
  assert.equal(source.attackState.castId, 'cast-1');
  assert.deepEqual(source.attackState.targetSnapshot, { x: 110, y: 210 });
  assert.equal(Object.isFrozen(source.attackState.targetSnapshot), true);
  assert.deepEqual(source.attackTelegraphs[0], {
    kind: 'line',
    counterKind: 'parry',
    color: undefined,
    ageMs: 0,
    chargeMs: 550,
    width: 8,
    x1: 720,
    y1: 280,
    x2: 110,
    y2: 210
  });
  assert.deepEqual(cues, [{ stage: 'telegraph', counterKind: 'parry', profileId: profile.id }]);

  frame.player.x = 500;
  frame.deltaMs = 549;
  director.update(frame);
  assert.equal(frame.projectiles.length, 0);

  frame.deltaMs = 1;
  director.update(frame);
  assert.equal(frame.projectiles.length, 1);
  assert.equal(frame.projectiles[0].attackEntityId, 'hae-1');
  assert.equal(Object.hasOwn(frame.projectiles[0], 'id'), false);
  assert.deepEqual({
    owner: frame.projectiles[0].owner,
    hostileAttack: frame.projectiles[0].hostileAttack,
    profileId: frame.projectiles[0].profileId,
    patternId: frame.projectiles[0].patternId,
    actionIndex: frame.projectiles[0].actionIndex,
    consumeOnHit: frame.projectiles[0].consumeOnHit,
    damage: frame.projectiles[0].damage,
    damagePerHit: frame.projectiles[0].damagePerHit,
    remainingHits: frame.projectiles[0].remainingHits,
    plannedEntityCount: frame.projectiles[0].plannedEntityCount,
    hitCooldownMs: frame.projectiles[0].hitCooldownMs,
    nextPlayerHitMs: frame.projectiles[0].nextPlayerHitMs,
    ageMs: frame.projectiles[0].ageMs,
    sourceSnapshot: frame.projectiles[0].sourceSnapshot,
    trail: frame.projectiles[0].trail,
    collisionShapes: frame.projectiles[0].collisionShapes
  }, {
    owner: 'enemy',
    hostileAttack: true,
    profileId: profile.id,
    patternId: 'aimed-shot',
    actionIndex: 0,
    consumeOnHit: true,
    damage: 20,
    damagePerHit: 20,
    remainingHits: 1,
    plannedEntityCount: 1,
    hitCooldownMs: 0,
    nextPlayerHitMs: 0,
    ageMs: 0,
    sourceSnapshot: { x: 720, y: 280 },
    trail: [],
    collisionShapes: []
  });
  assert.deepEqual(frame.projectiles[0].targetSnapshot, { x: 110, y: 210 });
  assert.equal(source.attackState.phase, 'recover');
  assert.deepEqual(Object.keys(source.attackState).sort(), LOCKED_ATTACK_STATE_KEYS);
  assert.deepEqual(cues[1], { stage: 'release', counterKind: 'parry', profileId: profile.id });

  frame.deltaMs = 700;
  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.rotationIndex, 1);
  assert.equal(source.attackState.castId, null);
  assert.deepEqual(Object.keys(source.attackState).sort(), LOCKED_ATTACK_STATE_KEYS);
  assert.equal(director.budget.reserved, 0);
});

test('track-until-release refreshes aim without resetting telegraph age', () => {
  const pattern = definePattern({
    id: 'tracking-shot',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [aimedAction({ trackUntilRelease: true })]
  });
  const profile = attackProfile({ id: 'tracking-profile', rotation: ['tracking-shot'], patterns: [pattern] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 600 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.update(frame);

  frame.player.x = 500;
  frame.deltaMs = 549;
  director.update(frame);
  assert.deepEqual(source.attackState.targetSnapshot, { x: 510, y: 210 });
  assert.equal(source.attackTelegraphs[0].ageMs, 549);

  frame.deltaMs = 1;
  director.update(frame);
  assert.deepEqual(frame.projectiles[0].targetSnapshot, { x: 510, y: 210 });
});

test('telegraph geometry follows the locked circle, cone, wall, path, and lane shapes', () => {
  function telegraphsFor(pattern) {
    const profile = attackProfile({ id: `shape-${pattern.id}`, initialCooldownMs: 0, patterns: [pattern] });
    const source = sourceFor(profile);
    new HostileAttackDirector({ profileLookup: () => profile }).update(frameFor(source));
    return source.attackTelegraphs;
  }

  const circle = definePattern({
    id: 'circle', telegraphMs: 550, recoverMs: 0, threatCost: 1,
    telegraph: { kind: 'circle', color: 'cyan' },
    actions: [aimedAction({ radius: 64, width: 5 })]
  });
  assert.deepEqual(telegraphsFor(circle), [{
    kind: 'circle', counterKind: 'parry', color: 'cyan', ageMs: 0, chargeMs: 550, width: 5,
    x1: 720, y1: 280, x2: 110, y2: 210, x: 110, y: 210, radius: 64
  }]);

  const cone = definePattern({
    id: 'cone', telegraphMs: 550, recoverMs: 0, threatCost: 1,
    telegraph: { kind: 'cone' },
    actions: [aimedAction({ spread: Math.PI / 3, length: 900 })]
  });
  const coneTelegraphs = telegraphsFor(cone);
  assert.equal(coneTelegraphs.length, 1);
  assert.equal(coneTelegraphs[0].kind, 'cone');
  assert.equal(coneTelegraphs[0].counterKind, 'parry');
  for (const field of ['leftX', 'leftY', 'rightX', 'rightY']) {
    assert.equal(Number.isFinite(coneTelegraphs[0][field]), true);
  }

  const wallAction = defineAction({
    primitive: ATTACK_PRIMITIVE.WALL,
    counterKind: COUNTER_KIND.REPOSITION,
    visualKind: 'test-wall',
    damageShare: 0,
    params: { direction: 'left', gapSize: 100 }
  });
  const wall = definePattern({
    id: 'wall', telegraphMs: 700, recoverMs: 0, threatCost: 1,
    telegraph: { kind: 'wall', safeGap: 80 },
    actions: [wallAction]
  });
  assert.deepEqual(telegraphsFor(wall), [{
    kind: 'wall', counterKind: 'reposition', color: undefined, ageMs: 0, chargeMs: 700, width: 3,
    x1: 110, y1: 0, x2: 110, y2: 600,
    gapStartX: 110, gapStartY: 170, gapEndX: 110, gapEndY: 250, safeGap: 80
  }]);

  const path = definePattern({
    id: 'path', telegraphMs: 550, recoverMs: 0, threatCost: 1,
    telegraph: { kind: 'path' }, actions: [aimedAction()]
  });
  assert.deepEqual(telegraphsFor(path)[0].points, [{ x: 720, y: 280 }, { x: 110, y: 210 }]);

  const lane = definePattern({
    id: 'lane', telegraphMs: 550, recoverMs: 0, threatCost: 1,
    telegraph: { kind: 'lane' }, actions: [aimedAction()]
  });
  assert.deepEqual(
    (({ x1, y1, x2, y2 }) => ({ x1, y1, x2, y2 }))(telegraphsFor(lane)[0]),
    { x1: 0, y1: 210, x2: 800, y2: 210 }
  );
});

test('source attackInitialDelayMs extends the first cooldown only', () => {
  const profile = attackProfile();
  const source = sourceFor(profile, { attackInitialDelayMs: 100 });
  const frame = frameFor(source, { deltaMs: 600 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.cooldownMs, 100);

  frame.deltaMs = 100;
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
});

test('requiresTagEvent uses the locked composite key and suppresses an absent event', () => {
  const tagged = definePattern({
    id: 'tagged',
    telegraphMs: 550,
    recoverMs: 700,
    threatCost: 1,
    actions: [aimedAction({ requiresAliveTag: 'anchor', requiresTagEvent: 'impact' })]
  });
  const profile = attackProfile({ id: 'tagged-profile', initialCooldownMs: 0, patterns: [tagged] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);

  assert.equal(frame.projectiles.length, 0);
  assert.equal(source.attackState.phase, 'recover');
  assert.deepEqual(source.attackState.firedActionIndexes, [0]);
  assert.deepEqual(Object.keys(source.attackState).sort(), LOCKED_ATTACK_STATE_KEYS);

  const readySource = sourceFor(profile, { id: 'ready-source' });
  const readyFrame = frameFor(readySource, { deltaMs: 0 });
  const readyDirector = new HostileAttackDirector({ profileLookup: () => profile });
  readyDirector.update(readyFrame);
  readyDirector.tagEvents.add('cast-1:anchor:impact');
  readyFrame.deltaMs = 550;
  readyDirector.update(readyFrame);
  assert.equal(readyFrame.projectiles.length, 1);
  assert.equal(readyDirector.tagEvents.has('cast-1:anchor:impact'), false);
});

test('boss starts directly in the phase matching its initial health', () => {
  const patterns = [
    definePattern({ id: 'first', telegraphMs: 800, recoverMs: 700, threatCost: 1, actions: [aimedAction()] }),
    definePattern({ id: 'second', telegraphMs: 840, recoverMs: 700, threatCost: 1, actions: [aimedAction()] }),
    definePattern({ id: 'third', telegraphMs: 880, recoverMs: 700, threatCost: 1, actions: [aimedAction()] })
  ];
  const profile = attackProfile({
    id: 'boss-profile',
    boss: true,
    rotation: ['first'],
    phases: [
      { minHealthRatio: 0.67, rotation: ['first'] },
      { minHealthRatio: 0.34, rotation: ['second'] },
      { minHealthRatio: 0, rotation: ['third'] }
    ],
    patterns
  });
  const source = sourceFor(profile, { health: 60 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frameFor(source, { deltaMs: 600 }));

  assert.equal(source.attackState.phaseIndex, 1);
  assert.equal(source.attackState.patternId, 'second');
  assert.equal(source.attackState.phaseTransitionMs, 0);
});

test('missing profile disables one source and warns only once', () => {
  const warnings = [];
  const source = sourceFor({ id: 'missing' });
  const frame = frameFor(source, { deltaMs: 600 });
  const director = new HostileAttackDirector({
    profileLookup: () => null,
    logger: { warn: (...args) => warnings.push(args) }
  });

  director.update(frame);
  director.update(frame);

  assert.equal(source.attackState.disabledReason, 'missing-profile');
  assert.equal(warnings.length, 1);
  assert.equal(frame.projectiles.length, 0);
});

test('malformed lookup result is isolated as an invalid profile', () => {
  const warnings = [];
  const source = sourceFor({ id: 'broken' });
  const frame = frameFor(source, { deltaMs: 600 });
  const broken = { id: 'broken', initialCooldownMs: 0, phases: [], rotation: ['absent'], patterns: {} };
  const director = new HostileAttackDirector({
    profileLookup: () => broken,
    logger: { warn: (...args) => warnings.push(args) }
  });

  director.update(frame);
  director.update(frame);

  assert.equal(source.attackState.disabledReason, 'invalid-profile');
  assert.equal(warnings.length, 1);
  assert.equal(frame.projectiles.length, 0);
});

test('profile loss resets an active cast and recovery starts a fresh reservation', () => {
  const profile = attackProfile();
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 600 });
  let available = true;
  const director = new HostileAttackDirector({
    profileLookup: () => available ? profile : null,
    logger: { warn() {} }
  });
  director.update(frame);
  const abandonedCastId = source.attackState.castId;

  available = false;
  frame.deltaMs = 100;
  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.castId, null);
  assert.equal(source.attackState.targetSnapshot, null);
  assert.deepEqual(source.attackTelegraphs, []);
  assert.equal(director.budget.reservations.has(abandonedCastId), false);

  available = true;
  frame.deltaMs = 0;
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(source.attackState.castId, 'cast-2');
  assert.equal(source.attackState.disabledReason, null);

  frame.deltaMs = 550;
  director.update(frame);
  assert.equal(frame.projectiles[0].castId, 'cast-2');
});

test('history sampling records at most one bounded point per update', () => {
  const profile = attackProfile({ initialCooldownMs: 5000 });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 1000 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  assert.equal(source.attackState.history.length, 1);
  assert.equal(source.attackState.historySampleMs, 250);

  frame.player.x = 200;
  director.update(frame);
  assert.equal(source.attackState.history.length, 2);
  assert.deepEqual(source.attackState.history[1], { x: 210, y: 210 });
  assert.equal(source.attackState.historySampleMs, 250);
});

test('one source failure releases its cast without blocking another source', () => {
  const profile = attackProfile({ id: 'healthy' });
  const broken = sourceFor({ id: 'broken' }, {
    attackState: { ...createAttackState(0), castId: 'cast-broken', reservationCost: 2 },
    attackTelegraphs: [{ kind: 'line' }]
  });
  const healthy = sourceFor(profile);
  const frame = {
    deltaMs: 600,
    player: { x: 100, y: 200, w: 20, h: 20 },
    sources: [broken, healthy],
    projectiles: [{ id: 'broken-shot', hostileAttack: true, sourceId: broken.id, castId: 'cast-broken', collides: true }]
  };
  const director = new HostileAttackDirector({
    profileLookup: (source) => {
      if (source === broken) throw new Error('fixture lookup failure');
      return profile;
    },
    logger: { warn() {} }
  });
  director.budget.reserve({ castId: 'cast-broken', cost: 2 });

  director.update(frame);

  assert.equal(broken.attackState.disabledReason, 'invalid-profile');
  assert.equal(director.budget.reservations.has('cast-broken'), false);
  assert.deepEqual(broken.attackTelegraphs, []);
  assert.equal(frame.projectiles[0].expired, true);
  assert.equal(frame.projectiles[0].collides, false);
  assert.equal(healthy.attackState.phase, 'telegraph');
});

test('clear removes only hostile entities and releases every attack reservation', () => {
  const profile = attackProfile();
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 600 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.update(frame);
  frame.projectiles.push(
    { id: 'hostile-extra', hostileAttack: true, sourceId: source.id },
    { id: 'legacy-hostile', hostile: true, sourceId: source.id },
    { id: 'player-shot', hostile: false },
    { id: 'neutral-effect' }
  );
  director.detachedCasts.set('detached', { id: 'detached' });
  director.majorAttackPauseMs = 300;
  director.tagEvents.add('cast-1:event');

  director.clear({ ...frame, reason: 'encounter-ended' });

  assert.deepEqual(frame.projectiles.map((entity) => entity.id), ['legacy-hostile', 'player-shot', 'neutral-effect']);
  assert.equal(source.attackState.castId, null);
  assert.equal(source.attackState.disabledReason, null);
  assert.deepEqual(source.attackTelegraphs, []);
  assert.equal(director.budget.reservations.size, 0);
  assert.equal(director.detachedCasts.size, 0);
  assert.equal(director.majorAttackPauseMs, 0);
  assert.equal(director.tagEvents.size, 0);
});

test('reconcile releases orphan reservations and removes stale detached work', () => {
  const director = new HostileAttackDirector();
  director.budget.reserve({ castId: 'live-cast', cost: 1 });
  director.budget.reserve({ castId: 'orphan-cast', cost: 1 });
  director.tagEvents.add('live-cast:release');
  director.tagEvents.add('orphan-cast:release');
  director.detachedCasts.set('detached-cast', {
    id: 'detached-source',
    detached: true,
    attackState: { ...createAttackState(0), phase: 'cooldown', castId: null }
  });
  const frame = {
    sources: [],
    projectiles: [{ id: 'live', hostileAttack: true, castId: 'live-cast', removed: false }]
  };

  director.reconcile(frame);

  assert.equal(director.budget.reservations.has('live-cast'), true);
  assert.equal(director.budget.reservations.has('orphan-cast'), false);
  assert.deepEqual([...director.tagEvents], ['live-cast:release']);
  assert.equal(director.detachedCasts.size, 0);
});

test('boss phase drop cancels its cast, fades major entities, and pauses attacks', () => {
  const patterns = [
    definePattern({
      id: 'first', telegraphMs: 800, recoverMs: 700, threatCost: 4, fullScreen: true, actions: [aimedAction()]
    }),
    definePattern({ id: 'second', telegraphMs: 840, recoverMs: 700, threatCost: 1, actions: [aimedAction()] })
  ];
  const profile = attackProfile({
    id: 'phase-boss',
    boss: true,
    rotation: ['first'],
    phases: [
      { minHealthRatio: 0.67, rotation: ['first'] },
      { minHealthRatio: 0, rotation: ['second'] }
    ],
    patterns
  });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 600 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.update(frame);
  const castId = source.attackState.castId;
  frame.projectiles.push({
    id: 'major-entity', hostileAttack: true, sourceId: source.id, castId, threatCost: 4, fullScreen: true, collides: true
  });

  source.health = 50;
  director.majorAttackPauseMs = 1000;
  frame.deltaMs = 1;
  director.update(frame);

  assert.equal(source.attackState.phaseIndex, 1);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.cooldownMs, 700);
  assert.equal(source.attackState.phaseTransitionMs, 700);
  assert.equal(source.attackState.castId, null);
  assert.equal(director.budget.reservations.has(castId), false);
  assert.equal(frame.projectiles[0].fadeMs, 200);
  assert.equal(frame.projectiles[0].expiredReason, 'boss-phase-transition');
  assert.equal(frame.projectiles[0].collides, false);
  assert.equal(director.majorAttackPauseMs, 999);
});

test('source defeat cleans up its cast and schedules a deterministic detached death attack', () => {
  const normal = definePattern({
    id: 'normal', telegraphMs: 550, recoverMs: 700, threatCost: 1, actions: [aimedAction()]
  });
  const death = definePattern({
    id: 'death',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    trigger: { type: 'source_death' },
    actions: [aimedAction()]
  });
  const profile = attackProfile({ id: 'death-profile', rotation: ['normal'], patterns: [normal, death] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 600 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.update(frame);
  const activeCastId = source.attackState.castId;
  frame.projectiles.push({ id: 'owned', hostileAttack: true, sourceId: source.id, castId: activeCastId, collides: true });

  assert.equal(director.onSourceDefeated({ source, projectiles: frame.projectiles, sources: frame.sources }), true);
  assert.equal(director.budget.reservations.has(activeCastId), false);
  assert.equal(source.attackState.castId, null);
  assert.equal(frame.projectiles[0].expired, true);
  assert.equal(frame.projectiles[0].collides, false);
  assert.equal(director.detachedCasts.size, 1);
  const detached = [...director.detachedCasts.values()][0];
  assert.equal(director.detachedCasts.has(source.id), true);
  assert.equal(director.nextCastId, 2);
  assert.equal(detached.detached, true);
  assert.equal(detached.attackState.cooldownMs, 0);
  assert.equal(detached.attackSignals.source_death, true);
  assert.deepEqual(detached.attackTelegraphs, []);

  frame.sources = [];
  frame.deltaMs = 0;
  director.update(frame);
  assert.equal(detached.attackState.phase, 'telegraph');
  assert.equal(detached.attackState.patternId, 'death');
  assert.equal(detached.attackState.castId, 'cast-2');
  assert.ok(detached.attackTelegraphs.length > 0);
});

test('source defeat resolves hosted spores, heals nearby living allies, and releases owned casts', () => {
  const profile = attackProfile({ id: 'spore-host' });
  const source = sourceFor(profile, { id: 'host', x: 100, y: 100 });
  const nearby = sourceFor(profile, { id: 'nearby', x: 200, y: 100, health: 50 });
  const far = sourceFor(profile, { id: 'far', x: 400, y: 100, health: 50 });
  const dead = sourceFor(profile, { id: 'dead', x: 180, y: 100, health: 0 });
  const projectiles = [
    {
      id: 'spore',
      hostileAttack: true,
      attachmentKind: 'spore',
      hostId: source.id,
      sourceId: source.id,
      castId: 'cast-spore',
      tag: 'burst',
      sourceDamage: 20,
      removed: false,
      collides: true
    },
    { id: 'owned', hostileAttack: true, sourceId: source.id, castId: 'cast-owned', collides: true }
  ];
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.budget.reserve({ castId: 'cast-spore', cost: 1 });
  director.budget.reserve({ castId: 'cast-owned', cost: 1 });

  const handled = director.onSourceDefeated({ source, projectiles, sources: [source, nearby, far, dead] });

  assert.equal(handled, true);
  assert.equal(director.tagEvents.has('cast-spore:burst:host_lost'), true);
  assert.equal(nearby.health, 53);
  assert.equal(far.health, 50);
  assert.equal(dead.health, 0);
  assert.equal(director.budget.reserved, 0);
  assert.ok(projectiles.every((entity) => entity.expired === true && entity.collides === false));
});

test('hit and entity removal hooks keep non-negative source telemetry', () => {
  const source = sourceFor({ id: 'telemetry' });
  const entity = { id: 'hostile', hostileAttack: true, removed: false };
  const director = new HostileAttackDirector();

  director.recordSourceHit({ source, damage: -5, absorbedByShield: true });
  director.recordSourceHit({ source, damage: 12, absorbedByShield: true });
  director.recordSourceHit({ source, damage: 5 });
  director.onEntityRemoved(entity);

  assert.equal(source.attackSignals.lastDamage, 5);
  assert.equal(source.attackSignals.shield_absorb, 12);
  assert.equal(source.attackSignals.hurt, true);
  assert.equal(entity.removed, true);
});

test('major attack pause delays heavy patterns but not their cooldown clock', () => {
  const heavy = definePattern({
    id: 'heavy', telegraphMs: 550, recoverMs: 0, threatCost: 2, actions: [aimedAction()]
  });
  const profile = attackProfile({ id: 'heavy-profile', initialCooldownMs: 0, patterns: [heavy] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.majorAttackPauseMs = 100;

  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.cooldownMs, 0);
  assert.equal(director.budget.reserved, 0);

  frame.deltaMs = 100;
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(director.budget.reserved, 2);
});

test('threat budget enforces normal and boss limits plus one full-screen cast', () => {
  const budget = new HostileThreatBudget();

  assert.equal(budget.reserve({ castId: 'a', cost: 4, fullScreen: true }), true);
  assert.equal(budget.reserve({ castId: 'b', cost: 4, fullScreen: true }), false);
  assert.equal(budget.reserve({ castId: 'heavy', cost: 2 }), false);

  for (let index = 0; index < 12; index += 1) {
    assert.equal(budget.reserve({ castId: `light-${index}`, cost: 1 }), true);
  }
  assert.equal(budget.reserve({ castId: 'light-overflow', cost: 1 }), false);

  budget.setBossMode(true);
  for (let index = 0; index < 6; index += 1) {
    assert.equal(budget.reserve({ castId: `boss-light-${index}`, cost: 1 }), true);
  }
  assert.equal(budget.reserved, 22);
  assert.equal(budget.reserve({ castId: 'boss-overflow', cost: 1 }), false);
});

test('a full-screen cast waits for existing heavy casts to finish', () => {
  const budget = new HostileThreatBudget();

  assert.equal(budget.reserve({ castId: 'heavy', cost: 2 }), true);
  assert.equal(budget.reserve({ castId: 'wall', cost: 4, fullScreen: true }), false);
  assert.equal(budget.release('heavy'), true);
  assert.equal(budget.reserve({ castId: 'wall', cost: 4, fullScreen: true }), true);
});

test('reservation release is idempotent and reset clears every token', () => {
  const budget = new HostileThreatBudget();

  assert.equal(budget.reserve({ castId: 'cast', cost: 3 }), true);
  assert.equal(budget.release('cast'), true);
  assert.equal(budget.release('cast'), false);
  assert.equal(budget.reserved, 0);

  assert.equal(budget.reserve({ castId: 'fullscreen', cost: 4, fullScreen: true }), true);
  budget.reset();
  assert.equal(budget.reserved, 0);
  assert.equal(budget.fullScreenCastId, null);
  assert.equal(budget.reservations.size, 0);
});
