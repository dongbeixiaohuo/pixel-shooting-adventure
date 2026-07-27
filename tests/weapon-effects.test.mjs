import test from 'node:test';
import assert from 'node:assert/strict';

import { WEAPON_EFFECT_PROFILES } from '../js/core/weapon-effect-profiles.js';
import { createFinisherProjectile, createProjectiles } from '../js/core/weapon-system.js';
import { resolvePlayerProjectileHits } from '../js/game/combat-system.js';
import { GameEngine } from '../js/game/game-engine.js';
import { updateProjectiles } from '../js/game/motion-system.js';
import { WeaponEffectSystem } from '../js/game/weapon-effect-system.js';
import { drawWeaponEffects, drawWeaponProjectile, PROJECTILE_DRAWERS } from '../js/game/weapon-effect-renderer.js';
import { WeaponTriggerSystem } from '../js/game/weapon-trigger-system.js';

test('every declared projectile visual has a dedicated canvas drawer', () => {
  const declared = Object.values(WEAPON_EFFECT_PROFILES).map((entry) => entry.projectileVisual);
  for (const visualType of declared) {
    assert.equal(PROJECTILE_DRAWERS.has(visualType), true, visualType);
  }
  assert.equal(PROJECTILE_DRAWERS.has('spirit_bolt'), true);
});

test('all weapon and transient effect drawers execute against the canvas contract', () => {
  const ctx = makeCanvasContext();
  for (const weaponId of Object.keys(WEAPON_EFFECT_PROFILES)) {
    const projectile = createProjectiles({
      weaponId,
      level: 1,
      origin: { x: 100, y: 100 },
      direction: { x: 1, y: 0 },
      targetPoint: { x: 260, y: 120 },
      attackId: `${weaponId}:draw`
    }).find((entry) => !entry.hiddenProjectile);
    assert.doesNotThrow(() => drawWeaponProjectile(ctx, projectile, { strict: true }), weaponId);
  }

  assert.doesNotThrow(() => drawWeaponProjectile(ctx, {
    visualType: 'spirit_bolt',
    x: 100,
    y: 100,
    width: 8,
    height: 8,
    vx: 1,
    vy: 0,
    color: '#d9e2f1'
  }, { strict: true }));

  const kinds = [
    'charge_ring', 'charge_threshold', 'windup_marker', 'release_signature', 'rune_cross',
    'mirror_slash', 'sun_endpoint', 'echo_cut', 'bite', 'cross_pulse', 'void_rift', 'chain',
    'lightning_mark', 'chrono_hitstop', 'rewind_echo', 'singularity', 'lotus_collapse',
    'star_marker', 'starburst', 'prism_afterimage', 'codex_pages', 'codex_collapse', 'bell_wave',
    'spirit_muzzle', 'spirit_return', 'corrosive_pool', 'curse_sigil', 'curse_shatter',
    'toxic_drip', 'corrosive_mist', 'weapon_hit', 'slow', 'pull', 'blast', 'zone', 'curse'
  ];
  const effects = kinds.map((kind, index) => ({
    kind,
    layer: index % 3 === 0 ? 'ground' : index % 3 === 1 ? 'combat' : 'player',
    x: 120,
    y: 120,
    sourceX: 80,
    sourceY: 100,
    targetX: 160,
    targetY: 130,
    direction: { x: 1, y: 0 },
    visualType: 'rune_blade',
    color: '#9cf7ff',
    radius: 28,
    lineLength: 72,
    lifeMs: 120,
    maxLifeMs: 240,
    maxChargeMs: 900,
    ageMs: 120
  }));
  for (const layer of ['ground', 'combat', 'player']) {
    assert.doesNotThrow(() => drawWeaponEffects(ctx, effects, layer), layer);
  }
});

test('prism beam contact feedback draws a dedicated double-diamond lock marker', () => {
  const { ctx, calls } = makeRecordingCanvasContext();

  drawWeaponEffects(ctx, [{
    kind: 'weapon_hit',
    layer: 'combat',
    x: 160,
    y: 120,
    color: '#f7fbff',
    radius: 28,
    impactVisual: 'prism_contact',
    lifeMs: 180,
    maxLifeMs: 180,
    ageMs: 0
  }], 'combat');

  assert.ok(calls.strokeRect.length >= 2);
  assert.ok(calls.lineTo.length >= 4);
});

