import test from 'node:test';
import assert from 'node:assert/strict';

import { applyPlayerDamage, resolvePlayerProjectileHits } from '../js/game/combat-system.js';
import { addGems, collectGems, createGemDrop, getEnemyGemDrops } from '../js/game/resource-system.js';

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

test('enemy gem drop policy is deterministic when random is injected', () => {
  const eliteDrops = getEnemyGemDrops({ rank: 'elite', type: 'sniper' }, () => 0.2);
  assert.deepEqual(eliteDrops, ['ultimate']);

  const hazardDrops = getEnemyGemDrops({ rank: 'hazard', type: 'hazard' }, () => 0.1);
  assert.deepEqual(hazardDrops, ['advanced', 'shield']);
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
