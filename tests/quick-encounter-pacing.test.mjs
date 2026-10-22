import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { updateProjectiles } from '../js/game/motion-system.js';
import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';

function startStage(stage) {
  const { engine } = makeQuickEngine();
  engine.start('quick');
  engine.skipTutorial();
  engine.quickRun.stage = stage;
  engine.quickRun.pack = 0;
  engine.level = [1, 2, 3, 5][stage - 1];
  engine.spawnLevel();
  return engine;
}

test('each short-run wave introduces just one counter with a lone opening enemy', () => {
  for (const [index, counter] of ['dodge', 'parry', 'reposition'].entries()) {
    const engine = startStage(index + 1);
    assert.equal(engine.enemies.length, 1, 'learn the threat before the group variation');
    const profile = engine.hostileAttackDirector.profileLookup(engine.enemies[0]);
    const counters = new Set(Object.values(profile.patterns).flatMap((p) => p.actions.map((a) => a.counterKind)));
    assert.deepEqual([...counters], [counter]);
    assert.equal(profile.phases.length, 0);
  }
});

test('cleared packs advance immediately but only the final pack grants one safe upgrade', () => {
  const engine = startStage(1);
  const score = engine.score;
  for (let pack = 0; pack < 4; pack += 1) {
    assert.equal(engine.quickRun.pack, pack);
    assert.ok(engine.enemies.length > 0 && engine.enemies.length <= 4);
    engine.enemies = [];
    engine.enemyProjectiles.push({ hostileAttack: true, damage: 999 });
    engine.advanceLevelIfClear(0);
    assert.equal(engine.enemyProjectiles.length, 0);
    assert.equal(engine.quickRun.awaitingChoice, pack === 3);
    assert.equal(engine.quickRun.stage, 1);
    assert.equal(engine.score, score, 'arrival itself is not an earned kill');
  }
  assert.equal(engine.chooseQuickUpgrade('pierce'), true);
  assert.equal(engine.quickRun.stage, 2);
  assert.equal(engine.quickRun.pack, 0);
  assert.equal(engine.enemies.length, 1);
  assert.equal(engine.chooseQuickUpgrade('pierce'), false);
});

test('reinforcements stay away from the player and remain frozen until the next action', () => {
  for (const [x, y] of [[5, 30], [755, 30], [755, 545], [5, 545], [390, 290]]) {
    const engine = startStage(1);
    engine.player.x = x;
    engine.player.y = y;
    engine.enemies = [];
    engine.update(16);
    assert.equal(engine.quickRun.awaitingChoice, false);
    for (const enemy of engine.enemies) {
      assert.ok(Math.hypot(enemy.x + enemy.width / 2 - x - engine.player.width / 2,
        enemy.y + enemy.height / 2 - y - engine.player.height / 2) >= 250);
      assert.ok(enemy.x >= 0 && enemy.x + enemy.width <= 800);
      assert.ok(enemy.y >= 28 && enemy.y + enemy.height <= 572);
    }
    const before = engine.enemies.map((e) => [e.x, e.y, e.attackState]);
    const worldMs = engine.worldTimeMs;
    engine.update(60000);
    assert.equal(engine.worldTimeMs, worldMs);
    assert.deepEqual(engine.enemies.map((e) => [e.x, e.y, e.attackState]), before);
    assert.equal(engine.enemyProjectiles.length, 0);
  }
});

test('Boss shows three separate attacks before its combination even after a health phase jump', () => {
  const engine = startStage(4);
  const director = engine.hostileAttackDirector;
  const boss = engine.boss;
  const profile = director.profileLookup(boss);
  assert.equal(profile.phases.length, 0, 'damage must not skip the introductory sequence');
  assert.equal(boss.maxHealth, 350, 'keep the normal forest Boss health, no duration padding');
  const projectiles = [];
  const seen = [];
  let worldTimeMs = 0;
  director.setBossMode(true);
  for (let frame = 0; frame < 1600 && seen.length < 4; frame += 1) {
    worldTimeMs += 50;
    director.update({ sources: [boss], player: engine.player, projectiles, deltaMs: 50, worldTimeMs,
      onCue: ({ stage }) => {
        if (stage !== 'telegraph') return;
        const current = profile.patterns[boss.attackState.patternId];
        seen.push(new Set(current.actions.map((a) => a.counterKind)));
        if (seen.length <= 3) assert.equal(projectiles.filter((p) => !p.expired && p.collides).length, 0,
          'earlier attacks must be gone before a different introductory attack begins');
      }
    });
    if (frame === 10) boss.health = 1;
    updateProjectiles(projectiles, 50, engine.player, {
      targets: [boss], onExpire: (entity) => director.onEntityRemoved(entity)
    });
  }
  assert.deepEqual(seen.slice(0, 3).map((s) => [...s]), [['parry'], ['dodge'], ['reposition']]);
  assert.equal(boss.attackState.patternId, 'crossfire', 'the combination starts only after the solos');
});

test('HUD snapshot carries the current pack and a concrete counter hint without live state', () => {
  const engine = startStage(2);
  const snapshot = engine.getSnapshot();
  assert.equal(snapshot.quickRun.pack, 1);
  assert.equal(snapshot.quickRun.totalPacks, 4);
  assert.match(snapshot.quickRun.hint, /空心.*投刃/);
  snapshot.quickRun.pack = 99;
  assert.equal(engine.quickRun.pack, 0);
});

