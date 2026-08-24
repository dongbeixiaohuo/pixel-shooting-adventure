import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyPlayerDamage,
  projectileIntersectsTarget,
  resolveIncomingDamage,
  resolvePlayerProjectileHits,
  resolveProjectileParries
} from '../js/game/combat-system.js';
import {
  commitHostileSpawnReservation,
  HostileAttackDirector,
  hostileAttackIntersectsRect,
  spawnHostileActionEntities
} from '../js/game/hostile-attack-system.js';
import { HOSTILE_ATTACK_PROFILES } from '../js/game/hostile-attack-data.js';
import { updateProjectiles } from '../js/game/motion-system.js';
import {
  addGems,
  collectGems,
  createGemDrop,
  createWeaponGemDrop,
  getBossGemDrops,
  getEnemyGemDrops,
  getWeaponGemPickupPreview
} from '../js/game/resource-system.js';

test('shield charge absorbs one player hit before health is reduced', () => {
  const player = { health: 100, shieldCharges: 1, invulnerableMs: 0 };
  const progression = { shieldCharges: 1 };

  const shielded = applyPlayerDamage({ player, progression, amount: 30 });
  assert.equal(shielded.result, 'shielded');
  assert.equal(player.health, 100);
  assert.equal(player.shieldCharges, 0);
  assert.equal(progression.shieldCharges, 0);
  assert.ok(player.invulnerableMs > 0);

  player.invulnerableMs = 0;
  const damaged = applyPlayerDamage({ player, progression, amount: 30 });
  assert.equal(damaged.result, 'damaged');
  assert.equal(player.health, 70);
});

test('player damage reports death when health reaches zero', () => {
  const player = { health: 20, shieldCharges: 0, invulnerableMs: 0 };
  const progression = { shieldCharges: 0 };

  const outcome = applyPlayerDamage({ player, progression, amount: 25 });
  assert.equal(outcome.result, 'dead');
  assert.equal(player.health, 0);
});

test('hostile attack collision falls back to rectangle geometry without shape descriptors', () => {
  const target = { x: 10, y: 10, width: 20, height: 20 };

  assert.equal(hostileAttackIntersectsRect({ x: 15, y: 15, width: 5, height: 5 }, target), true);
  assert.equal(hostileAttackIntersectsRect({ x: 40, y: 40, width: 5, height: 5 }, target), false);
});

test('hostile attack collision honors every authored shape without mutating descriptors', () => {
  const fixtures = [
    [{ type: 'rect', x: 8, y: 8, width: 4, height: 4 }, { x: 9, y: 9, width: 2, height: 2 }, true],
    [{ type: 'line', x1: 0, y1: 0, x2: 20, y2: 0, width: 2 }, { x: 9, y: 1, width: 2, height: 2 }, true],
    [{ type: 'circle', x: 0, y: 0, radius: 8 }, { x: 8, y: -1, width: 2, height: 2 }, true],
    [{ type: 'ring', x: 0, y: 0, innerRadius: 9, radius: 11 }, { x: 9, y: -1, width: 2, height: 2 }, true],
    [{ type: 'ring', x: 0, y: 0, innerRadius: 9, radius: 11 }, { x: -1, y: -1, width: 2, height: 2 }, false],
    [{ type: 'sector-complement', x: 0, y: 0, radius: 20, safeAngle: 0, safeRadians: Math.PI / 2 }, { x: 9, y: -1, width: 2, height: 2 }, false],
    [{ type: 'sector-complement', x: 0, y: 0, radius: 20, safeAngle: 0, safeRadians: Math.PI / 2 }, { x: -1, y: 9, width: 2, height: 2 }, true]
  ];

  for (const [shape, target, expected] of fixtures) {
    const before = structuredClone(shape);
    assert.equal(hostileAttackIntersectsRect({ collisionShapes: [shape] }, target), expected, shape.type);
    assert.deepEqual(shape, before, `${shape.type} descriptor must remain immutable`);
  }
});

test('hostile attack collision rejects polluted or non-finite geometry without throwing', () => {
  const target = { x: 0, y: 0, w: 10, h: 10 };
  const revokedShapes = Proxy.revocable([], {});
  revokedShapes.revoke();
  const invalidEntities = [
    { collisionShapes: [{ type: 'circle', x: 0, y: 0, radius: Number.NaN }] },
    { collisionShapes: [{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, width: -1 }] },
    { collisionShapes: [{ type: 'ring', x: 0, y: 0, innerRadius: 12, radius: 8 }] },
    { collisionShapes: Array.from({ length: 9 }, () => ({ type: 'circle', x: 0, y: 0, radius: 1 })) },
    { collisionShapes: new Proxy([], { get() { throw new Error('polluted array'); } }) },
    { collisionShapes: revokedShapes.proxy },
    Object.defineProperty({}, 'collisionShapes', { get() { throw new Error('polluted'); } })
  ];

  for (const entity of invalidEntities) {
    assert.doesNotThrow(() => hostileAttackIntersectsRect(entity, target));
    assert.equal(hostileAttackIntersectsRect(entity, target), false);
  }
  assert.equal(hostileAttackIntersectsRect({ x: 0, y: 0, width: 10, height: 10 }, { x: 0, y: 0, width: 0, height: 10 }), false);
  assert.equal(hostileAttackIntersectsRect(
    { x: Number.MAX_VALUE, y: 0, width: Number.MAX_VALUE, height: 10 },
    { x: 0, y: 0, width: 10, height: 10 }
  ), false);
});

test('hostile attack collision rejects degenerate shape descriptors', () => {
  const fixtures = [
    [{ type: 'rect', x: 0, y: 0, width: 0, height: 10 }, { x: 0, y: 0, width: 2, height: 2 }],
    [{ type: 'rect', x: 0, y: 0, width: 10, height: -1 }, { x: 0, y: 0, width: 2, height: 2 }],
    [{ type: 'line', x1: 5, y1: 5, x2: 5, y2: 5, width: 2 }, { x: 4, y: 4, width: 2, height: 2 }],
    [{ type: 'line', x1: 0, y1: 5, x2: 10, y2: 5, width: 0 }, { x: 4, y: 4, width: 2, height: 2 }],
    [{ type: 'circle', x: 5, y: 5, radius: 0 }, { x: 4, y: 4, width: 2, height: 2 }],
    [{ type: 'ring', x: 0, y: 0, innerRadius: 0, radius: 0 }, { x: -1, y: -1, width: 2, height: 2 }],
    [{ type: 'ring', x: 0, y: 0, innerRadius: 10, radius: 10 }, { x: 9, y: -1, width: 2, height: 2 }],
    [{ type: 'ring', x: 0, y: 0, innerRadius: -1, radius: 10 }, { x: 9, y: -1, width: 2, height: 2 }],
    [{ type: 'sector-complement', x: 5, y: 5, radius: 0, safeAngle: Math.PI, safeRadians: 1 }, { x: 4, y: 4, width: 2, height: 2 }],
    [{ type: 'sector-complement', x: 0, y: 0, radius: 20, safeAngle: 0, safeRadians: 0 }, { x: -1, y: 9, width: 2, height: 2 }]
  ];

  for (const [shape, target] of fixtures) {
    assert.equal(hostileAttackIntersectsRect({ collisionShapes: [shape] }, target), false, JSON.stringify(shape));
  }
});

test('hostile attack collision validates every descriptor before accepting any hit', () => {
  const target = { x: 4, y: 4, width: 2, height: 2 };
  const hit = { type: 'circle', x: 5, y: 5, radius: 10 };
  const invalid = { type: 'circle', x: 5, y: 5, radius: Number.NaN };
  const throwing = Object.defineProperty({ type: 'circle', x: 5, y: 5 }, 'radius', {
    enumerable: true,
    get() {
      throw new Error('polluted descriptor');
    }
  });
  let writes = 0;
  const proxied = new Proxy({ type: 'circle', x: 5, y: 5, radius: 10 }, {
    get(targetObject, property, receiver) {
      if (property === 'radius') throw new Error('polluted proxy');
      return Reflect.get(targetObject, property, receiver);
    },
    set() {
      writes += 1;
      return false;
    }
  });

  for (const shapes of [
    [hit, invalid],
    [invalid, hit],
    [hit, throwing],
    [hit, proxied]
  ]) {
    assert.doesNotThrow(() => hostileAttackIntersectsRect({ collisionShapes: shapes }, target));
    assert.equal(hostileAttackIntersectsRect({ collisionShapes: shapes }, target), false);
  }
  assert.equal(writes, 0, 'validation must never mutate descriptor inputs');
});

