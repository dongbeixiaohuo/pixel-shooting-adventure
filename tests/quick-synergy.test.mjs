import assert from 'node:assert/strict';
import test from 'node:test';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { getQuickAttackProfile } from '../js/game/quick-attack-data.js';
import { guardianSignatureActive, QUICK_GUARDIANS, QUICK_PROGRESS_KEY, readQuickProgress } from '../js/game/quick-run-system.js';
import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';
import { buildEncounter } from '../js/game/encounter-system.js';
import { updateLiveBoss } from '../js/game/enemy-ai-system.js';
import { buildHiddenTrialStage, HIDDEN_TRIAL_STAGE_COUNT } from '../js/game/hidden-trial-system.js';
import { empowerBlade, createTimebreak } from '../js/game/timebreak.js';
import { fusionOf, sunPosition } from '../js/game/quick-synergy.js';
import { projectileIntersectsTarget } from '../js/game/combat-system.js';
import { updateProjectiles } from '../js/game/motion-system.js';
import { bladeNotice, CombatFeedback, drawCounterReady } from '../js/game/combat-feedback.js';
import { ParticleSystem } from '../js/game/particle-system.js';
import { requestBladeRecall } from '../js/game/signature-weapon-system.js';

function game(runs = 0) {
  const fixture = makeQuickEngine({ random: () => 0.42 });
  Object.assign(fixture.engine.quickProgress, { runs, tutorialComplete: true });
  fixture.engine.start('quick');
  return fixture;
}

function pick({ engine, ui }, id) {
  engine.quickRun.pack = 3;
  engine.enemies.length = 0;
  engine.advanceLevelIfClear(0);
  const option = ui.last.showQuickChoice[1].find(o => o.id === id);
  assert.equal(engine.chooseQuickUpgrade(id), true);
  assert.equal(engine.getSnapshot().quickRun.breaker.fusion, option.fusion?.name);
  return option;
}

function tick(engine, count = 1) {
  for (let i = 0; i < count; i++) {
    engine.update(50);
    engine.input.endFrame();
  }
}

function bossRoom(engine) {
  engine.quickRun.stage = 4;
  engine.level = 5;
  engine.spawnLevel();
  return engine.boss;
}

test('every pair previews its real fusion in either order and taking the third activates all three', () => {
  const ids = ['power', 'pierce', 'vitality'];
  for (const [a, b, name] of [['power', 'pierce', '雷火双星'], ['power', 'vitality', '巡日焰灵'], ['pierce', 'vitality', '镜返星雨']]) {
    for (const [one, two] of [[a, b], [b, a]]) {
      const f = game();
      assert.equal(pick(f, one).fusion, null);
      assert.equal(pick(f, two).fusion.name, name);
      assert.equal(pick(f, ids.find(id => id !== a && id !== b)).fusion.name, '三相共鸣');
      assert.equal(fusionOf(f.engine.quickRun.breaker).name, '三相共鸣');
      f.engine.restart();
      assert.equal(fusionOf(f.engine.quickRun.breaker), null);
    }
  }
});

test('specialising improves only the described properties and grants protection on release', () => {
  for (const tier of [2, 3]) {
    const meter = { ...createTimebreak(), power: tier, pierce: tier };
    for (let n = 1; n <= 5 - tier; n++) {
      const p = { damage: 10 };
      empowerBlade(meter, p);
      assert.equal(p.damage, n === 5 - tier ? 10 + 4 * (tier - 1) : 10);
      assert.equal(p.homingRange, 400);
      assert.equal(p.homingStrength, tier * 2);
    }
    const f = game();
    for (let n = 0; n < tier; n++) pick(f, 'vitality');
    const g = f.engine;
    g.player.invulnerableMs = 0;
    g.chargeTimebreak(5);
    tick(g, 4);
    assert.equal(g.player.invulnerableMs, 0);
    g.input.setVirtualMovement(1, 0);
    tick(g);
    assert.equal(g.quickRun.breaker.casts, 1);
    assert.ok(g.player.invulnerableMs >= tier * 400 - 100 && g.player.invulnerableMs <= tier * 400);
  }
});

test('stacking a path previews a retained bonus and the share card keeps the real choice order', () => {
  const f = game();
  pick(f, 'pierce');
  assert.equal(pick(f, 'power').retained, false);
  const last = pick(f, 'power');
  assert.equal(last.retained, true);
  assert.equal(last.fusion.name, '雷火双星');
  assert.equal(f.engine.getResultFeedback().arcade.path, '弧电 → 焰轮 → 焰轮');
});

