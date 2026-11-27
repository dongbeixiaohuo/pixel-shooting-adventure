import { GameEngine } from '../../js/game/game-engine.js';
import { InputManager } from '../../js/game/input-manager.js';

export function makeQuickEngine(options = {}) {
  const values = new Map();
  const storage = options.storage ?? {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const ui = Object.fromEntries([
    'showMenu', 'showGameOver', 'showPause', 'showUpgrade', 'showArmory', 'showFinale',
    'updateHud', 'updateDiagnostics', 'showDiagnostics', 'updateUpgradeOptions',
    'showQuickChoice', 'showTimeRelicChoice', 'updateQuickBest', 'updateTutorial', 'focusGameplay'
  ].map((name) => [name, (...args) => { ui.last[name] = args; }]));
  ui.last = {};
  const engine = new GameEngine({ width: 800, height: 600, getContext: () => ({}) }, ui, {
    storage, input: new InputManager({ addEventListener() {}, removeEventListener() {} }),
    audio: { activate() {} }, ...options
  });
  return { engine, ui, storage, values };
}