test('hostile attack collision ignores empty wall edges while retaining live danger rectangles', () => {
  const edgeWall = {
    collisionShapes: [
      { type: 'rect', x: 100, y: 0, width: 20, height: 0 },
      { type: 'rect', x: 100, y: 80, width: 20, height: 520 }
    ]
  };
  const secondDangerRect = { x: 105, y: 100, width: 10, height: 10 };

  assert.equal(hostileAttackIntersectsRect(edgeWall, secondDangerRect), true);
  assert.equal(hostileAttackIntersectsRect({
    collisionShapes: [{ type: 'rect', x: 0, y: 0, width: 0, height: 10 }]
  }, { x: 0, y: 0, width: 5, height: 5 }), false, 'all-empty descriptors have no collision');
  assert.equal(hostileAttackIntersectsRect({
    collisionShapes: [
      { type: 'rect', x: 0, y: 0, width: -1, height: 10 },
      { type: 'rect', x: 100, y: 80, width: 20, height: 520 }
    ]
  }, secondDangerRect), false, 'negative geometry still invalidates the whole shape array');
});

test('parry removes only hostile parry counters while preserving legacy parry behavior', () => {
  const parry = makeHostileAttack({ attackEntityId: 'parry', counterKind: 'parry', parryable: true });
  const dodge = makeHostileAttack({ attackEntityId: 'dodge', counterKind: 'dodge', parryable: true });
  const reposition = makeHostileAttack({ attackEntityId: 'reposition', counterKind: 'reposition', parryable: true });
  const blockedParry = makeHostileAttack({ attackEntityId: 'blocked', counterKind: 'parry', parryable: false });
  const removedParry = makeHostileAttack({ attackEntityId: 'removed', counterKind: 'parry', parryable: true, removed: true });
  const legacy = { x: 10, y: 10, width: 20, height: 20, collides: true, parryable: true };
  const enemyProjectiles = [parry, dodge, reposition, blockedParry, removedParry, legacy];
  const hostileRemoved = [];
  const parried = [];

  const outcome = resolveProjectileParries({
    playerProjectiles: [makeParryBlade()],
    enemyProjectiles,
    onHostileRemoved: (entity, reason) => hostileRemoved.push([entity.attackEntityId, reason]),
    onParry: ({ hostileProjectile }) => parried.push(hostileProjectile)
  });

  assert.equal(outcome.parriedCount, 2, 'one hostile parry counter and one legacy projectile are parried');
  assert.deepEqual(hostileRemoved, [['parry', 'parried']]);
  assert.deepEqual(parried, [legacy, parry]);
  assert.equal(parry.removed, true);
  assert.equal(Object.hasOwn(legacy, 'removed'), false, 'legacy parry must not gain hostile lifecycle state');
  assert.deepEqual(enemyProjectiles, [dodge, reposition, blockedParry, removedParry]);
});

test('hostile parry removal is exactly-once under callback reentry', () => {
  const hostile = makeHostileAttack();
  const blade = makeParryBlade();
  const enemyProjectiles = [hostile];
  const removals = [];
  const options = {
    playerProjectiles: [blade],
    enemyProjectiles,
    onHostileRemoved(entity, reason) {
      removals.push([entity, reason]);
      resolveProjectileParries(options);
    }
  };

  resolveProjectileParries(options);

  assert.equal(removals.length, 1);
  assert.strictEqual(removals[0][0], hostile);
  assert.equal(removals[0][1], 'parried');
  assert.equal(enemyProjectiles.length, 0);
});

test('legacy parry callback reentry removes and empowers exactly once without hostile state', () => {
  const legacy = { x: 10, y: 10, width: 20, height: 20, collides: true, parryable: true };
  const blade = makeParryBlade();
  const enemyProjectiles = [legacy];
  let callbacks = 0;
  const options = {
    playerProjectiles: [blade],
    enemyProjectiles,
    onParry() {
      callbacks += 1;
      resolveProjectileParries(options);
    }
  };

  const outcome = resolveProjectileParries(options);

  assert.deepEqual(outcome, { parriedCount: 1, empoweredBlades: 1 });
  assert.equal(callbacks, 1);
  assert.equal(enemyProjectiles.length, 0);
  assert.equal(Object.hasOwn(legacy, 'removed'), false);
  assert.equal(blade.parriedProjectileCount, 1);
  assert.equal(blade.damage, 13);
});

test('persistent hostile hits obey cooldown and spend hit budget only on non-ignored outcomes', () => {
  const zone = makeHostileAttack({
    primitive: 'zone',
    counterKind: 'reposition',
    parryable: false,
    consumeOnHit: false,
    remainingHits: 3,
    hitCooldownMs: 100
  });
  const player = makeDamageablePlayer();
  const progression = { shieldCharges: 0 };
  const enemyProjectiles = [zone];
  const damaged = [];
  const shielded = [];
  const hit = (nowMs) => resolveIncomingDamage({
    player,
    progression,
    enemies: [],
    enemyProjectiles,
    boss: null,
    nowMs,
    onDamage: (_target, outcome) => damaged.push(outcome.result),
    onShielded: (_target, outcome) => shielded.push(outcome.result)
  });

  hit(0);
  assert.equal(player.health, 90);
  assert.equal(zone.remainingHits, 2);
  assert.equal(zone.nextPlayerHitMs, 100);

  player.invulnerableMs = 0;
  hit(0);
  assert.equal(player.health, 90, 'same-timestamp overlap is blocked by hostile cooldown');
  assert.equal(zone.remainingHits, 2);

  player.invulnerableMs = 50;
  hit(100);
  assert.equal(zone.remainingHits, 2, 'invulnerability ignores do not spend the hit budget');
  assert.equal(zone.nextPlayerHitMs, 100);

  player.invulnerableMs = 0;
  player.shieldCharges = 1;
  progression.shieldCharges = 1;
  hit(100);
  assert.equal(zone.remainingHits, 1, 'shielded is a real, non-ignored hit');
  assert.equal(zone.nextPlayerHitMs, 200);

  player.invulnerableMs = 0;
  hit(200);
  assert.equal(player.health, 80);
  assert.equal(zone.remainingHits, 0);
  assert.equal(zone.damageExhausted, true);
  assert.equal(zone.collides, false);
  assert.deepEqual(enemyProjectiles, [zone], 'persistent hostile entity stays for visuals after exhaustion');
  assert.deepEqual(damaged, ['damaged', 'damaged']);
  assert.deepEqual(shielded, ['shielded']);
});

test('non-finite combat clocks cannot poison persistent hostile cooldowns', () => {
  const zone = makeHostileAttack({ consumeOnHit: false, remainingHits: 2, hitCooldownMs: 100 });
  const player = makeDamageablePlayer();
  const options = {
    player,
    progression: { shieldCharges: 0 },
    enemies: [],
    enemyProjectiles: [zone],
    boss: null,
    nowMs: Number.NaN
  };

  resolveIncomingDamage(options);
  assert.equal(zone.nextPlayerHitMs, 100);
  player.invulnerableMs = 0;
  resolveIncomingDamage(options);
  assert.equal(player.health, 90);
  assert.equal(zone.remainingHits, 1);
});

