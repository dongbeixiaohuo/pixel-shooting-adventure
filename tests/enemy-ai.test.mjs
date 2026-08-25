import test from 'node:test';
import assert from 'node:assert/strict';

import { createEnemyShot, healNearbyEnemies, updateBoss, updateEnemies } from '../js/game/enemy-ai-system.js';
import { buildEncounter } from '../js/game/encounter-system.js';
import { getHostileAttackProfile, HOSTILE_ATTACK_PROFILES } from '../js/game/hostile-attack-data.js';
import { HostileAttackDirector, updateHostileAttackEntity } from '../js/game/hostile-attack-system.js';

const threat = { modifiers: { enemyAggression: 1 } };

test('every campaign source from levels 1 through 55 resolves a production attack profile', () => {
  const sources = Array.from({ length: 55 }, (_, index) => buildEncounter({ level: index + 1, mode: 'normal' }))
    .flatMap((encounter) => encounter.boss ? [...encounter.enemies, encounter.boss] : encounter.enemies);
  assert.ok(sources.length > 44);
  for (const source of sources) assert.equal(getHostileAttackProfile(source)?.id, source.attackProfileId, source.attackProfileId);
});

test('enemy shot is aimed from source center toward player center', () => {
  const shot = createEnemyShot(
    { x: 90, y: 90, width: 20, height: 20 },
    { x: 190, y: 90, width: 20, height: 20 },
    200,
    10,
    '#fff'
  );

  assert.equal(shot.damage, 10);
  assert.ok(shot.vx > 0);
  assert.equal(Math.round(shot.vy), 0);
});

test('enemies face the player instead of flying backward', () => {
  const enemy = {
    type: 'dodger',
    x: 400,
    y: 100,
    width: 20,
    height: 20,
    speed: 120,
    damage: 10,
    phase: 0,
    facingX: 1,
    visual: { facingX: 1 }
  };
  const player = { x: 100, y: 100, width: 20, height: 20 };

  updateEnemies({
    enemies: [enemy],
    player,
    threat,
    deltaMs: 16,
    enemyProjectiles: []
  });

  assert.equal(enemy.facingX, -1);
  assert.equal(enemy.visual.facingX, -1);

  player.x = 500;
  updateEnemies({
    enemies: [enemy],
    player,
    threat,
    deltaMs: 16,
    enemyProjectiles: []
  });

  assert.equal(enemy.facingX, 1);
  assert.equal(enemy.visual.facingX, 1);
});

test('support healing affects nearby enemies and caps at max health', () => {
  const source = { x: 0, y: 0 };
  const nearby = { x: 30, y: 0, health: 95, maxHealth: 100 };
  const far = { x: 300, y: 0, health: 50, maxHealth: 100 };

  const healed = healNearbyEnemies(source, [source, nearby, far]);
  assert.equal(healed, 1);
  assert.equal(nearby.health, 100);
  assert.equal(far.health, 50);
});

test('support healing measures range from entity centers', () => {
  const source = { x: 0, y: 0, width: 200, height: 20 };
  const nearby = { x: 190, y: 0, width: 20, height: 20, health: 50, maxHealth: 100 };

  const healed = healNearbyEnemies(source, [source, nearby]);

  assert.equal(healed, 1);
  assert.equal(nearby.health, 62);
});

