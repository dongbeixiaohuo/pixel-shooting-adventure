import test from 'node:test';
import assert from 'node:assert/strict';

import { GameEngine } from '../js/game/game-engine.js';

test('first spawned level announces anchor zero or local time freeze', () => {
  const engine = makeEngine();

  engine.start('normal');

  assert.equal(engine.level, 1);
  assert.match(engine.message, /锚点零号|时间冻结/);
});

test('snapshot exposes chapter and latest memory fields', () => {
  const engine = makeEngine();

  engine.start('normal');
  const snapshot = engine.getSnapshot();

  assert.equal(snapshot.chapter.id, 'life');
  assert.equal(snapshot.chapter.name, '第一章：绿焰森林');
  assert.equal(snapshot.latestMemory, null);
});

test('collecting an advanced gem records latest memory and narrates soul fragment pickup', () => {
  const engine = makeEngine();

  engine.start('normal');
  engine.gemsOnMap = [];
  engine.dropGem(engine.player.x, engine.player.y, 'advanced');
  engine.handleGemCollection();

  const snapshot = engine.getSnapshot();
  assert.equal(engine.gems.advanced, 1);
  assert.ok(snapshot.latestMemory);
  assert.equal(snapshot.latestMemory.level, 1);
  assert.equal(snapshot.latestMemory.fragment, engine.memoryFragments.at(-1).fragment);
  assert.match(engine.message, /魂质碎片/);
});

test('level 5 boss defeat uses narrative death line instead of the old generic text', () => {
  const engine = makeEngine();

  engine.start('normal');
  engine.level = 5;
  engine.spawnLevel();
  assert.ok(engine.boss);

  engine.defeatBoss();

  assert.match(engine.message, /藤冠猎手：藤冠断裂/);
  assert.doesNotMatch(engine.message, /Boss 击破/);
});

function makeEngine() {
  ensureFakeWindow();
  return new GameEngine(makeFakeCanvas(), makeFakeUi());
}

function ensureFakeWindow() {
  globalThis.window ??= {
    addEventListener() {},
    removeEventListener() {}
  };
}

function makeFakeCanvas() {
  return {
    width: 800,
    height: 600,
    getContext: () => ({
      imageSmoothingEnabled: false
    })
  };
}

function makeFakeUi() {
  return {
    showMenu() {},
    showGameOver() {},
    showPause() {},
    showUpgrade() {},
    showDiagnostics() {},
    updateHud() {},
    updateDiagnostics() {},
    updateUpgradeOptions() {}
  };
}