test('every fourth fire blade creates one pair of seeking stars, independent of recall and boss charge', () => {
  const f = game();
  pick(f, 'power');
  pick(f, 'pierce');
  const g = f.engine, boss = bossRoom(g);
  const m = g.quickRun.breaker;
  g.input.setVirtualButton('Space', true);
  for (let n = 0; n < 22 && m.shots < 4; n++) {
    assert.equal(g.playerProjectiles.filter(p => p.spark).length, 0);
    tick(g);
  }
  const stars = g.playerProjectiles.filter(p => p.spark === 'twin');
  assert.equal(stars.length, 2);
  assert.notEqual(stars[0].vy, stars[1].vy);
  assert.ok(stars.every(p => p.homingStrength > 0 && p.triggered && !p.flare));
  for (const p of stars) Object.assign(p, { ageMs: 150, x: boss.x, y: boss.y });
  assert.equal(requestBladeRecall(stars), 0);
  g.playerProjectiles = stars;
  const before = [boss.health, m.bossHits, m.charge];
  g.handlePlayerProjectiles();
  assert.ok(boss.health < before[0]);
  assert.deepEqual([m.bossHits, m.charge], before.slice(1));
  assert.equal(g.playerProjectiles.length, 0);
});

test('sun fires on movement alone and uses world time for the orbit and cooldown', () => {
  const f = game();
  pick(f, 'power');
  pick(f, 'vitality');
  const g = f.engine;
  const now = g.worldTimeMs;
  const origin = sunPosition(g.player, now);
  tick(g, 25);
  assert.equal(g.playerProjectiles.length, 0);
  assert.deepEqual(sunPosition(g.player, g.worldTimeMs), origin);
  g.input.setVirtualMovement(1, 0);
  tick(g);
  assert.equal(g.playerProjectiles[0]?.spark, 'sun');
  assert.equal(g.attackOrdinal, 0);
  const firedAt = g.worldTimeMs, due = g.quickRun.breaker.sunAt;
  assert.equal(due, firedAt + 640);
  g.input.setVirtualMovement(0, 0);
  tick(g, 25);
  assert.equal(g.quickRun.breaker.sunAt, due);
  assert.equal(g.worldTimeMs, firedAt);
  g.input.setVirtualMovement(1, 0);
  tick(g, 15);
  assert.ok(g.quickRun.breaker.sunAt > due);
});

test('rapid dodges keep a single readable cue, preserving the counter, charge and priority HUD', () => {
  const { engine: g } = game();
  g.enemies = [];
  Object.assign(g.player, { x: 4, y: 60, width: 20, height: 20, invulnerableMs: 0 });
  g.dodgeMovementDistance = 18;
  g.enemyProjectiles = [30, 31].map(x => ({ owner: 'enemy', x, y: 64, width: 8, height: 8, damage: 20,
    ageMs: 200, lifeMs: 2000 }));
  g.handleEnemyDamage();
  assert.equal(g.perfectDodges, 2);
  assert.equal(g.player.counterWindowMs, 900);
  assert.equal(g.quickRun.breaker.charge, 5);
  const calls = [];
  const ctx = { save() {}, beginPath() {}, arc() {}, stroke() {}, fillRect() {}, restore() {},
    fillText(...args) { calls.push(args); } };
  drawCounterReady(ctx, g.player, g.quickRun.breaker);
  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /完美闪避.*反击/);
  assert.ok(calls[0][1] >= 52 && calls[0][2] > g.player.y + 45);
  bladeNotice(g, 0, 0, '召回');
  assert.match(g.message, /完美闪避/);
  g.messagePriorityMs = 0;
  bladeNotice(g, 0, 0, '折射反击');
  assert.equal(g.message, '折射反击');
  assert.equal(g.particles.floaters.length, 0);
  const other = { particles: g.particles };
  bladeNotice(other, 21, 60, '召回');
  assert.equal(g.particles.floaters[0].value, '召回');
});

test('mirror reacts to a block, a parry and a real timebreak, never twice in one window', () => {
  const f = game();
  pick(f, 'vitality');
  pick(f, 'pierce');
  const g = f.engine;
  const count = () => g.playerProjectiles.filter(p => p.spark === 'mirror').length;
  const p = g.player;
  p.invulnerableMs = 0;
  const shot = { owner: 'enemy', x: p.x + 6, y: p.y + 6, width: 8, height: 8, damage: 10 };
  g.enemyProjectiles.push({ ...shot });
  g.handleEnemyDamage();
  assert.equal(p.shieldCharges, 0);
  assert.equal(p.health, p.maxHealth);
  assert.equal(count(), 3);
  const parry = () => {
    g.enemyProjectiles.push({ ...shot });
    g.playerProjectiles.push({ ...shot, owner: 'player', parriesProjectiles: true, pierceLeft: 1 });
    g.handlePlayerProjectiles();
    assert.equal(g.enemyProjectiles.length, 0);
  };
  parry();
  assert.equal(count(), 3);
  g.worldTimeMs = g.time.worldTimeMs += 380;
  parry();
  assert.equal(count(), 6);
  g.playerProjectiles.length = 0;
  g.worldTimeMs = g.time.worldTimeMs += 380;
  g.chargeTimebreak(5);
  tick(g, 4);
  g.input.setVirtualMovement(1, 0);
  tick(g);
  assert.equal(count(), 3);
  assert.equal(g.quickRun.breaker.charge, 0);
});

