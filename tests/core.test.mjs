import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { ACTION_COSTS, getActionTimeMs } from '../js/core/action-cost-table.js';
import { getWeaponEffectProfile } from '../js/core/weapon-effect-profiles.js';
import { TimeController } from '../js/core/time-controller.js';
import { calculateThreat } from '../js/core/threat-system.js';
import { applyWeaponGemPickup, createProjectiles, getWeaponStats, tryEvolveWeapon, WEAPON_ORDER, WEAPONS } from '../js/core/weapon-system.js';
import { applyUpgrade, createPlayerProgression } from '../js/core/progression.js';
import { ComboTracker } from '../js/core/combo-tracker.js';
import { createSplitChildren, projectileIntersectsTarget, resolvePlayerProjectileHits } from '../js/game/combat-system.js';
import { createCharacterVisual } from '../js/game/character-visual-system.js';
import { createBoss, createEnemy, getThemeForLevel } from '../js/game/encounter-system.js';
import { GameEngine, getGemPickupAction } from '../js/game/game-engine.js';
import { ATTACK_PRIMITIVE, COUNTER_KIND, defineAction, defineAttackProfile, definePattern } from '../js/game/hostile-attack-data.js';
import { AudioFeedback } from '../js/game/audio-system.js';
import { InputManager } from '../js/game/input-manager.js';
import { createPlayerAttackState } from '../js/game/player-attack-system.js';
import { ParticleSystem } from '../js/game/particle-system.js';
import { Renderer } from '../js/game/renderer.js';
import { createUiControllerFixture } from './helpers/ui-controller-fixture.mjs';
import { updateProjectiles } from '../js/game/motion-system.js';
import { HostileAttackDirector } from '../js/game/hostile-attack-system.js';
import { WORLD } from '../js/game/world-data.js';

test('world time advances from actual movement distance', () => {
  const time = new TimeController();

  const frozen = time.update(100, { movementDistance: 0, sprinting: false });
  assert.equal(frozen.scale, 0);
  assert.equal(frozen.label, '时间静止');
  assert.equal(time.worldTimeMs, 0);

  const flowing = time.update(100, { movementDistance: 20, sprinting: false });
  assert.equal(flowing.scale, 1);
  assert.equal(flowing.label, '时间流动中...');
  assert.equal(time.worldTimeMs, 100);
  assert.equal(flowing.movementDistance, 20);
  assert.equal(flowing.actionPulseMs, 0);

  const sprinting = time.update(100, { movementDistance: 20, sprinting: true });
  assert.equal(sprinting.scale, 1.35);
  assert.equal(time.worldTimeMs, 235);
});

test('movement key without displacement does not advance world time or clear pressure', () => {
  const time = new TimeController({ stillnessGraceMs: 200 });

  time.update(260, { movementDistance: 0, moving: true });
  assert.equal(time.worldTimeMs, 0);
  assert.ok(time.pressure > 0);

  const blocked = time.update(100, { movementDistance: 0, moving: true });
  assert.equal(blocked.scale, 0);
  assert.equal(time.worldTimeMs, 0);
  assert.ok(time.pressure > 0);
});

test('queued action time advances less than equivalent movement time', () => {
  const time = new TimeController();
  const fullMovementMs = 20 * ACTION_COSTS.moveMsPerPixel;
  const actionPulseMs = getActionTimeMs('pickupUltimateGem');

  assert.ok(actionPulseMs > 0);
  assert.ok(actionPulseMs < fullMovementMs);

  time.queueActionTime(actionPulseMs);
  const state = time.update(100, { movementDistance: 0 });

  assert.equal(state.movementDistance, 0);
  assert.equal(state.actionPulseMs, actionPulseMs);
  assert.equal(time.worldTimeMs, actionPulseMs);
  assert.equal(state.label, '时间流动中...');
});

test('weapon skill action cost is heavier than shooting but still below full movement', () => {
  const shootPulseMs = getActionTimeMs('shoot');
  const skillPulseMs = getActionTimeMs('weaponSkill');
  const fullMovementMs = 20 * ACTION_COSTS.moveMsPerPixel;

  assert.ok(skillPulseMs > shootPulseMs);
  assert.ok(skillPulseMs < fullMovementMs);
});

test('shooting while stationary creates an action pulse and advances world systems', () => {
  const shootPulseMs = getActionTimeMs('shoot');
  assert.equal(shootPulseMs, 36);

  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  const target = engine.enemies[0];
  Object.assign(target, {
    x: 320,
    y: 288,
    speed: 100,
    fireCooldownMs: 999999,
    specialCooldownMs: 999999
  });
  engine.enemies = [target];
  let firstFrame = true;
  engine.input = {
    getMovementVector: () => ({ x: 0, y: 0 }),
    getShootSignal: () => {
      const signal = { down: true, pressed: firstFrame, released: false };
      firstFrame = false;
      return signal;
    },
    isAnyDown: () => false
  };
  const targetStartX = target.x;

  engine.update(16.67);

  assert.ok(engine.playerProjectiles.length > 0);
  assert.equal(engine.timeState.actionPulseMs, shootPulseMs);
  assert.equal(engine.timeState.label, '时间流动中...');
  assert.equal(engine.worldTimeMs, shootPulseMs);
  assert.ok(target.x < targetStartX);

  const targetAfterShotX = target.x;
  engine.update(16.67);

  assert.equal(engine.timeState.actionPulseMs, 0);
  assert.equal(engine.timeState.worldDeltaMs, 16.67);
  assert.equal(engine.worldTimeMs, 52.67);
  assert.ok(target.x < targetAfterShotX);
});

test('shoot action time does not stack on top of faster movement time', () => {
  const time = new TimeController();
  time.queueActionTime(getActionTimeMs('shoot'));

  const state = time.update(100, { movementDistance: 20, actionActive: true });

  assert.equal(state.movementDistance, 20);
  assert.equal(state.actionPulseMs, 36);
  assert.equal(state.worldDeltaMs, 100);
  assert.equal(state.worldTimeMs, 100);
});

test('every weapon release enters authored attack state without changing the player collision box', () => {
  for (const weaponId of WEAPON_ORDER) {
    const engine = makeAttackEngine(weaponId);
    engine.fireClockMs = 1000;
    const collisionSize = { width: engine.player.width, height: engine.player.height };

    engine.tryShoot();

    assert.equal(engine.player.visual.state, 'attack', weaponId);
    assert.equal(engine.player.visual.elapsedMs, 0, weaponId);
    assert.equal(engine.player.visual.lockMs, 280, weaponId);
    assert.deepEqual(
      { width: engine.player.width, height: engine.player.height },
      collisionSize,
      weaponId
    );
  }
});

test('shooting backward keeps the authored player facing the projectile target', () => {
  const engine = makeShootingEngine();
  engine.player.facingX = -1;
  engine.player.visual.facingX = -1;
  engine.enemies = [{
    x: 320,
    y: 100,
    width: 20,
    height: 20,
    health: 100,
    maxHealth: 100
  }];
  engine.fireClockMs = 1000;

  engine.tryShoot();

  assert.ok(engine.playerProjectiles[0].vx > 0);
  assert.equal(engine.player.facingX, 1);
  assert.equal(engine.player.visual.facingX, 1);
});

test('backpedaling during an attack keeps the authored player facing the target', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  const target = engine.enemies[0];
  Object.assign(target, {
    x: 320,
    y: 288,
    health: 100,
    maxHealth: 100,
    speed: 0,
    fireCooldownMs: 999999,
    specialCooldownMs: 999999
  });
  engine.enemies = [target];
  engine.input = {
    getMovementVector: () => ({ x: -1, y: 0 }),
    getShootSignal: () => ({ down: true, pressed: true, released: false }),
    isAnyDown: () => false
  };

  const startX = engine.player.x;
  engine.update(16.67);

  assert.ok(engine.player.x < startX);
  assert.ok(engine.playerProjectiles[0].vx > 0);
  assert.equal(engine.player.visual.state, 'attack');
  assert.equal(engine.player.visual.facingX, 1);
});

test('world updates advance living enemy movement animation while preserving player-facing aim', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  const target = engine.enemies[0];
  Object.assign(target, {
    x: 320,
    y: 288,
    speed: 100,
    fireCooldownMs: 999999,
    specialCooldownMs: 999999
  });
  target.visual.lastX = target.x;
  target.visual.lastY = target.y;
  engine.enemies = [target];
  engine.input = {
    getMovementVector: () => ({ x: 1, y: 0 }),
    getShootSignal: () => ({ down: false, pressed: false, released: false }),
    isAnyDown: () => false
  };

  engine.update(16.67);
  engine.update(16.67);
  engine.update(16.67);

  assert.equal(target.visual.state, 'move');
  assert.ok(target.visual.elapsedMs > 0);
  assert.equal(target.facingX, -1);
  assert.equal(target.visual.facingX, -1);
});

test('weapon hits and contact damage drive hostile hurt and attack animations', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  const target = engine.enemies[0];
  Object.assign(target, {
    x: 320,
    y: 288,
    health: 100,
    maxHealth: 100,
    speed: 0,
    damage: 10,
    fireCooldownMs: 999999,
    specialCooldownMs: 999999
  });
  engine.enemies = [target];
  engine.playerProjectiles = [{
    x: target.x,
    y: target.y,
    width: target.width,
    height: target.height,
    damage: 1,
    pierceLeft: 1
  }];

  engine.handlePlayerProjectiles();

  assert.equal(target.visual.state, 'hurt');
  assert.equal(target.visual.lockMs, 140);

  Object.assign(target.visual, { state: 'idle', elapsedMs: 0, lockMs: 0 });
  target.x = engine.player.x;
  target.y = engine.player.y;
  engine.player.invulnerableMs = 0;
  engine.enemyProjectiles = [];
  engine.lastMovementDistance = 0;
  engine.handleEnemyDamage();

  assert.equal(target.visual.state, 'attack');
  assert.equal(target.visual.lockMs, 160);
});

test('stationary shot advances authored attack elapsed time through its action pulse', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  const target = engine.enemies[0];
  Object.assign(target, {
    x: 320,
    y: 288,
    speed: 0,
    fireCooldownMs: 999999,
    specialCooldownMs: 999999
  });
  engine.enemies = [target];
  engine.fireClockMs = 1000;
  engine.tryShoot();
  engine.processAttackInput = () => {};
  engine.input = {
    getMovementVector: () => ({ x: 0, y: 0 }),
    isAnyDown: () => false
  };

  engine.update(100);

  assert.equal(engine.timeState.worldDeltaMs, 36);
  assert.equal(engine.worldTimeMs, 36);
  assert.equal(engine.player.visual.state, 'attack');
  assert.equal(engine.player.visual.elapsedMs, 36);
  assert.equal(engine.player.visual.lockMs, 244);
});

test('stationary shot advances player projectiles and world time together', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  // Keep the encounter alive: a cleared first wave now correctly removes lingering shots for its safe guide.
  engine.fireClockMs = 1000;
  engine.tryShoot();
  const startX = engine.playerProjectiles[0].x;
  engine.processAttackInput = () => {};
  engine.input = {
    getMovementVector: () => ({ x: 0, y: 0 }),
    isAnyDown: () => false
  };

  engine.update(100);

  assert.ok(engine.playerProjectiles[0].x > startX);
  assert.equal(engine.timeState.worldDeltaMs, 36);
  assert.equal(engine.worldTimeMs, 36);
});

test('stationary shot can hit after initiating world time', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.fireClockMs = 1000;
  const target = engine.enemies[0];
  Object.assign(target, {
    x: engine.player.x + 120,
    y: engine.player.y,
    health: 100,
    maxHealth: 100,
    speed: 0,
    shieldActive: false,
    fireCooldownMs: 999999,
    specialCooldownMs: 999999
  });
  engine.enemies = [target];
  engine.tryShoot();
  engine.processAttackInput = () => {};
  engine.input = {
    getMovementVector: () => ({ x: 0, y: 0 }),
    isAnyDown: () => false
  };

  for (let frame = 0; frame < 10 && target.health === target.maxHealth; frame += 1) {
    engine.update(50);
  }

  assert.ok(target.health < target.maxHealth);
  assert.equal(engine.timeState.worldDeltaMs, 0);
  assert.equal(engine.worldTimeMs, 36);
});

test('new run rune blade acquires a spawned target while stationary', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  const target = engine.enemies[0];
  Object.assign(target, {
    x: 320,
    y: 288,
    health: 100,
    maxHealth: 100,
    speed: 0,
    fireCooldownMs: 999999,
    specialCooldownMs: 999999
  });
  engine.enemies = [target];
  let firing = true;
  engine.input = {
    getMovementVector: () => ({ x: 0, y: 0 }),
    getShootSignal: () => ({ down: firing, pressed: firing, released: false }),
    isAnyDown: () => false
  };

  engine.update(16.67);
  firing = false;

  assert.equal(engine.activeWeaponId, 'basic_knife');
  assert.equal(engine.playerProjectiles.length, 1);
  const [projectile] = engine.playerProjectiles;
  assert.equal(projectile.visualType, 'rune_blade');
  for (const value of [projectile.x, projectile.y, projectile.vx, projectile.vy]) {
    assert.ok(Number.isFinite(value));
  }

  for (let frame = 0; frame < 30 && target.health === 100; frame += 1) {
    engine.update(16.67);
  }
  assert.ok(target.health < 100);
  assert.equal(engine.worldTimeMs, 36);
});

test('windup commands lock the authored player visual for their command duration', () => {
  const engine = makeShootingEngine();
  engine.weaponEffects = { emit() {} };

  engine.handleAttackCommand({
    type: 'windup-start',
    attackToken: 'basic_knife:windup',
    durationMs: 180
  }, getWeaponStats('basic_knife', 1));

  assert.equal(engine.player.visual.state, 'windup');
  assert.equal(engine.player.visual.elapsedMs, 0);
  assert.equal(engine.player.visual.lockMs, 180);
});

test('stationary charging advances attack ratio and world time', () => {
  const engine = makeAttackEngine('thunder_bow');
  engine.input.getShootSignal = () => ({ down: true, pressed: true, released: false });
  engine.fireClockMs = 0;
  engine.processAttackInput();

  engine.input.getShootSignal = () => ({ down: true, pressed: false, released: false });
  engine.fireClockMs = 450;
  engine.processAttackInput();
  const timeState = engine.time.update(450, {
    movementDistance: 0,
    sprinting: false,
    actionActive: engine.attackTimeActive
  });

  assert.equal(timeState.worldDeltaMs, 450);
  assert.equal(engine.time.worldTimeMs, 450);
  assert.equal(engine.attackState.phase, 'charging');
  assert.equal(engine.fireClockMs, 450);
});

test('opening an overlay and switching weapons cancel charge and queued bursts', () => {
  const engine = makeAttackEngine('thunder_bow');
  engine.attackState = {
    ...createPlayerAttackState(),
    phase: 'charging',
    weaponId: 'thunder_bow',
    attackToken: 'thunder_bow:0',
    thresholdIndex: 1
  };
  engine.openUpgrade();
  assert.equal(engine.attackState.phase, 'idle');

  engine.attackState = {
    ...createPlayerAttackState(),
    phase: 'releasing',
    weaponId: 'pulse_rifle',
    queue: [{ releaseAtMs: 99 }]
  };
  engine.switchWeapon();
  assert.deepEqual(engine.attackState.queue, []);
});

test('pulse rifle engine releases share one attack id across the three-shot queue', () => {
  const engine = makeAttackEngine('pulse_rifle');
  engine.fireClockMs = 1000;
  engine.input.getShootSignal = () => ({ down: true, pressed: true, released: false });
  engine.processAttackInput();
  engine.input.getShootSignal = () => ({ down: true, pressed: false, released: false });
  for (const nowMs of [1055, 1110]) {
    engine.fireClockMs = nowMs;
    engine.processAttackInput();
  }

  assert.equal(engine.playerProjectiles.length, 3);
  assert.equal(new Set(engine.playerProjectiles.map((projectile) => projectile.attackId)).size, 1);
  assert.deepEqual(engine.playerProjectiles.map((projectile) => projectile.sequenceIndex), [0, 1, 2]);
});

