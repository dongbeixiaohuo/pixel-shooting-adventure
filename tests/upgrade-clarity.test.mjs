import test from 'node:test';
import assert from 'node:assert/strict';
import { getUpgradeQuote } from '../js/core/progression.js';
import { regularUpgradePresentation, renderUpgradeContent, weaponActionState } from '../js/game/upgrade-view.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { createUiControllerFixture } from './helpers/ui-controller-fixture.mjs';

function scenario() {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  Object.assign(engine.gems, { normal: 12, ultimate: 2, advanced: 2 });
  engine.grantUpgradeDraft(3);
  const ui = createUiControllerFixture();
  ui.refs = {
    upgradeOptions: { innerHTML: '' }, upgradeFeedback: { textContent: '', dataset: {} },
    upgradeDraftStatus: { textContent: '' }, upgradeScroll: { scrollTop: 0 }
  };
  engine.ui = ui;
  engine.refreshUpgradeOptions();
  return { engine, ui };
}

function evolve(engine) {
  engine.weaponLevels[engine.activeWeaponId] = 5;
  const state = engine.getWeaponUpgradeState();
  if (!engine.catalysts.includes(state.catalyst.id)) engine.catalysts.push(state.catalyst.id);
  engine.performUpgrade(`weapon:${state.routes[0].id}`);
}

test('clear benefits are derived without mutating progression or currency', () => {
  const { engine } = scenario();
  const before = structuredClone(engine.progression);
  const money = structuredClone(engine.gems);
  const speed = regularUpgradePresentation(getUpgradeQuote(engine.progression, engine.gems, 'speed'), engine.progression);
  const blade = regularUpgradePresentation(getUpgradeQuote(engine.progression, engine.gems, 'bulletSize'), engine.progression);
  assert.equal(speed.benefit, '移动速度 +12%');
  assert.match(blade.benefit, /刃幅 \+20% · 伤害倍率 \+10%/);
  assert.deepEqual(engine.progression, before);
  assert.deepEqual(engine.gems, money);
});

test('character and weapon panels have independent labelled scopes and one visible pane', () => {
  const { ui } = scenario();
  let html = ui.refs.upgradeOptions.innerHTML;
  assert.match(html, /id="characterUpgradePane"[^>]*role="tabpanel"/);
  assert.match(html, /id="weaponUpgradePane"[^>]* hidden/);
  assert.match(html, /三选一 · 每次消耗 1 次清关机会/);
  assert.match(html, /花费 <b>2<\/b> 奥术晶核/);
  assert.doesNotMatch(html, /最低需求/);
  ui.selectUpgradeSection('weapon');
  html = ui.refs.upgradeOptions.innerHTML;
  assert.match(html, /id="characterUpgradePane"[^>]* hidden/);
  assert.doesNotMatch(html.match(/<section id="weaponUpgradePane"[^>]*>/)[0], / hidden/);
  assert.match(ui.refs.upgradeDraftStatus.textContent, /不占清关机会/);
});

test('zero opportunities show a next action instead of a wall of disabled choices', () => {
  const { engine, ui } = scenario();
  engine.upgradeDraftCharges = 0;
  engine.refreshUpgradeOptions();
  const characterPane = ui.refs.upgradeOptions.innerHTML.split('</section>')[0];
  assert.match(characterPane, /下一关|等待清关/);
  assert.doesNotMatch(characterPane, /data-upgrade=/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /data-upgrade="weapon"/);
});

test('forging spends only currency, preserves clear chances, and gives concrete feedback', () => {
  const { engine, ui } = scenario();
  const before = engine.upgradeDraftCharges;
  ui.selectUpgradeSection('weapon');
  ui.requestUpgrade('weapon', id => engine.performUpgrade(id));
  assert.equal(engine.gems.ultimate, 0);
  assert.equal(engine.weaponLevels[engine.activeWeaponId], 2);
  assert.equal(engine.upgradeDraftCharges, before);
  assert.match(ui.refs.upgradeFeedback.textContent, /已获得：.*单发伤害/);
  assert.equal(ui.upgradeSection, 'weapon');
});

