import test from 'node:test';
import assert from 'node:assert/strict';
import { createTutorial, advanceTutorial, skipTutorial } from '../js/game/tutorial-system.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { Renderer } from '../js/game/renderer.js';

test('tutorial reacts to movement, a real freeze, then a new shot rather than elapsed time', () => {
  const tutorial = createTutorial(true);
  advanceTutorial(tutorial, { deltaMs: 60000 });
  assert.equal(tutorial.step, 'move');
  advanceTutorial(tutorial, { movementDistance: 24, attackOrdinal: 1 });
  assert.equal(tutorial.step, 'freeze');
  advanceTutorial(tutorial, { deltaMs: 300, worldDeltaMs: 50 });
  assert.equal(tutorial.step, 'freeze');
  advanceTutorial(tutorial, { deltaMs: 300, worldDeltaMs: 0, attackOrdinal: 1 });
  assert.equal(tutorial.step, 'shoot');
  advanceTutorial(tutorial, { attackOrdinal: 1 });
  assert.equal(tutorial.step, 'shoot');
  advanceTutorial(tutorial, { attackOrdinal: 2 });
  assert.equal(tutorial.step, 'dodge');
  advanceTutorial(tutorial, { deltaMs: 60000 });
  assert.equal(tutorial.active, true);
  advanceTutorial(tutorial, { defeated: true });
  assert.equal(tutorial.active, true, 'a kill cannot stand in for a dodge');
  advanceTutorial(tutorial, { perfectDodges: 99 });
  assert.equal(tutorial.active, true, 'an unrelated accumulated dodge count is not practice completion');
});

test('tutorial can be skipped and replayed with no carried state', () => {
  const tutorial = createTutorial(true);
  skipTutorial(tutorial);
  assert.equal(tutorial.active, false);
  assert.equal(createTutorial(true).step, 'move');
  assert.equal(createTutorial(false).active, false);
});

test('first tutorial isolates all four steps from combat; skip persists and replay is explicit', () => {
  const { engine, storage } = makeQuickEngine();
  engine.start('quick');
  assert.equal(engine.enemies.length, 0);
  assert.equal(engine.areGameplayControlsEnabled(), true);
  engine.update(5000);
  assert.equal(engine.quickRun.awaitingChoice, false);
  engine.skipTutorial();
  assert.equal(engine.enemies.length, 1);
  assert.equal(engine.tutorial.active, false);
  const second = makeQuickEngine({ storage }).engine;
  second.start('quick');
  assert.equal(second.tutorial.active, false);
  second.start('quick', '匿名猎手', { tutorial: true });
  assert.equal(second.tutorial.step, 'move');
  assert.equal(second.enemies.length, 0);
  second.quit();
  assert.equal(second.areGameplayControlsEnabled(), false);
});

test('real movement, release and shoot signals complete the guided input steps', () => {
  const { engine } = makeQuickEngine();
  engine.start('quick');
  const step = () => { engine.update(50); engine.input.endFrame(); };
  engine.input.setVirtualMovement(1, 0);
  for (let i = 0; i < 8; i += 1) step();
  assert.equal(engine.tutorial.step, 'freeze');
  engine.input.releaseAll();
  for (let i = 0; i < 8; i += 1) step();
  assert.equal(engine.tutorial.step, 'shoot');
  engine.input.setVirtualButton('Space', true);
  for (let i = 0; i < 8; i += 1) step();
  assert.equal(engine.tutorial.step, 'dodge');
  assert.equal(engine.enemies.length, 0, 'shooting introduces a safe practice attack, not the first wave');
  assert.ok(engine.attackOrdinal > 0);
});

function tick(engine, count = 1) {
  for (let index = 0; index < count; index += 1) {
    engine.update(50);
    engine.input.endFrame();
  }
}