test('five-hit hostile zone cannot exceed its authored action damage share', () => {
  const source = { id: 'source-budget', x: 0, y: 0, width: 20, height: 20, damage: 100 };
  const frame = { projectiles: [], sources: [source] };
  const spawned = spawnHostileActionEntities({
    source,
    profile: { id: 'fixture-profile' },
    pattern: { id: 'fixture-pattern', threatCost: 1, fullScreen: false },
    action: {
      primitive: 'zone',
      counterKind: 'reposition',
      visualKind: 'fixture-zone',
      damageShare: 0.5,
      maxHits: 5,
      params: { shape: 'circle', radius: 30, activeMs: 1000, pulseMs: 100, pulseActiveMs: 100 }
    },
    actionIndex: 0,
    state: { castId: 'cast-budget', targetSnapshot: { x: 20, y: 20 }, history: [], liveTags: [] },
    frame,
    allocateEntityId: () => 'budget-zone'
  });
  frame.projectiles.push(...spawned);
  assert.equal(commitHostileSpawnReservation(spawned), true);
  const zone = spawned[0];
  zone.collides = true;
  zone.collisionShapes = [{ type: 'circle', x: 20, y: 20, radius: 30 }];
  zone.hitCooldownMs = 0;

  const player = makeDamageablePlayer({ health: 1000, startingHealth: 1000 });
  const progression = { shieldCharges: 0 };
  player.invulnerableMs = 10;
  resolveIncomingDamage({ player, progression, enemies: [], enemyProjectiles: frame.projectiles, boss: null, nowMs: 0 });
  assert.equal(zone.remainingHits, 5, 'ignored overlap leaves the authored budget untouched');

  for (let hit = 0; hit < 5; hit += 1) {
    player.invulnerableMs = 0;
    resolveIncomingDamage({ player, progression, enemies: [], enemyProjectiles: frame.projectiles, boss: null, nowMs: hit });
  }

  assert.equal(zone.damage, 10);
  assert.equal(player.startingHealth - player.health, source.damage * 0.5);
  assert.equal(zone.remainingHits, 0);
  player.invulnerableMs = 0;
  resolveIncomingDamage({ player, progression, enemies: [], enemyProjectiles: frame.projectiles, boss: null, nowMs: 99 });
  assert.equal(player.startingHealth - player.health, source.damage * 0.5, 'exhausted zone cannot exceed its action share');

  delete zone.damageExhausted;
  zone.collides = true;
  player.invulnerableMs = 0;
  resolveIncomingDamage({ player, progression, enemies: [], enemyProjectiles: frame.projectiles, boss: null, nowMs: 100 });
  assert.equal(player.startingHealth - player.health, source.damage * 0.5, 'zero remaining hits enforce the budget even if an exhaustion flag is lost');
});

test('consuming hostile hit removes and notifies once while legacy projectile behavior stays intact', () => {
  const hostile = makeHostileAttack();
  const player = makeDamageablePlayer();
  const enemyProjectiles = [hostile];
  const removals = [];
  const hostileOptions = {
    player,
    progression: { shieldCharges: 0 },
    enemies: [],
    enemyProjectiles,
    boss: null,
    nowMs: 0,
    onHostileRemoved(entity, reason) {
      removals.push([entity, reason]);
      resolveIncomingDamage(hostileOptions);
    }
  };

  resolveIncomingDamage(hostileOptions);
  assert.equal(hostile.removed, true);
  assert.equal(hostile.remainingHits, 0);
  assert.equal(enemyProjectiles.length, 0);
  assert.deepEqual(removals, [[hostile, 'hit']]);

  const legacy = { x: 10, y: 10, width: 20, height: 20, damage: 4, consumeOnHit: false };
  player.invulnerableMs = 0;
  const legacyProjectiles = [legacy];
  resolveIncomingDamage({
    player,
    progression: { shieldCharges: 0 },
    enemies: [],
    enemyProjectiles: legacyProjectiles,
    boss: null,
    onHostileRemoved: () => removals.push(['legacy'])
  });
  assert.equal(legacyProjectiles.length, 0);
  assert.equal(legacy.removed, undefined);
  assert.equal(removals.length, 1);
});

test('hostile attachments absorb player projectiles before enemies and destroy exactly once', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 5,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  const enemy = { x: 10, y: 10, width: 20, height: 20, health: 20, maxHealth: 20 };
  const bullet = { x: 15, y: 15, width: 5, height: 5, damage: 5, pierceLeft: 1, collides: true };
  const projectiles = [bullet];
  const enemyProjectiles = [attachment];
  const damaged = [];
  const destroyed = [];
  const options = {
    projectiles,
    enemyProjectiles,
    enemies: [enemy],
    boss: null,
    onHostileAttachmentDamaged: (...event) => {
      damaged.push(event);
      resolvePlayerProjectileHits(options);
    },
    onHostileAttachmentDestroyed: (...event) => {
      destroyed.push(event);
      resolvePlayerProjectileHits(options);
    }
  };

  resolvePlayerProjectileHits(options);

  assert.equal(attachment.remainingHealth, 0);
  assert.equal(attachment.removed, true);
  assert.equal(attachment.expired, true);
  assert.equal(attachment.expiredReason, 'attachment-destroyed');
  assert.equal(attachment.collides, false);
  assert.deepEqual(attachment.collisionShapes, []);
  assert.equal(enemy.health, 20, 'depleted projectile cannot continue into the enemy');
  assert.equal(projectiles.length, 0);
  assert.deepEqual(damaged, [[attachment, 5, bullet]]);
  assert.deepEqual(destroyed, [[attachment, bullet]]);

  resolvePlayerProjectileHits({
    projectiles: [{ x: 15, y: 15, width: 5, height: 5, damage: 5, pierceLeft: 1 }],
    enemyProjectiles,
    enemies: [],
    boss: null,
    onHostileAttachmentDamaged: (...event) => damaged.push(event),
    onHostileAttachmentDestroyed: (...event) => destroyed.push(event)
  });
  assert.equal(damaged.length, 1, 'removed attachment cannot be damaged again');
  assert.equal(destroyed.length, 1, 'removed attachment cannot notify destruction again');
});

test('attachment destroyed callback cannot make another initial projectile hit an enemy twice', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 5,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  const enemy = { x: 10, y: 10, width: 20, height: 20, health: 100, maxHealth: 100 };
  const piercingBullet = { x: 15, y: 15, width: 5, height: 5, damage: 10, pierceLeft: 2 };
  const destroyingBullet = { x: 15, y: 15, width: 5, height: 5, damage: 5, pierceLeft: 1 };
  const options = {
    projectiles: [piercingBullet, destroyingBullet],
    enemyProjectiles: [attachment],
    enemies: [enemy],
    boss: null,
    onHostileAttachmentDestroyed() {
      resolvePlayerProjectileHits(options);
    }
  };

  resolvePlayerProjectileHits(options);

  assert.equal(enemy.health, 90);
  assert.equal(piercingBullet.pierceLeft, 1);
});

test('attachment damaged callback cannot reprocess initial projectiles through a new array wrapper', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 100,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  const enemy = { x: 10, y: 10, width: 20, height: 20, health: 100, maxHealth: 100 };
  const bullets = [
    { x: 15, y: 15, width: 5, height: 5, damage: 10, pierceLeft: 2 },
    { x: 15, y: 15, width: 5, height: 5, damage: 10, pierceLeft: 2 }
  ];
  let reentered = false;
  let damaged = 0;
  const options = {
    projectiles: bullets,
    enemyProjectiles: [attachment],
    enemies: [enemy],
    boss: null,
    onHostileAttachmentDamaged() {
      damaged += 1;
      if (reentered) return;
      reentered = true;
      resolvePlayerProjectileHits({ ...options, projectiles: [...bullets] });
    }
  };

  resolvePlayerProjectileHits(options);

  assert.equal(attachment.remainingHealth, 80);
  assert.equal(enemy.health, 80);
  assert.equal(damaged, 2);
  assert.equal(bullets.length, 0);
});

test('attachment callback may process a genuinely new projectile without the outer batch repeating it', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 100,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  const enemy = { x: 10, y: 10, width: 20, height: 20, health: 100, maxHealth: 100 };
  const initialBullet = { x: 15, y: 15, width: 5, height: 5, damage: 10, pierceLeft: 2 };
  const newBullet = { x: 15, y: 15, width: 5, height: 5, damage: 10, pierceLeft: 2 };
  const projectiles = [initialBullet];
  let added = false;
  const options = {
    projectiles,
    enemyProjectiles: [attachment],
    enemies: [enemy],
    boss: null,
    onHostileAttachmentDamaged() {
      if (added) return;
      added = true;
      projectiles.push(newBullet);
      resolvePlayerProjectileHits(options);
    }
  };

  resolvePlayerProjectileHits(options);

  assert.equal(attachment.remainingHealth, 80);
  assert.equal(enemy.health, 80);
  assert.equal(projectiles.length, 0);
});

test('attachment callback exceptions release projectile ownership for a later combat pass', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 100,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  const bullet = { x: 15, y: 15, width: 5, height: 5, damage: 10, pierceLeft: 3 };
  const projectiles = [bullet];
  const options = {
    projectiles,
    enemyProjectiles: [attachment],
    enemies: [],
    boss: null,
    onHostileAttachmentDamaged() {
      throw new Error('callback failure');
    }
  };

  assert.throws(() => resolvePlayerProjectileHits(options), /callback failure/);
  assert.equal(attachment.remainingHealth, 90);
  options.onHostileAttachmentDamaged = undefined;
  resolvePlayerProjectileHits(options);

  assert.equal(attachment.remainingHealth, 80);
  assert.equal(bullet.pierceLeft, 1);
});

