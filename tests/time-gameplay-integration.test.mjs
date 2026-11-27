import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

function makeFrozenProjectileEngine() {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  engine.enemies = [];
  engine.firstUpgradeGuideShown = true;
  engine.nextLevelDelayMs = 10000;
  engine.boss = null;
  engine.enemyProjectiles = [];
  engine.playerProjectiles = [{
    owner: 'player', x: 20, y: 20, width: 4, height: 4,
    vx: 100, vy: 0, damage: 1, lifeMs: 10000, ageMs: 0, pierceLeft: 1,
  }];
  return engine;
}

test('stillness relic releases its charged blast through the real engine update loop', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  const enemy = engine.enemies[0];
  engine.enemies = [enemy];
  engine.boss = null;
  engine.enemyProjectiles = [];
  enemy.health = enemy.maxHealth = 43;
  enemy.x = engine.player.x + 30;
  enemy.y = engine.player.y;
  engine.timeRelicIds = ['stillness_charge'];
  for (let index = 0; index < 6; index += 1) engine.update(200);
  assert.equal(enemy.health, 43);
  engine.input.setVirtualMovement(1, 0);
  engine.update(20);
  assert.equal(engine.enemies.length, 0);
  assert.equal(engine.timeRelicState.stillnessChargeMs, 0);
});

test('dodge capacitor applies recovery once for a newly observed perfect dodge', () => {
  const engine = makeFrozenProjectileEngine();
  engine.timeRelicIds = ['dodge_capacitor'];
  engine.afterglow.remainingMs = 0;
  engine.skillReadyAt = engine.worldTimeMs + 5000;
  engine.perfectDodges = 1;
  engine.input.setVirtualMovement(1, 0);
  engine.update(20);
  assert.equal(engine.skillReadyAt, 4100);
  assert.ok(engine.afterglow.remainingMs >= 120);
  const readyAt = engine.skillReadyAt;
  engine.update(20);
  assert.equal(engine.skillReadyAt, readyAt);
});

test('afterglow cell modifiers apply to the real engine recharge rule', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  engine.timeRelicIds = ['afterglow_cell'];
  engine.afterglow.remainingMs = 0;
  engine.input.setVirtualMovement(1, 0);
  engine.update(100);
  const afterglow = engine.getSnapshot().afterglow;
  assert.equal(afterglow.capacityMs, 600);
  const snapshot = engine.getSnapshot();
  assert.ok(Math.abs(afterglow.remainingMs - snapshot.time.worldDeltaMs * 0.35 * 1.75) < 1e-9);
});

test('boss clear offers a real three-choice relic draft and selection closes the reward gate', () => {
  const { engine, ui } = makeQuickEngine({ random: () => 0.5 });
  engine.start('normal');
  engine.level = 5;
  engine.firstUpgradeGuideShown = true;
  engine.spawnLevel();
  engine.enemies = [];
  engine.defeatBoss();
  engine.advanceLevelIfClear(0);
  assert.equal(engine.timeRelicChoiceOpen, true);
  assert.equal(engine.timeRelicDraft.length, 3);
  assert.equal(ui.last.showTimeRelicChoice[0], true);
  const selected = engine.timeRelicDraft[0];
  assert.equal(engine.chooseTimeRelic(selected), true);
  assert.deepEqual(engine.timeRelicIds, [selected]);
  assert.equal(engine.timeRelicChoiceOpen, false);
  assert.equal(engine.chooseTimeRelic(selected), false);
});

test('short run earns an early relic before its first ordinary upgrade choice', () => {
  const { engine, ui } = makeQuickEngine({ random: () => 0.5 });
  engine.start('quick');
  engine.skipTutorial();
  engine.enemies = [];
  engine.boss = null;
  engine.quickRun.pack = 99;
  engine.advanceLevelIfClear(0);
  assert.equal(engine.timeRelicChoiceOpen, true);
  assert.equal(engine.chooseTimeRelic(engine.timeRelicDraft[0]), true);
  assert.equal(engine.quickRun.awaitingChoice, true);
  assert.equal(ui.last.showQuickChoice[0], true);
});

test('permanent resonance changes real projectile damage and speed but stays out of quick challenges', () => {
  const baseline = makeQuickEngine({ random: () => 0.5 }).engine;
  baseline.start('normal');
  baseline.tryShoot();
  const plain = baseline.playerProjectiles[0];

  const resonant = makeQuickEngine({ random: () => 0.5 }).engine;
  resonant.start('normal');
  resonant.profile.resonance.basic_knife = 10;
  resonant.tryShoot();
  const empowered = resonant.playerProjectiles[0];
  assert.ok(Math.abs(empowered.damage - plain.damage * 1.15) < 1e-9);
  assert.ok(Math.abs(Math.hypot(empowered.vx, empowered.vy) / Math.hypot(plain.vx, plain.vy) - 1.05) < 1e-9);
  resonant.useWeaponSkill();
  assert.equal(resonant.skillReadyAt, 6500 * 0.925);

  const quick = makeQuickEngine({ random: () => 0.5 }).engine;
  quick.start('quick');
  quick.profile.resonance.basic_knife = 10;
  quick.tryShoot();
  assert.equal(quick.playerProjectiles[0].damage, plain.damage);
});

test('pressure cycle multiplier reaches projectiles created by the real attack path', () => {
  const baseline = makeQuickEngine({ random: () => 0.5 }).engine;
  baseline.start('normal');
  baseline.tryShoot();

  const heated = makeQuickEngine({ random: () => 0.5 }).engine;
  heated.start('normal');
  heated.timeRelicIds = ['pressure_cycle'];
  heated.timeRelicState.attackHeatMs = 1200;
  heated.tryShoot();
  assert.ok(Math.abs(heated.playerProjectiles[0].damage - baseline.playerProjectiles[0].damage * 1.35) < 1e-9);
});

test('real engine freezes player projectiles when the shared afterglow budget is exhausted', () => {
  const engine = makeFrozenProjectileEngine();
  engine.update(100);
  assert.equal(engine.playerProjectiles[0].x, 30);
  assert.equal(engine.getSnapshot().afterglow.remainingMs, 260);

  engine.update(300);
  assert.equal(engine.playerProjectiles[0].x, 56);
  assert.equal(engine.getSnapshot().afterglow.remainingMs, 0);

  engine.update(100);
  assert.equal(engine.playerProjectiles[0].x, 56);
  assert.equal(engine.playerProjectiles[0].lifeMs, 9640);
});
