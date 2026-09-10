import test from 'node:test';
import assert from 'node:assert/strict';

import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

function recallScribe() {
  return {
    id: 'recall-scribe-test', attackProfileId: 'recall_scribe', name: '追忆抄写员',
    x: 600, y: 280, width: 28, height: 32, health: 100, maxHealth: 100, damage: 12
  };
}

function moveAndStop(engine, x, y) {
  engine.input.setVirtualMovement(x, y);
  engine.update(20);
  engine.input.setVirtualMovement(0, 0);
  engine.update(20);
  return { x: engine.player.x + engine.player.width / 2, y: engine.player.y + engine.player.height / 2 };
}

function castFrame(engine, source, deltaMs) {
  engine.hostileAttackDirector.update({
    sources: [source], projectiles: engine.enemyProjectiles, player: engine.player,
    deltaMs, worldTimeMs: engine.worldTimeMs, timeState: engine.getHostileTimeState()
  });
}

function fireRecall(engine, source) {
  castFrame(engine, source, 600);
  castFrame(engine, source, 600);
  castFrame(engine, source, 200);
  castFrame(engine, source, 200);
  return engine.enemyProjectiles.filter((entity) => entity.profileId === 'recall_scribe');
}

function withFrameClock(run) {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalRaf = globalThis.requestAnimationFrame;
  const documentTarget = { visibilityState: 'visible' };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: documentTarget });
  globalThis.requestAnimationFrame = () => 0;
  try {
    return run(documentTarget);
  } finally {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else delete globalThis.document;
    globalThis.requestAnimationFrame = originalRaf;
  }
}

test('recall_scribe fires at the three frozen, oldest-first real player stops', () => {
  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  engine.advanceLevelIfClear = () => {};
  engine.renderer.render = () => {};
  const stops = [
    moveAndStop(engine, 1, 0),
    moveAndStop(engine, 0, 1),
    moveAndStop(engine, -1, 0)
  ];

  // Remaining still does not create a fourth stop, and hidden/paused frames cannot
  // turn held input or a teleported player into history.
  engine.update(20);
  engine.setPaused(true);
  engine.input.setVirtualMovement(1, 0);
  engine.update(20);
  engine.setPaused(false);
  engine.setPageVisible(false);
  engine.update(20);
  engine.setPageVisible(true);
  engine.input.setVirtualMovement(0, 0);

  const source = recallScribe();
  castFrame(engine, source, 600); // freeze all three selected targets at telegraph start
  const laterStop = moveAndStop(engine, 0, -1);
  castFrame(engine, source, 600);
  castFrame(engine, source, 200);
  castFrame(engine, source, 200);

  const bolts = engine.enemyProjectiles.filter((entity) => entity.profileId === 'recall_scribe');
  assert.deepEqual(bolts.map((bolt) => bolt.targetSnapshot), stops);
  assert.notDeepEqual(bolts.at(-1).targetSnapshot, laterStop);

  engine.hostileAttackDirector.clear({ sources: [source], projectiles: engine.enemyProjectiles, reason: 'level-reset' });
  assert.equal(engine.enemyProjectiles.length, 0);
});

test('recall_scribe has bounded 0/1/2/3-plus stop fallbacks and clear drops the run history', () => {
  for (const count of [0, 1, 2, 3, 4]) {
    const { engine } = makeQuickEngine();
    engine.state = 'playing';
    engine.advanceLevelIfClear = () => {};
    const stops = [];
    for (let index = 0; index < count; index += 1) {
      stops.push(moveAndStop(engine, index % 2 === 0 ? 1 : 0, index % 2 === 0 ? 0 : 1));
    }
    const snapshot = { x: engine.player.x + 10, y: engine.player.y + 10 };
    const targets = fireRecall(engine, recallScribe()).map((bolt) => bolt.targetSnapshot);
    const selected = stops.length === 0 ? [snapshot] : stops.slice(-3);
    assert.deepEqual(targets, [
      selected[0],
      selected[1] ?? selected.at(-1),
      selected[2] ?? selected.at(-1)
    ], `${count} real stops`);
  }

  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  engine.advanceLevelIfClear = () => {};
  moveAndStop(engine, 1, 0);
  const source = recallScribe();
  engine.hostileAttackDirector.clear({ sources: [source], projectiles: engine.enemyProjectiles, reason: 'level-reset' });
  const snapshot = { x: engine.player.x + 10, y: engine.player.y + 10 };
  assert.deepEqual(fireRecall(engine, source).map((bolt) => bolt.targetSnapshot), [snapshot, snapshot, snapshot]);
});

