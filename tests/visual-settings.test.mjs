import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { Renderer } from '../js/game/renderer.js';
import { BattlefieldBackgroundRenderer } from '../js/game/battlefield-background-renderer.js';

const keys = ['reduceShake', 'reduceFlashes', 'reduceBackgroundMotion'];

test('visual preferences default to the OS preference, but explicit choices survive a new engine', (t) => {
  const previous = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: true });
  t.after(() => { globalThis.matchMedia = previous; });
  const { engine, storage } = makeQuickEngine();
  for (const key of keys) assert.equal(engine.getSnapshot().presentation[key], true, key);
  for (const key of keys) assert.equal(engine.setVisualSetting(key, false), true);
  const restored = makeQuickEngine({ storage }).engine;
  for (const key of keys) assert.equal(restored.getSnapshot().presentation[key], false, key);
  assert.equal(restored.setVisualSetting('health', true), false, 'only presentation keys are accepted');
  restored.restart();
  for (const key of keys) assert.equal(restored.getSnapshot().presentation[key], false, key);
});

test('failed preference storage still applies to this visit without claiming persistence', () => {
  const { engine } = makeQuickEngine({ storage: { getItem: () => null, setItem() { throw new Error('blocked'); } } });
  assert.equal(typeof engine.setVisualSetting, 'function');
  engine.setVisualSetting('reduceShake', true);
  assert.equal(engine.getSnapshot().presentation.reduceShake, true);
  assert.equal(engine.getSnapshot().presentation.settingsSaved, false);
});

test('reduced shake and flash suppress camera movement and full-screen hit fill, not combat cues', (t) => {
  t.mock.method(Math, 'random', () => 0.75);
  const { engine } = makeQuickEngine();
  const state = engine.getSnapshot();
  state.threat = { ...state.threat, visuals: { shake: 10, dangerAlpha: 0.4 } };
  state.impact = { color: '#ab12ef', remainingMs: 80, durationMs: 100, intensity: 8 };
  state.enemyProjectiles = [{ owner: 'enemy', hostileAttack: true, primitive: 'aimed', counterKind: 'dodge', x: 10, y: 20, width: 12, height: 12 }];
  const recorder = contextRecorder();
  const renderer = new Renderer({ width: 800, height: 600, getContext: () => recorder.ctx });
  renderer.render(state);
  assert.deepEqual(recorder.calls.find(([name]) => name === 'translate'), ['translate', 2.5, 2.5]);
  assert.ok(recorder.calls.some(([name, value]) => name === 'fillStyle' && value === '#ab12ef'));
  recorder.calls.length = 0;
  state.presentation = { ...state.presentation, reduceShake: true, reduceFlashes: true };
  const before = { worldTime: state.worldTimeMs, health: state.player.health, hostile: structuredClone(state.enemyProjectiles) };
  renderer.render(state);
  assert.deepEqual(recorder.calls.find(([name]) => name === 'translate'), ['translate', 0, 0]);
  assert.equal(recorder.calls.some(([name, value]) => name === 'fillStyle' && value === '#ab12ef'), false);
  assert.ok(recorder.calls.some(([name]) => name === 'stroke'), 'threat and hostile shapes remain visible');
  assert.deepEqual({ worldTime: state.worldTimeMs, health: state.player.health, hostile: state.enemyProjectiles }, before);
});

test('reduced background motion freezes decorative layers across every scene without freezing the world', () => {
  const renderer = new BattlefieldBackgroundRenderer(() => ({ complete: true, naturalWidth: 400 }));
  for (let level = 1; level <= 55; level += 1) {
    const state = { level, worldTimeMs: 200, boss: { phase: 2 }, runStage: 'hidden_trial', hiddenTrial: { stage: 2 }, presentation: { reduceBackgroundMotion: true } };
    const first = contextRecorder();
    renderer.draw(first.ctx, state, 800, 600);
    const second = contextRecorder();
    state.worldTimeMs = 4400;
    renderer.draw(second.ctx, state, 800, 600);
    assert.deepEqual(first.calls, second.calls, `scene ${level}`);
    assert.equal(state.worldTimeMs, 4400);
  }
});

function contextRecorder() {
  const calls = [];
  const ctx = new Proxy({}, {
    get(target, key) {
      if (!(key in target)) target[key] = (...args) => {
        calls.push([key, ...args]);
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return { addColorStop() {} };
      };
      return target[key];
    },
    set(target, key, value) { calls.push([key, value]); target[key] = value; return true; }
  });
  return { ctx, calls };
}
