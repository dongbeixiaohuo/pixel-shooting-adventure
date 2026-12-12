import test from 'node:test';
import assert from 'node:assert/strict';

import { createProjectiles } from '../js/core/weapon-system.js';
import { BattlefieldBackgroundRenderer } from '../js/game/battlefield-background-renderer.js';
import { HostileProjectileRenderer } from '../js/game/hostile-projectile-renderer.js';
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

test('48 hostile attacks render with bounded frame-loop effects', () => {
  const recorder = createContextRecorder();
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = recorder.ctx;
  renderer.width = 800;
  renderer.height = 600;
  const hostileRenderer = new HostileProjectileRenderer(recorder.ctx);
  let hostileDraws = 0;
  renderer.hostileProjectileRenderer = {
    drawAttack(entity, options) {
      hostileDraws += 1;
      return hostileRenderer.drawAttack(entity, options);
    }
  };
  renderer.drawBackground = () => {};
  renderer.drawFocusField = () => {};
  renderer.drawTelegraphs = () => {};
  renderer.drawGems = () => {};
  renderer.drawEnemies = () => {};
  renderer.drawDeathVisuals = () => {};
  renderer.drawPlayer = () => {};
  renderer.drawParticles = () => {};
  renderer.drawHostileEdgeIndicators = () => {};
  renderer.drawScreenImpact = () => {};
  const hostileAttacks = Array.from({ length: 48 }, (_, index) => ({
    owner: 'enemy',
    hostileAttack: true,
    primitive: 'aimed',
    counterKind: 'dodge',
    visualKind: `crowded-${index}`,
    x: 100 + index,
    y: 200,
    width: 12,
    height: 12,
    trail: Array.from({ length: 20 }, (_, trailIndex) => ({ x: -trailIndex - 1, y: index }))
  }));

  renderer.render({
    ...createRenderState(),
    enemyProjectiles: hostileAttacks,
    playerProjectiles: [],
    enemies: [],
    gemsOnMap: [],
    weaponEffects: [],
    deathVisuals: [],
    particles: [],
    floaters: [],
    rings: []
  });

  assert.equal(renderer.reducedEffects, true);
  assert.equal(hostileDraws, 48);
  assert.deepEqual(recorder.positiveShadowBlurs, []);
  assert.ok(recorder.maxNegativeLineTos > 0 && recorder.maxNegativeLineTos <= 4);
  assert.equal(recorder.linearGradients + recorder.radialGradients, 0);
});