test('both quick Boss beam axes are warned at the same locked point as their actual damage', () => {
  const engine = startStage(4);
  const boss = engine.boss;
  const director = engine.hostileAttackDirector;
  const projectiles = [];
  const frame = { sources: [boss], player: engine.player, projectiles, deltaMs: 50 };
  director.update(frame);
  boss.attackState.cooldownMs = 0;
  boss.attackState.rotationIndex = 1;
  director.update(frame);
  const warnings = structuredClone(boss.attackTelegraphs);
  assert.equal(warnings.length, 2, 'the vertical arm must not be invisible until it hits');
  assert.ok(warnings.every((warning) => warning.counterKind === 'dodge' && warning.width <= 2));
  // Real enemies move while winding up. The captured cross must not silently follow them.
  boss.x -= 50;
  boss.y += 80;
  engine.player.y += 60;
  for (let n = 0; n < 40 && projectiles.length === 0; n += 1) director.update(frame);
  assert.equal(projectiles.length, 2);
  for (const beam of projectiles) {
    const shape = beam.collisionShapes[0];
    assert.ok(warnings.some((w) => Math.abs(w.x1 - shape.x1) < 0.01 && Math.abs(w.y1 - shape.y1) < 0.01
      && Math.abs(w.x2 - shape.x2) < 0.01 && Math.abs(w.y2 - shape.y2) < 0.01));
  }
});

test('the learned Boss combination overlaps two independently warned counter types', () => {
  const engine = startStage(4);
  const boss = engine.boss;
  const director = engine.hostileAttackDirector;
  director.setBossMode(true);
  const projectiles = [];
  const warnings = [];
  let combined = false;
  for (let n = 0; n < 1800 && !combined; n += 1) {
    director.update({ sources: [boss], player: engine.player, projectiles, deltaMs: 25,
      onCue: ({ stage, counterKind }) => {
        if (stage === 'telegraph') warnings.push({ counterKind, geometry: structuredClone(boss.attackTelegraphs) });
      }
    });
    updateProjectiles(projectiles, 25, engine.player, { targets: [boss], onExpire: (entity) => director.onEntityRemoved(entity) });
    const active = projectiles.filter((p) => !p.expired && p.collides);
    combined = active.some((p) => p.counterKind === 'parry') && active.some((p) => p.counterKind === 'dodge');
  }
  assert.equal(combined, true);
  assert.deepEqual(warnings.slice(0, 5).map((w) => w.counterKind), ['parry', 'dodge', 'reposition', 'parry', 'dodge']);
  assert.equal(warnings[3].geometry[0].kind, 'cone');
  assert.equal(warnings[4].geometry.length, 2);
});

test('all packs keep their authored counts and single-counter identity without changing long modes', () => {
  for (const [index, counts] of [[1, 2, 3, 4], [1, 2, 3, 4], [1, 1, 2, 2]].entries()) {
    const engine = startStage(index + 1);
    for (const count of counts) {
      assert.equal(engine.enemies.length, count);
      for (const enemy of engine.enemies) {
        const profile = engine.hostileAttackDirector.profileLookup(enemy);
        assert.equal(Object.isFrozen(profile), true);
        const counters = new Set(Object.values(profile.patterns).flatMap((p) => p.actions.map((a) => a.counterKind)));
        assert.deepEqual([...counters], [['dodge'], ['parry'], ['reposition']][index]);
      }
      engine.enemies = [];
      engine.advanceLevelIfClear(0);
    }
    assert.equal(engine.quickRun.awaitingChoice, true);
    for (const mode of ['normal', 'survival']) {
      engine.start(mode);
      assert.equal(engine.quickRun, null);
      assert.ok(engine.enemies.every((e) => engine.hostileAttackDirector.profileLookup(e) === getHostileAttackProfile(e)));
      assert.equal(engine.hostileAttackDirector.budget.reserved, 0);
    }
  }
});

test('the frame pause gate cannot advance a cleared pack, and restart discards its progress', (t) => {
  const oldRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  t.after(() => { globalThis.requestAnimationFrame = oldRaf; });
  const engine = startStage(2);
  engine.renderer.render = () => {};
  engine.enemies = [];
  engine.setPaused(true);
  const pausedAt = engine.quickRun.activeMs;
  engine.frame(100);
  engine.frame(61000);
  assert.equal(engine.quickRun.pack, 0);
  assert.equal(engine.quickRun.activeMs, pausedAt);
  engine.resume();
  engine.frame(61050);
  assert.equal(engine.quickRun.pack, 1);
  engine.quit();
  engine.advanceLevelIfClear(100000);
  assert.equal(engine.state, 'menu');
  engine.start('quick');
  assert.equal(engine.quickRun.pack, 0);
  assert.equal(engine.quickRun.stage, 1);
  assert.equal(engine.quickRun.choices.length, 0);
  assert.equal(engine.quickRun.combatPacing, true, 'skipping or completing the lesson unlocks replay pacing next run');
  assert.equal(engine.enemies.length, 4);
});