test('destroyed attachment notifies both callbacks even when each callback throws', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 5,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  const bullet = { x: 15, y: 15, width: 5, height: 5, damage: 5, pierceLeft: 2 };
  const projectiles = [bullet];
  const enemies = [];
  const events = [];
  const damageError = new Error('damage callback failure');
  const destroyError = new Error('destroy callback failure');
  const options = {
    projectiles,
    enemyProjectiles: [attachment],
    enemies,
    boss: null,
    onHostileAttachmentDamaged() {
      events.push('damaged');
      throw damageError;
    },
    onHostileAttachmentDestroyed() {
      events.push('destroyed');
      throw destroyError;
    }
  };

  assert.throws(() => resolvePlayerProjectileHits(options), (error) => error === damageError);
  assert.deepEqual(events, ['damaged', 'destroyed']);
  assert.equal(attachment.remainingHealth, 0);
  assert.equal(attachment.removed, true);

  const enemy = { x: 10, y: 10, width: 20, height: 20, health: 10, maxHealth: 10 };
  enemies.push(enemy);
  resolvePlayerProjectileHits(options);
  assert.equal(enemy.health, 5, 'finally releases the surviving projectile for the next pass');
  assert.deepEqual(events, ['damaged', 'destroyed'], 'destroyed attachment cannot notify again');
});

test('hostile attachments ignore non-positive or non-finite projectile damage completely', () => {
  for (const damage of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
    const attachment = makeHostileAttack({
      primitive: 'attachment',
      consumeOnHit: false,
      collides: false,
      remainingHealth: 10,
      collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
    });
    const bullet = { x: 15, y: 15, width: 5, height: 5, damage, pierceLeft: 2 };
    const projectiles = [bullet];
    let damaged = 0;
    let destroyed = 0;

    resolvePlayerProjectileHits({
      projectiles,
      enemyProjectiles: [attachment],
      enemies: [],
      boss: null,
      onHostileAttachmentDamaged: () => { damaged += 1; },
      onHostileAttachmentDestroyed: () => { destroyed += 1; }
    });

    assert.equal(attachment.remainingHealth, 10, String(damage));
    assert.equal(bullet.pierceLeft, 2, String(damage));
    assert.equal(bullet.hitTimes, undefined, String(damage));
    assert.deepEqual(projectiles, [bullet], String(damage));
    assert.equal(damaged, 0, String(damage));
    assert.equal(destroyed, 0, String(damage));
  }
});

test('fractional attachment damage reaches reliable zero without killing genuine small health', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 1,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  const projectiles = Array.from({ length: 10 }, () => ({
    x: 15, y: 15, width: 5, height: 5, damage: 0.1, pierceLeft: 1
  }));
  let destroyed = 0;

  resolvePlayerProjectileHits({
    projectiles,
    enemyProjectiles: [attachment],
    enemies: [],
    boss: null,
    onHostileAttachmentDestroyed: () => { destroyed += 1; }
  });

  assert.equal(attachment.remainingHealth, 0);
  assert.equal(destroyed, 1);

  const smallAttachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 1e-9,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  let smallDestroyed = 0;
  resolvePlayerProjectileHits({
    projectiles: [{ x: 15, y: 15, width: 5, height: 5, damage: 4e-10, pierceLeft: 1 }],
    enemyProjectiles: [smallAttachment],
    enemies: [],
    boss: null,
    onHostileAttachmentDestroyed: () => { smallDestroyed += 1; }
  });

  assert.ok(smallAttachment.remainingHealth > 5.9e-10);
  assert.notEqual(smallAttachment.removed, true);
  assert.equal(smallDestroyed, 0);
});

test('piercing player projectile can continue from an attachment into an enemy', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 20,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  const enemy = { x: 10, y: 10, width: 20, height: 20, health: 20, maxHealth: 20 };
  const bullet = { x: 15, y: 15, width: 5, height: 5, damage: 5, pierceLeft: 2, collides: true };
  const projectiles = [bullet];
  const damaged = [];

  resolvePlayerProjectileHits({
    projectiles,
    enemyProjectiles: [attachment],
    enemies: [enemy],
    boss: null,
    onHostileAttachmentDamaged: (...event) => damaged.push(event)
  });

  assert.equal(attachment.remainingHealth, 15);
  assert.equal(enemy.health, 15);
  assert.equal(bullet.pierceLeft, 0);
  assert.equal(projectiles.length, 0);
  assert.deepEqual(damaged, [[attachment, 5, bullet]]);
});

test('multiple player projectiles cannot destroy one hostile attachment twice in the same frame', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 5,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  const projectiles = [
    { x: 15, y: 15, width: 5, height: 5, damage: 5, pierceLeft: 1 },
    { x: 15, y: 15, width: 5, height: 5, damage: 5, pierceLeft: 1 }
  ];
  const destroyed = [];

  resolvePlayerProjectileHits({
    projectiles,
    enemyProjectiles: [attachment],
    enemies: [],
    boss: null,
    onHostileAttachmentDestroyed: (...event) => destroyed.push(event)
  });

  assert.equal(destroyed.length, 1);
  assert.strictEqual(destroyed[0][0], attachment);
  assert.equal(projectiles.length, 1, 'the second projectile keeps flying after the attachment is already gone');
});

test('geometric player projectiles can damage hostile attachments without a rectangle body', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 5,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 10 }]
  });
  const line = {
    shape: 'line',
    startX: 0,
    startY: 20,
    endX: 40,
    endY: 20,
    lineWidth: 4,
    damage: 5,
    pierceLeft: 1,
    collides: true
  };

  resolvePlayerProjectileHits({
    projectiles: [line],
    enemyProjectiles: [attachment],
    enemies: [],
    boss: null
  });

  assert.equal(attachment.remainingHealth, 0);
  assert.equal(attachment.removed, true);
});

test('line arc and zone projectiles cannot hit attachments through only a large bounding box', () => {
  const projectiles = [
    {
      shape: 'line',
      x: 0, y: 0, width: 100, height: 100,
      startX: 0, startY: 0, endX: 100, endY: 100, lineWidth: 4,
      damage: 5, pierceLeft: 1
    },
    {
      shape: 'arc',
      x: 0, y: 0, width: 100, height: 100,
      centerX: 50, centerY: 50, arcRadius: 100, angle: 0, arcWidth: 0.1,
      damage: 5, pierceLeft: 1
    },
    {
      x: 0, y: 0, width: 100, height: 100,
      zoneRadius: 10, zoneTickMs: 100, zonePulseLimit: 1,
      zonePulseCount: 0, lastZonePulseAt: -Infinity, ageMs: 0,
      damage: 5, pierceLeft: 999
    }
  ];

  for (const projectile of projectiles) {
    const attachment = makeHostileAttack({
      primitive: 'attachment',
      consumeOnHit: false,
      collides: false,
      x: 90,
      y: 10,
      width: 10,
      height: 10,
      remainingHealth: 20,
      collisionShapes: [{ type: 'circle', x: 95, y: 15, radius: 10 }]
    });
    const liveProjectiles = [projectile];

    resolvePlayerProjectileHits({
      projectiles: liveProjectiles,
      enemyProjectiles: [attachment],
      enemies: [],
      boss: null
    });

    assert.equal(attachment.remainingHealth, 20, projectile.shape ?? 'zone');
    assert.equal(projectile.pierceLeft, projectile.zoneRadius ? 999 : 1, projectile.shape ?? 'zone');
  }
});

test('one zone pulse damages every overlapping attachment and enemy exactly once without spending pierce', () => {
  const attachments = [
    makeHostileAttack({
      attackEntityId: 'attachment-a', primitive: 'attachment', consumeOnHit: false, collides: false,
      x: 10, y: 10, width: 20, height: 20, remainingHealth: 20,
      collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 10 }]
    }),
    makeHostileAttack({
      attackEntityId: 'attachment-b', primitive: 'attachment', consumeOnHit: false, collides: false,
      x: 20, y: 10, width: 20, height: 20, remainingHealth: 20,
      collisionShapes: [{ type: 'circle', x: 30, y: 20, radius: 10 }]
    })
  ];
  const enemy = { x: 10, y: 10, width: 20, height: 20, health: 20, maxHealth: 20 };
  const zone = {
    x: 0, y: 0, width: 50, height: 40,
    zoneRadius: 40,
    zoneTickMs: 100,
    zonePulseLimit: 2,
    zonePulseCount: 0,
    lastZonePulseAt: -Infinity,
    ageMs: 100,
    damage: 5,
    pierceLeft: 1
  };
  const projectiles = [zone];

  resolvePlayerProjectileHits({ projectiles, enemyProjectiles: attachments, enemies: [enemy], boss: null });

  assert.deepEqual(attachments.map((attachment) => attachment.remainingHealth), [15, 15]);
  assert.equal(enemy.health, 15);
  assert.equal(zone.pierceLeft, 1);
  assert.deepEqual(projectiles, [zone]);

  resolvePlayerProjectileHits({ projectiles, enemyProjectiles: attachments, enemies: [enemy], boss: null });
  assert.deepEqual(attachments.map((attachment) => attachment.remainingHealth), [15, 15]);
  assert.equal(enemy.health, 15);
});

