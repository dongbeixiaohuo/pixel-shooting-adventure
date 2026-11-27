import { GameEngine } from '/js/game/game-engine.js';
import { UIController } from '/js/game/ui-controller.js';
import { copyDailyChallengeLink } from '/js/game/daily-challenge.js';

// Only a local UI fixture: run real combat with synthetic input, never persist data.
const markup = await fetch('/').then((response) => response.text());
const page = new DOMParser().parseFromString(markup, 'text/html');
document.body.replaceChildren(page.querySelector('#gameShell'));
const ui = new UIController();
const engine = new GameEngine(ui.refs.gameCanvas, ui, { storage: { getItem: () => null, setItem() {} }, audio: {}, leaderboardClient: null });
const challenge = { day: '2026-09-06', ruleVersion: 'daily-v2' };
const baseAddress = new URL('/', location.href).href;
ui.bind({
  start: (mode, name) => engine.start(mode, name),
  startDaily: (name) => engine.start('quick', name, { dailyChallenge: challenge }),
  shareDaily: () => copyDailyChallengeLink(engine.quickRun?.challenge ?? challenge, baseAddress),
  restart: () => engine.restart(), quit: () => engine.quit(), resume: () => engine.resume(),
  skipTutorial: () => engine.skipTutorial(), replayTutorial: () => engine.start('quick', undefined, { tutorial: true }),
  chooseQuickUpgrade: (id) => engine.chooseQuickUpgrade(id)
});
ui.updateDailyChallenge({ status: 'ready', fromLink: true, challenge });
const notice = document.createElement('p');
notice.id = 'fixtureReadback';
notice.textContent = '隔离验收：真实引擎由合成操作通关，非真人试玩；不保存任何成绩。';
notice.className = 'daily-note';
ui.refs.gameOverMenu.querySelector('.panel').append(notice);
engine.start('quick', '合成验收', { dailyChallenge: challenge });
for (let frame = 0; engine.state === 'playing' && frame < 3000; frame += 1) {
  if (engine.quickRun.awaitingChoice) engine.chooseQuickUpgrade(['power', 'pierce', 'vitality'][engine.quickRun.stage - 1]);
  engine.input.setVirtualButton('Space', true);
  engine.input.setVirtualMovement(Math.cos(frame / 45), Math.sin(frame / 45));
  engine.update(50);
  engine.input.endFrame();
}
engine.input.cancelAll();
engine.startLoop();