function reachDodgePractice(engine) {
  engine.start('quick', '匿名猎手', { tutorial: true });
  engine.input.setVirtualMovement(1, 0);
  tick(engine, 8);
  engine.input.releaseAll();
  tick(engine, 8);
  engine.input.setVirtualButton('Space', true);
  for (let count = 0; engine.tutorial.step !== 'dodge' && count < 20; count += 1) tick(engine);
  assert.equal(engine.tutorial.step, 'dodge');
  engine.input.releaseAll();
  tick(engine, 12);
  assert.equal(engine.tutorial.practice?.phase, 'warning');
}

test('a locked practice warning and its projectile freeze when actions stop', () => {
  const { engine } = makeQuickEngine();
  reachDodgePractice(engine);
  const warning = structuredClone(engine.getSnapshot().tutorial.telegraph);
  tick(engine, 1200);
  assert.deepEqual(engine.getSnapshot().tutorial.telegraph, warning);
  assert.equal(engine.quickRun.awaitingChoice, false);
  assert.equal(engine.score, 0);
  engine.input.setVirtualMovement(0, -1);
  tick(engine, 8);
  engine.input.setVirtualMovement(1, 0);
  for (let count = 0; engine.tutorial.practice.phase !== 'flight' && count < 100; count += 1) tick(engine);
  assert.equal(engine.tutorial.practice.phase, 'flight');
  engine.input.releaseAll();
  tick(engine, 4);
  const projectile = structuredClone(engine.getSnapshot().tutorial.projectile);
  assert.ok(projectile);
  tick(engine, 1200);
  assert.deepEqual(engine.getSnapshot().tutorial.projectile, projectile);
  assert.equal(engine.tutorial.active, true, 'waiting in real time cannot finish a frozen attack');
});

test('holding fire cannot parry the practice attack or complete the tutorial; a hit retries without damage', () => {
  const { engine } = makeQuickEngine();
  reachDodgePractice(engine);
  engine.player.shieldCharges = 2;
  const before = { health: engine.player.health, profile: JSON.stringify(engine.profile) };
  engine.input.setVirtualButton('Space', true);
  for (let count = 0; engine.tutorial.practice.phase !== 'retry' && count < 300; count += 1) tick(engine);
  assert.equal(engine.tutorial.practice.phase, 'retry');
  assert.equal(engine.tutorial.active, true);
  assert.equal(engine.player.health, before.health);
  assert.equal(engine.player.shieldCharges, 2);
  assert.equal(engine.player.invulnerableMs, 0);
  assert.equal(engine.score, 0);
  assert.equal(engine.perfectDodges, 0);
  assert.equal(engine.combo.maxCombo, 0);
  assert.equal(engine.enemies.length, 0);
  assert.equal(engine.enemyProjectiles.length, 0, 'practice is outside ranked/reward combat entities');
  assert.equal(JSON.stringify(engine.profile), before.profile);
  assert.match(engine.getSnapshot().tutorial.hint, /不扣血/);
  tick(engine, 120);
  assert.equal(engine.tutorial.practice.phase, 'retry', 'held fire cannot instantly restart repeated attempts');
  engine.input.releaseAll();
  tick(engine, 12);
  assert.equal(engine.tutorial.practice.phase, 'warning');
});

test('moving off the locked lane and letting a real practice projectile pass completes once, then starts wave one', () => {
  const { engine, storage } = makeQuickEngine();
  reachDodgePractice(engine);
  const targetY = engine.tutorial.practice.target.y;
  engine.input.setVirtualMovement(0, -1);
  tick(engine, 8);
  assert.equal(engine.tutorial.practice.target.y, targetY, 'the warning must not track a dodging player');
  assert.equal(engine.tutorial.active, true, 'leaving a warning before anything fires is not success');
  engine.input.setVirtualMovement(1, 0);
  for (let count = 0; engine.tutorial.active && count < 240; count += 1) tick(engine);
  assert.equal(engine.tutorial.active, false);
  assert.equal(engine.tutorial.practice, null);
  assert.equal(engine.getSnapshot().tutorial, null);
  assert.equal(engine.enemies.length, 1);
  assert.equal(engine.score, 0);
  assert.equal(engine.perfectDodges, 0, 'safe practice does not grant a ranked or counter-window reward');
  assert.equal(engine.quickRun.stage, 1);
  assert.equal(engine.quickRun.awaitingChoice, false);
  assert.equal(engine.quickProgress.tutorialComplete, true);
  assert.equal(engine.quickProgress.runs, 0);
  assert.equal(makeQuickEngine({ storage }).engine.quickProgress.tutorialComplete, true);
});