test('zone attachment pulse keeps its entry snapshot when callbacks reorder candidates', () => {
  const attachments = ['a', 'b', 'c'].map((id) => makeHostileAttack({
    attackEntityId: `attachment-${id}`,
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 20,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 10 }]
  }));
  const initialAttachments = [...attachments];
  const zone = {
    x: 0, y: 0, width: 40, height: 40,
    zoneRadius: 40, zoneTickMs: 100, zonePulseLimit: 1,
    zonePulseCount: 0, lastZonePulseAt: -Infinity, ageMs: 0,
    damage: 5, pierceLeft: 1
  };
  let reordered = false;

  resolvePlayerProjectileHits({
    projectiles: [zone],
    enemyProjectiles: attachments,
    enemies: [],
    boss: null,
    onHostileAttachmentDamaged() {
      if (reordered) return;
      reordered = true;
      attachments.reverse();
    }
  });

  assert.deepEqual(initialAttachments.map((attachment) => attachment.remainingHealth), [15, 15, 15]);
  assert.equal(zone.zonePulseCount, 1);
});

test('zone attachment pulse stops when its callback removes the zone projectile', () => {
  const attachments = ['a', 'b', 'c'].map((id) => makeHostileAttack({
    attackEntityId: `attachment-${id}`,
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 20,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 10 }]
  }));
  const enemy = { x: 10, y: 10, width: 20, height: 20, health: 20, maxHealth: 20 };
  const zone = {
    x: 0, y: 0, width: 40, height: 40,
    zoneRadius: 40, zoneTickMs: 100, zonePulseLimit: 1,
    zonePulseCount: 0, lastZonePulseAt: -Infinity, ageMs: 0,
    damage: 5, pierceLeft: 1
  };
  const projectiles = [zone];

  resolvePlayerProjectileHits({
    projectiles,
    enemyProjectiles: attachments,
    enemies: [enemy],
    boss: null,
    onHostileAttachmentDamaged() {
      projectiles.splice(projectiles.indexOf(zone), 1);
    }
  });

  assert.equal(attachments.filter((attachment) => attachment.remainingHealth === 15).length, 1);
  assert.equal(attachments.filter((attachment) => attachment.remainingHealth === 20).length, 2);
  assert.equal(enemy.health, 20);
  assert.equal(zone.zonePulseCount, 0);
  assert.deepEqual(projectiles, []);
});

test('zone attachment pulse defers attachments inserted by callbacks until a later pulse', () => {
  const attachments = ['a', 'b', 'c'].map((id) => makeHostileAttack({
    attackEntityId: `attachment-${id}`,
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 20,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 10 }]
  }));
  const initialAttachments = [...attachments];
  const inserted = makeHostileAttack({
    attackEntityId: 'attachment-inserted',
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    remainingHealth: 20,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 10 }]
  });
  const zone = {
    x: 0, y: 0, width: 40, height: 40,
    zoneRadius: 40, zoneTickMs: 100, zonePulseLimit: 1,
    zonePulseCount: 0, lastZonePulseAt: -Infinity, ageMs: 0,
    damage: 5, pierceLeft: 1
  };
  let insertedDuringPulse = false;

  resolvePlayerProjectileHits({
    projectiles: [zone],
    enemyProjectiles: attachments,
    enemies: [],
    boss: null,
    onHostileAttachmentDamaged() {
      if (insertedDuringPulse) return;
      insertedDuringPulse = true;
      attachments.unshift(inserted);
    }
  });

  assert.deepEqual(initialAttachments.map((attachment) => attachment.remainingHealth), [15, 15, 15]);
  assert.equal(inserted.remainingHealth, 20);
  assert.equal(zone.zonePulseCount, 1);
});

test('zone attachment ledger resumes an interrupted pulse without damaging one attachment twice', () => {
  const attachments = [
    makeHostileAttack({
      attackEntityId: 'attachment-a', primitive: 'attachment', consumeOnHit: false, collides: false,
      x: 10, y: 10, width: 20, height: 20, remainingHealth: 20,
      collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 10 }]
    }),
    makeHostileAttack({
      attackEntityId: 'attachment-b', primitive: 'attachment', consumeOnHit: false, collides: false,
      x: 20, y: 10, width: 20, height: 20, remainingHealth: 20,
      collisionShapes: [{ type: 'circle', x: 30, y: 20, radius: 10 }]
    })
  ];
  const enemy = { x: 10, y: 10, width: 20, height: 20, health: 20, maxHealth: 20 };
  const zone = {
    x: 0, y: 0, width: 50, height: 40,
    zoneRadius: 40, zoneTickMs: 100, zonePulseLimit: 1,
    zonePulseCount: 0, lastZonePulseAt: -Infinity, ageMs: 100,
    damage: 5, pierceLeft: 1
  };
  const options = {
    projectiles: [zone], enemyProjectiles: attachments, enemies: [enemy], boss: null,
    onHostileAttachmentDamaged() {
      throw new Error('interrupt pulse');
    }
  };

  assert.throws(() => resolvePlayerProjectileHits(options), /interrupt pulse/);
  assert.deepEqual(attachments.map((attachment) => attachment.remainingHealth), [20, 15]);
  options.onHostileAttachmentDamaged = undefined;
  resolvePlayerProjectileHits(options);

  assert.deepEqual(attachments.map((attachment) => attachment.remainingHealth), [15, 15]);
  assert.equal(enemy.health, 15);
  assert.equal(zone.zonePulseCount, 1);
});

test('nested attachment callback cannot make an already defeated boss take direct damage twice', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment', consumeOnHit: false, collides: false, remainingHealth: 100,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  const boss = { x: 10, y: 10, width: 20, height: 20, health: 5, maxHealth: 5 };
  const outerBullet = { x: 15, y: 15, width: 5, height: 5, damage: 1, pierceLeft: 2 };
  const projectiles = [outerBullet];
  let defeated = 0;
  let nested = false;
  const onBossDefeated = () => { defeated += 1; };
  const options = {
    projectiles,
    enemyProjectiles: [attachment],
    enemies: [],
    boss,
    onBossDefeated,
    onHostileAttachmentDamaged() {
      if (nested) return;
      nested = true;
      resolvePlayerProjectileHits({
        projectiles: [{ x: 15, y: 15, width: 5, height: 5, damage: 5, pierceLeft: 1 }],
        enemyProjectiles: [],
        enemies: [],
        boss,
        onBossDefeated
      });
    }
  };

  resolvePlayerProjectileHits(options);

  assert.equal(boss.health, 0);
  assert.equal(defeated, 1);
  assert.equal(outerBullet.pierceLeft, 1);
  assert.deepEqual(projectiles, [outerBullet]);
});

test('nested attachment callback cannot make an already defeated boss take zone damage twice', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment', consumeOnHit: false, collides: false, remainingHealth: 100,
    collisionShapes: [{ type: 'circle', x: 20, y: 20, radius: 12 }]
  });
  const boss = { x: 10, y: 10, width: 20, height: 20, health: 5, maxHealth: 5 };
  const zone = {
    x: 0, y: 0, width: 40, height: 40,
    zoneRadius: 30, zoneTickMs: 100, zonePulseLimit: 1,
    zonePulseCount: 0, lastZonePulseAt: -Infinity, ageMs: 0,
    damage: 5, pierceLeft: 999
  };
  let defeated = 0;
  let nested = false;
  const onBossDefeated = () => { defeated += 1; };
  const options = {
    projectiles: [zone],
    enemyProjectiles: [attachment],
    enemies: [],
    boss,
    onBossDefeated,
    onHostileAttachmentDamaged() {
      if (nested) return;
      nested = true;
      resolvePlayerProjectileHits({
        projectiles: [{ x: 15, y: 15, width: 5, height: 5, damage: 5, pierceLeft: 1 }],
        enemyProjectiles: [],
        enemies: [],
        boss,
        onBossDefeated
      });
    }
  };

  resolvePlayerProjectileHits(options);

  assert.equal(boss.health, 0);
  assert.equal(defeated, 1);
});