test('game engine reports actual player displacement for time accounting', () => {
  const engine = makeMovementEngine({ movement: { x: 1, y: 0 } });

  const movementDistance = engine.movePlayer(100);

  assert.equal(movementDistance, 20);
  assert.equal(engine.player.x, 120);
  assert.equal(engine.player.y, 100);
});

test('charging applies only the authored bow and cannon movement penalties', () => {
  const bow = makeMovementEngine({ movement: { x: 1, y: 0 } });
  bow.activeWeaponId = 'thunder_bow';
  bow.weaponLevels = { thunder_bow: 1 };
  bow.attackState = { ...createPlayerAttackState(), phase: 'charging', weaponId: 'thunder_bow' };
  assert.equal(Number(bow.movePlayer(100).toFixed(2)), 18.4);

  const cannon = makeMovementEngine({ movement: { x: 1, y: 0 } });
  cannon.activeWeaponId = 'chrono_cannon';
  cannon.weaponLevels = { chrono_cannon: 1 };
  cannon.attackState = { ...createPlayerAttackState(), phase: 'charging', weaponId: 'chrono_cannon' };
  assert.equal(Number(cannon.movePlayer(100).toFixed(2)), 17.2);

  const ordinary = makeMovementEngine({ movement: { x: 1, y: 0 } });
  ordinary.activeWeaponId = 'basic_knife';
  ordinary.weaponLevels = { basic_knife: 1 };
  ordinary.attackState = { ...createPlayerAttackState(), phase: 'idle', weaponId: 'basic_knife' };
  assert.equal(Number(ordinary.movePlayer(100).toFixed(2)), 20);
});

test('clamped movement does not count as time movement', () => {
  const engine = makeMovementEngine({
    x: WORLD.width - 20,
    movement: { x: 1, y: 0 }
  });

  const movementDistance = engine.movePlayer(100);

  assert.equal(movementDistance, 0);
  assert.equal(engine.player.x, WORLD.width - 20);
});

test('only high value gem pickups create action time pulses', () => {
  assert.equal(getGemPickupAction('normal'), null);
  assert.equal(getGemPickupAction('ultimate'), 'pickupUltimateGem');
  assert.equal(getGemPickupAction('advanced'), 'pickupAdvancedGem');
  assert.equal(getGemPickupAction('shield'), 'pickupShieldGem');
  assert.equal(getGemPickupAction('relic'), 'pickupRelic');
});

test('stillness pressure accumulates without advancing world time', () => {
  const time = new TimeController({ stillnessGraceMs: 500 });

  time.update(400, { movementDistance: 0 });
  assert.equal(time.worldTimeMs, 0);
  assert.equal(time.pressure, 0);

  time.update(300, { movementDistance: 0 });
  assert.equal(time.worldTimeMs, 0);
  assert.equal(time.pressure, 0.2);

  time.update(100, { movementDistance: 20 });
  assert.equal(time.pressure, 0);
});

test('threat score increases with boss, elites, projectiles, and time pressure', () => {
  const low = calculateThreat({
    level: 1,
    enemies: [{ rank: 'basic' }],
    projectiles: [],
    boss: null,
    timePressure: 0
  });

  const high = calculateThreat({
    level: 16,
    enemies: [
      { rank: 'elite' },
      { rank: 'elite' },
      { rank: 'basic' },
      { rank: 'support' },
      { rank: 'hazard' }
    ],
    projectiles: Array.from({ length: 24 }, () => ({})),
    boss: { phase: 2 },
    timePressure: 4
  });

  assert.ok(low.score >= 0 && low.score <= 10);
  assert.ok(high.score > low.score);
  assert.ok(high.score <= 10);
  assert.ok(high.modifiers.playerSpeedMultiplier > low.modifiers.playerSpeedMultiplier);
  assert.ok(high.modifiers.enemyAggression > low.modifiers.enemyAggression);
  assert.ok(high.visuals.shake > low.visuals.shake);
});

