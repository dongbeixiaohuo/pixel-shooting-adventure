import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  applyUpgrade,
  createPlayerProgression,
  createUpgradeDraft,
  getUpgradeQuote
} from '../js/core/progression.js';
import {
  applyWeaponGemPickup,
  getWeaponStats,
  WEAPON_ORDER,
  WEAPONS
} from '../js/core/weapon-system.js';
import { createBoss, createEnemy, getThemeForLevel } from '../js/game/encounter-system.js';
import { GameEngine } from '../js/game/game-engine.js';
import { UIController } from '../js/game/ui-controller.js';

test('upgrade quote exposes held cost shortfall source and escalating cap', () => {
  const progression = createPlayerProgression();
  const gems = { normal: 1, ultimate: 0, advanced: 0, shield: 0 };

  const quote = getUpgradeQuote(progression, gems, 'bulletSize');

  assert.equal(quote.held, 1);
  assert.equal(quote.cost, 2);
  assert.equal(quote.missing, 1);
  assert.equal(quote.affordable, false);
  assert.match(quote.sourceHint, /敌人|连击/);
  assert.ok(quote.currentValue);
  assert.ok(quote.nextValue);

  gems.normal = 20;
  assert.equal(applyUpgrade(progression, gems, 'bulletSize').applied, true);
  assert.equal(applyUpgrade(progression, gems, 'bulletSize').applied, true);
  assert.equal(applyUpgrade(progression, gems, 'bulletSize').applied, true);
  const remaining = gems.normal;
  const capped = applyUpgrade(progression, gems, 'bulletSize');

  assert.equal(progression.bulletSizeLevel, 4);
  assert.equal(capped.applied, false);
  assert.equal(capped.reason, 'max-level');
  assert.equal(gems.normal, remaining);
});

test('blade width upgrades increase damage and cleave instead of only visuals', () => {
  const progression = createPlayerProgression();
  const gems = { normal: 20, ultimate: 0, advanced: 0, shield: 0 };
  applyUpgrade(progression, gems, 'bulletSize');
  applyUpgrade(progression, gems, 'bulletSize');
  applyUpgrade(progression, gems, 'bulletSize');

  const engine = Object.create(GameEngine.prototype);
  engine.progression = progression;
  const projectile = { width: 10, height: 10, radius: 10, damage: 20, pierceLeft: 1 };

  engine.applyPlayerProjectileUpgrades(projectile);

  assert.equal(projectile.width, 18);
  assert.equal(projectile.height, 18);
  assert.equal(projectile.damage, 27);
  assert.equal(projectile.pierceLeft, 3);
});

test('weapon gems unlock or convert without secretly changing weapon levels', () => {
  const loadout = {
    activeWeaponId: 'basic_knife',
    unlockedWeapons: ['basic_knife'],
    weaponLevels: { basic_knife: 3, combat_knife: 2 }
  };

  const duplicate = applyWeaponGemPickup(loadout, 'basic_knife');
  assert.equal(duplicate.mode, 'convert');
  assert.deepEqual(duplicate.reward, { ultimate: 1 });
  assert.equal(loadout.weaponLevels.basic_knife, 3);

  const switched = applyWeaponGemPickup(loadout, 'combat_knife');
  assert.equal(switched.mode, 'unlock');
  assert.equal(loadout.activeWeaponId, 'combat_knife');
  assert.equal(loadout.weaponLevels.combat_knife, 2);
});

test('each weapon declares an authored growth curve that preserves its combat role', () => {
  for (const weaponId of WEAPON_ORDER) {
    assert.equal(WEAPONS[weaponId].levelCurve?.length, 5, `${weaponId} needs five authored levels`);
  }

  const blade = getWeaponStats('combat_knife', 5);
  const cannon = getWeaponStats('chrono_cannon', 5);
  const beam = getWeaponStats('prism_beam', 5);
  const codex = getWeaponStats('rune_codex', 5);

  assert.ok(blade.pierce >= 3);
  assert.ok(blade.projectileSize >= 10);
  assert.equal(cannon.projectileCount, 1);
  assert.ok(cannon.blastRadius > WEAPONS.chrono_cannon.blastRadius);
  assert.ok(beam.beamThickness > WEAPONS.prism_beam.beamThickness);
  assert.ok(codex.zoneRadius > WEAPONS.rune_codex.zoneRadius);
});

