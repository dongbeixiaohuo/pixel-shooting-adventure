import test from 'node:test';
import assert from 'node:assert/strict';

import { CHARACTER_ANIMATION_SPECS } from '../js/game/character-animation-data.js';
import { buildEncounter, createEnemy, getThemeForLevel } from '../js/game/encounter-system.js';
import { ENEMY_TYPES } from '../js/game/world-data.js';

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
  assert.equal(encounter.boss.visualId, 'rhythm_gatekeeper');
  assert.equal(encounter.recipeId, 'rhythm_gatekeeper');
  assert.ok(encounter.enemies.length >= 4);
  assert.ok(encounter.message.includes('出现'));
  assert.equal(encounter.boss.facingX, -1);
  assert.deepEqual(encounter.boss.visual, {
    state: 'idle',
    elapsedMs: 0,
    lockMs: 0,
    facingX: -1,
    lastX: encounter.boss.x,
    lastY: encounter.boss.y
  });
});

test('the tenth level generates the greenwood chapter boss', () => {
  const encounter = buildEncounter({ level: 10, mode: 'normal' });

  assert.ok(encounter.boss);
  assert.equal(encounter.boss.name, '翠核母树 伊芙拉');
  assert.equal(encounter.boss.archetype, 'forest_guardian_trial');
  assert.equal(encounter.boss.visualId, 'forest_guardian');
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
  assert.equal(low.facingX, -1);
  assert.deepEqual(low.visual, {
    state: 'idle',
    elapsedMs: 0,
    lockMs: 0,
    facingX: -1,
    lastX: low.x,
    lastY: low.y
  });
});

test('role-specific visual sizes do not change enemy collision boxes', () => {
  for (const [typeId, base] of Object.entries(ENEMY_TYPES)) {
    const enemy = createEnemy(typeId, { level: 12, index: 0, theme: getThemeForLevel(12) });
    const visual = CHARACTER_ANIMATION_SPECS[`enemy:${typeId}`];

    assert.equal(enemy.width, base.size, `${typeId} width`);
    assert.equal(enemy.height, base.size, `${typeId} height`);
    assert.ok(visual.drawWidth >= 48, `${typeId} visual width`);
    assert.ok(visual.drawWidth > enemy.width, `${typeId} visual/collision separation`);
  }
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

test('levels 16 through 55 use authored encounter recipes instead of one fallback cycle', () => {
  const encounters = Array.from({ length: 40 }, (_, index) => buildEncounter({
    level: index + 16,
    mode: 'normal'
  }));
  const recipeIds = new Set(encounters.map((encounter) => encounter.recipeId));

  assert.ok(encounters.every((encounter) => encounter.recipeId !== 'late_cycle'));
  assert.ok(encounters.every((encounter) => typeof encounter.environmentRule === 'string'));
  assert.ok(recipeIds.size >= 16, `expected at least 16 authored late-game recipes, received ${recipeIds.size}`);
  assert.equal(encounters.find((encounter) => encounter.boss?.timeRule === 'heat_debt').recipeId, 'heat_debt_trial');
  assert.equal(encounters.at(-1).recipeId, 'null_regent_trial');
});

test('late chapter environment rules change enemy combat properties', () => {
  const solar = buildEncounter({ level: 18, mode: 'normal' });
  const gravity = buildEncounter({ level: 38, mode: 'normal' });

  assert.equal(solar.environmentRule, 'heat_lanes');
  assert.equal(gravity.environmentRule, 'gravity_lanes');
  assert.ok(solar.enemies.every((enemy) => enemy.encounterRule === 'heat_lanes'));
  assert.ok(gravity.enemies.every((enemy) => enemy.encounterRule === 'gravity_lanes'));
  assert.notEqual(solar.enemies[0].fireCooldownMs, gravity.enemies[0].fireCooldownMs);
});
