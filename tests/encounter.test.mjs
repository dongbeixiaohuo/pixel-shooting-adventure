import test from 'node:test';
import assert from 'node:assert/strict';

import { CHARACTER_ANIMATION_SPECS } from '../js/game/character-animation-data.js';
import { buildEncounter, createBoss, createEnemy, getThemeForLevel } from '../js/game/encounter-system.js';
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
  assert.equal(encounter.recipeId, 'thorn_court_stage_4');
  assert.equal(encounter.ecosystemId, 'thorn_court');
  assert.ok(encounter.enemies.some((enemy) => enemy.type === 'spore_chanter'));
  assert.ok(encounter.message.includes('第 4 关'));
});

test('the fifth level generates the greenwood mid boss', () => {
  const encounter = buildEncounter({ level: 5, mode: 'normal' });

  assert.ok(encounter.boss);
  assert.equal(encounter.boss.rank, 'boss');
  assert.equal(encounter.boss.name, '藤冠猎手');
  assert.equal(encounter.boss.archetype, 'rhythm_gatekeeper');
  assert.equal(encounter.boss.visualId, 'rhythm_gatekeeper');
  assert.equal(encounter.recipeId, 'thorn_court_boss');
  assert.equal(encounter.ecosystemId, 'thorn_court');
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

test('verdant core combines all three family forms before its boss', () => {
  const encounter = buildEncounter({ level: 8, mode: 'normal' });
  const types = new Set(encounter.enemies.map((enemy) => enemy.type));

  assert.equal(encounter.recipeId, 'verdant_core_stage_3');
  assert.deepEqual(types, new Set(['bark_colossus', 'rebirth_pod', 'sap_caretaker']));
});

test('boss rehearsal keeps the family roster and matching boss mechanic', () => {
  const encounter = buildEncounter({ level: 9, mode: 'normal' });

  assert.equal(encounter.recipeId, 'verdant_core_stage_4');
  assert.equal(encounter.environmentRule, 'life_afterimage');
  assert.ok(encounter.enemies.every((enemy) => enemy.familyMechanic === 'life_afterimage'));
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
  assert.equal(recipeIds.size, 40);
  assert.equal(encounters.find((encounter) => encounter.boss?.timeRule === 'heat_debt').recipeId, 'heat_ledger_boss');
  assert.equal(encounters.at(-1).recipeId, 'null_court_boss');
});

test('late chapter environment rules change enemy combat properties', () => {
  const solar = buildEncounter({ level: 18, mode: 'normal' });
  const gravity = buildEncounter({ level: 38, mode: 'normal' });

  assert.equal(solar.environmentRule, 'heat_debt');
  assert.equal(gravity.environmentRule, 'gravity_gate');
  assert.ok(solar.enemies.every((enemy) => enemy.encounterRule === 'heat_debt'));
  assert.ok(gravity.enemies.every((enemy) => enemy.encounterRule === 'gravity_gate'));
  assert.notEqual(solar.enemies[0].fireCooldownMs, gravity.enemies[0].fireCooldownMs);
});

test('encounter sources receive stable hostile attack integration state', () => {
  const theme = getThemeForLevel(1);
  const enemies = [0, 5, 6, 11].map((index) => createEnemy('thorn_hound', {
    level: 1,
    index,
    theme
  }));

  assert.deepEqual(enemies.map((enemy) => enemy.attackProfileId), [
    'thorn_hound',
    'thorn_hound',
    'thorn_hound',
    'thorn_hound'
  ]);
  assert.deepEqual(enemies.map((enemy) => enemy.attackInitialDelayMs), [0, 700, 0, 700]);
  assert.ok(enemies.every((enemy) => enemy.attackInitialDelayMs >= 0 && enemy.attackInitialDelayMs <= 700));
  assert.ok(enemies.every((enemy) => enemy.attackState === null));
  assert.ok(enemies.every((enemy) => Array.isArray(enemy.attackTelegraphs) && enemy.attackTelegraphs.length === 0));

  const boss = buildEncounter({ level: 5, mode: 'normal' }).boss;
  const otherBoss = createBoss({ level: 5, theme });
  assert.ok(boss.id);
  assert.ok(otherBoss.id);
  assert.notEqual(boss.id, otherBoss.id);
  assert.equal(boss.attackProfileId, 'rhythm_gatekeeper');
  assert.equal(boss.attackInitialDelayMs, 0);
  assert.equal(boss.attackState, null);
  assert.deepEqual(boss.attackTelegraphs, []);
});