test('reduced effects remove per-entity blur from projectiles and gems', () => {
  const recorder = createContextRecorder();
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = recorder.ctx;
  renderer.width = 800;
  renderer.height = 600;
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

test('renderer constructs one hostile renderer and delegates hostile attacks before the legacy enemy projectile path', () => {
  const recorder = createContextRecorder();
  const renderer = new Renderer({
    width: 800,
    height: 600,
    getContext: () => recorder.ctx
  });
  const instance = renderer.hostileProjectileRenderer;
  assert.ok(instance instanceof HostileProjectileRenderer);

  renderer.reducedEffects = true;
  renderer.drawEnemyProjectile({
    owner: 'enemy', hostileAttack: true, primitive: 'aimed', counterKind: 'parry',
    visualKind: 'integration-hostile', x: 10, y: 20, width: 12, height: 12,
    vx: 100, vy: 0, trail: [], collisionShapes: []
  });
  assert.equal(renderer.hostileProjectileRenderer, instance);
  assert.equal(recorder.fillStyles.includes('#21040a'), false, 'hostile attack must return before generic enemy projectile styling');
  assert.deepEqual(recorder.positiveShadowBlurs, []);

  renderer.drawEnemyProjectile({ x: 10, y: 20, width: 12, height: 12, vx: 100, vy: 0 });
  assert.equal(recorder.fillStyles.includes('#21040a'), true, 'legacy projectile output remains intact');
});

test('renderer dispatches hostile telegraphs without duplicating legacy entries', () => {
  const recorder = createContextRecorder();
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = recorder.ctx;
  renderer.reducedEffects = false;
  const hostileCalls = [];
  renderer.hostileProjectileRenderer = {
    drawTelegraph: (telegraph, options) => hostileCalls.push({ telegraph, options })
  };
  const enemyHostile = { kind: 'circle', x: 100, y: 100, radius: 20 };
  const bossHostile = { kind: 'cone', x1: 20, y1: 20, leftX: 80, leftY: 10, rightX: 70, rightY: 80 };
  const legacyShared = {
    type: 'line', kind: 'line', ageMs: 10, chargeMs: 100, color: '#abc', width: 2,
    x1: 0, y1: 0, x2: 20, y2: 20
  };

  renderer.drawTelegraphs({
    enemies: [{
      telegraph: legacyShared,
      familyTelegraphs: [],
      attackTelegraphs: [legacyShared, enemyHostile, bossHostile]
    }],
    boss: {
      telegraphs: [{ type: 'line', ageMs: 10, chargeMs: 100, color: '#def', width: 2, x1: 0, y1: 20, x2: 20, y2: 0 }],
      attackTelegraphs: [bossHostile, enemyHostile, bossHostile]
    }
  });

  assert.deepEqual(hostileCalls, [
    { telegraph: enemyHostile, options: { reducedEffects: false } },
    { telegraph: bossHostile, options: { reducedEffects: false } }
  ]);
  assert.equal(recorder.strokeCount, 2, 'the two legacy line telegraphs still draw exactly once');
});

test('renderer hostile integration treats missing snapshot arrays as empty collections', () => {
  const recorder = createContextRecorder();
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = recorder.ctx;
  renderer.width = 800;
  renderer.height = 600;
  renderer.reducedEffects = false;
  renderer.hostileProjectileRenderer = { drawTelegraph() {}, drawEdgeIndicator() {} };

  assert.doesNotThrow(() => renderer.drawTelegraphs({}));
  assert.doesNotThrow(() => renderer.drawProjectiles());
  assert.doesNotThrow(() => renderer.drawHostileEdgeIndicators());

  const received = [];
  renderer.drawBackground = () => {};
  renderer.drawFocusField = () => {};
  renderer.drawGems = (items) => received.push(['gems', items]);
  renderer.drawProjectiles = (items) => received.push(['projectiles', items]);
  renderer.drawEnemies = (items) => received.push(['enemies', items]);
  renderer.drawDeathVisuals = (items) => received.push(['deaths', items]);
  renderer.drawPlayer = () => {};
  renderer.drawParticles = (...items) => received.push(['particles', ...items]);
  renderer.drawHostileEdgeIndicators = (items) => received.push(['edges', items]);
  renderer.drawScreenImpact = () => {};

  const state = {
    ...createRenderState(),
    enemyProjectiles: undefined,
    playerProjectiles: undefined,
    enemies: undefined,
    gemsOnMap: undefined,
    weaponEffects: undefined,
    deathVisuals: undefined,
    particles: undefined,
    floaters: undefined,
    rings: undefined
  };
  assert.doesNotThrow(() => renderer.render(state));
  assert.deepEqual(received, [
    ['gems', []],
    ['projectiles', []],
    ['enemies', []],
    ['deaths', []],
    ['projectiles', []],
    ['particles', [], [], [], false],
    ['edges', []]
  ]);
});

test('only text under the short-run guardian bar is repositioned, without moving the effect', () => {
  const calls = [];
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = { fillText(value, x, y) { calls.push([value, x, y]); } };
  const label = { x: 415, y: 27, value: '折射反击', lifeMs: 420, maxLifeMs: 900 };
  renderer.drawParticles([], [label, { ...label, x: 52 }, { ...label, y: 300 }], [], true);
  renderer.drawParticles([], [label]);
  assert.deepEqual(calls.filter((_, i) => i % 2 === 1).map(c => c.slice(1)),
    [[415, 66], [52, 27], [415, 300], [415, 27]]);
  assert.equal(label.y, 27);
});

test('renderer draws hostile edge indicators after enemy and boss world entities', () => {
  const recorder = createContextRecorder();
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = recorder.ctx;
  renderer.width = 800;
  renderer.height = 600;
  renderer.reducedEffects = false;
  const order = [];
  renderer.drawBackground = () => {};
  renderer.drawFocusField = () => {};
  renderer.drawTelegraphs = () => {};
  renderer.drawGems = () => {};
  renderer.drawProjectiles = () => {};
  renderer.drawEnemies = () => order.push('enemies');
  renderer.drawBoss = () => order.push('boss');
  renderer.drawDeathVisuals = () => order.push('death');
  renderer.drawPlayer = () => order.push('player');
  renderer.drawParticles = () => order.push('particles');
  renderer.drawScreenImpact = () => {};
  renderer.hostileProjectileRenderer = {
    drawEdgeIndicator(entity, viewport) {
      order.push(`edge:${entity.attackEntityId}`);
      assert.deepEqual(viewport, { x: 0, y: 0, width: 800, height: 600 });
      return true;
    }
  };

  renderer.render({
    ...createRenderState(),
    boss: { attackTelegraphs: [] },
    enemyProjectiles: [{ hostileAttack: true, attackEntityId: 'outside' }],
    playerProjectiles: [],
    enemies: [],
    gemsOnMap: [],
    weaponEffects: [],
    deathVisuals: [],
    particles: [],
    floaters: [],
    rings: []
  });

  assert.deepEqual(order, ['enemies', 'boss', 'death', 'player', 'particles', 'edge:outside']);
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
    positiveShadowBlurs: [],
    fillStyles: [],
    strokeCount: 0,
    currentNegativeLineTos: 0,
    maxNegativeLineTos: 0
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
    },
    beginPath() { state.currentNegativeLineTos = 0; },
    stroke() {
      state.strokeCount += 1;
      state.maxNegativeLineTos = Math.max(state.maxNegativeLineTos, state.currentNegativeLineTos);
    },
    lineTo(x) {
      if (x < 0) state.currentNegativeLineTos += 1;
    }
  };
  const ctx = new Proxy(target, {
    get(object, name) {
      if (!(name in object)) object[name] = () => {};
      return object[name];
    },
    set(object, name, value) {
      if (name === 'shadowBlur' && value > 0) state.positiveShadowBlurs.push(value);
      if (name === 'fillStyle') state.fillStyles.push(value);
      object[name] = value;
      return true;
    }
  });
  return {
    ctx,
    get linearGradients() { return state.linearGradients; },
    get radialGradients() { return state.radialGradients; },
    get positiveShadowBlurs() { return state.positiveShadowBlurs; },
    get fillStyles() { return state.fillStyles; },
    get strokeCount() { return state.strokeCount; },
    get maxNegativeLineTos() { return state.maxNegativeLineTos; }
  };
}
