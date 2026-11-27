import test from 'node:test';
import assert from 'node:assert/strict';

import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { getWeaponStats, WEAPON_ORDER } from '../js/core/weapon-system.js';

function equip(engine, weaponId) {
  engine.activeWeaponId = weaponId;
  engine.player.weaponId = weaponId;
  engine.unlockedWeapons = [...new Set([...engine.unlockedWeapons, weaponId])];
  engine.enemies = [];
  engine.boss = null;
  engine.playerProjectiles = [];
  engine.enemyProjectiles = [];
  engine.fireClockMs = 10_000;
  engine.lastShotAt = -Infinity;
}

function shootAgain(engine, weaponId) {
  engine.fireClockMs += getWeaponStats(weaponId, 1).cooldownMs;
  engine.tryShoot();
}

test('basic knife recalls airborne blades with the next shot and catches returning blades', () => {
  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  equip(engine, 'basic_knife');
  engine.tryShoot();
  assert.ok(engine.playerProjectiles.length > 0);
  const airborne = [...engine.playerProjectiles];
  const count = airborne.length;
  for (const blade of airborne) blade.ageMs = 100;
  shootAgain(engine, 'basic_knife');
  assert.equal(engine.playerProjectiles.length, count + 1, 'recall keeps normal shot output');
  assert.ok(airborne.every(blade => blade.recalling && blade.returnPhase === 'inbound'));
  engine.player.x = airborne[0].x - 4;
  engine.player.y = airborne[0].y - 4;
  engine.update(16);
  assert.ok(airborne.every(blade => blade.removed && !engine.playerProjectiles.includes(blade)),
    'caught blades leave the real projectile collection');
});

test('prism beam stores two aimed tracks and releases all three on the third attack', () => {
  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  equip(engine, 'prism_beam');
  engine.tryShoot();
  assert.equal(engine.playerProjectiles.length, 0);
  assert.equal(engine.spearTracks.length, 1);
  shootAgain(engine, 'prism_beam');
  assert.equal(engine.playerProjectiles.length, 0);
  assert.equal(engine.spearTracks.length, 2);
  shootAgain(engine, 'prism_beam');
  assert.equal(engine.spearTracks.length, 0);
  assert.equal(engine.playerProjectiles.filter(projectile => projectile.weaponId === 'prism_beam').length, 3);
  assert.equal(new Set(engine.playerProjectiles.map(projectile => projectile.attackId)).size, 3);
});

test('an active singularity consumes bullet-like director shots and empowers its real collapse', () => {
  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  equip(engine, 'singularity_lotus');
  engine.tryShoot();
  const field = engine.playerProjectiles.find(projectile => projectile.persistentType === 'singularity');
  field.ageMs = field.activationDelayMs;
  const hostile = { hostileAttack: true, primitive: 'aimed', x: field.x + field.width / 2,
    y: field.y + field.height / 2, width: 4, height: 4, damage: 2 };
  const wall = { hostileAttack: true, primitive: 'wall', x: hostile.x, y: hostile.y, width: 20, height: 20 };
  engine.enemyProjectiles.push(hostile, wall);
  let removed = 0;
  const original = engine.hostileAttackDirector.onEntityRemoved.bind(engine.hostileAttackDirector);
  engine.hostileAttackDirector.onEntityRemoved = entity => { removed += 1; original(entity, 'singularity'); };
  const collapseDamage = field.terminalEvent.damage;
  const collapseRadius = field.terminalEvent.radius;
  engine.handlePlayerProjectiles();
  assert.equal(removed, 1);
  assert.deepEqual(engine.enemyProjectiles, [wall]);
  assert.equal(field.storedShots, 1);
  assert.ok(field.terminalEvent.damage > collapseDamage);
  assert.ok(field.terminalEvent.radius > collapseRadius);
});