test('sniper enemy telegraphs before firing', () => {
  const enemies = [{
    type: 'sniper',
    x: 400,
    y: 100,
    width: 20,
    height: 20,
    speed: 0,
    damage: 16,
    fireCooldownMs: 1,
    phase: 0
  }];
  const enemyProjectiles = [];

  updateEnemies({
    enemies,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 16,
    enemyProjectiles
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.equal(enemies[0].telegraph.kind, 'sniper');
  assert.ok(enemies[0].telegraph.chargeMs > 0);
  assert.equal(enemies[0].visual.state, 'windup');
  assert.equal(enemies[0].visual.lockMs, enemies[0].telegraph.chargeMs);

  updateEnemies({
    enemies,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: enemies[0].telegraph.chargeMs,
    enemyProjectiles
  });

  assert.equal(enemyProjectiles.length, 1);
  assert.equal(enemies[0].telegraph, null);
  assert.ok(enemies[0].fireCooldownMs > 1);
  assert.equal(enemies[0].visual.state, 'attack');
  assert.equal(enemies[0].visual.lockMs, 160);
});

test('shield guard toggles shield state based on player distance', () => {
  const enemies = [{
    type: 'shield_guard',
    x: 400,
    y: 100,
    width: 30,
    height: 30,
    speed: 0,
    damage: 13,
    shieldActive: false,
    phase: 0
  }];

  updateEnemies({
    enemies,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 16,
    enemyProjectiles: []
  });

  assert.equal(enemies[0].shieldActive, true);
});

test('slow status reduces enemy movement and expires over time', () => {
  const slowed = [{
    type: 'basic',
    x: 400,
    y: 100,
    width: 20,
    height: 20,
    speed: 120,
    damage: 10,
    phase: 0,
    slowMs: 120,
    slowMultiplier: 0.4
  }];
  const normal = [{
    type: 'basic',
    x: 400,
    y: 100,
    width: 20,
    height: 20,
    speed: 120,
    damage: 10,
    phase: 0
  }];
  const player = { x: 100, y: 100, width: 20, height: 20 };

  updateEnemies({ enemies: slowed, player, threat, deltaMs: 100, enemyProjectiles: [] });
  updateEnemies({ enemies: normal, player, threat, deltaMs: 100, enemyProjectiles: [] });

  assert.ok(slowed[0].x > normal[0].x);
  assert.equal(slowed[0].slowMs, 20);

  updateEnemies({ enemies: slowed, player, threat, deltaMs: 40, enemyProjectiles: [] });

  assert.equal(slowed[0].slowMs, 0);
});

test('curse status emits bounded toxic drips and one natural expiry event', () => {
  const enemy = {
    type: 'basic',
    x: 400,
    y: 100,
    width: 20,
    height: 20,
    speed: 0,
    damage: 10,
    phase: 0,
    health: 100,
    dotMs: 500,
    dotDps: 8,
    curseMs: 300,
    damageTakenMultiplier: 1.28,
    curseSourceWeaponId: 'corrosive_hex',
    toxicDripCooldownMs: 0
  };
  const drips = [];
  const expirations = [];
  const update = (deltaMs) => updateEnemies({
    enemies: [enemy],
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs,
    enemyProjectiles: [],
    onStatusTick: (target, kind) => drips.push({ target, kind }),
    onCurseExpire: (target) => expirations.push(target)
  });

  update(16);
  update(100);
  assert.equal(drips.length, 1);
  update(120);
  assert.equal(drips.length, 2);
  update(80);
  assert.equal(expirations.length, 1);
  assert.equal(enemy.damageTakenMultiplier, 1);
});

test('time warper telegraphs before firing a marked slow projectile', () => {
  const enemies = [{
    type: 'time_warper',
    x: 400,
    y: 100,
    width: 28,
    height: 28,
    speed: 0,
    damage: 11,
    fireCooldownMs: 1,
    phase: 0
  }];
  const enemyProjectiles = [];

  updateEnemies({
    enemies,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 16,
    enemyProjectiles
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.equal(enemies[0].telegraph.kind, 'time_warp');

  updateEnemies({
    enemies,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: enemies[0].telegraph.chargeMs,
    enemyProjectiles
  });

  assert.equal(enemyProjectiles.length, 1);
  assert.equal(enemyProjectiles[0].timeWarp, true);
  assert.equal(enemyProjectiles[0].width, 18);
  assert.ok(Math.hypot(enemyProjectiles[0].vx, enemyProjectiles[0].vy) < 200);
});

test('profiled ranged enemies move without entering legacy remote fire branches', () => {
  for (const behaviorType of ['sniper', 'time_warper', 'hazard']) {
    const enemy = {
      id: `profiled-${behaviorType}`,
      type: behaviorType,
      behaviorType,
      attackProfileId: behaviorType,
      x: 400,
      y: 100,
      width: 24,
      height: 24,
      speed: 120,
      damage: 12,
      fireCooldownMs: 0,
      phase: 0,
      telegraph: null,
      familyAbilityEnabled: false,
      familyTelegraphs: []
    };
    const enemyProjectiles = [];
    const before = { x: enemy.x, y: enemy.y };

    updateEnemies({
      enemies: [enemy],
      player: { x: 100, y: 100, width: 20, height: 20 },
      threat,
      deltaMs: 100,
      enemyProjectiles,
      hasHostileAttackProfile: () => true
    });

    assert.notDeepEqual({ x: enemy.x, y: enemy.y }, before, behaviorType);
    assert.equal(enemy.telegraph, null, behaviorType);
    assert.deepEqual(enemy.familyTelegraphs, [], behaviorType);
    assert.equal(enemyProjectiles.length, 0, behaviorType);
  }
});

test('a 0.12 hostile speed buff lasts exactly 150ms and then returns to baseline', () => {
  const makeEnemy = (overrides = {}) => ({
    id: 'speed-fixture',
    type: 'basic',
    behaviorType: 'basic',
    x: 400,
    y: 100,
    width: 20,
    height: 20,
    speed: 100,
    damage: 10,
    phase: 0,
    ...overrides
  });
  const normal = makeEnemy();
  const buffed = makeEnemy({ hostileSpeedBuff: 0.12, hostileSpeedBuffMs: 150 });
  const player = { x: 100, y: 100, width: 20, height: 20 };

  updateEnemies({ enemies: [normal], player, threat, deltaMs: 150, enemyProjectiles: [] });
  updateEnemies({ enemies: [buffed], player, threat, deltaMs: 150, enemyProjectiles: [] });
  const normalDistance = 400 - normal.x;
  const buffedDistance = 400 - buffed.x;
  assert.ok(Math.abs(buffedDistance - normalDistance * 1.12) < 1e-9);
  assert.equal(buffed.hostileSpeedBuffMs, 0);
  assert.equal(buffed.hostileSpeedBuff, 0);

  const normalBefore = normal.x;
  const buffedBefore = buffed.x;
  updateEnemies({ enemies: [normal], player, threat, deltaMs: 100, enemyProjectiles: [] });
  updateEnemies({ enemies: [buffed], player, threat, deltaMs: 100, enemyProjectiles: [] });
  assert.ok(Math.abs((normalBefore - normal.x) - (buffedBefore - buffed.x)) < 1e-9);
});

test('profiled ecosystem enemies move without entering the legacy family volley', () => {
  const enemy = {
    id: 'profiled-thorn-hound',
    type: 'thorn_hound',
    behaviorType: 'charger',
    attackProfileId: 'thorn_hound',
    familyMechanic: 'pressure_vines',
    familyAbilityEnabled: true,
    familyCooldownMs: 0,
    familyTelegraphs: [],
    telegraph: null,
    x: 400,
    y: 100,
    width: 24,
    height: 24,
    speed: 120,
    damage: 12,
    phase: 0
  };
  const before = { x: enemy.x, y: enemy.y };
  const enemyProjectiles = [];

  updateEnemies({
    enemies: [enemy],
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 100,
    enemyProjectiles,
    hasHostileAttackProfile: () => true
  });

  assert.notDeepEqual({ x: enemy.x, y: enemy.y }, before);
  assert.equal(enemy.telegraph, null);
  assert.deepEqual(enemy.familyTelegraphs, []);
  assert.equal(enemyProjectiles.length, 0);
});

test('profiled ecosystem enemies retain family positioning and memory without legacy fire', () => {
  const gravityGate = {
    id: 'profiled-gravity-gate',
    type: 'atlas_gate_sentinel',
    behaviorType: 'assault',
    attackProfileId: 'atlas_gate_sentinel',
    familyMechanic: 'gravity_gate',
    ecosystemRole: 'assault',
    familyAbilityEnabled: true,
    familyCooldownMs: 0,
    familyTelegraphs: [],
    telegraph: null,
    x: 400,
    y: 300,
    width: 24,
    height: 24,
    speed: 0,
    damage: 12,
    phase: 0
  };
  const memoryBarrage = {
    ...gravityGate,
    id: 'profiled-memory-barrage',
    type: 'mnemonic_wisp',
    attackProfileId: 'mnemonic_wisp',
    familyMechanic: 'memory_barrage',
    familyMemory: [],
    familyMemorySampleMs: 0,
    y: 200
  };
  const enemyProjectiles = [];

  updateEnemies({
    enemies: [gravityGate, memoryBarrage],
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 100,
    enemyProjectiles,
    hasHostileAttackProfile: () => true
  });

  assert.ok(gravityGate.y < 300);
  assert.deepEqual(memoryBarrage.familyMemory, [{ x: 110, y: 110 }]);
  assert.equal(memoryBarrage.familyMemorySampleMs, 520);
  assert.ok([gravityGate, memoryBarrage].every((enemy) => enemy.familyTelegraphs.length === 0));
  assert.equal(enemyProjectiles.length, 0);
});

test('profiled support enemies retain movement and healing', () => {
  const support = {
    id: 'profiled-support',
    type: 'spore_chanter',
    behaviorType: 'support',
    attackProfileId: 'spore_chanter',
    x: 300,
    y: 100,
    width: 24,
    height: 24,
    speed: 120,
    damage: 8,
    health: 80,
    maxHealth: 80,
    specialCooldownMs: 0,
    phase: 0,
    familyAbilityEnabled: false,
    familyTelegraphs: [],
    telegraph: null
  };
  const ally = {
    id: 'ally',
    type: 'basic',
    x: 330,
    y: 100,
    width: 20,
    height: 20,
    speed: 0,
    damage: 1,
    health: 50,
    maxHealth: 100,
    phase: 0,
    familyAbilityEnabled: false,
    familyTelegraphs: [],
    telegraph: null
  };
  const beforeX = support.x;

  updateEnemies({
    enemies: [support, ally],
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 100,
    enemyProjectiles: [],
    hasHostileAttackProfile: (source) => source === support
  });

  assert.ok(support.x < beforeX);
  assert.equal(ally.health, 62);
});

test('unprofiled enemies retain legacy remote fire during migration', () => {
  const enemy = {
    id: 'legacy-hazard',
    type: 'legacy-hazard',
    behaviorType: 'hazard',
    x: 400,
    y: 100,
    width: 24,
    height: 24,
    speed: 0,
    damage: 12,
    fireCooldownMs: 0,
    phase: 0,
    familyAbilityEnabled: false,
    familyTelegraphs: [],
    telegraph: null
  };
  const enemyProjectiles = [];

  updateEnemies({
    enemies: [enemy],
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 16,
    enemyProjectiles,
    hasHostileAttackProfile: (source) => Boolean(source.attackProfileId)
  });

  assert.equal(enemyProjectiles.length, 1);
});

test('profiled bosses update facing status and pose without legacy authored volleys', () => {
  const boss = createTestBoss({
    attackProfileId: 'rhythm_gatekeeper',
    fireCooldownMs: 0,
    health: 350,
    dotMs: 1000,
    dotDps: 10
  });
  const before = { x: boss.x, rotation: boss.rotation, health: boss.health };
  const enemyProjectiles = [];

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 100,
    worldTimeMs: 100,
    level: 5,
    theme: { enemyColor: '#ffcd54' },
    timeState: { actionPulseMs: 0 },
    hasHostileAttackProfile: () => true
  });

  assert.equal(boss.facingX, -1);
  assert.ok(boss.health < before.health);
  assert.ok(boss.x < before.x);
  assert.ok(boss.rotation > before.rotation);
  assert.equal(boss.activeTimeRule, 'rhythm_gatekeeper');
  assert.deepEqual(boss.telegraphs, []);
  assert.equal(enemyProjectiles.length, 0);
});

test('chapter 1 profiles cross legacy cooldowns and only the director emits their attacks', () => {
  const player = { x: 100, y: 100, width: 20, height: 20 };
  const minion = {
    id: 'chapter-1-thorn-hound',
    type: 'thorn_hound',
    behaviorType: 'charger',
    attackProfileId: 'thorn_hound',
    familyMechanic: 'pressure_vines',
    familyAbilityEnabled: true,
    familyCooldownMs: 0,
    familyTelegraphs: [],
    telegraph: null,
    x: 420,
    y: 120,
    width: 24,
    height: 24,
    speed: 80,
    damage: 12,
    health: 100,
    maxHealth: 100,
    phase: 0
  };
  const boss = createTestBoss({
    id: 'chapter-1-rhythm-gatekeeper',
    attackProfileId: 'rhythm_gatekeeper',
    timeRule: 'pressure_vines',
    fireCooldownMs: 0
  });
  const enemyProjectiles = [];
  const hasHostileAttackProfile = (source) => Boolean(HOSTILE_ATTACK_PROFILES[source.attackProfileId]);
  let worldTimeMs = 0;

  for (const deltaMs of [3000, 1000]) {
    worldTimeMs += deltaMs;
    updateEnemies({
      enemies: [minion],
      player,
      threat,
      deltaMs,
      enemyProjectiles,
      hasHostileAttackProfile
    });
    updateBoss({
      boss,
      enemies: [minion],
      enemyProjectiles,
      player,
      threat,
      deltaMs,
      worldTimeMs,
      level: 5,
      theme: { enemyColor: '#78ef8f' },
      timeState: { actionPulseMs: 0 },
      hasHostileAttackProfile
    });
  }

  assert.equal(enemyProjectiles.length, 0);
  assert.deepEqual(minion.familyTelegraphs, []);
  assert.deepEqual(boss.telegraphs, []);

  const director = new HostileAttackDirector();
  director.setBossMode(true);
  const frame = {
    deltaMs: 600,
    player,
    sources: [minion, boss],
    projectiles: enemyProjectiles,
    timeState: { actionPulseMs: 0 }
  };
  director.update(frame);
  frame.deltaMs = 800;
  director.update(frame);

  const charge = enemyProjectiles.find((entity) => (
    entity.profileId === 'thorn_hound' && entity.visualKind === 'thorn_leap'
  ));
  assert.ok(charge);
  updateHostileAttackEntity(charge, 420, player, frame.sources, {
    sources: frame.sources,
    projectiles: enemyProjectiles,
    timeState: frame.timeState
  });
  const chargeCenter = {
    x: charge.x + charge.width / 2,
    y: charge.y + charge.height / 2
  };
  frame.deltaMs = 420;
  director.update(frame);
  const zone = enemyProjectiles.find((entity) => (
    entity.castId === charge.castId && entity.visualKind === 'sprout_line'
  ));
  assert.ok(zone);
  updateHostileAttackEntity(zone, 400, player, frame.sources, {
    sources: frame.sources,
    projectiles: enemyProjectiles,
    timeState: frame.timeState
  });
  const sproutLine = zone.collisionShapes[0];
  assert.equal(sproutLine.type, 'line');
  assert.equal(Math.hypot(sproutLine.x2 - sproutLine.x1, sproutLine.y2 - sproutLine.y1), 180);
  assert.equal(sproutLine.width, 10);

  const expectedProfileBySource = new Map([
    [minion.id, minion.attackProfileId],
    [boss.id, boss.attackProfileId]
  ]);
  assert.ok(enemyProjectiles.length > 0);
  assert.ok(enemyProjectiles.some((entity) => entity.sourceId === minion.id));
  assert.ok(enemyProjectiles.some((entity) => entity.sourceId === boss.id));
  assert.ok(enemyProjectiles.every((entity) => entity.hostileAttack === true));
  assert.ok(enemyProjectiles.every((entity) => entity.profileId === expectedProfileBySource.get(entity.sourceId)));
  assert.equal(enemyProjectiles.some((entity) => (
    (!entity.hostileAttack || !entity.profileId)
    && (Object.hasOwn(entity, 'familyMechanic') || Object.hasOwn(entity, 'timeRule'))
  )), false);
  assert.ok(
    Math.hypot(zone.centerX - chargeCenter.x, zone.centerY - chargeCenter.y) < 1e-9,
    `sprout_line center (${zone.centerX}, ${zone.centerY}) must match charge center (${chargeCenter.x}, ${chargeCenter.y})`
  );
});

test('chapter 1 spore host loss blooms on the next director frame and caps living ally healing', () => {
  const fixture = stageChapterOneSpore();
  const { chanter, fixedAlly, nearbyAlly, director, frame, projectiles, seed } = fixture;
  const healthBefore = nearbyAlly.health;

  assert.equal(seed.hostId, fixedAlly.id);
  fixedAlly.health = 0;
  assert.equal(director.onSourceDefeated({
    source: fixedAlly,
    projectiles,
    sources: frame.sources
  }), true);

  frame.deltaMs = 1;
  director.update(frame);

  const blooms = projectiles.filter((entity) => entity.visualKind === 'spore_bloom');
  assert.ok(blooms.length > 0);
  assert.ok(chanter.attackState.elapsedMs < 4200);
  assert.ok(blooms.every((entity) => entity.hostileAttack === true && entity.profileId === 'spore_chanter'));
  assert.ok(nearbyAlly.health > healthBefore);
  assert.ok(frame.sources.filter((source) => source.health > 0).every((source) => source.health <= source.maxHealth));
});

test('destroying the chapter 1 spore seed suppresses its host-loss bloom and healing', () => {
  const fixture = stageChapterOneSpore();
  const { fixedAlly, nearbyAlly, director, frame, projectiles, seed } = fixture;
  const healthBefore = nearbyAlly.health;

  seed.remainingHealth = 0;
  updateHostileAttackEntity(seed, 0, frame.player, frame.sources, {
    sources: frame.sources,
    projectiles,
    timeState: frame.timeState
  });
  assert.equal(seed.expiredReason, 'attachment-destroyed');

  fixedAlly.health = 0;
  assert.equal(director.onSourceDefeated({
    source: fixedAlly,
    projectiles,
    sources: frame.sources
  }), false);
  frame.deltaMs = 1;
  director.update(frame);

  assert.equal(projectiles.some((entity) => entity.visualKind === 'spore_bloom'), false);
  assert.equal(nearbyAlly.health, healthBefore);
});

test('rhythm gatekeeper telegraphs before firing its volley', () => {
  const boss = createTestBoss({ fireCooldownMs: 1 });
  const enemyProjectiles = [];

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 16,
    worldTimeMs: 0,
    level: 5,
    theme: { enemyColor: '#ffcd54' },
    timeState: { actionPulseMs: 0 }
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.ok(boss.telegraphs.length >= 3);
  assert.equal(boss.visual.state, 'windup');
  assert.equal(boss.visual.lockMs, boss.telegraphs[0].chargeMs);

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: boss.telegraphs[0].chargeMs,
    worldTimeMs: boss.telegraphs[0].chargeMs,
    level: 5,
    theme: { enemyColor: '#ffcd54' },
    timeState: { actionPulseMs: 0 }
  });

  assert.ok(enemyProjectiles.length >= 3);
  assert.deepEqual(boss.telegraphs, []);
  assert.equal(boss.visual.state, 'attack');
  assert.equal(boss.visual.lockMs, 510);
});

