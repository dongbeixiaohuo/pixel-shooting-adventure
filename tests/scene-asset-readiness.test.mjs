import test from 'node:test';
import assert from 'node:assert/strict';

import { GameEngine } from '../js/game/game-engine.js';
import { Renderer } from '../js/game/renderer.js';
import { BattlefieldBackgroundRenderer } from '../js/game/battlefield-background-renderer.js';
import { CharacterSpriteRenderer } from '../js/game/character-sprite-renderer.js';

test('scene readiness loads only the current encounter and next background', () => {
  const backgroundRequests = [];
  const characterRequests = [];
  const renderer = Object.create(Renderer.prototype);
  renderer.battlefieldBackgrounds = new BattlefieldBackgroundRenderer((src) => {
    backgroundRequests.push(src);
    return { complete: false, naturalWidth: 0 };
  });
  renderer.characterSprites = new CharacterSpriteRenderer((src) => {
    characterRequests.push(src);
    return { complete: false, naturalWidth: 0 };
  });
  const state = {
    level: 5,
    player: { weaponId: 'basic_knife' },
    enemies: [{ type: 'charger', visualId: 'charger' }],
    boss: { archetype: 'rhythm_gatekeeper' }
  };

  assert.equal(renderer.isSceneReady(state), false);
  assert.equal(renderer.isSceneReady(state), false);
  assert.equal(backgroundRequests.length, 2, 'current and next background only');
  assert.equal(characterRequests.length, 3, 'player, current enemy and boss only');
});

test('missing or failed images use a stable fallback instead of blocking forever', () => {
  const backgrounds = new BattlefieldBackgroundRenderer(() => null);
  const characters = new CharacterSpriteRenderer(() => null);
  assert.equal(backgrounds.isReady(1), true);
  assert.equal(characters.isReady({ kind: 'enemy', id: 'charger' }), true);

  const failed = new CharacterSpriteRenderer(() => ({ complete: true, naturalWidth: 0 }));
  assert.equal(failed.isReady({ kind: 'enemy', id: 'charger' }), true);
});

test('a pending scene renders a loading state without exposing fallback combatants', () => {
  const calls = [];
  const ctx = new Proxy({ imageSmoothingEnabled: false }, {
    get(target, key) {
      if (!(key in target)) target[key] = (...args) => calls.push({ name: key, args });
      return target[key];
    },
    set(target, key, value) { target[key] = value; return true; }
  });
  const renderer = new Renderer({ width: 800, height: 600, getContext: () => ctx });
  renderer.battlefieldBackgrounds = { isReady: () => false, preload() {} };
  renderer.characterSprites = { isReady: () => true };
  let combatantDraws = 0;
  renderer.drawEnemies = () => { combatantDraws += 1; };
  renderer.drawPlayer = () => { combatantDraws += 1; };

  renderer.render(makeState());
  assert.equal(combatantDraws, 0);
  assert.equal(calls.some(call => call.name === 'fillText'
    && String(call.args[0]).includes('加载')), true);
});

test('world updates stay frozen until scene assets are ready', () => {
  const engine = Object.create(GameEngine.prototype);
  Object.assign(engine, {
    lastFrameAt: 100,
    fps: 60,
    state: 'playing',
    paused: false,
    testConsoleOpen: false,
    upgradeOpen: false,
    armoryOpen: false,
    lootRevealOpen: false,
    quickRun: null,
    timeRelicChoiceOpen: false,
    deathVisuals: [],
    handleGlobalInput() {},
    getSnapshot: () => ({ armory: null }),
    hostileAttackDirector: { observePlayerStop() {} },
    ui: { updateHud() {}, updateDiagnostics() {} },
    input: { releaseVirtualControls() {}, endFrame() {} }
  });
  let ready = false;
  let updates = 0;
  engine.renderer = { isSceneReady: () => ready, render() {} };
  engine.update = () => { updates += 1; return false; };
  const previousRequestAnimationFrame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => 0;
  try {
    engine.frame(140);
    assert.equal(updates, 0, 'loading must not advance combat behind the loading screen');
    ready = true;
    engine.frame(180);
    assert.equal(updates, 1);
  } finally {
    if (previousRequestAnimationFrame) globalThis.requestAnimationFrame = previousRequestAnimationFrame;
    else delete globalThis.requestAnimationFrame;
  }
});

function makeState() {
  return {
    level: 1,
    player: { x: 100, y: 100, width: 24, height: 24, weaponId: 'basic_knife' },
    enemies: [],
    enemyProjectiles: [],
    playerProjectiles: [],
    gemsOnMap: [],
    weaponEffects: [],
    deathVisuals: [],
    particles: [],
    floaters: [],
    rings: [],
    presentation: {},
    threat: { visuals: { shake: 0 } }
  };
}