test('the already-clear hint accepts a real minimal sideways dodge without a hidden extra-distance gate', () => {
  for (const direction of [-1, 1]) {
    const { engine } = makeQuickEngine();
    reachDodgePractice(engine);
    const startY = engine.player.y;
    engine.input.setVirtualMovement(0, direction);
    for (let frame = 0; !engine.tutorial.practice.offLane && frame < 300; frame += 1) {
      engine.update(1);
      engine.input.endFrame();
    }
    const distance = Math.abs(engine.player.y - startY);
    assert.ok(distance > 20 && distance < 24, 'the actual player is safely outside the 12px bolt plus margin');
    assert.match(engine.getSnapshot().tutorial.hint, /已让开/);
    engine.input.releaseAll();
    engine.input.setVirtualButton('Space', true);
    for (let frame = 0; engine.tutorial.active && engine.tutorial.practice.phase !== 'retry' && frame < 300; frame += 1) tick(engine);
    assert.equal(engine.tutorial.active, false, 'following the displayed shoot-to-advance instruction must complete a safe dodge');
    assert.equal(engine.player.health, 100);
    assert.equal(engine.enemies.length, 1);
    assert.equal(engine.score, 0);
  }
});

test('returning to the danger lane before the practice bolt passes still retries without damage', () => {
  const { engine } = makeQuickEngine();
  reachDodgePractice(engine);
  engine.input.setVirtualMovement(0, -1);
  tick(engine, 3);
  assert.match(engine.getSnapshot().tutorial.hint, /已让开/);
  engine.input.setVirtualMovement(0, 1);
  tick(engine, 3);
  assert.equal(engine.tutorial.practice.offLane, false);
  engine.input.releaseAll();
  engine.input.setVirtualButton('Space', true);
  for (let frame = 0; engine.tutorial.active && engine.tutorial.practice.phase !== 'retry' && frame < 300; frame += 1) tick(engine);
  assert.equal(engine.tutorial.active, true);
  assert.equal(engine.tutorial.practice.phase, 'retry');
  assert.equal(engine.player.health, 100);
});

test('practice skip and restart discard warning/projectile state without advancing a wave or leaking to long modes', () => {
  const { engine } = makeQuickEngine();
  reachDodgePractice(engine);
  engine.skipTutorial();
  assert.equal(engine.tutorial.practice, null);
  assert.equal(engine.enemies.length, 1);
  engine.start('quick', '匿名猎手', { tutorial: true });
  assert.equal(engine.tutorial.practice, null);
  assert.equal(engine.enemies.length, 0);
  engine.start('normal');
  assert.equal(engine.getSnapshot().tutorial, null);
  assert.equal(engine.tutorial.practice, null);
  assert.equal(engine.enemies.length, 6);
});

test('practice remains reachable from either arena corner and does not create an offscreen attack source', () => {
  for (const [x, y] of [[0, 0], [780, 580]]) {
    const { engine } = makeQuickEngine();
    reachDodgePractice(engine);
    // Retry captures a new warning at the player's actual current position.
    engine.input.setVirtualButton('Space', true);
    for (let count = 0; engine.tutorial.practice.phase !== 'retry' && count < 300; count += 1) tick(engine);
    engine.input.releaseAll();
    engine.player.x = x;
    engine.player.y = y;
    tick(engine, 12);
    const { telegraph } = engine.getSnapshot().tutorial;
    assert.ok(telegraph.x1 >= 0 && telegraph.x1 <= 800);
    assert.equal(telegraph.y1, y + 10);
    engine.input.setVirtualMovement(0, y === 0 ? 1 : -1);
    tick(engine, 8);
    engine.input.setVirtualMovement(x === 0 ? 1 : -1, 0);
    for (let count = 0; engine.tutorial.active && count < 240; count += 1) tick(engine);
    assert.equal(engine.tutorial.active, false, `corner ${x},${y}`);
    assert.equal(engine.player.health, 100);
  }
});

