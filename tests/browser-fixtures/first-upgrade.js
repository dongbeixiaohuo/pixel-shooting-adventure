import { GameEngine } from '/js/game/game-engine.js';
import { UIController } from '/js/game/ui-controller.js';

// Import the actual markup; do not ship a second hand-maintained version of the panel.
const markup = await fetch('/').then((response) => response.text());
const page = new DOMParser().parseFromString(markup, 'text/html');
document.body.replaceChildren(page.querySelector('#gameShell'));
const ui = new UIController();
const saved = new Map();
const engine = new GameEngine(ui.refs.gameCanvas, ui, {
  storage: { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
  audio: {}, leaderboardClient: null
});
const readback = document.createElement('p');
readback.id = 'fixtureReadback';
readback.setAttribute('role', 'status');
ui.refs.upgradePanel.querySelector('.panel').append(readback);
function render() {
  const snapshot = engine.getSnapshot();
  engine.renderer.render(snapshot);
  ui.updateHud(snapshot);
  readback.textContent = `隔离测试样例，非实战通关：等级 ${engine.level}，场上敌人 ${engine.enemies.length}，强化机会 ${engine.upgradeDraftCharges}，刃幅 ${engine.progression.bladeSizeMultiplier}。`;
  document.title = `首次强化样例 · 等级 ${engine.level} · 刃幅 ${engine.progression.bladeSizeMultiplier}`;
}
const close = () => { engine.closeUpgrade(); render(); };
ui.modalDismiss.upgradePanel = close;
ui.refs.closeUpgradeBtn.addEventListener('click', close);
ui.refs.firstUpgradeContinueBtn.addEventListener('click', close);
ui.refs.upgradeOptions.addEventListener('click', (event) => {
  const button = event.target.closest('[data-upgrade]');
  if (button && !button.disabled) { engine.performUpgrade(button.dataset.upgrade); render(); }
});
engine.start('normal');
// Seed only the clear transition. Browser checks validate real UI/engine behavior,
// not whether a person can beat the opening battle; no local or public scores are written.
for (const enemy of engine.enemies) engine.defeatEnemy(enemy);
engine.enemies = [];
engine.advanceLevelIfClear(0);
render();