test('vulcan executor uses its entropy overload windup before the authored attack', () => {
  const boss = createTestBoss({
    name: '熵炉执行官 沃尔坎',
    visualId: 'vulcan_executor',
    timeRule: 'entropy_overload',
    color: '#ff654d',
    fireCooldownMs: 1
  });
  const enemyProjectiles = [];
  const player = { x: 100, y: 100, width: 20, height: 20 };

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: 16,
    worldTimeMs: 16,
    level: 45,
    theme: { enemyColor: '#ff4b3e' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.ok(boss.telegraphs.length >= 8);
  assert.ok(boss.telegraphs.every((telegraph) => telegraph.kind === 'entropy_overload'));
  assert.equal(boss.visual.state, 'windup');
  assert.equal(boss.visual.lockMs, boss.telegraphs[0].chargeMs);

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: boss.telegraphs[0].chargeMs,
    worldTimeMs: 700,
    level: 45,
    theme: { enemyColor: '#ff4b3e' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.ok(enemyProjectiles.length >= 8);
  assert.ok(enemyProjectiles.every((projectile) => projectile.timeRule === 'entropy_overload'));
  assert.deepEqual(boss.telegraphs, []);
  assert.equal(boss.visual.state, 'attack');
  assert.equal(boss.visual.lockMs, 510);
});

test('solar sniper array paints narrow solar lines before its high-speed volley', () => {
  const boss = createTestBoss({
    name: '日冕狙击阵列',
    visualId: 'solar_sniper_array',
    timeRule: 'solar_sniper_lines',
    color: '#ffcd54',
    fireCooldownMs: 1
  });
  const enemyProjectiles = [];
  const player = { x: 100, y: 100, width: 20, height: 20 };

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: 16,
    worldTimeMs: 16,
    level: 15,
    theme: { enemyColor: '#ffcd54' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.ok(boss.telegraphs.length >= 3);
  assert.ok(boss.telegraphs.every((telegraph) => telegraph.kind === 'solar_sniper_lines'));
  assert.equal(boss.visual.state, 'windup');
  assert.equal(boss.visual.lockMs, boss.telegraphs[0].chargeMs);

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: boss.telegraphs[0].chargeMs,
    worldTimeMs: 800,
    level: 15,
    theme: { enemyColor: '#ffcd54' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.ok(enemyProjectiles.length >= 3);
  assert.ok(enemyProjectiles.every((projectile) => projectile.timeRule === 'solar_sniper_lines'));
  assert.ok(enemyProjectiles.every((projectile) => Math.round(Math.hypot(projectile.vx, projectile.vy)) === 390));
  assert.deepEqual(boss.telegraphs, []);
  assert.equal(boss.visual.state, 'attack');
  assert.equal(boss.visual.lockMs, 510);
});

test('boss phase changes interrupt lower-priority actions with authored phase animation', () => {
  const boss = createTestBoss({
    archetype: 'theme_boss',
    visualId: 'helion',
    timeRule: 'heat_debt',
    health: 100,
    fireCooldownMs: 9999,
    ruleCharge: 0
  });

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles: [],
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 16,
    worldTimeMs: 16,
    level: 20,
    theme: { enemyColor: '#ffcd54' },
    timeState: { actionPulseMs: 0 }
  });

  assert.equal(boss.phase, 3);
  assert.equal(boss.visual.state, 'phase');
  assert.equal(boss.visual.lockMs, 600);
  assert.equal(boss.facingX, -1);
  assert.equal(boss.visual.facingX, -1);
});

test('rhythm gatekeeper gains extra charge from action pulses', () => {
  const boss = createTestBoss({ fireCooldownMs: 500 });

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles: [],
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 100,
    worldTimeMs: 100,
    level: 5,
    theme: { enemyColor: '#ffcd54' },
    timeState: { actionPulseMs: 80 }
  });

  assert.ok(boss.fireCooldownMs < 400);
});

