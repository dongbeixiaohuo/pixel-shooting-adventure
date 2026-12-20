import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { Renderer } from '../js/game/renderer.js';
import { AudioFeedback } from '../js/game/audio-system.js';
import { ParticleSystem } from '../js/game/particle-system.js';
import { MobileControls } from '../js/game/mobile-controls.js';
import { UIController } from '../js/game/ui-controller.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { createUiControllerFixture } from './helpers/ui-controller-fixture.mjs';

test('frozen and flowing time use distinct non-hostile colors in the HUD and player focus ring', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const frozenHud = css.match(/\.time-badge\[data-state="frozen"\]\s*\{([^}]+)\}/)?.[1];
  const flowingHud = css.match(/\.time-badge\[data-state="flowing"\]\s*\{([^}]+)\}/)?.[1];
  assert.match(frozenHud, /color:\s*var\(--cyan\)/);
  assert.match(flowingHud, /color:\s*var\(--yellow\)/);
  assert.doesNotMatch(frozenHud + flowingHud, /var\(--red\)/);

  for (const [tone, expected] of [['frozen', '#5ee7ff'], ['flowing', '#ffd95a']]) {
    const strokes = [];
    const ctx = recordingContext(strokes);
    const renderer = Object.create(Renderer.prototype);
    Object.assign(renderer, { ctx, width: 800, height: 600 });
    renderer.drawFocusField({
      player: { x: 100, y: 120, width: 20, height: 20 },
      time: { tone },
      presentation: { cinematic: false }
    });
    assert.equal(strokes[0], expected, `${tone} focus ring`);
    assert.notEqual(strokes[0], '#ff3d5a', `${tone} must not look like an enemy hazard`);
  }
});

test('combat snapshots expose the existing skill and dual-wield clocks without changing their rules', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  let controls = engine.getSnapshot().controls;
  assert.equal(controls.skillReady, true);
  assert.equal(controls.skillCooldownMs, 0);
  assert.equal(controls.dualWieldActive, false);
  assert.equal(controls.dualWieldMs, 0);

  engine.worldTimeMs = 1000;
  engine.skillReadyAt = 7600;
  engine.player.dualWield = true;
  engine.unlockedWeapons.push('combat_knife');
  engine.player.dualWieldMs = 2750;
  controls = engine.getSnapshot().controls;
  assert.equal(controls.skillReady, false);
  assert.equal(controls.skillCooldownMs, 6600);
  assert.equal(controls.dualWieldActive, true);
  assert.equal(controls.dualWieldMs, 2750);
  assert.equal(engine.skillReadyAt, 7600, 'reading a snapshot cannot consume cooldown');
  assert.equal(engine.player.dualWieldMs, 2750, 'reading a snapshot cannot consume dual wield');

  engine.start('quick', undefined, { tutorial: false });
  controls = engine.getSnapshot().controls;
  assert.equal(controls.availableCodes.includes('KeyR'), false);
  assert.equal(controls.availableCodes.includes('KeyE'), false);
});

test('desktop HUD and touch buttons share live skill and dual-wield presentation', (t) => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  const { ui, refs } = createHudFixture(t);
  const mobile = createMobileStatusHarness();
  engine.unlockedWeapons.push('combat_knife');

  engine.worldTimeMs = 1000;
  engine.skillReadyAt = 7600;
  engine.player.dualWield = true;
  engine.player.dualWieldMs = 2750;
  let controls = engine.getSnapshot().controls;
  ui.updateHud(engine.getSnapshot());
  mobile.controls.updateState(controls);

  assert.equal(refs.get('skillStatus').hidden, false);
  assert.equal(refs.get('skillStatus').textContent, '技能 7s');
  assert.equal(refs.get('dualWieldStatus').hidden, false);
  assert.equal(refs.get('dualWieldStatus').textContent, '双持 3s');
  assert.equal(mobile.buttons.get('KeyR').textContent, '技能 7s');
  assert.equal(mobile.buttons.get('KeyR').disabled, false, 'cooldown presentation must not change input rules');
  assert.equal(mobile.buttons.get('KeyE').textContent, '双持 3s');
  assert.equal(mobile.buttons.get('KeyE').getAttribute('aria-pressed'), 'true');

  engine.worldTimeMs = 8000;
  engine.player.dualWield = false;
  engine.player.dualWieldMs = 0;
  controls = engine.getSnapshot().controls;
  ui.updateHud(engine.getSnapshot());
  mobile.controls.updateState(controls);
  assert.equal(refs.get('skillStatus').textContent, '技能 就绪');
  assert.equal(refs.get('dualWieldStatus').hidden, true);
  assert.equal(mobile.buttons.get('KeyR').textContent, '技能 就绪');
  assert.equal(mobile.buttons.get('KeyE').textContent, '双持');
  assert.equal(mobile.buttons.get('KeyE').getAttribute('aria-pressed'), 'false');

  engine.start('quick', undefined, { tutorial: false });
  controls = engine.getSnapshot().controls;
  ui.updateHud(engine.getSnapshot());
  mobile.controls.updateState(controls);
  assert.equal(refs.get('skillStatus').hidden, true);
  assert.equal(refs.get('dualWieldStatus').hidden, true);
  assert.equal(mobile.buttons.get('KeyR').hidden, true);
  assert.equal(mobile.buttons.get('KeyE').hidden, true);
});

