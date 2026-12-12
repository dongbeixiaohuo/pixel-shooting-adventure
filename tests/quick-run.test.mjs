import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { QUICK_PROGRESS_KEY, readQuickProgress } from '../js/game/quick-run-system.js';
import { getMusicKeyForScene } from '../js/game/music-data.js';

test('quick entry does not issue a ranked ticket and preserves long campaign data', () => {
  const calls = [];
  const { engine, storage } = makeQuickEngine({ leaderboardClient: {
    startRun: (...args) => { calls.push(args); return Promise.resolve({}); },
    submit: (...args) => { calls.push(args); return Promise.resolve({ entries: [] }); }
  } });
  const profile = JSON.stringify(engine.profile);
  engine.start('quick');
  engine.skipTutorial();
  assert.equal(engine.quickRun.stage, 1);
  assert.equal(engine.enemies.length, 1);
  assert.equal(calls.length, 0);
  engine.dropGem(100, 100, 'weapon', { weaponId: 'prism_beam' });
  assert.equal(engine.gemsOnMap.length, 0);
  engine.score = 240;
  engine.recordRunResult();
  engine.recordRunResult();
  assert.equal(engine.quickProgress.bestScore, 240);
  assert.equal(engine.quickProgress.runs, 1);
  assert.equal(JSON.stringify(engine.profile), profile);
  assert.equal(engine.getSavedLeaderboard().length, 0);
  assert.equal(calls.length, 0);
  const resumed = makeQuickEngine({ storage }).engine;
  assert.equal(resumed.quickProgress.bestScore, 240);
});

test('three safe choices lead to a final Boss and an explicit short-run victory', () => {
  const { engine, ui } = makeQuickEngine();
  engine.start('quick');
  engine.skipTutorial();
  assert.equal(engine.chooseQuickUpgrade('power'), false);
  for (let stage = 1; stage <= 3; stage += 1) {
    for (let pack = 0; pack < 4; pack += 1) {
      engine.enemies = [];
      engine.enemyProjectiles.push({ damage: 999 });
      engine.advanceLevelIfClear(0);
    }
    assert.equal(engine.quickRun.awaitingChoice, true);
    assert.equal(engine.areGameplayControlsEnabled(), false);
    assert.equal(engine.enemyProjectiles.length, 0);
    engine.input.setVirtualButton('Escape', true);
    engine.handleGlobalInput();
    assert.equal(engine.paused, false, 'safe choice must not be covered by a second pause modal');
    engine.input.releaseAll();
    assert.equal(engine.chooseQuickUpgrade('not-a-choice'), false);
    if (engine.timeRelicChoiceOpen) {
      assert.equal(engine.chooseTimeRelic(engine.timeRelicDraft[0]), true);
    }
    assert.equal(engine.chooseQuickUpgrade('power'), true);
    assert.equal(engine.quickRun.stage, stage + 1);
    assert.equal(engine.areGameplayControlsEnabled(), true);
    assert.equal(engine.chooseQuickUpgrade('power'), false);
  }
  assert.ok(engine.boss);
  assert.equal(engine.enemies.length, 0);
  engine.boss = null;
  engine.advanceLevelIfClear(0);
  assert.equal(engine.state, 'gameover');
  assert.equal(engine.runStage, 'quick_victory');
  assert.equal(engine.quickProgress.completions, 1);
  assert.match(ui.last.showGameOver[1], /短局通关/);
  engine.advanceLevelIfClear(10000);
  assert.equal(engine.quickRun.stage, 4);
  engine.restart();
  assert.equal(engine.quickRun.stage, 1);
  assert.equal(engine.state, 'playing');
  assert.equal(engine.progression.bladeDamageMultiplier, 1);
});

test('frozen thinking adds no pressure and clearing the last enemy does not require movement', () => {
  const { engine } = makeQuickEngine();
  engine.start('quick');
  engine.skipTutorial();
  engine.update(5000);
  assert.equal(engine.timeState.pressure, 0);
  assert.equal(engine.worldTimeMs, 0);
  for (let pack = 0; pack < 4; pack += 1) {
    engine.enemies = [];
    engine.update(16);
  }
  assert.equal(engine.quickRun.awaitingChoice, true);
});

test('normal and survival keep their own progression and ranked entry', async () => {
  const modes = [];
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: ({ mode }) => { modes.push(mode); return Promise.resolve({ runId: 'ticket' }); }
  } });
  engine.start('normal');
  await engine.pendingLeaderboardRun;
  assert.equal(engine.quickRun, null);
  assert.equal(engine.enemies.length, 6);
  engine.start('survival');
  await engine.pendingLeaderboardRun;
  assert.equal(engine.enemies.length, 9);
  assert.deepEqual(modes, ['normal', 'survival']);
});

test('storage failure cannot block short-run entry, result or restart', () => {
  const { engine } = makeQuickEngine({ storage: {
    getItem() { throw new Error('unavailable'); }, setItem() { throw new Error('quota'); }
  } });
  engine.start('quick');
  engine.skipTutorial();
  engine.score = 120;
  assert.doesNotThrow(() => engine.recordRunResult());
  assert.equal(engine.quickProgress.bestScore, 120);
  assert.equal(engine.quickSaveFailed, true);
  assert.doesNotThrow(() => engine.restart());
});