test('basic knife follows its authored damage and multishot growth curve', () => {
  const stats = getWeaponStats('basic_knife', 5);

  assert.equal(stats.damage, 11);
  assert.equal(stats.projectileSpeed, 800);
  assert.equal(stats.projectileCount, 2);

  const bullets = createProjectiles({
    weaponId: 'basic_knife',
    level: 5,
    origin: { x: 100, y: 200 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  });

  assert.equal(bullets.length, 2);
  assert.deepEqual(bullets.map((bullet) => bullet.damage), [9.24, 9.24]);
  assert.ok(bullets[0].vy < 0);
  assert.ok(bullets[1].vy > 0);
});

test('projectile damage stays finite when an invalid damage scale reaches the builder', () => {
  const [projectile] = createProjectiles({
    weaponId: 'basic_knife',
    level: 1,
    origin: { x: 100, y: 200 },
    direction: { x: 1, y: 0 },
    owner: 'player',
    damageScale: Number.NaN
  });

  assert.equal(projectile.damage, 0.25);
});

test('weapon families fire distinct projectile patterns beyond renamed stats', () => {
  const scatter = createProjectiles({
    weaponId: 'scatter_fang',
    level: 1,
    origin: { x: 100, y: 200 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  });
  const cannon = createProjectiles({
    weaponId: 'chrono_cannon',
    level: 1,
    origin: { x: 100, y: 200 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  });

  assert.ok(scatter.length >= 5, 'scatter fang should feel like a spread weapon immediately');
  assert.ok(new Set(scatter.map((bullet) => Math.round(bullet.vy))).size >= 5);
  assert.equal(cannon.length, 1);
  assert.ok(cannon[0].blastRadius >= 34, 'chrono cannon should carry explosion data');
});

test('rare weapon families carry real impact traits beyond base stats', () => {
  const voidShot = createProjectiles({
    weaponId: 'void_repeater',
    level: 1,
    origin: { x: 100, y: 200 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  })[0];
  const thunderShot = createProjectiles({
    weaponId: 'thunder_bow',
    level: 1,
    origin: { x: 100, y: 200 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  })[0];
  const lotusProjectiles = createProjectiles({
    weaponId: 'singularity_lotus',
    level: 1,
    origin: { x: 100, y: 200 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  });
  const lotusField = lotusProjectiles.find((projectile) => projectile.persistentType === 'singularity');

  assert.equal(voidShot.slowMs, 0);
  assert.ok(voidShot.riftSlowMs >= 700);
  assert.ok(voidShot.riftSlowMultiplier < 1);
  assert.ok(voidShot.riftPullRadius >= 70);
  assert.ok(thunderShot.chainJumps >= 1);
  assert.ok(thunderShot.chainRadius >= 60);
  assert.ok(lotusField.pullRadius >= 70);
  assert.ok(lotusField.pullStrength >= 12);
});

test('weapon catalogue covers the missing magic, beam, zone, summon, and curse archetypes', () => {
  const required = {
    starfall_staff: 'magic',
    prism_beam: 'beam',
    rune_codex: 'zone',
    spirit_bell: 'summon',
    corrosive_hex: 'curse'
  };

  for (const [weaponId, weaponClass] of Object.entries(required)) {
    assert.equal(WEAPONS[weaponId]?.weaponClass, weaponClass, `${weaponId} should fill the ${weaponClass} gap`);
    assert.ok(WEAPON_ORDER.includes(weaponId), `${weaponId} should be collectible through the weapon order`);
    assert.ok(WEAPONS[weaponId].evolutions.length >= 2, `${weaponId} should have route choices`);
  }
});

test('magic staff projectiles home toward targets instead of flying as renamed bullets', () => {
  const [projectile] = createProjectiles({
    weaponId: 'starfall_staff',
    level: 1,
    origin: { x: 80, y: 80 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  });

  assert.equal(projectile.damageType, 'magic');
  assert.ok(projectile.homingStrength > 0);

  updateProjectiles([projectile], 120, { x: 0, y: 0, width: 20, height: 20 }, {
    targets: [{ x: 190, y: 170, width: 24, height: 24 }]
  });

  assert.ok(projectile.vy > 0, 'homing magic should bend toward a lower target');
});

test('prism beam follows its aim vector across the arena with a forgiving line hitbox', () => {
  const direction = { x: 0.6, y: 0.8 };
  const [beam] = createProjectiles({
    weaponId: 'prism_beam',
    level: 1,
    origin: { x: 80, y: 120 },
    direction,
    owner: 'player'
  });
  const beamLength = Math.hypot(beam.endX - beam.startX, beam.endY - beam.startY);
  const targetAt = (along, lateral = 0) => {
    const centerX = beam.startX + direction.x * along - direction.y * lateral;
    const centerY = beam.startY + direction.y * along + direction.x * lateral;
    return { x: centerX - 10, y: centerY - 10, width: 20, height: 20 };
  };

  assert.equal(beam.weaponClass, 'beam');
  assert.equal(beam.beam, true);
  assert.equal(beam.shape, 'line');
  assert.ok(beamLength >= 640, `expected arena-range beam, got ${beamLength}`);
  assert.ok(beam.lineWidth >= 20, `expected readable hit envelope, got ${beam.lineWidth}`);
  assert.equal(projectileIntersectsTarget(beam, targetAt(520)), true);
  assert.equal(projectileIntersectsTarget(beam, targetAt(320, 64)), false);
  assert.ok(beam.pierceLeft >= 4);
  assert.ok(beam.lifeMs <= 220);
  assert.equal(beam.impactVisual, 'prism_contact');

  const leftBeam = createProjectiles({
    weaponId: 'prism_beam',
    level: 1,
    origin: { x: 400, y: 300 },
    direction: { x: -1, y: 0 },
    owner: 'player'
  });
  updateProjectiles(leftBeam, 16, { x: 380, y: 290, width: 20, height: 20 });
  assert.equal(leftBeam.length, 1, 'a beam crossing the arena should survive when its far endpoint is offscreen');
});

test('rune codex creates a persistent zone that damages enemies inside its radius', () => {
  const enemies = [
    { id: 'inside', x: 140, y: 100, width: 20, height: 20, health: 40, maxHealth: 40, shieldActive: false },
    { id: 'outside', x: 260, y: 100, width: 20, height: 20, health: 40, maxHealth: 40, shieldActive: false }
  ];
  const effects = [];

  const [zone] = createProjectiles({
    weaponId: 'rune_codex',
    level: 1,
    origin: { x: 100, y: 100 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  });

  resolvePlayerProjectileHits({
    projectiles: [zone],
    enemies,
    boss: null,
    onImpactEffect: (effect) => effects.push(effect.kind)
  });

  assert.equal(zone.weaponClass, 'zone');
  assert.ok(zone.zoneRadius >= 48);
  assert.ok(enemies.find((enemy) => enemy.id === 'inside').health < 40);
  assert.equal(enemies.find((enemy) => enemy.id === 'outside').health, 40);
  assert.ok(effects.includes('zone'));
});

test('spirit bell summons autonomous familiars that fire at nearby enemies', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.player = { x: 100, y: 100, width: 20, height: 20 };
  engine.activeWeaponId = 'spirit_bell';
  engine.weaponLevels = { spirit_bell: 1 };
  engine.weaponEvolutions = {};
  engine.playerProjectiles = createProjectiles({
    weaponId: 'spirit_bell',
    level: 1,
    origin: { x: 120, y: 110 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  });
  engine.enemies = [{ id: 'target', x: 240, y: 110, width: 20, height: 20, health: 40, maxHealth: 40 }];
  engine.boss = null;

  engine.updateSummons(520);

  const bolt = engine.playerProjectiles.find((projectile) => projectile.summonedBolt);
  assert.ok(bolt);
  assert.equal(bolt.visualType, 'spirit_bolt');
  assert.ok(bolt.trailMaxSegments <= 6);
});

test('corrosive hex applies curse damage amplification and lasting damage metadata', () => {
  const enemies = [
    { id: 'target', x: 100, y: 100, width: 20, height: 20, health: 80, maxHealth: 80, shieldActive: false }
  ];
  const [hex] = createProjectiles({
    weaponId: 'corrosive_hex',
    level: 1,
    origin: { x: 106, y: 106 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  });

  resolvePlayerProjectileHits({
    projectiles: [hex],
    enemies,
    boss: null
  });

  assert.ok(enemies[0].dotMs >= 1000);
  assert.ok(enemies[0].dotDps > 0);
  assert.ok(enemies[0].damageTakenMultiplier > 1);

  resolvePlayerProjectileHits({
    projectiles: [{ x: 106, y: 106, width: 8, height: 8, damage: 10, pierceLeft: 1 }],
    enemies,
    boss: null
  });

  assert.ok(enemies[0].health <= 80 - hex.damage - 12, 'curse should amplify the follow-up hit');
});

test('corrosive hex impact creates pool sigil and harmless bottle shatter visuals', () => {
  const engine = Object.create(GameEngine.prototype);
  const effects = [];
  engine.weaponEffects = { emit: (effect) => effects.push(effect) };
  engine.particles = { burst() {}, text() {}, shockwave() {} };
  engine.triggerScreenImpact = () => {};
  engine.audio = { playWeaponImpact() {} };
  engine.activeWeaponId = 'corrosive_hex';
  const target = { x: 100, y: 100, width: 20, height: 20, health: 40 };

  engine.renderImpactEffect({
    kind: 'curse',
    target,
    projectile: { weaponId: 'corrosive_hex', curseMs: 1700 }
  });

  assert.deepEqual(
    effects.map((effect) => effect.kind).sort(),
    ['corrosive_pool', 'curse_shatter', 'curse_sigil']
  );
  assert.ok(effects.every((effect) => (effect.damage ?? 0) === 0));
});

test('prism beam impact emits a large dedicated contact marker and dense hit sparks', () => {
  const engine = Object.create(GameEngine.prototype);
  const effects = [];
  const bursts = [];
  const screenImpacts = [];
  engine.weaponEffects = { emit: (effect) => effects.push(effect) };
  engine.particles = { burst: (...args) => bursts.push(args) };
  engine.triggerScreenImpact = (...args) => screenImpacts.push(args);
  engine.audio = { playWeaponImpact() {} };
  engine.activeWeaponId = 'prism_beam';

  engine.renderImpactEffect({
    kind: 'weapon_hit',
    target: { x: 100, y: 100, width: 24, height: 24, health: 40 },
    projectile: {
      weaponId: 'prism_beam',
      color: '#f7fbff',
      impactVisual: 'prism_contact'
    }
  });

  assert.equal(effects.length, 1);
  assert.equal(effects[0].impactVisual, 'prism_contact');
  assert.ok(effects[0].radius >= 26);
  assert.ok(effects[0].lifeMs >= 180);
  assert.ok(bursts[0][3] >= 5);
  assert.ok(screenImpacts[0][0] >= 5);
});

test('evolution routes change combat tradeoffs instead of only changing names', () => {
  const baseline = getWeaponStats('basic_knife', 5);
  const tempo = getWeaponStats('basic_knife', 5, { evolutionRouteId: 'wind_blade_array' });
  const burst = getWeaponStats('basic_knife', 5, { evolutionRouteId: 'vital_razor_bloom' });

  assert.ok(tempo.cooldownMs < baseline.cooldownMs);
  assert.ok(tempo.damage < baseline.damage);
  assert.ok(tempo.projectileCount > baseline.projectileCount);
  assert.ok(burst.damage > baseline.damage);
  assert.ok(burst.cooldownMs > baseline.cooldownMs);
  assert.ok(burst.projectileSize > baseline.projectileSize);
});

test('blast weapon projectiles damage nearby enemies as a distinct behavior', () => {
  const enemies = [
    { id: 'direct', x: 100, y: 100, width: 20, height: 20, health: 40, maxHealth: 40, shieldActive: false },
    { id: 'nearby', x: 132, y: 100, width: 20, height: 20, health: 12, maxHealth: 12, shieldActive: false },
    { id: 'far', x: 220, y: 100, width: 20, height: 20, health: 12, maxHealth: 12, shieldActive: false }
  ];
  const defeated = [];
  const projectile = {
    x: 106,
    y: 106,
    width: 8,
    height: 8,
    damage: 20,
    pierceLeft: 1,
    blastRadius: 42
  };

  resolvePlayerProjectileHits({
    projectiles: [projectile],
    enemies,
    boss: null,
    onEnemyDefeated: (enemy) => defeated.push(enemy.id)
  });

  assert.equal(enemies.find((enemy) => enemy.id === 'direct').health, 20);
  assert.equal(enemies.find((enemy) => enemy.id === 'far').health, 12);
  assert.deepEqual(defeated, ['nearby']);
  assert.equal(enemies.some((enemy) => enemy.id === 'nearby'), false);
});

test('projectile kill callbacks include projectile context for build detection', () => {
  const enemies = [
    { id: 'target', x: 100, y: 100, width: 20, height: 20, health: 5, maxHealth: 5, shieldActive: false }
  ];
  const received = [];

  resolvePlayerProjectileHits({
    projectiles: [{
      weaponId: 'chrono_cannon',
      x: 106,
      y: 106,
      width: 8,
      height: 8,
      damage: 20,
      pierceLeft: 1,
      countered: true,
      evolutionPath: 'burst'
    }],
    enemies,
    boss: null,
    onEnemyDefeated: (enemy, projectile) => received.push({
      id: enemy.id,
      weaponId: projectile?.weaponId,
      countered: projectile?.countered,
      path: projectile?.evolutionPath
    })
  });

  assert.deepEqual(received, [{
    id: 'target',
    weaponId: 'chrono_cannon',
    countered: true,
    path: 'burst'
  }]);
});

test('void repeater projectiles slow enemies on hit', () => {
  const enemies = [
    { id: 'target', x: 100, y: 100, width: 20, height: 20, health: 50, maxHealth: 50, shieldActive: false }
  ];

  resolvePlayerProjectileHits({
    projectiles: [{
      weaponId: 'void_repeater',
      x: 106,
      y: 106,
      width: 8,
      height: 8,
      damage: 5,
      pierceLeft: 1,
      slowMs: 900,
      slowMultiplier: 0.45
    }],
    enemies,
    boss: null
  });

  assert.equal(enemies[0].slowMs, 900);
  assert.equal(enemies[0].slowMultiplier, 0.45);
});

test('thunder bow projectiles chain damage into nearby enemies', () => {
  const enemies = [
    { id: 'direct', x: 100, y: 100, width: 20, height: 20, health: 50, maxHealth: 50, shieldActive: false },
    { id: 'nearby', x: 146, y: 100, width: 20, height: 20, health: 8, maxHealth: 8, shieldActive: false },
    { id: 'far', x: 260, y: 100, width: 20, height: 20, health: 8, maxHealth: 8, shieldActive: false }
  ];
  const defeated = [];

  resolvePlayerProjectileHits({
    projectiles: [{
      weaponId: 'thunder_bow',
      x: 106,
      y: 106,
      width: 8,
      height: 8,
      damage: 16,
      pierceLeft: 1,
      chainJumps: 1,
      chainRadius: 72
    }],
    enemies,
    boss: null,
    onEnemyDefeated: (enemy) => defeated.push(enemy.id)
  });

  assert.deepEqual(defeated, ['nearby']);
  assert.equal(enemies.some((enemy) => enemy.id === 'nearby'), false);
  assert.equal(enemies.find((enemy) => enemy.id === 'far').health, 8);
});

test('singularity lotus projectiles pull nearby enemies toward the hit point', () => {
  const enemies = [
    { id: 'direct', x: 100, y: 100, width: 20, height: 20, health: 50, maxHealth: 50, shieldActive: false },
    { id: 'nearby', x: 168, y: 100, width: 20, height: 20, health: 30, maxHealth: 30, shieldActive: false }
  ];

  resolvePlayerProjectileHits({
    projectiles: [{
      weaponId: 'singularity_lotus',
      x: 106,
      y: 106,
      width: 8,
      height: 8,
      damage: 5,
      pierceLeft: 1,
      pullRadius: 90,
      pullStrength: 18
    }],
    enemies,
    boss: null
  });

  assert.ok(enemies.find((enemy) => enemy.id === 'nearby').x < 168);
});

test('special weapon impacts emit feedback events for visual hit reactions', () => {
  const enemies = [
    { id: 'direct', x: 100, y: 100, width: 20, height: 20, health: 50, maxHealth: 50, shieldActive: false },
    { id: 'nearby', x: 146, y: 100, width: 20, height: 20, health: 30, maxHealth: 30, shieldActive: false }
  ];
  const effects = [];

  resolvePlayerProjectileHits({
    projectiles: [{
      weaponId: 'singularity_lotus',
      x: 106,
      y: 106,
      width: 8,
      height: 8,
      damage: 10,
      pierceLeft: 1,
      slowMs: 900,
      slowMultiplier: 0.45,
      chainJumps: 1,
      chainRadius: 72,
      pullRadius: 90,
      pullStrength: 18
    }],
    enemies,
    boss: null,
    onImpactEffect: (effect) => effects.push(effect.kind)
  });

  assert.ok(effects.includes('slow'));
  assert.ok(effects.includes('chain'));
  assert.ok(effects.includes('pull'));
});

test('particle system supports shockwaves for readable high-impact hits', () => {
  const particles = new ParticleSystem();

  particles.shockwave(120, 180, '#ffd95a', { radius: 72, lifeMs: 420, width: 5 });

  assert.equal(particles.rings.length, 1);
  assert.equal(particles.rings[0].radius, 72);
  assert.equal(particles.rings[0].lineWidth, 5);

  particles.update(421);

  assert.equal(particles.rings.length, 0);
});

test('particle replacement avoids shifting the full array at capacity', () => {
  const particles = new ParticleSystem();
  particles.maxParticles = 2;
  particles.emit({ x: 0, y: 0 });
  particles.emit({ x: 1, y: 0 });
  let shifts = 0;
  particles.particles.shift = function shift() {
    shifts += 1;
    return Array.prototype.shift.call(this);
  };

  particles.emit({ x: 2, y: 0 });

  assert.equal(shifts, 0);
  assert.equal(particles.particles.length, 2);
  assert.equal(particles.particles.some((particle) => particle.x === 2), true);
});

test('audio feedback records distinct cues for shooting, impacts, and build highlights', () => {
  const audio = new AudioFeedback({ contextFactory: () => null });

  assert.equal(audio.activate(), false);
  audio.playShot({ rarity: 'mythic' });
  audio.playImpact('chain');
  audio.playHighlight();
  audio.playReveal({ rarity: 'mythic', weaponClass: 'magic' });

  assert.deepEqual(audio.history.map((cue) => cue.name), [
    'shot',
    'impact:chain',
    'highlight',
    'reveal:rise',
    'reveal:impact',
    'reveal:shimmer'
  ]);
});

test('audio feedback keeps a bounded diagnostic cue history', () => {
  const audio = new AudioFeedback({ contextFactory: () => null });

  for (let index = 0; index < 300; index += 1) {
    audio.playCue(`cue-${index}`, 440, 0.05, 0.05);
  }

  assert.equal(audio.history.length, 200);
  assert.equal(audio.history[0].name, 'cue-100');
  assert.equal(audio.history.at(-1).name, 'cue-299');
});

test('game engine routes charge thresholds and pulse followups into layered weapon audio', () => {
  const engine = makeAttackEngine('thunder_bow');
  const calls = [];
  engine.weaponEffects = { emit() {}, removeWhere() {} };
  engine.audio = {
    playChargeThreshold: (weaponId, threshold) => calls.push(['charge', weaponId, threshold]),
    playBurstLayer: (weaponId, sequenceIndex) => calls.push(['burst', weaponId, sequenceIndex])
  };

  engine.handleAttackCommand(
    { type: 'charge-threshold', attackToken: 'bow:1', threshold: 0.7 },
    getWeaponStats('thunder_bow', 1)
  );

  engine.activeWeaponId = 'pulse_rifle';
  engine.weaponLevels.pulse_rifle = 1;
  engine.fireClockMs = 1000;
  engine.releaseAttack({
    type: 'fire',
    startsCycle: true,
    endsCycle: false,
    attackToken: 'pulse:1',
    sequenceIndex: 1,
    damageScale: 0.28,
    release: { projectileCount: 1, chargeRatio: 0, finisherDamageScale: 0 }
  }, getWeaponStats('pulse_rifle', 1));

  assert.deepEqual(calls, [
    ['charge', 'thunder_bow', 0.7],
    ['burst', 'pulse_rifle', 1]
  ]);
});

test('weapon reveal audio varies its signature by weapon class and rarity', () => {
  const audio = new AudioFeedback({ contextFactory: () => null });

  audio.playReveal({ rarity: 'common', weaponClass: 'projectile' });
  const commonFrequencies = audio.history.map((cue) => cue.frequency);
  audio.history = [];
  audio.playReveal({ rarity: 'mythic', weaponClass: 'magic' });
  const mythicFrequencies = audio.history.map((cue) => cue.frequency);

  assert.notDeepEqual(commonFrequencies, mythicFrequencies);
  assert.equal(mythicFrequencies.length, 3);
});

test('matching weapon gems convert into forge currency without changing level', () => {
  const loadout = {
    activeWeaponId: 'basic_knife',
    weaponLevels: {
      basic_knife: 2,
      combat_knife: 1
    }
  };

  const result = applyWeaponGemPickup(loadout, 'basic_knife');

  assert.equal(result.mode, 'convert');
  assert.deepEqual(result.reward, { ultimate: 1 });
  assert.equal(loadout.activeWeaponId, 'basic_knife');
  assert.equal(loadout.weaponLevels.basic_knife, 2);
});

test('first-time weapon pickup inherits active weapon level minus one', () => {
  const loadout = {
    activeWeaponId: 'basic_knife',
    unlockedWeapons: ['basic_knife'],
    weaponLevels: {
      basic_knife: 5,
      combat_knife: 1
    }
  };

  const result = applyWeaponGemPickup(loadout, 'combat_knife');

  assert.equal(result.mode, 'unlock');
  assert.equal(loadout.activeWeaponId, 'combat_knife');
  assert.equal(loadout.weaponLevels.combat_knife, 4);
});

test('first-time weapon inheritance never drops below level one', () => {
  const loadout = {
    activeWeaponId: 'basic_knife',
    unlockedWeapons: ['basic_knife'],
    weaponLevels: { basic_knife: 1, combat_knife: 1 }
  };

  applyWeaponGemPickup(loadout, 'combat_knife');

  assert.equal(loadout.weaponLevels.combat_knife, 1);
});

test('owned weapon keeps its higher saved level when switched back', () => {
  const loadout = {
    activeWeaponId: 'basic_knife',
    unlockedWeapons: ['basic_knife', 'combat_knife'],
    weaponLevels: { basic_knife: 2, combat_knife: 5 }
  };

  const result = applyWeaponGemPickup(loadout, 'combat_knife');

  assert.equal(result.mode, 'switch');
  assert.equal(loadout.weaponLevels.combat_knife, 5);
});

test('weapon evolution requires the paired catalyst and max weapon level', () => {
  assert.equal(tryEvolveWeapon('basic_knife', 4, ['attack_core']), null);
  assert.equal(tryEvolveWeapon('basic_knife', 5, []), null);

  const evolved = tryEvolveWeapon('basic_knife', 5, ['attack_core']);
  assert.equal(evolved.id, 'wind_blade_array');
  assert.equal(evolved.name, '绿焰刀阵');
});

test('weapon catalogue supports collectible rarity tiers and multiple evolution fantasies', () => {
  const weapons = Object.values(WEAPONS);

  assert.ok(weapons.length >= 10, 'weapon catalogue should feel collectible, not like a short loadout list');
  assert.ok(weapons.some((weapon) => weapon.rarity === 'legendary'));
  assert.ok(weapons.some((weapon) => weapon.rarity === 'mythic'));

  for (const weapon of weapons) {
    assert.equal(typeof weapon.unlockHint, 'string', `${weapon.id} should explain how it is found`);
    assert.ok(weapon.unlockHint.length > 0, `${weapon.id} should not have an empty unlock hint`);
    assert.equal(typeof weapon.rarity, 'string', `${weapon.id} should declare rarity`);
    assert.ok(Array.isArray(weapon.evolutions), `${weapon.id} should expose route choices`);
    assert.ok(weapon.evolutions.length >= 2, `${weapon.id} should have at least two evolution routes`);
  }
});

test('weapon evolution can choose a specific max-level route', () => {
  const burstRoute = tryEvolveWeapon('basic_knife', 5, ['attack_core'], 'vital_razor_bloom');

  assert.equal(burstRoute.id, 'vital_razor_bloom');
  assert.equal(burstRoute.path, 'burst');

  const defaultRoute = tryEvolveWeapon('basic_knife', 5, ['attack_core']);
  assert.equal(defaultRoute.id, 'wind_blade_array');
  assert.equal(defaultRoute.path, 'tempo');
});

test('weapon ownership and hidden rift progress persist across game instances', () => {
  const storage = createMemoryStorage();
  const first = makePersistentGameEngine(storage);

  first.applyWeaponGem('starfall_staff');
  first.gems.relic = 1;
  first.recordRelicSignal();

  const second = makePersistentGameEngine(storage);

  assert.ok(second.unlockedWeapons.includes('starfall_staff'));
  assert.equal(second.hiddenRift.progress, 1);
});

test('persistent hidden rift ignores invalid stored counters and flags', () => {
  const storage = createMemoryStorage();
  storage.setItem('prism-era-collection-profile-v1', JSON.stringify({
    hiddenRift: {
      opened: 'yes',
      progress: -8,
      requiredRelics: 0,
      pity: 'bad',
      rarePityLimit: -1,
      openedAtLevel: 'bad'
    }
  }));

  const engine = makePersistentGameEngine(storage);

  assert.deepEqual(engine.hiddenRift, {
    opened: false,
    progress: 0,
    requiredRelics: 3,
    pity: 0,
    rarePityLimit: 4,
    openedAtLevel: null
  });
});

test('duplicate weapon gems build permanent resonance for the collection', () => {
  const storage = createMemoryStorage();
  const first = makePersistentGameEngine(storage);

  first.applyWeaponGem('starfall_staff');
  first.applyWeaponGem('starfall_staff');

  const second = makePersistentGameEngine(storage);
  const collected = second.getArmoryState().weapons.find((weapon) => weapon.id === 'starfall_staff');

  assert.equal(collected.resonance, 1);
});

test('evolved weapons offer mutually exclusive overdrive and stabilize masteries', () => {
  const overdrive = getWeaponStats('basic_knife', 5, {
    evolutionRouteId: 'wind_blade_array',
    masteryId: 'overdrive'
  });
  const stabilize = getWeaponStats('basic_knife', 5, {
    evolutionRouteId: 'wind_blade_array',
    masteryId: 'stabilize'
  });

  assert.ok(overdrive.damage > stabilize.damage, 'overdrive should trade speed for a higher damage ceiling');
  assert.ok(overdrive.cooldownMs > stabilize.cooldownMs, 'stabilize should fire faster with lower peak damage');

  const engine = Object.create(GameEngine.prototype);
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 5 };
  engine.weaponEvolutions = {
    basic_knife: { id: 'wind_blade_array', name: '绿焰刀阵', path: 'tempo', color: '#00ff88' }
  };
  engine.weaponMasteries = {};
  engine.catalysts = ['attack_core'];

  const upgradeState = engine.getWeaponUpgradeState();
  assert.equal(upgradeState.masteryState, 'ready');
  assert.deepEqual(upgradeState.masteries.map((mastery) => mastery.id), ['overdrive', 'stabilize']);
});

test('choosing a weapon mastery spends advanced gems and locks out the other choice', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 5 };
  engine.weaponEvolutions = {
    basic_knife: { id: 'wind_blade_array', name: '绿焰刀阵', path: 'tempo', color: '#00ff88' }
  };
  engine.weaponMasteries = {};
  engine.progression = createPlayerProgression();
  engine.gems = { normal: 0, ultimate: 0, advanced: 2, shield: 0, relic: 0 };
  engine.ui = { setUpgradeFeedback() {} };
  engine.refreshUpgradeOptions = () => {};
  engine.setMessage = () => {};

  engine.performUpgrade('mastery:overdrive');
  engine.performUpgrade('mastery:stabilize');

  assert.equal(engine.weaponMasteries.basic_knife.id, 'overdrive');
  assert.equal(engine.gems.advanced, 0);
});

test('weapon skills inherit the selected mastery instead of reverting to the base evolution', () => {
  const engine = makeShootingEngine();
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 5 };
  engine.weaponEvolutions = {
    basic_knife: { id: 'wind_blade_array', name: '绿焰刀阵', path: 'tempo', color: '#00ff88' }
  };
  engine.weaponMasteries = {
    basic_knife: { id: 'overdrive', name: '极限过载' }
  };
  engine.skillReadyAt = 0;
  engine.worldTimeMs = 100;
  engine.setMessage = () => {};
  engine.audio = { playHighlight() {} };
  engine.particles.shockwave = () => {};

  engine.useWeaponSkill();

  const masteredDamage = getWeaponStats('basic_knife', 5, {
    evolutionRouteId: 'wind_blade_array',
    masteryId: 'overdrive'
  }).damage;
  const unmasteredDamage = getWeaponStats('basic_knife', 5, {
    evolutionRouteId: 'wind_blade_array'
  }).damage;
  assert.equal(engine.playerProjectiles[0].damage, Number((masteredDamage * 0.84).toFixed(2)));
  assert.ok(engine.playerProjectiles[0].damage > Number((unmasteredDamage * 0.84).toFixed(2)));
});

test('magic builders use petals, descending meteors, beam, rune field, spirits, and bottle arc', () => {
  const make = (weaponId) => createProjectiles({
    weaponId,
    level: 1,
    origin: { x: 100, y: 300 },
    direction: { x: 1, y: 0 },
    targetPoint: { x: 400, y: 220 },
    attackId: `${weaponId}:1`
  });

  const lotus = make('singularity_lotus');
  assert.ok(lotus.filter((entry) => entry.visualType === 'lotus_petal').length >= 4);
  assert.ok(lotus.some((entry) => entry.zone && entry.activationDelayMs > 0));

  const meteors = make('starfall_staff');
  assert.equal(meteors.length, 3);
  assert.ok(meteors.every((entry) => entry.y < 0 && entry.vy > 0));
  assert.equal(meteors.filter((entry) => entry.isFinalMeteor).length, 1);

  assert.equal(make('prism_beam')[0].visualType, 'prism_beam');
  assert.equal(make('rune_codex')[0].zonePulseLimit, 5);
  assert.ok(make('spirit_bell').every((entry) => entry.summon));
  assert.ok(make('corrosive_hex')[0].arcHeight > 0);
});

test('upgrade panel renders both mastery choices with their irreversible cost', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 5 };
  engine.weaponEvolutions = {
    basic_knife: { id: 'wind_blade_array', name: '绿焰刀阵', path: 'tempo', color: '#00ff88' }
  };
  engine.weaponMasteries = {};
  engine.catalysts = ['attack_core'];

  const ui = createUiControllerFixture();
  ui.refs = { upgradeOptions: { innerHTML: '' } };
  ui.updateUpgradeOptions(
    { normal: 0, ultimate: 0, advanced: 2, shield: 0, relic: 0 },
    createPlayerProgression(),
    engine.getWeaponUpgradeState()
  );

  assert.match(ui.refs.upgradeOptions.innerHTML, /data-upgrade="mastery:overdrive"/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /data-upgrade="mastery:stabilize"/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /不可逆/);
});

test('armory state exposes unlocked, locked, rarity, and leaderboard build data', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.activeWeaponId = 'chrono_cannon';
  engine.unlockedWeapons = ['basic_knife', 'chrono_cannon'];
  engine.weaponLevels = Object.fromEntries(WEAPON_ORDER.map((id) => [id, id === 'chrono_cannon' ? 5 : 1]));
  engine.weaponEvolutions = {
    chrono_cannon: { id: 'doomsday_second', name: '末秒炮', path: 'burst', color: '#ff3d5a' }
  };
  engine.gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 2 };
  engine.score = 1280;
  engine.combo = { maxCombo: 17 };
  engine.perfectDodges = 3;
  engine.hiddenRift = { opened: false, progress: 2, requiredRelics: 3, pity: 1, rarePityLimit: 4 };
  engine.leaderboardSource = 'shared';
  engine.sharedLeaderboard = [
    { name: '夜航者', build: '奇点莲 / 稳态回路', score: 2600, buildCode: 'PRISM-1122AABB' },
    { name: '时零', build: '末秒炮 / 极限过载', score: 2200, buildCode: 'PRISM-3344CCDD' }
  ];

  const armory = engine.getArmoryState();

  assert.equal(armory.unlockedCount, 2);
  assert.equal(armory.totalCount, Object.keys(WEAPONS).length);
  assert.equal(armory.relics, 2);
  assert.deepEqual(armory.rift, {
    opened: false,
    progress: 2,
    requiredRelics: 3,
    nextRareIn: null,
    label: '隐藏通道信号 2/3'
  });
  assert.ok(armory.weapons.some((weapon) => weapon.id === 'chrono_cannon' && weapon.unlocked && weapon.evolutionName === '末秒炮'));
  assert.ok(armory.weapons.some((weapon) => weapon.id === 'singularity_lotus' && !weapon.unlocked && weapon.displayName === '未解锁武器'));
  assert.ok(armory.leaderboard.length >= 3);
  assert.ok(armory.leaderboard[0].build.includes('末秒炮'));
});

test('closed armory snapshots skip armory rebuilds and repeated leaderboard reads', () => {
  let reads = 0;
  const storage = {
    getItem() {
      reads += 1;
      return null;
    },
    setItem() {}
  };
  const engine = makePersistentGameEngine(storage);
  const readsAfterConstruction = reads;

  const first = engine.getSnapshot();
  const second = engine.getSnapshot();

  assert.equal(first.armory, null);
  assert.equal(second.armory, null);
  assert.equal(reads, readsAfterConstruction);

  engine.armoryOpen = true;
  assert.equal(engine.getSnapshot().armory.weapons.length, WEAPON_ORDER.length);
  assert.equal(engine.getSnapshot().armory.weapons.length, WEAPON_ORDER.length);
  assert.equal(reads, readsAfterConstruction);
});

test('armory state exposes illustration metadata for every weapon card', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.activeWeaponId = 'starfall_staff';
  engine.unlockedWeapons = ['basic_knife', 'starfall_staff', 'prism_beam'];
  engine.weaponLevels = Object.fromEntries(WEAPON_ORDER.map((id) => [id, id === 'starfall_staff' ? 3 : 1]));
  engine.weaponEvolutions = {};
  engine.gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
  engine.score = 0;
  engine.combo = { maxCombo: 0 };
  engine.perfectDodges = 0;
  engine.hiddenRift = { opened: false, progress: 0, requiredRelics: 3, pity: 0, rarePityLimit: 4 };
  engine.buildHighlights = [];
  engine.buildHeat = 0;
  engine.hiddenDiscoveries = [];

  const armory = engine.getArmoryState();

  assert.equal(armory.weapons.length, WEAPON_ORDER.length);
  for (const weapon of armory.weapons) {
    assert.equal(typeof weapon.artKey, 'string', `${weapon.id} needs a visual art key`);
    assert.ok(weapon.artKey.length > 0, `${weapon.id} art key should not be empty`);
    assert.equal(typeof weapon.weaponClass, 'string', `${weapon.id} should expose weapon class for catalog visuals`);
    assert.equal(typeof weapon.artLabel, 'string', `${weapon.id} needs a short visual label`);
  }
});

