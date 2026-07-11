import test from 'node:test';
import assert from 'node:assert/strict';

import { createFinisherProjectile, createProjectiles } from '../js/core/weapon-system.js';
import { resolvePlayerProjectileHits } from '../js/game/combat-system.js';
import { GameEngine } from '../js/game/game-engine.js';
import { WeaponEffectSystem } from '../js/game/weapon-effect-system.js';
import { WeaponTriggerSystem } from '../js/game/weapon-trigger-system.js';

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