test('direct blast and zone paths reject non-finite boss health without reporting defeat', () => {
  const runPath = (path, health) => {
    const boss = { x: 10, y: 10, width: 20, height: 20, health, maxHealth: 20 };
    const enemies = [];
    let projectile;
    if (path === 'zone') {
      projectile = {
        x: 0, y: 0, width: 40, height: 40,
        zoneRadius: 40, zoneTickMs: 100, zonePulseLimit: 1,
        zonePulseCount: 0, lastZonePulseAt: -Infinity, ageMs: 0,
        damage: 5, pierceLeft: 1
      };
    } else {
      projectile = {
        x: 15, y: 15, width: 5, height: 5,
        damage: 5, pierceLeft: 1,
        ...(path === 'blast' ? { blastRadius: 40 } : {})
      };
      if (path === 'blast') {
        enemies.push({ x: 10, y: 10, width: 20, height: 20, health: 20, maxHealth: 20 });
      }
    }
    let callbacks = 0;
    const result = resolvePlayerProjectileHits({
      projectiles: [projectile],
      enemyProjectiles: [],
      enemies,
      boss,
      onBossDefeated() {
        callbacks += 1;
      }
    });
    return { boss, callbacks, result };
  };

  for (const path of ['direct', 'blast', 'zone']) {
    for (const health of [Number.NaN, Infinity, -Infinity]) {
      const outcome = runPath(path, health);
      assert.equal(outcome.result.bossDefeated, false, `${path} ${health}`);
      assert.equal(Object.is(outcome.boss.health, health), true, `${path} preserves ${health}`);
      assert.equal(outcome.callbacks, 0, `${path} ${health} callback`);
    }

    const defeated = runPath(path, 0);
    assert.equal(defeated.result.bossDefeated, true, `${path} zero health`);
    assert.equal(defeated.callbacks, 0, `${path} zero health callback`);
  }
});

test('delayed player zones cannot damage hostile attachments before their pulse activates', () => {
  const attachment = makeHostileAttack({
    primitive: 'attachment',
    consumeOnHit: false,
    collides: false,
    x: 88,
    y: 88,
    width: 24,
    height: 24,
    remainingHealth: 10,
    collisionShapes: [{ type: 'circle', x: 100, y: 100, radius: 12 }]
  });
  const zone = {
    x: 70,
    y: 70,
    width: 60,
    height: 60,
    zoneRadius: 30,
    zoneTickMs: 100,
    zonePulseLimit: 1,
    zonePulseCount: 0,
    lastZonePulseAt: -Infinity,
    activationDelayMs: 100,
    ageMs: 99,
    damage: 5,
    pierceLeft: 999
  };

  resolvePlayerProjectileHits({ projectiles: [zone], enemyProjectiles: [attachment], enemies: [], boss: null });
  assert.equal(attachment.remainingHealth, 10);

  zone.ageMs = 100;
  resolvePlayerProjectileHits({ projectiles: [zone], enemyProjectiles: [attachment], enemies: [], boss: null });
  assert.equal(attachment.remainingHealth, 5);
});

test('direct projectiles apply curse and shield multipliers to bosses', () => {
  const boss = createMultiplierBoss();
  const projectiles = [{
    owner: 'player',
    x: 0,
    y: 0,
    width: 8,
    height: 8,
    damage: 100,
    pierceLeft: 1,
    collides: true
  }];

  resolvePlayerProjectileHits({ projectiles, enemies: [], boss });

  assert.equal(boss.health, 850);
});

test('blast damage applies curse and shield multipliers to bosses', () => {
  const boss = createMultiplierBoss({ x: 40 });
  const enemy = { x: 0, y: 0, width: 20, height: 20, health: 1000, maxHealth: 1000 };
  const projectiles = [{
    owner: 'player',
    x: 0,
    y: 0,
    width: 8,
    height: 8,
    damage: 100,
    pierceLeft: 1,
    blastRadius: 100,
    collides: true
  }];

  resolvePlayerProjectileHits({ projectiles, enemies: [enemy], boss });

  assert.equal(boss.health, 913);
});

test('zone damage applies curse and shield multipliers to bosses', () => {
  const boss = createMultiplierBoss();
  const projectiles = [{
    owner: 'player',
    x: 0,
    y: 0,
    width: 8,
    height: 8,
    damage: 100,
    pierceLeft: 1,
    zoneRadius: 100,
    zonePulseCount: 0,
    zonePulseLimit: 1,
    zoneTickMs: 100,
    lastZonePulseAt: -Infinity,
    ageMs: 1000,
    collides: true
  }];

  resolvePlayerProjectileHits({ projectiles, enemies: [], boss });

  assert.equal(boss.health, 850);
});

test('contact damage reports the hostile source that performed the attack', () => {
  const player = { x: 10, y: 10, width: 20, height: 20, health: 100, shieldCharges: 0, invulnerableMs: 0 };
  const enemy = { x: 12, y: 12, width: 20, height: 20, damage: 12 };
  const contacts = [];

  resolveIncomingDamage({
    player,
    progression: { shieldCharges: 0 },
    enemies: [enemy],
    enemyProjectiles: [],
    boss: null,
    onContactAttack: (event) => contacts.push(event)
  });

  assert.equal(contacts.length, 1);
  assert.strictEqual(contacts[0].source, enemy);
  assert.strictEqual(contacts[0].target, player);
  assert.equal(contacts[0].outcome.result, 'damaged');
});

test('gem drops use metadata and collection mutates inventory and map', () => {
  const gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0 };
  const gemsOnMap = [createGemDrop(10, 10, 'ultimate')];
  const player = { x: 0, y: 0, width: 30, height: 30 };

  const collected = collectGems({ player, gemsOnMap, gems });
  assert.equal(collected.length, 1);
  assert.equal(collected[0].type, 'ultimate');
  assert.equal(gems.ultimate, 1);
  assert.equal(gemsOnMap.length, 0);
});

test('relic drops behave like rare collectible inventory instead of upgrade currency', () => {
  const gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
  const gemsOnMap = [createGemDrop(10, 10, 'relic', () => 0)];
  const player = { x: 0, y: 0, width: 30, height: 30 };

  const collected = collectGems({ player, gemsOnMap, gems });

  assert.equal(collected.length, 1);
  assert.equal(collected[0].type, 'relic');
  assert.equal(collected[0].rarity, 'rare');
  assert.equal(gems.relic, 1);
  assert.equal(gemsOnMap.length, 0);
});

test('weapon gems are collected without mutating currency inventory', () => {
  const gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0 };
  const gemsOnMap = [createWeaponGemDrop(10, 10, 'combat_knife', () => 0)];
  const player = { x: 0, y: 0, width: 30, height: 30 };

  const collected = collectGems({ player, gemsOnMap, gems });

  assert.equal(collected.length, 1);
  assert.equal(collected[0].type, 'weapon');
  assert.equal(collected[0].weaponId, 'combat_knife');
  assert.deepEqual(gems, { normal: 0, ultimate: 0, advanced: 0, shield: 0 });
  assert.equal(gemsOnMap.length, 0);
});

function createMultiplierBoss(overrides = {}) {
  return {
    x: 0,
    y: 0,
    width: 24,
    height: 24,
    health: 1000,
    maxHealth: 1000,
    curseMs: 1000,
    damageTakenMultiplier: 2,
    shieldActive: true,
    shieldDamageReduction: 0.25,
    ...overrides
  };
}

test('weapon gem drops carry a readable weapon identity before pickup', () => {
  const gem = createWeaponGemDrop(10, 10, 'combat_knife', () => 0);

  assert.equal(gem.weaponName, '棱镜战斗刃');
  assert.equal(gem.branchName, '奥术系');
  assert.equal(gem.label, '棱镜战斗刃宝石');
  assert.ok(Math.hypot(gem.vx, gem.vy) > 0);
});

test('common gems drift faster while rare and weapon drops keep a longer pickup window', () => {
  const normal = createGemDrop(10, 10, 'normal', () => 0);
  const relic = createGemDrop(10, 10, 'relic', () => 0);
  const weapon = createWeaponGemDrop(10, 10, 'combat_knife', () => 0);

  assert.ok(Math.hypot(normal.vx, normal.vy) > Math.hypot(relic.vx, relic.vy));
  assert.ok(Math.hypot(normal.vx, normal.vy) > Math.hypot(weapon.vx, weapon.vy));
});