test('a fast short-run blade hits a crossed target without adding phantom hits, including on a freeze', () => {
  const p = { x: 0, y: 20, width: 4, height: 4, vx: 800, vy: 0, ageMs: 0, lifeMs: 500 };
  const target = { x: 10, y: 18, width: 19, height: 19 };
  empowerBlade(createTimebreak(), p);
  updateProjectiles([p], 50, {});
  assert.equal(p.x, 40);
  assert.equal(projectileIntersectsTarget(p, target), true);
  assert.equal(projectileIntersectsTarget({ ...p, sweep: false }, target), false);
  assert.equal(projectileIntersectsTarget(p, { ...target, y: 24 }), false);
  assert.equal(projectileIntersectsTarget(p, { ...target, x: 44 }), false);
  assert.equal(projectileIntersectsTarget({ ...p, y: 60 }, { ...target, x: 30, y: 18 }), false);
  assert.equal(projectileIntersectsTarget({ ...p, y: 60 }, { ...target, x: 25, y: 42 }), true);
  updateProjectiles([p], 0, {});
  assert.equal(projectileIntersectsTarget(p, target), false);
  p.vx = -800;
  updateProjectiles([p], 50, {});
  assert.equal(projectileIntersectsTarget(p, target), true);
});

test('volley text totals damage separately per target and leaves the next volley readable', () => {
  const feedback = new CombatFeedback(), particles = new ParticleSystem();
  const a = { x: 20, y: 50, width: 30 }, b = { ...a };
  feedback.damageText(particles, a, 4.2, { sweep: true });
  feedback.damageText(particles, b, 4, { sweep: true });
  particles.update(210);
  feedback.damageText(particles, a, 3.4, { sweep: true, spark: 'twin' });
  assert.deepEqual(particles.floaters.map(f => f.value), ['-8', '-4']);
  particles.update(200);
  feedback.damageText(particles, a, 5, { sweep: true });
  assert.deepEqual(particles.floaters.map(f => f.value), ['-8', '-4', '-5']);
});

test('each guardian cancels an opening cast, pauses with the world, warns, then releases its complete signature', () => {
  for (const [runs, guardian] of QUICK_GUARDIANS.entries()) {
    const { engine: g } = game(runs);
    const b = bossRoom(g);
    const profile = getQuickAttackProfile(b);
    const move = profile.patterns[guardian.signature];
    const original = getHostileAttackProfile(guardian.visualId).patterns[guardian.signature];
    assert.equal(move.telegraphMs, original.telegraphMs);
    assert.equal(move.repeatTelegraphScale, 1);
    assert.equal(b.maxHealth, 350);
    assert.equal(b.awakenAt, 0.75);
    g.input.setVirtualMovement(0, 1);
    tick(g, 9);
    b.health = b.maxHealth * b.awakenAt;
    tick(g);
    assert.equal(b.phase, 1);
    assert.equal(b.attackState.patternId, profile.rotation[0]);
    b.health--;
    tick(g);
    assert.equal(b.phase, 2);
    assert.equal(guardianSignatureActive(b), true);
    assert.equal(b.attackState.patternId, null);
    assert.equal(b.attackTelegraphs.length, 0);
    g.input.setVirtualMovement(0, 0);
    tick(g, 18);
    assert.equal(b.attackState.phaseTransitionMs, 700);
    assert.equal(g.enemyProjectiles.length, 0);
    g.input.setVirtualMovement(0, -1);
    for (let i = 0; i < 20 && b.attackState.phase === 'cooldown'; i++) tick(g);
    assert.equal(b.attackState.patternId, guardian.signature);
    assert.equal(b.attackState.phase, 'telegraph');
    assert.ok(b.attackTelegraphs.length);
    const start = g.worldTimeMs;
    g.input.setVirtualMovement(0, 1);
    for (let i = 0; i < 26 && b.attackState.phase === 'telegraph'; i++) {
      assert.equal(g.enemyProjectiles.length, 0);
      tick(g);
    }
    assert.ok(g.worldTimeMs - start >= move.telegraphMs);
    assert.equal(b.attackState.phase, 'release');
    g.input.setVirtualMovement(0, -1);
    for (let i = 0; i < 18 && b.attackState.phase === 'release'; i++) tick(g);
    assert.equal(b.attackState.phase, 'recover');
    assert.equal(guardianSignatureActive(b), true);
    assert.equal(guardianSignatureActive({ ...b, attackState: { patternId: 'needle_rain' } }), false);
    assert.equal(b.attackState.firedActionIndexes.length, move.actions.length);
    assert.ok(g.enemyProjectiles.some(p => p.hostileAttack));
  }
});