test('armory catalog uses the panel as the only vertical scroll container', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');

  const panelRule = getCssRule(css, '.armory');
  const layoutRule = getCssRule(css, '.armory-layout');
  const weaponListRule = getCssRule(css, '.armory-weapons');
  const leaderboardRule = getCssRule(css, '.leaderboard-panel');

  assert.match(panelRule, /overflow-y:\s*auto;/);
  assert.match(panelRule, /overflow-x:\s*hidden;/);
  assert.doesNotMatch(panelRule, /overflow:\s*hidden;/);
  assert.doesNotMatch(layoutRule, /overflow:\s*hidden;/);
  assert.doesNotMatch(weaponListRule, /overflow-y:\s*auto;/);
  assert.doesNotMatch(leaderboardRule, /overflow-y:\s*auto;/);
});

test('mobile armory stacks weapon level metadata to prevent single-character wrapping', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');

  assert.match(css, /@media \(max-width: 760px\)[\s\S]*\.armory-weapon-head\s*\{[^}]*flex-direction:\s*column;/);
});

test('opening the armory resets its scroll position to the catalog header', () => {
  const toggles = [];
  const ui = createUiControllerFixture();
  ui.refs = {
    armoryPanel: {
      scrollTop: 2300,
      classList: { toggle: (...args) => toggles.push(args) }
    }
  };

  ui.showArmory(true);

  assert.equal(ui.refs.armoryPanel.scrollTop, 0);
  assert.deepEqual(toggles[0], ['hidden', false]);
});

test('start menu contains player name entry public boards and long-term challenge targets', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

  assert.match(html, /id="playerNameInput"/);
  assert.match(html, /id="playerNameError"/);
  assert.match(html, /id="startLeaderboard"/);
  assert.match(html, /公共 Top10/);
  assert.match(html, /id="startLeaderboardStatus"/);
  assert.match(html, /id="weeklyLeaderboardBtn"/);
  assert.match(html, /id="allTimeLeaderboardBtn"/);
  assert.match(html, /id="longTermChallenges"/);
  assert.match(html, /<h1><span>棱镜纪元：<\/span><span>时骸猎手<\/span><\/h1>/);
});

test('shared leaderboard UI exposes build codes for copy and discussion', () => {
  const ui = createUiControllerFixture();
  ui.refs = {
    startLeaderboard: { innerHTML: '' },
    startLeaderboardTitle: { textContent: '' },
    startLeaderboardStatus: { textContent: '', dataset: {} }
  };

  ui.updateStartLeaderboard([{
    name: '夜航者',
    score: 2600,
    level: 18,
    maxCombo: 47,
    mode: 'survival',
    build: '奇点莲 / 稳态回路',
    buildCode: 'PRISM-1122AABB'
  }], 'shared');

  assert.equal(ui.refs.startLeaderboardTitle.textContent, '共享 Top10');
  assert.match(ui.refs.startLeaderboard.innerHTML, /data-build-code="PRISM-1122AABB"/);
  assert.match(ui.refs.startLeaderboard.innerHTML, /奇点莲 \/ 稳态回路/);
});

test('input manager does not intercept text entry inside editable fields', () => {
  const listeners = new Map();
  const target = {
    addEventListener(type, handler) {
      listeners.set(type, handler);
    }
  };
  const input = { tagName: 'INPUT' };
  let prevented = false;

  const manager = new InputManager(target);
  listeners.get('keydown')({
    code: 'KeyW',
    target: input,
    preventDefault() {
      prevented = true;
    }
  });

  assert.equal(prevented, false);
  assert.equal(manager.isDown('KeyW'), false);
});

test('weapon upgrade state exposes explicit route gains and tradeoff costs', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 4 };
  engine.weaponEvolutions = {};
  engine.catalysts = ['attack_core'];

  const state = engine.getWeaponUpgradeState();
  const tempo = state.routes.find((route) => route.id === 'wind_blade_array');
  const burst = state.routes.find((route) => route.id === 'vital_razor_bloom');

  assert.ok(tempo.tradeoff.pros.some((line) => line.includes('冷却')));
  assert.ok(tempo.tradeoff.cons.some((line) => line.includes('伤害')));
  assert.ok(burst.tradeoff.pros.some((line) => line.includes('伤害')));
  assert.ok(burst.tradeoff.cons.some((line) => line.includes('冷却')));
});

test('relic signals open a hidden weapon pool with a visible rare pity target', () => {
  const engine = Object.create(GameEngine.prototype);
  const drops = [];
  engine.level = 8;
  engine.player = { x: 120, y: 180 };
  engine.gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 3 };
  engine.hiddenRift = { opened: false, progress: 2, requiredRelics: 3, pity: 0, rarePityLimit: 4 };
  engine.hiddenDiscoveries = [];
  engine.dropGem = (...args) => drops.push(args);

  const discovery = engine.recordRelicSignal();

  assert.equal(engine.hiddenRift.opened, true);
  assert.match(discovery, /隐藏通道开启/);
  assert.equal(drops.length, 1);
  assert.equal(drops[0][2], 'weapon');
  assert.equal(drops[0][3].weaponId, 'void_repeater');
});

test('hidden weapon pool guarantees rare weapon drops after pity builds up', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.activeWeaponId = 'basic_knife';
  engine.gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 3 };
  engine.hiddenRift = { opened: true, progress: 3, requiredRelics: 3, pity: 3, rarePityLimit: 4 };

  const weaponId = engine.getWeaponGemDropId(() => 0.99);

  assert.ok([
    'void_repeater',
    'thunder_bow',
    'chrono_cannon',
    'singularity_lotus',
    'prism_beam',
    'spirit_bell',
    'corrosive_hex'
  ].includes(weaponId));
  assert.equal(engine.hiddenRift.pity, 0);
});

test('game over records the current build into persistent local leaderboard entries', () => {
  const storage = createMemoryStorage();
  const engine = Object.create(GameEngine.prototype);
  engine.storage = storage;
  engine.runRecorded = false;
  engine.activeWeaponId = 'chrono_cannon';
  engine.weaponLevels = { chrono_cannon: 5 };
  engine.weaponEvolutions = {
    chrono_cannon: { id: 'doomsday_second', name: '末秒炮', path: 'burst', color: '#ff3d5a' }
  };
  engine.score = 2222;
  engine.level = 12;
  engine.combo = { maxCombo: 21 };
  engine.perfectDodges = 4;

  const entry = engine.recordRunResult();
  const saved = JSON.parse(storage.getItem('prism-era-build-leaderboard-v1')).entries;

  assert.equal(entry.score, 2222);
  assert.equal(saved[0].score, 2222);
  assert.match(saved[0].build, /末秒炮/);
  assert.equal(engine.recordRunResult(), null);
});

test('a player can explicitly submit the finished build to the shared leaderboard', async () => {
  const storage = createMemoryStorage();
  let submittedEntry = null;
  const engine = Object.create(GameEngine.prototype);
  engine.storage = storage;
  engine.runRecorded = false;
  engine.currentPlayerName = '时零';
  engine.activeWeaponId = 'chrono_cannon';
  engine.weaponLevels = { chrono_cannon: 5 };
  engine.weaponEvolutions = {
    chrono_cannon: { id: 'doomsday_second', name: '末秒炮', path: 'burst', color: '#ff3d5a' }
  };
  engine.weaponMasteries = {
    chrono_cannon: { id: 'overdrive', name: '极限过载' }
  };
  engine.score = 2400;
  engine.level = 14;
  engine.mode = 'normal';
  engine.combo = { maxCombo: 36 };
  engine.perfectDodges = 5;
  engine.ui = { updateStartLeaderboard() {} };
  engine.leaderboardClient = {
    async submit(entry) {
      submittedEntry = entry;
      return { entries: [{ ...entry, buildCode: 'PRISM-1234ABCD' }] };
    }
  };

  engine.recordRunResult();
  assert.equal(submittedEntry, null);
  engine.confirmLeaderboardSubmission({ name: '时零', resultId: engine.leaderboardResult.id });
  await engine.pendingLeaderboardSubmission;

  assert.equal(submittedEntry.name, '时零');
  assert.match(submittedEntry.build, /极限过载/);
  assert.equal(engine.sharedLeaderboard[0].buildCode, 'PRISM-1234ABCD');
});

