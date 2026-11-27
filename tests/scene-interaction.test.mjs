import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectiles } from '../js/core/weapon-system.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

function prepareLevel(level) {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  engine.level = level;
  engine.firstUpgradeGuideShown = true;
  engine.spawnLevel();
  return engine;
}

test('a pre-boss time anchor is shot once to erase nearby hostile bullets and restore afterglow', () => {
  const engine = prepareLevel(4);
  const anchor = engine.sceneAnchor;
  assert.equal(anchor.active, true);
  assert.equal(engine.getSnapshot().sceneAnchor, anchor);
  engine.afterglow.remainingMs = 0;
  engine.enemyProjectiles = [
    { x: anchor.x, y: anchor.y, width: 8, height: 8, damage: 8 },
    { x: 760, y: 560, width: 8, height: 8, damage: 8 }
  ];
  const [shot] = createProjectiles({ weaponId: 'basic_knife', level: 1,
    origin: { x: anchor.x, y: anchor.y }, direction: { x: 1, y: 0 } });
  engine.playerProjectiles = [shot];
  engine.handlePlayerProjectiles();
  assert.equal(anchor.active, false);
  assert.equal(engine.enemyProjectiles.length, 1);
  assert.equal(engine.enemyProjectiles[0].x, 760);
  assert.equal(engine.afterglow.remainingMs, 180);
  assert.match(engine.message, /静滞锚点/);
  const remaining = engine.enemyProjectiles.length;
  engine.handlePlayerProjectiles();
  assert.equal(engine.enemyProjectiles.length, remaining, 'a spent anchor cannot be farmed');
});

test('chapter bosses have a distinct recovery beat before the next ecosystem', () => {
  const engine = prepareLevel(5);
  engine.enemies = [];
  engine.boss = null;
  engine.pendingTimeRelicReward = false;
  engine.player.health = 50;
  engine.advanceLevelIfClear(0);
  assert.equal(engine.player.health, 62);
  assert.equal(engine.nextLevelDelayMs, 2400);
  assert.match(engine.message, /收束/);
  engine.advanceLevelIfClear(0);
  assert.equal(engine.player.health, 62, 'recovery is granted once at the clear boundary');
  engine.advanceLevelIfClear(2400);
  assert.equal(engine.level, 6);
  assert.ok(engine.enemies.length > 0, 'the next five-level ecosystem has started');
});