test('max level weapon can evolve after its catalyst arrives later', () => {
  const engine = makeForgeEngine({ level: 5, catalysts: [] });

  assert.equal(engine.getWeaponUpgradeState().evolutionState, 'locked');
  engine.catalysts.push('speed_core');
  const ready = engine.getWeaponUpgradeState();
  assert.equal(ready.evolutionState, 'ready');
  assert.equal(ready.catalyst.owned, true);

  engine.performUpgrade('weapon:silver_tempest');

  assert.equal(engine.weaponEvolutions.combat_knife.id, 'silver_tempest');
  assert.equal(engine.gems.ultimate, 0, 'late evolution should not charge the level-up cost twice');
});

test('forge UI does not pretend an evolution route is selectable before its catalyst exists', () => {
  const engine = makeForgeEngine({ level: 4, catalysts: [] });
  engine.gems.ultimate = 2;
  const ui = Object.create(UIController.prototype);
  ui.refs = {
    upgradeWallet: { innerHTML: '' },
    upgradeDraftStatus: { textContent: '' },
    upgradeOptions: { innerHTML: '' }
  };

  ui.updateUpgradeOptions(
    engine.gems,
    engine.progression,
    engine.getWeaponUpgradeState(),
    { charges: 0, options: [] }
  );

  assert.match(ui.refs.upgradeOptions.innerHTML, /data-upgrade="weapon"/);
  assert.doesNotMatch(ui.refs.upgradeOptions.innerHTML, /data-upgrade="weapon:silver_tempest"/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /等待|未获得/);
});

test('regular upgrades use one limited three-choice draft per cleared level', () => {
  const progression = createPlayerProgression();
  const firstDraft = createUpgradeDraft(2, progression);
  assert.equal(firstDraft.length, 3);
  assert.equal(new Set(firstDraft).size, 3);
  assert.equal(firstDraft.includes('weapon'), false);

  const engine = makeForgeEngine({ level: 1, catalysts: [] });
  engine.gems.normal = 20;
  engine.grantUpgradeDraft(2);

  assert.equal(engine.upgradeDraftCharges, 1);
  assert.equal(engine.upgradeDraft.length, 3);
  const chosen = engine.upgradeDraft.find((id) => id === 'speed' || id === 'bulletSize');
  assert.ok(chosen);
  engine.performUpgrade(chosen);

  assert.equal(engine.upgradeDraftCharges, 0);
  const levelAfterChoice = engine.progression[`${chosen}Level`];
  engine.performUpgrade(chosen);
  assert.equal(engine.progression[`${chosen}Level`], levelAfterChoice, 'a second regular choice must wait for another clear');
});

test('clearing a level grants an upgrade draft without opening the menu', () => {
  const engine = makeClearTransitionEngine();
  let opened = 0;
  engine.openUpgrade = () => {
    opened += 1;
  };

  engine.advanceLevelIfClear(1);

  assert.equal(engine.upgradeDraftCharges, 1);
  assert.equal(opened, 0);
  assert.match(engine.message, /按 U/);
});

test('upgrade readiness marks the HUD and exposes forge availability', () => {
  const ui = Object.create(UIController.prototype);
  ui.refs = {
    openUpgradeBtn: { dataset: {} },
    upgradeReadyCount: { textContent: '', hidden: true }
  };

  ui.updateUpgradeReadiness({ draftCharges: 2, forgeReady: true });

  assert.equal(ui.refs.openUpgradeBtn.dataset.ready, 'both');
  assert.equal(ui.refs.upgradeReadyCount.textContent, '2');
  assert.equal(ui.refs.upgradeReadyCount.hidden, false);
});

test('upgrade entry contains a persistent readiness badge', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

  assert.match(html, /id="upgradeReadyCount"/);
});

test('failed upgrade feedback states required held and missing materials', () => {
  const engine = makeForgeEngine({ level: 1, catalysts: [] });
  engine.gems.normal = 1;
  engine.grantUpgradeDraft(2);
  let feedback = '';
  engine.setMessage = (message) => {
    feedback = message;
  };

  engine.performUpgrade('bulletSize');

  assert.match(feedback, /需要 2/);
  assert.match(feedback, /当前 1/);
  assert.match(feedback, /还差 1/);
});