test('forest guardian telegraphs its life afterimage before the attack animation', () => {
  const boss = createTestBoss({
    name: '翠核母树 伊芙拉',
    archetype: 'forest_guardian_trial',
    visualId: 'forest_guardian',
    timeRule: 'life_afterimage',
    fireCooldownMs: 1
  });
  const enemyProjectiles = [];
  const player = { x: 100, y: 100, width: 20, height: 20 };

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: 16,
    worldTimeMs: 16,
    level: 10,
    theme: { enemyColor: '#31d17f' }
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.equal(boss.telegraphs.length, 2);
  assert.equal(boss.visual.state, 'windup');
  assert.equal(boss.visual.lockMs, boss.telegraphs[0].chargeMs);

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: boss.telegraphs[0].chargeMs,
    worldTimeMs: 600,
    level: 10,
    theme: { enemyColor: '#31d17f' }
  });

  assert.equal(enemyProjectiles.length, 2);
  assert.deepEqual(boss.telegraphs, []);
  assert.equal(boss.visual.state, 'attack');
  assert.equal(boss.visual.lockMs, 510);
  assert.ok(enemyProjectiles.every((projectile) => projectile.timeRule === 'life_afterimage'));
});

test('heat debt boss telegraphs before converting movement into a radial burst', () => {
  const boss = createTestBoss({
    archetype: 'theme_boss',
    visualId: 'helion',
    timeRule: 'heat_debt',
    fireCooldownMs: 9999,
    ruleCharge: 88
  });
  const enemyProjectiles = [];

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 100,
    worldTimeMs: 100,
    level: 20,
    theme: { enemyColor: '#f0b14a' },
    timeState: { movementDistance: 24, actionPulseMs: 0 }
  });

  assert.equal(boss.activeTimeRule, 'heat_debt');
  assert.equal(enemyProjectiles.length, 0);
  assert.ok(boss.telegraphs.length >= 8);
  assert.equal(boss.visual.state, 'windup');
  assert.equal(boss.visual.lockMs, boss.telegraphs[0].chargeMs);

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: boss.telegraphs[0].chargeMs,
    worldTimeMs: 600,
    level: 20,
    theme: { enemyColor: '#f0b14a' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.ok(enemyProjectiles.length >= 8);
  assert.ok(enemyProjectiles.every((projectile) => projectile.timeRule === 'heat_debt'));
  assert.deepEqual(boss.telegraphs, []);
  assert.equal(boss.visual.state, 'attack');
  assert.equal(boss.visual.lockMs, 510);
});