test('weapon gem preview warns when a different weapon will lower the equipped level', () => {
  const newWeapon = getWeaponGemPickupPreview({
    weaponId: 'combat_knife',
    activeWeaponId: 'basic_knife',
    weaponLevels: { basic_knife: 5, combat_knife: 1 },
    unlockedWeapons: ['basic_knife']
  });
  assert.equal(newWeapon.mode, 'unlock');
  assert.equal(newWeapon.currentLevel, 5);
  assert.equal(newWeapon.targetLevel, 4);
  assert.equal(newWeapon.levelDrop, 1);
  assert.equal(newWeapon.tone, 'danger');
  assert.equal(newWeapon.detail, '切换后 Lv.5 → Lv.4（下降 1）');

  const ownedWeapon = getWeaponGemPickupPreview({
    weaponId: 'combat_knife',
    activeWeaponId: 'basic_knife',
    weaponLevels: { basic_knife: 5, combat_knife: 2 },
    unlockedWeapons: ['basic_knife', 'combat_knife']
  });
  assert.equal(ownedWeapon.mode, 'switch');
  assert.equal(ownedWeapon.targetLevel, 2);
  assert.equal(ownedWeapon.levelDrop, 3);
  assert.equal(ownedWeapon.detail, '切换后 Lv.5 → Lv.2（下降 3）');
});

test('same weapon gem preview clearly promises conversion without a level loss', () => {
  const preview = getWeaponGemPickupPreview({
    weaponId: 'basic_knife',
    activeWeaponId: 'basic_knife',
    weaponLevels: { basic_knife: 5 },
    unlockedWeapons: ['basic_knife']
  });

  assert.equal(preview.mode, 'convert');
  assert.equal(preview.tone, 'safe');
  assert.equal(preview.levelDrop, 0);
  assert.match(preview.detail, /不切换/);
});

test('boss drops rotate weapon branch gems by boss tier', () => {
  const firstBossDrops = getBossGemDrops(5);
  const secondBossDrops = getBossGemDrops(10);

  assert.equal(firstBossDrops.find((drop) => drop.type === 'weapon')?.weaponId, 'combat_knife');
  assert.equal(secondBossDrops.find((drop) => drop.type === 'weapon')?.weaponId, 'pierce_lance');
  assert.equal(firstBossDrops.filter((drop) => drop.type === 'ultimate').length, 2);
  assert.equal(secondBossDrops.filter((drop) => drop.type === 'ultimate').length, 1);
  assert.equal(firstBossDrops.filter((drop) => drop.type === 'shield').length, 2);
  assert.equal(secondBossDrops.filter((drop) => drop.type === 'shield').length, 2);
});

test('enemy gem drop policy is deterministic when random is injected', () => {
  const eliteDrops = getEnemyGemDrops({ rank: 'elite', type: 'sniper' }, () => 0.2);
  assert.deepEqual(eliteDrops, ['ultimate']);

  const hazardDrops = getEnemyGemDrops({ rank: 'hazard', type: 'hazard' }, () => 0.1);
  assert.deepEqual(hazardDrops, ['advanced', 'shield']);

  const timeWarperDrops = getEnemyGemDrops({ rank: 'hazard', type: 'time_warper' }, () => 0.1);
  assert.deepEqual(timeWarperDrops, ['advanced', 'shield']);
});

test('elite enemies can roll rare relic drops before ordinary currency drops', () => {
  const drops = getEnemyGemDrops({ rank: 'elite', type: 'sniper' }, () => 0.01);

  assert.deepEqual(drops, ['relic', 'ultimate']);
});

test('gems can be awarded from combo rewards', () => {
  const gems = { normal: 0, ultimate: 1, advanced: 0, shield: 0 };
  addGems(gems, { normal: 5, ultimate: 2, advanced: 1, shield: 0 });

  assert.deepEqual(gems, { normal: 5, ultimate: 3, advanced: 1, shield: 0 });
});

test('player projectiles damage and remove defeated enemies', () => {
  const projectiles = [{ x: 10, y: 10, width: 6, height: 6, damage: 20, pierceLeft: 1 }];
  const enemies = [{ x: 8, y: 8, width: 20, height: 20, health: 15, maxHealth: 15, rank: 'basic' }];
  const defeated = [];

  resolvePlayerProjectileHits({
    projectiles,
    enemies,
    boss: null,
    onEnemyDefeated: (enemy) => defeated.push(enemy),
    onDamageText: () => {}
  });

  assert.equal(projectiles.length, 0);
  assert.equal(enemies.length, 0);
  assert.equal(defeated.length, 1);
});

test('arc and line projectiles use geometric collision instead of their bounding box', () => {
  const target = { x: 88, y: 88, width: 24, height: 24 };
  assert.equal(projectileIntersectsTarget({
    shape: 'arc',
    centerX: 50,
    centerY: 100,
    arcRadius: 58,
    arcWidth: Math.PI / 2,
    angle: 0
  }, target), true);

  assert.equal(projectileIntersectsTarget({
    shape: 'line',
    startX: 0,
    startY: 0,
    endX: 120,
    endY: 0,
    lineWidth: 8
  }, { x: 50, y: 20, width: 8, height: 8 }), false);
});

test('projectile hit intervals prevent accidental frame-by-frame damage on one target', () => {
  const target = { x: 8, y: 8, width: 20, height: 20, health: 100, maxHealth: 100 };
  const projectile = {
    x: 10,
    y: 10,
    width: 6,
    height: 6,
    damage: 10,
    pierceLeft: 99,
    ageMs: 0,
    hitIntervalMs: 100,
    hitTimes: new Map()
  };

  resolvePlayerProjectileHits({ projectiles: [projectile], enemies: [target], boss: null });
  projectile.ageMs = 50;
  resolvePlayerProjectileHits({ projectiles: [projectile], enemies: [target], boss: null });
  assert.equal(target.health, 90);

  projectile.ageMs = 100;
  resolvePlayerProjectileHits({ projectiles: [projectile], enemies: [target], boss: null });
  assert.equal(target.health, 80);
});

test('chain feedback carries source and target coordinates', () => {
  const effects = [];
  const projectiles = [{
    owner: 'player',
    weaponId: 'thunder_bow',
    x: 10,
    y: 10,
    width: 6,
    height: 6,
    damage: 10,
    pierceLeft: 1,
    chainJumps: 1,
    chainRadius: 80
  }];
  const enemies = [
    { x: 8, y: 8, width: 20, height: 20, health: 100, maxHealth: 100 },
    { x: 48, y: 8, width: 20, height: 20, health: 100, maxHealth: 100 }
  ];

  resolvePlayerProjectileHits({
    projectiles,
    enemies,
    boss: null,
    onImpactEffect: (effect) => effects.push(effect)
  });
  const chain = effects.find((effect) => effect.kind === 'chain');
  assert.ok(chain);
  assert.deepEqual(
    Object.keys(chain).filter((key) => ['sourceX', 'sourceY', 'targetX', 'targetY'].includes(key)).sort(),
    ['sourceX', 'sourceY', 'targetX', 'targetY']
  );
});

test('zone pulse limits prevent persistent fields from over-damaging one target', () => {
  const enemy = { x: 90, y: 90, width: 20, height: 20, health: 100, maxHealth: 100 };
  const zone = {
    x: 70,
    y: 70,
    width: 60,
    height: 60,
    zoneRadius: 30,
    zoneTickMs: 0,
    zonePulseLimit: 2,
    zonePulseCount: 0,
    lastZonePulseAt: -Infinity,
    ageMs: 0,
    damage: 10,
    pierceLeft: 999
  };
  for (const ageMs of [0, 1, 2]) {
    zone.ageMs = ageMs;
    resolvePlayerProjectileHits({ projectiles: [zone], enemies: [enemy], boss: null });
  }
  assert.equal(enemy.health, 80);
});

test('delayed fields cannot damage slow or pull before activation', () => {
  const enemy = { x: 90, y: 90, width: 20, height: 20, health: 100, maxHealth: 100 };
  const zone = {
    x: 70,
    y: 70,
    width: 60,
    height: 60,
    zoneRadius: 30,
    zoneTickMs: 0,
    zonePulseLimit: 1,
    zonePulseCount: 0,
    lastZonePulseAt: -Infinity,
    activationDelayMs: 100,
    ageMs: 99,
    damage: 10,
    slowMs: 500,
    slowMultiplier: 0.5,
    pullRadius: 60,
    pullStrength: 20,
    pierceLeft: 999
  };

  resolvePlayerProjectileHits({ projectiles: [zone], enemies: [enemy], boss: null });
  assert.equal(enemy.health, 100);
  assert.equal(enemy.slowMs, undefined);
  assert.equal(enemy.x, 90);

  zone.ageMs = 100;
  resolvePlayerProjectileHits({ projectiles: [zone], enemies: [enemy], boss: null });
  assert.equal(enemy.health, 90);
  assert.equal(enemy.slowMs, 500);
});