test('quick mode hides advanced gameplay actions without disabling movement or pause', () => {
  const { engine } = makeQuickEngine();
  engine.start('quick');
  engine.skipTutorial();
  engine.openUpgrade();
  engine.openArmory();
  engine.input.setVirtualButton('KeyE', true);
  engine.handleGlobalInput();
  assert.equal(engine.upgradeOpen, false);
  assert.equal(engine.armoryOpen, false);
  assert.equal(engine.player.dualWield, false);
  engine.input.setVirtualButton('Escape', true);
  engine.handleGlobalInput();
  assert.equal(engine.paused, true);
  assert.equal(engine.areGameplayControlsEnabled(), false);
  engine.resume();
  assert.equal(engine.areGameplayControlsEnabled(), true);
});

test('late ranked ticket responses cannot overwrite a newer run or leak into quick play', async () => {
  const pending = [];
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: () => new Promise((resolve, reject) => pending.push({ resolve, reject }))
  } });
  engine.start('normal');
  const old = engine.pendingLeaderboardRun;
  engine.start('survival');
  const current = engine.pendingLeaderboardRun;
  pending[1].resolve({ runId: 'new' });
  await current;
  pending[0].resolve({ runId: 'old' });
  await old;
  assert.equal(engine.leaderboardRun.runId, 'new');
  engine.start('normal');
  const prior = engine.pendingLeaderboardRun;
  engine.start('quick');
  pending[2].resolve({ runId: 'not-quick' });
  await prior;
  assert.equal(engine.leaderboardRun, null);
  engine.start('normal');
  const rejected = engine.pendingLeaderboardRun;
  engine.restart();
  pending[4].resolve({ runId: 'latest' });
  await engine.pendingLeaderboardRun;
  pending[3].reject(new Error('late offline'));
  await rejected;
  assert.equal(engine.leaderboardRun.runId, 'latest');
});

test('ranked ticket status is visible and late results cannot change it across runs', async () => {
  let resolve;
  const { engine } = makeQuickEngine({ leaderboardClient: { startRun: () => new Promise((done) => { resolve = done; }) } });
  engine.start('normal');
  assert.equal(engine.getSnapshot().leaderboardRunStatus, 'pending');
  resolve({ runId: 'ok' });
  await engine.pendingLeaderboardRun;
  assert.equal(engine.getSnapshot().leaderboardRunStatus, 'ready');
  engine.start('quick');
  assert.equal(engine.getSnapshot().leaderboardRunStatus, null);
});

test('quick victory uses a calm completion track rather than defeat music', () => {
  assert.equal(getMusicKeyForScene({ state: 'gameover', runStage: 'quick_victory' }), 'music:menu');
  assert.equal(getMusicKeyForScene({ state: 'gameover', runStage: 'quick_failed' }), 'music:defeat');
});

test('corrupt local short-run counters are ignored without touching campaign storage', () => {
  const progress = readQuickProgress({ getItem(key) {
    assert.equal(key, QUICK_PROGRESS_KEY);
    return '{"bestScore":-50,"runs":1e99,"completions":"8","tutorialComplete":"true","seals":["bad",3]}';
  } });
  assert.deepEqual(progress, { bestScore: 0, runs: 0, completions: 0, tutorialComplete: false, seals: [] });
});

for (const initialSeed of [1299, 42, 2026]) test(`an actual input-driven quick playthrough reaches the Boss result without forced kills (seed ${initialSeed})`, (t) => {
  const oldRandom = Math.random;
  let seed = initialSeed;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  t.after(() => { Math.random = oldRandom; });
  const { engine } = makeQuickEngine();
  engine.start('quick');
  engine.skipTutorial();
  let frames = 0;
  let lastStage = 1;
  let lastFrame = 0;
  let maxProjectiles = 0;
  const stages = [];
  const bossPatterns = new Set();
  while (engine.state === 'playing' && frames < 2000) {
    if (engine.quickRun.awaitingChoice) engine.chooseQuickUpgrade(['power', 'pierce', 'vitality'][engine.quickRun.stage - 1]);
    engine.input.setVirtualButton('Space', true);
    engine.input.setVirtualMovement(Math.cos(frames / 45), Math.sin(frames / 45));
    engine.update(50);
    engine.input.endFrame();
    frames += 1;
    maxProjectiles = Math.max(maxProjectiles, engine.enemyProjectiles.length);
    if (['release', 'recover'].includes(engine.boss?.attackState?.phase)) bossPatterns.add(engine.boss.attackState.patternId);
    if (engine.quickRun.stage !== lastStage || engine.state !== 'playing') {
      // This tight loop advances simulation, not a human player's elapsed clock.
      stages.push({ stage: lastStage, simulatedSeconds: (frames - lastFrame) * 0.05 });
      lastStage = engine.quickRun.stage;
      lastFrame = frames;
    }
  }
  assert.equal(engine.runStage, 'quick_victory');
  assert.ok(engine.score >= 600);
  assert.equal(engine.quickProgress.completions, 1);
  assert.equal(engine.quickRun.choices.length, 3);
  assert.deepEqual([...bossPatterns].slice(0, 3), ['needle_rain', 'vine_cross', 'thorn_wall']);
  t.diagnostic(JSON.stringify({ seed: initialSeed, kind: 'synthetic-continuous-input-not-human', simulatedSeconds: frames * 0.05,
    stages, maxProjectiles, bossPatterns: [...bossPatterns] }));
});
