import { GameEngine } from '/js/game/game-engine.js';
import { UIController } from '/js/game/ui-controller.js';
import { MobileControls } from '/js/game/mobile-controls.js';
import { createEnemy } from '/js/game/encounter-system.js';

// The fixture borrows markup, not main.js: no leaderboard/metrics client or persistent storage.
const page = new DOMParser().parseFromString(await (await fetch('/')).text(), 'text/html');
document.body.append(document.importNode(page.getElementById('gameShell'), true));
const values = new Map();
const ui = new UIController();
const engine = new GameEngine(document.getElementById('gameCanvas'), ui, {
  storage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) },
  leaderboardClient: null
});
engine.mobileControls = new MobileControls(document.getElementById('mobileControls'), engine.input, {
  getState: () => engine.getMobileControlState(), onCancel: () => engine.cancelAttack()
});
const status = document.getElementById('feelStatus');
let selected = 'scatter_fang';
let arena = false;

ui.bind({
  start: mode => mode === 'quick' ? startQuick() : startArena(selected),
  resume: () => engine.resume(), restart: () => arena ? startArena(selected) : startQuick(),
  quit: () => engine.quit(), skipTutorial: () => engine.skipTutorial(),
  chooseQuickUpgrade: id => engine.chooseQuickUpgrade(id),
  openUpgrade: () => engine.openUpgrade(), closeUpgrade: () => engine.closeUpgrade(),
  openArmory: () => engine.openArmory(), closeArmory: () => engine.closeArmory(),
  upgrade: id => engine.performUpgrade(id), dismissLootReveal: () => engine.dismissLootReveal(),
  activateAudio: () => engine.activateAudio(), setMusicEnabled: value => engine.setMusicEnabled(value),
  setVisualSetting: (key, value) => engine.setVisualSetting(key, value),
  setOneHandEnabled: value => engine.setOneHandEnabled(value)
});

function startBase() {
  engine.quickProgress.tutorialComplete = true;
  engine.start('quick', '隔离试玩');
  engine.firstUpgradeGuideShown = true;
  engine.player.x = 210; engine.player.y = 270;
  // Level 1 stats, no god mode and no bonus damage.
}

function startArena(weaponId, counterPractice = false) {
  selected = weaponId;
  arena = true;
  startBase();
  engine.quickRun = null; // Fixture arena has no campaign transitions or quick rewards.
  engine.activeWeaponId = weaponId;
  engine.unlockedWeapons = [weaponId];
  engine.weaponLevels[weaponId] = 1;
  engine.boss = null;
  engine.enemies = Array.from({ length: 5 }, (_, index) => {
    const enemy = createEnemy('thorn_hound', { level: 1, index, theme: engine.getTheme() });
    Object.assign(enemy, { x: 355 + index * 60, y: 270 + (index % 2) * 28,
      health: counterPractice ? 100 : 30, maxHealth: counterPractice ? 100 : 30, speed: counterPractice ? enemy.speed : 0,
      attackProfileId: 'quick_dodge', attackInitialDelayMs: counterPractice ? 800 + index * 700 : 60000,
      familyAbilityEnabled: false });
    return enemy;
  });
  if (counterPractice) {
    // Only one live attacker; the others are targets for the earned counterattack.
    for (const enemy of engine.enemies.slice(1)) { enemy.speed = 0; enemy.attackInitialDelayMs = 60000; }
  }
  status.textContent = counterPractice
    ? '反击练习：让开冲刺路线，擦身闪避触发「反击就绪」，再按空格；没有预先赠送反击增伤。'
    : '武器 Lv.1、普通生命；靶场敌人暂不攻击。清空后可再次点武器按钮重置。';
  engine.setMessage(counterPractice ? '看到「反击就绪」后开火；停下可保留窗口。' : '比较命中、击杀、音色的差异；按武器按钮重新放置靶子。', 60000);
  for (const button of document.querySelectorAll('[data-weapon]')) button.setAttribute('aria-pressed', String(button.dataset.weapon === weaponId));
  engine.ui.focusGameplay();
}

function startQuick() {
  arena = false;
  startBase();
  status.textContent = '正常生命、初始投射刃，3 波 + Boss；完成教学后的新配方。升级时选择强化，再回到战斗。';
  for (const button of document.querySelectorAll('[data-weapon]')) button.setAttribute('aria-pressed', 'false');
}

for (const button of document.querySelectorAll('[data-weapon]')) button.addEventListener('click', () => startArena(button.dataset.weapon));
document.getElementById('feelCounter').addEventListener('click', () => startArena('pierce_lance', true));
document.getElementById('feelCounterDemo').addEventListener('click', () => {
  startArena('pierce_lance');
  engine.player.counterWindowMs = 900;
  status.textContent = '仅此演示预置反击窗口：按空格观察金色反击与音效。正常游戏需靠擦身闪避获得。';
  engine.setMessage('演示预置窗口 · 按空格释放反击', 60000);
});
document.getElementById('feelQuick').addEventListener('click', startQuick);
// Suppress level transitions only in the isolated arena; normal short runs use the real method.
const advanceLevel = engine.advanceLevelIfClear.bind(engine);
engine.advanceLevelIfClear = delta => { if (!arena) advanceLevel(delta); };
document.addEventListener('visibilitychange', () => engine.setPageVisible(!document.hidden));
ui.showMenu(false);
ui.showGameOver(false);
engine.startLoop();
window.combatFeelPreview = engine;