test('mastery selection spends nothing, confirmation charges once, and final state drops forge prices', () => {
  const { engine, ui } = scenario();
  evolve(engine);
  ui.selectUpgradeSection('weapon');
  const calls = [];
  const buy = id => { calls.push(id); engine.performUpgrade(id); };
  ui.requestUpgrade('mastery:overdrive', buy);
  assert.equal(engine.gems.advanced, 2);
  assert.equal(engine.weaponMasteries[engine.activeWeaponId], undefined);
  assert.equal(calls.length, 0);
  assert.match(ui.refs.upgradeOptions.innerHTML, /确认锁定|再想想/);
  ui.confirmWeaponMastery(buy);
  ui.confirmWeaponMastery(buy);
  assert.deepEqual(calls, ['mastery:overdrive']);
  assert.equal(engine.gems.advanced, 0);
  assert.equal(engine.weaponMasteries[engine.activeWeaponId].id, 'overdrive');
  const weaponPane = ui.refs.upgradeOptions.innerHTML.split('id="weaponUpgradePane"')[1];
  assert.match(weaponPane, /武器已完全成长/);
  assert.doesNotMatch(weaponPane, /锻造准备中|奥术晶核|upgrade-price|data-upgrade=/);
});

test('changing section, closing or refreshing discards an unconfirmed mastery', () => {
  const { engine, ui } = scenario();
  evolve(engine);
  const calls = [];
  for (const reset of [() => ui.selectUpgradeSection('character'), () => ui.showUpgrade(false), () => engine.refreshUpgradeOptions()]) {
    ui.selectUpgradeSection('weapon');
    ui.requestUpgrade('mastery:overdrive', id => calls.push(id));
    assert.equal(ui.pendingMastery, 'overdrive');
    reset();
    ui.confirmWeaponMastery(id => calls.push(id));
    assert.equal(ui.pendingMastery, null);
  }
  assert.deepEqual(calls, []);
  assert.equal(engine.gems.advanced, 2);
});

test('mastery confirmation rechecks current material availability', () => {
  const { engine, ui } = scenario();
  evolve(engine);
  ui.requestUpgrade('mastery:overdrive', () => assert.fail('must only select'));
  engine.gems.advanced = 0;
  ui.confirmWeaponMastery(() => assert.fail('must not buy without materials'));
  assert.equal(engine.weaponMasteries[engine.activeWeaponId], undefined);
});

test('post-cap evolution is free and only mastery currency is shown at mastery selection', () => {
  const { engine } = scenario();
  engine.weaponLevels[engine.activeWeaponId] = 5;
  engine.catalysts = [];
  let weapon = engine.getWeaponUpgradeState();
  let html = renderUpgradeContent({ gems: engine.gems, progression: engine.progression, weapon, draft: { charges: 0, options: [] }, section: 'weapon' });
  assert.match(html, /不重复收取升级材料/);
  evolve(engine);
  weapon = engine.getWeaponUpgradeState();
  assert.equal(weaponActionState(engine.gems, weapon).ready, true);
  html = renderUpgradeContent({ gems: engine.gems, progression: engine.progression, weapon, draft: { charges: 0, options: [] }, section: 'weapon' });
  const weaponPane = html.split('id="weaponUpgradePane"')[1];
  assert.match(weaponPane, /魂质碎片/);
  assert.doesNotMatch(weaponPane, /奥术晶核|最低需求/);
});

test('dynamic weapon names remain escaped', () => {
  const { engine } = scenario();
  const weapon = engine.getWeaponUpgradeState();
  weapon.name = '<img src=x onerror=alert(1)>';
  const html = renderUpgradeContent({ gems: engine.gems, progression: engine.progression, weapon, draft: { charges: 0, options: [] }, section: 'weapon' });
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img src=x/);
});