test('evolved combo kills record a named build highlight with score heat', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.score = 0;
  engine.level = 11;
  engine.worldTimeMs = 5000;
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 5 };
  engine.weaponEvolutions = {
    basic_knife: { id: 'vital_razor_bloom', name: '生息刃花', path: 'burst', color: '#7dff9b' }
  };
  engine.hiddenRift = { opened: true, progress: 3, requiredRelics: 3, pity: 0, rarePityLimit: 4 };
  engine.buildHighlights = [];
  engine.buildHeat = 0;
  engine.hiddenDiscoveries = [];
  engine.gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 3 };
  engine.gemsOnMap = [];
  engine.combo = {
    count: 9,
    maxCombo: 9,
    recordKill() {
      this.count += 1;
      this.maxCombo = Math.max(this.maxCombo, this.count);
      return null;
    }
  };
  engine.particles = {
    burst() {},
    text() {},
    shatter() {}
  };
  engine.addGems = () => {};
  engine.dropGem = () => {};
  engine.setMessage = (message) => {
    engine.message = message;
  };

  engine.defeatEnemy(
    { x: 300, y: 220, width: 24, height: 24, color: '#ff6f5c', rank: 'basic', type: 'charger' },
    { weaponId: 'basic_knife', evolutionPath: 'burst', blastRadius: 18, countered: true }
  );

  assert.equal(engine.buildHighlights[0].name, '隐藏裂变链');
  assert.equal(engine.buildHeat, 42);
  assert.ok(engine.score > 20);
  assert.match(engine.hiddenDiscoveries[0].discovery, /隐藏裂变链/);
  assert.match(engine.message, /隐藏裂变链/);
});

test('local leaderboard build labels include earned combo highlights', () => {
  const storage = createMemoryStorage();
  const engine = Object.create(GameEngine.prototype);
  engine.storage = storage;
  engine.runRecorded = false;
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 5 };
  engine.weaponEvolutions = {
    basic_knife: { id: 'vital_razor_bloom', name: '生息刃花', path: 'burst', color: '#7dff9b' }
  };
  engine.buildHighlights = [{ id: 'hidden_burst_chain', name: '隐藏裂变链', heat: 42 }];
  engine.score = 3100;
  engine.level = 12;
  engine.combo = { maxCombo: 29 };
  engine.perfectDodges = 5;

  const entry = engine.recordRunResult();
  const saved = JSON.parse(storage.getItem('prism-era-build-leaderboard-v1')).entries;

  assert.match(entry.build, /隐藏裂变链/);
  assert.match(saved[0].build, /隐藏裂变链/);
});

test('local leaderboard stores the entered player name and keeps top ten within one mode and version', () => {
  const storage = createMemoryStorage();
  storage.setItem('prism-era-build-leaderboard-v1', JSON.stringify(
    Array.from({ length: 11 }, (_, index) => ({
      name: `玩家${index}`,
      build: `历史构筑 ${index}`,
      ruleVersion: 'ranked-v2',
      mode: 'survival',
      score: index * 100,
      level: index + 1,
      maxCombo: index,
      perfectDodges: 0,
      createdAt: 1000 + index
    }))
  ));

  const engine = Object.create(GameEngine.prototype);
  engine.storage = storage;
  engine.runRecorded = false;
  engine.currentPlayerName = '  时零  ';
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 5 };
  engine.weaponEvolutions = {};
  engine.buildHighlights = [];
  engine.score = 950;
  engine.level = 9;
  engine.mode = 'survival';
  engine.combo = { maxCombo: 31 };
  engine.perfectDodges = 4;

  const entry = engine.recordRunResult();
  const saved = JSON.parse(storage.getItem('prism-era-build-leaderboard-v1')).entries;

  assert.equal(entry.name, '时零');
  assert.equal(saved.length, 10);
  assert.deepEqual(saved.map((item) => item.score), [1000, 950, 900, 800, 700, 600, 500, 400, 300, 200]);
  assert.equal(saved[1].name, '时零');
  assert.equal(saved[1].mode, 'survival');
});

test('starting a run keeps the entered player name for the result record', () => {
  const engine = Object.create(GameEngine.prototype);
  const calls = [];
  engine.resetRun = (mode) => {
    engine.mode = mode;
  };
  engine.audio = { activate: () => calls.push('audio') };
  engine.ui = {
    showMenu: (visible) => calls.push(`menu:${visible}`),
    showGameOver() {},
    showPause() {},
    showUpgrade() {},
    showArmory() {}
  };
  engine.spawnLevel = () => calls.push('spawn');

  engine.start('normal', '  Anchor Zero  ');

  assert.equal(engine.currentPlayerName, 'Anchor Zero');
  assert.equal(engine.mode, 'normal');
  assert.equal(engine.state, 'playing');
  assert.ok(calls.includes('spawn'));
});

test('game engine records perfect dodge counter windows as combat feedback', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.player = { x: 100, y: 100, width: 20, height: 20, health: 100, shieldCharges: 0, invulnerableMs: 0 };
  engine.progression = { shieldCharges: 0 };
  engine.enemies = [];
  engine.enemyProjectiles = [{ owner: 'enemy', x: 126, y: 104, width: 8, height: 8, damage: 20, ageMs: 200, lifeMs: 2000 }];
  engine.boss = null;
  engine.lastMovementDistance = 18;
  engine.perfectDodges = 0;
  engine.particles = {
    burst() {},
    text() {}
  };
  engine.ui = {
    showGameOver() {}
  };
  const audioCalls = [];
  engine.audio = { playPerfectDodge: () => audioCalls.push('dodge') };
  engine.setMessage = (message) => {
    engine.message = message;
  };

  engine.handleEnemyDamage();

  assert.equal(engine.perfectDodges, 1);
  assert.equal(engine.player.counterWindowMs, 900);
  assert.match(engine.message, /完美闪避/);
  assert.deepEqual(audioCalls, ['dodge']);
});

test('incoming damage drives authored hurt and death player visuals', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.activeWeaponId = 'basic_knife';
  engine.player = {
    x: 100,
    y: 100,
    width: 20,
    height: 20,
    color: '#00ff88',
    health: 100,
    shieldCharges: 0,
    invulnerableMs: 0,
    hidden: false,
    visual: createCharacterVisual('idle', 100, 100)
  };
  engine.progression = { shieldCharges: 0 };
  engine.enemies = [];
  engine.enemyProjectiles = [{ x: 100, y: 100, width: 8, height: 8, damage: 20 }];
  engine.boss = null;
  engine.lastMovementDistance = 0;
  engine.deathVisuals = [];
  engine.particles = { burst() {}, text() {}, shockwave() {} };
  engine.audio = { playPlayerHit() {} };
  engine.cancelAttack = () => {};
  engine.recordRunResult = () => {};
  engine.ui = { showGameOver() {} };
  engine.currentPlayerName = 'Hunter';
  engine.level = 1;
  engine.score = 0;
  engine.combo = { maxCombo: 0 };

  engine.handleEnemyDamage();

  assert.equal(engine.player.visual.state, 'hurt');
  assert.equal(engine.player.visual.lockMs, 160);
  assert.equal(engine.player.hidden, false);

  engine.player.health = 10;
  engine.player.invulnerableMs = 0;
  engine.enemyProjectiles = [{ x: 100, y: 100, width: 8, height: 8, damage: 10 }];
  engine.handleEnemyDamage();

  assert.equal(engine.state, 'gameover');
  assert.equal(engine.player.hidden, true);
  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].kind, 'player');
});

test('stationary held fire can keep shooting on the weapon rhythm clock', () => {
  const engine = makeShootingEngine();

  engine.fireClockMs = 0;
  engine.worldTimeMs = 0;
  engine.tryShoot();

  engine.fireClockMs = 240;
  engine.worldTimeMs = 0;
  engine.tryShoot();

  assert.ok(engine.playerProjectiles.length >= 2);
});

test('cinematic mode requires a deliberate shortcut so combat input cannot hide the HUD', () => {
  const engine = Object.create(GameEngine.prototype);
  let message = '';
  let shiftDown = false;
  engine.state = 'playing';
  engine.paused = false;
  engine.upgradeOpen = false;
  engine.armoryOpen = false;
  engine.presentationMode = false;
  engine.input = {
    consume: (code) => code === 'KeyC',
    isAnyDown: () => shiftDown
  };
  engine.ui = {};
  engine.setMessage = (next) => {
    message = next;
  };

  engine.handleGlobalInput();

  assert.equal(engine.presentationMode, false);

  shiftDown = true;
  engine.handleGlobalInput();

  assert.equal(engine.presentationMode, true);
  assert.match(message, /传播模式/);
});

test('recording mode control stays outside the live combat HUD', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const hud = html.match(/<section class="hud"[\s\S]*?<\/section>/)?.[0] ?? '';
  const pauseMenu = html.match(/<section id="pauseMenu"[\s\S]*?<\/section>/)?.[0] ?? '';

  assert.doesNotMatch(hud, /id="toggleCinematicBtn"/);
  assert.match(pauseMenu, /id="toggleCinematicBtn"/);
  assert.match(html, /Shift\+C：录屏净屏/);
});

test('perfect dodge counter window empowers the next shot instead of only showing text', () => {
  const engine = makeShootingEngine();
  engine.player.counterWindowMs = 600;
  engine.fireClockMs = 1000;
  engine.worldTimeMs = 0;

  engine.tryShoot();

  const baseDamage = getWeaponStats('basic_knife', 1).damage;
  assert.equal(engine.playerProjectiles[0].countered, true);
  assert.ok(engine.playerProjectiles[0].damage > baseDamage);
  assert.ok(engine.player.counterWindowMs < 600);
});

test('shooting emits a weapon-specific release signature without universal particle noise', () => {
  const engine = makeShootingEngine();
  const calls = [];
  const audioCalls = [];
  const effects = [];
  engine.fireClockMs = 1000;
  engine.weaponEffects = {
    emit: (effect) => effects.push(effect),
    removeWhere() {}
  };
  engine.particles = {
    burst: (...args) => calls.push(['burst', ...args]),
    text() {},
    shockwave: (...args) => calls.push(['shockwave', ...args])
  };
  engine.audio = {
    playShot: (...args) => audioCalls.push(args)
  };

  engine.tryShoot();

  assert.equal(effects[0].kind, 'release_signature');
  assert.equal(effects[0].visualType, 'rune_blade');
  assert.equal(calls.length, 0);
  assert.equal(audioCalls.length, 1);
});

test('defeated authored enemies emit shatter feedback and queue their death animation', () => {
  const engine = Object.create(GameEngine.prototype);
  const calls = [];
  engine.score = 0;
  engine.worldTimeMs = 1000;
  engine.combo = new ComboTracker();
  engine.gemsOnMap = [];
  engine.gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
  engine.deathVisuals = [];
  engine.particles = {
    burst() {},
    text() {},
    shatter: (...args) => calls.push(args)
  };
  engine.addGems = () => {};
  engine.dropGem = () => {};
  const audioCalls = [];
  engine.audio = { playEnemyKill: () => audioCalls.push('kill') };

  engine.defeatEnemy({ x: 300, y: 220, width: 24, height: 24, color: '#ff6f5c', rank: 'basic', type: 'charger' });

  assert.equal(calls.length, 1);
  assert.equal(calls[0][2], '#ff6f5c');
  assert.deepEqual(audioCalls, ['kill']);
  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].id, 'charger');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('defeated authored bosses queue their death animation before removal', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 5;
  engine.spawnLevel();
  const boss = engine.boss;

  engine.defeatBoss();

  assert.equal(engine.boss, null);
  assert.ok(boss);
  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].kind, 'boss');
  assert.equal(engine.deathVisuals[0].id, 'rhythm_gatekeeper');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('boss death visuals preserve encounter-specific visual identity', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 10;
  engine.spawnLevel();
  const boss = engine.boss;

  engine.defeatBoss();

  assert.ok(boss);
  assert.equal(boss.archetype, 'forest_guardian_trial');
  assert.equal(boss.visualId, 'forest_guardian');
  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].id, 'forest_guardian');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('weapon damage triggers the forest guardian authored hurt state', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 10;
  engine.spawnLevel();
  const boss = engine.boss;
  Object.assign(boss, { x: 320, y: 288, health: 500, maxHealth: 500 });
  engine.enemies = [];
  engine.playerProjectiles = [{
    x: boss.x,
    y: boss.y,
    width: boss.width,
    height: boss.height,
    damage: 1,
    pierceLeft: 1
  }];

  engine.handlePlayerProjectiles();

  assert.equal(boss.visualId, 'forest_guardian');
  assert.equal(boss.visual.state, 'hurt');
  assert.equal(boss.visual.lockMs, 180);
});