test('supply level waits for one altar shot, applies the choice, then activates its authored encounter', () => {
  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  engine.level = 3;
  engine.spawnLevel();
  assert.equal(engine.enemies.length, 0);
  assert.equal(engine.supplyAltars.length, 3);
  const capacitor = engine.supplyAltars.find(altar => altar.id === 'capacitor');
  engine.playerProjectiles.push({ weaponId: 'basic_knife', supplyChoice: true, x: capacitor.x + 20, y: capacitor.y + 20,
    width: 6, height: 6, damage: 1, pierceLeft: 1, hitTimes: new Map() });
  engine.handlePlayerProjectiles();
  assert.ok(engine.enemies.length > 0);
  assert.equal(engine.supplyAltars.length, 0);
  assert.equal(engine.supplyAfterglowBonusMs, 60);
  assert.equal(engine.afterglowCapacityMs, 420);
  const remaining = engine.afterglow.remainingMs;
  engine.handlePlayerProjectiles();
  assert.equal(engine.supplyAfterglowBonusMs, 60);
  assert.equal(engine.afterglow.remainingMs, remaining);
});

test('held fire cannot auto-select a supply altar when entering the room', () => {
  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  engine.level = 3;
  engine.spawnLevel();
  const stats = engine.getActiveWeaponStats();
  engine.releaseAttack({ type: 'fire', startsCycle: true, endsCycle: true, pressed: false,
    attackToken: 'held', sequenceIndex: 0, damageScale: 1,
    release: { projectileCount: 1, chargeRatio: 0, finisherDamageScale: 0 } }, stats);
  const altar = engine.supplyAltars[0];
  for (const shot of engine.playerProjectiles) { shot.x = altar.x + 20; shot.y = altar.y + 20; }
  engine.handlePlayerProjectiles();
  assert.equal(engine.supplyAltars.length, 3);
  engine.fireClockMs += stats.cooldownMs;
  engine.tryShoot();
  const fresh = engine.playerProjectiles.find(shot => shot.supplyChoice === true);
  fresh.x = altar.x + 20;
  fresh.y = altar.y + 20;
  engine.handlePlayerProjectiles();
  assert.equal(engine.supplyAltars.length, 0);
  assert.ok(engine.enemies.length > 0);
});

test('supply altars block the legacy clear condition until a real choice is made', () => {
  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  engine.level = 3;
  engine.spawnLevel();
  engine.advanceLevelIfClear(1600);
  assert.equal(engine.level, 3);
  assert.equal(engine.supplyAltars.length, 3);
});

for (const weaponId of WEAPON_ORDER) {
  test(`a fresh attack with ${weaponId} can select a supply altar after holding fire across the entrance`, () => {
    const { engine } = makeQuickEngine();
    engine.state = 'playing';
    equip(engine, weaponId);
    engine.player.x = 180;
    engine.player.y = 244;
    const step = () => { engine.update(1000 / 60); engine.input.endFrame(); };
    engine.input.setVirtualButton('Space', true);
    step();
    engine.level = 3;
    engine.spawnLevel();
    for (let frame = 0; frame < 150; frame++) step();
    assert.equal(engine.supplyAltars.length, 3);
    engine.input.setVirtualButton('Space', false);
    for (let frame = 0; frame < 90; frame++) step();
    assert.equal(engine.supplyAltars.length, 3, 'the release of the old attack cannot choose a reward');
    for (let frame = 0; frame < 390 && engine.supplyAltars.length; frame++) {
      if (frame % 65 === 0) engine.input.setVirtualButton('Space', true);
      if (frame % 65 === 22) engine.input.setVirtualButton('Space', false);
      step();
    }
    assert.equal(engine.supplyAltars.length, 0);
    assert.ok(engine.enemies.length > 0);
  });
}

test('later non-boss encounters use two real waves with a safe afterglow breather', () => {
  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  engine.level = 6;
  engine.spawnLevel();
  const firstWave = engine.enemies.length;
  assert.ok(firstWave > 0);
  assert.equal(engine.pendingEnemyWaves.length, 1);
  const total = firstWave + engine.pendingEnemyWaves[0].length;
  engine.enemies = [];
  const before = engine.afterglow.remainingMs;
  engine.advanceLevelIfClear(0);
  assert.equal(engine.level, 6);
  assert.equal(engine.enemies.length, 0);
  assert.ok(engine.afterglow.remainingMs >= before);
  engine.advanceLevelIfClear(700);
  assert.ok(engine.enemies.length > 0);
  assert.equal(engine.pendingEnemyWaves.length, 0);
  assert.equal(firstWave + engine.enemies.length, total);
  assert.equal(engine.level, 6);
});
