import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { ActivePlayClock } from '../js/game/active-play-clock.js';

function clockEngine(t, options = {}) {
  let now = 0;
  const previousRaf = globalThis.requestAnimationFrame;
  const previousDocument = globalThis.document;
  globalThis.requestAnimationFrame = () => {};
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  t.after(() => { globalThis.requestAnimationFrame = previousRaf; globalThis.document = previousDocument; });
  const harness = makeQuickEngine({ ...options, nowMonotonic: () => now });
  harness.engine.renderer.render = () => {};
  return {
    ...harness,
    at(value) { now = value; },
    frame(value) { now = value; harness.engine.frame(value); },
    visible(value, valueAt) {
      now = valueAt;
      globalThis.document.visibilityState = value ? 'visible' : 'hidden';
      assert.equal(typeof harness.engine.setPageVisible, 'function');
      harness.engine.setPageVisible(value);
    }
  };
}

test('a long visible frame counts elapsed play time while combat retains its 50ms simulation cap', (t) => {
  const { engine, frame } = clockEngine(t);
  engine.start('quick');
  engine.skipTutorial();
  frame(100);
  const before = engine.quickRun.activeMs;
  const fireBefore = engine.fireClockMs;
  const x = engine.player.x;
  engine.input.setVirtualMovement(1, 0);
  frame(1100);
  assert.equal(engine.quickRun.activeMs - before, 1000);
  assert.equal(engine.fireClockMs - fireBefore, 50);
  assert.ok(engine.player.x - x < 12, 'the player must not jump a full second of distance');
});

test('foreground frozen thinking and safe practice count real time without advancing the world', (t) => {
  const { engine, frame } = clockEngine(t);
  engine.start('quick', undefined, { tutorial: true });
  frame(100);
  const before = engine.quickRun.activeMs;
  frame(60100);
  assert.equal(engine.quickRun.activeMs - before, 60000);
  assert.equal(engine.worldTimeMs, 0);
  assert.equal(engine.timeState.pressure, 0);
});

test('visibility events exclude the whole hidden interval even when there are no background frames', (t) => {
  const { engine, frame, visible } = clockEngine(t);
  engine.start('quick');
  engine.skipTutorial();
  frame(100);
  visible(false, 400);
  assert.equal(engine.quickRun.activeMs, 400);
  visible(true, 40400);
  frame(41000);
  assert.equal(engine.quickRun.activeMs, 1000);
  assert.equal(engine.state, 'playing');
  assert.equal(engine.worldTimeMs, 0);
});

test('pause and resume settle exact boundaries and never charge the paused gap to the first resumed frame', (t) => {
  const { engine, frame, at } = clockEngine(t);
  engine.start('quick');
  engine.skipTutorial();
  frame(100);
  at(500);
  engine.input.setVirtualButton('Escape', true);
  engine.handleGlobalInput();
  engine.input.releaseAll();
  assert.equal(engine.quickRun.activeMs, 500);
  assert.equal(engine.paused, true);
  frame(30000);
  assert.equal(engine.quickRun.activeMs, 500);
  at(40000);
  engine.resume();
  frame(40500);
  assert.equal(engine.quickRun.activeMs, 1000);
});

test('a real inter-wave choice stops play time and picking an upgrade resumes it at that boundary', (t) => {
  const { engine, frame, at } = clockEngine(t);
  engine.start('quick');
  engine.skipTutorial();
  frame(100);
  at(500);
  for (let pack = 0; pack < 4; pack += 1) {
    engine.enemies = [];
    engine.advanceLevelIfClear(0);
  }
  assert.equal(engine.quickRun.awaitingChoice, true);
  assert.equal(engine.quickRun.activeMs, 500);
  frame(30000);
  at(40000);
  assert.equal(engine.timeRelicChoiceOpen, true);
  assert.equal(engine.chooseTimeRelic(engine.timeRelicDraft[0]), true);
  assert.equal(engine.chooseQuickUpgrade('power'), true);
  frame(40500);
  assert.equal(engine.quickRun.activeMs, 1000);
});

test('finishing settles the final partial interval once; result, menu and a new run never inherit idle time', (t) => {
  const { engine, ui, frame, at } = clockEngine(t);
  engine.start('quick');
  engine.skipTutorial();
  frame(100);
  at(1200);
  engine.finishQuickRun(false);
  assert.equal(engine.quickRun.activeMs, 1200);
  assert.match(ui.last.showGameOver[1], /游玩 0分1秒/);
  frame(10000);
  assert.equal(engine.quickRun.activeMs, 1200);
  at(20000);
  engine.quit();
  frame(30000);
  assert.equal(engine.quickRun.activeMs, 1200);
  at(40000);
  engine.restart();
  assert.equal(engine.quickRun.activeMs, 0);
  frame(40500);
  assert.equal(engine.quickRun.activeMs, 500);
});

test('daily play uses the same wall-time clock and ignores changes to the system date', (t) => {
  const { engine, frame } = clockEngine(t);
  const originalDateNow = Date.now;
  t.after(() => { Date.now = originalDateNow; });
  engine.start('quick', undefined, { dailyChallenge: { day: '2026-09-06', ruleVersion: 'daily-v2' } });
  frame(100);
  const before = engine.quickRun.activeMs;
  Date.now = () => 0;
  frame(1100);
  Date.now = () => 1e15;
  frame(2100);
  assert.equal(engine.quickRun.activeMs - before, 2000);
  assert.deepEqual(engine.quickRun.challenge, { day: '2026-09-06', ruleVersion: 'daily-v2' });
});

test('overlapping pause and hidden states exclude their union, not just the most recent state', (t) => {
  const { engine, frame, visible, at } = clockEngine(t);
  engine.start('quick');
  frame(100);
  at(200);
  engine.setPaused(true);
  visible(false, 300);
  at(10000);
  engine.resume();
  frame(15000);
  assert.equal(engine.quickRun.activeMs, 200);
  visible(true, 20000);
  frame(20300);
  assert.equal(engine.quickRun.activeMs, 500);
  visible(false, 21000);
  at(22000);
  engine.setPaused(true);
  visible(true, 30000);
  frame(31000);
  assert.equal(engine.quickRun.activeMs, 1200);
  at(32000);
  engine.resume();
  frame(32100);
  assert.equal(engine.quickRun.activeMs, 1300);
});

test('clock samples tolerate older RAF timestamps and invalid samples without double counting or poisoning', () => {
  const clock = new ActivePlayClock();
  assert.equal(clock.sample(100, true), 0);
  assert.equal(clock.sample(90, true), 0);
  for (const invalid of [NaN, Infinity, -1, undefined]) assert.equal(clock.sample(invalid, true), 0);
  assert.equal(clock.sample(200, false), 100);
  assert.equal(clock.sample(300, true), 0);
  assert.equal(clock.sample(500, true), 200);
  clock.reset();
  assert.equal(clock.sample(1000, true), 0);
});

test('physics updates alone cannot impersonate elapsed play time, and a long-mode detour does not leak time into quick', (t) => {
  const { engine, frame, at } = clockEngine(t);
  engine.start('quick', undefined, { tutorial: true });
  frame(100);
  engine.update(50);
  assert.equal(engine.quickRun.activeMs, 100);
  at(500);
  engine.start('normal');
  frame(10000);
  assert.equal(engine.quickRun, null);
  at(20000);
  engine.start('quick');
  assert.equal(engine.quickRun.activeMs, 0);
  frame(20100);
  assert.equal(engine.quickRun.activeMs, 100);
});
