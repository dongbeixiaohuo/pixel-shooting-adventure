import test from 'node:test';
import assert from 'node:assert/strict';

import { buildEncounter, createEnemy, getThemeForLevel } from '../js/game/encounter-system.js';

test('theme changes every ten levels in a stable order', () => {
  assert.equal(getThemeForLevel(1).name, '绿焰森林');
  assert.equal(getThemeForLevel(10).name, '绿焰森林');
  assert.equal(getThemeForLevel(11).name, '白昼沙漠');
  assert.equal(getThemeForLevel(21).name, '回声海');
});

test('normal levels generate enemies without a boss', () => {
  const encounter = buildEncounter({ level: 4, mode: 'normal' });

  assert.equal(encounter.theme.name, '绿焰森林');
  assert.equal(encounter.theme.protocol, '生命协议');
  assert.equal(encounter.boss, null);
  assert.ok(encounter.enemies.length >= 5);
  assert.equal(encounter.recipeId, 'sniper_intro');
  assert.ok(encounter.enemies.some((enemy) => enemy.type === 'sniper'));
  assert.ok(encounter.message.includes('第 4 关'));
});

test('the fifth level generates the greenwood mid boss', () => {
  const encounter = buildEncounter({ level: 5, mode: 'normal' });

  assert.ok(encounter.boss);
  assert.equal(encounter.boss.rank, 'boss');
  assert.equal(encounter.boss.name, '藤冠猎手');
  assert.equal(encounter.boss.archetype, 'rhythm_gatekeeper');
  assert.equal(encounter.recipeId, 'rhythm_gatekeeper');
  assert.ok(encounter.enemies.length >= 4);
  assert.ok(encounter.message.includes('出现'));
});

test('the tenth level generates the greenwood chapter boss', () => {
  const encounter = buildEncounter({ level: 10, mode: 'normal' });

  assert.ok(encounter.boss);
  assert.equal(encounter.boss.name, '翠核母树 伊芙拉');
  assert.equal(encounter.boss.archetype, 'forest_guardian_trial');
});

test('priority lanes combine support and shield enemies before time warpers', () => {
  const encounter = buildEncounter({ level: 8, mode: 'normal' });
  const types = new Set(encounter.enemies.map((enemy) => enemy.type));

  assert.equal(encounter.recipeId, 'priority_lanes');
  assert.ok(types.has('support'));
  assert.ok(types.has('shield_guard'));
});

test('time pollution intro combines time warpers with speed pressure', () => {
  const encounter = buildEncounter({ level: 9, mode: 'normal' });
  const types = new Set(encounter.enemies.map((enemy) => enemy.type));

  assert.equal(encounter.recipeId, 'time_pollution_intro');
  assert.ok(types.has('time_warper'));
  assert.ok(types.has('speedster'));
});

test('survival encounters scale enemy count faster than normal mode', () => {
  const normal = buildEncounter({ level: 6, mode: 'normal' });
  const survival = buildEncounter({ level: 6, mode: 'survival' });

  assert.ok(survival.enemies.length > normal.enemies.length);
});

test('enemy factory scales health by level while preserving role metadata', () => {
  const low = createEnemy('charger', { level: 1, index: 0, theme: getThemeForLevel(1) });
  const high = createEnemy('charger', { level: 10, index: 0, theme: getThemeForLevel(10) });

  assert.equal(low.type, 'charger');
  assert.equal(low.rank, 'basic');
  assert.ok(high.maxHealth > low.maxHealth);
  assert.equal(high.health, high.maxHealth);
});

test('enemy factory preserves migrated ability metadata', () => {
  const shieldGuard = createEnemy('shield_guard', { level: 8, index: 0, theme: getThemeForLevel(8) });
  const splitter = createEnemy('splitter', { level: 10, index: 0, theme: getThemeForLevel(10) });
  const timeWarper = createEnemy('time_warper', { level: 12, index: 0, theme: getThemeForLevel(12) });

  assert.deepEqual(shieldGuard.abilities, ['shield']);
  assert.equal(shieldGuard.shieldActive, true);
  assert.ok(shieldGuard.shieldDamageReduction > 0);
  assert.equal(splitter.splitChildren, 2);
  assert.deepEqual(timeWarper.abilities, ['time_warp']);
});
