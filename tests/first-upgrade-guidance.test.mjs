import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { createUiControllerFixture } from './helpers/ui-controller-fixture.mjs';

function clearOpening(engine) {
  // Exercise the real earned drops before the first-clear guarantee.
  for (const enemy of engine.enemies) engine.defeatEnemy(enemy);
  engine.enemies = [];
  engine.enemyProjectiles.push({ damage: 999, x: engine.player.x, y: engine.player.y });
  engine.advanceLevelIfClear(2000);
}

test('the first long-mode upgrade is a safe intermission before the next enemies spawn', () => {
  const { engine, ui } = makeQuickEngine();
  engine.start('normal');
  clearOpening(engine);
  assert.equal(engine.level, 1);
  assert.equal(engine.firstUpgradeGuideOpen, true);
  assert.equal(engine.upgradeOpen, true);
  assert.equal(engine.areGameplayControlsEnabled(), false);
  assert.equal(engine.enemies.length, 0);
  assert.equal(engine.enemyProjectiles.length, 0);
  assert.equal(engine.hostileAttackDirector.budget.reserved, 0);
  assert.equal(engine.upgradeDraftCharges, 1);
  assert.deepEqual(engine.getUpgradeDraftState().options, ['speed', 'bulletSize']);
  assert.equal(engine.getUpgradeDraftState().firstGuide, true);
  assert.equal(ui.last.updateUpgradeOptions[2], null, 'forge, catalysts and mastery wait until after this guide');
  assert.ok(engine.gems.normal >= 3, 'either first choice must actually be affordable');
  assert.equal(engine.gemsOnMap.filter((gem) => gem.type === 'normal').length, 0);
  assert.ok(engine.gemsOnMap.some((gem) => gem.type === 'weapon'), 'other pickups remain on the map');
});

test('a first clear with no drops or combo still affords growth, without duplicating its guarantee', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  engine.enemies = [];
  engine.gemsOnMap = [];
  engine.advanceLevelIfClear(0);
  assert.equal(engine.gems.normal, 3);
  engine.advanceLevelIfClear(10000);
  assert.equal(engine.gems.normal, 3);
  engine.closeUpgrade();
  assert.equal(engine.gems.normal, 3);
  engine.start('normal');
  engine.gems.normal = 10;
  engine.enemies = [];
  engine.gemsOnMap = [];
  engine.advanceLevelIfClear(0);
  assert.equal(engine.gems.normal, 10, 'do not add a second gift when enough crystals were already collected');
});

test('choosing growth costs the existing currency once, then continuing starts exactly one next wave', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  clearOpening(engine);
  const normal = engine.gems.normal;
  engine.performUpgrade('bulletSize');
  assert.equal(engine.progression.bladeSizeMultiplier, 1.2);
  assert.equal(engine.gems.normal, normal - 2);
  assert.equal(engine.upgradeDraftCharges, 0);
  assert.equal(engine.firstUpgradeGuideOpen, true, 'allow time to read the actual growth feedback');
  engine.performUpgrade('bulletSize');
  assert.equal(engine.progression.bladeSizeMultiplier, 1.2);
  engine.input.setVirtualButton('Space', true);
  engine.closeUpgrade();
  assert.equal(engine.firstUpgradeGuideOpen, false);
  assert.equal(engine.level, 2);
  assert.equal(engine.enemies.length, 8);
  assert.equal(engine.upgradeDraftCharges, 0);
  assert.equal(engine.input.wantsShoot(), false);
  engine.closeUpgrade();
  assert.equal(engine.level, 2);
});

