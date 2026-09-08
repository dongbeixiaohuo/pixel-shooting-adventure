import { GameEngine } from '/js/game/game-engine.js';
import { UIController } from '/js/game/ui-controller.js';

// Seed only a result, not a completed real battle. The adapter and saves below
// stay in memory: no player's archive or actual public leaderboard is touched.
const markup = await fetch('/').then((response) => response.text());
const page = new DOMParser().parseFromString(markup, 'text/html');
document.body.replaceChildren(page.querySelector('#gameShell'));
const ui = new UIController();
const saved = new Map();
const attempts = [];
const engine = new GameEngine(ui.refs.gameCanvas, ui, {
  storage: { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
  audio: {},
  leaderboardClient: {
    startRun: async () => ({ runId: 'isolated-consent', challengeId: 'isolated-week' }),
    submit: async (entry) => {
      attempts.push(entry);
      if (attempts.length === 1) throw new Error('Synthetic lost response');
      return { entry, entries: [entry] };
    }
  }
});
ui.bind({
  start: (mode, name) => engine.start(mode, name),
  restart: () => engine.restart(), quit: () => engine.quit(), resume: () => engine.resume(),
  confirmLeaderboardSubmission: (choice) => engine.confirmLeaderboardSubmission(choice),
  retryLeaderboardSubmission: (id) => engine.retryLeaderboardSubmission(id),
  retryLocalResultSave: () => engine.retryLocalResultSave()
});
const notices = [ui.refs.gameOverMenu.querySelector('.panel'), ui.refs.lastResultPanel].map((panel, index) => {
  const node = document.createElement('p');
  node.id = index ? 'fixtureMenuReadback' : 'fixtureReadback';
  node.className = 'daily-note';
  panel.append(node);
  return node;
});
const updateHud = ui.updateHud.bind(ui);
ui.updateHud = (snapshot) => {
  updateHud(snapshot);
  const localName = engine.leaderboardResult?.entry.name ?? '无当前结果';
  const same = attempts.length > 1 ? String(JSON.stringify(attempts[0]) === JSON.stringify(attempts[1])) : '尚未重试';
  const text = `隔离合成结算，非实战通关、不写真实存档或公网。模拟提交次数 ${attempts.length}；本机代号 ${localName}；首次确认模拟回执丢失；重试负载相同 ${same}。`;
  for (const node of notices) if (node.textContent !== text) node.textContent = text;
};
engine.start('normal', '本机验收猎手');
await engine.pendingLeaderboardRun;
engine.score = 120;
engine.recordRunResult();
engine.state = 'gameover';
ui.showGameOver(true, '隔离样例 · 分数 120', '主动上传验收');
engine.startLoop();