test('near-miss enemy projectiles create a perfect dodge counter window', () => {
  const player = { x: 100, y: 100, width: 20, height: 20, health: 100, shieldCharges: 0, invulnerableMs: 0 };
  const progression = { shieldCharges: 0 };
  const enemyProjectiles = [{
    owner: 'enemy',
    x: 126,
    y: 104,
    width: 8,
    height: 8,
    damage: 20,
    ageMs: 200,
    lifeMs: 2000
  }];
  const dodges = [];

  const outcome = resolveIncomingDamage({
    player,
    progression,
    enemies: [],
    enemyProjectiles,
    boss: null,
    movementDistance: 18,
    onPerfectDodge: (event) => dodges.push(event)
  });

  assert.equal(outcome.dead, false);
  assert.equal(outcome.perfectDodges, 1);
  assert.equal(dodges.length, 1);
  assert.equal(player.counterWindowMs, 900);
  assert.equal(enemyProjectiles.length, 1, 'near-missed projectile should keep flying');
});

test('shield guard reduces player projectile damage while shield is active', () => {
  const projectiles = [{ x: 10, y: 10, width: 6, height: 6, damage: 20, pierceLeft: 1 }];
  const enemies = [{
    x: 8,
    y: 8,
    width: 24,
    height: 24,
    health: 30,
    maxHealth: 30,
    rank: 'elite',
    shieldActive: true,
    shieldDamageReduction: 0.5
  }];

  resolvePlayerProjectileHits({
    projectiles,
    enemies,
    boss: null,
    onDamageText: () => {}
  });

  assert.equal(projectiles.length, 0);
  assert.equal(enemies.length, 1);
  assert.equal(enemies[0].health, 20);
});

test('chapter 4 furnace guard combat reports reduced damage only while its shield is active', () => {
  const furnaceGuard = {
    attackProfileId: 'furnace_guard',
    x: 8,
    y: 8,
    width: 24,
    height: 24,
    health: 60,
    maxHealth: 60,
    shieldActive: true,
    shieldDamageReduction: 0.5
  };
  const hits = [];
  const hit = () => resolvePlayerProjectileHits({
    projectiles: [{ x: 10, y: 10, width: 6, height: 6, damage: 20, pierceLeft: 1 }],
    enemies: [furnaceGuard],
    boss: null,
    onWeaponHit: ({ projectile, target, damage }) => hits.push({
      projectileDamage: projectile.damage,
      damage,
      shieldActive: target.shieldActive
    })
  });

  hit();
  furnaceGuard.shieldActive = false;
  hit();

  assert.deepEqual(hits, [
    { projectileDamage: 20, damage: 10, shieldActive: true },
    { projectileDamage: 20, damage: 20, shieldActive: false }
  ]);
  assert.equal(furnaceGuard.health, 30);
});

test('splitter enemy creates small children when defeated', () => {
  const projectiles = [{ x: 10, y: 10, width: 6, height: 6, damage: 20, pierceLeft: 1 }];
  const enemies = [{
    id: 'splitter-a',
    type: 'splitter',
    name: '分裂者',
    x: 8,
    y: 8,
    width: 26,
    height: 26,
    health: 15,
    maxHealth: 40,
    speed: 80,
    damage: 10,
    rank: 'hazard',
    color: '#44f5ff',
    splitChildren: 2,
    splitGeneration: 0,
    phase: 0
  }];
  const defeated = [];

  resolvePlayerProjectileHits({
    projectiles,
    enemies,
    boss: null,
    onEnemyDefeated: (enemy) => defeated.push(enemy),
    onDamageText: () => {}
  });

  assert.equal(defeated.length, 1);
  assert.equal(enemies.length, 2);
  assert.ok(enemies.every((enemy) => enemy.splitGeneration === 1));
  assert.ok(enemies.every((enemy) => enemy.splitChildren === 0));
  assert.ok(enemies.every((enemy) => enemy.visualScale === 0.62));
  assert.ok(enemies.every((enemy) => enemy.health < defeated[0].maxHealth));
  assert.ok(enemies.every((enemy) => enemy.visual.state === 'idle'));
  assert.notStrictEqual(enemies[0].visual, enemies[1].visual);
  assert.ok(enemies.every((enemy) => enemy.visual.lastX === enemy.x && enemy.visual.lastY === enemy.y));
});

test('chapter 9 destroying the overload node cuts healing and its speed buff in the same combat frame', () => {
  const profile = HOSTILE_ATTACK_PROFILES.furnace_mender;
  const source = {
    id: 'mender-source', attackProfileId: profile.id,
    x: 700, y: 260, width: 40, height: 40,
    health: 100, maxHealth: 100, damage: 100,
    attackTelegraphs: []
  };
  const ally = {
    id: 'mender-ally', x: 100, y: 200, width: 20, height: 20,
    health: 50, maxHealth: 100, damage: 10
  };
  const enemyProjectiles = [];
  const frame = {
    sources: [source, ally], enemyProjectiles,
    projectiles: enemyProjectiles,
    player: { x: 400, y: 300, width: 20, height: 20 },
    deltaMs: 600,
    timeState: {}
  };
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  director.update(frame);
  frame.deltaMs = 720;
  director.update(frame);
  const node = enemyProjectiles.find((entity) => entity.visualKind === 'overload_node');
  const beam = enemyProjectiles.find((entity) => entity.visualKind === 'overload_heat_link');
  assert.ok(node);
  assert.ok(beam);

  updateProjectiles(enemyProjectiles, 450, frame.player, {
    sources: [source, ally], projectiles: enemyProjectiles,
    onExpire: (entity) => director.onEntityRemoved(entity)
  });
  assert.equal(ally.health, 65);
  assert.equal(ally.hostileSpeedBuff, 0.12);
  assert.equal(ally.hostileSpeedBuffMs, 150);

  const playerProjectiles = [{
    x: node.x, y: node.y, width: node.width, height: node.height,
    damage: 18, pierceLeft: 1, collides: true
  }];
  resolvePlayerProjectileHits({
    projectiles: playerProjectiles,
    enemyProjectiles,
    enemies: [source, ally],
    boss: null,
    onHostileAttachmentDestroyed: (entity) => director.onEntityRemoved(entity)
  });

  assert.equal(node.remainingHealth, 0);
  assert.equal(beam.expired, true);
  assert.equal(beam.expiredReason, 'required-alive-tag-missing');
  assert.equal(beam.collides, false);
  assert.deepEqual(beam.collisionShapes, []);
  assert.equal(ally.hostileSpeedBuff, 0);
  assert.equal(ally.hostileSpeedBuffMs, 0);

  updateProjectiles(enemyProjectiles, 450, frame.player, {
    sources: [source, ally], projectiles: enemyProjectiles,
    onExpire: (entity) => director.onEntityRemoved(entity)
  });
  assert.equal(ally.health, 65);
  assert.equal(ally.hostileSpeedBuff, 0);
});

function makeHostileAttack(overrides = {}) {
  return {
    owner: 'enemy',
    hostileAttack: true,
    attackEntityId: 'hostile-test',
    castId: 'cast-test',
    primitive: 'aimed',
    counterKind: 'parry',
    parryable: true,
    consumeOnHit: true,
    collides: true,
    damage: 10,
    remainingHits: 1,
    hitCooldownMs: 0,
    nextPlayerHitMs: 0,
    x: 10,
    y: 10,
    width: 20,
    height: 20,
    ...overrides
  };
}

function makeParryBlade(overrides = {}) {
  return {
    x: 10,
    y: 10,
    width: 20,
    height: 20,
    damage: 10,
    collides: true,
    parriesProjectiles: true,
    parryDamageBonus: 0.25,
    parryDamageCap: 0.75,
    ...overrides
  };
}

function makeDamageablePlayer(overrides = {}) {
  return {
    x: 10,
    y: 10,
    width: 20,
    height: 20,
    health: 100,
    startingHealth: 100,
    shieldCharges: 0,
    invulnerableMs: 0,
    ...overrides
  };
}