test('upgrade UI shows wallet ratios disabled states acquisition hints and DPS', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="upgradeWallet"/);
  assert.match(html, /id="upgradeDraftStatus"/);

  const engine = makeForgeEngine({ level: 2, catalysts: [] });
  const ui = Object.create(UIController.prototype);
  ui.refs = {
    upgradeWallet: { innerHTML: '' },
    upgradeDraftStatus: { textContent: '' },
    upgradeOptions: { innerHTML: '' }
  };

  ui.updateUpgradeOptions(
    { normal: 1, ultimate: 0, advanced: 0, shield: 0, relic: 0 },
    engine.progression,
    engine.getWeaponUpgradeState(),
    { charges: 1, options: ['speed', 'bulletSize', 'health'] }
  );

  assert.match(ui.refs.upgradeWallet.innerHTML, /1\s*\/\s*2/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /还差 1/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /disabled/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /理论输出/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /敌人|连击|Boss/);
  assert.match(ui.refs.upgradeDraftStatus.textContent, /1/);
});

test('upgrade UI colors ready resources green and blocked conditions red', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.match(css, /\.upgrade-wallet span\[data-ready="true"\] strong\s*\{[^}]*color:\s*var\(--green\)/);
  assert.match(css, /\.upgrade-wallet span\[data-ready="false"\] strong\s*\{[^}]*color:\s*var\(--red\)/);
  assert.match(css, /\.upgrade-option\[data-material-ready="true"\] \.cost b\s*\{[^}]*color:\s*var\(--green\)/);
  assert.match(css, /\.upgrade-option\[data-affordable="false"\] \.cost strong\s*\{[^}]*color:\s*var\(--red\)/);
  assert.match(css, /\.weapon-action-status\[data-ready="true"\]\s*\{[^}]*color:\s*#bfffdc/);
  assert.match(css, /\.weapon-action-status\[data-ready="false"\]\s*\{[^}]*color:\s*var\(--red\)/);

  const engine = makeForgeEngine({ level: 2, catalysts: [] });
  engine.gems.normal = 8;
  const ui = Object.create(UIController.prototype);
  ui.refs = {
    upgradeWallet: { innerHTML: '' },
    upgradeDraftStatus: { textContent: '' },
    upgradeOptions: { innerHTML: '' }
  };

  ui.updateUpgradeOptions(
    engine.gems,
    engine.progression,
    engine.getWeaponUpgradeState(),
    { charges: 1, options: ['speed'] }
  );

  assert.match(ui.refs.upgradeOptions.innerHTML, /data-material-ready="true" data-affordable="true"/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /材料充足/);

  ui.updateUpgradeOptions(
    engine.gems,
    engine.progression,
    engine.getWeaponUpgradeState(),
    { charges: 0, options: ['speed'] }
  );

  assert.match(ui.refs.upgradeOptions.innerHTML, /data-material-ready="true" data-affordable="false"/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /等待清关机会/);
});

test('affordable weapon upgrade presents an explicit forge call to action', () => {
  const engine = makeForgeEngine({ level: 2, catalysts: [] });
  engine.gems.ultimate = 8;
  const ui = Object.create(UIController.prototype);
  ui.refs = {
    upgradeWallet: { innerHTML: '' },
    upgradeDraftStatus: { textContent: '' },
    upgradeOptions: { innerHTML: '' }
  };

  ui.updateUpgradeOptions(
    engine.gems,
    engine.progression,
    engine.getWeaponUpgradeState(),
    { charges: 0, options: [] }
  );

  assert.match(ui.refs.upgradeOptions.innerHTML, /可锻造/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /立即锻造 Lv\.2 → Lv\.3/);
});

test('owned catalyst does not mark a level four weapon ready without forge currency', () => {
  const engine = makeForgeEngine({ level: 4, catalysts: ['speed_core'] });
  const weapon = engine.getWeaponUpgradeState();

  assert.equal(weapon.evolutionState, 'ready');
  assert.equal(engine.getUpgradeReadiness(weapon).forgeReady, false);

  const ui = Object.create(UIController.prototype);
  ui.refs = {
    upgradeWallet: { innerHTML: '' },
    upgradeDraftStatus: { textContent: '' },
    upgradeOptions: { innerHTML: '' }
  };
  ui.updateUpgradeOptions(engine.gems, engine.progression, weapon, { charges: 0, options: [] });

  assert.doesNotMatch(ui.refs.upgradeOptions.innerHTML, /data-ready="true"/);
  assert.match(ui.refs.upgradeOptions.innerHTML, /进化材料不足/);
});

