import { GameEngine } from '/js/game/game-engine.js';
import { UIController } from '/js/game/ui-controller.js';
import { readHudLayout } from '/tests/helpers/hud-layout-readback.mjs';

const markup = await fetch('/').then(response => response.text());
const page = new DOMParser().parseFromString(markup, 'text/html');
document.body.replaceChildren(page.querySelector('#gameShell'));
const ui = new UIController();
const engine = new GameEngine(ui.refs.gameCanvas, ui, {
  storage: { getItem: () => null, setItem() {} }, audio: {}, leaderboardClient: null
});
ui.bind({ restart: () => engine.restart(), resume: () => engine.resume(), quit: () => engine.quit(),
  openUpgrade: () => engine.openUpgrade(), closeUpgrade: () => engine.closeUpgrade(),
  openArmory: () => engine.openArmory(), closeArmory: () => engine.closeArmory(),
  toggleCinematic: () => engine.toggleCinematic(), skipTutorial: () => engine.skipTutorial() });
const params = new URL(location.href).searchParams;
const mode = ['normal', 'survival', 'quick'].includes(params.get('mode')) ? params.get('mode') : 'normal';
engine.start(mode, '布局验收');
if (params.get('cinematic') === '1') engine.toggleCinematic();
engine.startLoop();
const status = document.createElement('output');
status.id = 'fixtureLayoutResult';
status.style.cssText = 'position:fixed;bottom:0;left:0;z-index:100;width:100%;max-height:36px;overflow:auto;background:#071018;color:white;font:12px sans-serif;pointer-events:none';
document.body.append(status);
const check = () => {
  const report = readHudLayout();
  status.dataset.result = report.issues.length ? 'fail' : 'pass';
  status.textContent = `${report.issues.length ? 'FAIL' : 'PASS'} · 隔离布局样例，不写存档或公网 · ${JSON.stringify(report)}`;
};
requestAnimationFrame(() => requestAnimationFrame(check));
addEventListener('resize', () => requestAnimationFrame(check));
