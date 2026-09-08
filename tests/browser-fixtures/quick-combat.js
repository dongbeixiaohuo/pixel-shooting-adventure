import { GameEngine } from '/js/game/game-engine.js';
import { UIController } from '/js/game/ui-controller.js';
import { updateProjectiles } from '/js/game/motion-system.js';

const page = new DOMParser().parseFromString(await (await fetch('/')).text(), 'text/html');
document.body.prepend(document.importNode(page.getElementById('gameShell'), true));
const values = new Map();
const ui = new UIController();
const engine = new GameEngine(document.getElementById('gameCanvas'), ui, {
  storage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
  audio: {}, leaderboardClient: null
});
const scenario = document.getElementById('scenario');

function step(deltaMs = 25) {
  const sources = engine.boss ? [engine.boss] : engine.enemies;
  engine.worldTimeMs += deltaMs;
  engine.hostileAttackDirector.update({ sources, player: engine.player, projectiles: engine.enemyProjectiles, deltaMs, worldTimeMs: engine.worldTimeMs });
  updateProjectiles(engine.enemyProjectiles, deltaMs, engine.player, {
    targets: sources, onExpire: (entity) => engine.hostileAttackDirector.onEntityRemoved(entity)
  });
  document.getElementById('fixtureReadback').textContent = `${sources[0].attackState?.patternId ?? '准备'} · ${engine.enemyProjectiles.length} 个实体`;
}

function showScenario() {
  engine.start('quick');
  engine.skipTutorial();
  engine.quickRun.stage = { dodge: 1, parry: 2, wall: 3, cross: 4, combo: 4 }[scenario.value];
  engine.quickRun.pack = 0;
  engine.level = [1, 2, 3, 5][engine.quickRun.stage - 1];
  engine.spawnLevel();
  engine.hostileAttackDirector.setBossMode(Boolean(engine.boss));
  const source = engine.boss ?? engine.enemies[0];
  step(0);
  source.attackState.cooldownMs = 0;
  source.attackState.rotationIndex = scenario.value === 'cross' ? 1 : scenario.value === 'combo' ? 3 : 0;
  step();
  if (scenario.value === 'combo') {
    for (let n = 0; n < 150 && source.attackState.patternId !== 'cross_followup'; n += 1) step();
  }
}

scenario.addEventListener('change', showScenario);
document.getElementById('step').addEventListener('click', () => { for (let n = 0; n < 10; n += 1) step(); });
showScenario();
// Repaint assets as they load; combat only advances with the explicitly labeled button.
function render() {
  const snapshot = engine.getSnapshot();
  engine.renderer.render(snapshot);
  ui.updateHud(snapshot);
  requestAnimationFrame(render);
}
render();