test('every runtime-visible projectile is registered and finisher damage carriers stay hidden', () => {
  for (const weaponId of Object.keys(WEAPON_EFFECT_PROFILES)) {
    const projectiles = createProjectiles({
      weaponId,
      level: 1,
      origin: { x: 100, y: 100 },
      direction: { x: 1, y: 0 },
      targetPoint: { x: 260, y: 120 },
      attackId: `${weaponId}:visibility`
    });
    for (const projectile of projectiles.filter((entry) => !entry.hiddenProjectile)) {
      assert.equal(PROJECTILE_DRAWERS.has(projectile.visualType), true, `${weaponId}:${projectile.visualType}`);
    }
  }

  for (const kind of ['rune_cross', 'mirror_slash', 'void_rift', 'rewind_echo', 'starburst', 'lotus_collapse', 'codex_collapse']) {
    const projectile = createFinisherProjectile({
      kind,
      weaponId: 'basic_knife',
      attackId: `finisher:${kind}`,
      x: 100,
      y: 100,
      damage: 4,
      radius: 28,
      lineLength: kind === 'mirror_slash' ? 72 : 0
    });
    assert.equal(projectile.hiddenProjectile, true, kind);
  }
});

function makeCanvasContext() {
  const noop = () => {};
  return {
    globalAlpha: 1,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    bezierCurveTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    ellipse: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    setLineDash: noop
  };
}

function makeRecordingCanvasContext() {
  const ctx = makeCanvasContext();
  const calls = { strokeRect: [], lineTo: [] };
  ctx.strokeRect = (...args) => calls.strokeRect.push(args);
  ctx.lineTo = (...args) => calls.lineTo.push(args);
  return { ctx, calls };
}

test('weapon effects enforce global and field-specific caps', () => {
  const effects = new WeaponEffectSystem();
  for (let index = 0; index < 110; index += 1) {
    effects.emit({ kind: 'spark', lifeMs: 500 });
  }
  for (let index = 0; index < 5; index += 1) {
    effects.emit({ kind: 'void_rift', lifeMs: 500 });
  }

  assert.equal(effects.items.length, 96);
  assert.equal(effects.items.filter((entry) => entry.kind === 'void_rift').length, 3);
});

test('real-time charge effects animate while world effects stay frozen', () => {
  const effects = new WeaponEffectSystem();
  effects.emit({ kind: 'charge_ring', timeDomain: 'real', lifeMs: 1000 });
  effects.emit({ kind: 'rune_zone', timeDomain: 'world', lifeMs: 1000 });
  effects.update({ realDeltaMs: 100, worldDeltaMs: 0 });

  assert.equal(effects.items.find((entry) => entry.kind === 'charge_ring').lifeMs, 900);
  assert.equal(effects.items.find((entry) => entry.kind === 'rune_zone').lifeMs, 1000);
});

test('target-bound effects follow a living target and expire cleanly', () => {
  const target = { x: 10, y: 20, width: 20, height: 20, health: 10 };
  const effects = new WeaponEffectSystem();
  effects.emit({ kind: 'curse_sigil', target, lifeMs: 200 });
  target.x = 30;
  effects.update({ realDeltaMs: 0, worldDeltaMs: 50 });
  assert.equal(effects.items[0].x, 40);
  assert.equal(effects.items[0].y, 20);
  target.health = 0;
  effects.update({ realDeltaMs: 0, worldDeltaMs: 1 });
  assert.equal(effects.items.length, 0);
});

test('effect removal can cancel a released charge token without clearing other effects', () => {
  const effects = new WeaponEffectSystem();
  effects.emit({ kind: 'charge_ring', attackToken: 'bow:1', lifeMs: 1000 });
  effects.emit({ kind: 'charge_ring', attackToken: 'bow:2', lifeMs: 1000 });
  effects.removeWhere((effect) => effect.attackToken === 'bow:1');
  assert.deepEqual(effects.items.map((effect) => effect.attackToken), ['bow:2']);
});

test('player projectile insertion caps total and persistent fields', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.playerProjectiles = Array.from({ length: 220 }, (_, index) => ({ id: index }));
  engine.pushPlayerProjectiles([{ id: 'latest' }]);
  assert.equal(engine.playerProjectiles.length, 220);
  assert.equal(engine.playerProjectiles.at(-1).id, 'latest');

  for (let index = 0; index < 5; index += 1) {
    engine.pushPlayerProjectiles([{ id: `rift-${index}`, persistentType: 'void_rift' }]);
  }
  assert.equal(engine.playerProjectiles.filter((entry) => entry.persistentType === 'void_rift').length, 3);
});

