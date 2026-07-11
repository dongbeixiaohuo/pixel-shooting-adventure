import test from 'node:test';
import assert from 'node:assert/strict';

import { GameEngine } from '../js/game/game-engine.js';
import { WeaponEffectSystem } from '../js/game/weapon-effect-system.js';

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