test('HUD exposes afterglow, selected relics and the correct stationary-pressure remedy', (t) => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  engine.timeRelicIds = ['afterglow_cell'];
  engine.afterglow.remainingMs = 120;
  engine.afterglowCapacityMs = 600;
  const { ui, refs } = createHudFixture(t);
  const snapshot = engine.getSnapshot();
  snapshot.time.pressure = 1.2;
  snapshot.messagePriorityMs = 0;
  ui.updateHud(snapshot);
  assert.equal(refs.get('afterglowValue').textContent, '20%');
  assert.equal(refs.get('afterglowMeter').getAttribute('aria-valuenow'), '120');
  assert.match(refs.get('timeRelicHud').textContent, /余辉电池/);
  assert.match(refs.get('messageLine').textContent, /移动会清除压力/);
  assert.doesNotMatch(refs.get('messageLine').textContent, /下一次移动会提高威胁/);
});

test('freeze and flow sounds occur only on live playing edges, never on initial or repeated states', () => {
  const transitions = [];
  const { engine } = makeQuickEngine({
    audio: {
      activate() {},
      playTimeTransition(tone) { transitions.push(tone); }
    }
  });
  engine.start('normal');
  assert.deepEqual(transitions, [], 'starting in the initial frozen state is not a transition');
  engine.update(16);
  assert.deepEqual(transitions, [], 'remaining frozen is silent');

  engine.input.setVirtualMovement(1, 0);
  engine.update(16);
  assert.deepEqual(transitions, ['flowing']);
  engine.update(16);
  assert.deepEqual(transitions, ['flowing'], 'continued movement has no repeated edge sound');
  engine.input.setVirtualMovement(0, 0);
  engine.update(16);
  assert.deepEqual(transitions, ['flowing', 'frozen']);

  engine.paused = true;
  engine.input.setVirtualMovement(1, 0);
  engine.update(16);
  assert.deepEqual(transitions, ['flowing', 'frozen'], 'paused state changes are silent');
  engine.state = 'menu';
  engine.paused = false;
  engine.input.setVirtualMovement(0, 0);
  engine.update(16);
  assert.deepEqual(transitions, ['flowing', 'frozen'], 'menu state changes are silent');
});

test('time transition cues are short programmatic sounds with shared rate limiting and no asset loads', () => {
  let now = 0;
  let assetPlays = 0;
  const audio = new AudioFeedback({
    clock: () => now,
    assetPlayer: { play() { assetPlays += 1; return true; } }
  });
  audio.playTimeTransition('frozen');
  audio.playTimeTransition('flowing');
  assert.equal(audio.history.filter((cue) => cue.name === 'time:transition').length, 1);
  now = 200;
  audio.playTimeTransition('flowing');
  const cues = audio.history.filter((cue) => cue.name === 'time:transition');
  assert.equal(cues.length, 2);
  assert.ok(cues.every((cue) => cue.durationSeconds <= 0.1));
  assert.equal(assetPlays, 0, 'time feedback must not add manifest entries or lazy asset requests');
});