test('physical and gun builders create six distinct attack geometries', () => {
  const make = (weaponId, extra = {}) => createProjectiles({
    weaponId,
    level: 1,
    origin: { x: 100, y: 100 },
    direction: { x: 1, y: 0 },
    targetPoint: { x: 240, y: 100 },
    attackId: `${weaponId}:1`,
    ...extra
  });

  assert.equal(make('basic_knife')[0].visualType, 'rune_blade');
  assert.equal(make('combat_knife')[0].shape, 'arc');
  assert.deepEqual(make('pierce_lance').map((entry) => entry.shape), ['line', 'radius']);
  assert.equal(make('orbit_blade')[0].returns, true);
  assert.ok(make('orbit_blade')[0].pierceLeft >= 2);
  assert.ok(make('scatter_fang').length >= 5);
  assert.equal(make('pulse_rifle', { sequenceIndex: 2 })[0].visualScale, 1.35);

  const swingA = make('combat_knife', { attackId: 'knife:a', attackOrdinal: 1 })[0];
  const swingB = make('combat_knife', { attackId: 'knife:b', attackOrdinal: 2 })[0];
  assert.equal(Math.sign(swingA.angleOffset), -Math.sign(swingB.angleOffset));
});

test('combat knife cuts hostile bullets and converts the parry into close-range damage', () => {
  const blade = createProjectiles({
    weaponId: 'combat_knife',
    level: 1,
    origin: { x: 100, y: 100 },
    direction: { x: 1, y: 0 },
    targetPoint: { x: 180, y: 100 },
    attackId: 'knife:parry',
    attackOrdinal: 2
  })[0];
  const baseDamage = blade.damage;
  const engine = Object.create(GameEngine.prototype);
  Object.assign(engine, {
    player: { x: 82, y: 82, width: 36, height: 36 },
    playerProjectiles: [blade],
    enemyProjectiles: [
      { x: 146, y: 96, width: 8, height: 8, damage: 8 },
      { x: 12, y: 96, width: 8, height: 8, damage: 8 }
    ],
    enemies: [],
    boss: null,
    worldTimeMs: 0,
    fireClockMs: 0,
    weaponTriggers: { recordHit() {}, drain: () => [] },
    weaponEffects: { emit() {} },
    particles: { burst() {}, shockwave() {}, text() {} },
    audio: { playWeaponSpecial() {} },
    screenImpact: { intensity: 0, remainingMs: 0, durationMs: 0, color: '#fff' }
  });

  engine.handlePlayerProjectiles();

  assert.equal(blade.parriesProjectiles, true);
  assert.equal(engine.enemyProjectiles.length, 1);
  assert.equal(engine.enemyProjectiles[0].x, 12);
  assert.ok(blade.damage > baseDamage);
});

test('combat knife routes trade storm coverage for execution parry power', () => {
  const make = (evolutionRouteId) => createProjectiles({
    weaponId: 'combat_knife',
    level: 5,
    origin: { x: 100, y: 100 },
    direction: { x: 1, y: 0 },
    targetPoint: { x: 180, y: 100 },
    attackId: `knife:${evolutionRouteId ?? 'base'}`,
    attackOrdinal: 2,
    modifiers: { evolutionRouteId }
  });
  const base = make(null);
  const storm = make('silver_tempest');
  const executioner = make('mirror_executioner');

  assert.equal(base[0].parriesProjectiles, true);
  assert.equal(storm.length, 2);
  assert.ok(storm[0].arcWidth > executioner[0].arcWidth);
  assert.ok(executioner[0].parryDamageBonus > base[0].parryDamageBonus);
});

test('rune mirror return bite and pulse marks emit one scheduled finisher', () => {
  const triggers = new WeaponTriggerSystem();
  const target = { x: 100, y: 100, width: 20, height: 20, health: 100 };
  const hit = (weaponId, attackId, extra = {}, nowMs = 0) => triggers.recordHit({
    target,
    nowMs,
    projectile: { weaponId, attackId, baseAttackDamage: 20, ...extra }
  });

  hit('basic_knife', 'a');
  hit('basic_knife', 'b');
  hit('basic_knife', 'c');
  assert.equal(triggers.drain(0)[0].kind, 'rune_cross');

  hit('combat_knife', 'd');
  hit('combat_knife', 'e');
  assert.equal(triggers.drain(89).length, 0);
  assert.equal(triggers.drain(90)[0].kind, 'mirror_slash');

  hit('orbit_blade', 'f', { returnPhase: 'outbound', direction: { x: 1, y: 0 } });
  hit('orbit_blade', 'f', { returnPhase: 'inbound', direction: { x: -1, y: 0 } });
  assert.equal(triggers.drain(90)[0].kind, 'echo_cut');

  for (let index = 0; index < 3; index += 1) {
    hit('scatter_fang', 'scatter:1', { expectedHitCount: 5 });
  }
  assert.equal(triggers.drain(90)[0].kind, 'bite');

  for (let index = 0; index < 3; index += 1) {
    hit('pulse_rifle', 'pulse:1');
  }
  assert.equal(triggers.drain(90)[0].kind, 'cross_pulse');
});

