import test from 'node:test';
import assert from 'node:assert/strict';

import { createProjectiles } from '../js/core/weapon-system.js';
import { BattlefieldBackgroundRenderer } from '../js/game/battlefield-background-renderer.js';
import { Renderer } from '../js/game/renderer.js';

test('fallback background gradients are reused while theme and canvas stay unchanged', () => {
  const recorder = createContextRecorder();
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = recorder.ctx;
  renderer.width = 800;
  renderer.height = 600;
  renderer.battlefieldBackgrounds = { draw: () => false };
  const state = createRenderState();

  renderer.drawBackground(state);
  renderer.drawBackground(state);
  assert.equal(recorder.linearGradients, 1);

  renderer.drawBackground({
    ...state,
    theme: { ...state.theme, backgroundB: '#203860' }
  });
  assert.equal(recorder.linearGradients, 2);
});

test('focus gradients are reused while the player remains stationary', () => {
  const recorder = createContextRecorder();
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = recorder.ctx;
  renderer.width = 800;
  renderer.height = 600;
  const state = createRenderState();

  renderer.drawFocusField(state);
  renderer.drawFocusField(state);
  assert.equal(recorder.radialGradients, 1);

  state.player.x += 1;
  renderer.drawFocusField(state);
  assert.equal(recorder.radialGradients, 2);
});

test('battlefield ambient layers avoid canvas shadow blur on every campaign scene', () => {
  const recorder = createContextRecorder();
  const renderer = new BattlefieldBackgroundRenderer(() => ({ complete: false, naturalWidth: 0 }));

  for (let level = 1; level <= 55; level += 1) {
    renderer.draw(recorder.ctx, {
      level,
      worldTimeMs: 1000,
      boss: level % 5 === 0 ? { phase: 2 } : null,
      runStage: level === 55 ? 'hidden_trial' : 'playing',
      hiddenTrial: { stage: 3 }
    }, 800, 600);
  }

  assert.deepEqual(recorder.positiveShadowBlurs, []);
});

test('crowded combat switches repeated entity drawing to reduced effects', () => {
  const recorder = createContextRecorder();
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = recorder.ctx;
  renderer.width = 800;
  renderer.height = 600;
  renderer.drawBackground = () => {};
  renderer.drawFocusField = () => {};
  renderer.drawTelegraphs = () => {};
  renderer.drawGems = () => {};
  renderer.drawProjectiles = () => {};
  renderer.drawEnemies = () => {};
  renderer.drawDeathVisuals = () => {};
  renderer.drawPlayer = () => {};
  renderer.drawParticles = () => {};
  renderer.drawScreenImpact = () => {};

  renderer.render({
    ...createRenderState(),
    enemyProjectiles: Array.from({ length: 30 }, () => ({})),
    playerProjectiles: Array.from({ length: 20 }, () => ({})),
    enemies: [],
    gemsOnMap: [],
    weaponEffects: [],
    deathVisuals: [],
    particles: [],
    floaters: [],
    rings: []
  });

  assert.equal(renderer.reducedEffects, true);
});

test('reduced effects remove per-entity blur from projectiles and gems', () => {
  const recorder = createContextRecorder();
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = recorder.ctx;
  renderer.width = 800;
  renderer.height = 600;
  renderer.weaponIconAtlas = null;
  renderer.reducedEffects = true;
  const [projectile] = createProjectiles({
    weaponId: 'basic_knife',
    level: 1,
    origin: { x: 100, y: 100 },
    direction: { x: 1, y: 0 }
  });

  renderer.drawEnemyProjectile({
    x: 100,
    y: 100,
    width: 8,
    height: 8,
    vx: 100,
    vy: 0
  });
  renderer.drawPlayerProjectile(projectile);
  renderer.drawGems([{
    x: 120,
    y: 120,
    width: 12,
    height: 12,
    rotation: 0,
    color: '#72f1a5',
    type: 'normal'
  }]);

  assert.deepEqual(recorder.positiveShadowBlurs, []);
});

function createRenderState() {
  return {
    level: 1,
    worldTimeMs: 1000,
    theme: {
      backgroundA: '#071018',
      backgroundB: '#102840',
      grid: '#5ee7ff',
      enemyColor: '#ff58d2'
    },
    player: { x: 100, y: 120, width: 20, height: 20 },
    time: { tone: 'frozen' },
    presentation: { cinematic: false },
    threat: { visuals: { shake: 0, dangerAlpha: 0 } },
    impact: null,
    enemyProjectiles: [],
    playerProjectiles: [],
    enemies: [],
    gemsOnMap: [],
    weaponEffects: []
  };
}

function createContextRecorder() {
  const state = {
    linearGradients: 0,
    radialGradients: 0,
    positiveShadowBlurs: []
  };
  const gradient = () => ({ addColorStop() {} });
  const target = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    shadowBlur: 0,
    shadowColor: '',
    createLinearGradient() {
      state.linearGradients += 1;
      return gradient();
    },
    createRadialGradient() {
      state.radialGradients += 1;
      return gradient();
    }
  };
  const ctx = new Proxy(target, {
    get(object, name) {
      if (!(name in object)) object[name] = () => {};
      return object[name];
    },
    set(object, name, value) {
      if (name === 'shadowBlur' && value > 0) state.positiveShadowBlurs.push(value);
      object[name] = value;
      return true;
    }
  });
  return {
    ctx,
    get linearGradients() { return state.linearGradients; },
    get radialGradients() { return state.radialGradients; },
    get positiveShadowBlurs() { return state.positiveShadowBlurs; }
  };
}