test('final hit wins over simultaneous contact, saves one local seal and predicts the next guardian', () => {
  const { engine: g, ui, storage } = game();
  for (let i = 0; i < 4; i++) {
    const boss = bossRoom(g);
    assert.equal(boss.visualId, QUICK_GUARDIANS[i % 3].visualId);
    g.player.health = 1;
    g.player.invulnerableMs = 0;
    g.enemyProjectiles.push({ x: g.player.x, y: g.player.y, width: 10, height: 10, damage: 50 });
    g.playerProjectiles.push({ x: boss.x, y: boss.y, width: 10, height: 10, damage: 9999, pierceLeft: 1 });
    g.handleCollisions();
    g.advanceLevelIfClear(0);
    assert.equal(g.runStage, 'quick_victory');
    const result = ui.last.showGameOver[3].arcade;
    assert.equal(result.guardian, boss.name);
    assert.equal(result.next, i + 1);
    assert.equal(Boolean(result.newSeal), i < 3);
    assert.equal(result.seals.length, Math.min(i + 1, 3));
    assert.equal(g.getSnapshot().quickRun.breaker.finale.left, 1100);
    result.seals.length = 0;
    assert.deepEqual(readQuickProgress(storage).seals, g.quickProgress.seals);
    assert.equal(g.quickProgress.seals.length, Math.min(i + 1, 3));
    g.restart();
    assert.equal(g.getSnapshot().quickRun.breaker.finale, null);
  }
});

test('no false seal for an introductory guardian, a defeat, or a test run, including old and malformed saves', () => {
  const { engine: g, storage, ui } = game();
  const id = QUICK_GUARDIANS[0].visualId;
  storage.setItem(QUICK_PROGRESS_KEY, JSON.stringify({ seals: [id, null, id, 'other'] }));
  assert.deepEqual(readQuickProgress(storage).seals, [id]);
  g.quickRun.combatPacing = false;
  assert.equal(bossRoom(g).intro, true);
  g.defeatBoss();
  g.advanceLevelIfClear(0);
  assert.deepEqual(readQuickProgress(storage).seals, []);
  g.restart();
  bossRoom(g);
  g.finishQuickRun(false);
  assert.deepEqual(readQuickProgress(storage).seals, []);
  assert.equal(ui.last.showGameOver[3].arcade.victory, false);
  g.restart();
  bossRoom(g);
  g.testModes.tainted = true;
  g.defeatBoss();
  g.advanceLevelIfClear(0);
  assert.equal(ui.last.showGameOver[3].arcade, null);
  assert.deepEqual(readQuickProgress(storage).seals, []);
});

test('the live director covers every authored family and the endless generic boss retains its fallback', () => {
  const inspect = ({ enemies, boss }) => {
    for (const e of enemies) if (e.familyMechanic) assert.ok(getHostileAttackProfile(e), e.type);
    if (boss && boss.visualId !== 'theme_boss') assert.ok(getHostileAttackProfile(boss), boss.visualId);
  };
  for (const mode of ['normal', 'survival']) {
    for (let level = 1; level <= 60; level++) inspect(buildEncounter({ level, mode }));
  }
  for (let stage = 1; stage <= HIDDEN_TRIAL_STAGE_COUNT; stage++) inspect(buildHiddenTrialStage(stage));
  const { engine } = game();
  const { boss, theme } = buildEncounter({ level: 60, mode: 'survival' });
  const enemyProjectiles = [], enemies = [];
  boss.fireCooldownMs = boss.summonCooldownMs = 0;
  updateLiveBoss({ boss, theme, enemyProjectiles, enemies, player: engine.player, threat: engine.threat,
    level: 60, deltaMs: 16, worldTimeMs: 16, hasHostileAttackProfile: getHostileAttackProfile });
  assert.ok(enemyProjectiles.length > 0);
  assert.equal(enemies.length, 1);
});