test('finisher projectiles deal actual damage through combat resolution', () => {
  const enemy = { x: 90, y: 90, width: 20, height: 20, health: 30, maxHealth: 30 };
  const projectile = createFinisherProjectile({
    kind: 'rune_cross',
    x: 100,
    y: 100,
    damage: 11,
    radius: 34,
    weaponId: 'basic_knife',
    attackId: 'rune:1'
  });

  resolvePlayerProjectileHits({ projectiles: [projectile], enemies: [enemy], boss: null });
  assert.equal(enemy.health, 19);
});

test('void slow moves from bullets into a two-pulse capped rift', () => {
  const shot = createProjectiles({
    weaponId: 'void_repeater',
    level: 1,
    origin: { x: 0, y: 0 },
    direction: { x: 1, y: 0 },
    attackId: 'void:1'
  })[0];
  assert.equal(shot.slowMs, 0);

  const triggers = new WeaponTriggerSystem();
  const target = { x: 100, y: 100, width: 20, height: 20, health: 100 };
  for (let index = 0; index < 3; index += 1) {
    triggers.recordHit({ target, projectile: shot, nowMs: index * 10 });
  }
  const rift = createFinisherProjectile(triggers.drain(30)[0]);
  assert.equal(rift.persistentType, 'void_rift');
  assert.equal(rift.zonePulseLimit, 2);
  assert.equal(rift.lifeMs, 520);
  assert.ok(rift.slowMs > 0 && rift.pullRadius > 0);
});

test('charge builders create one three five arrows and a charge-scaled chrono shell', () => {
  const make = (weaponId, release) => createProjectiles({
    weaponId,
    level: 1,
    origin: { x: 100, y: 100 },
    direction: { x: 1, y: 0 },
    attackId: `${weaponId}:charge`,
    damageScale: release.projectileDamageScale,
    release
  });

  const light = make('thunder_bow', { projectileCount: 1, projectileDamageScale: 1.1, chargeRatio: 0.13, finisherDamageScale: 0 });
  const medium = make('thunder_bow', { projectileCount: 3, projectileDamageScale: 0.72, chargeRatio: 0.5, finisherDamageScale: 0 });
  const full = make('thunder_bow', { projectileCount: 5, projectileDamageScale: 0.55, chargeRatio: 1, finisherDamageScale: 0 });
  assert.deepEqual([light.length, medium.length, full.length], [1, 3, 5]);
  assert.ok(full.every((projectile) => projectile.fullCharge));
  assert.equal(full.filter((projectile) => projectile.isFinalReleaseProjectile).length, 1);

  const tapShell = make('chrono_cannon', { projectileCount: 1, projectileDamageScale: 0.94, chargeRatio: 0.13, finisherDamageScale: 0 });
  const fullShell = make('chrono_cannon', { projectileCount: 1, projectileDamageScale: 1.75, chargeRatio: 1, finisherDamageScale: 0.5 });
  assert.ok(fullShell[0].width > tapShell[0].width);
  assert.equal(fullShell[0].finisherDamageScale, 0.5);
});

test('chrono cannon schedules one real rewind echo 180ms after impact', () => {
  const triggers = new WeaponTriggerSystem();
  const target = { x: 100, y: 100, width: 20, height: 20, health: 100 };
  const projectile = {
    weaponId: 'chrono_cannon',
    attackId: 'chrono:1',
    baseAttackDamage: 28,
    chargeRatio: 1,
    finisherDamageScale: 0.5,
    blastRadius: 42
  };
  triggers.recordHit({ target, nowMs: 1000, projectile });
  triggers.recordHit({ target, nowMs: 1010, projectile });
  assert.equal(triggers.drain(1179).length, 0);
  const due = triggers.drain(1180);
  assert.equal(due.length, 1);
  assert.equal(due[0].kind, 'rewind_echo');
  assert.equal(due[0].damage, 14);
});