test('helion uses its authored hurt and death identities on real combat events', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 20;
  engine.spawnLevel();
  const boss = engine.boss;
  Object.assign(boss, { x: 320, y: 288, health: 500, maxHealth: 500 });
  engine.enemies = [];
  engine.playerProjectiles = [{
    x: boss.x,
    y: boss.y,
    width: boss.width,
    height: boss.height,
    damage: 1,
    pierceLeft: 1
  }];

  engine.handlePlayerProjectiles();

  assert.equal(boss.visualId, 'helion');
  assert.equal(boss.visual.state, 'hurt');
  assert.equal(boss.visual.lockMs, 180);

  engine.defeatBoss();

  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].id, 'helion');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('mnemosyne uses its authored hurt and death identities on real combat events', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 30;
  engine.spawnLevel();
  const boss = engine.boss;
  Object.assign(boss, { x: 320, y: 288, health: 500, maxHealth: 500 });
  engine.enemies = [];
  engine.playerProjectiles = [{
    x: boss.x,
    y: boss.y,
    width: boss.width,
    height: boss.height,
    damage: 1,
    pierceLeft: 1
  }];

  engine.handlePlayerProjectiles();

  assert.equal(boss.visualId, 'mnemosyne');
  assert.equal(boss.visual.state, 'hurt');
  assert.equal(boss.visual.lockMs, 180);

  engine.defeatBoss();

  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].id, 'mnemosyne');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('atlas gatekeeper uses its authored hurt and death identities on real combat events', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 40;
  engine.spawnLevel();
  const boss = engine.boss;
  Object.assign(boss, { x: 320, y: 288, health: 500, maxHealth: 500 });
  engine.enemies = [];
  engine.playerProjectiles = [{
    x: boss.x,
    y: boss.y,
    width: boss.width,
    height: boss.height,
    damage: 1,
    pierceLeft: 1
  }];

  engine.handlePlayerProjectiles();

  assert.equal(boss.visualId, 'atlas_gatekeeper');
  assert.equal(boss.visual.state, 'hurt');
  assert.equal(boss.visual.lockMs, 180);

  engine.defeatBoss();

  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].id, 'atlas_gatekeeper');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('vulcan executor uses its authored hurt and death identities on real combat events', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 45;
  engine.spawnLevel();
  const boss = engine.boss;
  Object.assign(boss, { x: 320, y: 288, health: 500, maxHealth: 500 });
  engine.enemies = [];
  engine.playerProjectiles = [{
    x: boss.x,
    y: boss.y,
    width: boss.width,
    height: boss.height,
    damage: 1,
    pierceLeft: 1
  }];

  engine.handlePlayerProjectiles();

  assert.equal(boss.visualId, 'vulcan_executor');
  assert.equal(boss.visual.state, 'hurt');
  assert.equal(boss.visual.lockMs, 180);

  engine.defeatBoss();

  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].id, 'vulcan_executor');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('null vanguard uses its authored hurt and death identities on real combat events', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 50;
  engine.spawnLevel();
  const boss = engine.boss;
  Object.assign(boss, { x: 320, y: 288, health: 500, maxHealth: 500 });
  engine.enemies = [];
  engine.playerProjectiles = [{
    x: boss.x,
    y: boss.y,
    width: boss.width,
    height: boss.height,
    damage: 1,
    pierceLeft: 1
  }];

  engine.handlePlayerProjectiles();

  assert.equal(boss.visualId, 'null_vanguard');
  assert.equal(boss.visual.state, 'hurt');
  assert.equal(boss.visual.lockMs, 180);

  engine.defeatBoss();

  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].id, 'null_vanguard');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('null regent uses its authored hurt and death identities on real combat events', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 55;
  engine.spawnLevel();
  const boss = engine.boss;
  Object.assign(boss, { x: 320, y: 288, health: 500, maxHealth: 500 });
  engine.enemies = [];
  engine.playerProjectiles = [{
    x: boss.x,
    y: boss.y,
    width: boss.width,
    height: boss.height,
    damage: 1,
    pierceLeft: 1
  }];

  engine.handlePlayerProjectiles();

  assert.equal(boss.visualId, 'null_regent');
  assert.equal(boss.visual.state, 'hurt');
  assert.equal(boss.visual.lockMs, 180);

  engine.defeatBoss();

  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].id, 'null_regent');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('solar sniper array uses its authored hurt and death identities on real combat events', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 15;
  engine.spawnLevel();
  const boss = engine.boss;
  Object.assign(boss, { x: 320, y: 288, health: 500, maxHealth: 500 });
  engine.enemies = [];
  engine.playerProjectiles = [{
    x: boss.x,
    y: boss.y,
    width: boss.width,
    height: boss.height,
    damage: 1,
    pierceLeft: 1
  }];

  engine.handlePlayerProjectiles();

  assert.equal(boss.visualId, 'solar_sniper_array');
  assert.equal(boss.visual.state, 'hurt');
  assert.equal(boss.visual.lockMs, 180);

  engine.defeatBoss();

  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].id, 'solar_sniper_array');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('seventh anchor uses its authored hurt and death identities on real combat events', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 25;
  engine.spawnLevel();
  const boss = engine.boss;
  Object.assign(boss, { x: 320, y: 288, health: 500, maxHealth: 500 });
  engine.enemies = [];
  engine.playerProjectiles = [{
    x: boss.x,
    y: boss.y,
    width: boss.width,
    height: boss.height,
    damage: 1,
    pierceLeft: 1
  }];

  engine.handlePlayerProjectiles();

  assert.equal(boss.visualId, 'seventh_anchor');
  assert.equal(boss.visual.state, 'hurt');
  assert.equal(boss.visual.lockMs, 180);

  engine.defeatBoss();

  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].id, 'seventh_anchor');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('fallen-star twins use their authored hurt and death identities on real combat events', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  engine.level = 35;
  engine.spawnLevel();
  const boss = engine.boss;
  Object.assign(boss, { x: 320, y: 288, health: 500, maxHealth: 500 });
  engine.enemies = [];
  engine.playerProjectiles = [{
    x: boss.x,
    y: boss.y,
    width: boss.width,
    height: boss.height,
    damage: 1,
    pierceLeft: 1
  }];

  engine.handlePlayerProjectiles();

  assert.equal(boss.visualId, 'fallen_star_twins');
  assert.equal(boss.visual.state, 'hurt');
  assert.equal(boss.visual.lockMs, 180);

  engine.defeatBoss();

  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].id, 'fallen_star_twins');
  assert.equal(engine.deathVisuals[0].visual.state, 'death');
});

test('clearing an arena emits a full-field shockwave, screen impact, and clear cue', () => {
  const engine = Object.create(GameEngine.prototype);
  const calls = [];
  const audioCalls = [];
  engine.enemies = [];
  engine.boss = null;
  engine.nextLevelDelayMs = 0;
  engine.mode = 'normal';
  engine.player = { x: 100, y: 120, width: 20, height: 20 };
  engine.particles = {
    burst: (...args) => calls.push(['burst', ...args]),
    shockwave: (...args) => calls.push(['shockwave', ...args])
  };
  engine.audio = { playClear: (...args) => audioCalls.push(args) };
  engine.getTheme = () => ({ grid: '#5ee7ff' });
  engine.setMessage = () => {};

  engine.advanceLevelIfClear(16);

  assert.ok(calls.some((call) => call[0] === 'shockwave' && call[4].radius >= 200));
  assert.ok(engine.screenImpact.intensity >= 5);
  assert.deepEqual(audioCalls[0], [false]);
});

test('special impact renderer emits bounded debris and a typed combat effect without labels', () => {
  const engine = Object.create(GameEngine.prototype);
  const calls = [];
  const audioCalls = [];
  const effects = [];
  engine.particles = {
    burst: (...args) => calls.push(['burst', ...args]),
    text: (...args) => calls.push(['text', ...args]),
    shockwave: (...args) => calls.push(['shockwave', ...args])
  };
  engine.audio = {
    playImpact: (...args) => audioCalls.push(args)
  };
  engine.weaponEffects = { emit: (effect) => effects.push(effect) };

  engine.renderImpactEffect({
    kind: 'chain',
    target: { x: 100, y: 120, width: 20, height: 20 }
  });

  assert.equal(effects[0].kind, 'chain');
  assert.ok(calls.some((call) => call[0] === 'burst' && call[4] <= 5));
  assert.equal(calls.some((call) => call[0] === 'text'), false);
  assert.equal(calls.some((call) => call[0] === 'shockwave'), false);
  assert.deepEqual(audioCalls[0], ['chain']);
  assert.ok(engine.screenImpact.intensity >= 4);
});

test('player has a larger visual silhouette without changing the collision box', () => {
  const player = GameEngine.prototype.createPlayer.call({ activeWeaponId: 'basic_knife' });

  assert.equal(player.width, 20);
  assert.equal(player.height, 20);
  assert.ok(player.visualScale >= 1.6);
  assert.equal(player.hidden, false);
  assert.deepEqual(player.visual, createCharacterVisual('idle', player.x, player.y));
});

test('player death visuals queue once and hide only the live player', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.activeWeaponId = 'basic_knife';
  engine.deathVisuals = [];
  engine.player = {
    x: 96,
    y: 290,
    width: 20,
    height: 20,
    color: '#00ff88',
    hidden: false,
    visual: createCharacterVisual('hurt', 96, 290)
  };

  assert.equal(typeof engine.queuePlayerDeathVisual, 'function');
  assert.equal(engine.queuePlayerDeathVisual(), true);
  assert.equal(engine.player.hidden, true);
  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].kind, 'player');
  assert.equal(engine.deathVisuals[0].id, 'hunter');
  assert.equal(engine.queuePlayerDeathVisual(), false);
  assert.equal(engine.deathVisuals.length, 1);
});

test('player death visuals retain every active weapon animation identity', () => {
  for (const weaponId of WEAPON_ORDER) {
    const engine = Object.create(GameEngine.prototype);
    engine.activeWeaponId = weaponId;
    engine.deathVisuals = [];
    engine.player = {
      x: 96,
      y: 290,
      width: 20,
      height: 20,
      color: '#00ff88',
      hidden: false,
      visual: createCharacterVisual('hurt', 96, 290)
    };

    assert.equal(engine.queuePlayerDeathVisual(), true, weaponId);
    assert.equal(engine.deathVisuals[0].weaponId, weaponId);
    assert.equal(engine.deathVisuals[0].durationMs, 600);
  }
});

test('frames advance death visuals after game over but not while paused', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.lastFrameAt = 100;
  engine.fps = 0;
  engine.state = 'playing';
  engine.paused = true;
  engine.upgradeOpen = false;
  engine.armoryOpen = false;
  engine.lootRevealOpen = false;
  engine.deathVisuals = [{
    durationMs: 600,
    visual: createCharacterVisual('death', 100, 100)
  }];
  engine.handleGlobalInput = () => {};
  engine.update = () => {
    throw new Error('paused frames must not update the world');
  };
  engine.getSnapshot = () => ({ armory: null });
  engine.renderer = { render() {} };
  engine.hostileAttackDirector = new HostileAttackDirector();
  engine.ui = {
    updateHud() {},
    updateDiagnostics() {}
  };
  engine.input = { endFrame() {} };

  const previousRequestAnimationFrame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => 0;
  try {
    engine.frame(140);
    assert.equal(engine.deathVisuals[0].visual.elapsedMs, 0);

    engine.state = 'gameover';
    engine.frame(180);
    assert.equal(engine.deathVisuals[0].visual.elapsedMs, 40);
  } finally {
    if (previousRequestAnimationFrame) {
      globalThis.requestAnimationFrame = previousRequestAnimationFrame;
    } else {
      delete globalThis.requestAnimationFrame;
    }
  }
});

test('hidden document frames skip game work while keeping the loop scheduled', () => {
  const engine = Object.create(GameEngine.prototype);
  let workCalls = 0;
  let scheduledFrames = 0;
  engine.lastFrameAt = 0;
  engine.fps = 0;
  engine.state = 'menu';
  engine.deathVisuals = [];
  engine.handleGlobalInput = () => { workCalls += 1; };
  engine.areGameplayControlsEnabled = () => false;
  engine.getSnapshot = () => {
    workCalls += 1;
    return { armory: null };
  };
  engine.renderer = { render() { workCalls += 1; } };
  engine.ui = {
    updateHud() { workCalls += 1; },
    updateArmory() { workCalls += 1; },
    updateDiagnostics() { workCalls += 1; }
  };
  engine.input = {
    releaseVirtualControls() { workCalls += 1; },
    endFrame() { workCalls += 1; }
  };
  engine.hostileAttackDirector = new HostileAttackDirector();

  const previousDocument = globalThis.document;
  const previousRequestAnimationFrame = globalThis.requestAnimationFrame;
  globalThis.document = { visibilityState: 'hidden' };
  globalThis.requestAnimationFrame = () => {
    scheduledFrames += 1;
    return 0;
  };
  try {
    engine.frame(100);
    assert.equal(workCalls, 0);
    assert.equal(scheduledFrames, 1);
    assert.equal(engine.lastFrameAt, 100);
  } finally {
    if (previousDocument) {
      globalThis.document = previousDocument;
    } else {
      delete globalThis.document;
    }
    if (previousRequestAnimationFrame) {
      globalThis.requestAnimationFrame = previousRequestAnimationFrame;
    } else {
      delete globalThis.requestAnimationFrame;
    }
  }
});

test('opening the start menu marks the shell so combat HUD noise can be hidden', () => {
  const toggles = [];
  const ui = createUiControllerFixture();
  ui.refs = {
    menu: { classList: { toggle: (...args) => toggles.push(args) } },
    gameShell: { dataset: {} },
    playerNameInput: { focus() {} }
  };
  ui.updateStartGate = () => {};

  ui.showMenu(true);

  assert.equal(ui.refs.gameShell.dataset.menu, 'true');
  assert.deepEqual(toggles[0], ['hidden', false]);
});

test('high threat uses an edge warning instead of washing the whole arena red', () => {
  const fills = [];
  const strokes = [];
  const context = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    createLinearGradient: () => ({ addColorStop() {} }),
    fillRect(x, y, width, height) {
      fills.push({ style: this.fillStyle, x, y, width, height });
    },
    strokeRect(x, y, width, height) {
      strokes.push({ style: this.strokeStyle, x, y, width, height });
    },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    save() {},
    restore() {}
  };
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = context;
  renderer.width = 800;
  renderer.height = 600;

  renderer.drawBackground({
    theme: { backgroundA: '#071018', backgroundB: '#102840', grid: '#5ee7ff', enemyColor: '#ff58d2' },
    worldTimeMs: 1000,
    time: { tone: 'flowing' },
    threat: { visuals: { dangerAlpha: 0.8 } }
  });

  assert.equal(fills.some((fill) => String(fill.style).startsWith('rgba(255, 50, 60')), false);
  assert.ok(strokes.some((stroke) => stroke.style === '#ff3d5a'));
});

test('weapon upgrade can commit a chosen evolution route at max level', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 4 };
  engine.weaponEvolutions = {};
  engine.catalysts = ['attack_core'];
  engine.progression = createPlayerProgression();
  engine.gems = { normal: 0, ultimate: 2, advanced: 0, shield: 0, relic: 0 };
  engine.ui = {
    updateUpgradeOptions() {},
    setUpgradeFeedback() {}
  };
  engine.messagePriorityMs = 0;

  engine.performUpgrade('weapon:vital_razor_bloom');

  assert.equal(engine.weaponLevels.basic_knife, 5);
  assert.equal(engine.gems.ultimate, 0);
  assert.equal(engine.weaponEvolutions.basic_knife.id, 'vital_razor_bloom');
  assert.equal(engine.weaponEvolutions.basic_knife.path, 'burst');
});

test('first-time weapon pickup queues a reveal moment for gift-like acquisition', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = Object.fromEntries(WEAPON_ORDER.map((id) => [id, 1]));
  engine.weaponEvolutions = {};
  engine.unlockedWeapons = ['basic_knife'];
  engine.lootReveals = [];
  engine.progression = createPlayerProgression();
  engine.gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
  engine.time = { queueActionTime() {} };
  const revealAudio = [];
  engine.audio = { playReveal: (weapon) => revealAudio.push(weapon) };
  engine.setMessage = (message) => {
    engine.message = message;
  };

  engine.applyWeaponGem('combat_knife');

  assert.equal(engine.lootReveals.length, 1);
  assert.equal(engine.lootReveals[0].weaponId, 'combat_knife');
  assert.match(engine.lootReveals[0].title, /新武器/);
  assert.equal(engine.lootReveals[0].artKey, 'dagger');
  assert.equal(engine.lootReveals[0].weaponClass, 'projectile');
  assert.equal(revealAudio.length, 1);
  assert.equal(engine.lootRevealOpen, true);

  engine.dismissLootReveal();
  assert.equal(engine.lootRevealOpen, false);
});

test('different weapon gem exposes and repeats its exact level-loss warning on pickup', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels.basic_knife = 5;
  engine.weaponLevels.combat_knife = 2;
  engine.unlockedWeapons = ['basic_knife', 'combat_knife'];
  engine.profile.unlockedWeapons = ['basic_knife', 'combat_knife'];
  engine.dropGem(engine.player.x, engine.player.y, 'weapon', { weaponId: 'combat_knife' });

  const beforePickup = engine.getSnapshot().gemsOnMap[0];
  assert.equal(beforePickup.label, '棱镜战斗刃宝石');
  assert.equal(beforePickup.pickupPreview.detail, '切换后 Lv.5 → Lv.2（下降 3）');
  assert.equal(beforePickup.pickupPreview.tone, 'danger');

  engine.handleGemCollection();

  assert.equal(engine.activeWeaponId, 'combat_knife');
  assert.match(engine.message, /Lv\.2（由 Lv\.5 下降 3 级）/);
});

test('weapon reveal panel contains and updates an illustrated weapon stage', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="lootRevealArt"/);
  assert.match(html, /id="lootRevealArtLabel"/);

  const panel = {
    style: { setProperty() {} },
    classList: { remove() {}, toggle() {} }
  };
  const ui = createUiControllerFixture();
  ui.dismissedLootKeys = new Set();
  ui.visibleLootKey = null;
  ui.refs = {
    lootRevealPanel: panel,
    lootRevealRarity: { textContent: '' },
    lootRevealTitle: { textContent: '' },
    lootRevealBranch: { textContent: '' },
    lootRevealLore: { textContent: '' },
    lootRevealArt: { dataset: {} },
    lootRevealArtLabel: { textContent: '' }
  };

  ui.updateLootReveal({
    weaponId: 'starfall_staff',
    level: 1,
    title: '新武器入手：星陨法杖',
    rarity: 'mythic',
    branchName: '星术系',
    branchColor: '#8d7cff',
    lore: '群星回应了召唤。',
    artKey: 'staff',
    artLabel: '星术杖',
    weaponClass: 'magic'
  });

  assert.equal(ui.refs.lootRevealArt.dataset.art, 'staff');
  assert.equal(ui.refs.lootRevealArt.dataset.class, 'magic');
  assert.equal(ui.refs.lootRevealArtLabel.textContent, '星术杖');
});