test('forge success and denied purchases emit distinct audio events', () => {
  const events = [];
  const engine = makeForgeEngine({ level: 1, catalysts: [] });
  engine.audio = {
    playForge: () => events.push('forge'),
    playDenied: () => events.push('denied')
  };

  engine.performUpgrade('weapon');
  engine.gems.ultimate = 2;
  engine.performUpgrade('weapon');

  assert.deepEqual(events, ['denied', 'forge']);
});

test('regular upgrade success emits its progression audio event', () => {
  const events = [];
  const engine = makeForgeEngine({ level: 1, catalysts: [] });
  engine.audio = { playUpgrade: () => events.push('upgrade') };
  engine.gems.normal = 10;
  engine.grantUpgradeDraft(2);
  const choice = engine.upgradeDraft.find((id) => ['speed', 'bulletSize'].includes(id));

  engine.performUpgrade(choice);

  assert.deepEqual(events, ['upgrade']);
});

test('upgrade cards explain that a clear reward is missing when materials are already sufficient', () => {
  const engine = makeForgeEngine({ level: 1, catalysts: [] });
  const ui = Object.create(UIController.prototype);
  ui.refs = {
    upgradeWallet: { innerHTML: '' },
    upgradeDraftStatus: { textContent: '' },
    upgradeOptions: { innerHTML: '' }
  };

  ui.updateUpgradeOptions(
    { normal: 20, ultimate: 20, advanced: 20, shield: 20, relic: 0 },
    engine.progression,
    engine.getWeaponUpgradeState(),
    { charges: 0, options: ['speed', 'bulletSize', 'health'] }
  );

  assert.match(ui.refs.upgradeOptions.innerHTML, /等待清关/);
});

test('enemy durability stays inside late-game readability budgets', () => {
  const theme = getThemeForLevel(55);
  const tank = createEnemy('tank', {
    level: 55,
    index: 0,
    theme,
    encounterRule: 'null_pressure'
  });
  const boss = createBoss({ level: 55, theme });

  assert.ok(tank.maxHealth <= 330, `late tank health ${tank.maxHealth} exceeds the target`);
  assert.ok(boss.maxHealth <= 2800, `late boss health ${boss.maxHealth} exceeds the target`);

  const blade = getWeaponStats('combat_knife', 5);
  const idealDps = blade.damage * blade.projectileCount * 1000 / blade.cooldownMs;
  assert.ok(tank.maxHealth / idealDps <= 3, 'a mastered-role tank should not take several seconds of perfect hits');
});

function makeForgeEngine({ level, catalysts }) {
  const engine = Object.create(GameEngine.prototype);
  engine.level = 1;
  engine.activeWeaponId = 'combat_knife';
  engine.weaponLevels = { combat_knife: level };
  engine.weaponEvolutions = {};
  engine.weaponMasteries = {};
  engine.catalysts = [...catalysts];
  engine.progression = createPlayerProgression();
  engine.progression.weaponLevel = level;
  engine.player = {
    maxHealth: 100,
    health: 100,
    speed: 200,
    shieldCharges: 0
  };
  engine.gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
  engine.upgradeDraft = [];
  engine.upgradeDraftCharges = 0;
  engine.ui = { updateUpgradeOptions() {}, setUpgradeFeedback() {} };
  engine.setMessage = () => {};
  engine.messagePriorityMs = 0;
  return engine;
}

function makeClearTransitionEngine() {
  const engine = Object.create(GameEngine.prototype);
  Object.assign(engine, {
    level: 1,
    mode: 'normal',
    enemies: [],
    boss: null,
    nextLevelDelayMs: -1,
    upgradeDraftCharges: 0,
    upgradeDraft: [],
    progression: createPlayerProgression(),
    audio: { playUpgradeReady() {} },
    message: ''
  });
  engine.spawnLevel = () => {};
  engine.refreshUpgradeOptions = () => {};
  engine.setMessage = (message) => {
    engine.message = message;
  };
  return engine;
}