test('final starfall meteor creates one real starburst finisher', () => {
  const triggers = new WeaponTriggerSystem();
  const target = { x: 100, y: 100, width: 20, height: 20, health: 100 };
  const projectile = {
    weaponId: 'starfall_staff',
    attackId: 'starfall:1',
    baseAttackDamage: 10,
    isFinalMeteor: true
  };

  triggers.recordHit({ target, projectile, nowMs: 200 });
  const event = triggers.drain(200)[0];
  assert.equal(event.kind, 'starburst');
  assert.equal(event.damage, 1.6);
  assert.equal(createFinisherProjectile(event).triggered, true);
});

test('lotus and codex expirations create real terminal damage while prism and spirit expirations do not', () => {
  const engine = makeExpirationEngine();
  engine.handlePlayerProjectileExpire({
    weaponId: 'singularity_lotus',
    terminalEvent: { kind: 'lotus_collapse', weaponId: 'singularity_lotus', x: 100, y: 100, damage: 3, radius: 90 }
  });
  engine.handlePlayerProjectileExpire({
    weaponId: 'rune_codex',
    terminalEvent: { kind: 'codex_collapse', weaponId: 'rune_codex', x: 100, y: 100, damage: 6, radius: 58 }
  });
  engine.handlePlayerProjectileExpire({
    weaponId: 'prism_beam',
    terminalEvent: { kind: 'prism_afterimage', weaponId: 'prism_beam', x: 100, y: 100, damage: 0, durationMs: 120 }
  });
  engine.handlePlayerProjectileExpire({
    weaponId: 'spirit_bell',
    terminalEvent: { kind: 'spirit_return', weaponId: 'spirit_bell', x: 100, y: 100, damage: 0, durationMs: 360 }
  });

  assert.equal(engine.playerProjectiles.filter((entry) => entry.triggered).length, 2);
  assert.equal(engine.weaponEffects.items.some((entry) => entry.kind === 'prism_afterimage'), true);
  assert.equal(engine.weaponEffects.items.some((entry) => entry.kind === 'spirit_return'), true);
});

test('depleted prism beam reaches motion expiration so its afterimage is not skipped', () => {
  const projectiles = createProjectiles({
    weaponId: 'prism_beam',
    level: 1,
    origin: { x: 100, y: 100 },
    direction: { x: 1, y: 0 },
    attackId: 'beam:1'
  });
  projectiles[0].pierceLeft = 1;
  const enemy = { x: 110, y: 90, width: 20, height: 20, health: 100, maxHealth: 100 };

  resolvePlayerProjectileHits({ projectiles, enemies: [enemy], boss: null });
  assert.equal(projectiles.length, 1);
  let terminal = null;
  updateProjectiles(projectiles, 0, { x: 0, y: 0, width: 20, height: 20 }, {
    onExpire: (projectile) => { terminal = projectile.terminalEvent; }
  });
  assert.equal(terminal.kind, 'prism_afterimage');
});

test('magic signatures keep their authored direct field and finisher damage budgets', () => {
  const make = (weaponId) => createProjectiles({
    weaponId,
    level: 1,
    origin: { x: 100, y: 300 },
    direction: { x: 1, y: 0 },
    targetPoint: { x: 400, y: 220 },
    attackId: `${weaponId}:budget`
  });

  const lotus = make('singularity_lotus');
  const lotusField = lotus.find((entry) => entry.persistentType === 'singularity');
  const lotusPetalDamage = lotus
    .filter((entry) => !entry.zone)
    .reduce((sum, entry) => sum + entry.damage, 0);
  assertAlmostEqual(
    lotusPetalDamage + lotusField.damage * lotusField.zonePulseLimit + lotusField.terminalEvent.damage,
    lotus[0].baseAttackDamage
  );

  const meteors = make('starfall_staff');
  const meteorDamage = meteors.reduce((sum, entry) => sum + entry.damage, 0);
  assertAlmostEqual(meteorDamage + meteors[0].baseAttackDamage * 0.16, meteors[0].baseAttackDamage);

  const [codex] = make('rune_codex');
  assertAlmostEqual(
    codex.damage * codex.zonePulseLimit + codex.terminalEvent.damage,
    codex.baseAttackDamage * 5
  );
});

function assertAlmostEqual(actual, expected, epsilon = 0.05) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} should be within ${epsilon} of ${expected}`);
}

function makeExpirationEngine() {
  const engine = Object.create(GameEngine.prototype);
  engine.playerProjectiles = [];
  engine.weaponEffects = new WeaponEffectSystem();
  engine.audio = { playWeaponSpecial() {} };
  return engine;
}