test('seventh anchor paints one primary trajectory and two slower echoes before firing', () => {
  const boss = createTestBoss({
    name: '第七锚点',
    archetype: 'time_combo_gate',
    visualId: 'seventh_anchor',
    timeRule: 'anchor_echo',
    color: '#58d6ff',
    fireCooldownMs: 1
  });
  const enemyProjectiles = [];
  const player = { x: 100, y: 100, width: 20, height: 20 };

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: 16,
    worldTimeMs: 16,
    level: 25,
    theme: { enemyColor: '#4fc3ff' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.equal(boss.telegraphs.length, 3);
  assert.ok(boss.telegraphs.every((telegraph) => telegraph.kind === 'anchor_echo'));
  assert.equal(boss.visual.state, 'windup');
  assert.equal(boss.visual.lockMs, boss.telegraphs[0].chargeMs);

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: boss.telegraphs[0].chargeMs,
    worldTimeMs: 800,
    level: 25,
    theme: { enemyColor: '#4fc3ff' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.equal(enemyProjectiles.length, 3);
  assert.equal(enemyProjectiles.filter((projectile) => projectile.echo).length, 2);
  assert.equal(Math.round(Math.hypot(enemyProjectiles.find((projectile) => !projectile.echo).vx, enemyProjectiles.find((projectile) => !projectile.echo).vy)), 320);
  assert.ok(enemyProjectiles.filter((projectile) => projectile.echo).every((projectile) => Math.round(Math.hypot(projectile.vx, projectile.vy)) === 230));
  assert.deepEqual(boss.telegraphs, []);
  assert.equal(boss.visual.state, 'attack');
  assert.equal(boss.visual.lockMs, 510);
});

test('memory barrage warns at recorded positions before firing toward those echoes', () => {
  const boss = createTestBoss({
    archetype: 'theme_boss',
    visualId: 'mnemosyne',
    timeRule: 'memory_barrage',
    fireCooldownMs: 1000
  });
  const enemyProjectiles = [];
  const positions = [{ x: 100, y: 100 }, { x: 180, y: 180 }, { x: 260, y: 120 }];

  for (const position of positions) {
    updateBoss({
      boss,
      enemies: [],
      enemyProjectiles,
      player: { ...position, width: 20, height: 20 },
      threat,
      deltaMs: 120,
      worldTimeMs: 120,
      level: 30,
      theme: { enemyColor: '#4fc3ff' },
      timeState: { movementDistance: 12, actionPulseMs: 0 }
    });
  }

  boss.fireCooldownMs = 1;
  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player: { ...positions.at(-1), width: 20, height: 20 },
    threat,
    deltaMs: 16,
    worldTimeMs: 480,
    level: 30,
    theme: { enemyColor: '#4fc3ff' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.equal(boss.activeTimeRule, 'memory_barrage');
  assert.ok(boss.memoryTargets.length >= 3);
  assert.equal(enemyProjectiles.length, 0);
  assert.equal(boss.telegraphs.length, boss.memoryTargets.length);
  assert.equal(boss.visual.state, 'windup');
  assert.equal(boss.visual.lockMs, boss.telegraphs[0].chargeMs);

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player: { ...positions.at(-1), width: 20, height: 20 },
    threat,
    deltaMs: boss.telegraphs[0].chargeMs,
    worldTimeMs: 1100,
    level: 30,
    theme: { enemyColor: '#4fc3ff' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.equal(enemyProjectiles.length, boss.memoryTargets.length);
  assert.ok(enemyProjectiles.every((projectile) => projectile.timeRule === 'memory_barrage'));
  assert.deepEqual(boss.telegraphs, []);
  assert.equal(boss.visual.state, 'attack');
  assert.equal(boss.visual.lockMs, 510);
});

test('fallen-star twins expose the central gravity gap before north and south volleys', () => {
  const boss = createTestBoss({
    name: '坠星双子',
    archetype: 'time_combo_gate',
    visualId: 'fallen_star_twins',
    timeRule: 'gravity_split',
    color: '#aeb8ff',
    fireCooldownMs: 1
  });
  const enemyProjectiles = [];
  const player = { x: 100, y: 240, width: 20, height: 20 };

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: 16,
    worldTimeMs: 16,
    level: 35,
    theme: { enemyColor: '#a7b0ff' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.equal(boss.telegraphs.length, 4);
  assert.ok(boss.telegraphs.every((telegraph) => telegraph.kind === 'gravity_split'));
  assert.equal(boss.visual.state, 'windup');
  assert.equal(boss.visual.lockMs, boss.telegraphs[0].chargeMs);

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: boss.telegraphs[0].chargeMs,
    worldTimeMs: 800,
    level: 35,
    theme: { enemyColor: '#a7b0ff' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.equal(enemyProjectiles.length, 4);
  assert.equal(enemyProjectiles.filter((projectile) => projectile.gravityPole === 'north').length, 2);
  assert.equal(enemyProjectiles.filter((projectile) => projectile.gravityPole === 'south').length, 2);
  assert.ok(enemyProjectiles.every((projectile) => projectile.timeRule === 'gravity_split'));
  assert.deepEqual(boss.telegraphs, []);
  assert.equal(boss.visual.state, 'attack');
  assert.equal(boss.visual.lockMs, 510);
});

test('gravity gate boss warns before creating a projectile wall with a navigable gap', () => {
  const boss = createTestBoss({
    archetype: 'theme_boss',
    visualId: 'atlas_gatekeeper',
    timeRule: 'gravity_gate',
    fireCooldownMs: 1
  });
  const enemyProjectiles = [];

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player: { x: 100, y: 240, width: 20, height: 20 },
    threat,
    deltaMs: 100,
    worldTimeMs: 100,
    level: 40,
    theme: { enemyColor: '#a7b0ff' },
    timeState: { movementDistance: 10, actionPulseMs: 0 }
  });

  assert.equal(boss.activeTimeRule, 'gravity_gate');
  assert.equal(enemyProjectiles.length, 0);
  assert.ok(boss.telegraphs.length >= 6);
  assert.ok(boss.telegraphs.every((telegraph) => telegraph.y1 === telegraph.y2));
  assert.ok(boss.telegraphs.every((telegraph) => Math.abs(telegraph.y1 - 250) > 35));
  assert.equal(boss.visual.state, 'windup');
  assert.equal(boss.visual.lockMs, boss.telegraphs[0].chargeMs);

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player: { x: 100, y: 240, width: 20, height: 20 },
    threat,
    deltaMs: boss.telegraphs[0].chargeMs,
    worldTimeMs: 900,
    level: 40,
    theme: { enemyColor: '#a7b0ff' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.ok(enemyProjectiles.length >= 6);
  assert.ok(enemyProjectiles.every((projectile) => projectile.timeRule === 'gravity_gate'));
  assert.ok(enemyProjectiles.every((projectile) => Math.abs(projectile.y - 250) > 35));
  assert.deepEqual(boss.telegraphs, []);
  assert.equal(boss.visual.state, 'attack');
  assert.equal(boss.visual.lockMs, 510);
});

test('null vanguard previews each protocol-collapse cycle before matching fire', () => {
  const boss = createTestBoss({
    name: '零点前哨',
    archetype: 'theme_boss',
    visualId: 'null_vanguard',
    timeRule: 'protocol_collapse',
    color: '#ff4b3e',
    fireCooldownMs: 1
  });
  const enemyProjectiles = [];
  const player = { x: 100, y: 240, width: 20, height: 20 };
  const cycles = [
    { cycle: 0, kind: 'protocol_collapse_radial', count: 10, speed: 245 },
    { cycle: 1, kind: 'protocol_collapse_narrow', count: 5, speed: 340 },
    { cycle: 2, kind: 'protocol_collapse_wide', count: 5, speed: 220 }
  ];

  const advance = (deltaMs, worldTimeMs) => updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs,
    worldTimeMs,
    level: 50,
    theme: { enemyColor: '#ff4b3e' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  for (const expected of cycles) {
    boss.fireCooldownMs = 1;
    if (boss.visual) {
      boss.visual.state = 'idle';
      boss.visual.lockMs = 0;
    }
    const projectileCount = enemyProjectiles.length;

    advance(16, expected.cycle * 1000 + 16);

    assert.equal(enemyProjectiles.length, projectileCount);
    assert.equal(boss.ruleCycle, expected.cycle);
    assert.equal(boss.telegraphs.length, expected.count);
    assert.ok(boss.telegraphs.every((telegraph) => telegraph.kind === expected.kind));
    assert.equal(boss.visual.state, 'windup');
    assert.equal(boss.visual.lockMs, boss.telegraphs[0].chargeMs);

    advance(boss.telegraphs[0].chargeMs, expected.cycle * 1000 + 800);

    const volley = enemyProjectiles.slice(projectileCount);
    assert.equal(volley.length, expected.count);
    assert.ok(volley.every((projectile) => projectile.timeRule === 'protocol_collapse'));
    assert.ok(volley.every((projectile) => Math.round(Math.hypot(projectile.vx, projectile.vy)) === expected.speed));
    if (expected.cycle > 0) {
      assert.ok(volley.every((projectile) => projectile.protocolCycle === expected.cycle));
    }
    assert.deepEqual(boss.telegraphs, []);
    assert.equal(boss.visual.state, 'attack');
    assert.equal(boss.visual.lockMs, 510);
  }
});

test('null regent announces its radial crown and three null lines before firing', () => {
  const boss = createTestBoss({
    name: '零点王座',
    archetype: 'time_combo_gate',
    visualId: 'null_regent',
    timeRule: 'null_regent',
    color: '#f1fff8',
    fireCooldownMs: 1
  });
  const enemyProjectiles = [];
  const player = { x: 100, y: 240, width: 20, height: 20 };

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: 16,
    worldTimeMs: 16,
    level: 55,
    theme: { enemyColor: '#d8f7ff' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.equal(enemyProjectiles.length, 0);
  assert.ok(boss.telegraphs.length >= 16);
  assert.equal(boss.telegraphs.filter((telegraph) => telegraph.kind === 'null_regent_line').length, 3);
  assert.equal(boss.visual.state, 'windup');
  assert.equal(boss.visual.lockMs, boss.telegraphs[0].chargeMs);

  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles,
    player,
    threat,
    deltaMs: boss.telegraphs[0].chargeMs,
    worldTimeMs: 800,
    level: 55,
    theme: { enemyColor: '#d8f7ff' },
    timeState: { movementDistance: 0, actionPulseMs: 0 }
  });

  assert.ok(enemyProjectiles.length >= 16);
  assert.ok(enemyProjectiles.every((projectile) => projectile.timeRule === 'null_regent'));
  assert.equal(enemyProjectiles.filter((projectile) => projectile.nullLine).length, 3);
  assert.deepEqual(boss.telegraphs, []);
  assert.equal(boss.visual.state, 'attack');
  assert.equal(boss.visual.lockMs, 510);
});

function createTestBoss(overrides = {}) {
  return {
    name: '藤冠猎手',
    rank: 'boss',
    archetype: 'rhythm_gatekeeper',
    x: 700,
    y: 240,
    width: 72,
    height: 72,
    health: 350,
    maxHealth: 350,
    damage: 20,
    color: '#ffcd54',
    phase: 1,
    fireCooldownMs: 900,
    summonCooldownMs: 4200,
    rotation: 0,
    telegraphs: [],
    ...overrides
  };
}

function stageChapterOneSpore() {
  const player = { x: 100, y: 100, width: 20, height: 20 };
  const chanter = {
    id: 'chapter-1-spore-chanter',
    type: 'spore_chanter',
    attackProfileId: 'spore_chanter',
    x: 400,
    y: 200,
    width: 24,
    height: 24,
    damage: 40,
    health: 80,
    maxHealth: 80,
    attackTelegraphs: []
  };
  const fixedAlly = {
    id: 'chapter-1-fixed-spore-ally',
    x: 350,
    y: 200,
    width: 20,
    height: 20,
    health: 60,
    maxHealth: 100
  };
  const nearbyAlly = {
    id: 'chapter-1-nearby-spore-ally',
    x: 280,
    y: 200,
    width: 20,
    height: 20,
    health: 99,
    maxHealth: 100
  };
  const projectiles = [];
  const director = new HostileAttackDirector({
    profileLookup: (source) => source === chanter ? HOSTILE_ATTACK_PROFILES.spore_chanter : null,
    logger: { warn() {} }
  });
  const frame = {
    deltaMs: 600,
    player,
    sources: [chanter, fixedAlly, nearbyAlly],
    projectiles,
    timeState: { actionPulseMs: 0 }
  };

  director.update(frame);
  frame.deltaMs = 720;
  director.update(frame);
  const seed = projectiles.find((entity) => entity.visualKind === 'hollow_spore_seed');
  assert.ok(seed);

  return { chanter, fixedAlly, nearbyAlly, director, frame, projectiles, seed };
}