test('upgrades consume the correct gem type and refuse unaffordable upgrades', () => {
  const progression = createPlayerProgression();
  const gems = { normal: 5, ultimate: 1, advanced: 0, shield: 0 };

  const speedUpgrade = applyUpgrade(progression, gems, 'speed');
  assert.equal(speedUpgrade.applied, true);
  assert.equal(gems.normal, 2);
  assert.equal(progression.speedLevel, 2);
  assert.ok(progression.speed > 200);

  const failedHealthUpgrade = applyUpgrade(progression, gems, 'health');
  assert.equal(failedHealthUpgrade.applied, false);
  assert.equal(gems.advanced, 0);
  assert.equal(progression.maxHealth, 100);
});

test('max level weapon upgrades do not consume ultimate gems', () => {
  const progression = createPlayerProgression();
  const gems = { normal: 0, ultimate: 2, advanced: 0, shield: 0 };
  progression.weaponLevel = 5;

  const result = applyUpgrade(progression, gems, 'weapon');

  assert.equal(result.applied, false);
  assert.equal(result.reason, 'max-level');
  assert.equal(progression.weaponLevel, 5);
  assert.equal(gems.ultimate, 2);
});

test('prism blade width upgrade enlarges and empowers blades without resizing the player', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.progression = createPlayerProgression();
  engine.gems = { normal: 2, ultimate: 0, advanced: 0, shield: 0 };
  engine.player = {
    x: 100,
    y: 100,
    width: 20,
    height: 20,
    dualWield: false,
    pose: 'idle',
    poseMs: 0
  };
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 1 };
  engine.weaponEvolutions = {};
  engine.enemyProjectiles = [];
  engine.playerProjectiles = [];
  engine.enemies = [];
  engine.boss = null;
  engine.worldTimeMs = 1000;
  engine.lastShotAt = -Infinity;
  engine.threat = {
    modifiers: {
      playerCooldownMultiplier: 1
    }
  };
  engine.particles = {
    burst() {},
    text() {}
  };
  engine.time = {
    queueActionTime() {}
  };
  engine.ui = {
    updateUpgradeOptions() {},
    setUpgradeFeedback() {}
  };

  engine.tryShoot();
  const baselineProjectile = { ...engine.playerProjectiles[0] };
  engine.playerProjectiles = [];
  engine.lastShotAt = -Infinity;

  engine.performUpgrade('bulletSize');
  engine.tryShoot();

  assert.equal(engine.progression.bulletSizeBonus, 2);
  assert.equal(engine.player.width, 20);
  assert.equal(engine.player.height, 20);
  assert.ok(engine.playerProjectiles[0].width > baselineProjectile.width);
  assert.ok(engine.playerProjectiles[0].height > baselineProjectile.height);
  assert.ok(engine.playerProjectiles[0].damage > baselineProjectile.damage);
});

test('screen impacts throttle repeats for 80ms but let a stronger accent take priority', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.screenImpact = { intensity: 0, durationMs: 0, remainingMs: 0, color: '#ffffff' };
  engine.fireClockMs = 1000;
  engine.lastScreenImpactAt = -Infinity;
  engine.triggerScreenImpact(5, 150, '#ffd95a');
  assert.equal(engine.screenImpact.intensity, 5);

  engine.fireClockMs = 1050;
  engine.triggerScreenImpact(6, 150, '#ff3d5a');
  assert.equal(engine.screenImpact.intensity, 6);
  assert.equal(engine.triggerScreenImpact(5, 150, '#ffd95a'), false);
  assert.equal(engine.triggerScreenImpact(6, 150, '#ff3d5a'), false);

  engine.fireClockMs = 1080;
  engine.triggerScreenImpact(6, 150, '#ff3d5a');
  assert.equal(engine.screenImpact.intensity, 6);
});

test('every weapon projectile carries its declared visual and bounded trail', () => {
  for (const weaponId of WEAPON_ORDER) {
    const projectile = createProjectiles({
      weaponId,
      level: 1,
      origin: { x: 100, y: 100 },
      direction: { x: 1, y: 0 },
      targetPoint: { x: 260, y: 100 }
    })[0];
    const profile = getWeaponEffectProfile(weaponId);
    assert.equal(projectile.visualType, profile.projectileVisual);
    assert.ok(projectile.trailMaxSegments <= (profile.highRate ? 5 : 10));
    assert.deepEqual(projectile.trail, []);
  }
});

test('engine target acquisition launches finite projectiles for every weapon', () => {
  for (const weaponId of WEAPON_ORDER) {
    const engine = makeAttackEngine(weaponId);
    engine.enemies = [{ x: 320, y: 100, width: 24, height: 24, health: 100 }];
    engine.fireClockMs = 1000;
    const shots = weaponId === 'prism_beam' ? 3 : 1;

    for (let shot = 0; shot < shots; shot += 1) {
      engine.fireClockMs = 1000 + shot * 500;
      engine.tryShoot();
    }

    assert.ok(engine.playerProjectiles.length > 0, `${weaponId} should launch a projectile`);
    for (const projectile of engine.playerProjectiles) {
      for (const value of [projectile.x, projectile.y, projectile.vx, projectile.vy, projectile.damage]) {
        assert.ok(Number.isFinite(value), `${weaponId} projectile values should stay finite`);
      }
    }
  }
});

test('windup marker uses the finite center of its acquired target', () => {
  const engine = makeAttackEngine('pierce_lance');
  engine.enemies = [{ x: 320, y: 100, width: 24, height: 24, health: 100 }];
  let marker = null;
  engine.weaponEffects = {
    emit(effect) {
      marker = effect;
    }
  };

  engine.handleAttackCommand({
    type: 'windup-start',
    attackToken: 'pierce_lance:1',
    durationMs: 70
  }, engine.getActiveWeaponStats());

  assert.equal(marker.x, 332);
  assert.equal(marker.y, 112);
});

test('upgrade menu can be toggled closed with U while it is open', () => {
  const engine = Object.create(GameEngine.prototype);
  let visible = true;

  engine.state = 'playing';
  engine.paused = false;
  engine.upgradeOpen = true;
  engine.input = {
    consume: (code) => code === 'KeyU'
  };
  engine.ui = {
    showUpgrade(nextVisible) {
      visible = nextVisible;
    }
  };

  engine.handleGlobalInput();

  assert.equal(engine.upgradeOpen, false);
  assert.equal(visible, false);
});

test('resetting a run clears shot cooldown so restarted games can fire immediately', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.messagePriorityMs = 0;
  engine.lastShotAt = 5000;
  engine.skillReadyAt = 8000;
  engine.lastForgeReady = true;
  engine.particles = {
    burst() {},
    text() {}
  };

  engine.resetRun('normal');

  assert.equal(engine.lastShotAt, -Infinity);
  assert.equal(engine.skillReadyAt, 0);
  assert.equal(engine.lastForgeReady, false);
  assert.deepEqual(engine.deathVisuals, []);

  engine.tryShoot();

  assert.ok(engine.playerProjectiles.length > 0);
});

test('game engine owns a director without exposing its registry in snapshots', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  const snapshot = engine.getSnapshot();

  assert.ok(engine.hostileAttackDirector instanceof HostileAttackDirector);
  assert.equal(Object.hasOwn(snapshot, 'hostileAttackDirector'), false);
  assert.equal(Object.hasOwn(snapshot, 'hostileAttackProfiles'), false);
});

test('boss runtime ids own director projectiles and detached death casts', () => {
  const action = defineAction({
    primitive: ATTACK_PRIMITIVE.AIMED,
    counterKind: COUNTER_KIND.PARRY,
    visualKind: 'boss-id-test',
    damageShare: 1,
    maxHits: 1,
    params: { speed: 300, lifeMs: 1800, size: 8, targetMode: 'snapshot' }
  });
  const normal = definePattern({
    id: 'boss-id-normal',
    telegraphMs: 800,
    recoverMs: 700,
    threatCost: 1,
    actions: [action]
  });
  const death = definePattern({
    id: 'boss-id-death',
    telegraphMs: 800,
    recoverMs: 0,
    threatCost: 1,
    trigger: { type: 'source_death' },
    actions: [action]
  });
  const profile = defineAttackProfile({
    id: 'boss-id-profile',
    name: 'Boss ID profile',
    boss: true,
    initialCooldownMs: 0,
    rotation: [normal.id],
    patterns: [normal, death]
  });
  const boss = createBoss({ level: 5, theme: getThemeForLevel(5) });
  const director = new HostileAttackDirector({ profileLookup: () => profile });
  const frame = {
    sources: [boss],
    projectiles: [],
    player: { x: 100, y: 200, width: 20, height: 20 },
    deltaMs: 0,
    worldTimeMs: 0,
    timeState: {}
  };

  director.update(frame);
  frame.deltaMs = normal.telegraphMs;
  frame.worldTimeMs += frame.deltaMs;
  director.update(frame);

  const projectile = frame.projectiles.find((entity) => entity.patternId === normal.id);
  assert.ok(projectile);
  assert.equal(projectile.sourceId, boss.id);
  assert.notEqual(projectile.sourceId, undefined);
  assert.equal(director.onSourceDefeated({ source: boss, projectiles: frame.projectiles, sources: frame.sources }), true);
  assert.equal(director.detachedCasts.has(undefined), false);
  assert.equal(director.detachedCasts.has(boss.id), true);
});

test('world frames run enemy movement then director spawning then hostile motion', () => {
  const cues = [];
  const removed = [];
  const calls = [];
  const engine = makePersistentGameEngine(createMemoryStorage());
  const enemy = {
    id: 'ordered-source',
    type: 'legacy-basic',
    behaviorType: 'basic',
    rank: 'basic',
    x: 500,
    y: 100,
    width: 20,
    height: 20,
    speed: 120,
    damage: 1,
    health: 100,
    maxHealth: 100,
    phase: 0,
    familyAbilityEnabled: false,
    familyTelegraphs: [],
    telegraph: null
  };
  const moving = {
    hostileAttack: true,
    primitive: 'aimed',
    x: 0,
    y: 0,
    width: 4,
    height: 4,
    vx: 100,
    vy: 0,
    lifeMs: 1000,
    ageMs: 0,
    damage: 1,
    remainingHits: 1,
    collides: true,
    trail: [],
    trailMaxSegments: 0
  };
  const expiring = { ...moving, x: 30, lifeMs: 1, trail: [] };
  let capturedFrame = null;

  engine.enemies = [enemy];
  engine.boss = null;
  engine.enemyProjectiles = [];
  engine.attackOrdinal = 3;
  engine.lastHostileAttackOrdinal = 2;
  engine.player.x = 100;
  engine.player.y = 300;
  engine.input = {
    getMovementVector: () => ({ x: 1, y: 0 }),
    getShootSignal: () => ({ down: false, pressed: false, released: false }),
    isAnyDown: () => false
  };
  engine.audio = {
    playHostileCue(counterKind, stage) {
      cues.push({ counterKind, stage });
    }
  };
  const realDirector = engine.hostileAttackDirector;
  engine.hostileAttackDirector = {
    profileLookup: realDirector.profileLookup,
    observePlayerStop: realDirector.observePlayerStop.bind(realDirector),
    setBossMode(value) {
      calls.push('boss-mode');
      assert.equal(value, false);
      assert.ok(enemy.x < 500);
    },
    update(frame) {
      calls.push('director');
      capturedFrame = frame;
      frame.onCue({ counterKind: 'parry', stage: 'telegraph' });
      frame.projectiles.push(moving, expiring);
    },
    onEntityRemoved(entity) {
      removed.push(entity);
    },
    recordSourceHit() {},
    onSourceDefeated() {}
  };

  engine.update(16);

  assert.deepEqual(calls, ['boss-mode', 'director']);
  assert.equal(capturedFrame.sources[0], enemy);
  assert.ok(capturedFrame.deltaMs > 0);
  assert.equal(capturedFrame.worldTimeMs, engine.worldTimeMs);
  assert.ok(capturedFrame.timeState.movementDistance > 0);
  assert.equal(capturedFrame.timeState.playerAttackCount, 1);
  assert.equal(engine.lastHostileAttackOrdinal, 3);
  assert.deepEqual(cues, [{ counterKind: 'parry', stage: 'telegraph' }]);
  assert.ok(moving.x > 0);
  assert.ok(removed.includes(expiring));
});

test('world frames defer new legacy shots while advancing existing legacy and new hostile entities', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  const existingLegacy = {
    owner: 'enemy',
    x: 700,
    y: 500,
    width: 8,
    height: 8,
    vx: 100,
    vy: 0,
    damage: 1,
    lifeMs: 1000,
    ageMs: 0
  };
  const newHostile = {
    hostileAttack: true,
    primitive: 'aimed',
    x: 0,
    y: 0,
    width: 4,
    height: 4,
    vx: 100,
    vy: 0,
    lifeMs: 1000,
    ageMs: 0,
    damage: 1,
    remainingHits: 1,
    collides: true,
    trail: [],
    trailMaxSegments: 0
  };
  const hazard = {
    id: 'legacy-timing-hazard',
    type: 'legacy-timing-hazard',
    behaviorType: 'hazard',
    rank: 'basic',
    x: 500,
    y: 100,
    width: 24,
    height: 24,
    speed: 0,
    damage: 12,
    health: 100,
    maxHealth: 100,
    fireCooldownMs: 0,
    phase: 0,
    familyAbilityEnabled: false,
    familyTelegraphs: [],
    telegraph: null
  };
  const boss = createBoss({ level: 5, theme: getThemeForLevel(5) });
  Object.assign(boss, {
    attackProfileId: 'legacy-timing-boss',
    visualId: 'legacy-timing-boss',
    archetype: 'legacy-timing-boss',
    timeRule: 'legacy-timing-boss',
    fireCooldownMs: 0,
    summonCooldownMs: 100000
  });

  engine.enemies = [hazard];
  engine.boss = boss;
  engine.enemyProjectiles = [existingLegacy];
  engine.player.x = 100;
  engine.player.y = 300;
  engine.input = {
    getMovementVector: () => ({ x: 1, y: 0 }),
    getShootSignal: () => ({ down: false, pressed: false, released: false }),
    isAnyDown: () => false
  };
  const realDirector = engine.hostileAttackDirector;
  engine.hostileAttackDirector = {
    profileLookup: realDirector.profileLookup,
    observePlayerStop: realDirector.observePlayerStop.bind(realDirector),
    setBossMode() {},
    update(frame) {
      frame.projectiles.push(newHostile);
    },
    onEntityRemoved() {},
    recordSourceHit() {},
    onSourceDefeated() {}
  };

  engine.update(16);

  const newLegacy = engine.enemyProjectiles.filter((projectile) => projectile !== existingLegacy && !projectile.hostileAttack);
  assert.equal(engine.enemyProjectiles[0], existingLegacy);
  assert.equal(engine.enemyProjectiles.at(-1), newHostile);
  assert.ok(existingLegacy.x > 700);
  assert.ok(existingLegacy.lifeMs < 1000);
  assert.equal(newLegacy.length, 8);
  assert.ok(newLegacy.every((projectile) => projectile.ageMs === 0));
  assert.ok(newLegacy.every((projectile) => [2800, 3000].includes(projectile.lifeMs)));
  assert.ok(newHostile.x > 0);
  assert.ok(newHostile.lifeMs < 1000);
});

test('projectile update predicates defer motion and cleanup without reordering', () => {
  const existing = {
    x: 10,
    y: 10,
    width: 4,
    height: 4,
    vx: 100,
    vy: 0,
    lifeMs: 100,
    ageMs: 0
  };
  const deferred = { ...existing, x: 20, lifeMs: 0 };
  const expiringHostile = {
    ...existing,
    hostileAttack: true,
    primitive: 'aimed',
    lifeMs: 1,
    damage: 1,
    remainingHits: 1,
    collides: true,
    trail: [],
    trailMaxSegments: 0
  };
  const projectiles = [existing, deferred, expiringHostile];
  const expired = [];

  updateProjectiles(projectiles, 16, { x: 100, y: 100, width: 20, height: 20 }, {
    shouldUpdate: (_projectile, index) => index !== 1,
    onExpire: (projectile) => expired.push(projectile)
  });

  assert.deepEqual(projectiles, [existing, deferred]);
  assert.equal(existing.ageMs, 16);
  assert.equal(deferred.ageMs, 0);
  assert.equal(deferred.x, 20);
  assert.deepEqual(expired, [expiringHostile]);
});