test('reduced background motion limits decorative particle count and travel but preserves combat information', (t) => {
  t.mock.method(Math, 'random', () => 0.75);
  const normal = new ParticleSystem();
  const reduced = new ParticleSystem({ reducedMotion: true });
  normal.burst(100, 100, '#5ee7ff', 12);
  reduced.burst(100, 100, '#5ee7ff', 12);
  assert.equal(normal.particles.length, 12);
  assert.equal(reduced.particles.length, 4);
  assert.equal(reduced.particles[0].vx, normal.particles[0].vx * 0.25);
  assert.equal(reduced.particles[0].vy, normal.particles[0].vy * 0.25);

  normal.update(100);
  reduced.update(100);
  assert.equal(normal.particles[0].x, 106);
  assert.equal(reduced.particles[0].x, 101.5);
  assert.ok(normal.particles[0].y > reduced.particles[0].y, 'decorative gravity is also reduced');

  reduced.text(100, 100, '-12', '#ff3d5a');
  reduced.shockwave(100, 100, '#ffd95a');
  assert.equal(reduced.floaters.length, 1, 'damage information remains');
  assert.equal(reduced.rings.length, 1, 'impact confirmation remains');

  const { engine } = makeQuickEngine();
  engine.setVisualSetting('reduceBackgroundMotion', true);
  assert.equal(engine.particles.reducedMotion, true, 'the existing system preference reaches particle emission');
  const worldTimeMs = engine.worldTimeMs;
  const enemyCount = engine.enemies.length;
  engine.particles.burst(100, 100, '#5ee7ff', 12);
  assert.equal(engine.worldTimeMs, worldTimeMs);
  assert.equal(engine.enemies.length, enemyCount);
});

test('a late build-code clipboard result cannot overwrite a newer leaderboard state', async (t) => {
  const ui = createUiControllerFixture();
  ui.refs = {
    startLeaderboard: { innerHTML: '' },
    startLeaderboardStatus: { textContent: '', dataset: {} }
  };
  let finishCopy;
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { clipboard: { writeText: () => new Promise((resolve) => { finishCopy = resolve; }) } }
  });
  t.after(() => {
    if (previousNavigator) Object.defineProperty(globalThis, 'navigator', previousNavigator);
    else delete globalThis.navigator;
  });

  const pending = ui.copyBuildCode('OLD-BUILD');
  ui.updateStartLeaderboard([], 'shared', { board: 'all_time' });
  assert.equal(ui.refs.startLeaderboardStatus.textContent, '公网在线');
  finishCopy();
  await pending;
  assert.equal(ui.refs.startLeaderboardStatus.textContent, '公网在线');
  assert.equal(ui.refs.startLeaderboardStatus.dataset.source, 'shared');
});

function createHudFixture(t) {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const refs = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => [match[1], fakeElement({ id: match[1] })]));
  const previous = globalThis.document;
  globalThis.document = {
    activeElement: null,
    querySelectorAll: () => refs.values(), getElementById: (id) => refs.get(id) ?? null,
    addEventListener() {}
  };
  t.after(() => { globalThis.document = previous; });
  return { ui: new UIController(), refs };
}

function createMobileStatusHarness() {
  const buttons = new Map(['KeyR', 'KeyE', 'Space', 'Escape'].map((code) => [
    code,
    fakeElement({ dataset: { inputCode: code } })
  ]));
  const root = {
    querySelector: () => null,
    querySelectorAll: () => [...buttons.values()]
  };
  const input = {
    setVirtualButton() {},
    setVirtualMovement() {},
    setAssistedFire() {},
    releaseVirtualControls() {},
    wantsShoot: () => false
  };
  const controls = new MobileControls(root, input, {
    eventTarget: fakeElement(),
    documentTarget: fakeElement({ visibilityState: 'visible' }),
    orientationTarget: fakeElement()
  });
  return { controls, buttons };
}

function fakeElement(properties = {}) {
  const attributes = new Map();
  return {
    dataset: {},
    style: { setProperty() {} },
    classList: { toggle() {}, contains: () => false },
    addEventListener() {},
    removeEventListener() {},
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.get(name) ?? null; },
    ...properties
  };
}

function recordingContext(strokes) {
  const target = {
    strokeStyle: '',
    stroke() { strokes.push(target.strokeStyle); },
    createRadialGradient() { return { addColorStop() {} }; }
  };
  return new Proxy(target, {
    get(object, key) {
      if (!(key in object)) object[key] = () => {};
      return object[key];
    }
  });
}
