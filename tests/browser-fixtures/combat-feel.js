import { GameEngine } from '/js/game/game-engine.js';
import { UIController } from '/js/game/ui-controller.js';
import { MobileControls } from '/js/game/mobile-controls.js';
import { createEnemy } from '/js/game/encounter-system.js';
import { WEAPONS, WEAPON_ORDER } from '/js/core/weapon-system.js';

const attackInstructions = {
  basic_knife: '按住空格连掷。刃还在空中时松开再点按，可召回飞刃。',
  combat_knife: '近身按空格扫斩，可切碎敌弹。连续两次斩中同一目标会追加镜像斩。',
  pierce_lance: '按空格短暂起手，随后直线贯穿，枪痕末端爆裂。',
  orbit_blade: '按空格投出轮刃，轮刃会飞回。让去程和回程都切过同一目标，触发回声切割。',
  scatter_fang: '按住空格扇形散射，贴近可让更多碎齿命中同一目标。',
  pulse_rifle: '按空格触发三连发。同一轮三发命中同一个目标时，触发十字脉冲。',
  void_repeater: '按住空格高速连射，连续三次命中同一目标会撕开裂隙。',
  thunder_bow: '长按空格蓄力，松开射箭。蓄力越久箭数越多，满蓄后继续按住会自动释放。',
  chrono_cannon: '长按空格蓄力，松开开炮。蓄力达到第二档可触发回响，满蓄后继续按住会自动释放。',
  singularity_lotus: '按空格放出旋行花瓣，花瓣随后聚合成奇点。',
  starfall_staff: '按空格挥杖，短暂起手后在标记附近依次落下陨星。',
  prism_beam: '按住空格连续刻轨。前两次记录瞄准轨迹，第三次同步射出三道光束。',
  rune_codex: '按空格短暂起手，在附近目标处布下持续伤害法阵。',
  spirit_bell: '按空格唤出环绕灵体，灵体会自动瞄准附近敌人开火。',
  corrosive_hex: '按空格抛出咒瓶，命中后持续腐蚀并提高目标受到的后续伤害。'
};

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
const weaponSelect = document.getElementById('feelWeapon');
const weaponShortcuts = document.querySelectorAll('[data-weapon]');
for (const id of WEAPON_ORDER) weaponSelect.add(new Option(WEAPONS[id].name, id));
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
  engine.player.weaponId = weaponId;
  engine.unlockedWeapons = [weaponId];
  engine.weaponLevels[weaponId] = 1;
  engine.boss = null;
  engine.enemies = Array.from({ length: 5 }, (_, index) => {
    const enemy = createEnemy('thorn_hound', { level: 1, index, theme: engine.getTheme() });
    // One close target is inside the starter melee arc; the back row leaves room for ranged effects.
    const close = !counterPractice && index === 0;
    const rowIndex = counterPractice ? index : index - 1;
    const x = close ? engine.player.x + engine.player.width + 46 - enemy.width / 2 : 355 + rowIndex * 60;
    const y = close ? engine.player.y + (engine.player.height - enemy.height) / 2 : 270 + (rowIndex % 2) * 28;
    Object.assign(enemy, { x, y,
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
    : `${WEAPONS[weaponId].name} Lv.1 · ${attackInstructions[weaponId]} 靶子暂不攻击。`;
  engine.setMessage(counterPractice ? '看到「反击就绪」后开火；停下可保留窗口。' : '选择武器或点「重置靶场」重新放置靶子。', 60000);
  weaponSelect.value = weaponId;
  for (const button of weaponShortcuts) button.setAttribute('aria-pressed', String(button.dataset.weapon === weaponId));
  engine.ui.focusGameplay();
}

function startQuick() {
  arena = false;
  startBase();
  status.textContent = '正常生命、初始投射刃，3 波 + Boss；完成教学后的新配方。升级时选择强化，再回到战斗。';
  weaponSelect.value = '';
  for (const button of weaponShortcuts) button.setAttribute('aria-pressed', 'false');
}

weaponSelect.addEventListener('change', () => startArena(weaponSelect.value));
document.getElementById('feelReset').addEventListener('click', () => startArena(selected));
for (const button of weaponShortcuts) button.addEventListener('click', () => startArena(button.dataset.weapon));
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