test('frozen world frames do not advance the director or hostile entities', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  const hostileProjectile = {
    hostileAttack: true,
    x: 40,
    y: 40,
    vx: 100,
    vy: 0,
    lifeMs: 1000,
    ageMs: 0
  };
  let updates = 0;
  engine.enemyProjectiles = [hostileProjectile];
  engine.input = {
    getMovementVector: () => ({ x: 0, y: 0 }),
    getShootSignal: () => ({ down: false, pressed: false, released: false }),
    isAnyDown: () => false
  };
  const realDirector = engine.hostileAttackDirector;
  engine.hostileAttackDirector = {
    observePlayerStop: realDirector.observePlayerStop.bind(realDirector),
    update() {
      updates += 1;
    }
  };

  engine.update(16);

  assert.equal(engine.timeState.worldDeltaMs, 0);
  assert.equal(updates, 0);
  assert.equal(hostileProjectile.x, 40);
  assert.equal(hostileProjectile.lifeMs, 1000);
});

test('projectile parries notify the hostile attack director', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  const removed = [];
  const hostileProjectile = {
    hostileAttack: true,
    primitive: 'aimed',
    counterKind: 'parry',
    parryable: true,
    collides: true,
    x: 120,
    y: 120,
    width: 12,
    height: 12
  };
  engine.hostileAttackDirector = {
    onEntityRemoved(entity) {
      removed.push(entity);
    }
  };
  engine.enemies = [];
  engine.boss = null;
  engine.enemyProjectiles = [hostileProjectile];
  engine.playerProjectiles = [{
    x: 118,
    y: 118,
    width: 18,
    height: 18,
    damage: 10,
    pierceLeft: 1,
    parriesProjectiles: true,
    collides: true,
    color: '#f7fbff'
  }];

  engine.handlePlayerProjectiles();

  assert.deepEqual(removed, [hostileProjectile]);
});

test('destroyed hostile attachments notify the director', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  const removed = [];
  const attachment = {
    hostileAttack: true,
    primitive: 'attachment',
    attachmentKind: 'mine',
    x: 140,
    y: 140,
    width: 16,
    height: 16,
    remainingHealth: 5,
    collides: false
  };
  engine.hostileAttackDirector = {
    onEntityRemoved(entity) {
      removed.push(entity);
    }
  };
  engine.enemies = [];
  engine.boss = null;
  engine.enemyProjectiles = [attachment];
  engine.playerProjectiles = [{
    x: 138,
    y: 138,
    width: 20,
    height: 20,
    damage: 10,
    pierceLeft: 1,
    collides: true
  }];

  engine.handlePlayerProjectiles();

  assert.deepEqual(removed, [attachment]);
});

test('hostile hits on the player notify the director with world time', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  const removed = [];
  const hostileProjectile = {
    hostileAttack: true,
    primitive: 'aimed',
    x: engine.player.x,
    y: engine.player.y,
    width: engine.player.width,
    height: engine.player.height,
    damage: 1,
    remainingHits: 1,
    collides: true
  };
  engine.worldTimeMs = 4321;
  engine.player.invulnerableMs = 0;
  engine.player.shieldCharges = 0;
  engine.enemies = [];
  engine.boss = null;
  engine.enemyProjectiles = [hostileProjectile];
  engine.hostileAttackDirector = {
    onEntityRemoved(entity) {
      removed.push(entity);
    }
  };

  engine.handleEnemyDamage();

  assert.equal(hostileProjectile.nextPlayerHitMs, 4321);
  assert.deepEqual(removed, [hostileProjectile]);
});

test('weapon hits keep trigger effects while recording hostile source damage', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  const triggerHits = [];
  const sourceHits = [];
  const enemy = {
    id: 'shielded-source',
    type: 'shield_guard',
    rank: 'basic',
    x: 180,
    y: 180,
    width: 20,
    height: 20,
    health: 100,
    maxHealth: 100,
    color: '#ffffff',
    shieldActive: true,
    shieldDamageReduction: 0.5
  };
  const projectile = {
    x: 178,
    y: 178,
    width: 24,
    height: 24,
    damage: 10,
    pierceLeft: 1,
    collides: true,
    weaponId: 'basic_knife'
  };
  engine.weaponTriggers = {
    recordHit(event) {
      triggerHits.push(event);
    },
    drain() {
      return [];
    }
  };
  engine.hostileAttackDirector = {
    recordSourceHit(event) {
      sourceHits.push(event);
    }
  };
  engine.enemies = [enemy];
  engine.boss = null;
  engine.enemyProjectiles = [];
  engine.playerProjectiles = [projectile];

  engine.handlePlayerProjectiles();

  assert.equal(triggerHits.length, 1);
  assert.equal(triggerHits[0].projectile, projectile);
  assert.deepEqual(sourceHits, [{ source: enemy, damage: 5, absorbedByShield: true }]);
});

test('enemy and boss defeat callbacks run while their sources are still visible', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.level = 5;
  engine.spawnLevel();
  const enemy = engine.enemies[0];
  const boss = engine.boss;
  const defeats = [];
  engine.hostileAttackDirector = {
    onSourceDefeated(frame) {
      defeats.push({
        source: frame.source,
        sourceVisible: frame.sources.includes(frame.source),
        projectiles: frame.projectiles
      });
    }
  };

  engine.defeatEnemy(enemy);
  engine.defeatBoss();

  assert.deepEqual(defeats.map((entry) => entry.source), [enemy, boss]);
  assert.ok(defeats.every((entry) => entry.sourceVisible));
  assert.ok(defeats.every((entry) => entry.projectiles === engine.enemyProjectiles));
  assert.equal(engine.boss, null);
});

test('split children start with independent hostile attack state', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  const enemy = createEnemy('splitter', {
    level: 10,
    index: 0,
    theme: getThemeForLevel(10)
  });
  Object.assign(enemy, {
    x: 180,
    y: 180,
    health: 1,
    attackState: {
      castId: 'parent-cast',
      patternId: 'parent-pattern',
      reservationCost: 1,
      targetSnapshot: { x: 100, y: 100 },
      firedActionIndexes: [0],
      liveTags: ['parent']
    },
    attackTelegraphs: [{ kind: 'line' }],
    attackSignals: { lastDamage: 9, defeated: true }
  });
  const directChildren = createSplitChildren(enemy);
  assert.ok(directChildren.every((child) => child.attackState === null));
  assert.ok(directChildren.every((child) => child.attackTelegraphs.length === 0));
  assert.notEqual(directChildren[0].attackTelegraphs, directChildren[1].attackTelegraphs);
  assert.deepEqual(directChildren.map((child) => child.attackSignals), [{}, {}]);
  assert.notEqual(directChildren[0].attackSignals, directChildren[1].attackSignals);
  directChildren[0].attackTelegraphs.push({ kind: 'child-only' });
  directChildren[0].attackSignals.lastDamage = 1;
  assert.equal(directChildren[1].attackTelegraphs.length, 0);
  assert.deepEqual(directChildren[1].attackSignals, {});

  engine.enemies = [enemy];
  engine.boss = null;
  engine.enemyProjectiles = [];
  engine.playerProjectiles = [{
    x: 178,
    y: 178,
    width: 24,
    height: 24,
    damage: 10,
    pierceLeft: 1,
    collides: true,
    weaponId: 'basic_knife'
  }];

  engine.handlePlayerProjectiles();

  assert.equal(engine.enemies.length, 2);
  assert.ok(engine.enemies.every((child) => child.attackState === null));
  assert.ok(engine.enemies.every((child) => child.attackTelegraphs.length === 0));
  assert.notEqual(engine.enemies[0].attackTelegraphs, engine.enemies[1].attackTelegraphs);
  assert.deepEqual(engine.enemies.map((child) => child.attackSignals), [{}, {}]);
  assert.notEqual(engine.enemies[0].attackSignals, engine.enemies[1].attackSignals);

  engine.hostileAttackDirector.update({
    sources: engine.enemies,
    projectiles: engine.enemyProjectiles,
    player: engine.player,
    deltaMs: 16,
    worldTimeMs: 16,
    timeState: {}
  });

  assert.ok(engine.enemies.every((child) => child.attackState));
  assert.notEqual(engine.enemies[0].attackState, engine.enemies[1].attackState);
});

test('run and level resets clear hostile entities and threat reservations before replacing arrays', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.hostileAttackDirector = new HostileAttackDirector();

  const verifyReset = (reset) => {
    const source = {
      id: `reset-source-${engine.level}`,
      attackState: { castId: 'stale-cast' },
      attackTelegraphs: [{ kind: 'line' }]
    };
    const legacyProjectile = { hostileAttack: false };
    const hostileProjectile = { hostileAttack: true };
    const oldEnemies = [source];
    const oldProjectiles = [legacyProjectile, hostileProjectile];
    engine.enemies = oldEnemies;
    engine.boss = null;
    engine.enemyProjectiles = oldProjectiles;
    assert.equal(engine.hostileAttackDirector.budget.reserve({ castId: 'stale-cast', cost: 2, fullScreen: false }), true);

    reset();

    assert.deepEqual(oldProjectiles, [legacyProjectile]);
    assert.equal(source.attackState.castId, null);
    assert.deepEqual(source.attackTelegraphs, []);
    assert.equal(engine.hostileAttackDirector.budget.reservations.size, 0);
    assert.notEqual(engine.enemies, oldEnemies);
    assert.notEqual(engine.enemyProjectiles, oldProjectiles);
  };

  verifyReset(() => engine.resetRun('survival'));
  verifyReset(() => engine.spawnLevel());
  engine.runStage = 'hidden_trial';
  engine.hiddenTrialRun = { stage: 1 };
  verifyReset(() => engine.spawnHiddenTrialStage());
});

test('new run initial rune blade acquires a spawned target and survives its first moving frame', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  const target = engine.enemies[0];
  Object.assign(target, {
    x: 320,
    y: 288,
    health: 100,
    maxHealth: 100,
    speed: 0,
    fireCooldownMs: 999999,
    specialCooldownMs: 999999
  });
  engine.enemies = [target];
  let firing = true;
  engine.input = {
    getMovementVector: () => ({ x: 1, y: 0 }),
    getShootSignal: () => ({ down: firing, pressed: firing, released: false }),
    isAnyDown: () => false
  };

  engine.update(16.67);
  firing = false;

  assert.equal(engine.activeWeaponId, 'basic_knife');
  assert.equal(engine.playerProjectiles.length, 1);
  const [projectile] = engine.playerProjectiles;
  assert.equal(projectile.visualType, 'rune_blade');
  for (const value of [projectile.x, projectile.y, projectile.vx, projectile.vy]) {
    assert.ok(Number.isFinite(value));
  }

  for (let frame = 0; frame < 30 && target.health === 100; frame += 1) {
    engine.update(16.67);
  }
  assert.ok(target.health < 100);
});

test('new run initial rune blade fires and hits after starting world time', () => {
  const engine = makePersistentGameEngine(createMemoryStorage());
  engine.start('normal', '测试猎手');
  const target = engine.enemies[0];
  Object.assign(target, {
    x: 320,
    y: 288,
    health: 100,
    maxHealth: 100,
    speed: 0,
    fireCooldownMs: 999999,
    specialCooldownMs: 999999
  });
  engine.enemies = [target];
  let firing = true;
  engine.input = {
    getMovementVector: () => ({ x: 0, y: 0 }),
    getShootSignal: () => ({ down: firing, pressed: firing, released: false }),
    isAnyDown: () => false
  };

  engine.update(16.67);
  firing = false;

  assert.equal(engine.playerProjectiles.length, 1);
  for (let frame = 0; frame < 30 && target.health === 100; frame += 1) {
    engine.update(16.67);
  }

  assert.ok(target.health < 100);
  assert.equal(engine.worldTimeMs, 36);
});

test('combo tracker grants milestone rewards and resets after the combo window', () => {
  const combo = new ComboTracker({ windowMs: 3000 });
  let reward = null;

  for (let i = 0; i < 4; i += 1) {
    reward = combo.recordKill(1000 + i * 100);
    assert.equal(reward, null);
  }

  reward = combo.recordKill(1500);
  assert.deepEqual(reward, { normal: 2, ultimate: 0, advanced: 0, shield: 0 });
  assert.equal(combo.count, 5);

  combo.update(4601);
  assert.equal(combo.count, 0);
});

function makeMovementEngine({
  x = 100,
  y = 100,
  movement = { x: 0, y: 0 },
  speed = 200,
  playerSpeedMultiplier = 1
} = {}) {
  const engine = Object.create(GameEngine.prototype);
  engine.input = {
    getMovementVector: () => movement
  };
  engine.progression = { speed };
  engine.threat = {
    modifiers: {
      playerSpeedMultiplier
    }
  };
  engine.player = {
    x,
    y,
    width: 20,
    height: 20
  };
  return engine;
}

function makeShootingEngine() {
  const engine = Object.create(GameEngine.prototype);
  engine.progression = createPlayerProgression();
  engine.player = {
    x: 100,
    y: 100,
    width: 20,
    height: 20,
    dualWield: false,
    pose: 'idle',
    poseMs: 0,
    counterWindowMs: 0,
    hidden: false,
    visual: createCharacterVisual('idle', 100, 100)
  };
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 1 };
  engine.weaponEvolutions = {};
  engine.playerProjectiles = [];
  engine.enemyProjectiles = [];
  engine.enemies = [];
  engine.deathVisuals = [];
  engine.boss = null;
  engine.worldTimeMs = 0;
  engine.lastShotAt = -Infinity;
  engine.threat = {
    modifiers: {
      playerCooldownMultiplier: 1,
      playerSpeedMultiplier: 1
    }
  };
  engine.particles = {
    burst() {},
    text() {}
  };
  engine.time = {
    queueActionTime() {}
  };
  return engine;
}

function makeAttackEngine(weaponId) {
  const engine = makeShootingEngine();
  engine.activeWeaponId = weaponId;
  engine.weaponLevels = Object.fromEntries(WEAPON_ORDER.map((id) => [id, 1]));
  engine.weaponEvolutions = {};
  engine.weaponMasteries = {};
  engine.unlockedWeapons = ['basic_knife', weaponId];
  engine.attackState = createPlayerAttackState();
  engine.attackOrdinal = 0;
  engine.fireClockMs = 0;
  engine.time = new TimeController();
  engine.state = 'playing';
  engine.paused = false;
  engine.upgradeOpen = false;
  engine.armoryOpen = false;
  engine.input = { getShootSignal: () => ({ down: false, pressed: false, released: false }) };
  engine.ui = { showUpgrade() {}, showArmory() {} };
  engine.refreshUpgradeOptions = () => {};
  engine.setMessage = () => {};
  return engine;
}

function createMemoryStorage() {
  const data = new Map();
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    }
  };
}

function makePersistentGameEngine(storage) {
  globalThis.window ??= {
    addEventListener() {},
    removeEventListener() {}
  };

  const engine = new GameEngine({
    width: 800,
    height: 600,
    getContext: () => ({ imageSmoothingEnabled: false })
  }, {
    showMenu() {},
    showGameOver() {},
    showPause() {},
    showUpgrade() {},
    showDiagnostics() {},
    updateHud() {},
    updateDiagnostics() {},
    updateUpgradeOptions() {}
  }, {
    storage,
    audio: { activate() {} }
  });
  engine.hostileAttackDirector.logger = { warn() {} };
  return engine;
}

function getCssRule(css, selector) {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `${selector} rule should exist`);
  return match[1];
}