test('runFrame discards a pending stop across paused and hidden lifecycle boundaries', () => withFrameClock((documentTarget) => {
  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  engine.advanceLevelIfClear = () => {};
  engine.renderer.render = () => {};

  engine.input.setVirtualMovement(1, 0);
  engine.runFrame(100);
  engine.setPaused(true);
  engine.runFrame(120);
  engine.setPaused(false);
  engine.runFrame(140);

  engine.input.setVirtualMovement(0, 1);
  engine.runFrame(160);
  documentTarget.visibilityState = 'hidden';
  engine.runFrame(180);
  engine.player.x += 160;
  engine.player.y += 80;
  documentTarget.visibilityState = 'visible';
  engine.runFrame(200);

  const snapshot = { x: engine.player.x + 10, y: engine.player.y + 10 };
  assert.deepEqual(fireRecall(engine, recallScribe()).map((bolt) => bolt.targetSnapshot), [snapshot, snapshot, snapshot]);
}));

test('stationary firing and wall contact do not invent stops, while returning records a new stop', () => {
  const { engine: stationary } = makeQuickEngine();
  stationary.state = 'playing';
  stationary.advanceLevelIfClear = () => {};
  stationary.input.setAssistedFire(true);
  stationary.update(20);
  stationary.update(20);
  stationary.input.setAssistedFire(false);
  stationary.player.x = 780;
  stationary.input.setVirtualMovement(1, 0);
  stationary.update(20);
  stationary.input.setVirtualMovement(0, 0);
  stationary.update(20);
  const fallback = { x: stationary.player.x + 10, y: stationary.player.y + 10 };
  assert.deepEqual(fireRecall(stationary, recallScribe()).map((bolt) => bolt.targetSnapshot), [fallback, fallback, fallback]);

  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  engine.advanceLevelIfClear = () => {};
  const first = moveAndStop(engine, 1, 0);
  const middle = moveAndStop(engine, -1, 0);
  const returned = moveAndStop(engine, 1, 0);
  assert.deepEqual(returned, first);
  assert.notDeepEqual(middle, first);
  assert.deepEqual(fireRecall(engine, recallScribe()).map((bolt) => bolt.targetSnapshot), [first, middle, returned]);
});

test('recall_scribe warns each frozen stop in oldest-first release order', () => {
  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  engine.advanceLevelIfClear = () => {};
  const stops = [moveAndStop(engine, 1, 0), moveAndStop(engine, 0, 1), moveAndStop(engine, -1, 0)];
  const source = recallScribe();
  const warning = (index) => source.attackTelegraphs.find((entry) => entry.actionIndex === index);
  const sourceCenter = () => ({ x: source.x + source.width / 2, y: source.y + source.height / 2 });

  castFrame(engine, source, 600);
  assert.deepEqual(source.attackTelegraphs.map((entry) => entry.actionIndex), [0]);
  assert.deepEqual(warning(0).targetSnapshot, stops[0]);
  assert.equal(warning(0).ageMs, 0);
  assert.equal(warning(0).chargeMs, 580);

  source.x += 30;
  castFrame(engine, source, 180);
  assert.deepEqual(source.attackTelegraphs.map((entry) => entry.actionIndex), [0, 1]);
  assert.equal(warning(0).ageMs, 180);
  assert.equal(warning(1).ageMs, 0);
  assert.equal(warning(1).chargeMs, 580);
  assert.deepEqual(warning(1).targetSnapshot, stops[1]);
  assert.deepEqual({ x: warning(0).x1, y: warning(0).y1 }, sourceCenter());

  source.y += 30;
  castFrame(engine, source, 180);
  assert.deepEqual(source.attackTelegraphs.map((entry) => entry.actionIndex), [0, 1, 2]);
  assert.equal(warning(2).ageMs, 0);
  assert.equal(warning(2).chargeMs, 580);
  assert.deepEqual(warning(2).targetSnapshot, stops[2]);
  const frozenAge = warning(1).ageMs;
  castFrame(engine, source, 0);
  assert.equal(warning(1).ageMs, frozenAge, 'world freeze does not advance warning charge');

  source.x += 30;
  castFrame(engine, source, 220);
  assert.deepEqual(source.attackTelegraphs.map((entry) => entry.actionIndex), [1, 2]);
  assert.equal(warning(1).ageMs, 400);
  assert.equal(warning(2).ageMs, 220);
  assert.equal(engine.enemyProjectiles.filter((entity) => entity.profileId === 'recall_scribe').length, 1);
  assert.deepEqual({ x: warning(1).x1, y: warning(1).y1 }, sourceCenter());

  source.y += 30;
  castFrame(engine, source, 180);
  assert.deepEqual(source.attackTelegraphs.map((entry) => entry.actionIndex), [2]);
  assert.equal(warning(2).ageMs, 400);
  assert.deepEqual({ x: warning(2).x1, y: warning(2).y1 }, sourceCenter());
  assert.equal(engine.enemyProjectiles.filter((entity) => entity.profileId === 'recall_scribe').length, 2);
  castFrame(engine, source, 180);
  assert.equal(source.attackTelegraphs.length, 0);
  assert.deepEqual(engine.enemyProjectiles.filter((entity) => entity.profileId === 'recall_scribe').map((entity) => entity.targetSnapshot), stops);
});
