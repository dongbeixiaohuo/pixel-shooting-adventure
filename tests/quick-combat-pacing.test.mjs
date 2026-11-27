import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuickRun, buildQuickEncounter, getQuickStageProgress, QUICK_WAVES } from '../js/game/quick-run-system.js';

const pacing = { combatPacing: true };
const challenge = { ruleVersion: 'daily-v2', day: '2026-09-06' };
const player = { x: 96, y: 290, width: 24, height: 24 };
const layout = (enemies) => enemies.map(({ x, y, width, height, health, maxHealth, damage, attackProfileId,
  attackInitialDelayMs, quickFodder }) => ({ x, y, width, height, health, maxHealth, damage, attackProfileId,
  attackInitialDelayMs, quickFodder }));

test('combat pacing is an explicit, copied ordinary-run option and cannot change a daily run', () => {
  const options = { combatPacing: true };
  const run = createQuickRun(null, options);
  options.combatPacing = false;
  assert.equal(run.combatPacing, true);
  assert.equal(createQuickRun().combatPacing, false);
  assert.equal(createQuickRun(null, { combatPacing: 'true' }).combatPacing, false);
  assert.equal(createQuickRun(challenge, pacing).combatPacing, false);
});

test('ordinary combat packs combine small fragile groups with one or two unchanged threats', () => {
  for (let stage = 1; stage <= 3; stage += 1) {
    for (let pack = 0; pack < 4; pack += 1) {
      const enemies = buildQuickEncounter(stage, pack, player, null, pacing).enemies;
      const original = buildQuickEncounter(stage, 0, player).enemies[0];
      assert.equal(enemies.length, [4, 6, 7, 8][pack]);
      const fodder = enemies.filter((enemy) => enemy.quickFodder);
      const threats = enemies.filter((enemy) => !enemy.quickFodder);
      assert.ok(fodder.length >= 3 && fodder.length <= 7);
      assert.ok(threats.length >= 1 && threats.length <= 2);
      for (const enemy of enemies) {
        assert.equal(enemy.health, enemy.maxHealth);
        assert.equal(enemy.attackProfileId, QUICK_WAVES[stage - 1].profileId);
        assert.equal(enemy.damage, original.damage);
        assert.equal(enemy.familyAbilityEnabled, false);
        if (stage === 3) assert.equal(enemy.behaviorType, 'hazard');
      }
      for (const enemy of fodder) {
        assert.ok(enemy.health <= original.health * 0.4);
        assert.ok(enemy.width < original.width && enemy.height < original.height);
      }
      for (const enemy of threats) assert.equal(enemy.health, original.health);
    }
  }
});

test('formations fit the arena, do not overlap, and stay 250 pixels from edge and central players', () => {
  for (let x = 0; x <= 776; x += 97) {
    for (let y = 28; y <= 548; y += 65) {
      for (let stage = 1; stage <= 3; stage += 1) {
        for (let pack = 0; pack < 4; pack += 1) {
          const currentPlayer = { ...player, x, y };
          const enemies = buildQuickEncounter(stage, pack, currentPlayer, null, pacing).enemies;
          for (const [index, enemy] of enemies.entries()) {
            assert.ok(enemy.x >= 0 && enemy.x + enemy.width <= 800);
            assert.ok(enemy.y >= 28 && enemy.y + enemy.height <= 572);
            assert.ok(Math.hypot(enemy.x + enemy.width / 2 - x - 12,
              enemy.y + enemy.height / 2 - y - 12) >= 250);
            for (const other of enemies.slice(index + 1)) {
              assert.ok(enemy.x + enemy.width <= other.x || other.x + other.width <= enemy.x
                || enemy.y + enemy.height <= other.y || other.y + other.height <= enemy.y);
            }
          }
          assert.deepEqual(layout(enemies), layout(buildQuickEncounter(stage, pack, currentPlayer, null, pacing).enemies));
        }
      }
    }
  }
});

test('default and daily recipes keep their counts and daily seeded enemy state ignores options', () => {
  for (let stage = 1; stage <= 3; stage += 1) {
    for (let pack = 0; pack < 4; pack += 1) {
      const expected = QUICK_WAVES[stage - 1].packs[pack];
      assert.equal(buildQuickEncounter(stage, pack, player).enemies.length, expected);
      const daily = buildQuickEncounter(stage, pack, player, challenge);
      assert.equal(daily.enemies.length, expected);
      assert.deepEqual(buildQuickEncounter(stage, pack, player, challenge, pacing).enemies, daily.enemies);
      assert.ok(daily.enemies.every((enemy) => !enemy.quickFodder));
    }
  }
  const boss = buildQuickEncounter(4, 0, player, null, pacing);
  assert.equal(boss.enemies.length, 0);
  assert.equal(boss.boss.health, 350);
  assert.equal(boss.boss.attackProfileId, 'quick_boss');
});

test('group progress keeps four packs and adds a short sequence beside the existing counter hint', () => {
  const run = createQuickRun(null, pacing);
  for (let stage = 1; stage <= 3; stage += 1) {
    run.stage = stage;
    run.pack = 3;
    const progress = getQuickStageProgress(run);
    assert.equal(progress.totalPacks, 4);
    assert.equal(progress.pack, 4);
    assert.match(progress.hint, /清场→威胁→收尾/);
    assert.ok(progress.hint.includes(QUICK_WAVES[stage - 1].hint));
  }
  assert.equal(getQuickStageProgress({ stage: 2, pack: 0, combatPacing: true, challenge }).hint, QUICK_WAVES[1].hint);
  assert.equal(getQuickStageProgress(createQuickRun()).hint, QUICK_WAVES[0].hint);
});
