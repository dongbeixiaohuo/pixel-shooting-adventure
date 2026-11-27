import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ATTACK_PRIMITIVE,
  COUNTER_KIND,
  HostileAttackProfileError,
  defineAction,
  defineAttackProfile,
  definePattern
} from '../js/game/hostile-attack-data.js';
import * as hostileAttackData from '../js/game/hostile-attack-data.js';
import * as hostileAttackSystem from '../js/game/hostile-attack-system.js';
import {
  resolveIncomingDamage,
  resolvePlayerProjectileHits,
  resolveProjectileParries
} from '../js/game/combat-system.js';
import { InputManager } from '../js/game/input-manager.js';
import { MobileControls } from '../js/game/mobile-controls.js';
import { updateProjectiles } from '../js/game/motion-system.js';
import { updateEnemies } from '../js/game/enemy-ai-system.js';

const {
  cancelHostileSpawnReservation,
  commitHostileSpawnReservation,
  HostileAttackDirector,
  HostileThreatBudget,
  MAX_HOSTILE_ATTACK_ENTITIES,
  hostileAttackIntersectsRect,
  isFiniteHostileEntity,
  resolveAuthoredTarget,
  spawnHostileActionEntities,
  updateHostileAttackEntity
} = hostileAttackSystem;

const {
  ATTACHMENT_KIND,
  ORIGIN_RULE,
  TARGET_RULE,
  TRIGGER_TYPE
} = hostileAttackData;

const LOCKED_ATTACK_STATE_KEYS = [
  'castId', 'cooldownMs', 'disabledReason', 'elapsedMs', 'firedActionIndexes',
  'firstUsePatternIds', 'history', 'historySampleMs', 'liveTags', 'patternId',
  'phase', 'phaseIndex', 'phaseTransitionMs', 'reservationCost', 'rotationIndex',
  'targetSnapshot'
].sort();

const LOCKED_ATTACK_ENTITY_KEYS = [
  'actionIndex', 'ageMs', 'attackEntityId', 'castId', 'collides', 'collisionShapes',
  'consumeOnHit', 'counterKind', 'damage', 'damagePerHit', 'fullScreen', 'height',
  'hitCooldownMs', 'hostileAttack', 'lifeMs', 'nextPlayerHitMs', 'owner', 'params',
  'parryable', 'patternId', 'plannedEntityCount', 'primitive', 'profileId', 'remainingHits',
  'removed', 'sourceId', 'sourceName', 'sourceSnapshot', 'targetSnapshot', 'threatCost', 'trail',
  'visualKind', 'vx', 'vy', 'width', 'x', 'y'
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

function lockedAttackState(cooldownMs = 0) {
  return {
    phase: 'cooldown',
    elapsedMs: 0,
    cooldownMs,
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
  };
}

function primitiveAction(primitive, params, overrides = {}) {
  const authoredParams = primitive === ATTACK_PRIMITIVE.ATTACHMENT
    && !Object.hasOwn(params, 'attachmentKind')
    ? { ...params, attachmentKind: 'mine' }
    : params;
  return defineAction({
    primitive,
    counterKind: COUNTER_KIND.PARRY,
    visualKind: `${primitive}-test`,
    damageShare: 1,
    maxHits: 1,
    params: authoredParams,
    ...overrides
  });
}

function spawnFixture(primitive, params, overrides = {}) {
  const profile = { id: 'direct-profile' };
  const pattern = {
    id: 'direct-pattern',
    threatCost: 1,
    fullScreen: false,
    ...overrides.pattern
  };
  const source = {
    id: 'direct-source',
    x: 700,
    y: 260,
    w: 40,
    h: 40,
    damage: 100,
    ...overrides.source
  };
  const action = primitiveAction(primitive, params, overrides.action);
  const state = {
    castId: 'direct-cast',
    targetSnapshot: { x: 110, y: 210 },
    history: [],
    ...overrides.state
  };
  const frame = {
    projectiles: [],
    ...overrides.frame
  };
  let nextEntityId = overrides.nextEntityId ?? 1;
  const entities = spawnHostileActionEntities({
    source,
    profile,
    pattern,
    action,
    actionIndex: 0,
    state,
    frame,
    allocateEntityId: overrides.allocateEntityId ?? (() => nextEntityId++)
  });
  return { action, entities, frame, pattern, profile, source, state };
}

function spawnCapacityAction(frame, action, allocateEntityId) {
  return spawnHostileActionEntities({
    source: {
      id: 'capacity-helper-source', x: 700, y: 260, w: 40, h: 40, damage: 100
    },
    profile: { id: 'capacity-helper-profile' },
    pattern: { id: 'capacity-helper-pattern', threatCost: 1, fullScreen: false },
    action,
    actionIndex: 0,
    state: {
      castId: 'capacity-helper-cast', targetSnapshot: { x: 110, y: 210 }, history: []
    },
    frame,
    allocateEntityId
  });
}

function angleDelta(left, right) {
  return Math.atan2(Math.sin(left - right), Math.cos(left - right));
}

function assertClose(actual, expected, epsilon = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);
}

function perpendicularHomingCase() {
  const entity = spawnFixture(ATTACK_PRIMITIVE.HOMING, {
    speed: 170,
    turnRate: 2,
    homingMs: 100,
    lifeMs: 1000,
    size: 11
  }).entities[0];
  const initialAngle = Math.atan2(entity.vy, entity.vx);
  const center = {
    x: entity.x + entity.width / 2,
    y: entity.y + entity.height / 2
  };
  const targetAngle = initialAngle + Math.PI / 2;
  return {
    entity,
    initialAngle,
    player: {
      x: center.x + Math.cos(targetAngle) * 100 - 4,
      y: center.y + Math.sin(targetAngle) * 100 - 4,
      width: 8,
      height: 8
    }
  };
}

function selectorContext(overrides = {}) {
  const source = {
    id: 'source',
    x: 700,
    y: 260,
    width: 40,
    height: 40,
    health: 100,
    maxHealth: 100
  };
  return {
    source,
    player: { x: 500, y: 300, width: 20, height: 20, vx: 120, vy: -40 },
    state: {
      targetSnapshot: { x: 110, y: 210 },
      history: [{ x: 20, y: 30 }, { x: 50, y: 60 }, { x: 80, y: 90 }]
    },
    sources: [
      source,
      { id: 'near', x: 640, y: 270, width: 20, height: 20, health: 90, maxHealth: 100 },
      { id: 'hurt', x: 610, y: 410, width: 20, height: 20, health: 20, maxHealth: 100 }
    ],
    projectiles: [],
    params: { leadMs: 500, laneY: 130, fixedX: 400, fixedY: 300 },
    world: { width: 800, height: 600 },
    ...overrides
  };
}

test('spawned attacks retain a display-name snapshot after their source changes or disappears', () => {
  const { entities, source } = spawnFixture('aimed', { speed: 100, lifeMs: 1000, size: 8 }, { source: { name: '棘跃兽' } });
  assert.equal(entities[0].sourceName, '棘跃兽');
  source.name = '后续名字';
  assert.equal(entities[0].sourceName, '棘跃兽');
});

test('authored hostile vocabulary exposes the exact frozen finite enums', () => {
  assert.deepEqual(TARGET_RULE, {
    SNAPSHOT: 'snapshot',
    CURRENT: 'current',
    HISTORY_OLDEST: 'history_oldest',
    HISTORY_RECENT: 'history_recent',
    HISTORY_THREE_STOPS: 'history_three_stops',
    STOP_HISTORY: 'stop_history',
    PREDICTED: 'predicted',
    LANE: 'lane',
    AXIS: 'axis',
    NEAREST_ALLY: 'nearest_ally',
    LOWEST_HEALTH_ALLY: 'lowest_health_ally',
    EDGE_TOP: 'edge_top',
    EDGE_BOTTOM: 'edge_bottom',
    FIXED: 'fixed'
  });
  assert.deepEqual(ORIGIN_RULE, {
    SOURCE: 'source',
    FIXED: 'fixed',
    CHARGE_END: 'charge_end',
    CHARGE_TRAIL: 'charge_trail',
    CHARGE_TURNS: 'charge_turns',
    HISTORY_RECENT: 'history_recent',
    WORLD_BOUNCE: 'world_bounce',
    EDGE_TOP: 'edge_top',
    EDGE_BOTTOM: 'edge_bottom'
  });
  assert.deepEqual(TRIGGER_TYPE, {
    COOLDOWN: 'cooldown',
    SOURCE_DEATH: 'source_death',
    HURT: 'hurt',
    LOW_HEALTH: 'low_health',
    ACTION_PULSE: 'action_pulse',
    SHIELD_ABSORB: 'shield_absorb',
    PLAYER_ATTACK: 'player_attack'
  });
  assert.deepEqual(ATTACHMENT_KIND, {
    SPORE: 'spore',
    POD: 'pod',
    TETHER: 'tether',
    MINE: 'mine',
    ANCHOR: 'anchor',
    SHIELD: 'shield',
    BROADCAST: 'broadcast'
  });
  for (const value of [TARGET_RULE, ORIGIN_RULE, TRIGGER_TYPE, ATTACHMENT_KIND]) {
    assert.equal(Object.isFrozen(value), true);
  }
});

test('profile construction rejects unknown authored rules, attachments, parameters, and triggers', () => {
  const base = {
    primitive: ATTACK_PRIMITIVE.AIMED,
    counterKind: COUNTER_KIND.PARRY,
    visualKind: 'authored-validation',
    damageShare: 1
  };
  assert.throws(
    () => defineAction({ ...base, params: { speed: 200, targetRule: 'teleport_to_player' } }),
    HostileAttackProfileError
  );
  assert.throws(
    () => defineAction({ ...base, params: { speed: 200, originRule: 'enemy_id_branch' } }),
    HostileAttackProfileError
  );
  assert.throws(
    () => defineAction({ ...base, params: { speed: 200, enemySpecificMode: true } }),
    HostileAttackProfileError
  );
  assert.throws(
    () => defineAction({
      ...base,
      primitive: ATTACK_PRIMITIVE.ATTACHMENT,
      params: { attachmentKind: 'unknown_attachment' }
    }),
    HostileAttackProfileError
  );
  assert.throws(
    () => definePattern({
      id: 'unknown-trigger', telegraphMs: 550, recoverMs: 0, threatCost: 1,
      trigger: { type: 'enemy_id_trigger' }, actions: [{ ...base, params: { speed: 200 } }]
    }),
    HostileAttackProfileError
  );
});

test('authored trigger thresholds and health ratios fail fast outside finite domains', () => {
  const action = aimedAction({ targetRule: 'snapshot' });
  for (const trigger of [
    { type: 'hurt', threshold: -1 },
    { type: 'hurt', threshold: Number.NaN },
    { type: 'action_pulse', threshold: Number.POSITIVE_INFINITY },
    { type: 'shield_absorb' },
    { type: 'player_attack', threshold: -0.01 },
    { type: 'low_health', maxHealthRatio: -0.01 },
    { type: 'low_health', maxHealthRatio: 1.01 },
    { type: 'low_health', maxHealthRatio: Number.NaN }
  ]) {
    assert.throws(
      () => definePattern({
        id: `invalid-${trigger.type}`, telegraphMs: 550, recoverMs: 0, threatCost: 1,
        trigger, actions: [action]
      }),
      HostileAttackProfileError,
      JSON.stringify(trigger)
    );
  }
});

test('authored target rules resolve exact deterministic centers without mutating inputs', () => {
  const context = selectorContext();
  const before = structuredClone({
    player: context.player,
    state: context.state,
    sources: context.sources,
    params: context.params,
    world: context.world
  });
  const targetCases = [
    ['snapshot', { x: 110, y: 210 }],
    ['current', { x: 510, y: 310 }],
    ['history_oldest', { x: 20, y: 30 }],
    ['history_recent', { x: 80, y: 90 }],
    ['predicted', { x: 570, y: 290 }],
    ['lane', { x: 400, y: 130 }],
    ['axis', { x: 510, y: 280 }],
    ['nearest_ally', { x: 650, y: 280 }],
    ['lowest_health_ally', { x: 620, y: 420 }],
    ['edge_top', { x: 510, y: -20 }],
    ['edge_bottom', { x: 510, y: 620 }],
    ['fixed', { x: 400, y: 300 }]
  ];

  for (const [rule, expected] of targetCases) {
    assert.deepEqual(resolveAuthoredTarget(rule, context), expected, rule);
  }
  assert.deepEqual({
    player: context.player,
    state: context.state,
    sources: context.sources,
    params: context.params,
    world: context.world
  }, before);
});

test('predicted and lane targets stay bounded and honor one live open wall gap', () => {
  const prediction = selectorContext({
    player: { x: 500, y: 300, width: 20, height: 20, vx: 99999, vy: -99999 },
    params: { leadMs: 5000 }
  });
  assert.deepEqual(resolveAuthoredTarget('predicted', prediction), { x: 630, y: 190 });

  const laneContext = selectorContext();
  laneContext.params = { requireOpenWallGap: true };
  laneContext.source.ecosystemRole = 'support';
  laneContext.projectiles = [
    { hostileAttack: true, primitive: 'wall', removed: true, gapCenter: 120 },
    { hostileAttack: true, primitive: 'wall', removed: false, gapCenter: 222 }
  ];
  assert.deepEqual(resolveAuthoredTarget('lane', laneContext), { x: 400, y: 222 });
  laneContext.projectiles[1].removed = true;
  assert.deepEqual(resolveAuthoredTarget('lane', laneContext), { x: 400, y: 470 });
});

test('history_three_stops routes bounded copied targets and supports a fixed history index', () => {
  const history = [
    { x: 1, y: 2 },
    { x: 20, y: 30 },
    { x: 50, y: 60 },
    { x: 80, y: 90 }
  ];
  const multi = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 200, lifeMs: 1000, size: 8, targetRule: 'history_three_stops'
  }, { state: { history } }).entities;
  assert.deepEqual(multi.map((entity) => entity.targetSnapshot), history.slice(-3));

  const indexed = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 200, lifeMs: 1000, size: 8, targetRule: 'history_three_stops', historyIndex: 1
  }, { state: { history } }).entities;
  assert.deepEqual(indexed.map((entity) => entity.targetSnapshot), [{ x: 50, y: 60 }]);
  assert.deepEqual(history, [
    { x: 1, y: 2 },
    { x: 20, y: 30 },
    { x: 50, y: 60 },
    { x: 80, y: 90 }
  ]);
});

test('spawnAtEachHistoryPoint defaults capacity and routing to the same history rule', () => {
  for (const historySize of [2, 3]) {
    const history = Array.from({ length: historySize }, (_, index) => ({
      x: 100 + index * 40,
      y: 200 + index * 30
    }));
    const entities = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
      attachmentKind: 'mine',
      health: 10,
      armMs: 0,
      activeMs: 1000,
      radius: 12,
      spawnAtEachHistoryPoint: true
    }, { state: { history } }).entities;

    assert.equal(entities.length, historySize);
    assert.deepEqual(entities.map((entity) => entity.targetSnapshot), history);
    assert.ok(entities.every((entity) => entity.plannedEntityCount === historySize));
  }
});

const authoredTriggerCases = [
  { type: 'source_death', trigger: { type: 'source_death' }, source: { detached: true, attackSignals: { defeated: true } } },
  { type: 'hurt', trigger: { type: 'hurt', threshold: 9 }, source: { attackSignals: { lastDamage: 9 } } },
  { type: 'low_health', trigger: { type: 'low_health', maxHealthRatio: 0.5 }, source: { health: 50 } },
  { type: 'action_pulse', trigger: { type: 'action_pulse', threshold: 120 }, frameScoped: true, frame: { timeState: { actionPulseMs: 120 } } },
  { type: 'shield_absorb', trigger: { type: 'shield_absorb', threshold: 7 }, source: { attackSignals: { shieldAbsorbed: 7 } } },
  { type: 'player_attack', trigger: { type: 'player_attack', threshold: 2 }, frameScoped: true, frame: { timeState: { playerAttackCount: 2 } } }
];

for (const fixture of authoredTriggerCases) {
  test(`${fixture.type} authored trigger starts only its ready source`, () => {
    const pattern = definePattern({
      id: `trigger-${fixture.type}`,
      telegraphMs: 550,
      recoverMs: 0,
      threatCost: 1,
      trigger: fixture.trigger,
      actions: [aimedAction({ targetRule: 'snapshot' })]
    });
    const profile = attackProfile({ id: `profile-${fixture.type}`, initialCooldownMs: 0, patterns: [pattern] });
    const ready = sourceFor(profile, {
      ...fixture.source,
      detachedPatternId: fixture.source?.detached ? pattern.id : undefined
    });
    const waiting = sourceFor(profile, { id: `waiting-${fixture.type}` });
    const frame = frameFor(ready, {
      deltaMs: 0,
      sources: [ready, waiting],
      ...fixture.frame
    });
    const director = new HostileAttackDirector({ profileLookup: () => profile });

    director.update(frame);

    assert.equal(ready.attackState.phase, 'telegraph');
    assert.equal(waiting.attackState.phase, fixture.frameScoped ? 'telegraph' : 'cooldown');
  });
}

test('all seven authored attachment kinds use one bounded runtime switch', () => {
  const player = { x: 0, y: 0, width: 10, height: 10 };
  const host = {
    id: 'attachment-host', x: 120, y: 180, width: 20, height: 20,
    health: 80, maxHealth: 100
  };
  const entities = Object.fromEntries([
    ['spore', { armMs: 0 }],
    ['pod', { armMs: 100 }],
    ['tether', { armMs: 0 }],
    ['mine', { armMs: 100 }],
    ['anchor', { armMs: 0 }],
    ['shield', { armMs: 0 }],
    ['broadcast', { armMs: 0, cadenceSequence: [0.8] }]
  ].map(([kind, extra]) => {
    const entity = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
      attachmentKind: kind,
      health: 20,
      activeMs: 1000,
      radius: 12,
      targetRule: ['spore', 'tether', 'broadcast'].includes(kind) ? 'nearest_ally' : 'current',
      ...extra
    }, { frame: { projectiles: [], sources: [host] } }).entities[0];
    return [kind, entity];
  }));
  host.x = 220;
  host.y = 280;
  const projectiles = Object.values(entities);
  for (const entity of projectiles) {
    updateHostileAttackEntity(entity, 100, player, [host], {
      sources: [host], projectiles, timeState: {}
    });
  }

  for (const kind of ['spore', 'tether']) {
    assert.equal(entities[kind].x + entities[kind].width / 2, 230, kind);
    assert.equal(entities[kind].y + entities[kind].height / 2, 290, kind);
  }
  for (const kind of ['pod', 'mine']) {
    assert.equal(entities[kind].armed, true, kind);
    assert.equal(entities[kind].collides, true, kind);
  }
  assert.equal(entities.anchor.anchored, true);
  assert.equal(entities.anchor.collides, true);
  assert.equal(entities.shield.shieldActive, true);
  assert.equal(entities.shield.collides, false);
  assert.equal(host.attackCadenceScale, 0.8);
  assert.equal(host.attackCadenceMs, 150);
});

test('authored tether beam caps healing and refreshes a non-stacking speed buff', () => {
  const ally = {
    id: 'tether-ally', x: 110, y: 200, width: 20, height: 20,
    health: 80, maxHealth: 100
  };
  const { entities, source } = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    length: 900,
    width: 14,
    activeMs: 1000,
    targetRule: 'lowest_health_ally',
    healPulseMs: 100,
    speedBuff: 0.12
  }, {
    source: { damage: 100, health: 100, maxHealth: 100 },
    frame: { projectiles: [], sources: [ally] }
  });
  const beam = entities[0];
  assert.equal(beam.targetEntityId, ally.id);

  updateHostileAttackEntity(beam, 100, { x: 0, y: 0, width: 10, height: 10 }, [ally], {
    source,
    sources: [ally],
    projectiles: [beam],
    timeState: {}
  });
  assert.equal(ally.health, 95);
  assert.equal(ally.hostileSpeedBuff, 0.12);
  assert.equal(ally.hostileSpeedBuffMs, 150);

  updateHostileAttackEntity(beam, 100, { x: 0, y: 0, width: 10, height: 10 }, [ally], {
    source,
    sources: [ally],
    projectiles: [beam],
    timeState: {}
  });
  assert.equal(ally.health, 100);
  assert.equal(ally.hostileSpeedBuff, 0.12);
});

test('overlapping lowest-health ties keep the first selected ally identity for support effects', () => {
  const position = { x: 110, y: 200, width: 20, height: 20 };
  const healthy = { id: 'overlap-healthy', ...position, health: 90, maxHealth: 100 };
  const firstLowest = { id: 'overlap-first-lowest', ...position, health: 20, maxHealth: 100 };
  const tiedLowest = { id: 'overlap-tied-lowest', ...position, health: 10, maxHealth: 50 };
  const sources = [healthy, firstLowest, tiedLowest];

  const tether = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'tether',
    health: 10,
    armMs: 0,
    activeMs: 1000,
    radius: 12,
    targetRule: 'lowest_health_ally'
  }, { frame: { projectiles: [], sources } }).entities[0];
  const { entities: beams, source } = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    length: 900,
    width: 14,
    activeMs: 1000,
    targetRule: 'lowest_health_ally',
    healPulseMs: 100,
    speedBuff: 0.12
  }, {
    source: { damage: 100, health: 100, maxHealth: 100 },
    frame: { projectiles: [], sources }
  });
  const beam = beams[0];

  assert.equal(tether.hostId, firstLowest.id);
  assert.equal(beam.targetEntityId, firstLowest.id);
  updateHostileAttackEntity(beam, 100, { x: 0, y: 0, width: 10, height: 10 }, sources, {
    source,
    sources,
    projectiles: [beam],
    timeState: {}
  });
  assert.equal(firstLowest.health, 35);
  assert.equal(healthy.health, 90);
  assert.equal(tiedLowest.health, 10);
});

test('lowest-health selection ignores a throwing entity id without mutating frozen sparse input', () => {
  let idReads = 0;
  const candidate = Object.freeze({
    x: 110,
    y: 200,
    width: 20,
    height: 20,
    health: 10,
    maxHealth: 100,
    get id() {
      idReads += 1;
      throw new Error('poisoned id');
    }
  });
  const descriptorsBefore = Object.getOwnPropertyDescriptors(candidate);
  const sources = [];
  sources[1] = candidate;
  Object.freeze(sources);

  const point = resolveAuthoredTarget(TARGET_RULE.LOWEST_HEALTH_ALLY, {
    source: { id: 'selector-source', x: 700, y: 260, width: 40, height: 40, health: 100, maxHealth: 100 },
    player: { x: 0, y: 0, width: 1, height: 1 },
    sources
  });

  assert.deepEqual(point, { x: 120, y: 210 });
  assert.equal(idReads, 1);
  assert.deepEqual(Object.getOwnPropertySymbols(point), []);
  assert.deepEqual(Object.getOwnPropertyDescriptors(candidate), descriptorsBefore);
  assert.equal(Object.isFrozen(sources), true);
});

test('lowest-health selection reads an unstable entity id once and freezes that identity', () => {
  let idReads = 0;
  const candidate = Object.freeze({
    x: 110,
    y: 200,
    width: 20,
    height: 20,
    health: 10,
    maxHealth: 100,
    get id() {
      idReads += 1;
      return `unstable-${idReads}`;
    }
  });
  const descriptorsBefore = Object.getOwnPropertyDescriptors(candidate);
  const sources = [];
  sources[2] = candidate;
  Object.freeze(sources);

  const point = resolveAuthoredTarget(TARGET_RULE.LOWEST_HEALTH_ALLY, {
    source: { id: 'selector-source', x: 700, y: 260, width: 40, height: 40, health: 100, maxHealth: 100 },
    player: { x: 0, y: 0, width: 1, height: 1 },
    sources
  });
  const identitySymbols = Object.getOwnPropertySymbols(point);

  assert.deepEqual(point, { x: 120, y: 210 });
  assert.equal(idReads, 1);
  assert.equal(identitySymbols.length, 1);
  assert.equal(point[identitySymbols[0]], 'unstable-1');
  assert.deepEqual(Object.getOwnPropertyDescriptors(candidate), descriptorsBefore);
  assert.equal(Object.isFrozen(sources), true);
});

function proxiedIdAlly(readId) {
  const backing = {
    x: 110,
    y: 200,
    width: 20,
    height: 20,
    health: 10,
    maxHealth: 100
  };
  const ally = new Proxy(backing, {
    get(target, property, receiver) {
      if (property === 'id') return readId();
      return Reflect.get(target, property, receiver);
    }
  });
  const sources = [];
  sources[2] = ally;
  Object.freeze(sources);
  return { ally, backing, sources };
}

test('a throwing ally id cannot abort beam binding or its later support update', () => {
  let idReads = 0;
  const { backing, sources } = proxiedIdAlly(() => {
    idReads += 1;
    throw new Error('throwing beam id');
  });
  const before = { ...backing };
  let fixture;

  assert.doesNotThrow(() => {
    fixture = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
      length: 900,
      width: 14,
      activeMs: 1000,
      targetRule: 'lowest_health_ally',
      healPulseMs: 100,
      speedBuff: 0.12
    }, { frame: { projectiles: [], sources } });
  });

  const beam = fixture.entities[0];
  assert.equal(idReads, 1);
  assert.equal(beam.targetEntityId, null);
  assert.deepEqual(beam.targetSnapshot, { x: 120, y: 210 });
  assert.doesNotThrow(() => updateHostileAttackEntity(
    beam,
    100,
    { x: 0, y: 0, width: 10, height: 10 },
    sources,
    { source: fixture.source, sources, projectiles: [beam], timeState: {} }
  ));
  assert.equal(idReads, 1);
  assert.deepEqual(backing, before);
  assert.equal(Object.hasOwn(sources, 0), false);
  assert.equal(Object.isFrozen(sources), true);
});

test('a throwing ally id cannot abort attachment binding or its later lifecycle update', () => {
  let idReads = 0;
  const { backing, sources } = proxiedIdAlly(() => {
    idReads += 1;
    throw new Error('throwing attachment id');
  });
  const before = { ...backing };
  let fixture;

  assert.doesNotThrow(() => {
    fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
      attachmentKind: 'tether',
      health: 10,
      armMs: 0,
      activeMs: 1000,
      radius: 12,
      targetRule: 'lowest_health_ally'
    }, { frame: { projectiles: [], sources } });
  });

  const attachment = fixture.entities[0];
  assert.equal(idReads, 1);
  assert.equal(attachment.hostId, null);
  assert.deepEqual(attachment.targetSnapshot, { x: 120, y: 210 });
  assert.doesNotThrow(() => updateHostileAttackEntity(
    attachment,
    100,
    { x: 0, y: 0, width: 10, height: 10 },
    sources,
    { source: fixture.source, sources, projectiles: [attachment], timeState: {} }
  ));
  assert.equal(idReads, 1);
  assert.equal(attachment.expired, true);
  assert.deepEqual(backing, before);
  assert.equal(Object.hasOwn(sources, 1), false);
  assert.equal(Object.isFrozen(sources), true);
});

test('beam binding reads a changing ally id once and reuses its captured identity and reference', () => {
  let idReads = 0;
  const { backing, sources } = proxiedIdAlly(() => `changing-beam-${++idReads}`);
  const geometryBefore = { x: backing.x, y: backing.y, width: backing.width, height: backing.height };
  const fixture = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    length: 900,
    width: 14,
    activeMs: 1000,
    targetRule: 'lowest_health_ally',
    healPulseMs: 100,
    speedBuff: 0.12
  }, { frame: { projectiles: [], sources } });
  const beam = fixture.entities[0];

  assert.equal(idReads, 1);
  assert.equal(beam.targetEntityId, 'changing-beam-1');
  assert.deepEqual(beam.targetSnapshot, { x: 120, y: 210 });
  updateHostileAttackEntity(
    beam,
    100,
    { x: 0, y: 0, width: 10, height: 10 },
    sources,
    { source: fixture.source, sources, projectiles: [beam], timeState: {} }
  );
  assert.equal(idReads, 1);
  assert.equal(backing.health, 25);
  assert.deepEqual(
    { x: backing.x, y: backing.y, width: backing.width, height: backing.height },
    geometryBefore
  );
  assert.equal(Object.hasOwn(sources, 0), false);
  assert.equal(Object.isFrozen(sources), true);
});

test('attachment binding reads a changing ally id once and follows its captured reference', () => {
  let idReads = 0;
  const { backing, sources } = proxiedIdAlly(() => `changing-attachment-${++idReads}`);
  const before = { ...backing };
  const fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'tether',
    health: 10,
    armMs: 0,
    activeMs: 1000,
    radius: 12,
    targetRule: 'lowest_health_ally'
  }, { frame: { projectiles: [], sources } });
  const attachment = fixture.entities[0];

  assert.equal(idReads, 1);
  assert.equal(attachment.hostId, 'changing-attachment-1');
  assert.deepEqual(attachment.targetSnapshot, { x: 120, y: 210 });
  assert.deepEqual(backing, before);
  backing.x = 210;
  backing.y = 300;
  updateHostileAttackEntity(
    attachment,
    100,
    { x: 0, y: 0, width: 10, height: 10 },
    sources,
    { source: fixture.source, sources, projectiles: [attachment], timeState: {} }
  );

  assert.equal(idReads, 1);
  assert.notEqual(attachment.expired, true);
  assert.deepEqual(
    { x: attachment.x + attachment.width / 2, y: attachment.y + attachment.height / 2 },
    { x: 220, y: 310 }
  );
  assert.equal(Object.hasOwn(sources, 1), false);
  assert.equal(Object.isFrozen(sources), true);
});

test('a dead beam host stays detached even if the same entity later regains health', () => {
  const ally = {
    id: 'dead-beam-host', x: 110, y: 200, width: 20, height: 20, health: 10, maxHealth: 100
  };
  const sources = [ally];
  const fixture = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    length: 900,
    width: 14,
    activeMs: 1000,
    targetRule: 'lowest_health_ally',
    healPulseMs: 100,
    speedBuff: 0.12
  }, { frame: { projectiles: [], sources } });
  const beam = fixture.entities[0];

  ally.health = 0;
  updateHostileAttackEntity(
    beam,
    100,
    { x: 0, y: 0, width: 10, height: 10 },
    sources,
    { source: fixture.source, sources, projectiles: [beam], timeState: {} }
  );
  assert.equal(ally.health, 0);

  ally.health = 20;
  updateHostileAttackEntity(
    beam,
    100,
    { x: 0, y: 0, width: 10, height: 10 },
    sources,
    { source: fixture.source, sources, projectiles: [beam], timeState: {} }
  );
  assert.equal(ally.health, 20);
  assert.equal(ally.hostileSpeedBuff, undefined);
});

test('a tether expires without following a bound host that was removed', () => {
  const ally = {
    id: 'removed-tether-host', x: 110, y: 200, width: 20, height: 20, health: 10, maxHealth: 100
  };
  const sources = [ally];
  const fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'tether',
    health: 10,
    armMs: 0,
    activeMs: 1000,
    radius: 12,
    targetRule: 'lowest_health_ally'
  }, { frame: { projectiles: [], sources } });
  const tether = fixture.entities[0];
  const initialCenter = { x: tether.centerX, y: tether.centerY };

  ally.removed = true;
  ally.x = 310;
  ally.y = 300;
  updateHostileAttackEntity(
    tether,
    100,
    { x: 0, y: 0, width: 10, height: 10 },
    sources,
    { source: fixture.source, sources, projectiles: [tether], timeState: {} }
  );

  assert.equal(tether.expired, true);
  assert.deepEqual({ x: tether.centerX, y: tether.centerY }, initialCenter);
});

test('source defeat resolves a bound spore without rereading a changing host id', () => {
  let idReads = 0;
  const { ally, backing, sources } = proxiedIdAlly(() => `changing-defeat-${++idReads}`);
  const fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'spore',
    health: 10,
    armMs: 0,
    activeMs: 1000,
    radius: 12,
    tag: 'bound-spore',
    targetRule: 'lowest_health_ally'
  }, { frame: { projectiles: [], sources } });
  const spore = fixture.entities[0];
  const nearby = {
    id: 'nearby-bound-spore', x: 150, y: 200, width: 20, height: 20, health: 50, maxHealth: 100
  };
  const director = new HostileAttackDirector({ profileLookup: () => null, logger: { warn() {} } });
  const unrelated = { hostileAttack: true, sourceId: 'unrelated-source', collides: true };

  backing.health = 0;
  const handled = director.onSourceDefeated({
    source: ally,
    projectiles: [unrelated, spore],
    sources: [ally, nearby]
  });

  assert.equal(handled, true);
  assert.equal(idReads, 1);
  assert.equal(director.tagEvents.has('direct-cast:bound-spore:host_lost'), true);
  assert.equal(nearby.health, 65);
});

test('source defeat does not resolve a bound spore for a same-id replacement', () => {
  const original = {
    id: 'same-id-spore-host', x: 110, y: 200, width: 20, height: 20, health: 10, maxHealth: 100
  };
  const fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'spore',
    health: 10,
    armMs: 0,
    activeMs: 1000,
    radius: 12,
    tag: 'same-id-spore',
    targetRule: 'lowest_health_ally'
  }, { frame: { projectiles: [], sources: [original] } });
  const replacement = { ...original, health: 0 };
  const nearby = {
    id: 'same-id-nearby', x: 150, y: 200, width: 20, height: 20, health: 50, maxHealth: 100
  };
  const director = new HostileAttackDirector({ profileLookup: () => null, logger: { warn() {} } });

  const handled = director.onSourceDefeated({
    source: replacement,
    projectiles: fixture.entities,
    sources: [replacement, nearby]
  });

  assert.equal(handled, false);
  assert.equal(director.tagEvents.has('direct-cast:same-id-spore:host_lost'), false);
  assert.equal(nearby.health, 50);
});

test('source defeat ignores stale non-spore bindings and is independent of projectile order', () => {
  let idReads = 0;
  const { ally, backing, sources } = proxiedIdAlly(() => `ordered-defeat-${++idReads}`);
  const oldBeam = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    length: 900,
    width: 14,
    activeMs: 1000,
    targetRule: 'lowest_health_ally'
  }, { frame: { projectiles: [], sources } }).entities[0];
  const newSpore = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'spore',
    health: 10,
    armMs: 0,
    activeMs: 1000,
    radius: 12,
    tag: 'ordered-spore',
    targetRule: 'lowest_health_ally'
  }, { frame: { projectiles: [], sources } }).entities[0];
  const owned = {
    hostileAttack: true,
    sourceId: newSpore.hostId,
    castId: 'owned-after-new-spore',
    collides: true
  };
  const director = new HostileAttackDirector({ profileLookup: () => null, logger: { warn() {} } });

  assert.equal(oldBeam.targetEntityId, 'ordered-defeat-1');
  assert.equal(newSpore.hostId, 'ordered-defeat-2');
  backing.health = 0;
  const handled = director.onSourceDefeated({
    source: ally,
    projectiles: [oldBeam, owned, newSpore],
    sources: [ally]
  });

  assert.equal(handled, true);
  assert.equal(idReads, 2);
  assert.equal(owned.expired, true);
  assert.equal(owned.collides, false);
  assert.equal(director.tagEvents.has('direct-cast:ordered-spore:host_lost'), true);
});

test('an exact attachment selection rejects a changing-id alias of the attack source', () => {
  let idReads = 0;
  const { sources } = proxiedIdAlly(() => (++idReads === 1 ? 'direct-source' : `changed-alias-${idReads}`));
  const fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'tether',
    health: 10,
    armMs: 0,
    activeMs: 1000,
    radius: 12,
    targetRule: 'lowest_health_ally'
  }, { frame: { projectiles: [], sources } });
  const tether = fixture.entities[0];

  assert.equal(idReads, 1);
  assert.equal(tether.hostId, null);
  updateHostileAttackEntity(
    tether,
    100,
    { x: 0, y: 0, width: 10, height: 10 },
    sources,
    { source: fixture.source, sources, projectiles: [tether], timeState: {} }
  );
  assert.equal(idReads, 1);
  assert.equal(tether.expired, true);
});

test('broadcast cadence scales never stack below 0.72 and reset after 150ms', () => {
  const profile = attackProfile({ id: 'broadcast-host-profile', initialCooldownMs: 5000 });
  const ally = sourceFor(profile, { id: 'broadcast-host' });
  const makeBroadcast = (scale) => spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'broadcast', health: 10, armMs: 0, activeMs: 1000, radius: 10,
    targetRule: 'nearest_ally', cadenceSequence: [scale]
  }, { frame: { projectiles: [], sources: [ally] } }).entities[0];
  const broadcasts = [makeBroadcast(0.5), makeBroadcast(0.8)];
  for (const entity of broadcasts) {
    updateHostileAttackEntity(entity, 0, { x: 0, y: 0, width: 1, height: 1 }, [ally], {
      sources: [ally], projectiles: broadcasts, timeState: {}
    });
  }
  assert.equal(ally.attackCadenceScale, 0.72);
  assert.equal(ally.attackCadenceMs, 150);

  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.update(frameFor(ally, { deltaMs: 149 }));
  assert.equal(ally.attackCadenceScale, 0.72);
  assert.equal(ally.attackCadenceMs, 1);
  director.update(frameFor(ally, { deltaMs: 1 }));
  assert.equal(ally.attackCadenceScale, 1);
  assert.equal(ally.attackCadenceMs, 0);
});

test('authored zone pull fields clamp displacement to 90 pixels per second', () => {
  const makeZone = (params) => spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    shape: 'circle', radius: 80, activeMs: 1000, pulseMs: 100,
    pulseActiveMs: 100, targetRule: 'snapshot', ...params
  }).entities[0];
  const vertical = makeZone({ pullY: 999 });
  const verticalPlayer = { x: 100, y: 200, width: 20, height: 20 };
  updateHostileAttackEntity(vertical, 100, verticalPlayer, [], {
    sources: [], projectiles: [vertical], timeState: {}
  });
  assertClose(verticalPlayer.y, 209);

  const opposite = makeZone({ pullOppositeCharge: 999 });
  const oppositePlayer = { x: 100, y: 200, width: 20, height: 20 };
  const charge = {
    hostileAttack: true, castId: opposite.castId, primitive: ATTACK_PRIMITIVE.CHARGE,
    vx: 100, vy: 0, removed: false
  };
  updateHostileAttackEntity(opposite, 100, oppositePlayer, [], {
    sources: [], projectiles: [opposite, charge], timeState: {}
  });
  assertClose(oppositePlayer.x, 91);
  assertClose(oppositePlayer.y, 200);
});

test('authored zone pull integrates its active lifetime across frame partitions', () => {
  const simulate = (parts) => {
    const zone = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
      shape: 'circle', radius: 80, activeMs: 900, pulseMs: 300,
      targetRule: 'snapshot', pullY: -78
    }).entities[0];
    const player = { x: 100, y: 200, width: 20, height: 20 };
    const projectiles = [zone];
    for (const deltaMs of parts) {
      updateHostileAttackEntity(zone, deltaMs, player, [], {
        sources: [], projectiles, timeState: {}
      });
    }
    return player.y - 200;
  };

  const wholeFrame = simulate([1000]);
  const tenFrames = simulate(Array.from({ length: 10 }, () => 100));

  assertClose(wholeFrame, -70.2);
  assertClose(tenFrames, -70.2);
});

test('authored cardinal and mirrored angle routing stays ID and damage atomic', () => {
  const cardinal = spawnFixture(ATTACK_PRIMITIVE.RADIAL, {
    speed: 100, count: 7, gapRadians: 0, cardinal: true, lifeMs: 1000, size: 8
  }).entities;
  assert.equal(cardinal.length, 4);
  assert.deepEqual(cardinal.map((entity) => Math.round(Math.atan2(entity.vy, entity.vx) * 1e9) / 1e9), [
    0, Math.round(Math.PI / 2 * 1e9) / 1e9, Math.round(Math.PI * 1e9) / 1e9,
    Math.round(-Math.PI / 2 * 1e9) / 1e9
  ]);

  const mirrored = spawnFixture(ATTACK_PRIMITIVE.CURVE, {
    speed: 200, angularVelocity: 0.75, mirroredPair: true, lifeMs: 1000, size: 8
  }).entities;
  assert.equal(mirrored.length, 2);
  assert.equal(new Set(mirrored.map((entity) => entity.attackEntityId)).size, 2);
  assert.deepEqual(mirrored.map((entity) => entity.angularVelocity), [0.75, -0.75]);
  assert.deepEqual(mirrored.map((entity) => entity.damage), [50, 50]);
  assert.deepEqual(mirrored.map((entity) => entity.plannedEntityCount), [2, 2]);
});

test('authored line and wall counts freeze one safe lane and invert only the newest gap', () => {
  const beam = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    length: 800, width: 10, activeMs: 200, lineCount: 3, safeLane: 1,
    direction: 'vertical', fixedOpenLane: true
  }).entities;
  assert.equal(beam.length, 3);
  assert.deepEqual(beam.map((entity) => entity.safeLane), [1, 1, 1]);
  assert.deepEqual(beam.map((entity) => entity.laneIndex), [0, 2, 3]);

  const priorWalls = [140, 260].map((gapCenter, index) => ({
    hostileAttack: true, primitive: ATTACK_PRIMITIVE.WALL, sourceId: 'direct-source',
    castId: `older-${index}`, gapCenter, removed: false, expired: false
  }));
  const walls = spawnFixture(ATTACK_PRIMITIVE.WALL, {
    direction: 'left', speed: 80, thickness: 20, gapSize: 80, activeMs: 1000,
    wallCount: 3, fixedOpenLane: true, invertPreviousGap: true
  }, { frame: { projectiles: priorWalls } }).entities;
  assert.equal(walls.length, 3);
  assert.deepEqual(walls.map((entity) => entity.gapCenter), [340, 340, 340]);
});

test('authored paths are copied, mirrored, capped, and advanced by segment', () => {
  const history = Array.from({ length: 10 }, (_, index) => ({ x: (index + 1) * 10, y: 280 }));
  const before = structuredClone(history);
  const entity = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 100, lifeMs: 1000, size: 8, pathRule: 'recorded_player_segment',
    recordPath: true, reverseRecordedPath: true, mirrorX: true
  }, { state: { history } }).entities[0];

  assert.deepEqual(history, before);
  assert.equal(entity.path.length, 8);
  assert.deepEqual(entity.path[0], { x: 700, y: 280 });
  assert.deepEqual(entity.path.at(-1), { x: 770, y: 280 });
  updateHostileAttackEntity(entity, 100, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(entity.segmentIndex, 0);
  assertClose(entity.x + entity.width / 2, 710);
  assertClose(entity.y + entity.height / 2, 280);
});

test('authored path charges sample actual segment centers for later trail origins', () => {
  const charge = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
    speed: 300,
    durationMs: 1200,
    width: 20,
    trailEveryMs: 250,
    segments: 3,
    zigzagOffset: 0,
    tag: 'segmented-charge'
  }, { state: { targetSnapshot: { x: 420, y: 280 } } }).entities[0];

  updateHostileAttackEntity(charge, 1000, { x: 0, y: 0, width: 1, height: 1 });
  const expectedTrail = [645, 570, 495, 420].map((x) => ({
    x,
    y: 280,
    tag: 'segmented-charge'
  }));
  assert.deepEqual(charge.trail, expectedTrail);
  assert.ok(charge.trail.length <= 12);

  const routed = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 100,
    lifeMs: 1000,
    size: 8,
    originRule: 'charge_trail'
  }, { frame: { projectiles: [charge] } }).entities;
  assert.deepEqual(routed.map((entity) => entity.sourceSnapshot), expectedTrail.map(({ x, y }) => ({ x, y })));
});

test('authored path completion is partition-stable and continues linearly without duplicate endpoints', () => {
  const params = {
    speed: 200,
    durationMs: 2000,
    width: 20,
    trailEveryMs: 100,
    segments: 2,
    zigzagOffset: 40,
    tag: 'path-continuation'
  };
  const state = { targetSnapshot: { x: 620, y: 280 } };
  const single = spawnFixture(ATTACK_PRIMITIVE.CHARGE, params, { state }).entities[0];
  const partitioned = spawnFixture(ATTACK_PRIMITIVE.CHARGE, params, { state }).entities[0];

  updateHostileAttackEntity(single, 900, { x: 0, y: 0, width: 1, height: 1 });
  for (const deltaMs of [400, 500]) {
    updateHostileAttackEntity(partitioned, deltaMs, { x: 0, y: 0, width: 1, height: 1 });
  }

  const centerOf = (entity) => ({
    x: entity.x + entity.width / 2,
    y: entity.y + entity.height / 2
  });
  assertClose(centerOf(single).x, centerOf(partitioned).x);
  assertClose(centerOf(single).y, centerOf(partitioned).y);
  assert.equal(single.trail.length, partitioned.trail.length);
  single.trail.forEach((point, index) => {
    assertClose(point.x, partitioned.trail[index].x);
    assertClose(point.y, partitioned.trail[index].y);
    assert.equal(point.tag, partitioned.trail[index].tag);
  });
  assert.equal(new Set(single.trail.map((point) => `${point.x}:${point.y}`)).size, single.trail.length);

  const beforeContinuation = centerOf(single);
  updateHostileAttackEntity(single, 100, { x: 0, y: 0, width: 1, height: 1 });
  assertClose(centerOf(single).x, beforeContinuation.x + single.vx * 0.1);
  assertClose(centerOf(single).y, beforeContinuation.y + single.vy * 0.1);
});

test('straight charge trails sample the entity center for later authored origins', () => {
  const charge = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
    speed: 100,
    durationMs: 500,
    width: 20,
    trailEveryMs: 100,
    tag: 'centered-charge'
  }, { state: { targetSnapshot: { x: 620, y: 280 } } }).entities[0];

  updateHostileAttackEntity(charge, 100, { x: 0, y: 0, width: 1, height: 1 });
  assert.deepEqual(charge.trail, [{ x: 710, y: 280, tag: 'centered-charge' }]);

  const routed = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 100,
    lifeMs: 1000,
    size: 8,
    originRule: 'charge_trail'
  }, { frame: { projectiles: [charge] } }).entities;
  assert.deepEqual(routed.map((entity) => entity.sourceSnapshot), [{ x: 710, y: 280 }]);
});

test('authored world-edge motion bounces at most once', () => {
  const entity = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 100, lifeMs: 1000, size: 8, bounceAtWorldEdge: true
  }, {
    source: { x: 780, y: 280, w: 20, h: 20 },
    state: { targetSnapshot: { x: 900, y: 290 } }
  }).entities[0];
  updateHostileAttackEntity(entity, 200, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(entity.bounced, true);
  assert.ok(entity.vx < 0);
  entity.x = 0;
  updateHostileAttackEntity(entity, 100, { x: 0, y: 0, width: 1, height: 1 });
  assert.ok(entity.vx < 0);
});

test('authored origins route related cast geometry without mutating its trail', () => {
  const trail = Array.from({ length: 10 }, (_, index) => ({ x: 40 + index * 10, y: 60 + index }));
  const before = structuredClone(trail);
  const related = [
    {
      hostileAttack: true, castId: 'direct-cast', primitive: ATTACK_PRIMITIVE.CHARGE,
      attackEntityId: 'charge', x: 300, y: 200, width: 20, height: 20, trail,
      removed: false, expired: false
    },
    {
      hostileAttack: true, castId: 'direct-cast', primitive: ATTACK_PRIMITIVE.RETURN,
      attackEntityId: 'bounce', x: 500, y: 400, width: 20, height: 20,
      bounced: true, removed: false, expired: false
    }
  ];
  const cases = [
    [ORIGIN_RULE.HISTORY_RECENT, [{ x: 80, y: 90 }]],
    [ORIGIN_RULE.EDGE_TOP, [{ x: 110, y: -20 }]],
    [ORIGIN_RULE.EDGE_BOTTOM, [{ x: 110, y: 620 }]],
    [ORIGIN_RULE.CHARGE_END, [{ x: 310, y: 210 }]],
    [ORIGIN_RULE.CHARGE_TRAIL, trail.slice(-8)],
    [ORIGIN_RULE.CHARGE_TURNS, trail.slice(-3)],
    [ORIGIN_RULE.WORLD_BOUNCE, [{ x: 510, y: 410 }]]
  ];
  for (const [originRule, expected] of cases) {
    const entities = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
      speed: 100, lifeMs: 1000, size: 8, originRule
    }, {
      state: { history: [{ x: 20, y: 30 }, { x: 80, y: 90 }] },
      frame: { projectiles: related }
    }).entities;
    assert.deepEqual(entities.map((entity) => entity.sourceSnapshot), expected, originRule);
  }
  assert.deepEqual(trail, before);
});

test('missing authored related entities skip atomically instead of falling back to the player', () => {
  for (const params of [
    { followWall: true },
    { requireOpenWallGap: true },
    { spawnFromSplitChild: 1 }
  ]) {
    let allocated = 0;
    const fixture = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
      speed: 100, lifeMs: 1000, size: 8, ...params
    }, { allocateEntityId: () => ++allocated });
    assert.deepEqual(fixture.entities, [], JSON.stringify(params));
    assert.equal(allocated, 0, JSON.stringify(params));
  }
});

test('shared authored modifiers clamp signals and preserve frozen target routing', () => {
  const charge = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
    speed: 300, durationMs: 500, width: 20, trailEveryMs: 100,
    actionPulseScale: 0.5, maxExtraDurationMs: 200, pierce: 99
  }, { frame: { projectiles: [], timeState: { actionPulseMs: 1000 } } }).entities[0];
  assert.equal(charge.lifeMs, 700);
  assert.equal(charge.pierceWalls, 2);

  const lateral = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 100, lifeMs: 1000, size: 8, lateralStep: 30
  }, { state: { targetSnapshot: { x: 900, y: 280 } } }).entities[0];
  assertClose(lateral.x + lateral.width / 2, 720);
  assertClose(lateral.y + lateral.height / 2, 310);
  assert.deepEqual(lateral.targetSnapshot, { x: 900, y: 280 });
});

test('a zero authored trail cadence disables charge sampling without invalid motion', () => {
  const entity = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
    speed: 300, durationMs: 500, width: 20, trailEveryMs: 0
  }).entities[0];
  updateHostileAttackEntity(entity, 100, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(entity.expired, undefined);
  assert.deepEqual(entity.trail, []);
  assert.equal(isFiniteHostileEntity(entity), true);
});

test('runtime-unknown authored vocabulary disables only that source', () => {
  const healthyProfile = attackProfile({ id: 'runtime-vocabulary-healthy', initialCooldownMs: 0 });
  const invalidBase = attackProfile({ id: 'runtime-vocabulary-invalid', initialCooldownMs: 0 });
  const invalidPattern = invalidBase.patterns['aimed-shot'];
  const invalidProfile = {
    ...invalidBase,
    patterns: {
      ...invalidBase.patterns,
      [invalidPattern.id]: {
        ...invalidPattern,
        actions: [{
          ...invalidPattern.actions[0],
          primitive: ATTACK_PRIMITIVE.ATTACHMENT,
          params: { attachmentKind: 'poisoned-runtime-kind' }
        }]
      }
    }
  };
  const invalid = sourceFor(invalidProfile);
  const healthy = sourceFor(healthyProfile);
  const frame = {
    deltaMs: 0,
    player: { x: 100, y: 200, w: 20, h: 20 },
    sources: [invalid, healthy],
    projectiles: []
  };
  const director = new HostileAttackDirector({
    profileLookup: (source) => source === invalid ? invalidProfile : healthyProfile,
    logger: { warn() {} }
  });

  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);

  assert.equal(invalid.attackState.disabledReason, 'invalid-profile');
  assert.notEqual(healthy.attackState.disabledReason, 'invalid-profile');
  assert.ok(frame.projectiles.length > 0);
  assert.ok(frame.projectiles.every((entity) => entity.sourceId === healthy.id));
});

test('authored profile inputs fail closed on sparse and poisoned proxy structures', () => {
  const poisonedParams = new Proxy({ speed: 100 }, {
    ownKeys() {
      throw new Error('poisoned authored params');
    }
  });
  assert.throws(() => defineAction({
    primitive: ATTACK_PRIMITIVE.AIMED,
    counterKind: COUNTER_KIND.PARRY,
    visualKind: 'poisoned-proxy',
    damageShare: 1,
    params: poisonedParams
  }));

  const valid = attackProfile({ id: 'sparse-runtime', initialCooldownMs: 0 });
  const pattern = valid.patterns['aimed-shot'];
  const sparseActions = new Array(2);
  sparseActions[0] = pattern.actions[0];
  const sparse = {
    ...valid,
    patterns: { ...valid.patterns, [pattern.id]: { ...pattern, actions: sparseActions } }
  };
  const source = sourceFor(valid);
  const director = new HostileAttackDirector({
    profileLookup: () => sparse,
    logger: { warn() {} }
  });
  director.update(frameFor(source));
  assert.equal(source.attackState.disabledReason, 'invalid-profile');
});

test('split-child authored origins use one exact copied center', () => {
  const child = {
    hostileAttack: true,
    castId: 'direct-cast',
    attackEntityId: 'hae-parent-child-1',
    x: 300,
    y: 200,
    width: 20,
    height: 10,
    removed: false,
    expired: false
  };
  const before = structuredClone(child);
  const entity = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 100, lifeMs: 1000, size: 8, spawnFromSplitChild: 1
  }, { frame: { projectiles: [child] } }).entities[0];
  assert.deepEqual(entity.sourceSnapshot, { x: 310, y: 205 });
  assert.deepEqual(child, before);
});

test('split-child actions wait for a live parent to split and stop waiting when it disappears', () => {
  const split = primitiveAction(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180, splitAfterMs: 520, childCount: 2, childSpeed: 260, lifeMs: 2200, size: 12
  }, { damageShare: 0.5 });
  const childShot = primitiveAction(ATTACK_PRIMITIVE.HOMING, {
    speed: 180, turnRate: 1, homingMs: 600, lifeMs: 1800, size: 8,
    spawnFromSplitChild: 0
  }, { damageShare: 0.5 });
  const pattern = definePattern({
    id: 'deferred-split-child', telegraphMs: 550, recoverMs: 0, threatCost: 1,
    actions: [split, childShot]
  });
  const profile = attackProfile({ id: 'deferred-split-child-profile', initialCooldownMs: 0, patterns: [pattern] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);

  assert.equal(source.attackState.phase, 'release');
  assert.deepEqual(source.attackState.firedActionIndexes, [0]);
  assert.equal(frame.projectiles.length, 1);

  frame.projectiles.splice(0, 1);
  frame.deltaMs = 0;
  director.update(frame);

  assert.equal(source.attackState.phase, 'cooldown');
  assert.deepEqual(source.attackState.firedActionIndexes, []);
});

test('attack state uses the locked serializable field names', () => {
  assert.deepEqual(Object.keys(hostileAttackSystem).sort(), [
    'HostileAttackDirector',
    'HostileThreatBudget',
    'MAX_HOSTILE_ATTACK_ENTITIES',
    'cancelHostileSpawnReservation',
    'commitHostileSpawnReservation',
    'hostileAttackIntersectsRect',
    'isFiniteHostileEntity',
    'resolveAuthoredTarget',
    'spawnHostileActionEntities',
    'updateHostileAttackEntity'
  ]);
  const source = sourceFor({ id: 'missing-state' });
  const director = new HostileAttackDirector({ profileLookup: () => null, logger: { warn() {} } });
  director.update(frameFor(source));
  director.clear({ sources: [source], projectiles: [] });
  assert.deepEqual(source.attackState, lockedAttackState());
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
    actionIndex: 0,
    visualKind: 'test-shot',
    color: undefined,
    ageMs: 0,
    chargeMs: 550,
    width: 2,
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
  const entity = frame.projectiles[0];
  assert.deepEqual(Object.keys(entity).sort(), LOCKED_ATTACK_ENTITY_KEYS);
  assert.equal(Object.hasOwn(entity, 'id'), false);
  assert.deepEqual({
    attackEntityId: entity.attackEntityId,
    sourceId: entity.sourceId,
    castId: entity.castId,
    owner: entity.owner,
    hostileAttack: entity.hostileAttack,
    profileId: entity.profileId,
    patternId: entity.patternId,
    actionIndex: entity.actionIndex,
    primitive: entity.primitive,
    counterKind: entity.counterKind,
    visualKind: entity.visualKind,
    parryable: entity.parryable,
    consumeOnHit: entity.consumeOnHit,
    collides: entity.collides,
    damage: entity.damage,
    damagePerHit: entity.damagePerHit,
    remainingHits: entity.remainingHits,
    plannedEntityCount: entity.plannedEntityCount,
    hitCooldownMs: entity.hitCooldownMs,
    nextPlayerHitMs: entity.nextPlayerHitMs,
    x: entity.x,
    y: entity.y,
    width: entity.width,
    height: entity.height,
    ageMs: entity.ageMs,
    lifeMs: entity.lifeMs,
    threatCost: entity.threatCost,
    fullScreen: entity.fullScreen,
    sourceSnapshot: entity.sourceSnapshot,
    targetSnapshot: entity.targetSnapshot,
    params: entity.params,
    trail: entity.trail,
    collisionShapes: entity.collisionShapes,
    removed: entity.removed
  }, {
    attackEntityId: 'hae-1',
    sourceId: source.id,
    castId: 'cast-1',
    owner: 'enemy',
    hostileAttack: true,
    profileId: profile.id,
    patternId: 'aimed-shot',
    actionIndex: 0,
    primitive: 'aimed',
    counterKind: 'parry',
    visualKind: 'test-shot',
    parryable: true,
    consumeOnHit: true,
    collides: true,
    damage: 20,
    damagePerHit: 20,
    remainingHits: 1,
    plannedEntityCount: 1,
    hitCooldownMs: 0,
    nextPlayerHitMs: 0,
    x: 716,
    y: 276,
    width: 8,
    height: 8,
    ageMs: 0,
    lifeMs: 1800,
    threatCost: 1,
    fullScreen: false,
    sourceSnapshot: { x: 720, y: 280 },
    targetSnapshot: { x: 110, y: 210 },
    params: { speed: 300, lifeMs: 1800, size: 8, targetMode: 'snapshot' },
    trail: [],
    collisionShapes: [],
    removed: false
  });
  assert.ok(Math.abs(Math.hypot(entity.vx, entity.vy) - 300) < 1e-9);
  assert.equal(source.attackState.phase, 'recover');
  assert.deepEqual(source.attackState.firstUsePatternIds, ['aimed-shot']);
  assert.deepEqual(Object.keys(source.attackState).sort(), LOCKED_ATTACK_STATE_KEYS);
  assert.deepEqual(cues[1], { stage: 'release', counterKind: 'parry', profileId: profile.id });

  frame.deltaMs = 700;
  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.rotationIndex, 1);
  assert.equal(source.attackState.castId, null);
  assert.deepEqual(Object.keys(source.attackState).sort(), LOCKED_ATTACK_STATE_KEYS);
  assert.equal(director.budget.reserved, 1);
  director.onEntityRemoved(frame.projectiles[0]);
  director.reconcile(frame);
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

test('tracking on a later action leaves the first action telegraph and release locked', () => {
  const pattern = definePattern({
    id: 'later-action-tracking',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [
      primitiveAction(ATTACK_PRIMITIVE.AIMED, {
        speed: 200, lifeMs: 1000, size: 8, targetRule: 'snapshot'
      }, { damageShare: 0.5 }),
      primitiveAction(ATTACK_PRIMITIVE.AIMED, {
        speed: 200, lifeMs: 1000, size: 8, targetRule: 'snapshot', trackUntilRelease: true
      }, { damageShare: 0.5 })
    ]
  });
  const profile = attackProfile({
    id: 'later-action-tracking-profile', initialCooldownMs: 0, rotation: [pattern.id], patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20 }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  frame.player.x = 500;
  frame.player.y = 390;
  frame.deltaMs = 549;
  director.update(frame);

  assert.deepEqual(source.attackState.targetSnapshot, { x: 100, y: 100 });
  assert.deepEqual(
    { x: source.attackTelegraphs[0].x2, y: source.attackTelegraphs[0].y2 },
    { x: 100, y: 100 }
  );
  assert.equal(source.attackTelegraphs[0].ageMs, 549);

  frame.deltaMs = 1;
  director.update(frame);
  const first = frame.projectiles.find((entity) => entity.actionIndex === 0);
  const tracked = frame.projectiles.find((entity) => entity.actionIndex === 1);
  assert.deepEqual(first.targetSnapshot, { x: 100, y: 100 });
  assert.deepEqual(tracked.targetSnapshot, { x: 510, y: 400 });
});

test('axis-locked lowest-health telegraph keeps its selected identity through release', () => {
  const pattern = definePattern({
    id: 'axis-lock-health-swap',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      length: 900,
      width: 14,
      activeMs: 500,
      targetRule: 'lowest_health_ally',
      axisLock: true
    })]
  });
  const profile = attackProfile({
    id: 'axis-lock-health-swap-profile', initialCooldownMs: 0, rotation: [pattern.id], patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const overlap = { x: 110, y: 200, width: 20, height: 20 };
  const initiallyHealthy = {
    id: 'axis-swap-healthy', ...overlap, health: 90, maxHealth: 100
  };
  const telegraphed = {
    id: 'axis-swap-telegraphed', ...overlap, health: 10, maxHealth: 100
  };
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20 },
    sources: [source, initiallyHealthy, telegraphed]
  });
  const director = new HostileAttackDirector({
    profileLookup: (candidate) => candidate === source ? profile : null,
    logger: { warn() {} }
  });

  director.update(frame);
  assert.deepEqual(
    source.attackTelegraphs[0].targetSnapshot,
    { x: 120, y: 210 }
  );
  initiallyHealthy.health = 5;
  telegraphed.health = 95;
  frame.deltaMs = 550;
  director.update(frame);

  assert.equal(frame.projectiles[0].targetEntityId, telegraphed.id);
  assert.deepEqual(frame.projectiles[0].targetSnapshot, { x: 120, y: 210 });
});

test('predicted telegraph and release share the frozen velocity-aware target', () => {
  const pattern = definePattern({
    id: 'predicted-velocity-lock',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [primitiveAction(ATTACK_PRIMITIVE.AIMED, {
      speed: 200,
      lifeMs: 1000,
      size: 8,
      targetRule: 'predicted',
      leadMs: 1000
    })]
  });
  const profile = attackProfile({
    id: 'predicted-velocity-profile', initialCooldownMs: 0, rotation: [pattern.id], patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20, vx: 80, vy: -50 }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  const telegraphTarget = {
    x: source.attackTelegraphs[0].x2,
    y: source.attackTelegraphs[0].y2
  };
  frame.deltaMs = 550;
  director.update(frame);

  assert.deepEqual(telegraphTarget, { x: 180, y: 50 });
  assert.deepEqual(frame.projectiles[0].targetSnapshot, telegraphTarget);
});

test('predicted targeting keeps its initial player position and velocity through release', () => {
  const pattern = definePattern({
    id: 'predicted-initial-raw-snapshot',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [primitiveAction(ATTACK_PRIMITIVE.AIMED, {
      speed: 200,
      lifeMs: 1000,
      size: 8,
      targetRule: 'predicted',
      leadMs: 500
    })]
  });
  const profile = attackProfile({
    id: 'predicted-initial-raw-profile', initialCooldownMs: 0, rotation: [pattern.id], patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20, vx: 120, vy: -40 }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  const telegraphTarget = {
    x: source.attackTelegraphs[0].x2,
    y: source.attackTelegraphs[0].y2
  };
  Object.assign(frame.player, { x: 500, y: 390, vx: -200, vy: 100 });
  frame.deltaMs = 550;
  director.update(frame);

  assert.deepEqual(telegraphTarget, { x: 160, y: 80 });
  assert.deepEqual(frame.projectiles[0].targetSnapshot, telegraphTarget);
});

test('a later tracking action cannot replace an earlier predicted raw snapshot', () => {
  const pattern = definePattern({
    id: 'mixed-predicted-tracking',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [
      primitiveAction(ATTACK_PRIMITIVE.AIMED, {
        speed: 200, lifeMs: 1000, size: 8, targetRule: 'predicted', leadMs: 1000
      }, { damageShare: 0.5 }),
      primitiveAction(ATTACK_PRIMITIVE.AIMED, {
        speed: 200, lifeMs: 1000, size: 8, targetRule: 'current', trackUntilRelease: true
      }, { damageShare: 0.5 })
    ]
  });
  const profile = attackProfile({
    id: 'mixed-predicted-tracking-profile', initialCooldownMs: 0, rotation: [pattern.id], patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20, vx: 100, vy: -20 }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  Object.assign(frame.player, { x: 500, y: 390, vx: -200, vy: 100 });
  frame.deltaMs = 550;
  director.update(frame);

  const predicted = frame.projectiles.find((entity) => entity.actionIndex === 0);
  const tracked = frame.projectiles.find((entity) => entity.actionIndex === 1);
  assert.deepEqual(predicted.targetSnapshot, { x: 200, y: 80 });
  assert.deepEqual(tracked.targetSnapshot, { x: 510, y: 400 });
});

test('historyIndex and lateralStep resolve from their initial cast snapshots', () => {
  const pattern = definePattern({
    id: 'frozen-authored-parameter-targets',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [
      primitiveAction(ATTACK_PRIMITIVE.AIMED, {
        speed: 200, lifeMs: 1000, size: 8, targetRule: 'history_three_stops', historyIndex: 0
      }, { damageShare: 0.5 }),
      primitiveAction(ATTACK_PRIMITIVE.AIMED, {
        speed: 200, lifeMs: 1000, size: 8, targetRule: 'current', lateralStep: 30
      }, { damageShare: 0.5 })
    ]
  });
  const profile = attackProfile({
    id: 'frozen-authored-parameter-profile', initialCooldownMs: 0, rotation: [pattern.id], patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  source.attackState = lockedAttackState(0);
  source.attackState.history = [
    { x: 20, y: 30 }, { x: 50, y: 60 }, { x: 80, y: 90 }
  ];
  source.attackState.historySampleMs = 250;
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20 }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  frame.player.x = 500;
  frame.player.y = 390;
  frame.deltaMs = 550;
  director.update(frame);

  const indexed = frame.projectiles.find((entity) => entity.actionIndex === 0);
  const lateral = frame.projectiles.find((entity) => entity.actionIndex === 1);
  assert.deepEqual(indexed.targetSnapshot, { x: 20, y: 30 });
  assert.deepEqual(lateral.targetSnapshot, { x: 100, y: 100 });
});

test('axis-locked ally geometry stays at its telegraphed point when the ally moves', () => {
  const pattern = definePattern({
    id: 'axis-lock-moving-ally',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      length: 900,
      width: 14,
      activeMs: 500,
      targetRule: 'lowest_health_ally',
      axisLock: true
    })]
  });
  const profile = attackProfile({
    id: 'axis-lock-moving-ally-profile', initialCooldownMs: 0, rotation: [pattern.id], patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const ally = {
    id: 'moving-axis-ally', x: 110, y: 200, width: 20, height: 20, health: 10, maxHealth: 100
  };
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20 },
    sources: [source, ally]
  });
  const director = new HostileAttackDirector({
    profileLookup: (candidate) => candidate === source ? profile : null,
    logger: { warn() {} }
  });

  director.update(frame);
  const telegraphTarget = { ...source.attackTelegraphs[0].targetSnapshot };
  ally.x = 310;
  ally.y = 300;
  frame.deltaMs = 550;
  director.update(frame);

  const beam = frame.projectiles[0];
  assert.deepEqual(telegraphTarget, { x: 120, y: 210 });
  assert.deepEqual(beam.targetSnapshot, telegraphTarget);
  assertClose(angleDelta(
    Math.atan2(beam.lineY2 - beam.lineY1, beam.lineX2 - beam.lineX1),
    Math.atan2(telegraphTarget.y - beam.lineY1, telegraphTarget.x - beam.lineX1)
  ), 0);
  assert.equal(beam.targetEntityId, ally.id);
});

test('delayed tracked lock keeps its final telegraph point after tracking ends', () => {
  const pattern = definePattern({
    id: 'delayed-tracked-lock',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      length: 900,
      width: 14,
      activeMs: 500,
      targetRule: 'lowest_health_ally',
      lockAfterTelegraph: true,
      trackUntilRelease: true
    }, { atMs: 200 })]
  });
  const profile = attackProfile({
    id: 'delayed-tracked-lock-profile', initialCooldownMs: 0, rotation: [pattern.id], patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const ally = {
    id: 'delayed-tracked-ally', x: 110, y: 200, width: 20, height: 20, health: 10, maxHealth: 100
  };
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20 },
    sources: [source, ally]
  });
  const director = new HostileAttackDirector({
    profileLookup: (candidate) => candidate === source ? profile : null,
    logger: { warn() {} }
  });

  director.update(frame);
  ally.x = 210;
  ally.y = 300;
  frame.deltaMs = 549;
  director.update(frame);
  const finalTelegraphTarget = { ...source.attackTelegraphs[0].targetSnapshot };
  frame.deltaMs = 1;
  director.update(frame);
  assert.equal(frame.projectiles.length, 0);

  ally.x = 410;
  ally.y = 400;
  frame.deltaMs = 200;
  director.update(frame);

  const beam = frame.projectiles[0];
  assert.deepEqual(finalTelegraphTarget, { x: 220, y: 310 });
  assert.deepEqual(beam.targetSnapshot, finalTelegraphTarget);
  assertClose(angleDelta(
    Math.atan2(beam.lineY2 - beam.lineY1, beam.lineX2 - beam.lineX1),
    Math.atan2(finalTelegraphTarget.y - beam.lineY1, finalTelegraphTarget.x - beam.lineX1)
  ), 0);
  assert.equal(beam.targetEntityId, ally.id);
});

test('ordinary current targeting reads the live player position at release', () => {
  const pattern = definePattern({
    id: 'ordinary-current-release',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [primitiveAction(ATTACK_PRIMITIVE.AIMED, {
      speed: 200,
      lifeMs: 1000,
      size: 8,
      targetRule: 'current'
    })]
  });
  const profile = attackProfile({
    id: 'ordinary-current-profile', initialCooldownMs: 0, rotation: [pattern.id], patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20 }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  frame.player.x = 500;
  frame.player.y = 390;
  frame.deltaMs = 550;
  director.update(frame);

  assert.deepEqual(frame.projectiles[0].targetSnapshot, { x: 510, y: 400 });
});

test('axisLock resolves release geometry from the frozen telegraph target', () => {
  const pattern = definePattern({
    id: 'axis-lock-charge',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [primitiveAction(ATTACK_PRIMITIVE.CHARGE, {
      speed: 300,
      durationMs: 600,
      width: 20,
      trailEveryMs: 0,
      targetRule: 'axis',
      axisLock: true
    })]
  });
  const profile = attackProfile({
    id: 'axis-lock-profile',
    initialCooldownMs: 0,
    rotation: [pattern.id],
    patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const frame = frameFor(source, {
    player: { x: 90, y: 90, w: 20, h: 20 },
    deltaMs: 0
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  const rawSnapshot = { ...source.attackState.targetSnapshot };
  const telegraphTarget = { ...source.attackTelegraphs[0].targetSnapshot };
  frame.player.x = 500;
  frame.player.y = 270;
  frame.deltaMs = 550;
  director.update(frame);

  assert.deepEqual(rawSnapshot, { x: 100, y: 100 });
  assert.deepEqual(telegraphTarget, { x: 100, y: 280 });
  assert.deepEqual(frame.projectiles[0].targetSnapshot, telegraphTarget);
});

test('axisLock preserves overlapping lowest-health ally identity from telegraph through beam release', () => {
  const pattern = definePattern({
    id: 'axis-lock-lowest-health',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      length: 900,
      width: 14,
      activeMs: 500,
      targetRule: 'lowest_health_ally',
      axisLock: true
    })]
  });
  const profile = attackProfile({
    id: 'axis-lock-lowest-health-profile',
    initialCooldownMs: 0,
    rotation: [pattern.id],
    patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const overlap = { x: 110, y: 200, width: 20, height: 20 };
  const healthy = { id: 'axis-overlap-healthy', ...overlap, health: 90, maxHealth: 100 };
  const lowest = { id: 'axis-overlap-lowest', ...overlap, health: 10, maxHealth: 100 };
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20 },
    sources: [source, healthy, lowest]
  });
  const director = new HostileAttackDirector({
    profileLookup: (candidate) => candidate === source ? profile : null,
    logger: { warn() {} }
  });

  director.update(frame);
  assert.deepEqual(source.attackState.targetSnapshot, { x: 100, y: 100 });
  assert.deepEqual(
    source.attackTelegraphs[0].targetSnapshot,
    { x: 120, y: 210 }
  );

  frame.deltaMs = 550;
  director.update(frame);
  assert.equal(frame.projectiles[0].targetEntityId, lowest.id);
  assert.deepEqual(frame.projectiles[0].targetSnapshot, { x: 120, y: 210 });
});

test('axisLock on a later action resolves independently from the first action telegraph rule', () => {
  const pattern = definePattern({
    id: 'later-axis-lock',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [
      primitiveAction(ATTACK_PRIMITIVE.AIMED, {
        speed: 200, lifeMs: 1000, size: 8, targetRule: 'snapshot'
      }, { damageShare: 0.5 }),
      primitiveAction(ATTACK_PRIMITIVE.CHARGE, {
        speed: 300, durationMs: 600, width: 20, trailEveryMs: 0,
        targetRule: 'axis', axisLock: true
      }, { damageShare: 0.5 })
    ]
  });
  const profile = attackProfile({
    id: 'later-axis-lock-profile',
    initialCooldownMs: 0,
    rotation: [pattern.id],
    patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20 }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  assert.deepEqual(source.attackState.targetSnapshot, { x: 100, y: 100 });
  assert.deepEqual(
    { x: source.attackTelegraphs[0].x2, y: source.attackTelegraphs[0].y2 },
    { x: 100, y: 100 }
  );
  frame.player.x = 500;
  frame.player.y = 390;
  frame.deltaMs = 550;
  director.update(frame);

  const aimed = frame.projectiles.find((entity) => entity.primitive === ATTACK_PRIMITIVE.AIMED);
  const charge = frame.projectiles.find((entity) => entity.primitive === ATTACK_PRIMITIVE.CHARGE);
  assert.deepEqual(aimed.targetSnapshot, { x: 100, y: 100 });
  assert.deepEqual(charge.targetSnapshot, { x: 100, y: 280 });
});

test('axisLock with trackUntilRelease resolves telegraph and release from the latest raw snapshot', () => {
  const pattern = definePattern({
    id: 'tracked-axis-lock',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [primitiveAction(ATTACK_PRIMITIVE.CHARGE, {
      speed: 300,
      durationMs: 600,
      width: 20,
      trailEveryMs: 0,
      targetRule: 'axis',
      axisLock: true,
      trackUntilRelease: true
    })]
  });
  const profile = attackProfile({
    id: 'tracked-axis-lock-profile',
    initialCooldownMs: 0,
    rotation: [pattern.id],
    patterns: [pattern]
  });
  const source = sourceFor(profile, { x: 250, y: 250, w: 60, h: 60 });
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: 90, y: 90, w: 20, h: 20 }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  frame.player.x = 500;
  frame.player.y = 390;
  frame.deltaMs = 549;
  director.update(frame);

  assert.deepEqual(source.attackState.targetSnapshot, { x: 510, y: 400 });
  assert.deepEqual(
    source.attackTelegraphs[0].targetSnapshot,
    { x: 510, y: 280 }
  );
  assert.equal(source.attackTelegraphs[0].ageMs, 549);

  frame.deltaMs = 1;
  director.update(frame);
  assert.deepEqual(frame.projectiles[0].targetSnapshot, { x: 510, y: 280 });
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
    kind: 'circle', counterKind: 'parry', actionIndex: 0, visualKind: 'test-shot',
    color: 'cyan', ageMs: 0, chargeMs: 550, width: 2,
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
  const wallWarnings = telegraphsFor(wall);
  assert.equal(wallWarnings.length, 1);
  const wallWarning = wallWarnings[0];
  assert.equal(wallWarning.kind, 'wall');
  assert.equal(wallWarning.counterKind, 'reposition');
  assert.equal(wallWarning.chargeMs, 700);
  assert.equal(wallWarning.safeGap, 100, 'actual collision gap overrides the decorative safeGap=80');
  assert.equal((wallWarning.gapStartY + wallWarning.gapEndY) / 2, 210, 'the locked target is preserved');
  assert.deepEqual(wallWarning.shapes, [
    { type: 'rect', x: 800, y: 0, width: 28, height: 160 },
    { type: 'rect', x: 800, y: 260, width: 28, height: 340 }
  ]);
  assert.equal(wallWarning.entryCue.direction, 'left');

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

test('runtime telegraphs stay thin instead of inheriting projectile collision size', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.rhythm_gatekeeper;
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: profile.initialCooldownMs });

  new HostileAttackDirector({ profileLookup: () => profile }).update(frame);

  assert.equal(source.attackState.patternId, 'needle_rain');
  assert.equal(profile.patterns.needle_rain.actions[0].params.size, 8);
  assert.equal(source.attackTelegraphs[0].width, 2);
});

test('a non-finite line width is isolated before the first telegraph cue', () => {
  const pattern = definePattern({
    id: 'invalid-line-width',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    actions: [aimedAction({ size: Number.NaN })]
  });
  const profile = attackProfile({ id: 'invalid-line-width-profile', initialCooldownMs: 0, patterns: [pattern] });
  const source = sourceFor(profile);
  const cues = [];
  const frame = frameFor(source, { deltaMs: 0, onCue: (cue) => cues.push(cue) });
  const director = new HostileAttackDirector({ profileLookup: () => profile, logger: { warn() {} } });

  director.update(frame);

  assert.equal(source.attackState.disabledReason, 'invalid-profile');
  assert.equal(source.attackState.phase, 'cooldown');
  assert.deepEqual(source.attackTelegraphs, []);
  assert.deepEqual(frame.projectiles, []);
  assert.equal(director.budget.reserved, 0);
  assert.deepEqual(cues, []);
});

test('a non-finite nested circle radius is isolated before the first telegraph cue', () => {
  const pattern = definePattern({
    id: 'invalid-circle-radius',
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    telegraph: { kind: 'circle' },
    actions: [aimedAction({ radius: Number.POSITIVE_INFINITY })]
  });
  const profile = attackProfile({ id: 'invalid-circle-profile', initialCooldownMs: 0, patterns: [pattern] });
  const source = sourceFor(profile);
  const cues = [];
  const frame = frameFor(source, { deltaMs: 0, onCue: (cue) => cues.push(cue) });
  const director = new HostileAttackDirector({ profileLookup: () => profile, logger: { warn() {} } });

  director.update(frame);

  assert.equal(source.attackState.disabledReason, 'invalid-profile');
  assert.equal(source.attackState.phase, 'cooldown');
  assert.deepEqual(source.attackTelegraphs, []);
  assert.deepEqual(frame.projectiles, []);
  assert.equal(director.budget.reserved, 0);
  assert.deepEqual(cues, []);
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

test('attack cadence timers are normalized every frame, including an initially missing timer', () => {
  const profile = attackProfile({ id: 'cadence-profile', initialCooldownMs: 5000 });
  const source = sourceFor(profile, { attackCadenceScale: 0.72 });
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  assert.equal(source.attackCadenceMs, 0);
  assert.equal(source.attackCadenceScale, 1);

  source.attackCadenceMs = 50;
  source.attackCadenceScale = 0.8;
  frame.deltaMs = 20;
  director.update(frame);
  assert.equal(source.attackCadenceMs, 30);
  assert.equal(source.attackCadenceScale, 0.8);

  frame.deltaMs = 30;
  director.update(frame);
  assert.equal(source.attackCadenceMs, 0);
  assert.equal(source.attackCadenceScale, 1);
});

test('requiresTagEvent uses the locked composite key and suppresses an absent event', () => {
  const taggedAction = defineAction({
    primitive: ATTACK_PRIMITIVE.AIMED,
    counterKind: COUNTER_KIND.PARRY,
    visualKind: 'test-shot',
    damageShare: 1,
    atMs: 300,
    params: {
      speed: 300,
      lifeMs: 1800,
      size: 8,
      targetMode: 'snapshot',
      requiresAliveTag: 'anchor',
      requiresTagEvent: 'impact'
    }
  });
  const tagged = definePattern({
    id: 'tagged',
    telegraphMs: 550,
    recoverMs: 700,
    threatCost: 1,
    actions: [taggedAction]
  });
  const profile = attackProfile({ id: 'tagged-profile', initialCooldownMs: 0, patterns: [tagged] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);

  assert.equal(frame.projectiles.length, 0);
  assert.equal(source.attackState.phase, 'release');
  assert.deepEqual(source.attackState.firedActionIndexes, []);

  frame.deltaMs = 300;
  director.update(frame);
  assert.equal(frame.projectiles.length, 0);
  assert.equal(source.attackState.phase, 'recover');
  assert.deepEqual(source.attackState.firedActionIndexes, [0]);
  assert.deepEqual(Object.keys(source.attackState).sort(), LOCKED_ATTACK_STATE_KEYS);

  const readySource = sourceFor(profile, { id: 'ready-source' });
  const readyFrame = frameFor(readySource, { deltaMs: 0 });
  const readyDirector = new HostileAttackDirector({ profileLookup: () => profile });
  readyDirector.update(readyFrame);
  readySource.attackState.liveTags.push('anchor');
  readyFrame.projectiles.push({
    hostileAttack: true,
    primitive: ATTACK_PRIMITIVE.ATTACHMENT,
    castId: 'cast-1',
    tag: 'anchor',
    removed: false,
    expired: false,
    lifeMs: 1000,
    remainingHealth: 1
  });
  readyDirector.tagEvents.add('cast-1:anchor:impact');
  readyFrame.deltaMs = 550;
  readyDirector.update(readyFrame);
  assert.equal(readyFrame.projectiles.length, 2);
  assert.equal(readyFrame.projectiles[1].primitive, ATTACK_PRIMITIVE.AIMED);
  assert.equal(readySource.attackState.phase, 'recover');
  assert.equal(readyDirector.tagEvents.has('cast-1:anchor:impact'), false);
});

test('repeat telegraphs use effective charge and cap their visible age', () => {
  const repeated = definePattern({
    id: 'repeated',
    telegraphMs: 800,
    repeatTelegraphScale: 0.75,
    recoverMs: 0,
    threatCost: 1,
    actions: [aimedAction()]
  });
  const profile = attackProfile({ id: 'repeat-profile', initialCooldownMs: 0, patterns: [repeated] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  frame.deltaMs = 800;
  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');

  frame.deltaMs = 0;
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(source.attackTelegraphs[0].chargeMs, 600);

  source.attackTelegraphs[0].ageMs = 799;
  frame.deltaMs = 599;
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(source.attackTelegraphs[0].ageMs, 600);
});

test('non-cooldown triggers cannot be selected or forced during task 3', () => {
  const death = definePattern({
    id: 'death-only', telegraphMs: 550, recoverMs: 0, threatCost: 1,
    trigger: { type: 'source_death' }, actions: [aimedAction()]
  });
  const profile = attackProfile({ id: 'no-trigger-routing', initialCooldownMs: 0, patterns: [death] });
  const source = sourceFor(profile, {
    forcedPatternId: death.id,
    attackSignals: { defeated: true, source_death: true }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frameFor(source));

  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.castId, null);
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

test('boss pattern selection follows its current health phase after healing', () => {
  const patterns = [
    definePattern({ id: 'healthy', telegraphMs: 800, recoverMs: 0, threatCost: 1, actions: [aimedAction()] }),
    definePattern({ id: 'wounded', telegraphMs: 800, recoverMs: 0, threatCost: 1, actions: [aimedAction()] })
  ];
  const profile = attackProfile({
    id: 'healing-boss',
    boss: true,
    initialCooldownMs: 0,
    phases: [
      { minHealthRatio: 0.67, rotation: ['healthy'] },
      { minHealthRatio: 0, rotation: ['wounded'] }
    ],
    patterns
  });
  const source = sourceFor(profile, { health: 50 });
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  assert.equal(source.attackState.patternId, 'wounded');

  frame.deltaMs = 800;
  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');

  source.health = 100;
  frame.deltaMs = 0;
  director.update(frame);

  assert.equal(source.attackState.patternId, 'healthy');
  assert.equal(source.attackState.phaseIndex, 1);
});

test('an active cast keeps its reserved pattern when health changes during telegraph', () => {
  const healthyAction = defineAction({
    primitive: ATTACK_PRIMITIVE.AIMED,
    counterKind: COUNTER_KIND.DODGE,
    visualKind: 'healthy-shot',
    damageShare: 1,
    params: { speed: 250, lifeMs: 1800, size: 10, targetMode: 'snapshot' }
  });
  const patterns = [
    definePattern({
      id: 'healthy-heavy', telegraphMs: 800, recoverMs: 700, threatCost: 4, fullScreen: true,
      actions: [healthyAction]
    }),
    definePattern({
      id: 'wounded-light', telegraphMs: 840, recoverMs: 700, threatCost: 1,
      actions: [aimedAction()]
    })
  ];
  const profile = attackProfile({
    id: 'frozen-cast-boss',
    boss: true,
    initialCooldownMs: 0,
    phases: [
      { minHealthRatio: 0.67, rotation: ['healthy-heavy'] },
      { minHealthRatio: 0, rotation: ['wounded-light'] }
    ],
    patterns
  });
  const source = sourceFor(profile, { health: 50 });
  const cues = [];
  const frame = frameFor(source, { deltaMs: 0, onCue: (cue) => cues.push(cue) });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  assert.equal(source.attackState.patternId, 'wounded-light');
  assert.equal(director.budget.reservations.get(source.attackState.castId).cost, 1);

  source.health = 100;
  frame.deltaMs = 839;
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(source.attackState.patternId, 'wounded-light');
  assert.equal(frame.projectiles.length, 0);

  frame.deltaMs = 1;
  director.update(frame);
  assert.equal(frame.projectiles.length, 1);
  assert.deepEqual(cues.map(({ stage, counterKind }) => ({ stage, counterKind })), [
    { stage: 'telegraph', counterKind: 'parry' },
    { stage: 'release', counterKind: 'parry' }
  ]);
  assert.deepEqual(source.attackState.firstUsePatternIds, ['wounded-light']);
  assert.equal(frame.projectiles[0].patternId, 'wounded-light');
  assert.equal(frame.projectiles[0].threatCost, 1);
  assert.equal(frame.projectiles[0].counterKind, 'parry');
  assert.equal(director.budget.reservations.get(frame.projectiles[0].castId).cost, 1);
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
  assert.equal(director.loggedProfileErrors.size, 1);
  assert.equal(frame.projectiles.length, 0);

  director.clear(frame);
  assert.equal(director.loggedProfileErrors.size, 0);
  director.update(frame);
  assert.equal(warnings.length, 2);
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

test('runtime validation rejects a profile action with zero maxHits', () => {
  const valid = attackProfile({ id: 'zero-hits-profile', initialCooldownMs: 0 });
  const pattern = valid.patterns['aimed-shot'];
  const broken = {
    ...valid,
    patterns: {
      ...valid.patterns,
      [pattern.id]: {
        ...pattern,
        actions: [{ ...pattern.actions[0], maxHits: 0 }]
      }
    }
  };
  const source = sourceFor(valid);
  const frame = frameFor(source);
  const director = new HostileAttackDirector({ profileLookup: () => broken, logger: { warn() {} } });

  director.update(frame);

  assert.equal(source.attackState.disabledReason, 'invalid-profile');
  assert.equal(frame.projectiles.length, 0);
});

test('aimed entity generation isolates non-finite authored and runtime numbers', () => {
  const fixtures = [
    {
      name: 'speed',
      prepare(profile, source, frame) {
        const pattern = profile.patterns['aimed-shot'];
        return {
          ...profile,
          patterns: {
            ...profile.patterns,
            [pattern.id]: {
              ...pattern,
              actions: [{
                ...pattern.actions[0],
                params: { ...pattern.actions[0].params, speed: Number.NaN }
              }]
            }
          }
        };
      }
    },
    {
      name: 'source damage',
      prepare(profile, source) {
        source.damage = Number.NaN;
        return profile;
      }
    },
    {
      name: 'source coordinate',
      prepare(profile, source) {
        source.x = Number.NaN;
        return profile;
      }
    },
    {
      name: 'target coordinate',
      prepare(profile, source, frame) {
        frame.player.x = Number.POSITIVE_INFINITY;
        return profile;
      }
    }
  ];

  for (const fixture of fixtures) {
    const profile = attackProfile({ id: `non-finite-${fixture.name}`, initialCooldownMs: 0 });
    const source = sourceFor(profile);
    const frame = frameFor(source, { deltaMs: 0 });
    const runtimeProfile = fixture.prepare(profile, source, frame);
    const director = new HostileAttackDirector({
      profileLookup: () => runtimeProfile,
      logger: { warn() {} }
    });

    director.update(frame);
    frame.deltaMs = 550;
    director.update(frame);

    assert.equal(source.attackState.disabledReason, 'invalid-profile', fixture.name);
    assert.equal(frame.projectiles.length, 0, fixture.name);
  }
});

test('non-finite frame delta is treated as zero', () => {
  const profile = attackProfile({ id: 'finite-delta-profile' });
  const source = sourceFor(profile);
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frameFor(source, { deltaMs: Number.NaN }));

  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.cooldownMs, 600);
  assert.equal(Number.isFinite(source.attackState.historySampleMs), true);
  assert.equal(Number.isFinite(director.majorAttackPauseMs), true);
});

test('a non-finite player center is isolated before telegraph side effects', () => {
  const profile = attackProfile({ id: 'invalid-player-center', initialCooldownMs: 0 });
  const source = sourceFor(profile);
  const cues = [];
  const frame = frameFor(source, {
    deltaMs: 0,
    player: { x: Number.POSITIVE_INFINITY, y: 200, w: 20, h: 20 },
    onCue: (cue) => cues.push(cue)
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile, logger: { warn() {} } });

  director.update(frame);

  assert.equal(source.attackState.disabledReason, 'invalid-profile');
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.castId, null);
  assert.deepEqual(source.attackState.history, []);
  assert.deepEqual(source.attackTelegraphs, []);
  assert.equal(director.budget.reserved, 0);
  assert.deepEqual(frame.projectiles, []);
  assert.deepEqual(cues, []);
});

test('a non-finite source center is isolated before telegraph side effects', () => {
  const profile = attackProfile({ id: 'invalid-source-center', initialCooldownMs: 0 });
  const source = sourceFor(profile, { x: Number.NaN });
  const cues = [];
  const frame = frameFor(source, { deltaMs: 0, onCue: (cue) => cues.push(cue) });
  const director = new HostileAttackDirector({ profileLookup: () => profile, logger: { warn() {} } });

  director.update(frame);

  assert.equal(source.attackState.disabledReason, 'invalid-profile');
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.castId, null);
  assert.deepEqual(source.attackState.history, []);
  assert.deepEqual(source.attackTelegraphs, []);
  assert.equal(director.budget.reserved, 0);
  assert.deepEqual(frame.projectiles, []);
  assert.deepEqual(cues, []);
});

test('profile warnings are deduplicated by attackProfileId across sources and error types', () => {
  const warnings = [];
  const first = sourceFor({ id: 'shared-profile' }, { id: 'first-source' });
  const second = sourceFor({ id: 'shared-profile' }, { id: 'second-source' });
  const broken = { id: 'shared-profile', initialCooldownMs: 0, phases: [], rotation: ['absent'], patterns: {} };
  let lookupResult = null;
  const director = new HostileAttackDirector({
    profileLookup: () => lookupResult,
    logger: { warn: (...args) => warnings.push(args) }
  });
  const frame = { deltaMs: 0, sources: [first, second], projectiles: [] };

  director.update(frame);
  assert.equal(warnings.length, 1);

  lookupResult = broken;
  director.update(frame);
  assert.equal(warnings.length, 1);
  assert.equal(first.attackState.disabledReason, 'invalid-profile');
  assert.equal(second.attackState.disabledReason, 'invalid-profile');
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
    attackState: { ...lockedAttackState(), castId: 'cast-broken', reservationCost: 2 },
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
    attackState: { ...lockedAttackState(), phase: 'cooldown', castId: null }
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
    definePattern({ id: 'second', telegraphMs: 840, recoverMs: 700, threatCost: 4, actions: [aimedAction()] })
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
  const entityCastId = 'entity-cast';
  assert.equal(director.budget.reserve({ castId: entityCastId, cost: 1 }), true);
  frame.projectiles.push({
    id: 'major-entity', hostileAttack: true, sourceId: source.id, castId: entityCastId,
    threatCost: 4, fullScreen: true, collides: true
  });

  source.health = 50;
  source.attackState.historySampleMs = 0;
  frame.player.x = 300;
  director.majorAttackPauseMs = 1000;
  frame.deltaMs = 1;
  director.update(frame);

  assert.equal(source.attackState.phaseIndex, 1);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.cooldownMs, 700);
  assert.equal(source.attackState.phaseTransitionMs, 700);
  assert.equal(source.attackState.castId, null);
  assert.equal(director.budget.reservations.has(castId), false);
  assert.equal(director.budget.reservations.has(entityCastId), false);
  assert.equal(frame.projectiles[0].fadeMs, 200);
  assert.equal(frame.projectiles[0].expiredReason, 'boss-phase-transition');
  assert.equal(frame.projectiles[0].collides, false);
  assert.equal(director.majorAttackPauseMs, 999);
  assert.deepEqual(source.attackState.history.at(-1), { x: 310, y: 210 });
  assert.equal(source.attackState.history.length, 2);

  frame.deltaMs = 700;
  director.update(frame);
  assert.equal(source.attackState.phaseTransitionMs, 0);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.cooldownMs, 0);
  assert.equal(source.attackState.castId, null);
});

test('boss phase reposition consumes one exact 700ms cooldown before the next major telegraph', () => {
  const patterns = [
    definePattern({
      id: 'first-major', telegraphMs: 800, recoverMs: 700, threatCost: 4, fullScreen: true,
      actions: [aimedAction()]
    }),
    definePattern({
      id: 'second-major', telegraphMs: 840, recoverMs: 700, threatCost: 4, fullScreen: true,
      actions: [aimedAction()]
    })
  ];
  const profile = attackProfile({
    id: 'exact-phase-reposition',
    boss: true,
    phases: [
      { minHealthRatio: 0.67, rotation: ['first-major'] },
      { minHealthRatio: 0, rotation: ['second-major'] }
    ],
    patterns
  });
  const source = sourceFor(profile, { attackState: lockedAttackState(0) });
  const frame = frameFor(source);
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.setBossMode(true);

  director.update(frame);
  assert.equal(source.attackState.patternId, 'first-major');
  source.health = 50;
  frame.deltaMs = 1;
  director.update(frame);
  assert.equal(source.attackState.phaseTransitionMs, 700);
  assert.equal(source.attackState.cooldownMs, 700);

  frame.deltaMs = 699;
  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.castId, null);
  assert.equal(source.attackTelegraphs.length, 0);

  frame.deltaMs = 1;
  director.update(frame);
  assert.equal(source.attackState.phaseTransitionMs, 0);
  assert.equal(source.attackState.cooldownMs, 0);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(source.attackState.patternId, 'second-major');
  assert.equal(source.attackTelegraphs.length, 1);
});

test('a released first-use pattern stays recorded when recovery is interrupted by a boss phase', () => {
  const patterns = [
    definePattern({ id: 'first', telegraphMs: 800, recoverMs: 700, threatCost: 1, actions: [aimedAction()] }),
    definePattern({ id: 'second', telegraphMs: 840, recoverMs: 700, threatCost: 1, actions: [aimedAction()] })
  ];
  const profile = attackProfile({
    id: 'first-use-phase-boss',
    boss: true,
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
  frame.deltaMs = 800;
  director.update(frame);
  assert.equal(source.attackState.phase, 'recover');
  assert.deepEqual(source.attackState.firstUsePatternIds, ['first']);

  source.health = 50;
  frame.deltaMs = 1;
  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.deepEqual(source.attackState.firstUsePatternIds, ['first']);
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
  assert.equal(detached.attackSignals.defeated, true);
  assert.equal(Object.hasOwn(detached.attackSignals, 'source_death'), false);
  assert.equal(Object.hasOwn(detached, 'forcedPatternId'), false);
  assert.equal(detached.detachedPatternId, 'death');
  assert.deepEqual(detached.attackTelegraphs, []);

  frame.sources = [];
  frame.deltaMs = 0;
  director.update(frame);
  assert.equal(detached.attackState.patternId, 'death');
  assert.equal(detached.attackState.phase, 'telegraph');

  frame.deltaMs = 550;
  director.update(frame);
  const deathEntities = frame.projectiles.filter((entity) => entity.patternId === 'death');
  assert.equal(deathEntities.length, 1);
  assert.equal(frame.projectiles.some((entity) => entity.patternId === 'normal'), false);
  assert.equal(detached.attackSignals.defeated, false);
  assert.equal(detached.attackState.phase, 'cooldown');

  for (const entity of frame.projectiles) director.onEntityRemoved(entity);
  director.reconcile(frame);
  assert.equal(director.detachedCasts.size, 0);
  const projectileCount = frame.projectiles.length;

  frame.deltaMs = 1000;
  director.update(frame);
  assert.equal(frame.projectiles.length, projectileCount);
});

test('chapter 2 source defeat starts death_pod and a pod destroyed before 900ms suppresses root_cross', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.rebirth_pod;
  const source = sourceFor(profile, { id: 'chapter-two-rebirth-source' });
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  assert.equal(director.onSourceDefeated({
    source,
    projectiles: frame.projectiles,
    sources: frame.sources
  }), true);
  assert.equal(director.detachedCasts.size, 1);
  const detached = director.detachedCasts.get(source.id);
  assert.equal(detached.detachedPatternId, 'death_pod');

  frame.sources = [];
  director.update(frame);
  assert.equal(detached.attackState.phase, 'telegraph');
  assert.equal(detached.attackState.patternId, 'death_pod');

  frame.deltaMs = 720;
  director.update(frame);
  const pod = frame.projectiles.find((entity) => entity.visualKind === 'rebirth_seed');
  assert.ok(pod);
  assert.equal(pod.armMs, 900);
  assert.equal(frame.projectiles.some((entity) => entity.visualKind === 'root_cross'), false);

  updateHostileAttackEntity(pod, 899, frame.player, frame.sources, {
    sources: frame.sources,
    projectiles: frame.projectiles
  });
  frame.deltaMs = 899;
  director.update(frame);
  assert.equal(pod.armMs, 1);
  assert.equal(pod.lifeMs, 1301);
  assert.notEqual(pod.expired, true);
  assert.equal(frame.projectiles.some((entity) => entity.visualKind === 'root_cross'), false);

  pod.remainingHealth = 0;
  updateHostileAttackEntity(pod, 0, frame.player, frame.sources, {
    sources: frame.sources,
    projectiles: frame.projectiles
  });
  director.onEntityRemoved(pod);
  assert.equal(pod.expiredReason, 'attachment-destroyed');

  frame.deltaMs = 1;
  director.update(frame);
  assert.deepEqual(detached.attackState.firedActionIndexes, [0, 1]);
  assert.equal(frame.projectiles.some((entity) => entity.visualKind === 'root_cross'), false);
});

test('chapter 2 destroying sap_tether immediately stops its bound healing and beam collision', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.sap_caretaker;
  const source = sourceFor(profile, { id: 'chapter-two-sap-source', damage: 20 });
  const ally = {
    id: 'chapter-two-sap-ally',
    x: 500,
    y: 300,
    width: 20,
    height: 20,
    health: 20,
    maxHealth: 100
  };
  const frame = frameFor(source, { deltaMs: 600, sources: [source, ally] });
  const director = new HostileAttackDirector({
    profileLookup: (candidate) => candidate === source ? profile : null,
    logger: { warn() {} }
  });

  director.update(frame);
  frame.deltaMs = 700;
  director.update(frame);
  const tether = frame.projectiles.find((entity) => entity.visualKind === 'sap_tether_node');
  const beam = frame.projectiles.find((entity) => entity.visualKind === 'sap_damage_line');
  assert.ok(tether);
  assert.ok(beam);
  assert.equal(tether.hostId, ally.id);
  assert.equal(beam.targetEntityId, ally.id);
  assert.equal(beam.castId, tether.castId);
  const updateEncounterProjectiles = (deltaMs) => updateProjectiles(
    frame.projectiles,
    deltaMs,
    frame.player,
    {
      targets: frame.sources,
      timeState: {},
      onExpire: (entity) => director.onEntityRemoved(entity)
    }
  );

  ally.x += 40;
  ally.y += 20;
  updateEncounterProjectiles(500);
  assert.deepEqual(
    { x: tether.x + tether.width / 2, y: tether.y + tether.height / 2 },
    { x: ally.x + ally.width / 2, y: ally.y + ally.height / 2 }
  );
  assert.deepEqual(
    { x: beam.lineX2, y: beam.lineY2 },
    { x: ally.x + ally.width / 2, y: ally.y + ally.height / 2 }
  );
  assert.equal(ally.health, 23);
  assert.ok(beam.lifeMs > 500);
  assert.ok(tether.lifeMs > 0);

  Object.assign(frame.player, {
    x: ally.x,
    y: ally.y,
    width: ally.width,
    height: ally.height,
    health: 100,
    invulnerableMs: 0,
    shieldCharges: 0
  });
  let destroyedCount = 0;
  resolvePlayerProjectileHits({
    projectiles: [{
      x: tether.x,
      y: tether.y,
      width: tether.width,
      height: tether.height,
      damage: 16,
      pierceLeft: 1,
      collides: true
    }],
    enemyProjectiles: frame.projectiles,
    enemies: [],
    boss: null,
    onHostileAttachmentDestroyed: (entity) => {
      destroyedCount += 1;
      director.onEntityRemoved(entity);
    }
  });
  assert.equal(tether.expiredReason, 'attachment-destroyed');
  const expiredImmediatelyAfterDestroy = beam.expired;
  const collisionImmediatelyAfterDestroy = beam.collides;
  const collisionShapeCountImmediatelyAfterDestroy = beam.collisionShapes.length;
  const projectileCountImmediatelyAfterDestroy = frame.projectiles.length;

  resolveIncomingDamage({
    player: frame.player,
    progression: { shieldCharges: 0 },
    enemies: [],
    enemyProjectiles: frame.projectiles,
    boss: null,
    nowMs: 500,
    onHostileRemoved: (entity) => director.onEntityRemoved(entity)
  });
  const playerHealthAfterSameFrameDamage = frame.player.health;

  updateEncounterProjectiles(500);
  assert.deepEqual({
    destroyedCount,
    expiredImmediatelyAfterDestroy,
    collisionImmediatelyAfterDestroy,
    collisionShapeCountImmediatelyAfterDestroy,
    projectileCountImmediatelyAfterDestroy,
    playerHealthAfterSameFrameDamage,
    healthAfterNextPulse: ally.health,
    collidesAfterNextPulse: beam.collides
  }, {
    destroyedCount: 1,
    expiredImmediatelyAfterDestroy: true,
    collisionImmediatelyAfterDestroy: false,
    collisionShapeCountImmediatelyAfterDestroy: 0,
    projectileCountImmediatelyAfterDestroy: 2,
    playerHealthAfterSameFrameDamage: 100,
    healthAfterNextPulse: 23,
    collidesAfterNextPulse: false
  });
});

test('chapter 3 sunline locks its beam when the telegraph starts', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.sunline_acolyte;
  const source = sourceFor(profile, { id: 'chapter-three-sunline-source' });
  const frame = frameFor(source, { deltaMs: 600 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  const telegraphTarget = { ...source.attackTelegraphs[0].targetSnapshot };
  frame.player.x = 500;
  frame.player.y = 390;
  frame.deltaMs = 640;
  director.update(frame);

  const beam = frame.projectiles.find((entity) => entity.visualKind === 'sunline_beam');
  assert.ok(beam);
  assert.deepEqual(beam.targetSnapshot, telegraphTarget);
  assertClose(angleDelta(
    Math.atan2(beam.lineY2 - beam.lineY1, beam.lineX2 - beam.lineX1),
    Math.atan2(telegraphTarget.y - beam.lineY1, telegraphTarget.x - beam.lineX1)
  ), 0);
});

test('chapter 3 prism keeps its outbound shot parryable and its delayed return un-parryable', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.heliostat_wisp;
  const source = sourceFor(profile, { id: 'chapter-three-prism-source', x: 100 });
  const frame = frameFor(source, {
    deltaMs: 600,
    player: { x: -100, y: 200, w: 20, h: 20 }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  frame.deltaMs = 580;
  director.update(frame);
  const outbound = frame.projectiles.find((entity) => entity.visualKind === 'hollow_prism_outbound');
  assert.ok(outbound);
  assert.equal(outbound.parryable, true);
  assert.equal(outbound.counterKind, COUNTER_KIND.PARRY);
  assert.equal(frame.projectiles.some((entity) => entity.visualKind === 'solid_prism_return'), false);

  updateHostileAttackEntity(outbound, 619, frame.player, frame.sources, {
    sources: frame.sources,
    projectiles: frame.projectiles
  });
  assert.equal(outbound.bounced, true);
  assert.equal(outbound.motionPhase, 'outbound');
  frame.player.x = 500;
  frame.player.y = 390;
  updateHostileAttackEntity(outbound, 1, frame.player, frame.sources, {
    sources: frame.sources,
    projectiles: frame.projectiles
  });
  const bounceOrigin = { x: outbound.x + outbound.width / 2, y: outbound.y + outbound.height / 2 };
  frame.deltaMs = 620;
  director.update(frame);

  const returning = frame.projectiles.find((entity) => entity.visualKind === 'solid_prism_return');
  assert.ok(returning);
  assert.equal(outbound.motionPhase, 'return');
  assert.equal(returning.parryable, false);
  assert.equal(returning.counterKind, COUNTER_KIND.DODGE);
  assert.deepEqual(returning.sourceSnapshot, bounceOrigin);
  assert.deepEqual(returning.targetSnapshot, { x: 510, y: 400 });
  assert.equal(returning.motionPhase, 'outbound');
  assertClose(angleDelta(
    Math.atan2(returning.vy, returning.vx),
    Math.atan2(returning.targetSnapshot.y - bounceOrigin.y, returning.targetSnapshot.x - bounceOrigin.x)
  ), 0);

  updateHostileAttackEntity(returning, 619, frame.player, frame.sources, {
    sources: frame.sources,
    projectiles: frame.projectiles
  });
  assert.equal(returning.motionPhase, 'outbound');
  updateHostileAttackEntity(returning, 1, frame.player, frame.sources, {
    sources: frame.sources,
    projectiles: frame.projectiles
  });
  assert.equal(returning.motionPhase, 'return');
  const returnAngle = Math.atan2(returning.vy, returning.vx);
  updateHostileAttackEntity(returning, 1, frame.player, frame.sources, {
    sources: frame.sources,
    projectiles: frame.projectiles
  });
  assert.equal(returning.motionPhase, 'return');
  assertClose(angleDelta(Math.atan2(returning.vy, returning.vx), returnAngle), 0);
});

test('chapter 3 destroying the flare core before 700ms suppresses all six petal zones', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.flare_bloom;
  const createEncounter = (sourceId) => {
    const source = sourceFor(profile, { id: sourceId });
    const frame = frameFor(source, { deltaMs: 600 });
    const director = new HostileAttackDirector({ profileLookup: () => profile });
    director.update(frame);
    frame.deltaMs = 720;
    director.update(frame);
    return { source, director, frame, core: frame.projectiles.find((entity) => entity.tag === 'flare_core') };
  };

  const intact = createEncounter('chapter-three-intact-flare-source');
  assert.ok(intact.core);
  assert.equal(intact.core.armMs, 700);
  intact.frame.deltaMs = 699;
  intact.director.update(intact.frame);
  assert.equal(intact.frame.projectiles.some((entity) => entity.visualKind === 'flare_petal_zone'), false);
  intact.frame.deltaMs = 1;
  intact.director.update(intact.frame);
  const petalEntities = intact.frame.projectiles.filter((entity) => entity.visualKind === 'flare_petal_zone');
  assert.equal(petalEntities.length, 1);
  const [intactPetals] = petalEntities;
  assert.ok(intactPetals);
  assert.equal(intactPetals.plannedEntityCount, 1);
  assert.equal(intactPetals.remainingHits, 3);
  assertClose(intactPetals.damagePerHit * intactPetals.remainingHits, intact.source.damage * 0.8);
  assert.equal(intactPetals.collisionShapes.length, 0);
  updateHostileAttackEntity(intactPetals, 499, intact.frame.player, intact.frame.sources, {
    sources: intact.frame.sources,
    projectiles: intact.frame.projectiles
  });
  assert.equal(intactPetals.collisionShapes.length, 0);
  updateHostileAttackEntity(intactPetals, 1, intact.frame.player, intact.frame.sources, {
    sources: intact.frame.sources,
    projectiles: intact.frame.projectiles
  });
  assert.equal(intactPetals.collisionShapes.length, 6);

  const destroyed = createEncounter('chapter-three-destroyed-flare-source');
  assert.ok(destroyed.core);
  let destroyedCount = 0;
  resolvePlayerProjectileHits({
    projectiles: [{
      x: destroyed.core.x,
      y: destroyed.core.y,
      width: destroyed.core.width,
      height: destroyed.core.height,
      damage: 14,
      pierceLeft: 1,
      collides: true
    }],
    enemyProjectiles: destroyed.frame.projectiles,
    enemies: [],
    boss: null,
    onHostileAttachmentDestroyed: (entity) => {
      destroyedCount += 1;
      destroyed.director.onEntityRemoved(entity);
    }
  });
  assert.equal(destroyedCount, 1);
  assert.equal(destroyed.core.expiredReason, 'attachment-destroyed');

  destroyed.frame.deltaMs = 700;
  destroyed.director.update(destroyed.frame);
  assert.equal(
    destroyed.frame.projectiles.some((entity) => entity.visualKind === 'flare_petal_zone'),
    false
  );
});

test('chapter 4 action heat triggers exactly at one pulse and caps the authored dash extension', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.cinder_debtor;
  const source = sourceFor(profile, { id: 'chapter-four-cinder-source' });
  const cues = [];
  const frame = frameFor(source, {
    deltaMs: 600,
    timeState: { actionPulseMs: 0.999 },
    onCue: (cue) => cues.push(cue)
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.castId, null);
  assert.deepEqual(cues, []);

  frame.deltaMs = 0;
  frame.timeState = { actionPulseMs: 1 };
  director.update(frame);
  const castId = source.attackState.castId;
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(cues.filter((cue) => cue.stage === 'telegraph').length, 1);

  director.update(frame);
  assert.equal(source.attackState.castId, castId);
  assert.equal(cues.filter((cue) => cue.stage === 'telegraph').length, 1);

  frame.deltaMs = 700;
  frame.timeState = { actionPulseMs: 1000 };
  director.update(frame);
  const dashes = frame.projectiles.filter((entity) => entity.visualKind === 'debt_dash');
  assert.equal(dashes.length, 1);
  assert.equal(dashes[0].params.actionPulseScale, 0.35);
  assert.equal(dashes[0].params.maxExtraDurationMs, 260);
  assert.equal(dashes[0].lifeMs, 720);
});

test('chapter 4 shield debt counts only absorbed hits and recoil flames require the furnace shield', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.furnace_guard;
  const createEncounter = (sourceId) => {
    const source = sourceFor(profile, { id: sourceId });
    const frame = frameFor(source, { deltaMs: 600, timeState: {} });
    const director = new HostileAttackDirector({ profileLookup: () => profile });
    return { source, frame, director };
  };
  const triggered = createEncounter('chapter-four-furnace-triggered');

  triggered.director.recordSourceHit({ source: triggered.source, damage: 9 });
  triggered.director.update(triggered.frame);
  assert.equal(triggered.source.attackSignals.shieldAbsorbed, undefined);
  assert.equal(triggered.source.attackState.castId, null);

  triggered.director.recordSourceHit({ source: triggered.source, damage: 4, absorbedByShield: true });
  triggered.director.recordSourceHit({ source: triggered.source, damage: 6 });
  triggered.frame.deltaMs = 0;
  triggered.director.update(triggered.frame);
  assert.equal(triggered.source.attackSignals.shieldAbsorbed, 4);
  assert.equal(triggered.source.attackState.castId, null);

  triggered.director.recordSourceHit({ source: triggered.source, damage: 6, absorbedByShield: true });
  triggered.director.update(triggered.frame);
  assert.equal(triggered.source.attackSignals.shieldAbsorbed, 10);
  assert.equal(triggered.source.attackState.phase, 'telegraph');

  triggered.frame.deltaMs = 620;
  triggered.director.update(triggered.frame);
  const shield = triggered.frame.projectiles.find((entity) => entity.tag === 'furnace_shield');
  assert.ok(shield);
  assert.equal(shield.remainingHealth, 28);
  triggered.frame.deltaMs = 299;
  triggered.director.update(triggered.frame);
  assert.equal(triggered.frame.projectiles.some((entity) => entity.visualKind === 'recoil_flame'), false);
  triggered.frame.deltaMs = 1;
  triggered.director.update(triggered.frame);
  assert.equal(triggered.frame.projectiles.filter((entity) => entity.visualKind === 'recoil_flame').length, 5);

  const destroyed = createEncounter('chapter-four-furnace-destroyed');
  destroyed.director.recordSourceHit({ source: destroyed.source, damage: 10, absorbedByShield: true });
  destroyed.director.update(destroyed.frame);
  destroyed.frame.deltaMs = 620;
  destroyed.director.update(destroyed.frame);
  const destroyedShield = destroyed.frame.projectiles.find((entity) => entity.tag === 'furnace_shield');
  assert.ok(destroyedShield);
  destroyedShield.remainingHealth = 0;
  destroyed.director.onEntityRemoved(destroyedShield);
  destroyed.frame.deltaMs = 300;
  destroyed.director.update(destroyed.frame);
  assert.equal(destroyed.frame.projectiles.some((entity) => entity.visualKind === 'recoil_flame'), false);
});

test('chapter 4 player attack starts the full tax-ring telegraph and accelerates only its active lifetime', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.heat_auditor;
  const source = sourceFor(profile, { id: 'chapter-four-auditor-source' });
  const frame = frameFor(source, { deltaMs: 600, timeState: { playerAttackCount: 0 } });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  assert.equal(source.attackState.castId, null);

  frame.deltaMs = 0;
  frame.timeState = { playerAttackCount: 1 };
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(source.attackState.elapsedMs, 0);

  frame.deltaMs = 759;
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(frame.projectiles.length, 0);
  frame.deltaMs = 1;
  director.update(frame);
  const rings = frame.projectiles.filter((entity) => entity.visualKind === 'shrinking_debt_ring');
  assert.equal(rings.length, 1);
  assert.equal(rings[0].params.accelerateOnPlayerAttack, true);
  assert.equal(rings[0].lifeMs, 1200);

  updateHostileAttackEntity(rings[0], 200, frame.player, frame.sources, {
    sources: frame.sources,
    projectiles: frame.projectiles,
    timeState: { playerAttackCount: 1 }
  });
  assert.equal(rings[0].lifeMs, 900);
});

function destroyChapterFiveAnchor({ anchor, director, frame }) {
  let destroyedCount = 0;
  resolvePlayerProjectileHits({
    projectiles: [{
      x: anchor.x,
      y: anchor.y,
      width: anchor.width,
      height: anchor.height,
      damage: anchor.remainingHealth,
      pierceLeft: 1,
      collides: true
    }],
    enemyProjectiles: frame.projectiles,
    enemies: [],
    boss: null,
    onHostileAttachmentDestroyed: (entity) => {
      destroyedCount += 1;
      director.onEntityRemoved(entity);
    }
  });
  assert.equal(destroyedCount, 1);
  assert.equal(anchor.expiredReason, 'attachment-destroyed');
  assert.equal(anchor.removed, true);
}

function createChapterFiveEncounter(profileId, sourceId) {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES[profileId];
  const source = sourceFor(profile, { id: sourceId });
  const frame = frameFor(source, { deltaMs: 600 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.update(frame);
  const castId = source.attackState.castId;
  assert.equal(director.budget.reservations.has(castId), true);
  return { profile, source, frame, director, castId };
}

test('chapter 5 destroyed rail anchors suppress the 280ms charge and 700ms return and release each reservation', () => {
  const beforeCharge = createChapterFiveEncounter('anchor_skater', 'chapter-five-rail-before-charge');
  beforeCharge.frame.deltaMs = 720;
  beforeCharge.director.update(beforeCharge.frame);
  const firstAnchor = beforeCharge.frame.projectiles.find((entity) => entity.tag === 'anchor_rail');
  assert.ok(firstAnchor);
  beforeCharge.frame.deltaMs = 279;
  beforeCharge.director.update(beforeCharge.frame);
  destroyChapterFiveAnchor({ ...beforeCharge, anchor: firstAnchor });
  beforeCharge.frame.deltaMs = 1;
  beforeCharge.director.update(beforeCharge.frame);
  assert.equal(beforeCharge.frame.projectiles.some((entity) => entity.visualKind === 'rail_skate_out'), false);
  beforeCharge.frame.deltaMs = 420;
  beforeCharge.director.update(beforeCharge.frame);
  assert.equal(beforeCharge.frame.projectiles.some((entity) => entity.visualKind === 'rail_skate_back'), false);
  beforeCharge.frame.deltaMs = 1100;
  beforeCharge.director.update(beforeCharge.frame);
  assert.equal(beforeCharge.director.budget.reservations.has(beforeCharge.castId), false);
  assert.equal(beforeCharge.director.budget.reserved, 0);

  const beforeReturn = createChapterFiveEncounter('anchor_skater', 'chapter-five-rail-before-return');
  beforeReturn.frame.deltaMs = 720;
  beforeReturn.director.update(beforeReturn.frame);
  const secondAnchor = beforeReturn.frame.projectiles.find((entity) => entity.tag === 'anchor_rail');
  assert.ok(secondAnchor);
  beforeReturn.frame.deltaMs = 280;
  beforeReturn.director.update(beforeReturn.frame);
  const outbound = beforeReturn.frame.projectiles.find((entity) => entity.visualKind === 'rail_skate_out');
  assert.ok(outbound);
  beforeReturn.frame.deltaMs = 419;
  beforeReturn.director.update(beforeReturn.frame);
  destroyChapterFiveAnchor({ ...beforeReturn, anchor: secondAnchor });
  assert.equal(outbound.expired, true);
  assert.equal(outbound.expiredReason, 'required-alive-tag-missing');
  beforeReturn.frame.deltaMs = 1;
  beforeReturn.director.update(beforeReturn.frame);
  assert.equal(beforeReturn.frame.projectiles.some((entity) => entity.visualKind === 'rail_skate_back'), false);
  beforeReturn.frame.deltaMs = 1100;
  beforeReturn.director.update(beforeReturn.frame);
  assert.equal(beforeReturn.director.budget.reservations.has(beforeReturn.castId), false);
  assert.equal(beforeReturn.director.budget.reserved, 0);
});

test('chapter 5 destroying the mooring anchor before beam release suppresses the cable and returns the budget', () => {
  const encounter = createChapterFiveEncounter('mooring_warden', 'chapter-five-mooring-destroyed');
  const backingProjectiles = [];
  let anchor = null;
  encounter.frame.projectiles = new Proxy(backingProjectiles, {
    get(target, property, receiver) {
      if (property !== 'push') return Reflect.get(target, property, receiver);
      return (...entities) => {
        const length = target.push(...entities);
        anchor = entities.find((entity) => entity.tag === 'mooring_anchor') ?? anchor;
        if (anchor && !anchor.removed) destroyChapterFiveAnchor({ ...encounter, anchor });
        return length;
      };
    }
  });
  encounter.frame.deltaMs = 720;
  encounter.director.update(encounter.frame);
  assert.ok(anchor);
  assert.equal(backingProjectiles.some((entity) => entity.visualKind === 'rotating_mooring_cable'), false);
  encounter.frame.deltaMs = 1320;
  encounter.director.update(encounter.frame);
  assert.equal(encounter.director.budget.reservations.has(encounter.castId), false);
  assert.equal(encounter.director.budget.reserved, 0);
});

test('chapter 5 keeps the hollow spear fast, delays the solid spear, and replays seven plus seven at 520ms', () => {
  const lancer = createChapterFiveEncounter('echo_lancer', 'chapter-five-echo-lancer');
  lancer.frame.deltaMs = 570;
  lancer.director.update(lancer.frame);
  const fast = lancer.frame.projectiles.find((entity) => entity.visualKind === 'hollow_fast_anchor_spear');
  assert.ok(fast);
  assert.equal(fast.counterKind, COUNTER_KIND.PARRY);
  assert.equal(fast.parryable, true);
  assertClose(Math.hypot(fast.vx, fast.vy), 430);
  assertClose(fast.damage, lancer.source.damage * 0.45);
  assert.equal(lancer.frame.projectiles.some((entity) => entity.visualKind === 'solid_slow_anchor_spear'), false);
  lancer.frame.deltaMs = 239;
  lancer.director.update(lancer.frame);
  assert.equal(lancer.frame.projectiles.some((entity) => entity.visualKind === 'solid_slow_anchor_spear'), false);
  lancer.frame.deltaMs = 1;
  lancer.director.update(lancer.frame);
  const slow = lancer.frame.projectiles.find((entity) => entity.visualKind === 'solid_slow_anchor_spear');
  assert.ok(slow);
  assert.equal(slow.counterKind, COUNTER_KIND.DODGE);
  assert.equal(slow.parryable, false);
  assertClose(Math.hypot(slow.vx, slow.vy), 210);
  assertClose(slow.damage, lancer.source.damage * 0.55);

  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.seventh_anchor;
  const source = sourceFor(profile, {
    id: 'chapter-five-seven-plus-seven',
    health: 40,
    attackState: { ...lockedAttackState(0), phaseIndex: 1, rotationIndex: 1 }
  });
  const frame = frameFor(source);
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.update(frame);
  frame.deltaMs = 920;
  director.update(frame);
  const firstEchoes = frame.projectiles.filter((entity) => entity.visualKind === 'anchor_first_echo');
  assert.equal(firstEchoes.length, 7);
  assert.ok(firstEchoes.every((entity) => entity.plannedEntityCount === 7));
  assertClose(firstEchoes.reduce((sum, entity) => sum + entity.damage, 0), source.damage * 0.4);
  assert.equal(frame.projectiles.some((entity) => entity.visualKind === 'anchor_slow_replay'), false);
  frame.deltaMs = 519;
  director.update(frame);
  assert.equal(frame.projectiles.some((entity) => entity.visualKind === 'anchor_slow_replay'), false);
  frame.deltaMs = 1;
  director.update(frame);
  const slowReplays = frame.projectiles.filter((entity) => entity.visualKind === 'anchor_slow_replay');
  assert.equal(slowReplays.length, 7);
  assert.ok(slowReplays.every((entity) => entity.plannedEntityCount === 7));
  assertClose(slowReplays.reduce((sum, entity) => sum + entity.damage, 0), source.damage * 0.6);
  assert.equal(frame.projectiles.filter((entity) => !entity.removed).length, 14);
});

test('chapter 5 fixed 40ms boss replay is identical after director reset with cast IDs normalized', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.seventh_anchor;
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.setBossMode(true);

  const runReplay = (sourceId) => {
    const source = sourceFor(profile, {
      id: sourceId,
      health: 40,
      attackState: { ...lockedAttackState(0), phaseIndex: 1, rotationIndex: 1 }
    });
    const frame = frameFor(source);
    const seen = new Set();
    const castIds = new Map();
    const timeline = [];
    director.update(frame);
    for (let atMs = 40; atMs <= 1440; atMs += 40) {
      frame.deltaMs = 40;
      director.update(frame);
      for (const entity of frame.projectiles) {
        if (seen.has(entity)) continue;
        seen.add(entity);
        if (!castIds.has(entity.castId)) castIds.set(entity.castId, `cast-${castIds.size + 1}`);
        timeline.push({
          visualKind: entity.visualKind,
          angle: Math.atan2(entity.vy, entity.vx),
          atMs,
          castId: castIds.get(entity.castId),
          damage: entity.damage,
          plannedEntityCount: entity.plannedEntityCount
        });
      }
    }
    return { source, frame, timeline };
  };

  const first = runReplay('chapter-five-determinism-first');
  assert.deepEqual(first.timeline.map((entity) => entity.atMs), [
    ...Array(7).fill(920),
    ...Array(7).fill(1440)
  ]);
  director.clear({ sources: [first.source], projectiles: first.frame.projectiles, reason: 'reset' });
  assert.equal(director.budget.reserved, 0);
  assert.equal(first.frame.projectiles.length, 0);

  const second = runReplay('chapter-five-determinism-second');
  assert.deepEqual(second.timeline, first.timeline);
});

function changingIdDeathProfile(id) {
  const normal = definePattern({
    id: `${id}-normal`, telegraphMs: 550, recoverMs: 0, threatCost: 1, actions: [aimedAction()]
  });
  const death = definePattern({
    id: `${id}-death`,
    telegraphMs: 550,
    recoverMs: 0,
    threatCost: 1,
    trigger: { type: 'source_death' },
    actions: [aimedAction()]
  });
  return attackProfile({ id, initialCooldownMs: 0, rotation: [normal.id], patterns: [normal, death] });
}

test('death-pattern detachment reads a changing source id once and reuses it as the map key', () => {
  const profile = changingIdDeathProfile('changing-death-clone');
  const source = sourceFor(profile);
  let idReads = 0;
  Object.defineProperty(source, 'id', {
    configurable: true,
    enumerable: true,
    get() {
      return `changing-death-source-${++idReads}`;
    }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  const handled = director.onSourceDefeated({ source, projectiles: [], sources: [source] });
  const [[mapKey, detached]] = [...director.detachedCasts];

  assert.equal(handled, true);
  assert.equal(idReads, 1);
  assert.equal(mapKey, 'changing-death-source-1');
  assert.equal(detached.id, mapKey);
  assert.equal(Object.getOwnPropertyDescriptor(detached, 'id').get, undefined);
});

test('death-pattern detachment survives a source id getter that throws on its second read', () => {
  const profile = changingIdDeathProfile('throwing-death-clone');
  const source = sourceFor(profile);
  let idReads = 0;
  Object.defineProperty(source, 'id', {
    configurable: true,
    enumerable: true,
    get() {
      idReads += 1;
      if (idReads > 1) throw new Error('source id read twice');
      return 'single-read-death-source';
    }
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  let handled = false;

  assert.doesNotThrow(() => {
    handled = director.onSourceDefeated({ source, projectiles: [], sources: [source] });
  });
  assert.equal(director.detachedCasts.size, 1);
  const [[mapKey, detached]] = [...director.detachedCasts];
  assert.equal(handled, true);
  assert.equal(idReads, 1);
  assert.equal(mapKey, 'single-read-death-source');
  assert.equal(detached.id, mapKey);
});

test('a death profile reuses an exact bound spore id without rereading its host getter', () => {
  const profile = changingIdDeathProfile('bound-spore-death-profile');
  const host = sourceFor(profile, {
    x: 110, y: 200, w: 20, h: 20, health: 10, maxHealth: 100
  });
  let idReads = 0;
  Object.defineProperty(host, 'id', {
    configurable: true,
    enumerable: true,
    get() {
      idReads += 1;
      if (idReads > 1) throw new Error('bound host id read twice');
      return 'captured-bound-death-host';
    }
  });
  const spore = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'spore',
    health: 10,
    armMs: 0,
    activeMs: 1000,
    radius: 12,
    tag: 'captured-death-spore',
    targetRule: 'lowest_health_ally'
  }, { frame: { projectiles: [], sources: [host] } }).entities[0];
  const director = new HostileAttackDirector({
    profileLookup: (candidate) => candidate === host ? profile : null,
    logger: { warn() {} }
  });

  assert.equal(spore.hostId, 'captured-bound-death-host');
  assert.equal(idReads, 1);
  host.health = 0;
  let handled = false;
  assert.doesNotThrow(() => {
    handled = director.onSourceDefeated({ source: host, projectiles: [spore], sources: [host] });
  });

  assert.equal(handled, true);
  assert.equal(idReads, 1);
  assert.equal(director.tagEvents.has('direct-cast:captured-death-spore:host_lost'), true);
  assert.equal(director.detachedCasts.size, 1);
  const [[mapKey, detached]] = [...director.detachedCasts];
  assert.equal(mapKey, spore.hostId);
  assert.equal(detached.id, mapKey);
});

test('multiple exact bound spore ids choose the same canonical death id after array reordering', () => {
  const run = (reverse) => {
    const profile = changingIdDeathProfile(`multi-bound-death-${reverse}`);
    const host = sourceFor(profile, {
      x: 110, y: 200, w: 20, h: 20, health: 10, maxHealth: 100
    });
    const capturedIds = ['z-bound-death-id', 'a-bound-death-id'];
    let idReads = 0;
    Object.defineProperty(host, 'id', {
      configurable: true,
      enumerable: true,
      get() {
        const captured = capturedIds[idReads];
        idReads += 1;
        if (captured === undefined) throw new Error('multi-bound host id read again');
        return captured;
      }
    });
    const spawnSpore = (tag) => spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
      attachmentKind: 'spore',
      health: 10,
      armMs: 0,
      activeMs: 1000,
      radius: 12,
      tag,
      targetRule: 'lowest_health_ally'
    }, { frame: { projectiles: [], sources: [host] } }).entities[0];
    const spores = [spawnSpore('canonical-spore-z'), spawnSpore('canonical-spore-a')];
    const director = new HostileAttackDirector({ profileLookup: () => profile, logger: { warn() {} } });
    host.health = 0;

    director.onSourceDefeated({
      source: host,
      projectiles: reverse ? spores.toReversed() : spores,
      sources: [host]
    });
    return { director, idReads };
  };

  for (const reverse of [false, true]) {
    const { director, idReads } = run(reverse);
    assert.equal(idReads, 2);
    assert.deepEqual([...director.detachedCasts.keys()], ['a-bound-death-id']);
    assert.equal(director.detachedCasts.get('a-bound-death-id').id, 'a-bound-death-id');
    assert.equal(director.tagEvents.has('direct-cast:canonical-spore-z:host_lost'), true);
    assert.equal(director.tagEvents.has('direct-cast:canonical-spore-a:host_lost'), true);
  }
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
  assert.equal(source.attackSignals.shieldAbsorbed, 12);
  assert.equal(Object.hasOwn(source.attackSignals, 'shield_absorb'), false);
  assert.equal(Object.hasOwn(source.attackSignals, 'hurt'), false);
  assert.equal(entity.removed, true);
});

test('finishCast clears death and shield pulses while consuming hurt telemetry once', () => {
  const cases = [
    { trigger: { type: 'source_death' }, lastDamage: 9 },
    { trigger: { type: 'hurt', threshold: 1 }, lastDamage: 0 },
    { trigger: { type: 'shield_absorb', threshold: 1 }, lastDamage: 9 }
  ];

  for (const fixture of cases) {
    const pattern = definePattern({
      id: `trigger-${fixture.trigger.type}`,
      telegraphMs: 550,
      recoverMs: 0,
      threatCost: 1,
      trigger: fixture.trigger,
      actions: [aimedAction()]
    });
    const profile = attackProfile({ id: `profile-${fixture.trigger.type}`, patterns: [pattern] });
    const source = sourceFor(profile, {
      attackSignals: { defeated: true, lastDamage: 9, shieldAbsorbed: 7 },
      attackState: { ...lockedAttackState(), patternId: pattern.id }
    });
    const director = new HostileAttackDirector({ profileLookup: () => profile });

    director.finishCast(source, source.attackState, profile, pattern);

    assert.equal(source.attackSignals.defeated, false);
    assert.equal(source.attackSignals.shieldAbsorbed, 0);
    assert.equal(source.attackSignals.lastDamage, fixture.lastDamage);
  }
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

test('a live full-screen projectile retains its reservation after source recovery', () => {
  const fullScreen = definePattern({
    id: 'full-screen-shot',
    telegraphMs: 550,
    recoverMs: 700,
    threatCost: 4,
    fullScreen: true,
    actions: [aimedAction({ lifeMs: 1800 })]
  });
  const profile = attackProfile({ id: 'full-screen-lifecycle', initialCooldownMs: 0, patterns: [fullScreen] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  const castId = source.attackState.castId;
  frame.deltaMs = 550;
  director.update(frame);
  frame.deltaMs = 700;
  director.update(frame);

  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.castId, null);
  assert.equal(director.budget.reserved, 4);
  assert.equal(director.budget.fullScreenCastId, castId);
  assert.equal(director.budget.reserve({ castId: 'competing-full-screen', cost: 4, fullScreen: true }), false);

  director.onEntityRemoved(frame.projectiles[0]);
  director.reconcile(frame);
  assert.equal(director.budget.reserved, 0);
  assert.equal(director.budget.fullScreenCastId, null);
  assert.equal(director.budget.reserve({ castId: 'competing-full-screen', cost: 4, fullScreen: true }), true);
});

test('threat budget rejects malformed reservations without mutating its state', () => {
  const budget = new HostileThreatBudget();
  assert.equal(budget.reserve({ castId: 'seed', cost: 2 }), true);
  const invalidReservations = [
    { castId: '', cost: 1 },
    { castId: 12, cost: 1 },
    { castId: 'nan', cost: Number.NaN },
    { castId: 'infinity', cost: Number.POSITIVE_INFINITY },
    { castId: 'zero', cost: 0 },
    { castId: 'negative', cost: -1 },
    { castId: 'string-cost', cost: '1' },
    { castId: 'fraction', cost: 1.5 },
    { castId: 'too-large', cost: 5 },
    { castId: 'string-fullscreen', cost: 1, fullScreen: 'false' },
    { castId: 'null-fullscreen', cost: 1, fullScreen: null }
  ];
  const snapshot = () => ({
    reserved: budget.reserved,
    fullScreenCastId: budget.fullScreenCastId,
    reservations: [...budget.reservations].map(([castId, reservation]) => [castId, { ...reservation }])
  });

  for (const reservation of invalidReservations) {
    const before = snapshot();
    assert.equal(budget.reserve(reservation), false, JSON.stringify(reservation));
    assert.deepEqual(snapshot(), before, JSON.stringify(reservation));
  }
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

test('seven projectile primitives spawn finite entities with the locked base schema', () => {
  const cases = [
    [ATTACK_PRIMITIVE.AIMED, { speed: 300, lifeMs: 2000, size: 8 }, 1],
    [ATTACK_PRIMITIVE.SPREAD, { count: 5, spread: Math.PI / 2, speed: 260, lifeMs: 2200, size: 8 }, 5],
    [ATTACK_PRIMITIVE.RADIAL, { count: 8, gapRadians: 0.8, speed: 230, lifeMs: 2400, size: 8 }, 8],
    [ATTACK_PRIMITIVE.CURVE, { speed: 240, angularVelocity: 1.4, lifeMs: 2400, size: 9 }, 1],
    [ATTACK_PRIMITIVE.RETURN, { speed: 280, returnAfterMs: 500, returnSpeed: 340, lifeMs: 1800, size: 10 }, 1],
    [ATTACK_PRIMITIVE.SPLIT, { speed: 180, splitAfterMs: 450, childCount: 4, childSpeed: 260, lifeMs: 2200, size: 12 }, 1],
    [ATTACK_PRIMITIVE.HOMING, { speed: 170, turnRate: 2.2, homingMs: 900, lifeMs: 2400, size: 11 }, 1]
  ];

  for (const [primitive, params, expectedCount] of cases) {
    const { entities } = spawnFixture(primitive, params);
    assert.equal(entities.length, expectedCount, primitive);
    for (const entity of entities) {
      assert.equal(isFiniteHostileEntity(entity), true, primitive);
      assert.equal(Number.isFinite(entity.vx), true, primitive);
      assert.equal(Number.isFinite(entity.vy), true, primitive);
      assert.deepEqual(entity.trail, [], primitive);
      assert.deepEqual(
        LOCKED_ATTACK_ENTITY_KEYS.filter((key) => Object.hasOwn(entity, key)),
        LOCKED_ATTACK_ENTITY_KEYS,
        primitive
      );
    }
  }
});

test('spread angles are symmetric around an exact aimed center line', () => {
  const { entities, source, state } = spawnFixture(ATTACK_PRIMITIVE.SPREAD, {
    count: 5,
    spread: Math.PI / 2,
    speed: 260,
    lifeMs: 2200,
    size: 8
  });
  const origin = { x: source.x + source.w / 2, y: source.y + source.h / 2 };
  const aimedAngle = Math.atan2(state.targetSnapshot.y - origin.y, state.targetSnapshot.x - origin.x);
  const angles = entities.map((entity) => Math.atan2(entity.vy, entity.vx));

  assertClose(angleDelta(angles[2], aimedAngle), 0);
  assertClose(angleDelta(angles[0], aimedAngle), -Math.PI / 4);
  assertClose(angleDelta(angles[4], aimedAngle), Math.PI / 4);
  assertClose(angleDelta(angles[0], aimedAngle), -angleDelta(angles[4], aimedAngle));
  assertClose(angleDelta(angles[1], aimedAngle), -angleDelta(angles[3], aimedAngle));
});

test('radial gap preserves the authored projectile count while removing the unique nearest slot', () => {
  const { entities, source, state } = spawnFixture(ATTACK_PRIMITIVE.RADIAL, {
    count: 8,
    gapRadians: 0.8,
    speed: 230,
    lifeMs: 2400,
    size: 8
  });
  const origin = { x: source.x + source.w / 2, y: source.y + source.h / 2 };
  const targetAngle = Math.atan2(state.targetSnapshot.y - origin.y, state.targetSnapshot.x - origin.x);
  const removedIndex = Array.from({ length: 9 }, (_, index) => index).reduce((best, index) => (
    Math.abs(angleDelta(index * Math.PI * 2 / 9, targetAngle))
      < Math.abs(angleDelta(best * Math.PI * 2 / 9, targetAngle)) ? index : best
  ), 0);
  const expectedIndexes = Array.from({ length: 9 }, (_, index) => index).filter((index) => index !== removedIndex);
  const actualIndexes = entities.map((entity) => {
    const angle = Math.atan2(entity.vy, entity.vx);
    return Array.from({ length: 9 }, (_, index) => index).reduce((best, index) => (
      Math.abs(angleDelta(index * Math.PI * 2 / 9, angle))
        < Math.abs(angleDelta(best * Math.PI * 2 / 9, angle)) ? index : best
    ), 0);
  });

  assert.deepEqual(actualIndexes, expectedIndexes);
  assert.equal(new Set(actualIndexes).size, 8);
  for (const [entityIndex, slotIndex] of actualIndexes.entries()) {
    assertClose(angleDelta(Math.atan2(entities[entityIndex].vy, entities[entityIndex].vx), slotIndex * Math.PI * 2 / 9), 0);
  }
});

test('entity and future split hit slots share one bounded action damage budget', () => {
  const spread = spawnFixture(ATTACK_PRIMITIVE.SPREAD, {
    count: 5,
    spread: 1,
    speed: 260,
    lifeMs: 2200,
    size: 8
  }, {
    source: { damage: 120 },
    action: { damageShare: 0.75, maxHits: 2 }
  }).entities;
  assertClose(spread.reduce((sum, entity) => sum + entity.damagePerHit * entity.remainingHits, 0), 90);
  assert.ok(spread.every((entity) => entity.plannedEntityCount === spread.length));

  const radial = spawnFixture(ATTACK_PRIMITIVE.RADIAL, {
    count: 8,
    gapRadians: 0.8,
    speed: 230,
    lifeMs: 2400,
    size: 8
  }, {
    source: { damage: 120 },
    action: { damageShare: 0.75, maxHits: 2 }
  }).entities;
  assertClose(radial.reduce((sum, entity) => sum + entity.damagePerHit * entity.remainingHits, 0), 90);
  assert.ok(radial.every((entity) => entity.plannedEntityCount === radial.length));

  const split = spawnFixture(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 450,
    childCount: 4,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  }, {
    source: { damage: 120 },
    action: { damageShare: 0.75, maxHits: 2 }
  }).entities[0];
  const children = updateHostileAttackEntity(split, 450, { x: 0, y: 0, width: 20, height: 20 });
  const allSplitEntities = [split, ...children];
  assert.equal(split.plannedEntityCount, 5);
  assert.ok(children.every((child) => child.damagePerHit === split.damagePerHit));
  assertClose(allSplitEntities.reduce((sum, entity) => sum + entity.damagePerHit * entity.remainingHits, 0), 90);

  const dodge = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 300,
    lifeMs: 2000,
    size: 8
  }, { action: { counterKind: COUNTER_KIND.DODGE } }).entities[0];
  assert.equal(dodge.parryable, false);
});

test('curve, return, split, and homing updates are deterministic and one-shot', () => {
  const curve = spawnFixture(ATTACK_PRIMITIVE.CURVE, {
    speed: 240,
    angularVelocity: 1.4,
    lifeMs: 2400,
    size: 9
  }).entities[0];
  const curveSpeed = Math.hypot(curve.vx, curve.vy);
  const curveVy = curve.vy;
  updateHostileAttackEntity(curve, 500, { x: 0, y: 0, width: 20, height: 20 });
  assert.notEqual(curve.vy, curveVy);
  assertClose(Math.hypot(curve.vx, curve.vy), curveSpeed, 1e-7);

  const returning = spawnFixture(ATTACK_PRIMITIVE.RETURN, {
    speed: 280,
    returnAfterMs: 500,
    returnSpeed: 340,
    lifeMs: 1800,
    size: 10
  }).entities[0];
  updateHostileAttackEntity(returning, 499, { x: 0, y: 0, width: 20, height: 20 });
  updateHostileAttackEntity(returning, 1, { x: 0, y: 0, width: 20, height: 20 });
  assert.equal(returning.motionPhase, 'return');
  assertClose(Math.hypot(returning.vx, returning.vy), 340, 1e-7);
  const returnAngle = Math.atan2(returning.vy, returning.vx);
  updateHostileAttackEntity(returning, 100, { x: 9999, y: 9999, width: 20, height: 20 });
  assert.equal(returning.motionPhase, 'return');
  assertClose(angleDelta(Math.atan2(returning.vy, returning.vx), returnAngle), 0);

  const splitting = spawnFixture(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 450,
    childCount: 4,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  }).entities[0];
  const children = updateHostileAttackEntity(splitting, 450, { x: 0, y: 0, width: 20, height: 20 });
  assert.equal(children.length, 4);
  assert.equal(splitting.splitDone, true);
  assert.equal(splitting.expired, true);
  assert.equal(splitting.expiredReason, 'split');
  assert.deepEqual(updateHostileAttackEntity(splitting, 450, { x: 0, y: 0, width: 20, height: 20 }), []);
  assert.deepEqual(children.map((child) => child.attackEntityId), [
    `${splitting.attackEntityId}-child-0`,
    `${splitting.attackEntityId}-child-1`,
    `${splitting.attackEntityId}-child-2`,
    `${splitting.attackEntityId}-child-3`
  ]);
  assert.ok(children.every((child) => child.primitive === ATTACK_PRIMITIVE.AIMED && child.trail.length === 0));
  assert.ok(children.every((child) => !Object.hasOwn(child, 'expiredReason')));

  const homing = spawnFixture(ATTACK_PRIMITIVE.HOMING, {
    speed: 170,
    turnRate: 2.2,
    homingMs: 900,
    lifeMs: 2400,
    size: 11
  }).entities[0];
  const homingSpeed = Math.hypot(homing.vx, homing.vy);
  updateHostileAttackEntity(homing, 2000, { x: 900, y: 500, width: 20, height: 20 });
  assert.equal(homing.homingMs, 0);
  assertClose(Math.hypot(homing.vx, homing.vy), homingSpeed, 1e-7);
  const homingAngle = Math.atan2(homing.vy, homing.vx);
  updateHostileAttackEntity(homing, 100, { x: -900, y: -500, width: 20, height: 20 });
  assertClose(angleDelta(Math.atan2(homing.vy, homing.vx), homingAngle), 0);
});

test('a zero-delay return redirects once even when no frame time elapses', () => {
  const returning = spawnFixture(ATTACK_PRIMITIVE.RETURN, {
    speed: 100,
    returnAfterMs: 0,
    returnSpeed: 120,
    lifeMs: 1800,
    size: 10
  }).entities[0];
  returning.x += 30;
  returning.y -= 40;
  const before = {
    x: returning.x,
    y: returning.y,
    ageMs: returning.ageMs,
    lifeMs: returning.lifeMs
  };
  const expectedAngle = Math.atan2(
    returning.sourceSnapshot.y - (returning.y + returning.height / 2),
    returning.sourceSnapshot.x - (returning.x + returning.width / 2)
  );

  updateHostileAttackEntity(returning, 0, { x: 0, y: 0, width: 20, height: 20 });

  assert.equal(returning.motionPhase, 'return');
  assertClose(Math.hypot(returning.vx, returning.vy), 120, 1e-7);
  assertClose(angleDelta(Math.atan2(returning.vy, returning.vx), expectedAngle), 0);
  assert.deepEqual({
    x: returning.x,
    y: returning.y,
    ageMs: returning.ageMs,
    lifeMs: returning.lifeMs
  }, before);

  const redirectedVelocity = { vx: returning.vx, vy: returning.vy };
  returning.sourceSnapshot = { x: 9999, y: 9999 };
  updateHostileAttackEntity(returning, 0, { x: -9999, y: -9999, width: 20, height: 20 });
  assert.deepEqual({ vx: returning.vx, vy: returning.vy }, redirectedVelocity);
});

test('life ending before or at split wins and advances only to the life boundary', () => {
  const parent = spawnFixture(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 200,
    childCount: 4,
    childSpeed: 260,
    lifeMs: 100,
    size: 12
  }).entities[0];
  const start = { x: parent.x, y: parent.y };
  const velocity = { x: parent.vx, y: parent.vy };

  const children = updateHostileAttackEntity(parent, 250, { x: 0, y: 0, width: 20, height: 20 });

  assert.deepEqual(children, []);
  assert.equal(parent.expired, true);
  assert.equal(parent.expiredReason, 'life-ended');
  assert.equal(parent.ageMs, 100);
  assert.equal(parent.lifeMs, 0);
  assert.equal(parent.reservedChildSlots, 0);
  assertClose(parent.x, start.x + velocity.x * 0.1, 1e-7);
  assertClose(parent.y, start.y + velocity.y * 0.1, 1e-7);
});

test('split consumes its exact event time and advances children only through the remainder', () => {
  const params = {
    speed: 180,
    splitAfterMs: 450,
    childCount: 4,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  };
  const bigParent = spawnFixture(ATTACK_PRIMITIVE.SPLIT, params).entities[0];
  const smallParent = spawnFixture(ATTACK_PRIMITIVE.SPLIT, params).entities[0];
  const player = { x: 0, y: 0, width: 20, height: 20 };

  const bigChildren = updateHostileAttackEntity(bigParent, 650, player);
  const smallChildren = updateHostileAttackEntity(smallParent, 450, player);
  for (const child of smallChildren) updateHostileAttackEntity(child, 200, player);

  assert.equal(bigParent.ageMs, 450);
  assert.equal(bigParent.reservedChildSlots, 0);
  assert.equal(bigChildren.length, 4);
  assert.equal(smallChildren.length, 4);
  for (let index = 0; index < 4; index += 1) {
    assertClose(bigChildren[index].x, smallChildren[index].x, 1e-7);
    assertClose(bigChildren[index].y, smallChildren[index].y, 1e-7);
    assertClose(bigChildren[index].vx, smallChildren[index].vx, 1e-7);
    assertClose(bigChildren[index].vy, smallChildren[index].vy, 1e-7);
    assert.equal(bigChildren[index].ageMs, 200);
    assert.equal(bigChildren[index].lifeMs, smallChildren[index].lifeMs);
  }
});

test('return, curve, and homing motion are stable across frame partitions', () => {
  const player = { x: 900, y: 500, width: 20, height: 20 };
  const cases = [
    [ATTACK_PRIMITIVE.RETURN, {
      speed: 280,
      returnAfterMs: 500,
      returnSpeed: 340,
      lifeMs: 1800,
      size: 10
    }, 1e-7],
    [ATTACK_PRIMITIVE.CURVE, {
      speed: 240,
      angularVelocity: 1.4,
      lifeMs: 2400,
      size: 9
    }, 1e-7],
    [ATTACK_PRIMITIVE.HOMING, {
      speed: 170,
      turnRate: 2.2,
      homingMs: 900,
      lifeMs: 2400,
      size: 11
    }, 1e-6]
  ];

  for (const [primitive, params, epsilon] of cases) {
    const oneFrame = spawnFixture(primitive, params).entities[0];
    const tenFrames = spawnFixture(primitive, params).entities[0];
    updateHostileAttackEntity(oneFrame, 1000, player);
    for (let index = 0; index < 10; index += 1) {
      updateHostileAttackEntity(tenFrames, 100, player);
    }

    assertClose(oneFrame.x, tenFrames.x, epsilon);
    assertClose(oneFrame.y, tenFrames.y, epsilon);
    assertClose(oneFrame.vx, tenFrames.vx, epsilon);
    assertClose(oneFrame.vy, tenFrames.vy, epsilon);
    assert.equal(oneFrame.ageMs, tenFrames.ageMs);
    assert.equal(oneFrame.lifeMs, tenFrames.lifeMs);
    if (primitive === ATTACK_PRIMITIVE.RETURN) {
      assert.equal(oneFrame.motionPhase, 'return');
      assert.equal(tenFrames.motionPhase, 'return');
    }
    if (primitive === ATTACK_PRIMITIVE.HOMING) {
      assert.equal(oneFrame.homingMs, 0);
      assert.equal(tenFrames.homingMs, 0);
      assertClose(Math.hypot(oneFrame.vx, oneFrame.vy), 170, 1e-7);
    }
  }
});

test('homing uses the same ten millisecond steering grid across 100ms frame partitions', () => {
  const params = {
    speed: 170,
    turnRate: 4.34317318145202,
    homingMs: 2300.817180529087,
    lifeMs: 4000,
    size: 11
  };
  const player = {
    x: 37.44208491839211,
    y: -28.28578555734026,
    width: 8,
    height: 8
  };
  const oneFrame = spawnFixture(ATTACK_PRIMITIVE.HOMING, params).entities[0];
  const tenFrames = spawnFixture(ATTACK_PRIMITIVE.HOMING, params).entities[0];

  updateHostileAttackEntity(oneFrame, 1000, player);
  for (let index = 0; index < 10; index += 1) {
    updateHostileAttackEntity(tenFrames, 100, player);
  }

  assertClose(oneFrame.x, tenFrames.x, 1e-7);
  assertClose(oneFrame.y, tenFrames.y, 1e-7);
  assertClose(oneFrame.vx, tenFrames.vx, 1e-7);
  assertClose(oneFrame.vy, tenFrames.vy, 1e-7);
  assertClose(Math.hypot(oneFrame.vx, oneFrame.vy), 170, 1e-7);
  assertClose(Math.hypot(tenFrames.vx, tenFrames.vy), 170, 1e-7);
});

test('homing does not pre-spend more than one millisecond of turn budget', () => {
  const { entity, initialAngle, player } = perpendicularHomingCase();

  updateHostileAttackEntity(entity, 1, player);

  const turn = Math.abs(angleDelta(Math.atan2(entity.vy, entity.vx), initialAngle));
  assert.ok(turn <= 0.002 + 1e-12, `one millisecond turn ${turn} exceeded 0.002`);
  assert.ok(turn > 0);
});

test('homing respects seven millisecond turn budget across a 1ms plus 6ms partition', () => {
  const partitioned = perpendicularHomingCase();
  const singleFrame = perpendicularHomingCase();

  updateHostileAttackEntity(partitioned.entity, 1, partitioned.player);
  updateHostileAttackEntity(partitioned.entity, 6, partitioned.player);
  updateHostileAttackEntity(singleFrame.entity, 7, singleFrame.player);

  const turn = Math.abs(angleDelta(
    Math.atan2(singleFrame.entity.vy, singleFrame.entity.vx),
    singleFrame.initialAngle
  ));
  assert.ok(turn <= 0.014 + 1e-12, `seven millisecond turn ${turn} exceeded 0.014`);
  assertClose(partitioned.entity.x, singleFrame.entity.x, 1e-9);
  assertClose(partitioned.entity.y, singleFrame.entity.y, 1e-9);
  assertClose(partitioned.entity.vx, singleFrame.entity.vx, 1e-9);
  assertClose(partitioned.entity.vy, singleFrame.entity.vy, 1e-9);
});

test('homing remains stable across irregular partitions through its final partial grid cell', () => {
  const params = {
    speed: 170,
    turnRate: 4.34317318145202,
    homingMs: 2300.817180529087,
    lifeMs: 4000,
    size: 11
  };
  const player = {
    x: 37.44208491839211,
    y: -28.28578555734026,
    width: 8,
    height: 8
  };
  const oneFrame = spawnFixture(ATTACK_PRIMITIVE.HOMING, params).entities[0];
  const irregular = spawnFixture(ATTACK_PRIMITIVE.HOMING, params).entities[0];
  const partitions = [7, 13, 29, 41, 83, 127, 211, 389, 601, 1499];

  updateHostileAttackEntity(oneFrame, 3000, player);
  for (const deltaMs of partitions) updateHostileAttackEntity(irregular, deltaMs, player);

  assert.equal(partitions.reduce((sum, value) => sum + value, 0), 3000);
  assertClose(oneFrame.x, irregular.x, 1e-7);
  assertClose(oneFrame.y, irregular.y, 1e-7);
  assertClose(oneFrame.vx, irregular.vx, 1e-7);
  assertClose(oneFrame.vy, irregular.vy, 1e-7);
  assert.equal(oneFrame.homingMs, 0);
  assert.equal(irregular.homingMs, 0);
  assertClose(Math.hypot(oneFrame.vx, oneFrame.vy), 170, 1e-7);
  assertClose(Math.hypot(irregular.vx, irregular.vy), 170, 1e-7);
});

test('hostile update bounds trails and rejects invalid motion without producing NaN', () => {
  const entity = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 300,
    lifeMs: 2000,
    size: 8
  }).entities[0];
  for (let index = 0; index < 20; index += 1) {
    updateHostileAttackEntity(entity, 80, { x: 0, y: 0, width: 20, height: 20 });
  }
  assert.equal(entity.trail.length, 12);

  entity.vx = Number.NaN;
  assert.equal(isFiniteHostileEntity(entity), false);
  assert.deepEqual(updateHostileAttackEntity(entity, 16, { x: 0, y: 0, width: 20, height: 20 }), []);
  assert.equal(entity.expired, true);
  assert.equal(entity.expiredReason, 'invalid-motion');
  assert.equal(entity.collides, false);
  assert.equal(Number.isNaN(entity.x), false);
});

test('huge hostile deltas create only the final bounded trail samples', () => {
  const entity = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 1,
    lifeMs: 2000,
    size: 8
  }).entities[0];
  entity.lifeMs = 9_000_000;
  let createdSamples = 0;
  entity.trail.push = (...samples) => {
    createdSamples += samples.length;
    return Array.prototype.push.apply(entity.trail, samples);
  };

  const startedAt = performance.now();
  updateHostileAttackEntity(entity, 8_000_000, { x: 0, y: 0, width: 20, height: 20 });
  const elapsedMs = performance.now() - startedAt;

  assert.ok(elapsedMs < 500, `trail sampling took ${elapsedMs}ms`);
  assert.ok(createdSamples <= 12, `created ${createdSamples} trail samples`);
  assert.equal(entity.trail.length, 12);
  assert.ok(entity.trail.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
});

test('expired hostile entities finish their fade before removal state wins', () => {
  const entity = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 300,
    lifeMs: 2000,
    size: 8
  }).entities[0];
  entity.expired = true;
  entity.fadeMs = 100;
  entity.lifeMs = 0;
  const start = { x: entity.x, y: entity.y, ageMs: entity.ageMs, lifeMs: entity.lifeMs };

  updateHostileAttackEntity(entity, 50, { x: 0, y: 0, width: 20, height: 20 });
  assert.equal(entity.fadeMs, 50);
  assert.equal(entity.collides, false);
  assert.deepEqual({ x: entity.x, y: entity.y, ageMs: entity.ageMs, lifeMs: entity.lifeMs }, start);

  updateHostileAttackEntity(entity, 50, { x: 0, y: 0, width: 20, height: 20 });
  assert.equal(entity.fadeMs, 0);
  assert.equal(entity.expired, true);
  assert.equal(entity.expiredReason, 'boss-phase-transition');
  assert.deepEqual({ x: entity.x, y: entity.y, ageMs: entity.ageMs, lifeMs: entity.lifeMs }, start);
});

test('hard cap reserves full spread and future split multiplicity without consuming IDs', () => {
  assert.equal(MAX_HOSTILE_ATTACK_ENTITIES, 160);
  const live = Array.from({ length: 156 }, (_, index) => ({
    attackEntityId: `live-${index}`,
    hostileAttack: true,
    removed: false
  }));
  let allocated = 0;
  const spreadBlocked = spawnFixture(ATTACK_PRIMITIVE.SPREAD, {
    count: 5,
    spread: 1,
    speed: 260,
    lifeMs: 2200,
    size: 8
  }, {
    frame: { projectiles: live },
    allocateEntityId: () => { allocated += 1; return allocated; }
  }).entities;
  assert.equal(spreadBlocked, null);
  assert.equal(allocated, 0);

  const splitBlocked = spawnFixture(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 450,
    childCount: 4,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  }, {
    frame: { projectiles: live },
    allocateEntityId: () => { allocated += 1; return allocated; }
  }).entities;
  assert.equal(splitBlocked, null);
  assert.equal(allocated, 0);

  const atCapacity = live.slice(0, 155);
  const spreadAccepted = spawnFixture(ATTACK_PRIMITIVE.SPREAD, {
    count: 5,
    spread: 1,
    speed: 260,
    lifeMs: 2200,
    size: 8
  }, { frame: { projectiles: atCapacity } }).entities;
  assert.equal(spreadAccepted.length, 5);
  cancelHostileSpawnReservation(spreadAccepted);
  const splitAccepted = spawnFixture(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 450,
    childCount: 4,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  }, { frame: { projectiles: atCapacity } }).entities;
  assert.equal(splitAccepted.length, 1);
  cancelHostileSpawnReservation(splitAccepted);
});

test('pending split child slots keep repeated zero-delay splits under the hard cap', () => {
  const frame = { projectiles: [] };
  let nextEntityId = 1;
  const acceptedParents = [];
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const { entities } = spawnFixture(ATTACK_PRIMITIVE.SPLIT, {
      speed: 180,
      splitAfterMs: 0,
      childCount: 10,
      childSpeed: 260,
      lifeMs: 2200,
      size: 12
    }, {
      frame,
      allocateEntityId: () => nextEntityId++
    });
    if (entities === null) break;
    assert.equal(entities.length, 1);
    acceptedParents.push(entities[0]);
    frame.projectiles.push(...entities);
  }

  assert.equal(acceptedParents.length, 14);
  assert.ok(acceptedParents.every((parent) => parent.reservedChildSlots === 10));
  assert.equal(nextEntityId, 15);
  const blocked = spawnFixture(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 0,
    childCount: 10,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  }, {
    frame,
    allocateEntityId: () => nextEntityId++
  }).entities;
  assert.equal(blocked, null);
  assert.equal(nextEntityId, 15);

  const expired = [];
  updateProjectiles(frame.projectiles, 0, { x: 0, y: 0, width: 20, height: 20 }, {
    onExpire: (entity) => expired.push(entity.attackEntityId)
  });
  assert.equal(frame.projectiles.length, 140);
  assert.ok(frame.projectiles.length <= MAX_HOSTILE_ATTACK_ENTITIES);
  assert.ok(acceptedParents.every((parent) => parent.reservedChildSlots === 0));
  assert.ok(frame.projectiles.every((child) => !Object.hasOwn(child, 'reservedChildSlots')));
  assert.equal(new Set([...acceptedParents, ...frame.projectiles].map((entity) => entity.attackEntityId)).size, 154);

  updateProjectiles(frame.projectiles, 0, { x: 0, y: 0, width: 20, height: 20 }, {
    onExpire: (entity) => expired.push(entity.attackEntityId)
  });
  assert.equal(frame.projectiles.length, 140);
  assert.equal(expired.length, 14);
});

test('split child slots stay reserved until direct callers commit the returned children', () => {
  const frame = { projectiles: [] };
  let nextEntityId = 1;
  const parent = spawnFixture(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 0,
    childCount: 159,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  }, {
    frame,
    allocateEntityId: () => nextEntityId++
  }).entities[0];
  frame.projectiles.push(parent);

  const children = updateHostileAttackEntity(parent, 0, { x: 0, y: 0, width: 20, height: 20 });
  let acceptedAimed = 0;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const aimed = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
      speed: 300,
      lifeMs: 2000,
      size: 8
    }, {
      frame,
      allocateEntityId: () => nextEntityId++
    }).entities;
    if (aimed === null) break;
    acceptedAimed += aimed.length;
    frame.projectiles.push(...aimed);
  }

  assert.equal(children.length, 159);
  assert.equal(acceptedAimed, 0);
  frame.projectiles.splice(frame.projectiles.indexOf(parent), 1, ...children);
  assert.ok(frame.projectiles.length <= MAX_HOSTILE_ATTACK_ENTITIES);
  assert.equal(new Set(frame.projectiles.map((entity) => entity.attackEntityId)).size, frame.projectiles.length);
  assert.ok(children.every((child) => !Object.hasOwn(child, 'reservedChildSlots')));
  assert.ok(children.every((child) => !Object.hasOwn(child, 'splitChildrenPending')));
});

test('unused split child reservations release on invalid motion and explicit removal', () => {
  const params = {
    speed: 180,
    splitAfterMs: 450,
    childCount: 4,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  };
  const invalid = spawnFixture(ATTACK_PRIMITIVE.SPLIT, params).entities[0];
  invalid.vx = Number.NaN;

  updateHostileAttackEntity(invalid, 0, { x: 0, y: 0, width: 20, height: 20 });

  assert.equal(invalid.expiredReason, 'invalid-motion');
  assert.equal(invalid.reservedChildSlots, 0);
  assert.equal(invalid.splitChildrenPending ?? 0, 0);

  const removed = spawnFixture(ATTACK_PRIMITIVE.SPLIT, params).entities[0];
  const director = new HostileAttackDirector();
  director.onEntityRemoved(removed);
  assert.equal(removed.removed, true);
  assert.equal(removed.reservedChildSlots, 0);
  assert.equal(removed.splitChildrenPending ?? 0, 0);
});

test('hard cap estimates history targets and charge origins from the approved rule fields', () => {
  const historyLive = Array.from({ length: 158 }, (_, index) => ({
    attackEntityId: `history-live-${index}`,
    hostileAttack: true,
    removed: false
  }));
  let allocated = 0;
  const historyBlocked = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 300,
    lifeMs: 2000,
    size: 8,
    targetRule: 'history_three_stops'
  }, {
    state: { history: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }, { x: 4, y: 4 }] },
    frame: { projectiles: historyLive },
    allocateEntityId: () => { allocated += 1; return allocated; }
  }).entities;
  assert.equal(historyBlocked, null);
  assert.equal(allocated, 0);

  const originLive = historyLive.slice(0, 153);
  const originBlocked = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 300,
    lifeMs: 2000,
    size: 8,
    originRule: 'charge_trail'
  }, {
    frame: { projectiles: originLive },
    allocateEntityId: () => { allocated += 1; return allocated; }
  }).entities;
  assert.equal(originBlocked, null);
  assert.equal(allocated, 0);
});

test('future beam multiplicity blocks atomically and the director retries after capacity returns', () => {
  const action = primitiveAction(ATTACK_PRIMITIVE.BEAM, { lineCount: 8 });
  const pattern = definePattern({
    id: 'future-beam-cap',
    telegraphMs: 550,
    recoverMs: 700,
    threatCost: 1,
    actions: [action]
  });
  const profile = attackProfile({ id: 'future-beam-cap-profile', initialCooldownMs: 0, patterns: [pattern] });
  const source = sourceFor(profile);
  const live = Array.from({ length: 153 }, (_, index) => ({
    attackEntityId: `beam-live-${index}`,
    hostileAttack: true,
    removed: false
  }));
  const frame = frameFor(source, { deltaMs: 0, projectiles: live });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);
  assert.equal(source.attackState.phase, 'release');
  assert.deepEqual(source.attackState.firedActionIndexes, []);
  assert.equal(director.nextEntityId, 1);
  assert.equal(frame.projectiles.length, 153);

  frame.projectiles.length = 0;
  frame.deltaMs = 0;
  director.update(frame);
  assert.equal(source.attackState.phase, 'recover');
  assert.deepEqual(source.attackState.firedActionIndexes, [0]);
  assert.equal(director.nextEntityId, 9);
  assert.equal(frame.projectiles.length, 8);
  assert.ok(frame.projectiles.every((entity) => entity.primitive === ATTACK_PRIMITIVE.BEAM));
});

test('future cross beam, wall, and history attachment estimates use their approved multiplicity', () => {
  const live = Array.from({ length: 159 }, (_, index) => ({
    attackEntityId: `future-live-${index}`,
    hostileAttack: true,
    removed: false
  }));
  let allocated = 0;
  assert.equal(spawnFixture(ATTACK_PRIMITIVE.BEAM, { cross: true }, {
    frame: { projectiles: live },
    allocateEntityId: () => { allocated += 1; return allocated; }
  }).entities, null);

  assert.equal(spawnFixture(ATTACK_PRIMITIVE.WALL, {
    wallCount: 8,
    originRule: 'charge_trail'
  }, {
    frame: { projectiles: live.slice(0, 100) },
    allocateEntityId: () => { allocated += 1; return allocated; }
  }).entities, null);

  const attachments = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    spawnAtEachHistoryPoint: true,
    targetRule: 'history_three_stops',
    originRule: 'charge_trail',
    mirroredPair: true
  }, {
    state: { history: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }] },
    frame: { projectiles: live.slice(0, 130) },
    allocateEntityId: () => { allocated += 1; return allocated; }
  }).entities;
  assert.equal(attachments, null);
  assert.equal(allocated, 0);
});

test('director retries a capped action without marking it fired or consuming its entity ID', () => {
  const action = primitiveAction(ATTACK_PRIMITIVE.SPREAD, {
    count: 5,
    spread: 1,
    speed: 260,
    lifeMs: 2200,
    size: 8
  });
  const pattern = definePattern({
    id: 'capped-spread',
    telegraphMs: 550,
    recoverMs: 700,
    threatCost: 1,
    actions: [action]
  });
  const profile = attackProfile({ id: 'capped-spread-profile', initialCooldownMs: 0, patterns: [pattern] });
  const source = sourceFor(profile);
  const live = Array.from({ length: 160 }, (_, index) => ({
    attackEntityId: `live-${index}`,
    hostileAttack: true,
    removed: false
  }));
  const frame = frameFor(source, { deltaMs: 0, projectiles: live });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);
  assert.equal(source.attackState.phase, 'release');
  assert.deepEqual(source.attackState.firedActionIndexes, []);
  assert.equal(director.nextEntityId, 1);

  frame.projectiles.length = 0;
  frame.deltaMs = 0;
  director.update(frame);
  assert.equal(frame.projectiles.length, 5);
  assert.deepEqual(source.attackState.firedActionIndexes, [0]);
  assert.equal(director.nextEntityId, 6);
});

test('primitive scalar validation throws directly and is isolated by the director', () => {
  const invalidCases = [
    [ATTACK_PRIMITIVE.AIMED, { speed: Number.NaN, lifeMs: 2000, size: 8 }],
    [ATTACK_PRIMITIVE.SPREAD, { count: 0, spread: 1, speed: 260, lifeMs: 2200, size: 8 }],
    [ATTACK_PRIMITIVE.SPREAD, { count: 1.5, spread: 1, speed: 260, lifeMs: 2200, size: 8 }],
    [ATTACK_PRIMITIVE.SPREAD, { count: 161, spread: 1, speed: 260, lifeMs: 2200, size: 8 }],
    [ATTACK_PRIMITIVE.RADIAL, { count: 8, gapRadians: Number.POSITIVE_INFINITY, speed: 230, lifeMs: 2400, size: 8 }],
    [ATTACK_PRIMITIVE.CURVE, { speed: 240, angularVelocity: Number.NaN, lifeMs: 2400, size: 9 }],
    [ATTACK_PRIMITIVE.RETURN, { speed: 280, returnAfterMs: Number.NaN, returnSpeed: 340, lifeMs: 1800, size: 10 }],
    [ATTACK_PRIMITIVE.SPLIT, { speed: 180, splitAfterMs: 450, childCount: 0, childSpeed: 260, lifeMs: 2200, size: 12 }],
    [ATTACK_PRIMITIVE.SPLIT, { speed: 180, splitAfterMs: 450, childCount: 160, childSpeed: 260, lifeMs: 2200, size: 12 }],
    [ATTACK_PRIMITIVE.HOMING, { speed: 170, turnRate: Number.NaN, homingMs: 900, lifeMs: 2400, size: 11 }]
  ];

  for (const [primitive, params] of invalidCases) {
    assert.throws(() => spawnFixture(primitive, params), TypeError, primitive);
  }

  const invalidAction = primitiveAction(ATTACK_PRIMITIVE.SPLIT, {
    speed: 180,
    splitAfterMs: 450,
    childCount: 160,
    childSpeed: 260,
    lifeMs: 2200,
    size: 12
  });
  const pattern = definePattern({
    id: 'invalid-split',
    telegraphMs: 550,
    recoverMs: 700,
    threatCost: 1,
    actions: [invalidAction]
  });
  const profile = attackProfile({ id: 'invalid-split-profile', initialCooldownMs: 0, patterns: [pattern] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile, logger: { warn() {} } });
  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);
  assert.equal(source.attackState.disabledReason, 'invalid-profile');
  assert.deepEqual(frame.projectiles, []);
});

test('negative primitive domains throw before capacity or entity ID side effects', () => {
  const invalidCases = [
    [ATTACK_PRIMITIVE.AIMED, { speed: -1, lifeMs: 2000, size: 8 }],
    [ATTACK_PRIMITIVE.AIMED, { speed: 1, lifeMs: 0, size: 8 }],
    [ATTACK_PRIMITIVE.AIMED, { speed: 1, lifeMs: 2000, size: 0 }],
    [ATTACK_PRIMITIVE.SPREAD, { count: 5, spread: -0.1, speed: 260, lifeMs: 2200, size: 8 }],
    [ATTACK_PRIMITIVE.RADIAL, { count: 8, gapRadians: -0.1, speed: 230, lifeMs: 2400, size: 8 }],
    [ATTACK_PRIMITIVE.RETURN, { speed: 280, returnAfterMs: -1, returnSpeed: 340, lifeMs: 1800, size: 10 }],
    [ATTACK_PRIMITIVE.RETURN, { speed: 280, returnAfterMs: 500, returnSpeed: -1, lifeMs: 1800, size: 10 }],
    [ATTACK_PRIMITIVE.SPLIT, { speed: 180, splitAfterMs: -1, childCount: 4, childSpeed: 260, lifeMs: 2200, size: 12 }],
    [ATTACK_PRIMITIVE.SPLIT, { speed: 180, splitAfterMs: 450, childCount: 4, childSpeed: -1, lifeMs: 2200, size: 12 }],
    [ATTACK_PRIMITIVE.HOMING, { speed: 170, turnRate: -2, homingMs: 900, lifeMs: 2400, size: 11 }],
    [ATTACK_PRIMITIVE.HOMING, { speed: 170, turnRate: 2.2, homingMs: -1, lifeMs: 2400, size: 11 }]
  ];
  const full = Array.from({ length: MAX_HOSTILE_ATTACK_ENTITIES }, (_, index) => ({
    attackEntityId: `full-${index}`,
    hostileAttack: true,
    removed: false
  }));

  for (const [primitive, params] of invalidCases) {
    let allocated = 0;
    assert.throws(() => spawnFixture(primitive, params, {
      frame: { projectiles: full },
      allocateEntityId: () => { allocated += 1; return allocated; }
    }), TypeError, `${primitive}: ${JSON.stringify(params)}`);
    assert.equal(allocated, 0, primitive);
  }

  const allowedCurve = spawnFixture(ATTACK_PRIMITIVE.CURVE, {
    speed: 240,
    angularVelocity: -1.4,
    lifeMs: 2400,
    size: 9
  }).entities[0];
  assert.equal(allowedCurve.angularVelocity, -1.4);

  const action = primitiveAction(ATTACK_PRIMITIVE.HOMING, {
    speed: 170,
    turnRate: -2,
    homingMs: 900,
    lifeMs: 2400,
    size: 11
  });
  const pattern = definePattern({
    id: 'negative-domain', telegraphMs: 550, recoverMs: 700, threatCost: 1, actions: [action]
  });
  const profile = attackProfile({ id: 'negative-domain-profile', initialCooldownMs: 0, patterns: [pattern] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile, logger: { warn() {} } });
  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);
  assert.equal(source.attackState.disabledReason, 'invalid-profile');
  assert.equal(director.nextEntityId, 1);
  assert.deepEqual(frame.projectiles, []);
});

test('radial gap supports one authored projectile by reserving a separate gap slot', () => {
  const params = { count: 1, gapRadians: 0.8, speed: 230, lifeMs: 2400, size: 8 };
  const direct = spawnFixture(ATTACK_PRIMITIVE.RADIAL, params).entities;
  assert.equal(direct.length, 1);
  cancelHostileSpawnReservation(direct);

  const action = primitiveAction(ATTACK_PRIMITIVE.RADIAL, params);
  const pattern = definePattern({
    id: 'single-gap', telegraphMs: 550, recoverMs: 700, threatCost: 1, actions: [action]
  });
  const profile = attackProfile({ id: 'single-gap-profile', initialCooldownMs: 0, patterns: [pattern] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile, logger: { warn() {} } });
  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);

  assert.equal(source.attackState.disabledReason, null);
  assert.deepEqual(source.attackState.firedActionIndexes, [0]);
  assert.equal(director.nextEntityId, 2);
  assert.equal(frame.projectiles.length, 1);
});

function assertFiniteGeometry(value) {
  if (typeof value === 'number') {
    assert.equal(Number.isFinite(value), true, `${value} should be finite`);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) assertFiniteGeometry(item);
    return;
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) assertFiniteGeometry(item);
  }
}

test('beam snapshots a fixed line hitbox for exactly its active lifetime', () => {
  const { entities } = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    length: 900,
    width: 18,
    activeMs: 420,
    targetRule: 'snapshot'
  });
  assert.equal(entities.length, 1);
  const beam = entities[0];
  assert.equal(beam.lifeMs, 420);
  assert.equal(beam.consumeOnHit, false);
  assert.equal(beam.hitCooldownMs, 420);
  assert.equal(beam.collisionShapes.length, 1);
  assert.equal(beam.collisionShapes[0].type, 'line');
  assert.equal(beam.collisionShapes[0].width, 18);
  const frozenLine = structuredClone(beam.collisionShapes[0]);

  updateHostileAttackEntity(beam, 419, { x: 799, y: 599, width: 1, height: 1 });
  assert.equal(beam.lifeMs, 1);
  assert.equal(beam.collides, true);
  assert.deepEqual(beam.collisionShapes[0], frozenLine);

  updateHostileAttackEntity(beam, 1, { x: 799, y: 599, width: 1, height: 1 });
  assert.equal(beam.lifeMs, 0);
  assert.equal(beam.expired, true);
  assert.equal(beam.expiredReason, 'life-ended');
  assert.equal(beam.collides, false);
});

test('beam safe lanes, cross lines, and target entity snapshots stay bounded', () => {
  const laneBeam = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 3,
    safeLane: 99,
    length: 900,
    width: 12,
    activeMs: 300
  }).entities;
  assert.equal(laneBeam.length, 3);
  assert.deepEqual(laneBeam.map((entity) => entity.laneIndex), [0, 1, 2]);
  assert.ok(laneBeam.every((entity) => entity.laneTotal === 4));
  assert.ok(laneBeam.every((entity) => entity.collisionShapes.length === 1));

  const target = { id: 'beam-target', x: 300, y: 120, width: 40, height: 20, health: 10 };
  const crossBeam = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    cross: true,
    targetEntityId: target.id,
    length: 600,
    width: 10,
    activeMs: 250
  }, { frame: { projectiles: [], sources: [target] } }).entities;
  assert.equal(crossBeam.length, 2);
  assert.ok(crossBeam.every((entity) => entity.targetSnapshot.x === 320 && entity.targetSnapshot.y === 130));
  const [first, second] = crossBeam.map((entity) => entity.collisionShapes[0]);
  const firstAngle = Math.atan2(first.y2 - first.y1, first.x2 - first.x1);
  const secondAngle = Math.atan2(second.y2 - second.y1, second.x2 - second.x1);
  assertClose(Math.abs(angleDelta(firstAngle, secondAngle)), Math.PI / 2, 1e-9);
});

test('ordered zones expose only the current pulse and remain stable across delta partitions', () => {
  const params = {
    shape: 'circle',
    radius: 52,
    activeMs: 1200,
    pulseMs: 300,
    pulseActiveMs: 80,
    order: 2,
    beat: 'downbeat'
  };
  const oneFrame = spawnFixture(ATTACK_PRIMITIVE.ZONE, params).entities[0];
  const partitioned = spawnFixture(ATTACK_PRIMITIVE.ZONE, params).entities[0];
  assert.equal(oneFrame.lifeMs, 1200);
  assert.equal(oneFrame.nextPulseMs, 900);
  assert.equal(oneFrame.beat, 'downbeat');
  assert.equal(oneFrame.collides, false);
  assert.deepEqual(oneFrame.collisionShapes, []);

  updateHostileAttackEntity(oneFrame, 980, { x: 0, y: 0, width: 1, height: 1 });
  for (const deltaMs of [113, 207, 360, 300]) {
    updateHostileAttackEntity(partitioned, deltaMs, { x: 0, y: 0, width: 1, height: 1 });
  }
  assert.equal(oneFrame.ageMs, 980);
  assert.equal(oneFrame.pulseCount, 1);
  assert.equal(oneFrame.nextPulseMs, 1200);
  assert.equal(oneFrame.collides, false);
  assert.deepEqual({
    ageMs: partitioned.ageMs,
    lifeMs: partitioned.lifeMs,
    pulseCount: partitioned.pulseCount,
    nextPulseMs: partitioned.nextPulseMs,
    collides: partitioned.collides,
    collisionShapes: partitioned.collisionShapes
  }, {
    ageMs: oneFrame.ageMs,
    lifeMs: oneFrame.lifeMs,
    pulseCount: oneFrame.pulseCount,
    nextPulseMs: oneFrame.nextPulseMs,
    collides: oneFrame.collides,
    collisionShapes: oneFrame.collisionShapes
  });

  const atPulse = spawnFixture(ATTACK_PRIMITIVE.ZONE, params).entities[0];
  updateHostileAttackEntity(atPulse, 900, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(atPulse.pulseCount, 1);
  assert.equal(atPulse.collides, true);
  assert.equal(atPulse.collisionShapes.length, 1);
  assert.deepEqual(atPulse.collisionShapes[0], { type: 'circle', x: 110, y: 210, radius: 52 });
  atPulse.damageExhausted = true;
  updateHostileAttackEntity(atPulse, 0, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(atPulse.collides, false);
  assert.deepEqual(atPulse.collisionShapes, []);
});

test('zone collision variants are finite and expose at most eight current shapes', () => {
  const cases = [
    ['ring', { radius: 60, width: 12 }],
    ['line', { length: 500, width: 20 }],
    ['petals', { radius: 30, petals: 8, petalDistance: 45 }],
    ['half_field', { direction: 'right' }],
    ['lane_complement', { direction: 'horizontal', safeGap: 80, gapCenter: 300 }],
    ['sector_complement', { radius: 120, safeGap: 60, angle: 0 }],
    ['shrinking_ring', { radius: 120, endRadius: 20, width: 14 }]
  ];
  for (const [shape, extra] of cases) {
    const zone = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
      shape,
      radius: 50,
      activeMs: 1000,
      pulseMs: 250,
      pulseActiveMs: 250,
      ...extra
    }).entities[0];
    assert.equal(zone.collides, false, shape);
    assert.deepEqual(zone.collisionShapes, [], shape);
    updateHostileAttackEntity(zone, 250, { x: 0, y: 0, width: 1, height: 1 });
    assert.ok(zone.collisionShapes.length >= 1 && zone.collisionShapes.length <= 8, shape);
    assertFiniteGeometry(zone.collisionShapes);
    updateHostileAttackEntity(zone, 500, { x: 0, y: 0, width: 1, height: 1 });
    assert.ok(zone.collisionShapes.length >= 1 && zone.collisionShapes.length <= 8, shape);
    assertFiniteGeometry(zone.collisionShapes);
  }
});

test('charge follows its frozen path, moves its source, and samples a bounded tagged trail', () => {
  const params = {
    speed: 420,
    durationMs: 520,
    width: 28,
    targetRule: 'snapshot',
    trailEveryMs: 160,
    tag: 'charge-path',
    movesSource: true
  };
  const one = spawnFixture(ATTACK_PRIMITIVE.CHARGE, params);
  const many = spawnFixture(ATTACK_PRIMITIVE.CHARGE, params);
  const oneCharge = one.entities[0];
  const manyCharge = many.entities[0];
  assert.equal(oneCharge.lifeMs, 520);
  assert.equal(oneCharge.width, 28);
  assert.equal(oneCharge.height, 28);
  assert.equal(oneCharge.consumeOnHit, false);
  assert.equal(oneCharge.hitCooldownMs, 520);
  assert.equal(oneCharge.movesSource, true);
  const source = { ...one.source };

  updateHostileAttackEntity(oneCharge, 520, { x: 999, y: 999, width: 1, height: 1 }, [source]);
  for (const deltaMs of [80, 80, 160, 200]) {
    updateHostileAttackEntity(manyCharge, deltaMs, { x: -999, y: -999, width: 1, height: 1 }, [many.source]);
  }
  assertClose(oneCharge.x, manyCharge.x, 1e-9);
  assertClose(oneCharge.y, manyCharge.y, 1e-9);
  assert.deepEqual(oneCharge.trail, manyCharge.trail);
  assert.equal(oneCharge.trail.length, 3);
  assert.ok(oneCharge.trail.every((point) => point.tag === 'charge-path'));
  assert.ok(oneCharge.trail.length <= 12);
  assert.equal(oneCharge.expired, true);
  assert.equal(source.x + source.w / 2, oneCharge.x + oneCharge.width / 2);
  assert.equal(source.y + source.h / 2, oneCharge.y + oneCharge.height / 2);
});

test('attachments keep a single host, bounded tag lifecycle, and expire when destroyed', () => {
  const dead = { id: 'dead', x: 105, y: 205, width: 10, height: 10, health: 0 };
  const removed = { id: 'removed', x: 106, y: 206, width: 10, height: 10, health: 10, removed: true };
  const ally = { id: 'ally', x: 130, y: 230, width: 20, height: 20, health: 10 };
  const other = { id: 'other', x: 400, y: 400, width: 20, height: 20, health: 10 };
  const fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'spore',
    health: 20,
    armMs: 500,
    activeMs: 2600,
    radius: 44,
    tag: 'mine-a'
  }, { frame: { projectiles: [], sources: [dead, removed, other, ally] }, state: { liveTags: [] } });
  const attachment = fixture.entities[0];
  assert.equal(attachment.remainingHealth, 20);
  assert.equal(attachment.hostId, ally.id);
  assert.equal(attachment.tag, 'mine-a');
  assert.equal(attachment.lifeMs, 2600);
  assert.equal(attachment.armMs, 500);
  assert.equal(attachment.radius, 44);
  assert.equal(attachment.consumeOnHit, false);
  assert.equal(attachment.collides, false);
  assert.deepEqual(fixture.state.liveTags, ['mine-a']);
  const fixedHostId = attachment.hostId;

  updateHostileAttackEntity(attachment, 600, { x: 0, y: 0, width: 1, height: 1 }, [
    { id: 'new-nearest', x: 110, y: 210, width: 1, height: 1, health: 10 }
  ]);
  assert.equal(attachment.hostId, fixedHostId);
  assert.equal(attachment.armMs, 0);
  attachment.remainingHealth = 0;
  updateHostileAttackEntity(attachment, 0, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(attachment.expired, true);
  assert.equal(attachment.expiredReason, 'attachment-destroyed');
  assert.equal(attachment.collides, false);
});

test('live attachment tags permit actions, disappear on removal, cap at eight, and clear on finish', () => {
  const attachmentAction = primitiveAction(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'mine', health: 20, armMs: 0, activeMs: 2600, radius: 44, tag: 'anchor'
  }, { damageShare: 0 });
  const dependentAction = primitiveAction(ATTACK_PRIMITIVE.AIMED, {
    speed: 300, lifeMs: 1800, size: 8, requiresAliveTag: 'anchor'
  }, { atMs: 300 });
  const pattern = definePattern({
    id: 'live-tag', telegraphMs: 550, recoverMs: 700, threatCost: 1,
    actions: [attachmentAction, dependentAction]
  });
  const profile = attackProfile({ id: 'live-tag-profile', initialCooldownMs: 0, patterns: [pattern] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);
  assert.equal(frame.projectiles.length, 1);
  assert.deepEqual(source.attackState.liveTags, ['anchor']);
  assert.deepEqual(source.attackState.firedActionIndexes, [0]);

  director.onEntityRemoved(frame.projectiles[0]);
  frame.deltaMs = 300;
  director.update(frame);
  assert.equal(frame.projectiles.length, 1);
  assert.deepEqual(source.attackState.firedActionIndexes, [0, 1]);
  assert.equal(source.attackState.phase, 'recover');

  const immediateSource = sourceFor(profile, { id: 'immediate-source' });
  const immediateFrame = frameFor(immediateSource, { deltaMs: 0 });
  const immediatePattern = definePattern({
    id: 'immediate-live-tag', telegraphMs: 550, recoverMs: 700, threatCost: 1,
    actions: [attachmentAction, { ...dependentAction, atMs: 0 }]
  });
  const immediateProfile = attackProfile({ id: 'immediate-live-tag-profile', initialCooldownMs: 0, patterns: [immediatePattern] });
  immediateSource.attackProfileId = immediateProfile.id;
  const immediateDirector = new HostileAttackDirector({ profileLookup: () => immediateProfile });
  immediateDirector.update(immediateFrame);
  immediateFrame.deltaMs = 550;
  immediateDirector.update(immediateFrame);
  assert.equal(immediateFrame.projectiles.length, 2);

  const capState = { castId: 'tag-cap', targetSnapshot: { x: 110, y: 210 }, history: [], liveTags: [] };
  const capSource = { id: 'tag-source', x: 0, y: 0, w: 20, h: 20, damage: 20, attackState: capState };
  const capFrame = { sources: [capSource], projectiles: [] };
  for (let index = 0; index < 9; index += 1) {
    const entities = spawnHostileActionEntities({
      source: capSource,
      profile: { id: 'tag-profile' },
      pattern: { id: 'tag-pattern', threatCost: 1, fullScreen: false },
      action: primitiveAction(ATTACK_PRIMITIVE.ATTACHMENT, {
        attachmentKind: 'mine', health: 1, armMs: 0, activeMs: 1000, radius: 10, tag: `tag-${index}`
      }, { damageShare: 0 }),
      actionIndex: index,
      state: capState,
      frame: capFrame,
      allocateEntityId: () => index + 1
    });
    capFrame.projectiles.push(...entities);
  }
  assert.deepEqual(capState.liveTags, Array.from({ length: 8 }, (_, index) => `tag-${index}`));
  assert.deepEqual(Object.keys(capState).sort(), ['castId', 'history', 'liveTags', 'targetSnapshot'].sort());
  director.finishCast(source, source.attackState, profile, pattern);
  assert.deepEqual(source.attackState.liveTags, []);
});

function createTagDependencyEncounter() {
  const projectiles = [];
  const spawnIntoEncounter = (primitive, params, state = {}) => {
    const fixture = spawnFixture(primitive, params, {
      state,
      frame: { projectiles, sources: [] }
    });
    projectiles.push(...fixture.entities);
    assert.equal(commitHostileSpawnReservation(fixture.entities), true);
    return fixture.entities[0];
  };

  return { projectiles, spawnIntoEncounter };
}

test('tag removal keeps dependents until the last same-cast live provider is removed', () => {
  const { projectiles, spawnIntoEncounter } = createTagDependencyEncounter();
  const firstAnchor = spawnIntoEncounter(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 1000, radius: 10,
    tag: 'shared-anchor'
  });
  const secondAnchor = spawnIntoEncounter(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 1000, radius: 10,
    tag: 'shared-anchor'
  });
  const dependentBeam = spawnIntoEncounter(ATTACK_PRIMITIVE.BEAM, {
    width: 12, activeMs: 1000, requiresAliveTag: 'shared-anchor'
  }, { liveTags: ['shared-anchor'] });
  const dependentShot = spawnIntoEncounter(ATTACK_PRIMITIVE.AIMED, {
    speed: 300, lifeMs: 1000, size: 8, requiresAliveTag: 'shared-anchor'
  }, { liveTags: ['shared-anchor'] });
  const foreignDependent = spawnIntoEncounter(ATTACK_PRIMITIVE.BEAM, {
    width: 12, activeMs: 1000, requiresAliveTag: 'shared-anchor'
  }, { liveTags: ['shared-anchor'] });
  foreignDependent.castId = 'foreign-cast';
  const independent = spawnIntoEncounter(ATTACK_PRIMITIVE.AIMED, {
    speed: 300, lifeMs: 1000, size: 8
  });
  const director = new HostileAttackDirector({ profileLookup: () => null, logger: { warn() {} } });
  const projectileCount = projectiles.length;

  director.onEntityRemoved(firstAnchor);

  assert.equal(projectiles.length, projectileCount);
  assert.equal(firstAnchor.removed, true);
  for (const dependent of [dependentBeam, dependentShot]) {
    assert.notEqual(dependent.expired, true);
    assert.equal(dependent.collides, true);
  }
  assert.notDeepEqual(dependentBeam.collisionShapes, []);

  director.onEntityRemoved(secondAnchor);

  assert.equal(projectiles.length, projectileCount);
  assert.equal(secondAnchor.removed, true);
  for (const dependent of [dependentBeam, dependentShot]) {
    assert.equal(dependent.expired, true);
    assert.equal(dependent.expiredReason, 'required-alive-tag-missing');
    assert.equal(dependent.collides, false);
    assert.deepEqual(dependent.collisionShapes, []);
  }
  assert.notEqual(foreignDependent.expired, true);
  assert.equal(foreignDependent.collides, true);
  assert.notEqual(independent.expired, true);
  assert.equal(independent.collides, true);

  director.onEntityRemoved(secondAnchor);
  assert.equal(projectiles.length, projectileCount);
});

test('expired, removed, zero-health, and foreign-cast providers cannot rescue a dependency', () => {
  const invalidProviders = [
    ['expired', (provider) => { provider.expired = true; }],
    ['removed', (provider) => { provider.removed = true; }],
    ['zero-health', (provider) => { provider.remainingHealth = 0; }],
    ['foreign-cast', (provider) => { provider.castId = 'foreign-cast'; }]
  ];

  for (const [caseName, invalidateProvider] of invalidProviders) {
    const { spawnIntoEncounter } = createTagDependencyEncounter();
    const removedAnchor = spawnIntoEncounter(ATTACK_PRIMITIVE.ATTACHMENT, {
      attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 1000, radius: 10,
      tag: 'shared-anchor'
    });
    const invalidProvider = spawnIntoEncounter(ATTACK_PRIMITIVE.ATTACHMENT, {
      attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 1000, radius: 10,
      tag: 'shared-anchor'
    });
    const dependent = spawnIntoEncounter(ATTACK_PRIMITIVE.BEAM, {
      width: 12, activeMs: 1000, requiresAliveTag: 'shared-anchor'
    }, { liveTags: ['shared-anchor'] });
    invalidateProvider(invalidProvider);

    new HostileAttackDirector().onEntityRemoved(removedAnchor);

    assert.equal(dependent.expired, true, caseName);
    assert.equal(dependent.collides, false, caseName);
    assert.deepEqual(dependent.collisionShapes, [], caseName);
  }
});

test('tag removal fail-closes only dependents requiring the tag that lost its last provider', () => {
  const { projectiles, spawnIntoEncounter } = createTagDependencyEncounter();
  const firstAnchor = spawnIntoEncounter(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 1000, radius: 10,
    tag: 'first-anchor'
  });
  const secondAnchor = spawnIntoEncounter(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 1000, radius: 10,
    tag: 'second-anchor'
  });
  const firstDependent = spawnIntoEncounter(ATTACK_PRIMITIVE.BEAM, {
    width: 12, activeMs: 1000, requiresAliveTag: 'first-anchor'
  }, { liveTags: ['first-anchor', 'second-anchor'] });
  const secondDependent = spawnIntoEncounter(ATTACK_PRIMITIVE.BEAM, {
    width: 12, activeMs: 1000, requiresAliveTag: 'second-anchor'
  }, { liveTags: ['first-anchor', 'second-anchor'] });
  const director = new HostileAttackDirector();
  const projectileCount = projectiles.length;

  director.onEntityRemoved(firstAnchor);

  assert.equal(firstDependent.expired, true);
  assert.notEqual(secondDependent.expired, true);
  assert.equal(secondDependent.collides, true);

  director.onEntityRemoved(secondAnchor);

  assert.equal(secondDependent.expired, true);
  assert.equal(secondDependent.collides, false);
  assert.deepEqual(secondDependent.collisionShapes, []);
  assert.equal(projectiles.length, projectileCount);
});

test('a tagged dependent attachment cannot satisfy its own alive-tag requirement', () => {
  const { spawnIntoEncounter } = createTagDependencyEncounter();
  const anchor = spawnIntoEncounter(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 1000, radius: 10,
    tag: 'shared-anchor'
  });
  const selfTaggedDependent = spawnIntoEncounter(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 1000, radius: 10,
    tag: 'shared-anchor', requiresAliveTag: 'shared-anchor'
  }, { liveTags: ['shared-anchor'] });

  new HostileAttackDirector().onEntityRemoved(anchor);

  assert.equal(selfTaggedDependent.expired, true);
  assert.equal(selfTaggedDependent.collides, false);
  assert.deepEqual(selfTaggedDependent.collisionShapes, []);
});

test('tag removal fail-closes a three-level dependency chain in the same frame', () => {
  const { spawnIntoEncounter } = createTagDependencyEncounter();
  const root = spawnIntoEncounter(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 1000, radius: 10,
    tag: 'root-anchor'
  });
  const middle = spawnIntoEncounter(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 1000, radius: 10,
    tag: 'middle-anchor', requiresAliveTag: 'root-anchor'
  }, { liveTags: ['root-anchor', 'middle-anchor'] });
  const leaf = spawnIntoEncounter(ATTACK_PRIMITIVE.BEAM, {
    width: 12, activeMs: 1000, requiresAliveTag: 'middle-anchor'
  }, { liveTags: ['root-anchor', 'middle-anchor'] });

  assert.equal(leaf.collides, true);

  new HostileAttackDirector().onEntityRemoved(root);

  for (const dependent of [middle, leaf]) {
    assert.equal(dependent.expired, true);
    assert.equal(dependent.expiredReason, 'required-alive-tag-missing');
    assert.equal(dependent.collides, false);
    assert.deepEqual(dependent.collisionShapes, []);
  }
});

test('moving walls always expose the exact two rectangles around a safe gap', () => {
  const fixture = spawnFixture(ATTACK_PRIMITIVE.WALL, {
    direction: 'left',
    speed: 95,
    thickness: 28,
    gapSize: 72,
    activeMs: 5200
  });
  const wall = fixture.entities[0];
  assert.equal(wall.lifeMs, 5200);
  assert.equal(wall.fullScreen, true);
  assert.equal(wall.gapSize, 72);
  assert.equal(wall.collisionShapes.length, 2);
  assert.deepEqual(wall.collisionShapes, [
    { type: 'rect', x: 800, y: 0, width: 28, height: 174 },
    { type: 'rect', x: 800, y: 246, width: 28, height: 354 }
  ]);
  updateHostileAttackEntity(wall, 1000, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(wall.x, 705);
  assert.deepEqual(wall.collisionShapes, [
    { type: 'rect', x: 705, y: 0, width: 28, height: 174 },
    { type: 'rect', x: 705, y: 246, width: 28, height: 354 }
  ]);
  updateHostileAttackEntity(wall, 4200, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(wall.lifeMs, 0);
  assert.equal(wall.expired, true);
  assert.equal(wall.collides, false);
});

test('wall count, inverted gaps, source attachment, and hostile geometry sanitization stay bounded', () => {
  const previous = spawnFixture(ATTACK_PRIMITIVE.WALL, {
    direction: 'left', speed: 0, thickness: 20, gapSize: 80, gapCenter: 100, activeMs: 1000
  }).entities[0];
  const fixture = spawnFixture(ATTACK_PRIMITIVE.WALL, {
    count: 2,
    direction: 'left',
    speed: 0,
    thickness: 28,
    gapSize: 80,
    gapCenter: 200,
    activeMs: 1000,
    invertPreviousGap: true,
    attachedToSource: true
  }, { frame: { projectiles: [previous], sources: [] } });
  assert.equal(fixture.entities.length, 2);
  assert.ok(fixture.entities.every((wall) => wall.direction === 'left'));
  assert.ok(fixture.entities.every((wall) => wall.gapSize === 80));
  assert.ok(fixture.entities.every((wall) => wall.gapCenter === 500));
  assert.ok(fixture.entities.every((wall) => wall.collisionShapes.length === 2));
  assertFiniteGeometry(fixture.entities);

  fixture.source.x = 300;
  fixture.source.y = 200;
  updateHostileAttackEntity(
    fixture.entities[0],
    16,
    { x: 0, y: 0, width: 1, height: 1 },
    [fixture.source]
  );
  assert.equal(fixture.entities[0].x, 306);

  for (const primitive of [
    ATTACK_PRIMITIVE.BEAM,
    ATTACK_PRIMITIVE.ZONE,
    ATTACK_PRIMITIVE.CHARGE,
    ATTACK_PRIMITIVE.ATTACHMENT,
    ATTACK_PRIMITIVE.WALL
  ]) {
    const entity = spawnFixture(primitive, {}).entities[0];
    assert.equal(Number.isFinite(entity.lifeMs), true, primitive);
    assert.ok(entity.collisionShapes.length <= 8, primitive);
    assertFiniteGeometry(entity.collisionShapes);
    entity.x = Number.NaN;
    updateHostileAttackEntity(entity, 16, { x: 0, y: 0, width: 1, height: 1 });
    assert.equal(entity.expired, true, primitive);
    assert.equal(entity.collides, false, primitive);
  }
});

test('runtime-corrupted spatial domains expire safely without invalid geometry', () => {
  const cases = [
    [ATTACK_PRIMITIVE.BEAM, { beamWidth: -1 }],
    [ATTACK_PRIMITIVE.ZONE, { pulseMs: 0 }],
    [ATTACK_PRIMITIVE.CHARGE, { trailEveryMs: -1 }],
    [ATTACK_PRIMITIVE.ATTACHMENT, { radius: -1 }],
    [ATTACK_PRIMITIVE.WALL, { gapSize: -1 }]
  ];
  for (const [primitive, corruption] of cases) {
    const entity = spawnFixture(primitive, {}).entities[0];
    Object.assign(entity, corruption);

    updateHostileAttackEntity(entity, 1000, { x: 0, y: 0, width: 1, height: 1 });

    assert.equal(entity.expired, true, primitive);
    assert.equal(entity.expiredReason, 'invalid-motion', primitive);
    assert.equal(entity.collides, false, primitive);
    assert.deepEqual(entity.collisionShapes, [], primitive);
    assert.ok([entity.x, entity.y, entity.vx, entity.vy, entity.lifeMs, entity.ageMs].every(Number.isFinite));
  }
});

test('history-ordered zones stagger their first pulse and zero-width pulses never collide', () => {
  const history = [{ x: 20, y: 30 }, { x: 40, y: 50 }, { x: 60, y: 70 }];
  const zones = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    shape: 'circle',
    radius: 20,
    activeMs: 1200,
    pulseMs: 300,
    pulseActiveMs: 0,
    orderFromHistory: true,
    beat: 4
  }, { state: { history } }).entities;

  assert.equal(zones.length, 3);
  assert.deepEqual(zones.map((zone) => zone.nextPulseMs), [300, 600, 900]);
  assert.deepEqual(zones.map((zone) => zone.targetSnapshot), history);
  assert.ok(zones.every((zone) => zone.beat === 4 && zone.collides === false));
  updateHostileAttackEntity(zones[2], 900, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(zones[2].pulseCount, 1);
  assert.equal(zones[2].collides, false);
  assert.deepEqual(zones[2].collisionShapes, []);
});

test('history-ordered dependents bind same-cast tag providers by entity ID instead of coordinates', () => {
  const history = [{ x: 40, y: 50 }, { x: 40, y: 50 }, { x: 80, y: 90 }];
  const state = {
    castId: 'direct-cast', targetSnapshot: { x: 110, y: 210 }, history, liveTags: []
  };
  const projectiles = [];
  const mines = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 2800, radius: 14,
    targetRule: 'history_three_stops', spawnAtEachHistoryPoint: true, tag: 'history-provider'
  }, { state, frame: { projectiles } }).entities;
  projectiles.push(...mines);
  assert.equal(commitHostileSpawnReservation(mines), true);

  const zones = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    shape: 'circle', radius: 42, activeMs: 1200, pulseMs: 400,
    orderFromHistory: true, requiresAliveTag: 'history-provider',
    targetRule: 'history_three_stops'
  }, { state, frame: { projectiles } }).entities;
  projectiles.push(...zones);
  assert.equal(commitHostileSpawnReservation(zones), true);

  assert.deepEqual(zones.map((zone) => zone.targetEntityId), mines.map((mine) => mine.attackEntityId));
  const director = new HostileAttackDirector({ profileLookup: () => null, logger: { warn() {} } });
  director.onEntityRemoved(mines[1]);

  assert.deepEqual(zones.map((zone) => zone.expired === true), [false, true, false]);
  assert.equal(zones[1].expiredReason, 'required-alive-tag-missing');
});

test('history-ordered provider IDs survive first, middle, or last removal and projectile reordering', () => {
  for (const removedIndex of [0, 1, 2]) {
    const history = [{ x: 40, y: 50 }, { x: 40, y: 50 }, { x: 80, y: 90 }];
    const state = {
      castId: `direct-cast-${removedIndex}`, targetSnapshot: { x: 110, y: 210 }, history, liveTags: []
    };
    const projectiles = [];
    const source = { id: 'delayed-source', x: 700, y: 260, w: 40, h: 40, damage: 100 };
    const profile = { id: 'delayed-profile' };
    const pattern = { id: 'delayed-pattern', threatCost: 1, fullScreen: false };
    const frame = { projectiles };
    let nextEntityId = 1;
    const spawn = (action) => spawnHostileActionEntities({
      source, profile, pattern, action, actionIndex: 0, state, frame,
      allocateEntityId: () => `${removedIndex}-${nextEntityId++}`
    });
    const mines = spawn(primitiveAction(ATTACK_PRIMITIVE.ATTACHMENT, {
      attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 2800, radius: 14,
      targetRule: 'history_three_stops', spawnAtEachHistoryPoint: true, tag: 'delayed-provider'
    }));
    projectiles.push(...mines);
    assert.equal(commitHostileSpawnReservation(mines), true);

    mines[removedIndex].remainingHealth = 0;
    mines[removedIndex].removed = true;
    projectiles.splice(projectiles.indexOf(mines[removedIndex]), 1);
    projectiles.reverse();
    const zones = spawn(primitiveAction(ATTACK_PRIMITIVE.ZONE, {
      shape: 'circle', radius: 42, activeMs: 1200, pulseMs: 400,
      orderFromHistory: true, requiresAliveTag: 'delayed-provider',
      targetRule: 'history_three_stops'
    }));
    projectiles.push(...zones);
    assert.equal(commitHostileSpawnReservation(zones), true);

    assert.deepEqual(zones.map((zone) => zone.targetEntityId), mines.map((mine) => mine.attackEntityId));
    for (const zone of zones) {
      updateHostileAttackEntity(zone, 0, { x: 0, y: 0, width: 1, height: 1 }, [], { projectiles });
    }
    assert.deepEqual(zones.map((zone) => zone.expired === true), [0, 1, 2].map((index) => index === removedIndex));

    if (removedIndex === 1) {
      delete zones[0].targetEntityId;
      updateHostileAttackEntity(zones[0], 0, { x: 0, y: 0, width: 1, height: 1 }, [], { projectiles });
      assert.equal(zones[0].expired, true);
      assert.equal(zones[0].expiredReason, 'required-alive-tag-missing');
    }
  }
});

test('chapter 6 caps all source histories at the last eight of twenty player samples', () => {
  const profileIds = ['memory_fry', 'recall_scribe', 'archive_maw', 'mnemosyne'];
  const sources = profileIds.map((profileId) => {
    const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES[profileId];
    const source = sourceFor(profile, { attackProfileId: profileId });
    source.attackState = lockedAttackState(999999);
    return source;
  });
  const frame = frameFor(sources[0], { deltaMs: 250, sources });
  const director = new HostileAttackDirector();
  const samples = [];

  for (let index = 0; index < 20; index += 1) {
    const sample = { x: index * 11, y: index * 7, w: 20, h: 20 };
    samples.push({ ...sample });
    frame.player = sample;
    director.update(frame);
    assert.deepEqual(sample, samples[index]);
  }

  const expected = Array.from({ length: 8 }, (_, offset) => ({
    x: (offset + 12) * 11 + 10,
    y: (offset + 12) * 7 + 10
  }));
  for (const source of sources) {
    assert.equal(source.attackState.history.length, 8, source.attackProfileId);
    assert.deepEqual(source.attackState.history, expected, source.attackProfileId);
    assert.ok(source.attackState.history.every(Object.isFrozen), source.attackProfileId);
  }
});

test('chapter 6 history routing has deterministic zero, one, and two point fallbacks', () => {
  for (const history of [[], [{ x: 20, y: 30 }], [{ x: 20, y: 30 }, { x: 50, y: 60 }]]) {
    const expected = history.length > 0 ? history : [{ x: 110, y: 210 }];
    const mines = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
      attachmentKind: 'mine', health: 10, armMs: 0, activeMs: 1000, radius: 12,
      spawnAtEachHistoryPoint: true
    }, { state: { history } }).entities;
    const zones = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
      shape: 'circle', radius: 20, activeMs: 1200, pulseMs: 400,
      orderFromHistory: true
    }, { state: { history } }).entities;

    assert.deepEqual(mines.map((entity) => entity.targetSnapshot), expected);
    assert.deepEqual(zones.map((entity) => entity.targetSnapshot), expected);
    assert.deepEqual(zones.map((entity) => entity.order), expected.map((_, index) => index));
  }
});

test('chapter 6 archive route skips only the destroyed middle mine pulse and releases capacity', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.archive_maw;
  const source = sourceFor(profile, { attackProfileId: profile.id });
  source.attackState = lockedAttackState(0);
  source.attackState.history = [{ x: 40, y: 50 }, { x: 40, y: 50 }, { x: 80, y: 90 }];
  source.attackState.historySampleMs = 250;
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector();

  director.update(frame);
  frame.deltaMs = 740;
  director.update(frame);
  const mines = frame.projectiles.filter((entity) => entity.attachmentKind === 'mine');
  assert.equal(mines.length, 3);
  mines[1].remainingHealth = 0;
  director.onEntityRemoved(mines[1]);
  updateProjectiles(frame.projectiles, 0, frame.player, {
    onExpire: (entity) => director.onEntityRemoved(entity)
  });
  frame.deltaMs = 450;
  director.update(frame);
  const zones = frame.projectiles.filter((entity) => entity.primitive === ATTACK_PRIMITIVE.ZONE);

  assert.deepEqual(zones.map((zone) => zone.targetEntityId), mines.map((mine) => mine.attackEntityId));
  assert.deepEqual(zones.map((zone) => zone.nextPulseMs), [400, 800, 1200]);
  assert.deepEqual(zones.map((zone) => zone.order), [0, 1, 2]);
  assertClose(zones.reduce((sum, zone) => sum + zone.damagePerHit * zone.remainingHits, 0), 15);

  updateProjectiles(frame.projectiles, 0, frame.player, {
    onExpire: (entity) => director.onEntityRemoved(entity)
  });
  assert.deepEqual(zones.map((zone) => zone.expired === true), [false, true, false]);
  assertClose(zones.filter((zone) => !zone.expired).reduce(
    (sum, zone) => sum + zone.damagePerHit * zone.remainingHits,
    0
  ), 10);

  assert.equal(frame.projectiles.length, 4);
  assert.deepEqual(frame.projectiles.filter((entity) => entity.primitive === ATTACK_PRIMITIVE.ZONE)
    .map((zone) => zone.order), [0, 2]);

  const fill = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 156, safeLane: 0, length: 900, width: 18, activeMs: 420
  });
  const refill = spawnCapacityAction(frame, fill, () => 'archive-refill');
  assert.equal(refill.length, 156);
  assert.equal(cancelHostileSpawnReservation(refill), true);

  const onExpire = (entity) => director.onEntityRemoved(entity);
  updateProjectiles(frame.projectiles, 400, frame.player, { onExpire });
  assert.deepEqual([zones[0].pulseCount, zones[2].pulseCount], [1, 0]);
  updateProjectiles(frame.projectiles, 400, frame.player, { onExpire });
  assert.deepEqual([zones[0].pulseCount, zones[2].pulseCount], [2, 0]);
  updateProjectiles(frame.projectiles, 400, frame.player, { onExpire });
  assert.deepEqual([zones[0].pulseCount, zones[2].pulseCount], [3, 1]);
});

test('chapter 7 hurt signal casts once and splits at 520ms into two independently owned children', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.binary_shard;
  const source = sourceFor(profile, {
    id: 'binary-shard-source', attackProfileId: profile.id, damage: 100
  });
  const cues = [];
  const frame = frameFor(source, {
    deltaMs: 600,
    onCue: (cue) => cues.push(cue)
  });
  const director = new HostileAttackDirector();

  director.recordSourceHit({ source, damage: 0.999 });
  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.castId, null);
  assert.equal(frame.projectiles.length, 0);

  director.recordSourceHit({ source, damage: 1 });
  frame.deltaMs = 0;
  director.update(frame);
  const castId = source.attackState.castId;
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(cues.filter((cue) => cue.stage === 'telegraph').length, 1);

  frame.deltaMs = 600;
  director.update(frame);
  assert.equal(source.attackState.phase, 'release');
  assert.deepEqual(source.attackState.firedActionIndexes, [0]);
  assert.equal(frame.projectiles.length, 1);
  const parent = frame.projectiles[0];
  assert.equal(parent.primitive, ATTACK_PRIMITIVE.SPLIT);
  assert.equal(parent.reservedChildSlots, 2);
  assert.equal(parent.damagePerHit, 10);

  const onExpire = (entity) => director.onEntityRemoved(entity);
  updateProjectiles(frame.projectiles, 519, frame.player, { onExpire, projectiles: frame.projectiles });
  assert.deepEqual(frame.projectiles, [parent]);
  frame.deltaMs = 519;
  director.update(frame);
  frame.deltaMs = 1;
  director.update(frame);
  updateProjectiles(frame.projectiles, 1, frame.player, { onExpire, projectiles: frame.projectiles });
  assert.equal(frame.projectiles.length, 2);
  const children = [...frame.projectiles];
  assert.deepEqual(children.map((child) => child.attackEntityId), [
    `${parent.attackEntityId}-child-0`, `${parent.attackEntityId}-child-1`
  ]);
  assert.ok(children.every((child) => child.sourceId === source.id && child.castId === castId));
  assert.ok(children.every((child) => child.damagePerHit === 10 && child.plannedEntityCount === 3));
  assert.notStrictEqual(children[0].params, children[1].params);
  assert.notStrictEqual(children[0].trail, children[1].trail);
  assert.notStrictEqual(children[0].collisionShapes, children[1].collisionShapes);
  const childIds = children.map((child) => child.attackEntityId);
  updateProjectiles(frame.projectiles, 0, frame.player, { onExpire, projectiles: frame.projectiles });
  assert.deepEqual(frame.projectiles.map((child) => child.attackEntityId), childIds);

  updateProjectiles(frame.projectiles, 100, frame.player, { onExpire, projectiles: frame.projectiles });
  const childCenters = frame.projectiles.map((child) => ({
    x: child.x + child.width / 2,
    y: child.y + child.height / 2
  }));
  assert.notDeepEqual(childCenters[0], childCenters[1]);
  frame.deltaMs = 0;
  director.update(frame);

  assert.equal(frame.projectiles.length, 4);
  const homing = frame.projectiles.find((entity) => entity.actionIndex === 1);
  const curve = frame.projectiles.find((entity) => entity.actionIndex === 2);
  assert.ok(homing);
  assert.ok(curve);
  assert.deepEqual(homing.sourceSnapshot, childCenters[0]);
  assert.deepEqual(curve.sourceSnapshot, childCenters[1]);
  assert.equal(homing.damagePerHit, 35);
  assert.equal(curve.damagePerHit, 35);
  assert.equal(source.attackState.phase, 'recover');

  frame.deltaMs = 1160;
  director.update(frame);
  assert.equal(source.attackSignals.lastDamage, 0);
  frame.deltaMs = 600;
  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(cues.filter((cue) => cue.stage === 'telegraph').length, 1);
});

test('chapter 7 parrying the binary parent before 520ms cancels children and returns reservations', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.binary_shard;
  const source = sourceFor(profile, {
    id: 'parried-binary-source', attackProfileId: profile.id, damage: 100
  });
  const frame = frameFor(source, { deltaMs: 600 });
  const director = new HostileAttackDirector();
  director.recordSourceHit({ source, damage: 1 });
  director.update(frame);
  frame.deltaMs = 600;
  director.update(frame);
  const parent = frame.projectiles[0];
  assert.equal(parent.reservedChildSlots, 2);
  assert.equal(director.budget.reserved, 2);

  const outcome = resolveProjectileParries({
    playerProjectiles: [{
      x: parent.x,
      y: parent.y,
      width: parent.width,
      height: parent.height,
      damage: 10,
      collides: true,
      parriesProjectiles: true,
      parryDamageBonus: 0.25,
      parryDamageCap: 0.75
    }],
    enemyProjectiles: frame.projectiles,
    onHostileRemoved: (entity) => director.onEntityRemoved(entity)
  });
  assert.equal(outcome.parriedCount, 1);
  assert.deepEqual(frame.projectiles, []);
  assert.equal(parent.reservedChildSlots, 0);
  assert.equal(parent.splitChildrenPending, 0);

  const refill = spawnCapacityAction(frame, primitiveAction(ATTACK_PRIMITIVE.SPREAD, {
    count: MAX_HOSTILE_ATTACK_ENTITIES, spread: 1, speed: 100, lifeMs: 1000, size: 8
  }), () => 'chapter-7-refill');
  assert.equal(refill.length, MAX_HOSTILE_ATTACK_ENTITIES);
  assert.equal(cancelHostileSpawnReservation(refill), true);

  updateProjectiles(frame.projectiles, 520, frame.player, { projectiles: frame.projectiles });
  assert.deepEqual(frame.projectiles, []);
  frame.deltaMs = 520;
  director.update(frame);
  assert.equal(source.attackState.phase, 'recover');
  frame.deltaMs = 1160;
  director.update(frame);
  director.reconcile(frame);
  assert.equal(director.budget.reserved, 0);
  assert.equal(director.budget.reservations.size, 0);
});

test('chapter 7 mirrored stars and cross axes reserve two entities and split their damage', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.fallen_star_twins;
  const pattern = profile.patterns.crossing_stars;
  const source = sourceFor(profile, { id: 'fallen-star-source', damage: 100 });
  const spawn = (actionIndex, projectiles = []) => spawnHostileActionEntities({
    source,
    profile,
    pattern,
    action: pattern.actions[actionIndex],
    actionIndex,
    state: { castId: `fallen-cast-${actionIndex}`, targetSnapshot: { x: 110, y: 210 }, history: [] },
    frame: { player: { x: 100, y: 200, width: 20, height: 20 }, sources: [source], projectiles },
    allocateEntityId: (() => {
      let id = 0;
      return () => ++id;
    })()
  });

  const mirrored = spawn(0);
  assert.equal(mirrored.length, 2);
  assert.deepEqual(mirrored.map((entity) => entity.angularVelocity), [0.82, -0.82]);
  assert.deepEqual(mirrored.map((entity) => entity.damagePerHit), [22.5, 22.5]);
  assert.ok(mirrored.every((entity) => entity.plannedEntityCount === 2));
  assert.equal(new Set(mirrored.map((entity) => entity.attackEntityId)).size, 2);
  assert.equal(cancelHostileSpawnReservation(mirrored), true);

  const cross = spawn(1);
  assert.equal(cross.length, 2);
  assert.deepEqual(cross.map((entity) => entity.crossIndex), [0, 1]);
  assert.ok(cross.every((entity) => Math.abs(entity.damagePerHit - 27.5) < 1e-9));
  assert.ok(cross.every((entity) => entity.plannedEntityCount === 2));
  const [firstLine, secondLine] = cross.map((entity) => entity.collisionShapes[0]);
  assertClose(
    Math.abs((firstLine.x2 - firstLine.x1) * (secondLine.x2 - secondLine.x1)
      + (firstLine.y2 - firstLine.y1) * (secondLine.y2 - secondLine.y1)),
    0,
    1e-6
  );
  assert.equal(cancelHostileSpawnReservation(cross), true);

  const live = Array.from({ length: MAX_HOSTILE_ATTACK_ENTITIES - 1 }, (_, index) => ({
    hostileAttack: true, attackEntityId: `chapter-7-live-${index}`, removed: false
  }));
  assert.equal(spawn(0, live), null);
  assert.equal(spawn(1, live), null);
});

test('spatial action damage stays inside one budget and expiration notifies once', () => {
  const fixtures = [
    spawnFixture(ATTACK_PRIMITIVE.BEAM, { lineCount: 3, activeMs: 420 }, { action: { maxHits: 2 } }),
    spawnFixture(ATTACK_PRIMITIVE.ZONE, { activeMs: 1200, pulseMs: 300 }),
    spawnFixture(ATTACK_PRIMITIVE.CHARGE, { speed: 420, durationMs: 520, width: 28 }),
    spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, { activeMs: 2600, health: 20, radius: 44 }),
    spawnFixture(ATTACK_PRIMITIVE.WALL, { count: 2, activeMs: 5200, gapSize: 72 })
  ];
  for (const fixture of fixtures) {
    const allocatedDamage = fixture.entities.reduce(
      (total, entity) => total + entity.damagePerHit * entity.remainingHits,
      0
    );
    assertClose(allocatedDamage, 100, 1e-9);
  }

  const projectiles = fixtures.flatMap((fixture) => fixture.entities);
  const spawned = [...projectiles];
  const expired = [];
  updateProjectiles(projectiles, 10000, { x: 0, y: 0, width: 1, height: 1 }, {
    onExpire: (entity, reason) => expired.push([entity.attackEntityId, reason])
  });
  updateProjectiles(projectiles, 10000, { x: 0, y: 0, width: 1, height: 1 }, {
    onExpire: (entity, reason) => expired.push([entity.attackEntityId, reason])
  });

  assert.deepEqual(projectiles, []);
  assert.equal(expired.length, 8);
  assert.ok(spawned.every((entity) => entity.expireNotified === true));
  assert.ok(expired.every(([, reason]) => reason === 'life-ended'));
});

test('task 5 zones wait one cadence before their first pulse across frame partitions', () => {
  const params = {
    shape: 'circle', radius: 30, activeMs: 1200, pulseMs: 300, pulseActiveMs: 80, order: 0
  };
  const single = spawnFixture(ATTACK_PRIMITIVE.ZONE, params).entities[0];
  const partitioned = spawnFixture(ATTACK_PRIMITIVE.ZONE, params).entities[0];

  assert.equal(single.nextPulseMs, 300);
  assert.equal(single.pulseCount, 0);
  assert.equal(single.collides, false);
  assert.deepEqual(single.collisionShapes, []);

  updateHostileAttackEntity(single, 300, { x: 0, y: 0, width: 1, height: 1 });
  for (const deltaMs of [100, 199, 1]) {
    updateHostileAttackEntity(partitioned, deltaMs, { x: 0, y: 0, width: 1, height: 1 });
  }
  assert.equal(single.pulseCount, 1);
  assert.equal(single.collides, true);
  assert.deepEqual({
    ageMs: partitioned.ageMs,
    lifeMs: partitioned.lifeMs,
    pulseCount: partitioned.pulseCount,
    nextPulseMs: partitioned.nextPulseMs,
    collides: partitioned.collides,
    collisionShapes: partitioned.collisionShapes
  }, {
    ageMs: single.ageMs,
    lifeMs: single.lifeMs,
    pulseCount: single.pulseCount,
    nextPulseMs: single.nextPulseMs,
    collides: single.collides,
    collisionShapes: single.collisionShapes
  });
});

test('task 5 authored multiplicity is capacity-atomic and not limited by shape slices', () => {
  const live145 = Array.from({ length: 145 }, (_, index) => ({
    attackEntityId: `multiplicity-live-${index}`, hostileAttack: true, removed: false
  }));
  let blockedBeamIds = 0;
  let blockedWallIds = 0;
  const blockedBeam = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 20, safeLane: 7, length: 900, width: 12, activeMs: 420
  }, {
    frame: { projectiles: live145 },
    allocateEntityId: () => ++blockedBeamIds
  }).entities;
  const blockedWall = spawnFixture(ATTACK_PRIMITIVE.WALL, {
    count: 20, direction: 'left', speed: 95, thickness: 28, gapSize: 72, activeMs: 5200
  }, {
    frame: { projectiles: live145 },
    allocateEntityId: () => ++blockedWallIds
  }).entities;

  const live140 = live145.slice(0, 140);
  let beamIds = 0;
  let wallIds = 0;
  const beams = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 20, safeLane: 7, length: 900, width: 12, activeMs: 420
  }, {
    frame: { projectiles: live140 },
    allocateEntityId: () => ++beamIds
  }).entities;
  cancelHostileSpawnReservation(beams);
  const walls = spawnFixture(ATTACK_PRIMITIVE.WALL, {
    count: 20, direction: 'left', speed: 95, thickness: 28, gapSize: 72, activeMs: 5200
  }, {
    frame: { projectiles: live140 },
    allocateEntityId: () => ++wallIds
  }).entities;

  assert.deepEqual({ blockedBeam, blockedWall, blockedBeamIds, blockedWallIds }, {
    blockedBeam: null, blockedWall: null, blockedBeamIds: 0, blockedWallIds: 0
  });
  assert.equal(beams.length, 20);
  assert.equal(walls.length, 20);
  assert.equal(beamIds, 20);
  assert.equal(wallIds, 20);
  assert.ok([...beams, ...walls].every((entity) => entity.collisionShapes.length <= 8));
  assert.ok(beams.every((entity) => entity.laneTotal === 21 && entity.laneIndex !== 7));
  cancelHostileSpawnReservation(walls);
});

test('task 5 beams freeze an approved or snapshot-matched targetEntityId at spawn', () => {
  const approved = { id: 'approved-target', x: 300, y: 120, width: 40, height: 20, health: 10 };
  const approvedBeam = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    targetEntityId: approved.id, length: 900, width: 18, activeMs: 420
  }, { frame: { projectiles: [], sources: [approved] } }).entities[0];
  assert.equal(approvedBeam.targetEntityId, approved.id);
  assert.deepEqual(approvedBeam.targetSnapshot, { x: 320, y: 130 });

  const snapshotMatch = { id: 'snapshot-target', x: 100, y: 200, width: 20, height: 20, health: 10 };
  const matchedBeam = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  }, { frame: { projectiles: [], sources: [snapshotMatch] } }).entities[0];
  assert.equal(matchedBeam.targetEntityId, snapshotMatch.id);
  snapshotMatch.x = 500;
  updateHostileAttackEntity(matchedBeam, 100, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(matchedBeam.targetEntityId, 'snapshot-target');
  assert.deepEqual(matchedBeam.targetSnapshot, { x: 110, y: 210 });
});

test('task 5 ally attachments keep a one-time nearest host or null without source fallback', () => {
  const noHost = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'spore', health: 20, armMs: 0, activeMs: 2600, radius: 44,
    tag: 'orphan', hostId: 'direct-source'
  }, {
    frame: {
      projectiles: [],
      sources: [
        { id: 'dead', x: 110, y: 210, width: 10, height: 10, health: 0 },
        { id: 'removed', x: 120, y: 220, width: 10, height: 10, health: 10, removed: true }
      ]
    }
  }).entities[0];
  assert.equal(noHost.hostId, null);

  const farther = { id: 'farther', x: 300, y: 300, width: 10, height: 10, health: 10 };
  const nearest = { id: 'nearest', x: 120, y: 220, width: 10, height: 10, health: 10 };
  const hosted = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'broadcast', health: 20, armMs: 0, activeMs: 2600, radius: 44, tag: 'hosted'
  }, { frame: { projectiles: [], sources: [farther, nearest] } }).entities[0];
  assert.equal(hosted.hostId, nearest.id);
  updateHostileAttackEntity(hosted, 16, { x: 0, y: 0, width: 1, height: 1 }, [
    { id: 'new-nearest', x: 110, y: 210, width: 1, height: 1, health: 10 }
  ]);
  assert.equal(hosted.hostId, nearest.id);
});

test('task 5 inverted wall gaps use only the newest live wall from the same source', () => {
  const wallRecord = (sourceId, gapCenter, overrides = {}) => ({
    hostileAttack: true,
    primitive: ATTACK_PRIMITIVE.WALL,
    direction: 'left',
    sourceId,
    gapCenter,
    removed: false,
    expired: false,
    ...overrides
  });
  const frame = {
    projectiles: [
      wallRecord('direct-source', 100),
      wallRecord('other-source', 200),
      wallRecord('direct-source', 300, { removed: true }),
      wallRecord('direct-source', 400, { expired: true })
    ]
  };
  const inverted = spawnFixture(ATTACK_PRIMITIVE.WALL, {
    direction: 'left', speed: 95, thickness: 28, gapSize: 72, gapCenter: 250,
    activeMs: 5200, invertPreviousGap: true
  }, { frame }).entities[0];
  assert.equal(inverted.gapCenter, 500);

  const authored = spawnFixture(ATTACK_PRIMITIVE.WALL, {
    direction: 'left', speed: 95, thickness: 28, gapSize: 72, gapCenter: 250,
    activeMs: 5200, invertPreviousGap: true
  }, { frame: { projectiles: [wallRecord('other-source', 200)] } }).entities[0];
  assert.equal(authored.gapCenter, 250);
});

test('task 5 complement zones derive their safe geometry from safeGap', () => {
  const lane = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    shape: 'lane_complement', direction: 'horizontal', radius: 50,
    activeMs: 1000, pulseMs: 250, pulseActiveMs: 250,
    safeGap: 100, gapSize: 20, gapCenter: 300
  }).entities[0];
  updateHostileAttackEntity(lane, 250, { x: 0, y: 0, width: 1, height: 1 });
  assert.deepEqual(lane.collisionShapes, [
    { type: 'rect', x: 0, y: 0, width: 800, height: 250 },
    { type: 'rect', x: 0, y: 350, width: 800, height: 250 }
  ]);

  const sector = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    shape: 'sector_complement', radius: 200, activeMs: 1000, pulseMs: 250,
    pulseActiveMs: 250, safeGap: 100, safeAngle: 0.1, angle: 1
  }).entities[0];
  updateHostileAttackEntity(sector, 250, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(sector.collisionShapes.length, 1);
  assert.equal(sector.collisionShapes[0].type, 'sector-complement');
  assert.equal(sector.collisionShapes[0].safeAngle, 1);
  assert.equal(sector.collisionShapes[0].safeRadians, 0.5);
});

test('task 5 rejects invalid authored spatial domains before capacity or ID side effects', () => {
  const invalidCases = [
    [ATTACK_PRIMITIVE.BEAM, { length: 900, width: 0, activeMs: 420 }],
    [ATTACK_PRIMITIVE.BEAM, { length: Number.POSITIVE_INFINITY, width: 18, activeMs: 420 }],
    [ATTACK_PRIMITIVE.ZONE, { shape: 'circle', radius: 0, activeMs: 1200, pulseMs: 300 }],
    [ATTACK_PRIMITIVE.CHARGE, { speed: -1, durationMs: 520, width: 28 }],
    [ATTACK_PRIMITIVE.ATTACHMENT, { activeMs: 0, radius: 44, health: 20 }],
    [ATTACK_PRIMITIVE.WALL, {
      direction: 'diagonal', speed: 95, thickness: 28, gapSize: 72, activeMs: 5200
    }],
    [ATTACK_PRIMITIVE.WALL, {
      direction: 'left', speed: 95, thickness: 28, gapSize: 72, gapCenter: -1, activeMs: 5200
    }]
  ];
  const full = Array.from({ length: MAX_HOSTILE_ATTACK_ENTITIES }, (_, index) => ({
    attackEntityId: `invalid-spatial-live-${index}`, hostileAttack: true, removed: false
  }));
  let allocated = 0;
  const threw = invalidCases.map(([primitive, params]) => {
    try {
      spawnFixture(primitive, params, {
        frame: { projectiles: full },
        allocateEntityId: () => ++allocated
      });
      return false;
    } catch (error) {
      return error instanceof TypeError;
    }
  });
  assert.deepEqual(threw, invalidCases.map(() => true));
  assert.equal(allocated, 0);
  assert.equal(full.length, MAX_HOSTILE_ATTACK_ENTITIES);

  assert.equal(spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
    speed: 0, durationMs: 520, width: 28
  }).entities.length, 1);
  assert.equal(spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    radius: 20, activeMs: 1000, pulseMs: 250, pulseActiveMs: 0
  }).entities.length, 1);

  const invalidAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 0, activeMs: 420
  });
  const pattern = definePattern({
    id: 'invalid-spatial-director', telegraphMs: 550, recoverMs: 700,
    threatCost: 1, actions: [invalidAction]
  });
  const profile = attackProfile({
    id: 'invalid-spatial-director-profile', initialCooldownMs: 0, patterns: [pattern]
  });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile, logger: { warn() {} } });
  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);
  assert.equal(source.attackState.disabledReason, 'invalid-profile');
  assert.equal(director.nextEntityId, 1);
  assert.deepEqual(frame.projectiles, []);
});

test('task 5 update tolerates null runtime and expires all corrupted spatial geometry', () => {
  const charge = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
    speed: 420, durationMs: 520, width: 28
  }).entities[0];
  let nullRuntimeError = null;
  try {
    updateHostileAttackEntity(
      charge,
      16,
      { x: 0, y: 0, width: 1, height: 1 },
      [],
      null
    );
  } catch (error) {
    nullRuntimeError = error;
  }

  const corruptions = [
    [ATTACK_PRIMITIVE.BEAM, { lineX1: Number.POSITIVE_INFINITY }],
    [ATTACK_PRIMITIVE.ZONE, { centerX: Number.NaN }],
    [ATTACK_PRIMITIVE.CHARGE, { chargeOriginY: Number.NEGATIVE_INFINITY }],
    [ATTACK_PRIMITIVE.ATTACHMENT, { centerY: Number.POSITIVE_INFINITY }],
    [ATTACK_PRIMITIVE.WALL, { gapCenter: -1 }]
  ];
  const results = corruptions.map(([primitive, corruption]) => {
    const entity = spawnFixture(primitive, {}).entities[0];
    Object.assign(entity, corruption);
    updateHostileAttackEntity(entity, 0, { x: 0, y: 0, width: 1, height: 1 }, [], {});
    return {
      primitive,
      expired: entity.expired,
      reason: entity.expiredReason,
      collides: entity.collides,
      shapes: entity.collisionShapes
    };
  });

  assert.equal(nullRuntimeError, null);
  assert.ok(results.every((result) => (
    result.expired === true
    && result.reason === 'invalid-motion'
    && result.collides === false
    && result.shapes.length === 0
  )), JSON.stringify(results));
});

test('task 5 charge always moves its source even when authored false', () => {
  const fixture = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
    speed: 420, durationMs: 520, width: 28, movesSource: false
  });
  const charge = fixture.entities[0];
  const source = { ...fixture.source };
  const initial = { x: source.x, y: source.y };

  assert.equal(charge.movesSource, true);
  updateHostileAttackEntity(
    charge,
    100,
    { x: 0, y: 0, width: 1, height: 1 },
    [source],
    {}
  );
  assert.notDeepEqual({ x: source.x, y: source.y }, initial);
  assert.equal(source.x + source.w / 2, charge.x + charge.width / 2);
  assert.equal(source.y + source.h / 2, charge.y + charge.height / 2);
});

test('task 5 petals aliases accept one to eight and reject invalid counts before side effects', () => {
  const full = Array.from({ length: MAX_HOSTILE_ATTACK_ENTITIES }, (_, index) => ({
    attackEntityId: `petals-live-${index}`, hostileAttack: true, removed: false
  }));
  const invalidCounts = [-3, 1.5, 9];
  let allocated = 0;

  for (const alias of ['petals', 'petalCount']) {
    for (const count of invalidCounts) {
      assert.throws(() => spawnFixture(ATTACK_PRIMITIVE.ZONE, {
        shape: 'petals', radius: 30, activeMs: 1000, pulseMs: 250,
        pulseActiveMs: 250, [alias]: count
      }, {
        frame: { projectiles: full },
        allocateEntityId: () => ++allocated
      }), TypeError, `${alias}=${count}`);
    }
    for (let count = 1; count <= 8; count += 1) {
      const zone = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
        shape: 'petals', radius: 30, activeMs: 1000, pulseMs: 250,
        pulseActiveMs: 250, [alias]: count
      }).entities[0];
      updateHostileAttackEntity(zone, 250, { x: 0, y: 0, width: 1, height: 1 });
      assert.equal(zone.collisionShapes.length, count, `${alias}=${count}`);
    }
  }

  assert.equal(allocated, 0);
  assert.equal(full.length, MAX_HOSTILE_ATTACK_ENTITIES);
});

test('task 5 invalid authored petals are isolated by the director', () => {
  const action = primitiveAction(ATTACK_PRIMITIVE.ZONE, {
    shape: 'petals', radius: 30, activeMs: 1000, pulseMs: 250,
    pulseActiveMs: 250, petals: 1.5
  });
  const pattern = definePattern({
    id: 'invalid-petals', telegraphMs: 550, recoverMs: 700, threatCost: 1, actions: [action]
  });
  const profile = attackProfile({ id: 'invalid-petals-profile', initialCooldownMs: 0, patterns: [pattern] });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const director = new HostileAttackDirector({ profileLookup: () => profile, logger: { warn() {} } });

  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);

  assert.equal(source.attackState.disabledReason, 'invalid-profile');
  assert.equal(director.nextEntityId, 1);
  assert.deepEqual(frame.projectiles, []);
});

test('task 5 authored zone order preserves safe cadence and permits no pulse before expiry', () => {
  const ordered = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    shape: 'circle', radius: 30, activeMs: 10000, pulseMs: 300,
    pulseActiveMs: 80, order: 20
  }).entities[0];
  assert.equal(ordered.order, 20);
  assert.equal(ordered.nextPulseMs, 6300);
  updateHostileAttackEntity(ordered, 6299, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(ordered.pulseCount, 0);
  assert.equal(ordered.collides, false);
  updateHostileAttackEntity(ordered, 1, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(ordered.pulseCount, 1);
  assert.equal(ordered.collides, true);

  const noPulse = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    shape: 'circle', radius: 30, activeMs: 1000, pulseMs: 300,
    pulseActiveMs: 80, order: Number.MAX_SAFE_INTEGER
  }).entities[0];
  assert.equal(Number.isFinite(noPulse.nextPulseMs), true);
  updateHostileAttackEntity(noPulse, 1000, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(noPulse.pulseCount, 0);
  assert.equal(noPulse.expired, true);
  assert.equal(noPulse.expiredReason, 'life-ended');

  let allocated = 0;
  assert.throws(() => spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    shape: 'circle', radius: 30, activeMs: 1000, pulseMs: 300,
    pulseActiveMs: 80, order: Number.MAX_SAFE_INTEGER + 1
  }, {
    frame: {
      projectiles: Array.from({ length: MAX_HOSTILE_ATTACK_ENTITIES }, (_, index) => ({
        attackEntityId: `unsafe-order-${index}`, hostileAttack: true, removed: false
      }))
    },
    allocateEntityId: () => ++allocated
  }), TypeError);
  assert.equal(allocated, 0);
});

test('task 5 missing zone params expire before collision refresh without throwing', () => {
  for (const params of [null, undefined]) {
    const zone = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
      shape: 'shrinking_ring', radius: 30, activeMs: 1000, pulseMs: 250, pulseActiveMs: 250
    }).entities[0];
    zone.params = params;
    assert.doesNotThrow(() => updateHostileAttackEntity(
      zone,
      250,
      { x: 0, y: 0, width: 1, height: 1 },
      [],
      {}
    ));
    assert.equal(zone.expired, true);
    assert.equal(zone.expiredReason, 'invalid-motion');
    assert.equal(zone.collides, false);
    assert.deepEqual(zone.collisionShapes, []);
  }
});

test('task 5 every spatial primitive rejects non-record runtime params safely', () => {
  const cases = [
    [ATTACK_PRIMITIVE.BEAM, null],
    [ATTACK_PRIMITIVE.ZONE, []],
    [ATTACK_PRIMITIVE.CHARGE, 'invalid'],
    [ATTACK_PRIMITIVE.ATTACHMENT, undefined],
    [ATTACK_PRIMITIVE.WALL, []]
  ];
  for (const [primitive, params] of cases) {
    const entity = spawnFixture(primitive, {}).entities[0];
    entity.params = params;
    assert.doesNotThrow(() => updateHostileAttackEntity(
      entity,
      0,
      { x: 0, y: 0, width: 1, height: 1 },
      [],
      {}
    ), primitive);
    assert.equal(entity.expired, true, primitive);
    assert.equal(entity.expiredReason, 'invalid-motion', primitive);
    assert.equal(entity.collides, false, primitive);
    assert.deepEqual(entity.collisionShapes, [], primitive);
  }
});

test('task 5 charge validates every matched source geometry field before syncing', () => {
  const corruptions = [
    { x: Number.POSITIVE_INFINITY },
    { y: Number.NaN },
    { w: Number.POSITIVE_INFINITY },
    { h: 0 },
    { w: undefined, h: undefined, width: Number.POSITIVE_INFINITY, height: 40 },
    { w: undefined, h: undefined, width: 40, height: -1 }
  ];
  for (const corruption of corruptions) {
    const fixture = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
      speed: 420, durationMs: 520, width: 28
    });
    const charge = fixture.entities[0];
    const source = { ...fixture.source, ...corruption };
    const before = { x: source.x, y: source.y };

    updateHostileAttackEntity(
      charge,
      100,
      { x: 0, y: 0, width: 1, height: 1 },
      [source],
      {}
    );

    assert.deepEqual({ x: source.x, y: source.y }, before, JSON.stringify(corruption));
    assert.equal(charge.expired, true, JSON.stringify(corruption));
    assert.equal(charge.expiredReason, 'invalid-motion', JSON.stringify(corruption));
    assert.equal(charge.collides, false, JSON.stringify(corruption));
    assert.deepEqual(charge.collisionShapes, [], JSON.stringify(corruption));
  }
});

test('task 5 beam target matching never binds the attack source', () => {
  const sourceRecord = {
    id: 'direct-source', x: 700, y: 260, w: 40, h: 40, health: 100
  };
  const sourceSnapshot = { targetSnapshot: { x: 720, y: 280 } };
  const automatic = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  }, {
    state: sourceSnapshot,
    frame: { projectiles: [], sources: [sourceRecord] }
  }).entities[0];
  const explicit = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    targetEntityId: 'direct-source', length: 900, width: 18, activeMs: 420
  }, {
    state: sourceSnapshot,
    frame: { projectiles: [], sources: [sourceRecord] }
  }).entities[0];
  assert.equal(automatic.targetEntityId, null);
  assert.equal(explicit.targetEntityId, null);

  const other = { id: 'other-source', x: 100, y: 200, width: 20, height: 20, health: 10 };
  const normal = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  }, {
    frame: { projectiles: [], sources: [sourceRecord, other] }
  }).entities[0];
  assert.equal(normal.targetEntityId, 'other-source');
});

test('task 5 shrinking and ordinary rings apply radiusStep once per pulse without endRadius', () => {
  for (const shape of ['ring', 'shrinking_ring']) {
    const zone = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
      shape,
      radius: 100,
      radiusStep: -20,
      width: 10,
      activeMs: 1000,
      pulseMs: 250,
      pulseActiveMs: 250
    }).entities[0];

    updateHostileAttackEntity(zone, 250, { x: 0, y: 0, width: 1, height: 1 });
    assert.equal(zone.pulseCount, 1, shape);
    assert.deepEqual(zone.collisionShapes[0], {
      type: 'ring', x: 110, y: 210, radius: 105, innerRadius: 95
    }, shape);

    updateHostileAttackEntity(zone, 250, { x: 0, y: 0, width: 1, height: 1 });
    assert.equal(zone.pulseCount, 2, shape);
    assert.deepEqual(zone.collisionShapes[0], {
      type: 'ring', x: 110, y: 210, radius: 85, innerRadius: 75
    }, shape);
  }
});

test('task 5 explicit endRadius keeps age interpolation ahead of radiusStep', () => {
  const zone = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    shape: 'shrinking_ring',
    radius: 100,
    endRadius: 20,
    radiusStep: -200,
    width: 10,
    activeMs: 1000,
    pulseMs: 250,
    pulseActiveMs: 250
  }).entities[0];

  updateHostileAttackEntity(zone, 250, { x: 0, y: 0, width: 1, height: 1 });
  assert.deepEqual(zone.collisionShapes[0], {
    type: 'ring', x: 110, y: 210, radius: 85, innerRadius: 75
  });
  updateHostileAttackEntity(zone, 250, { x: 0, y: 0, width: 1, height: 1 });
  assert.deepEqual(zone.collisionShapes[0], {
    type: 'ring', x: 110, y: 210, radius: 65, innerRadius: 55
  });
});

test('task 5 capacity reservation blocks reentrant direct spawns and releases on throw', () => {
  const source = {
    id: 'capacity-source', x: 700, y: 260, w: 40, h: 40, damage: 100
  };
  const profile = { id: 'capacity-profile' };
  const pattern = { id: 'capacity-pattern', threatCost: 1, fullScreen: false };
  const state = {
    castId: 'capacity-cast', targetSnapshot: { x: 110, y: 210 }, history: []
  };
  const nestedAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  });
  const spawnOnFrame = (frame, action, allocateEntityId) => spawnHostileActionEntities({
    source,
    profile,
    pattern,
    action,
    actionIndex: 0,
    state,
    frame,
    allocateEntityId
  });
  const runReentrantScenario = (frame, lineCount) => {
    const outerAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      lineCount, safeLane: 0, length: 900, width: 18, activeMs: 420
    });
    let outerIds = 0;
    let nestedIds = 0;
    const outer = spawnOnFrame(frame, outerAction, () => {
      outerIds += 1;
      if (outerIds === 1) {
        const nested = spawnOnFrame(frame, nestedAction, () => ++nestedIds);
        if (nested !== null) frame.projectiles.push(...nested);
      }
      return `outer-${outerIds}`;
    });
    if (outer !== null) frame.projectiles.push(...outer);
    return { nestedIds, outerIds, outer };
  };

  const transitionFrame = { projectiles: [] };
  let heldIds = 0;
  const held = spawnOnFrame(transitionFrame, primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  }), () => ++heldIds);
  let gapIds = 0;
  const blockedBeforePush = spawnOnFrame(transitionFrame, nestedAction, () => ++gapIds);
  assert.equal(blockedBeforePush, null);
  assert.equal(gapIds, 0);
  transitionFrame.projectiles.push(...held);
  const blockedAfterPush = spawnOnFrame(transitionFrame, nestedAction, () => ++gapIds);
  assert.equal(blockedAfterPush, null);
  assert.equal(gapIds, 0);
  held[0].removed = true;
  const retryAfterRemoval = spawnOnFrame(transitionFrame, nestedAction, () => ++gapIds);
  assert.equal(retryAfterRemoval.length, 1);
  assert.equal(gapIds, 1);

  const emptyFrame = { projectiles: [] };
  const emptyResult = runReentrantScenario(emptyFrame, 160);
  assert.equal(emptyResult.outer.length, 160);
  assert.equal(emptyResult.outerIds, 160);
  assert.equal(emptyResult.nestedIds, 0);
  assert.equal(emptyFrame.projectiles.length, MAX_HOSTILE_ATTACK_ENTITIES);

  const splitParent = {
    hostileAttack: true,
    removed: false,
    primitive: ATTACK_PRIMITIVE.SPLIT,
    splitDone: false,
    expired: false,
    reservedChildSlots: 9
  };
  const splitFrame = { projectiles: [splitParent] };
  const splitResult = runReentrantScenario(splitFrame, 150);
  assert.equal(splitResult.outer.length, 150);
  assert.equal(splitResult.nestedIds, 0);
  assert.equal(splitFrame.projectiles.length + splitParent.reservedChildSlots, 160);

  const failureFrame = { projectiles: [] };
  assert.throws(() => spawnOnFrame(failureFrame, nestedAction, () => {
    throw new Error('allocate failed');
  }), /allocate failed/);
  let retryIds = 0;
  const retry = spawnOnFrame(failureFrame, primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  }), () => ++retryIds);
  assert.equal(retry.length, 160);
  assert.equal(retryIds, 160);
});

test('task 5 director allocation reentry cannot exceed hostile capacity', () => {
  const outerAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  });
  const nestedAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  });
  const pattern = definePattern({
    id: 'director-capacity', telegraphMs: 550, recoverMs: 700,
    threatCost: 1, actions: [outerAction]
  });
  const profile = attackProfile({
    id: 'director-capacity-profile', initialCooldownMs: 0, patterns: [pattern]
  });
  const source = sourceFor(profile);
  const frame = frameFor(source, { deltaMs: 0 });
  const nestedFrame = { ...frame, projectiles: frame.projectiles };
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  let storedNextEntityId = 1;
  let reentered = false;
  let nestedIds = 0;
  Object.defineProperty(director, 'nextEntityId', {
    configurable: true,
    enumerable: true,
    get() {
      if (!reentered) {
        reentered = true;
        const nested = spawnHostileActionEntities({
          source,
          profile,
          pattern,
          action: nestedAction,
          actionIndex: 1,
          state: source.attackState,
          frame: nestedFrame,
          allocateEntityId: () => `nested-${++nestedIds}`
        });
        if (nested !== null) nestedFrame.projectiles.push(...nested);
      }
      return storedNextEntityId;
    },
    set(value) {
      storedNextEntityId = value;
    }
  });

  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);

  assert.equal(frame.projectiles.length, MAX_HOSTILE_ATTACK_ENTITIES);
  assert.equal(nestedIds, 0);
  assert.equal(storedNextEntityId, 161);
});

test('task 5 ring and sector descriptors use the shared collision contract', () => {
  const ring = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    shape: 'ring', radius: 100, width: 10,
    activeMs: 1000, pulseMs: 250, pulseActiveMs: 250
  }).entities[0];
  updateHostileAttackEntity(ring, 250, { x: 0, y: 0, width: 1, height: 1 });
  assert.deepEqual(ring.collisionShapes, [{
    type: 'ring', x: 110, y: 210, radius: 105, innerRadius: 95
  }]);

  const sector = spawnFixture(ATTACK_PRIMITIVE.ZONE, {
    shape: 'sector_complement', radius: 200, safeGap: 100, angle: 1,
    activeMs: 1000, pulseMs: 250, pulseActiveMs: 250
  }).entities[0];
  updateHostileAttackEntity(sector, 250, { x: 0, y: 0, width: 1, height: 1 });
  assert.deepEqual(sector.collisionShapes, [{
    type: 'sector-complement', x: 110, y: 210, radius: 200,
    safeAngle: 1, safeRadians: 0.5
  }]);
  assertFiniteGeometry([...ring.collisionShapes, ...sector.collisionShapes]);
});

test('task 5 attached wall spawn positions stay stable at delta zero in every direction', () => {
  const expectedPositions = {
    left: [{ x: 706, y: 0 }, { x: 762, y: 0 }],
    right: [{ x: 706, y: 0 }, { x: 650, y: 0 }],
    up: [{ x: 0, y: 266 }, { x: 0, y: 322 }],
    down: [{ x: 0, y: 266 }, { x: 0, y: 210 }]
  };
  for (const direction of Object.keys(expectedPositions)) {
    const fixture = spawnFixture(ATTACK_PRIMITIVE.WALL, {
      count: 2,
      direction,
      speed: 95,
      thickness: 28,
      gapSize: 72,
      activeMs: 5200,
      attachedToSource: true
    });
    const spawned = fixture.entities.map(({ x, y }) => ({ x, y }));
    assert.deepEqual(spawned, expectedPositions[direction], direction);
    for (const wall of fixture.entities) {
      updateHostileAttackEntity(
        wall,
        0,
        { x: 0, y: 0, width: 1, height: 1 },
        [fixture.source]
      );
    }
    assert.deepEqual(
      fixture.entities.map(({ x, y }) => ({ x, y })),
      spawned,
      direction
    );
  }
});

test('task 5 walls expose the planned repeat-hit cadence', () => {
  const wall = spawnFixture(ATTACK_PRIMITIVE.WALL, {
    direction: 'left', speed: 95, thickness: 28, gapSize: 72, activeMs: 5200
  }, { action: { maxHits: 5 } }).entities[0];

  assert.equal(wall.lifeMs, 5200);
  assert.equal(wall.consumeOnHit, false);
  assert.equal(wall.remainingHits, 5);
  assert.equal(wall.hitCooldownMs, 620);
});

test('chapter 8 walls keep every player-sized gap safe until crossing either edge by one pixel', () => {
  const priorGap = 214;
  const wallCases = [
    ['fault_ram', 'ram_wall'],
    ['gate_bastion', 'three_gates'],
    ['atlas_gatekeeper', 'advancing_gate'],
    ['atlas_gatekeeper', 'return_gate']
  ];

  for (const [profileId, patternId] of wallCases) {
    const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES[profileId];
    const pattern = profile.patterns[patternId];
    const action = pattern.actions.find((candidate) => candidate.primitive === ATTACK_PRIMITIVE.WALL);
    const source = sourceFor(profile, { id: `${profileId}-source` });
    const projectiles = patternId === 'return_gate' ? [{
      hostileAttack: true,
      primitive: ATTACK_PRIMITIVE.WALL,
      sourceId: source.id,
      castId: 'prior-gate',
      direction: 'left',
      gapCenter: priorGap,
      removed: false,
      expired: false
    }] : [];
    const entities = spawnHostileActionEntities({
      source,
      profile,
      pattern,
      action,
      actionIndex: pattern.actions.indexOf(action),
      state: { castId: `${profileId}-${patternId}`, targetSnapshot: { x: 310, y: 270 }, history: [] },
      frame: { player: { x: 300, y: 260, width: 20, height: 20 }, sources: [source], projectiles },
      targetResolution: patternId === 'three_gates' ? {
        rawSnapshot: { x: priorGap, y: 270 },
        lockedTargets: [{ x: priorGap, y: 270 }]
      } : undefined,
      allocateEntityId: (() => {
        let id = 0;
        return () => `${profileId}-${patternId}-${++id}`;
      })()
    });

    assert.equal(entities.length, action.params.wallCount ?? 1, `${profileId}.${patternId} count`);
    for (const wall of entities) {
      assert.ok(wall.gapSize >= 64, `${profileId}.${patternId} gapSize`);
      const horizontalMotion = wall.direction === 'left' || wall.direction === 'right';
      const gapStart = wall.gapCenter - wall.gapSize / 2;
      const gapEnd = wall.gapCenter + wall.gapSize / 2;
      const [beforeGap, afterGap] = wall.collisionShapes;
      const collisionGap = horizontalMotion
        ? afterGap.y - (beforeGap.y + beforeGap.height)
        : afterGap.x - (beforeGap.x + beforeGap.width);
      assert.equal(collisionGap, wall.gapSize, `${profileId}.${patternId} collision gap`);

      const playerSize = 20;
      const centered = horizontalMotion
        ? { x: wall.x, y: wall.gapCenter - playerSize / 2, width: playerSize, height: playerSize }
        : { x: wall.gapCenter - playerSize / 2, y: wall.y, width: playerSize, height: playerSize };
      const beforeBoundary = horizontalMotion
        ? { ...centered, y: gapStart }
        : { ...centered, x: gapStart };
      const beforeEdge = horizontalMotion
        ? { ...centered, y: gapStart - 1 }
        : { ...centered, x: gapStart - 1 };
      const afterBoundary = horizontalMotion
        ? { ...centered, y: gapEnd - playerSize }
        : { ...centered, x: gapEnd - playerSize };
      const afterEdge = horizontalMotion
        ? { ...centered, y: gapEnd - playerSize + 1 }
        : { ...centered, x: gapEnd - playerSize + 1 };
      assert.equal(hostileAttackIntersectsRect(wall, centered), false, `${profileId}.${patternId} centered`);
      assert.equal(hostileAttackIntersectsRect(wall, beforeBoundary), false, `${profileId}.${patternId} before boundary`);
      assert.equal(hostileAttackIntersectsRect(wall, beforeEdge), true, `${profileId}.${patternId} before edge`);
      assert.equal(hostileAttackIntersectsRect(wall, afterBoundary), false, `${profileId}.${patternId} after boundary`);
      assert.equal(hostileAttackIntersectsRect(wall, afterEdge), true, `${profileId}.${patternId} after edge`);
    }
    if (patternId === 'three_gates') {
      assert.deepEqual(
        entities.map((wall) => wall.gapCenter),
        Array(3).fill(priorGap),
        'fixedOpenLane shares the prior gap'
      );
    }
    if (patternId === 'return_gate') {
      assert.equal(entities[0].gapCenter, 600 - priorGap, 'invertPreviousGap uses the newest prior gap');
    }
    cancelHostileSpawnReservation(entities);
  }
});

test('chapter 8 gap shots and lasers use the same live wall gap selected for the cast', () => {
  const priorGap = 214;
  const openWall = {
    hostileAttack: true,
    primitive: ATTACK_PRIMITIVE.WALL,
    sourceId: 'prior-source',
    castId: 'prior-cast',
    gapCenter: priorGap,
    removed: false,
    expired: false
  };
  const cases = [
    ['lattice_marksman', 'gap_shot'],
    ['atlas_gatekeeper', 'gap_laser']
  ];

  for (const [profileId, patternId] of cases) {
    const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES[profileId];
    const pattern = profile.patterns[patternId];
    const source = sourceFor(profile, { id: `${profileId}-source` });
    for (const [actionIndex, action] of pattern.actions.entries()) {
      const projectiles = [openWall];
      const entities = spawnHostileActionEntities({
        source,
        profile,
        pattern,
        action,
        actionIndex,
        state: { castId: `${profileId}-${actionIndex}`, targetSnapshot: { x: 110, y: 210 }, history: [] },
        frame: { player: { x: 100, y: 200, width: 20, height: 20 }, sources: [source], projectiles },
        allocateEntityId: () => `${profileId}-${actionIndex}`
      });
      assert.ok(entities.length > 0, `${profileId}.${patternId}.${actionIndex}`);
      assert.ok(entities.every((entity) => entity.targetSnapshot.y === priorGap), `${profileId}.${patternId}.${actionIndex}`);
      cancelHostileSpawnReservation(entities);
    }
  }
});

test('chapter 8 up/down wall gaps route gap-required shots on the horizontal axis', () => {
  const gateProfile = hostileAttackData.HOSTILE_ATTACK_PROFILES.gate_bastion;
  const gatePattern = gateProfile.patterns.three_gates;
  const gateAction = gatePattern.actions[0];
  const gateSource = sourceFor(gateProfile, { id: 'down-gate-source' });
  const projectiles = [];
  const priorGap = 214;
  const walls = spawnHostileActionEntities({
    source: gateSource,
    profile: gateProfile,
    pattern: gatePattern,
    action: gateAction,
    actionIndex: 0,
    state: { castId: 'down-gate-cast', targetSnapshot: { x: priorGap, y: 270 }, history: [] },
    frame: { player: { x: 100, y: 200, width: 20, height: 20 }, sources: [gateSource], projectiles },
    targetResolution: {
      rawSnapshot: { x: priorGap, y: 270 },
      lockedTargets: [{ x: priorGap, y: 270 }]
    },
    allocateEntityId: (() => {
      let id = 0;
      return () => `down-gate-${++id}`;
    })()
  });
  projectiles.push(...walls);
  assert.equal(commitHostileSpawnReservation(walls), true);
  assert.deepEqual(walls.map((wall) => wall.gapCenter), [priorGap, priorGap, priorGap]);

  for (const [profileId, patternId] of [
    ['lattice_marksman', 'gap_shot'],
    ['atlas_gatekeeper', 'gap_laser']
  ]) {
    const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES[profileId];
    const pattern = profile.patterns[patternId];
    const source = sourceFor(profile, { id: `${profileId}-horizontal-gap-source` });
    for (const [actionIndex, action] of pattern.actions.entries()) {
      const entities = spawnHostileActionEntities({
        source,
        profile,
        pattern,
        action,
        actionIndex,
        state: { castId: `${profileId}-horizontal-gap`, targetSnapshot: { x: 110, y: 210 }, history: [] },
        frame: { player: { x: 100, y: 200, width: 20, height: 20 }, sources: [source], projectiles },
        allocateEntityId: () => `${profileId}-horizontal-gap-${actionIndex}`
      });
      assert.ok(entities.length > 0, `${profileId}.${patternId}.${actionIndex}`);
      assert.ok(
        entities.every((entity) => entity.targetSnapshot.x === priorGap && entity.targetSnapshot.y === 300),
        `${profileId}.${patternId}.${actionIndex}`
      );
      cancelHostileSpawnReservation(entities);
    }
  }
});

test('chapter 8 live wall gap targeting snapshots a changing gap getter exactly once', () => {
  let gapReads = 0;
  const wall = {
    hostileAttack: true,
    primitive: ATTACK_PRIMITIVE.WALL,
    direction: 'down',
    removed: false,
    expired: false,
    get gapCenter() {
      gapReads += 1;
      return gapReads === 1 ? 214 : 730;
    }
  };
  const context = selectorContext({
    params: { requireOpenWallGap: true },
    projectiles: [wall]
  });

  assert.deepEqual(resolveAuthoredTarget('lane', context), { x: 214, y: 300 });
  assert.equal(gapReads, 1);
});

test('chapter 8 return gate telegraph and collision use the same inverted newest live same-source gap', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.atlas_gatekeeper;
  for (const [ecosystemRole, priorGap] of [['assault', 130], ['support', 470]]) {
    const source = sourceFor(profile, {
      id: `atlas-${ecosystemRole}`,
      ecosystemRole,
      health: 20,
      maxHealth: 100,
      attackState: { ...lockedAttackState(0), phaseIndex: 2, rotationIndex: 2 }
    });
    const priorWalls = [
      {
        hostileAttack: true,
        primitive: ATTACK_PRIMITIVE.WALL,
        sourceId: source.id,
        castId: 'older-wall',
        direction: 'left',
        gapCenter: priorGap === 130 ? 210 : 390,
        removed: false,
        expired: false
      },
      {
        hostileAttack: true,
        primitive: ATTACK_PRIMITIVE.WALL,
        sourceId: 'other-atlas',
        castId: 'other-wall',
        direction: 'left',
        gapCenter: 300,
        removed: false,
        expired: false
      },
      {
        hostileAttack: true,
        primitive: ATTACK_PRIMITIVE.WALL,
        sourceId: source.id,
        castId: 'newest-live-wall',
        direction: 'left',
        gapCenter: priorGap,
        removed: false,
        expired: false
      },
      {
        hostileAttack: true,
        primitive: ATTACK_PRIMITIVE.WALL,
        sourceId: source.id,
        castId: 'newest-expired-wall',
        direction: 'left',
        gapCenter: 300,
        removed: false,
        expired: true
      }
    ];
    const frame = frameFor(source, {
      deltaMs: 0,
      player: { x: 100, y: 200, width: 20, height: 20 },
      projectiles: priorWalls
    });
    const director = new HostileAttackDirector({ profileLookup: () => profile });

    director.update(frame);
    assert.equal(source.attackState.patternId, 'return_gate');
    const telegraph = source.attackTelegraphs[0];
    const telegraphGapCenter = (telegraph.gapStartY + telegraph.gapEndY) / 2;
    assert.equal(telegraphGapCenter, 600 - priorGap, `${ecosystemRole} telegraph`);

    priorWalls[2].expired = true;
    frame.deltaMs = 940;
    director.update(frame);
    const wall = frame.projectiles.find((entity) => (
      entity.hostileAttack
      && entity.primitive === ATTACK_PRIMITIVE.WALL
      && entity.castId === source.attackState.castId
    ));
    assert.ok(wall, ecosystemRole);
    assert.equal(wall.gapCenter, telegraphGapCenter, `${ecosystemRole} collision`);
  }
});

test('chapter 8 fault ram charge follows its same-cast wall and expires instead of falling back when it disappears', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.fault_ram;
  const pattern = profile.patterns.ram_wall;
  const source = sourceFor(profile, { id: 'follow-wall-source' });
  const projectiles = [];
  const state = { castId: 'follow-wall-cast', targetSnapshot: { x: 110, y: 210 }, history: [] };
  let nextId = 0;
  const spawnAction = (actionIndex) => spawnHostileActionEntities({
    source,
    profile,
    pattern,
    action: pattern.actions[actionIndex],
    actionIndex,
    state,
    frame: { player: { x: 100, y: 200, width: 20, height: 20 }, sources: [source], projectiles },
    allocateEntityId: () => `follow-wall-${++nextId}`
  });
  const wallBatch = spawnAction(0);
  projectiles.push(...wallBatch);
  assert.equal(commitHostileSpawnReservation(wallBatch), true);
  const chargeBatch = spawnAction(1);
  projectiles.push(...chargeBatch);
  assert.equal(commitHostileSpawnReservation(chargeBatch), true);
  const wall = wallBatch[0];
  const charge = chargeBatch[0];

  updateHostileAttackEntity(wall, 100, { x: 0, y: 0, width: 1, height: 1 }, [source], {
    sources: [source], projectiles
  });
  updateHostileAttackEntity(charge, 100, { x: 0, y: 0, width: 1, height: 1 }, [source], {
    sources: [source], projectiles
  });
  assert.equal(charge.x + charge.width / 2, wall.x + wall.thickness + 40 + charge.width / 2);
  assert.equal(charge.y + charge.height / 2, wall.gapCenter);

  wall.removed = true;
  updateHostileAttackEntity(charge, 0, { x: 700, y: 500, width: 20, height: 20 }, [source], {
    sources: [source], projectiles
  });
  assert.equal(charge.expired, true);
  assert.notDeepEqual(
    { x: charge.x + charge.width / 2, y: charge.y + charge.height / 2 },
    { x: 710, y: 510 },
    'missing wall must not retarget the charge to the player'
  );
});

test('chapter 8 full-screen wall reservation makes a second source wait atomically and cast after release', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.fault_ram;
  const first = sourceFor(profile, { id: 'fault-first' });
  const second = sourceFor(profile, { id: 'fault-second' });
  const frame = frameFor(first, { deltaMs: 600, sources: [first, second], projectiles: [] });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  assert.equal(first.attackState.phase, 'telegraph');
  assert.equal(second.attackState.phase, 'cooldown');
  assert.equal(second.attackState.castId, null);
  assert.deepEqual(second.attackTelegraphs, []);
  assert.equal(frame.projectiles.length, 0);
  assert.equal(director.budget.reservations.size, 1);
  assert.deepEqual([...director.budget.reservations.keys()], [first.attackState.castId]);
  assert.equal(director.budget.fullScreenCastId, first.attackState.castId);

  frame.deltaMs = 740;
  director.update(frame);
  const activeWall = frame.projectiles.find((entity) => entity.sourceId === first.id && entity.primitive === ATTACK_PRIMITIVE.WALL);
  assert.ok(activeWall);
  assert.equal(second.attackState.phase, 'cooldown');
  assert.equal(second.attackState.castId, null);
  assert.deepEqual(second.attackTelegraphs, []);
  assert.equal(frame.projectiles.some((entity) => entity.sourceId === second.id), false);
  assert.equal(director.budget.reservations.size, 1);

  activeWall.removed = true;
  director.onEntityRemoved(activeWall);
  frame.projectiles.splice(frame.projectiles.indexOf(activeWall), 1);
  frame.deltaMs = 240;
  director.update(frame);
  assert.equal(first.attackState.phase, 'recover');
  assert.equal(second.attackState.phase, 'cooldown');
  assert.deepEqual(second.attackTelegraphs, []);

  frame.deltaMs = 1250;
  director.update(frame);
  assert.equal(first.attackState.phase, 'cooldown');
  assert.equal(second.attackState.phase, 'cooldown');
  assert.equal(director.budget.reservations.size, 0);

  frame.deltaMs = 0;
  director.update(frame);
  assert.equal(second.attackState.phase, 'telegraph');
  assert.equal(second.attackTelegraphs.length, 2);
  assert.deepEqual(second.attackTelegraphs.map(warning => warning.counterKind), ['reposition', 'dodge']);
  assert.equal(director.budget.reservations.size, 1);
  assert.deepEqual([...director.budget.reservations.keys()], [second.attackState.castId]);
  assert.equal(director.budget.fullScreenCastId, second.attackState.castId);
});

test('task 5 charge rejects non-array trails without throwing', () => {
  for (const trail of [null, {}]) {
    const charge = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
      speed: 420, durationMs: 520, width: 28, trailEveryMs: 160
    }).entities[0];
    charge.trail = trail;

    assert.doesNotThrow(() => updateHostileAttackEntity(
      charge,
      160,
      { x: 0, y: 0, width: 1, height: 1 },
      [],
      {}
    ));
    assert.equal(charge.expired, true);
    assert.equal(charge.expiredReason, 'invalid-motion');
    assert.equal(charge.collides, false);
    assert.deepEqual(charge.collisionShapes, []);
  }
});

test('task 5 charge source sync is transactional for frozen and accessor geometry', () => {
  const updateCharge = (source) => {
    const charge = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
      speed: 420, durationMs: 520, width: 28
    }).entities[0];
    assert.doesNotThrow(() => updateHostileAttackEntity(
      charge,
      100,
      { x: 0, y: 0, width: 1, height: 1 },
      [source],
      {}
    ));
    return charge;
  };

  const frozen = Object.freeze({
    id: 'direct-source', x: 700, y: 260, w: 40, h: 40
  });
  const frozenCharge = updateCharge(frozen);
  assert.equal(frozenCharge.expiredReason, 'invalid-motion');
  assert.deepEqual({ x: frozen.x, y: frozen.y }, { x: 700, y: 260 });

  const nonWritable = { id: 'direct-source', x: 700, y: 260, w: 40, h: 40 };
  Object.defineProperty(nonWritable, 'y', { writable: false });
  const nonWritableCharge = updateCharge(nonWritable);
  assert.equal(nonWritableCharge.expiredReason, 'invalid-motion');
  assert.deepEqual({ x: nonWritable.x, y: nonWritable.y }, { x: 700, y: 260 });

  let getterCalls = 0;
  let setterCalls = 0;
  const accessor = { id: 'direct-source', x: 700, y: 260, w: 40, h: 40 };
  Object.defineProperty(accessor, 'y', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 260;
    },
    set() {
      setterCalls += 1;
      throw new Error('accessor write');
    }
  });
  const accessorCharge = updateCharge(accessor);
  assert.equal(accessorCharge.expiredReason, 'invalid-motion');
  assert.equal(accessor.x, 700);
  assert.equal(getterCalls, 0);
  assert.equal(setterCalls, 0);

  const sealed = Object.seal({ id: 'direct-source', x: 700, y: 260, w: 40, h: 40 });
  const sealedCharge = updateCharge(sealed);
  assert.notEqual(sealedCharge.expired, true);
  assert.equal(sealed.x + sealed.w / 2, sealedCharge.x + sealedCharge.width / 2);
  assert.equal(sealed.y + sealed.h / 2, sealedCharge.y + sealedCharge.height / 2);

  const normal = { id: 'direct-source', x: 700, y: 260, w: 40, h: 40 };
  const normalCharge = updateCharge(normal);
  assert.notEqual(normalCharge.expired, true);
  assert.equal(normal.x + normal.w / 2, normalCharge.x + normalCharge.width / 2);
  assert.equal(normal.y + normal.h / 2, normalCharge.y + normalCharge.height / 2);
});

test('task 5 runtime lookup stops at the first source without copying target arrays', () => {
  const source = { id: 'direct-source', x: 700, y: 260, w: 40, h: 40 };
  const targetBacking = [
    source,
    ...Array.from({ length: 5000 }, (_, index) => ({
      id: `irrelevant-${index}`, x: index, y: index, w: 1, h: 1
    }))
  ];
  let yielded = 0;
  Object.defineProperty(targetBacking, Symbol.iterator, {
    configurable: true,
    value: function* iterateTargets() {
      for (let index = 0; index < this.length; index += 1) {
        yielded += 1;
        yield this[index];
      }
    }
  });
  const charges = Array.from({ length: 160 }, () => spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
    speed: 0, durationMs: 520, width: 28
  }).entities[0]);
  for (const charge of charges) {
    updateHostileAttackEntity(
      charge,
      0,
      { x: 0, y: 0, width: 1, height: 1 },
      targetBacking,
      { sources: [source], source }
    );
  }
  assert.equal(yielded, 160);
  assert.ok(charges.every((charge) => charge.expired !== true));

  const priorityFixture = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
    speed: 420, durationMs: 520, width: 28
  });
  const targetSource = { ...priorityFixture.source };
  const sourcesDuplicate = { ...priorityFixture.source, x: 100 };
  const singularDuplicate = { ...priorityFixture.source, x: 200 };
  updateHostileAttackEntity(
    priorityFixture.entities[0],
    100,
    { x: 0, y: 0, width: 1, height: 1 },
    [targetSource],
    { sources: [sourcesDuplicate], source: singularDuplicate }
  );
  assert.notEqual(targetSource.x, 700);
  assert.equal(sourcesDuplicate.x, 100);
  assert.equal(singularDuplicate.x, 200);

  const sourcesFixture = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
    speed: 420, durationMs: 520, width: 28
  });
  const sourcesOnly = { ...sourcesFixture.source };
  updateHostileAttackEntity(
    sourcesFixture.entities[0],
    100,
    { x: 0, y: 0, width: 1, height: 1 },
    [],
    { sources: [sourcesOnly] }
  );
  assert.notEqual(sourcesOnly.x, 700);

  const singularFixture = spawnFixture(ATTACK_PRIMITIVE.CHARGE, {
    speed: 420, durationMs: 520, width: 28
  });
  const singularOnly = { ...singularFixture.source };
  updateHostileAttackEntity(
    singularFixture.entities[0],
    100,
    { x: 0, y: 0, width: 1, height: 1 },
    [],
    { source: singularOnly }
  );
  assert.notEqual(singularOnly.x, 700);
});

test('task 5 capacity reservations share the actual projectile container across wrappers', () => {
  const source = {
    id: 'shared-capacity-source', x: 700, y: 260, w: 40, h: 40, damage: 100
  };
  const profile = { id: 'shared-capacity-profile' };
  const pattern = { id: 'shared-capacity-pattern', threatCost: 1, fullScreen: false };
  const state = {
    castId: 'shared-capacity-cast', targetSnapshot: { x: 110, y: 210 }, history: []
  };
  const projectiles = [];
  const outerFrame = { projectiles };
  const nestedFrame = { projectiles };
  const nestedAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  });
  const spawn = (frame, action, allocateEntityId) => spawnHostileActionEntities({
    source,
    profile,
    pattern,
    action,
    actionIndex: 0,
    state,
    frame,
    allocateEntityId
  });
  let outerIds = 0;
  let nestedIds = 0;
  const outer = spawn(outerFrame, primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  }), () => {
    outerIds += 1;
    if (outerIds === 1) {
      const nested = spawn(nestedFrame, nestedAction, () => ++nestedIds);
      if (nested !== null) projectiles.push(...nested);
    }
    return `shared-${outerIds}`;
  });
  projectiles.push(...outer);

  assert.equal(outer.length, MAX_HOSTILE_ATTACK_ENTITIES);
  assert.equal(outerIds, MAX_HOSTILE_ATTACK_ENTITIES);
  assert.equal(nestedIds, 0);
  assert.equal(projectiles.length, MAX_HOSTILE_ATTACK_ENTITIES);
  assert.equal(commitHostileSpawnReservation(outer), true);
});

test('task 5 direct reservations expose idempotent commit and cancel lifecycle controls', () => {
  assert.equal(typeof commitHostileSpawnReservation, 'function');
  assert.equal(typeof cancelHostileSpawnReservation, 'function');
  const source = {
    id: 'transaction-source', x: 700, y: 260, w: 40, h: 40, damage: 100
  };
  const profile = { id: 'transaction-profile' };
  const pattern = { id: 'transaction-pattern', threatCost: 1, fullScreen: false };
  const state = {
    castId: 'transaction-cast', targetSnapshot: { x: 110, y: 210 }, history: []
  };
  const one = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  });
  const many = (lineCount) => primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount, safeLane: 0, length: 900, width: 18, activeMs: 420
  });
  const spawn = (frame, action) => spawnHostileActionEntities({
    source,
    profile,
    pattern,
    action,
    actionIndex: 0,
    state,
    frame,
    allocateEntityId: (() => {
      let nextId = 1;
      return () => nextId++;
    })()
  });

  const frame = { projectiles: [] };
  const originalProjectiles = frame.projectiles;
  const held = spawn(frame, many(160));
  assert.equal(spawn(frame, one), null);
  assert.ok(Object.getOwnPropertySymbols(held).some((symbol) => (
    Object.getOwnPropertyDescriptor(held, symbol)?.enumerable === false
  )));
  assert.equal(cancelHostileSpawnReservation(held), true);
  assert.equal(cancelHostileSpawnReservation(held), false);
  assert.equal(commitHostileSpawnReservation(held), false);

  const heldAcrossReplacement = spawn(frame, many(160));
  frame.projectiles = [];
  assert.equal(cancelHostileSpawnReservation(heldAcrossReplacement), true);
  const retryOnOriginalDomain = spawn({ projectiles: originalProjectiles }, many(160));
  assert.equal(retryOnOriginalDomain.length, 160);
  assert.equal(cancelHostileSpawnReservation(retryOnOriginalDomain), true);

  const activeFrame = { projectiles: [] };
  const activeBatch = spawn(activeFrame, many(159));
  activeFrame.projectiles.push(...activeBatch);
  assert.equal(commitHostileSpawnReservation(activeBatch), true);
  assert.equal(commitHostileSpawnReservation(activeBatch), false);
  assert.equal(cancelHostileSpawnReservation(activeBatch), false);
  const lastSlot = spawn(activeFrame, one);
  assert.equal(lastSlot.length, 1);
  activeFrame.projectiles.push(...lastSlot);
  assert.equal(commitHostileSpawnReservation(lastSlot), true);
  assert.equal(spawn(activeFrame, one), null);
});

test('task 5 missing projectile arrays fail before IDs and leave the frame retryable', () => {
  const frame = {};
  let ids = 0;
  const spawn = (action) => spawnCapacityAction(frame, action, () => ++ids);
  assert.throws(() => spawn(primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  })), TypeError);
  assert.equal(ids, 0);

  frame.projectiles = [];
  const retry = spawn(primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  }));
  assert.equal(retry.length, 160);
  assert.equal(ids, 160);
  assert.equal(cancelHostileSpawnReservation(retry), true);
});

test('task 5 invalid projectile containers fail before IDs without hidden reservations', () => {
  const frame = { projectiles: {} };
  let ids = 0;
  const spawn = (action) => spawnCapacityAction(frame, action, () => ++ids);
  assert.throws(() => spawn(primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  })), TypeError);
  assert.equal(ids, 0);

  frame.projectiles = [];
  const retry = spawn(primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  }));
  assert.equal(retry.length, 160);
  assert.equal(ids, 160);
  assert.equal(cancelHostileSpawnReservation(retry), true);
});

test('task 5 projectile iteration failures roll back reservations for the same domain', () => {
  const backing = [];
  let throwsOnIteration = true;
  const projectiles = new Proxy(backing, {
    get(target, property, receiver) {
      if (property === Symbol.iterator && throwsOnIteration) {
        return function* failIteration() {
          throw new Error('projectile iteration failed');
        };
      }
      return Reflect.get(target, property, receiver);
    }
  });
  const frame = { projectiles };
  let ids = 0;
  const spawn = (action) => spawnCapacityAction(frame, action, () => ++ids);
  assert.throws(() => spawn(primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  })), /projectile iteration failed/);
  assert.equal(ids, 0);

  throwsOnIteration = false;
  const retry = spawn(primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  }));
  assert.equal(retry.length, 160);
  assert.equal(ids, 160);
  assert.equal(cancelHostileSpawnReservation(retry), true);
});

test('task 5 director push failures release only uncommitted capacity', () => {
  const releaseInto = (projectiles, id) => {
    const action = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
    });
    const pattern = definePattern({
      id: `${id}-pattern`, telegraphMs: 550, recoverMs: 700,
      threatCost: 1, actions: [action]
    });
    const profile = attackProfile({
      id: `${id}-profile`, initialCooldownMs: 0, patterns: [pattern]
    });
    const source = sourceFor(profile, { id: `${id}-source` });
    const frame = frameFor(source, { deltaMs: 0, projectiles });
    const director = new HostileAttackDirector({
      profileLookup: () => profile,
      logger: { warn() {} }
    });
    director.update(frame);
    frame.deltaMs = 550;
    director.update(frame);
    return { frame, source };
  };

  const frozen = Object.freeze([]);
  releaseInto(frozen, 'frozen-push');
  assert.equal(frozen.length, 0);
  const frozenRetry = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  }, { frame: { projectiles: frozen } }).entities;
  assert.equal(frozenRetry.length, 160);
  assert.equal(cancelHostileSpawnReservation(frozenRetry), true);

  const backing = [];
  let inserted = 0;
  const partial = new Proxy(backing, {
    set(target, property, value, receiver) {
      if (/^\d+$/.test(String(property))) {
        if (inserted === 7) throw new Error('partial projectile push');
        inserted += 1;
      }
      return Reflect.set(target, property, value, receiver);
    }
  });
  releaseInto(partial, 'partial-push');
  assert.equal(backing.length, 7);
  const partialRetry = spawnFixture(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 153, safeLane: 0, length: 900, width: 18, activeMs: 420
  }, { frame: { projectiles: partial } }).entities;
  assert.equal(partialRetry.length, 153);
  assert.equal(cancelHostileSpawnReservation(partialRetry), true);
});

test('task 5 commit requires every original entity despite returned-array mutation', () => {
  const frame = { projectiles: [] };
  let ids = 0;
  const fullAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  });
  const oneAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  });
  const entities = spawnCapacityAction(frame, fullAction, () => ++ids);
  const originalEntities = entities.slice();

  assert.equal(commitHostileSpawnReservation(entities), false);
  assert.equal(spawnCapacityAction(frame, oneAction, () => ++ids), null);
  assert.equal(ids, 160);

  frame.projectiles.push(...originalEntities.slice(0, 7));
  entities.splice(0, entities.length);
  assert.equal(commitHostileSpawnReservation(entities), false);
  assert.equal(spawnCapacityAction(frame, oneAction, () => ++ids), null);
  assert.equal(ids, 160);

  frame.projectiles.push(...originalEntities.slice(7));
  assert.equal(commitHostileSpawnReservation(entities), true);
  assert.equal(commitHostileSpawnReservation(entities), false);
  assert.equal(cancelHostileSpawnReservation(entities), false);
  assert.equal(frame.projectiles.length, 160);
  assert.equal(spawnCapacityAction(frame, oneAction, () => ++ids), null);
  assert.equal(ids, 160);
});

test('task 5 cancel invalidates only snapshot entities absent from the original container', () => {
  const fullAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  });

  const emptyFrame = { projectiles: [] };
  const uncommitted = spawnCapacityAction(emptyFrame, fullAction, () => 1);
  const uncommittedSnapshot = uncommitted.slice();
  uncommitted.splice(0, uncommitted.length);
  assert.equal(cancelHostileSpawnReservation(uncommitted), true);
  assert.ok(uncommittedSnapshot.every((entity) => (
    entity.removed === true && entity.expired === true && entity.collides === false
  )));
  emptyFrame.projectiles.push(...uncommittedSnapshot);
  const emptyRetry = spawnCapacityAction(emptyFrame, fullAction, () => 2);
  assert.equal(emptyRetry.length, 160);
  assert.equal(cancelHostileSpawnReservation(emptyRetry), true);

  const partialFrame = { projectiles: [] };
  const partial = spawnCapacityAction(partialFrame, fullAction, () => 3);
  const partialSnapshot = partial.slice();
  partialFrame.projectiles.push(...partialSnapshot.slice(0, 7));
  partial.length = 1;
  assert.equal(cancelHostileSpawnReservation(partial), true);
  assert.ok(partialSnapshot.slice(0, 7).every((entity) => (
    entity.removed === false && entity.expired !== true
  )));
  assert.ok(partialSnapshot.slice(7).every((entity) => (
    entity.removed === true && entity.expired === true && entity.collides === false
  )));
  const partialRetry = spawnCapacityAction(partialFrame, primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 153, safeLane: 0, length: 900, width: 18, activeMs: 420
  }), () => 4);
  assert.equal(partialRetry.length, 153);
  assert.equal(cancelHostileSpawnReservation(partialRetry), true);
});

test('task 5 capacity domains span normal proxy views and explicit fallback tokens', () => {
  const cases = [
    {
      name: 'proxy-proxy',
      create() {
        const backing = [];
        return {
          backing,
          outer: new Proxy(backing, {}),
          nested: new Proxy(backing, {})
        };
      }
    },
    {
      name: 'raw-proxy',
      create() {
        const backing = [];
        return { backing, outer: backing, nested: new Proxy(backing, {}) };
      }
    },
    {
      name: 'proxy-raw',
      create() {
        const backing = [];
        return { backing, outer: new Proxy(backing, {}), nested: backing };
      }
    },
    {
      name: 'explicit-fallback',
      create() {
        const backing = Object.preventExtensions([]);
        const hostileCapacityDomain = {};
        return {
          backing,
          outer: new Proxy(backing, {}),
          nested: new Proxy(backing, {}),
          hostileCapacityDomain,
          cancelOnly: true
        };
      }
    }
  ];

  for (const { name, create } of cases) {
    const {
      backing, outer, nested, hostileCapacityDomain, cancelOnly = false
    } = create();
    const outerFrame = { projectiles: outer, hostileCapacityDomain };
    const nestedFrame = { projectiles: nested, hostileCapacityDomain };
    let outerIds = 0;
    let nestedIds = 0;
    const outerEntities = spawnCapacityAction(outerFrame, primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
    }), () => {
      outerIds += 1;
      if (outerIds === 1) {
        const nestedEntities = spawnCapacityAction(
          nestedFrame,
          primitiveAction(ATTACK_PRIMITIVE.BEAM, {
            length: 900, width: 18, activeMs: 420
          }),
          () => ++nestedIds
        );
        if (nestedEntities !== null) cancelHostileSpawnReservation(nestedEntities);
      }
      return `${name}-${outerIds}`;
    });

    assert.equal(outerEntities.length, 160, name);
    assert.equal(outerIds, 160, name);
    assert.equal(nestedIds, 0, name);
    assert.deepEqual([...backing], [], name);
    assert.equal(JSON.stringify(backing), '[]', name);
    assert.ok(Object.getOwnPropertySymbols(backing).every((symbol) => (
      Object.getOwnPropertyDescriptor(backing, symbol)?.enumerable === false
    )), name);
    if (cancelOnly) {
      assert.equal(cancelHostileSpawnReservation(outerEntities), true, name);
    } else {
      outer.push(...outerEntities);
      assert.equal(commitHostileSpawnReservation(outerEntities), true, name);
      assert.equal(backing.length, 160, name);
    }
  }
});

test('task 5 director reservations span raw and normal proxy container views', () => {
  const cases = [
    ['proxy-proxy', () => {
      const backing = [];
      return { backing, outer: new Proxy(backing, {}), nested: new Proxy(backing, {}) };
    }],
    ['raw-proxy', () => {
      const backing = [];
      return { backing, outer: backing, nested: new Proxy(backing, {}) };
    }]
  ];

  for (const [name, create] of cases) {
    const { backing, outer, nested } = create();
    const outerAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
    });
    const nestedAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      length: 900, width: 18, activeMs: 420
    });
    const pattern = definePattern({
      id: `${name}-director-domain`, telegraphMs: 550, recoverMs: 700,
      threatCost: 1, actions: [outerAction]
    });
    const profile = attackProfile({
      id: `${name}-director-profile`, initialCooldownMs: 0, patterns: [pattern]
    });
    const source = sourceFor(profile, { id: `${name}-director-source` });
    const frame = frameFor(source, { deltaMs: 0, projectiles: outer });
    const nestedFrame = { ...frame, projectiles: nested };
    const director = new HostileAttackDirector({ profileLookup: () => profile });
    let nextEntityId = 1;
    let reentered = false;
    let nestedIds = 0;
    Object.defineProperty(director, 'nextEntityId', {
      configurable: true,
      get() {
        if (!reentered) {
          reentered = true;
          const nestedEntities = spawnHostileActionEntities({
            source,
            profile,
            pattern,
            action: nestedAction,
            actionIndex: 1,
            state: source.attackState,
            frame: nestedFrame,
            allocateEntityId: () => `nested-${++nestedIds}`
          });
          if (nestedEntities !== null) {
            nested.push(...nestedEntities);
            commitHostileSpawnReservation(nestedEntities);
          }
        }
        return nextEntityId;
      },
      set(value) {
        nextEntityId = value;
      }
    });

    director.update(frame);
    frame.deltaMs = 550;
    director.update(frame);
    assert.equal(backing.length, 160, name);
    assert.equal(nestedIds, 0, name);
    assert.equal(nextEntityId, 161, name);
  }
});

function assertUnstableProjectileViewIsCapacityAtomic(createView, label) {
  const fullAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  });
  const oneAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  });

  let directResult;
  {
    const { projectiles } = createView();
    const frame = { projectiles };
    let outerIds = 0;
    let nestedIds = 0;
    const outer = spawnCapacityAction(frame, fullAction, () => {
      outerIds += 1;
      if (outerIds === 1) {
        const nested = spawnCapacityAction(frame, oneAction, () => ++nestedIds);
        if (nested !== null) cancelHostileSpawnReservation(nested);
      }
      return `${label}-direct-${outerIds}`;
    });

    const cancelled = cancelHostileSpawnReservation(outer);
    const retry = spawnCapacityAction(frame, fullAction, () => 'retry');
    const retryCancelled = cancelHostileSpawnReservation(retry);
    directResult = {
      outerCount: outer?.length,
      nestedIds,
      cancelled,
      retryCount: retry?.length,
      retryCancelled
    };
  }

  let directorResult;
  {
    const { backing, projectiles } = createView();
    const pattern = definePattern({
      id: `${label}-director-pattern`, telegraphMs: 550, recoverMs: 700,
      threatCost: 1, actions: [fullAction]
    });
    const profile = attackProfile({
      id: `${label}-director-profile`, initialCooldownMs: 0, patterns: [pattern]
    });
    const source = sourceFor(profile, { id: `${label}-director-source` });
    const frame = frameFor(source, { deltaMs: 0, projectiles });
    const director = new HostileAttackDirector({ profileLookup: () => profile });
    let nextEntityId = 1;
    let reentered = false;
    let nestedIds = 0;
    Object.defineProperty(director, 'nextEntityId', {
      configurable: true,
      get() {
        if (!reentered) {
          reentered = true;
          const nested = spawnHostileActionEntities({
            source,
            profile,
            pattern,
            action: oneAction,
            actionIndex: 1,
            state: source.attackState,
            frame,
            allocateEntityId: () => `nested-${++nestedIds}`
          });
          if (nested !== null) {
            projectiles.push(...nested);
            commitHostileSpawnReservation(nested);
          }
        }
        return nextEntityId;
      },
      set(value) {
        nextEntityId = value;
      }
    });

    director.update(frame);
    frame.deltaMs = 550;
    director.update(frame);
    const capacityCount = backing.length;
    for (const entity of backing) entity.removed = true;
    const retry = spawnCapacityAction(frame, fullAction, () => 'retry');
    const retryCancelled = cancelHostileSpawnReservation(retry);
    directorResult = {
      capacityCount,
      nestedIds,
      nextEntityId,
      retryCount: retry?.length,
      retryCancelled
    };
  }

  assert.deepEqual({ directResult, directorResult }, {
    directResult: {
      outerCount: 160,
      nestedIds: 0,
      cancelled: true,
      retryCount: 160,
      retryCancelled: true
    },
    directorResult: {
      capacityCount: 160,
      nestedIds: 0,
      nextEntityId: 161,
      retryCount: 160,
      retryCancelled: true
    }
  }, label);
}

test('task 5 caches a projectile view whose domain symbol getter changes identity', () => {
  assertUnstableProjectileViewIsCapacityAtomic(() => {
    const backing = [];
    const projectiles = new Proxy(backing, {
      get(target, property, receiver) {
        if (typeof property === 'symbol' && property !== Symbol.iterator) return {};
        return Reflect.get(target, property, receiver);
      }
    });
    return { backing, projectiles };
  }, 'unstable-domain-get');
});

test('task 5 caches view identity when domain symbol definition is not retained', () => {
  assertUnstableProjectileViewIsCapacityAtomic(() => {
    const backing = [];
    const projectiles = new Proxy(backing, {
      get(target, property, receiver) {
        if (typeof property === 'symbol' && property !== Symbol.iterator) return undefined;
        return Reflect.get(target, property, receiver);
      },
      defineProperty(target, property, descriptor) {
        if (typeof property === 'symbol') return true;
        return Reflect.defineProperty(target, property, descriptor);
      }
    });
    return { backing, projectiles };
  }, 'unstored-domain-definition');
});

function primeImplicitProjectileDomain(projectiles, id) {
  const entities = spawnCapacityAction(
    { projectiles },
    primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      length: 900, width: 18, activeMs: 420
    }),
    () => id
  );
  assert.equal(entities.length, 1);
  assert.equal(cancelHostileSpawnReservation(entities), true);
}

test('task 5 late explicit domains conflict with cached views and backing symbols before IDs', () => {
  const backing = [];
  const firstView = new Proxy(backing, {});
  const secondView = new Proxy(backing, {});
  const explicitDomain = {};
  primeImplicitProjectileDomain(firstView, 'implicit-prime');

  const fullAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  });
  let cachedIds = 0;
  let cachedEntities = null;
  let cachedError = null;
  try {
    cachedEntities = spawnCapacityAction(
      { projectiles: firstView, hostileCapacityDomain: explicitDomain },
      fullAction,
      () => ++cachedIds
    );
  } catch (error) {
    cachedError = error;
  }
  if (cachedEntities !== null) cancelHostileSpawnReservation(cachedEntities);

  let backingIds = 0;
  let backingEntities = null;
  let backingError = null;
  try {
    backingEntities = spawnCapacityAction(
      { projectiles: secondView, hostileCapacityDomain: explicitDomain },
      fullAction,
      () => ++backingIds
    );
  } catch (error) {
    backingError = error;
  }
  if (backingEntities !== null) cancelHostileSpawnReservation(backingEntities);

  const retry = spawnCapacityAction(
    { projectiles: firstView },
    fullAction,
    () => 'retry'
  );
  const retryCancelled = cancelHostileSpawnReservation(retry);
  assert.deepEqual({
    cachedError: cachedError?.constructor,
    cachedMessage: cachedError?.message,
    cachedIds,
    backingError: backingError?.constructor,
    backingMessage: backingError?.message,
    backingIds,
    retryCount: retry?.length,
    retryCancelled
  }, {
    cachedError: TypeError,
    cachedMessage: 'Conflicting hostile capacity domain for projectile view',
    cachedIds: 0,
    backingError: TypeError,
    backingMessage: 'Conflicting hostile capacity domain for projectile container',
    backingIds: 0,
    retryCount: 160,
    retryCancelled: true
  });
});

test('task 5 late explicit conflicts cannot split director reentry capacity', () => {
  const backing = [];
  const firstView = new Proxy(backing, {});
  const secondView = new Proxy(backing, {});
  const explicitDomain = {};
  primeImplicitProjectileDomain(firstView, 'director-implicit-prime');

  const fullAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  });
  const oneAction = primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    length: 900, width: 18, activeMs: 420
  });
  const pattern = definePattern({
    id: 'late-explicit-director-pattern', telegraphMs: 550, recoverMs: 700,
    threatCost: 1, actions: [fullAction]
  });
  const profile = attackProfile({
    id: 'late-explicit-director-profile', initialCooldownMs: 0, patterns: [pattern]
  });
  const source = sourceFor(profile, { id: 'late-explicit-director-source' });
  const frame = frameFor(source, {
    deltaMs: 0,
    projectiles: firstView,
    hostileCapacityDomain: explicitDomain
  });
  const nestedFrame = { ...frame, projectiles: secondView };
  const director = new HostileAttackDirector({
    profileLookup: () => profile,
    logger: { warn() {} }
  });
  let nextEntityId = 1;
  let nestedIds = 0;
  let reentered = false;
  Object.defineProperty(director, 'nextEntityId', {
    configurable: true,
    get() {
      if (!reentered) {
        reentered = true;
        const nested = spawnHostileActionEntities({
          source,
          profile,
          pattern,
          action: oneAction,
          actionIndex: 1,
          state: source.attackState,
          frame: nestedFrame,
          allocateEntityId: () => `nested-${++nestedIds}`
        });
        if (nested !== null) {
          secondView.push(...nested);
          commitHostileSpawnReservation(nested);
        }
      }
      return nextEntityId;
    },
    set(value) {
      nextEntityId = value;
    }
  });

  director.update(frame);
  frame.deltaMs = 550;
  director.update(frame);
  const capacityCount = backing.length;
  for (const entity of backing) entity.removed = true;
  const retry = spawnCapacityAction(
    { projectiles: firstView },
    fullAction,
    () => 'retry'
  );
  const retryCancelled = cancelHostileSpawnReservation(retry);
  assert.deepEqual({
    capacityCount,
    nestedIds,
    nextEntityId,
    disabledReason: source.attackState.disabledReason,
    retryCount: retry?.length,
    retryCancelled
  }, {
    capacityCount: 0,
    nestedIds: 0,
    nextEntityId: 1,
    disabledReason: 'invalid-profile',
    retryCount: 160,
    retryCancelled: true
  });
});

test('task 5 validates late explicit domains before cached reservations or IDs', () => {
  const projectiles = [];
  primeImplicitProjectileDomain(projectiles, 'invalid-explicit-prime');
  let ids = 0;
  let entities = null;
  let caught = null;
  try {
    entities = spawnCapacityAction(
      { projectiles, hostileCapacityDomain: 1 },
      primitiveAction(ATTACK_PRIMITIVE.BEAM, {
        length: 900, width: 18, activeMs: 420
      }),
      () => ++ids
    );
  } catch (error) {
    caught = error;
  }
  if (entities !== null) cancelHostileSpawnReservation(entities);

  const retry = spawnCapacityAction(
    { projectiles },
    primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
    }),
    () => 'retry'
  );
  const retryCancelled = cancelHostileSpawnReservation(retry);
  assert.deepEqual({
    error: caught?.constructor,
    message: caught?.message,
    ids,
    retryCount: retry?.length,
    retryCancelled
  }, {
    error: TypeError,
    message: 'frame.hostileCapacityDomain must be an object or function',
    ids: 0,
    retryCount: 160,
    retryCancelled: true
  });
});

test('task 5 first-use explicit domains share capacity across opaque views', () => {
  const backing = [];
  const createOpaqueView = () => new Proxy(backing, {
    get(target, property, receiver) {
      if (typeof property === 'symbol' && property !== Symbol.iterator) return {};
      return Reflect.get(target, property, receiver);
    },
    defineProperty(target, property, descriptor) {
      if (typeof property === 'symbol') return true;
      return Reflect.defineProperty(target, property, descriptor);
    }
  });
  const firstView = createOpaqueView();
  const secondView = createOpaqueView();
  const explicitDomain = function sharedHostileCapacityDomain() {};
  const firstFrame = { projectiles: firstView, hostileCapacityDomain: explicitDomain };
  const secondFrame = { projectiles: secondView, hostileCapacityDomain: explicitDomain };
  let outerIds = 0;
  let nestedIds = 0;
  const outer = spawnCapacityAction(
    firstFrame,
    primitiveAction(ATTACK_PRIMITIVE.BEAM, {
      lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
    }),
    () => {
      outerIds += 1;
      if (outerIds === 1) {
        const nested = spawnCapacityAction(
          secondFrame,
          primitiveAction(ATTACK_PRIMITIVE.BEAM, {
            length: 900, width: 18, activeMs: 420
          }),
          () => ++nestedIds
        );
        if (nested !== null) cancelHostileSpawnReservation(nested);
      }
      return `opaque-explicit-${outerIds}`;
    }
  );
  const cancelled = cancelHostileSpawnReservation(outer);
  const retry = spawnCapacityAction(secondFrame, primitiveAction(ATTACK_PRIMITIVE.BEAM, {
    lineCount: 160, safeLane: 0, length: 900, width: 18, activeMs: 420
  }), () => 'retry');
  const retryCancelled = cancelHostileSpawnReservation(retry);
  assert.deepEqual({
    outerCount: outer?.length,
    outerIds,
    nestedIds,
    cancelled,
    retryCount: retry?.length,
    retryCancelled
  }, {
    outerCount: 160,
    outerIds: 160,
    nestedIds: 0,
    cancelled: true,
    retryCount: 160,
    retryCancelled: true
  });
});

test('chapter 9 low-health dash triggers at the exact half-health boundary only once', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.slag_runner;
  const above = sourceFor(profile, { id: 'slag-above', health: 50.000001, maxHealth: 100 });
  const exact = sourceFor(profile, { id: 'slag-exact', health: 50, maxHealth: 100 });
  const invalid = sourceFor(profile, { id: 'slag-invalid', health: Number.NaN, maxHealth: 100 });
  const infinite = sourceFor(profile, { id: 'slag-infinite', health: 50, maxHealth: Number.POSITIVE_INFINITY });
  const frame = frameFor(exact, { sources: [above, exact, invalid, infinite], deltaMs: 600 });
  const director = new HostileAttackDirector({ profileLookup: () => profile });

  director.update(frame);
  assert.equal(above.attackState.phase, 'cooldown');
  assert.equal(above.attackState.castId, null);
  assert.equal(invalid.attackState.phase, 'cooldown');
  assert.equal(invalid.attackState.castId, null);
  assert.equal(infinite.attackState.phase, 'cooldown');
  assert.equal(infinite.attackState.castId, null);
  assert.equal(exact.attackState.phase, 'telegraph');

  frame.deltaMs = 700;
  director.update(frame);
  frame.deltaMs = 210;
  director.update(frame);
  frame.deltaMs = 1120;
  director.update(frame);
  assert.equal(exact.attackState.phase, 'cooldown');
  assert.deepEqual(exact.attackState.firstUsePatternIds, ['entropy_zigzag']);

  const previousCastOrdinal = director.nextCastId;
  frame.deltaMs = 600;
  director.update(frame);
  assert.equal(exact.attackState.phase, 'cooldown');
  assert.equal(exact.attackState.castId, null);
  assert.equal(director.nextCastId, previousCastOrdinal);
});

test('chapter 9 bubble reserves ten gapped shards plus a heavy core and keeps their total budget at 0.85', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.entropy_bladder;
  const pattern = profile.patterns.slag_bubble;
  const source = sourceFor(profile, { id: 'entropy-bubble-source', damage: 100 });
  const state = { castId: 'entropy-bubble-cast', targetSnapshot: { x: 110, y: 210 }, history: [], liveTags: [] };
  const projectiles = Array.from({ length: 148 }, (_, index) => ({
    hostileAttack: true, attackEntityId: `entropy-fill-${index}`, removed: false
  }));
  const frame = { player: { x: 100, y: 200, width: 20, height: 20 }, sources: [source], projectiles };
  let nextId = 0;
  const spawn = (actionIndex) => spawnHostileActionEntities({
    source, profile, pattern, action: pattern.actions[actionIndex], actionIndex, state, frame,
    allocateEntityId: () => `entropy-${++nextId}`
  });

  const bubble = spawn(0);
  assert.equal(bubble.length, 1);
  projectiles.push(...bubble);
  assert.equal(commitHostileSpawnReservation(bubble), true);
  const ring = spawn(1);
  assert.equal(ring.length, 10);
  projectiles.push(...ring);
  assert.equal(commitHostileSpawnReservation(ring), true);
  const core = spawn(2);
  assert.equal(core.length, 1);
  projectiles.push(...core);
  assert.equal(commitHostileSpawnReservation(core), true);
  assert.equal(projectiles.length, MAX_HOSTILE_ATTACK_ENTITIES);
  assert.ok(ring.every((entity) => entity.remainingHits === 1 && entity.plannedEntityCount === 10));
  assert.equal(core[0].remainingHits, 1);
  assert.equal(core[0].plannedEntityCount, 1);
  const mixedDamage = [...ring, ...core].reduce(
    (sum, entity) => sum + entity.damagePerHit * entity.remainingHits,
    0
  );
  assertClose(mixedDamage, source.damage * 0.85);
});

test('chapter 9 zigzag emits three turn-origin ember zones with bounded repeat-hit allocation', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.slag_runner;
  const pattern = profile.patterns.entropy_zigzag;
  const source = sourceFor(profile, { id: 'slag-turn-source', damage: 100 });
  const state = { castId: 'slag-turn-cast', targetSnapshot: { x: 110, y: 210 }, history: [], liveTags: [] };
  const projectiles = [];
  const frame = { player: { x: 100, y: 200, width: 20, height: 20 }, sources: [source], projectiles };
  let nextId = 0;
  const charge = spawnHostileActionEntities({
    source, profile, pattern, action: pattern.actions[0], actionIndex: 0, state, frame,
    allocateEntityId: () => `slag-turn-${++nextId}`
  });
  projectiles.push(...charge);
  assert.equal(commitHostileSpawnReservation(charge), true);
  updateHostileAttackEntity(charge[0], 700, frame.player, [source], { sources: [source], projectiles });
  assert.equal(charge[0].trail.length, 3);
  assert.equal(new Set(charge[0].trail.map((point) => `${point.x}:${point.y}`)).size, 3);

  const embers = spawnHostileActionEntities({
    source, profile, pattern, action: pattern.actions[1], actionIndex: 1, state, frame,
    allocateEntityId: () => `slag-turn-${++nextId}`
  });
  assert.equal(embers.length, 3);
  assert.deepEqual(
    embers.map((entity) => ({ x: entity.centerX, y: entity.centerY })),
    charge[0].path.map(({ x, y }) => ({ x, y }))
  );
  assert.ok(embers.every((entity) => entity.remainingHits === 2 && entity.plannedEntityCount === 3));
  assertClose(embers.reduce((sum, entity) => sum + entity.damagePerHit * entity.remainingHits, 0), 30);
  cancelHostileSpawnReservation(embers);
});

test('chapter 9 tracked overload vent locks the final telegraph target and both boss exams reserve full screen', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.vulcan_executor;
  const tracked = sourceFor(profile, {
    id: 'vulcan-tracked',
    health: 30,
    attackState: { ...lockedAttackState(0), phaseIndex: 2, rotationIndex: 2 }
  });
  const frame = frameFor(tracked, {
    player: { x: 100, y: 200, width: 20, height: 20 },
    deltaMs: 0
  });
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.setBossMode(true);
  director.update(frame);
  frame.player.x = 300;
  frame.player.y = 260;
  frame.deltaMs = 940;
  director.update(frame);
  const releaseTarget = { x: 400, y: 300 };
  frame.player.x = 500;
  frame.player.y = 400;
  frame.deltaMs = 320;
  director.update(frame);
  const trackedBeam = frame.projectiles.find((entity) => entity.visualKind === 'overload_vent_core');
  assert.ok(trackedBeam);
  assert.deepEqual(trackedBeam.targetSnapshot, releaseTarget);
  assert.equal(trackedBeam.fullScreen, true);

  for (const rotationIndex of [1, 2]) {
    const phaseIndex = rotationIndex;
    const health = rotationIndex === 1 ? 50 : 30;
    const first = sourceFor(profile, {
      id: `vulcan-first-${rotationIndex}`, health,
      attackState: { ...lockedAttackState(0), phaseIndex, rotationIndex }
    });
    const second = sourceFor(profile, {
      id: `vulcan-second-${rotationIndex}`, health,
      attackState: { ...lockedAttackState(0), phaseIndex, rotationIndex }
    });
    const budgetFrame = frameFor(first, { sources: [first, second], deltaMs: 0 });
    const budgetDirector = new HostileAttackDirector({ profileLookup: () => profile });
    budgetDirector.setBossMode(true);
    budgetDirector.update(budgetFrame);
    assert.equal(first.attackState.phase, 'telegraph');
    assert.equal(second.attackState.phase, 'cooldown');
    assert.equal(budgetDirector.budget.reserved, 4);
    assert.equal(budgetDirector.budget.fullScreenCastId, first.attackState.castId);
  }
});

test('destroying the last live broadcast restores cadence in the same frame', () => {
  const projectiles = [];
  const fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'broadcast', health: 14, armMs: 0, activeMs: 2200, radius: 16,
    targetRule: 'current', tag: 'cadence-broadcast', cadenceSequence: [0.72, 1, 0.84]
  }, {
    source: { id: 'broadcast-source', health: 100, maxHealth: 100 },
    frame: { projectiles, sources: [] }
  });
  const { source } = fixture;
  const [broadcast] = fixture.entities;
  projectiles.push(broadcast);
  assert.equal(commitHostileSpawnReservation(fixture.entities), true);
  updateHostileAttackEntity(broadcast, 0, { x: 100, y: 200, width: 20, height: 20 }, [source], {
    sources: [source], projectiles, timeState: {}
  });
  assert.equal(source.attackCadenceScale, 0.72);
  assert.equal(source.attackCadenceMs, 150);

  broadcast.remainingHealth = 0;
  updateHostileAttackEntity(broadcast, 0, { x: 100, y: 200, width: 20, height: 20 }, [source], {
    sources: [source], projectiles, timeState: {}
  });
  new HostileAttackDirector().onEntityRemoved(broadcast);

  assert.equal(source.attackCadenceScale, 1);
  assert.equal(source.attackCadenceMs, 0);
});

test('broadcast cleanup restores every source view the attachment affected', () => {
  const projectiles = [];
  const fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
    attachmentKind: 'broadcast', health: 14, armMs: 0, activeMs: 2200, radius: 16,
    targetRule: 'current', tag: 'changing-view-broadcast', cadenceSequence: [0.72]
  }, { frame: { projectiles, sources: [] } });
  const [broadcast] = fixture.entities;
  const firstSource = { id: 'first-view', health: 100, maxHealth: 100 };
  const secondSource = { id: 'second-view', health: 100, maxHealth: 100 };
  projectiles.push(broadcast);
  assert.equal(commitHostileSpawnReservation(fixture.entities), true);

  updateHostileAttackEntity(broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [firstSource], {
    sources: [firstSource], projectiles
  });
  updateHostileAttackEntity(broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [secondSource], {
    sources: [secondSource], projectiles
  });
  assert.equal(firstSource.attackCadenceScale, 0.72);
  assert.equal(secondSource.attackCadenceScale, 0.72);

  broadcast.remainingHealth = 0;
  updateHostileAttackEntity(broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [secondSource], {
    sources: [secondSource], projectiles
  });
  new HostileAttackDirector().onEntityRemoved(broadcast);

  assert.equal(firstSource.attackCadenceScale, 1);
  assert.equal(firstSource.attackCadenceMs, 0);
  assert.equal(secondSource.attackCadenceScale, 1);
  assert.equal(secondSource.attackCadenceMs, 0);
});

test('broadcast cleanup never throws for frozen sources, hostile source views, or repeated removal', () => {
  const stageBroadcast = () => {
    const projectiles = [];
    const fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
      attachmentKind: 'broadcast', health: 14, armMs: 0, activeMs: 2200, radius: 16,
      targetRule: 'current', tag: 'defensive-broadcast', cadenceSequence: [0.72]
    }, { frame: { projectiles, sources: [] } });
    const [broadcast] = fixture.entities;
    projectiles.push(broadcast);
    assert.equal(commitHostileSpawnReservation(fixture.entities), true);
    return { broadcast, projectiles };
  };

  const frozen = Object.freeze({ id: 'frozen-source', health: 100, maxHealth: 100 });
  const frozenCase = stageBroadcast();
  updateHostileAttackEntity(frozenCase.broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [frozen], {
    sources: [frozen], projectiles: frozenCase.projectiles
  });
  frozenCase.broadcast.remainingHealth = 0;
  assert.doesNotThrow(() => updateHostileAttackEntity(
    frozenCase.broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [frozen],
    { sources: [frozen], projectiles: frozenCase.projectiles }
  ));

  const throwingSources = new Proxy([], {
    get(target, key, receiver) {
      if (key === Symbol.iterator) throw new Error('hostile source iterator');
      return Reflect.get(target, key, receiver);
    }
  });
  const proxyCase = stageBroadcast();
  updateHostileAttackEntity(proxyCase.broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [], {
    sources: throwingSources, projectiles: proxyCase.projectiles
  });
  proxyCase.broadcast.remainingHealth = 0;
  assert.doesNotThrow(() => updateHostileAttackEntity(
    proxyCase.broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [],
    { sources: throwingSources, projectiles: proxyCase.projectiles }
  ));
  const director = new HostileAttackDirector();
  assert.doesNotThrow(() => director.onEntityRemoved(proxyCase.broadcast));
  assert.doesNotThrow(() => director.onEntityRemoved(proxyCase.broadcast));

  const projectileViewCase = stageBroadcast();
  const mutableSource = { id: 'projectile-view-source', health: 100, maxHealth: 100 };
  updateHostileAttackEntity(
    projectileViewCase.broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [mutableSource],
    { sources: [mutableSource], projectiles: projectileViewCase.projectiles }
  );
  const throwingProjectiles = new Proxy(projectileViewCase.projectiles, {
    get(target, key, receiver) {
      if (key === Symbol.iterator) throw new Error('hostile projectile iterator');
      return Reflect.get(target, key, receiver);
    }
  });
  projectileViewCase.broadcast.remainingHealth = 0;
  assert.doesNotThrow(() => updateHostileAttackEntity(
    projectileViewCase.broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [mutableSource],
    { sources: [mutableSource], projectiles: throwingProjectiles }
  ));
  assert.equal(mutableSource.attackCadenceScale, 1);
  assert.equal(mutableSource.attackCadenceMs, 0);
});

test('broadcast cleanup never throws for revoked source or projectile views', () => {
  const stageBroadcast = () => {
    const projectiles = [];
    const source = { id: 'revoked-view-source', health: 100, maxHealth: 100 };
    const fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
      attachmentKind: 'broadcast', health: 14, armMs: 0, activeMs: 2200, radius: 16,
      targetRule: 'current', tag: 'revoked-view-broadcast', cadenceSequence: [0.72]
    }, { source, frame: { projectiles, sources: [source] } });
    const [broadcast] = fixture.entities;
    projectiles.push(broadcast);
    assert.equal(commitHostileSpawnReservation(fixture.entities), true);
    return { broadcast, projectiles, source };
  };

  const sourceViewCase = stageBroadcast();
  const sourceView = Proxy.revocable([sourceViewCase.source], {});
  sourceView.revoke();
  assert.doesNotThrow(() => updateHostileAttackEntity(
    sourceViewCase.broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [sourceViewCase.source],
    { sources: sourceView.proxy, projectiles: sourceViewCase.projectiles }
  ));
  assert.equal(sourceViewCase.source.attackCadenceScale, 0.72);

  const projectileViewCase = stageBroadcast();
  updateHostileAttackEntity(
    projectileViewCase.broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [projectileViewCase.source],
    { sources: [projectileViewCase.source], projectiles: projectileViewCase.projectiles }
  );
  const projectileView = Proxy.revocable(projectileViewCase.projectiles, {});
  projectileView.revoke();
  projectileViewCase.broadcast.remainingHealth = 0;
  assert.doesNotThrow(() => updateHostileAttackEntity(
    projectileViewCase.broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [projectileViewCase.source],
    { sources: [projectileViewCase.source], projectiles: projectileView.proxy }
  ));
  assert.equal(projectileViewCase.source.attackCadenceScale, 1);
  assert.equal(projectileViewCase.source.attackCadenceMs, 0);
});

test('broadcast cadence clears through real motion expiry and combat destruction callbacks', () => {
  const spawnBroadcast = (id, activeMs = 2200) => {
    const projectiles = [];
    const source = { id: `${id}-source`, health: 100, maxHealth: 100 };
    const fixture = spawnFixture(ATTACK_PRIMITIVE.ATTACHMENT, {
      attachmentKind: 'broadcast', health: 14, armMs: 0, activeMs, radius: 16,
      targetRule: 'current', tag: id, cadenceSequence: [0.72]
    }, { source, frame: { projectiles, sources: [source] } });
    projectiles.push(...fixture.entities);
    assert.equal(commitHostileSpawnReservation(fixture.entities), true);
    return { broadcast: fixture.entities[0], projectiles, source };
  };

  const expired = spawnBroadcast('motion-expiry', 100);
  const expiryDirector = new HostileAttackDirector();
  let expiryCount = 0;
  updateProjectiles(expired.projectiles, 0, { x: 0, y: 0, width: 1, height: 1 }, {
    targets: [expired.source],
    onExpire: (entity) => {
      expiryCount += 1;
      expiryDirector.onEntityRemoved(entity);
    }
  });
  assert.equal(expired.source.attackCadenceScale, 0.72);
  updateProjectiles(expired.projectiles, 100, { x: 0, y: 0, width: 1, height: 1 }, {
    targets: [expired.source],
    onExpire: (entity) => {
      expiryCount += 1;
      expiryDirector.onEntityRemoved(entity);
    }
  });
  assert.equal(expiryCount, 1);
  assert.deepEqual(expired.projectiles, []);
  assert.equal(expired.source.attackCadenceScale, 1);
  assert.equal(expired.source.attackCadenceMs, 0);

  const destroyed = spawnBroadcast('combat-destroyed');
  const combatDirector = new HostileAttackDirector();
  updateHostileAttackEntity(
    destroyed.broadcast, 0, { x: 0, y: 0, width: 1, height: 1 }, [destroyed.source],
    { sources: [destroyed.source], projectiles: destroyed.projectiles }
  );
  let destroyedCount = 0;
  resolvePlayerProjectileHits({
    projectiles: [{
      x: destroyed.broadcast.x, y: destroyed.broadcast.y,
      width: destroyed.broadcast.width, height: destroyed.broadcast.height,
      damage: 14, pierceLeft: 1, collides: true
    }],
    enemyProjectiles: destroyed.projectiles,
    enemies: [],
    boss: null,
    onHostileAttachmentDestroyed: (entity) => {
      destroyedCount += 1;
      combatDirector.onEntityRemoved(entity);
    }
  });
  assert.equal(destroyedCount, 1);
  assert.equal(destroyed.source.attackCadenceScale, 1);
  assert.equal(destroyed.source.attackCadenceMs, 0);
});

test('chapter 10 warden and low-health vanguard execute two exact deterministic rotations before reset', () => {
  const runTwoRotations = (profileId, { health = 100, phaseIndex = 0, boss = false } = {}) => {
    const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES[profileId];
    const source = sourceFor(profile, {
      id: `${profileId}-two-rotations`, health,
      attackState: { ...lockedAttackState(0), phaseIndex }
    });
    const frame = frameFor(source);
    const director = new HostileAttackDirector({
      profileLookup: () => profile,
      random: () => { throw new Error('authored rotations must not sample randomness'); }
    });
    director.setBossMode(boss);
    const patternOrder = [];

    for (let index = 0; index < profile.rotation.length * 2; index += 1) {
      frame.deltaMs = source.attackState.cooldownMs;
      director.update(frame);
      assert.equal(source.attackState.phase, 'telegraph');
      patternOrder.push(source.attackState.patternId);
      const pattern = profile.patterns[source.attackState.patternId];

      frame.deltaMs = pattern.telegraphMs;
      director.update(frame);
      const lastActionMs = Math.max(0, ...pattern.actions.map((action) => action.atMs));
      if (lastActionMs > 0) {
        frame.deltaMs = lastActionMs;
        director.update(frame);
      }
      assert.equal(source.attackState.phase, 'recover');

      frame.deltaMs = pattern.recoverMs;
      director.update(frame);
      assert.equal(source.attackState.phase, 'cooldown');
      assert.equal(source.attackState.rotationIndex, index + 1);

      for (const entity of frame.projectiles) director.onEntityRemoved(entity);
      frame.projectiles.splice(0, frame.projectiles.length);
      director.reconcile(frame);
      assert.equal(director.budget.reserved, 0);
    }
    return { director, frame, patternOrder, profile, source };
  };

  const warden = runTwoRotations('protocol_warden');
  assert.deepEqual(warden.patternOrder, [
    'guard_mode', 'advance_mode', 'pulse_mode',
    'guard_mode', 'advance_mode', 'pulse_mode'
  ]);
  warden.director.clear(warden.frame);
  assert.equal(warden.source.attackState.rotationIndex, 0);
  assert.equal(warden.source.attackState.phaseIndex, 0);

  const vanguard = runTwoRotations('null_vanguard', { health: 30, phaseIndex: 2, boss: true });
  assert.equal(vanguard.source.health / vanguard.source.maxHealth, 0.3);
  assert.equal(vanguard.source.attackState.phaseIndex, 2);
  assert.deepEqual(vanguard.patternOrder, [
    'aim_protocol', 'gate_protocol', 'echo_protocol',
    'aim_protocol', 'gate_protocol', 'echo_protocol'
  ]);
  vanguard.director.clear(vanguard.frame);
  assert.equal(vanguard.source.attackState.rotationIndex, 0);
  vanguard.frame.deltaMs = 0;
  vanguard.director.update(vanguard.frame);
  assert.equal(vanguard.source.attackState.phaseIndex, 2);
  assert.equal(vanguard.source.attackState.rotationIndex, 0);
  assert.equal(vanguard.source.attackState.phaseTransitionMs, 700);
});

test('chapter 10 shield dependency, predicted intersection snapshot, and boss gate budget execute as authored', () => {
  const wardenProfile = hostileAttackData.HOSTILE_ATTACK_PROFILES.protocol_warden;
  const stageGuard = (id) => {
    const source = sourceFor(wardenProfile, { id, attackState: lockedAttackState(0) });
    const frame = frameFor(source);
    const director = new HostileAttackDirector({ profileLookup: () => wardenProfile });
    director.update(frame);
    frame.deltaMs = 600;
    director.update(frame);
    return { director, frame, source, shield: frame.projectiles.find((entity) => entity.tag === 'protocol_shield') };
  };
  const guarded = stageGuard('protocol-guarded');
  assert.ok(guarded.shield);
  assert.equal(guarded.shield.remainingHealth, 22);
  assert.equal(guarded.shield.damage, 0);
  guarded.frame.deltaMs = 260;
  guarded.director.update(guarded.frame);
  const recoil = guarded.frame.projectiles.filter((entity) => entity.visualKind === 'guard_recoil');
  assert.equal(recoil.length, 3);
  assert.ok(recoil.every((entity) => entity.plannedEntityCount === 3));
  assertClose(recoil.reduce((sum, entity) => sum + entity.damagePerHit * entity.remainingHits, 0), guarded.source.damage);

  const exposed = stageGuard('protocol-exposed');
  exposed.shield.remainingHealth = 0;
  updateHostileAttackEntity(exposed.shield, 0, exposed.frame.player, [exposed.source], {
    sources: [exposed.source], projectiles: exposed.frame.projectiles, timeState: {}
  });
  exposed.director.onEntityRemoved(exposed.shield);
  exposed.frame.deltaMs = 260;
  exposed.director.update(exposed.frame);
  assert.equal(exposed.frame.projectiles.some((entity) => entity.visualKind === 'guard_recoil'), false);

  const seerProfile = hostileAttackData.HOSTILE_ATTACK_PROFILES.protocol_seer;
  const seer = sourceFor(seerProfile, { id: 'protocol-seer-snapshot', attackState: lockedAttackState(0) });
  const seerFrame = frameFor(seer, {
    player: { x: 90, y: 90, w: 20, h: 20, vx: 120, vy: -40 }
  });
  const seerDirector = new HostileAttackDirector({ profileLookup: () => seerProfile });
  seerDirector.update(seerFrame);
  const telegraphTarget = { ...seer.attackTelegraphs.find(warning => warning.actionIndex === 0).targetSnapshot };
  assert.deepEqual(telegraphTarget, { x: 150.4, y: 83.2 });
  Object.assign(seerFrame.player, { x: 500, y: 390, vx: -200, vy: 100 });
  seerFrame.deltaMs = 720;
  seerDirector.update(seerFrame);
  seerFrame.deltaMs = 420;
  seerDirector.update(seerFrame);
  const zone = seerFrame.projectiles.find((entity) => entity.visualKind === 'predicted_intersection');
  const beam = seerFrame.projectiles.find((entity) => entity.visualKind === 'intersection_scanline');
  assert.ok(zone);
  assert.ok(beam);
  assert.deepEqual(zone.targetSnapshot, telegraphTarget);
  assert.deepEqual(beam.targetSnapshot, telegraphTarget);
  assert.equal(zone.remainingHits, 2);
  assert.equal(seerFrame.projectiles.length, 2);
  assertClose(
    zone.damagePerHit * zone.remainingHits + beam.damagePerHit * beam.remainingHits,
    seer.damage
  );

  const vanguardProfile = hostileAttackData.HOSTILE_ATTACK_PROFILES.null_vanguard;
  const first = sourceFor(vanguardProfile, {
    id: 'vanguard-gate-first', health: 50,
    attackState: { ...lockedAttackState(0), phaseIndex: 1, rotationIndex: 1 }
  });
  const second = sourceFor(vanguardProfile, {
    id: 'vanguard-gate-second', health: 50,
    attackState: { ...lockedAttackState(0), phaseIndex: 1, rotationIndex: 1 }
  });
  const gateFrame = frameFor(first, { sources: [first, second] });
  const gateDirector = new HostileAttackDirector({ profileLookup: () => vanguardProfile });
  gateDirector.setBossMode(true);
  gateDirector.update(gateFrame);
  assert.equal(first.attackState.patternId, 'gate_protocol');
  assert.equal(first.attackState.phaseIndex, 1);
  assert.equal(first.attackState.phase, 'telegraph');
  assert.equal(second.attackState.phase, 'cooldown');
  assert.equal(gateDirector.budget.reserved, 4);
  assert.equal(gateDirector.budget.fullScreenCastId, first.attackState.castId);
  gateFrame.deltaMs = 900;
  gateDirector.update(gateFrame);
  const gate = gateFrame.projectiles.find((entity) => entity.visualKind === 'protocol_gate_wall');
  assert.ok(gate);
  assert.equal(gate.fullScreen, true);
  assert.equal(gate.threatCost, 4);
});

test('chapter 10 broadcasts follow exact cadence without changing telegraphs, projectile speed, or AI movement', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.protocol_rewriter;
  const source = sourceFor(profile, { id: 'protocol-broadcast-runtime', attackState: lockedAttackState(0) });
  const frame = frameFor(source);
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.update(frame);
  frame.deltaMs = 580;
  director.update(frame);
  const first = frame.projectiles.find((entity) => entity.attachmentKind === 'broadcast');
  assert.ok(first);
  const updateBroadcast = (entity, deltaMs) => updateHostileAttackEntity(
    entity, deltaMs, frame.player, [source], { sources: [source], projectiles: frame.projectiles, timeState: {} }
  );
  const scales = [];
  updateBroadcast(first, 0);
  scales.push(source.attackCadenceScale);
  frame.deltaMs = 150;
  director.update(frame);
  updateBroadcast(first, 550);
  scales.push(source.attackCadenceScale);
  frame.deltaMs = 150;
  director.update(frame);
  updateBroadcast(first, 550);
  scales.push(source.attackCadenceScale);
  assert.deepEqual(scales, [0.72, 1, 0.84]);

  const secondState = { castId: 'second-broadcast-cast', targetSnapshot: { x: 110, y: 210 }, history: [], liveTags: [] };
  const secondEntities = spawnHostileActionEntities({
    source,
    profile,
    pattern: profile.patterns.cadence_broadcast,
    action: profile.patterns.cadence_broadcast.actions[0],
    actionIndex: 0,
    state: secondState,
    frame,
    allocateEntityId: () => 'second-broadcast'
  });
  frame.projectiles.push(...secondEntities);
  assert.equal(commitHostileSpawnReservation(secondEntities), true);
  const [second] = secondEntities;
  source.attackCadenceScale = 1;
  source.attackCadenceMs = 0;
  updateBroadcast(first, 0);
  updateBroadcast(second, 0);
  assert.equal(source.attackCadenceScale, 0.72);
  assert.ok(source.attackCadenceScale >= 0.72);
  second.remainingHealth = 0;
  updateBroadcast(second, 0);
  director.onEntityRemoved(second);
  assert.equal(source.attackCadenceScale, 0.84);

  director.finishCast(source, source.attackState, profile, profile.patterns.cadence_broadcast);
  assert.equal(source.attackState.cooldownMs, 504);
  first.remainingHealth = 0;
  updateBroadcast(first, 0);
  director.onEntityRemoved(first);
  assert.equal(source.attackCadenceScale, 1);
  assert.equal(source.attackCadenceMs, 0);
  assert.equal(source.attackState.cooldownMs, 504);

  const wardenProfile = hostileAttackData.HOSTILE_ATTACK_PROFILES.protocol_warden;
  const pulseSource = sourceFor(wardenProfile, {
    id: 'cadence-does-not-shorten-telegraph',
    attackCadenceScale: 0.72,
    attackCadenceMs: 150,
    attackState: {
      ...lockedAttackState(0), rotationIndex: 2, firstUsePatternIds: ['pulse_mode']
    }
  });
  const pulseFrame = frameFor(pulseSource);
  const pulseDirector = new HostileAttackDirector({ profileLookup: () => wardenProfile });
  pulseDirector.update(pulseFrame);
  assert.equal(pulseSource.attackTelegraphs[0].chargeMs, 550);
  pulseFrame.deltaMs = 549;
  pulseDirector.update(pulseFrame);
  assert.equal(pulseFrame.projectiles.length, 0);
  pulseFrame.deltaMs = 1;
  pulseDirector.update(pulseFrame);
  const pulse = pulseFrame.projectiles.filter((entity) => entity.visualKind === 'hollow_protocol_pulse');
  assert.equal(pulse.length, 6);
  assert.ok(pulse.every((entity) => Math.round(Math.hypot(entity.vx, entity.vy)) === 280));

  const makeEnemy = (id, cadence = {}) => ({
    id, type: 'basic', behaviorType: 'basic', x: 400, y: 100,
    width: 20, height: 20, speed: 100, damage: 10, phase: 0, ...cadence
  });
  const normal = makeEnemy('normal-cadence');
  const cadenceOnly = makeEnemy('broadcast-cadence', { attackCadenceScale: 0.72, attackCadenceMs: 150 });
  const player = { x: 100, y: 100, width: 20, height: 20 };
  const threat = { modifiers: { enemyAggression: 1 } };
  updateEnemies({ enemies: [normal], player, threat, deltaMs: 100, enemyProjectiles: [] });
  updateEnemies({ enemies: [cadenceOnly], player, threat, deltaMs: 100, enemyProjectiles: [] });
  assert.equal(cadenceOnly.x, normal.x);
  assert.equal(cadenceOnly.y, normal.y);
});

test('chapter 11 final exam reuses every primitive, target, and semantic effect rule from chapters 5 through 8', () => {
  const teachingProfileIds = [
    'anchor_skater', 'echo_lancer', 'mooring_warden', 'seventh_anchor',
    'memory_fry', 'recall_scribe', 'archive_maw', 'mnemosyne',
    'northstar_raider', 'southstar_dancer', 'binary_shard', 'fallen_star_twins',
    'fault_ram', 'gate_bastion', 'lattice_marksman', 'atlas_gatekeeper'
  ];
  const semanticEffects = (action) => [
    action.params.direction !== undefined && ['effect.direction', action.params.direction],
    action.params.shape !== undefined && ['effect.shape', action.params.shape],
    Number.isFinite(action.params.pullY) && ['effect.pullY', 'signed'],
    action.params.reverseRecordedPath === true && ['effect.reverseRecordedPath', true],
    action.params.mirroredPair === true && ['effect.mirroredPair', true]
  ].filter(Boolean);
  const rulePairs = (action) => [
    ['primitive', action.primitive],
    ['targetRule', action.params.targetRule],
    ...semanticEffects(action)
  ];
  const pairKey = (pair) => JSON.stringify(pair);
  const taughtPairs = new Map();
  for (const profileId of teachingProfileIds) {
    const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES[profileId];
    for (const pattern of Object.values(profile.patterns)) {
      for (const action of pattern.actions) {
        for (const pair of rulePairs(action)) taughtPairs.set(pairKey(pair), `${profileId}.${pattern.id}`);
      }
    }
  }

  const finalProfile = hostileAttackData.HOSTILE_ATTACK_PROFILES.null_regent;
  const finalActions = finalProfile.rotation.flatMap((patternId) => (
    finalProfile.patterns[patternId].actions.map((action, actionIndex) => ({ patternId, actionIndex, action }))
  ));
  assert.deepEqual(finalActions.map(({ patternId, actionIndex, action }) => ({
    action: `${patternId}:${actionIndex}`,
    pairs: rulePairs(action)
  })), [
    { action: 'gravity_gate_final:0', pairs: [['primitive', 'wall'], ['targetRule', 'lane'], ['effect.direction', 'left']] },
    { action: 'gravity_gate_final:1', pairs: [['primitive', 'zone'], ['targetRule', 'edge_top'], ['effect.shape', 'half_field'], ['effect.pullY', 'signed']] },
    { action: 'anchor_echo_final:0', pairs: [['primitive', 'spread'], ['targetRule', 'snapshot']] },
    { action: 'anchor_echo_final:1', pairs: [['primitive', 'spread'], ['targetRule', 'history_recent']] },
    { action: 'memory_tide_final:0', pairs: [['primitive', 'return'], ['targetRule', 'history_oldest'], ['effect.reverseRecordedPath', true]] },
    { action: 'memory_tide_final:1', pairs: [['primitive', 'curve'], ['targetRule', 'history_recent'], ['effect.mirroredPair', true]] },
    { action: 'memory_tide_final:2', pairs: [['primitive', 'zone'], ['targetRule', 'history_three_stops'], ['effect.shape', 'ordered_lanes']] }
  ]);
  for (const { patternId, actionIndex, action } of finalActions) {
    for (const pair of rulePairs(action)) {
      assert.ok(taughtPairs.has(pairKey(pair)), `${patternId}:${actionIndex} lacks a chapter 5-8 witness for ${pairKey(pair)}`);
    }
  }
});

test('chapter 11 silent beats advance at 0/360/720ms without mutating keyboard or live mobile controls', () => {
  const createEventTarget = () => {
    const handlers = new Map();
    return {
      addEventListener(type, handler) {
        const list = handlers.get(type) ?? [];
        list.push(handler);
        handlers.set(type, list);
      },
      removeEventListener(type, handler) {
        handlers.set(type, (handlers.get(type) ?? []).filter((candidate) => candidate !== handler));
      },
      emit(type, event = {}) {
        for (const handler of handlers.get(type) ?? []) handler(event);
      }
    };
  };
  const eventTarget = createEventTarget();
  const element = (dataset = {}, rect = { left: 0, top: 0, width: 120, height: 120 }) => ({
    ...createEventTarget(),
    dataset,
    style: { setProperty() {} },
    getBoundingClientRect: () => rect,
    setPointerCapture() {}
  });
  const input = new InputManager(eventTarget);
  const joystick = element();
  const parryButton = element({ inputCode: 'KeyC' });
  const attackButton = element({ inputCode: 'Space' });
  const root = {
    querySelector(selector) {
      if (selector === '[data-mobile-joystick]') return joystick;
      if (selector === '.mobile-stick-knob') return element();
      return null;
    },
    querySelectorAll: () => [parryButton, attackButton]
  };
  const controls = new MobileControls(root, input, {
    eventTarget,
    documentTarget: { ...createEventTarget(), visibilityState: 'visible' }
  });
  eventTarget.emit('keydown', { code: 'KeyD', target: null, preventDefault() {} });
  joystick.emit('pointerdown', { pointerId: 1, clientX: 108, clientY: 60, preventDefault() {} });
  parryButton.emit('pointerdown', { pointerId: 2, preventDefault() {} });
  attackButton.emit('pointerdown', { pointerId: 3, preventDefault() {} });
  const inputSnapshot = () => ({
    movement: input.getMovementVector(),
    shoot: input.getShootSignal(),
    parryDown: input.isDown('KeyC'),
    virtualKeys: [...input.virtualKeys].sort(),
    joystickPointerId: controls.joystickPointerId,
    buttonPointers: [...controls.buttonPointers].sort(([left], [right]) => left - right)
  });
  const before = inputSnapshot();
  assert.ok(before.movement.x > 0.7);
  assert.equal(before.shoot.down, true);
  assert.equal(before.parryDown, true);

  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.zero_cantor;
  const source = sourceFor(profile, { id: 'silent-beat-source', attackState: lockedAttackState(0) });
  const frame = frameFor(source);
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  const visuals = () => frame.projectiles.map((entity) => entity.visualKind);
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  frame.deltaMs = 760;
  director.update(frame);
  assert.deepEqual(visuals(), ['silent_ring_one']);
  assert.deepEqual(inputSnapshot(), before);
  frame.deltaMs = 359;
  director.update(frame);
  assert.deepEqual(visuals(), ['silent_ring_one']);
  frame.deltaMs = 1;
  director.update(frame);
  assert.deepEqual(visuals(), ['silent_ring_one', 'silent_ring_two']);
  assert.deepEqual(inputSnapshot(), before);
  frame.deltaMs = 359;
  director.update(frame);
  assert.deepEqual(visuals(), ['silent_ring_one', 'silent_ring_two']);
  frame.deltaMs = 1;
  director.update(frame);
  assert.deepEqual(visuals(), ['silent_ring_one', 'silent_ring_two', 'silent_ring_three']);
  assert.deepEqual(frame.projectiles.map((entity) => entity.beat), [1, 2, 3]);
  for (const entity of frame.projectiles) {
    updateHostileAttackEntity(entity, 1, frame.player, [source], {
      sources: [source], projectiles: frame.projectiles, timeState: {}
    });
  }
  assert.deepEqual(inputSnapshot(), before);

  const parryFixture = spawnFixture(ATTACK_PRIMITIVE.AIMED, {
    speed: 300, lifeMs: 1800, size: 8, targetRule: 'snapshot'
  });
  const [parryable] = parryFixture.entities;
  parryFixture.frame.projectiles.push(parryable);
  assert.equal(commitHostileSpawnReservation(parryFixture.entities), true);
  const parry = resolveProjectileParries({
    playerProjectiles: [{
      x: parryable.x, y: parryable.y, width: parryable.width, height: parryable.height,
      damage: 10, collides: true, parriesProjectiles: true,
      parryDamageBonus: 0.25, parryDamageCap: 0.75
    }],
    enemyProjectiles: parryFixture.frame.projectiles
  });
  assert.equal(parry.parriedCount, 1);
  assert.deepEqual(inputSnapshot(), before);
  controls.destroy();
  input.destroy();
});

test('chapter 11 axis break locks one axis and applies a finite opposite pull no stronger than 82', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.null_knight;
  const source = sourceFor(profile, { id: 'null-axis-source', attackState: lockedAttackState(0) });
  const frame = frameFor(source);
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.update(frame);
  frame.deltaMs = 720;
  director.update(frame);
  const charge = frame.projectiles.find((entity) => entity.visualKind === 'null_axis_cut');
  assert.ok(charge);
  assert.equal(profile.patterns.axis_break.actions[0].params.axisLock, true);
  frame.deltaMs = 419;
  director.update(frame);
  assert.equal(frame.projectiles.some((entity) => entity.visualKind === 'axis_reverse_pull'), false);
  frame.deltaMs = 1;
  director.update(frame);
  const zone = frame.projectiles.find((entity) => entity.visualKind === 'axis_reverse_pull');
  assert.ok(zone);
  assert.equal(zone.params.pullOppositeCharge, 82);

  const player = { x: zone.centerX - 5, y: zone.centerY - 5, width: 10, height: 10 };
  const before = { x: player.x, y: player.y };
  updateHostileAttackEntity(zone, 720, player, [source], {
    sources: [source], projectiles: frame.projectiles, timeState: {}
  });
  const displacement = { x: player.x - before.x, y: player.y - before.y };
  const distance = Math.hypot(displacement.x, displacement.y);
  assert.ok(Number.isFinite(distance));
  assert.ok(distance > 0 && distance <= 82);
  assert.ok(displacement.x * charge.vx + displacement.y * charge.vy < 0);
});

test('chapter 11 opposite pull retains its finite locked axis when the former charge becomes non-finite', () => {
  for (const [velocityAxis, invalidVelocity] of [
    ['vx', Number.NaN],
    ['vx', Number.POSITIVE_INFINITY],
    ['vy', Number.NaN],
    ['vy', Number.NEGATIVE_INFINITY]
  ]) {
    const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.null_knight;
    const source = sourceFor(profile, {
      id: `null-axis-corrupt-${velocityAxis}-${String(invalidVelocity)}`,
      attackState: lockedAttackState(0)
    });
    const frame = frameFor(source);
    const director = new HostileAttackDirector({ profileLookup: () => profile });
    director.update(frame);
    frame.deltaMs = 720;
    director.update(frame);
    frame.deltaMs = 420;
    director.update(frame);
    const charge = frame.projectiles.find((entity) => entity.visualKind === 'null_axis_cut');
    const zone = frame.projectiles.find((entity) => entity.visualKind === 'axis_reverse_pull');
    assert.ok(charge);
    assert.ok(zone);
    charge[velocityAxis] = invalidVelocity;
    frame.projectiles.splice(0, frame.projectiles.length, zone, charge);
    const player = { x: zone.centerX - 5, y: zone.centerY - 5, width: 10, height: 10 };
    const before = { x: player.x, y: player.y };

    updateProjectiles(frame.projectiles, 100, player, {
      targets: [source], sources: [source], projectiles: frame.projectiles
    });

    assertClose(player.x, before.x - zone.axisDirection.x * 8.2);
    assertClose(player.y, before.y - zone.axisDirection.y * 8.2);
    assert.ok(Number.isFinite(player.x) && Number.isFinite(player.y), `${velocityAxis}=${invalidVelocity}`);
  }
});

test('chapter 11 boss phase fades every prior full-screen entity, releases once, and casts at the 700ms boundary', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.null_regent;
  const source = sourceFor(profile, { id: 'null-regent-phase', attackState: lockedAttackState(0) });
  const frame = frameFor(source);
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.setBossMode(true);
  director.update(frame);
  frame.deltaMs = 940;
  director.update(frame);
  const castId = source.attackState.castId;
  const wall = frame.projectiles.find((entity) => entity.visualKind === 'regent_gravity_gate');
  assert.ok(wall);
  const stale = {
    hostileAttack: true, sourceId: source.id, castId, threatCost: 4, fullScreen: true,
    collides: true, collisionShapes: [{ type: 'rect', x: 0, y: 0, width: 800, height: 600 }]
  };
  frame.projectiles.push(stale);
  const successfulReleases = [];
  const release = director.budget.release.bind(director.budget);
  director.budget.release = (releasedCastId) => {
    const released = release(releasedCastId);
    if (released) successfulReleases.push(releasedCastId);
    return released;
  };

  source.health = 50;
  frame.deltaMs = 0;
  director.update(frame);
  assert.deepEqual(successfulReleases, [castId]);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.phaseTransitionMs, 700);
  assert.equal(source.attackState.cooldownMs, 700);
  for (const entity of [wall, stale]) {
    assert.equal(entity.fadeMs, 200);
    assert.equal(entity.expiredReason, 'boss-phase-transition');
    assert.equal(entity.collides, false);
  }
  frame.deltaMs = 699;
  director.update(frame);
  assert.equal(source.attackState.phase, 'cooldown');
  assert.equal(source.attackState.phaseTransitionMs, 1);
  assert.equal(source.attackState.cooldownMs, 1);
  assert.equal(source.attackState.castId, null);
  assert.deepEqual(successfulReleases, [castId]);

  frame.deltaMs = 1;
  director.update(frame);
  assert.equal(source.attackState.phaseTransitionMs, 0);
  assert.equal(source.attackState.cooldownMs, 0);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(source.attackState.patternId, 'gravity_gate_final');
  assert.notEqual(source.attackState.castId, castId);
  assert.equal(director.budget.fullScreenCastId, source.attackState.castId);
  assert.deepEqual(successfulReleases, [castId]);
});

test('chapter 11 final full-screen patterns exclude competitors and stay damage- and capacity-bounded', () => {
  const profile = hostileAttackData.HOSTILE_ATTACK_PROFILES.null_regent;
  assert.deepEqual(profile.rotation.map((patternId) => ({
    patternId,
    fullScreen: profile.patterns[patternId].fullScreen,
    threatCost: profile.patterns[patternId].threatCost
  })), [
    { patternId: 'gravity_gate_final', fullScreen: true, threatCost: 4 },
    { patternId: 'anchor_echo_final', fullScreen: true, threatCost: 4 },
    { patternId: 'memory_tide_final', fullScreen: true, threatCost: 4 }
  ]);

  const first = sourceFor(profile, {
    id: 'null-regent-first', health: 30,
    attackState: { ...lockedAttackState(0), phaseIndex: 2 }
  });
  const second = sourceFor(profile, {
    id: 'null-regent-second', health: 30,
    attackState: { ...lockedAttackState(0), phaseIndex: 2 }
  });
  const exclusionFrame = frameFor(first, { sources: [first, second] });
  const exclusionDirector = new HostileAttackDirector({ profileLookup: () => profile });
  exclusionDirector.setBossMode(true);
  exclusionDirector.update(exclusionFrame);
  assert.equal(first.attackState.phase, 'telegraph');
  assert.equal(second.attackState.phase, 'cooldown');
  assert.equal(second.attackState.castId, null);
  assert.equal(exclusionDirector.budget.reserved, 4);
  assert.equal(exclusionDirector.budget.fullScreenCastId, first.attackState.castId);

  const pattern = profile.patterns.memory_tide_final;
  const source = sourceFor(profile, { id: 'null-regent-capacity', damage: 100 });
  const history = [
    { x: 120, y: 140 },
    { x: 240, y: 260 },
    { x: 360, y: 380 }
  ];
  const projectiles = Array.from({ length: 154 }, (_, index) => ({
    hostileAttack: true, attackEntityId: `null-fill-${index}`, removed: false
  }));
  const state = { castId: 'null-regent-capacity-cast', targetSnapshot: { x: 110, y: 210 }, history };
  const frame = { player: { x: 100, y: 200, width: 20, height: 20 }, sources: [source], projectiles };
  let nextId = 0;
  const spawned = [];
  for (const [actionIndex, action] of pattern.actions.entries()) {
    const entities = spawnHostileActionEntities({
      source, profile, pattern, action, actionIndex, state, frame,
      allocateEntityId: () => `null-final-${++nextId}`
    });
    assert.ok(entities);
    projectiles.push(...entities);
    assert.equal(commitHostileSpawnReservation(entities), true);
    spawned.push(...entities);
  }
  assert.equal(projectiles.length, MAX_HOSTILE_ATTACK_ENTITIES);
  assert.equal(spawned.length, 6);
  assertClose(spawned.reduce(
    (sum, entity) => sum + entity.damagePerHit * entity.remainingHits,
    0
  ), source.damage);
  const beforeIds = nextId;
  const blocked = spawnHostileActionEntities({
    source,
    profile,
    pattern,
    action: pattern.actions[0],
    actionIndex: 0,
    state: { ...state, castId: 'null-regent-blocked-cast' },
    frame,
    allocateEntityId: () => `null-blocked-${++nextId}`
  });
  assert.equal(blocked, null);
  assert.equal(nextId, beforeIds);
  assert.equal(projectiles.length, MAX_HOSTILE_ATTACK_ENTITIES);
});