test('the guide can be skipped, later drafts remain manual, and survival also gets its first safe choice', () => {
  const { engine } = makeQuickEngine();
  engine.start('survival');
  clearOpening(engine);
  assert.equal(engine.firstUpgradeGuideOpen, true);
  engine.closeUpgrade();
  assert.equal(engine.level, 2);
  assert.equal(engine.upgradeDraftCharges, 1, 'skipping does not spend the opportunity');
  assert.equal(engine.getUpgradeDraftState().firstGuide, false);
  engine.enemies = [];
  engine.advanceLevelIfClear(3000);
  assert.equal(engine.level, 3);
  assert.equal(engine.upgradeOpen, false);
  assert.equal(engine.upgradeDraftCharges, 2);
  assert.match(engine.message, /按 U/);
  engine.start('quick');
  assert.equal(engine.firstUpgradeGuideOpen, false);
  engine.skipTutorial();
  assert.equal(engine.upgradeOpen, false);
});

test('waiting in the first upgrade never advances combat, and Escape continues without held fire', (t) => {
  const oldRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  t.after(() => { globalThis.requestAnimationFrame = oldRaf; });
  const { engine } = makeQuickEngine();
  engine.renderer.render = () => {};
  engine.start('normal');
  clearOpening(engine);
  const world = engine.worldTimeMs;
  engine.frame(100);
  engine.frame(61000);
  assert.equal(engine.worldTimeMs, world);
  assert.equal(engine.player.health, 100);
  assert.equal(engine.level, 1);
  engine.input.setVirtualButton('Escape', true);
  engine.frame(61050);
  assert.equal(engine.firstUpgradeGuideOpen, false);
  assert.equal(engine.upgradeOpen, false);
  assert.equal(engine.paused, false);
  assert.equal(engine.level, 2);
});

test('the introductory panel labels concrete growth and offers a visible continue action', () => {
  const { engine } = makeQuickEngine();
  const ui = createUiControllerFixture();
  ui.refs = {
    upgradeWallet: { innerHTML: '' }, upgradeOptions: { innerHTML: '' },
    upgradeDraftStatus: { textContent: '' }, firstUpgradeContinueBtn: { hidden: true, textContent: '' }
  };
  ui.updateUpgradeOptions({ normal: 6 }, engine.progression, null, {
    charges: 1, options: ['speed', 'bulletSize'], firstGuide: true
  });
  assert.match(ui.refs.upgradeOptions.innerHTML, /移动更快/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /投射刃更宽/);
  assert.match(ui.refs.upgradeDraftStatus.textContent, /安全|暂停/);
  assert.equal(ui.refs.firstUpgradeContinueBtn.hidden, false);
  assert.match(ui.refs.firstUpgradeContinueBtn.textContent, /稍后|暂不/);
  ui.updateUpgradeOptions({ normal: 4 }, engine.progression, null, {
    charges: 0, options: ['speed', 'bulletSize'], firstGuide: true
  });
  assert.match(ui.refs.firstUpgradeContinueBtn.textContent, /继续/);
  ui.updateUpgradeOptions({ normal: 4 }, engine.progression, null, {
    charges: 1, options: ['speed', 'bulletSize', 'health'], firstGuide: false
  });
  assert.equal(ui.refs.firstUpgradeContinueBtn.hidden, true);
});

test('a last projectile kill while frozen opens the first guide without another movement', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  engine.enemies = [engine.enemies[0]];
  const enemy = engine.enemies[0];
  Object.assign(enemy, { x: 300, y: 300, health: 1 });
  engine.tryShoot();
  Object.assign(engine.playerProjectiles[0], { x: enemy.x, y: enemy.y, vx: 0, vy: 0 });
  engine.time.pendingActionTimeMs = 0;
  engine.update(16);
  assert.equal(engine.worldTimeMs, 0);
  assert.equal(engine.enemies.length, 0);
  assert.equal(engine.firstUpgradeGuideOpen, true);
});

test('quitting a guide or restarting cannot accidentally spawn the old pending wave', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  clearOpening(engine);
  engine.quit();
  engine.closeUpgrade();
  assert.equal(engine.state, 'menu');
  assert.equal(engine.enemies.length, 0);
  engine.start('normal');
  clearOpening(engine);
  engine.restart();
  engine.closeUpgrade();
  assert.equal(engine.level, 1);
  assert.equal(engine.enemies.length, 6);
  assert.equal(engine.firstUpgradeGuideOpen, false);
});