test('holding movement against an arena edge cannot stand in for releasing controls to observe', () => {
  const { engine } = makeQuickEngine();
  engine.start('quick', '匿名猎手', { tutorial: true });
  engine.input.setVirtualMovement(1, 0);
  tick(engine, 8);
  assert.equal(engine.tutorial.step, 'freeze');
  engine.player.x = 780;
  tick(engine, 20);
  assert.equal(engine.timeState.worldDeltaMs, 0);
  assert.equal(engine.tutorial.step, 'freeze');
  engine.input.releaseAll();
  tick(engine, 8);
  assert.equal(engine.tutorial.step, 'shoot');
  engine.input.setVirtualButton('Space', true);
  tick(engine, 8);
  assert.equal(engine.tutorial.step, 'dodge');
  engine.input.releaseAll();
  engine.input.setVirtualMovement(1, 0);
  tick(engine, 20);
  assert.equal(engine.tutorial.practice.phase, 'observe');
  engine.input.releaseAll();
  tick(engine, 8);
  assert.equal(engine.tutorial.practice.phase, 'warning');
});

test('practice uses a swept hit test even when one action pulse carries the bolt past the player', () => {
  const { engine } = makeQuickEngine();
  reachDodgePractice(engine);
  engine.input.setVirtualButton('Space', true);
  for (let count = 0; engine.tutorial.practice.phase !== 'flight' && count < 100; count += 1) tick(engine);
  engine.time.queueActionTime(3000);
  tick(engine);
  assert.equal(engine.tutorial.practice.phase, 'retry');
  assert.equal(engine.player.health, 100);
  assert.equal(engine.tutorial.active, true);
});

test('the actual frame pause gate preserves practice state and resumes with released input', (t) => {
  const { engine } = makeQuickEngine();
  reachDodgePractice(engine);
  const previousRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  t.after(() => { globalThis.requestAnimationFrame = previousRaf; });
  engine.renderer.render = () => {}; // Canvas drawing is separately exercised below.
  const practice = structuredClone(engine.tutorial.practice);
  engine.input.setVirtualButton('Escape', true);
  engine.frame(100);
  assert.equal(engine.paused, true);
  engine.frame(3000);
  assert.deepEqual(engine.tutorial.practice, practice);
  assert.equal(engine.getSnapshot().tutorial, null);
  engine.resume();
  engine.frame(3050);
  assert.deepEqual(engine.tutorial.practice, practice);
  assert.equal(engine.getSnapshot().tutorial.step, 'dodge');
});

test('actual rendering keeps practice warnings thin and attacks visible, without exposing live practice references', () => {
  const { engine } = makeQuickEngine();
  reachDodgePractice(engine);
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
  const renderer = new Renderer({ width: 800, height: 600, getContext: () => ctx });
  const warningView = engine.getSnapshot();
  renderer.render(warningView);
  assert.ok(!calls.some(([name, dash]) => name === 'setLineDash' && dash.length > 0));
  assert.ok(calls.some(([name, color]) => name === 'strokeStyle' && color === '#ffd0a8'));
  assert.ok(calls.filter(([name]) => name === 'lineWidth').every(([, value]) => value <= 4));
  warningView.tutorial.telegraph.x1 = -999;
  assert.notEqual(engine.tutorial.practice.telegraph.x1, -999);
  engine.input.setVirtualMovement(0, -1);
  tick(engine, 8);
  engine.input.setVirtualMovement(1, 0);
  for (let count = 0; engine.tutorial.practice.phase !== 'flight' && count < 100; count += 1) tick(engine);
  calls.length = 0;
  const attackView = engine.getSnapshot();
  renderer.render(attackView);
  assert.ok(calls.some(([name, color]) => name === 'fillStyle' && color === '#ff6b45'));
  attackView.tutorial.projectile.x = -999;
  assert.notEqual(engine.tutorial.practice.projectile.x, -999);
});
