import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { buildHiddenTrialStage, HIDDEN_TRIAL_SCORE_BONUS } from '../js/game/hidden-trial-system.js';
import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';
import { projectileIntersectsTarget } from '../js/game/combat-system.js';
import { updateHostileAttackEntity } from '../js/game/hostile-attack-system.js';

function largestCircularAngleGap(projectiles) {
  const angles = projectiles.map((entity) => Math.atan2(entity.vy, entity.vx)).sort((left, right) => left - right);
  return angles.reduce((largest, angle, index) => {
    const next = angles[(index + 1) % angles.length] + (index + 1 === angles.length ? Math.PI * 2 : 0);
    return Math.max(largest, next - angle);
  }, 0);
}

function makeFinalTrial() {
  const { engine, storage } = makeQuickEngine();
  engine.start('normal');
  // An explicit final-stage fixture, not evidence of reaching it from level 1.
  engine.level = 55;
  engine.runStage = 'hidden_trial';
  engine.hiddenTrialRun = { stage: 3, stageCount: 3, stake: 800, completed: false };
  engine.spawnHiddenTrialStage();
  return { engine, storage };
}

test('hidden final boss has its own current-and-past attack profile, not the ordinary seven-anchor rotation', () => {
  const { boss } = buildHiddenTrialStage(3);
  const profile = getHostileAttackProfile(boss);
  assert.equal(profile.id, 'rift_trial_anchor');
  assert.equal(getHostileAttackProfile(profile.id), profile);
  assert.deepEqual(profile.rotation, ['rift_echo', 'rift_crossfire']);
  assert.deepEqual(profile.patterns.rift_echo.actions.map((action) => action.params.targetRule), ['stop_history', 'stop_history', 'snapshot']);
  assert.ok(profile.patterns.rift_echo.actions.every((action) => action.atMs === 0), 'present and memories fire together after their warning');
  assert.equal(getHostileAttackProfile({ visualId: 'seventh_anchor' }).id, 'seventh_anchor', 'normal chapter boss is unchanged');
});

test('real hidden-stage update releases dedicated echo attacks through the shared budgeted director', () => {
  const { engine } = makeFinalTrial();
  const boss = engine.boss;
  const seen = new Set();
  let echoWarningCount = 0;
  for (let frame = 0; frame < 240 && seen.size === 0; frame += 1) {
    engine.input.setVirtualMovement(0, frame < 120 ? -1 : 1);
    engine.update(1000 / 60);
    engine.input.endFrame();
    if (boss.attackState?.patternId === 'rift_echo' && boss.attackState.phase === 'telegraph') {
      echoWarningCount = Math.max(echoWarningCount, boss.attackTelegraphs.length);
    }
    for (const entity of engine.enemyProjectiles) {
      if (entity.sourceId === boss.id) seen.add(entity.patternId);
    }
    assert.notEqual(engine.state, 'gameover');
  }
  assert.ok(seen.has('rift_echo'), `actual boss patterns: ${[...seen].join(', ')}`);
  assert.equal(echoWarningCount, 3, 'each past/current target needs its own warning');
  assert.equal(boss.pendingRiftTrial, undefined, 'do not re-enable the unbudgeted legacy AI alongside the director');
  assert.ok(engine.hostileAttackDirector.budget.reserved <= 22);
});

test('low-health final trial keeps its three minions while the real director releases both echo and the open ring', () => {
  const { engine } = makeFinalTrial();
  const boss = engine.boss;
  // This is a constructed final-stage encounter, not a claim that a player reached it
  // naturally. The player begins at normal health with no fixture-granted immunity;
  // later hit protection, if earned by taking damage, is ordinary game behavior.
  boss.health = 1500;
  assert.equal(engine.enemies.length, 3);
  assert.ok(boss.health / boss.maxHealth < 0.55);
  assert.equal(engine.player.health, engine.player.maxHealth);
  assert.equal(engine.player.invulnerableMs, 0);

  const patterns = new Set();
  let largestRing = 0;
  let largestRingGap = 0;
  let highestReservation = 0;
  for (let frame = 0; frame < 720 && engine.state === 'playing'; frame += 1) {
    engine.input.setVirtualMovement(frame < 180 ? 1 : frame < 360 ? 0 : -1, frame < 180 ? 0 : 1);
    engine.update(1000 / 60);
    engine.input.endFrame();
    const bossProjectiles = engine.enemyProjectiles.filter((entity) => entity.sourceId === boss.id);
    for (const entity of bossProjectiles) patterns.add(entity.patternId);
    const ring = bossProjectiles.filter((entity) => entity.patternId === 'rift_crossfire');
    largestRing = Math.max(largestRing, ring.length);
    if (ring.length === 12) largestRingGap = Math.max(largestRingGap, largestCircularAngleGap(ring));
    highestReservation = Math.max(highestReservation, engine.hostileAttackDirector.budget.reserved);
  }

  assert.deepEqual([...patterns].sort(), ['rift_crossfire', 'rift_echo']);
  assert.equal(largestRing, 12, 'the real low-health cast releases the authored twelve-projectile ring');
  assert.ok(largestRingGap >= 0.9, `the real ring leaves a ${largestRingGap.toFixed(3)} radian safety gap`);
  assert.ok(highestReservation <= 22, `shared threat reservation peaked at ${highestReservation}`);
});

test('real echo projectiles parry only their parry class while the present bolt is dodged by leaving its lane', () => {
  const { engine } = makeFinalTrial();
  // Interaction isolation: preserve the real boss/director/projectile/combat path,
  // while removing the three unrelated minions so their attacks cannot decide this check.
  engine.enemies = [];
  engine.boss.x = 620;
  engine.boss.y = 280;

  for (let frame = 0; frame < 180; frame += 1) {
    engine.input.setVirtualMovement(frame < 60 ? 1 : 0, frame < 60 ? 0 : 1);
    engine.update(1000 / 60);
    engine.input.endFrame();
  }

  const parryable = engine.enemyProjectiles.find((entity) => entity.sourceId === engine.boss.id
    && entity.patternId === 'rift_echo' && entity.counterKind === 'parry');
  const dodgeOnly = engine.enemyProjectiles.find((entity) => entity.sourceId === engine.boss.id
    && entity.patternId === 'rift_echo' && entity.counterKind === 'dodge');
  assert.ok(parryable && dodgeOnly, 'the actual echo release contains both counter classes');

  // Place the real player beside the released volley for one combat-knife sweep;
  // the knife itself is still created by normal input and resolved by GameEngine.
  engine.activeWeaponId = 'combat_knife';
  engine.player.x = parryable.x - 85;
  engine.player.y = dodgeOnly.y - 5;
  const healthBeforeDodge = engine.player.health;
  engine.input.setVirtualButton('Space', true);
  engine.processAttackInput();
  const counteringArc = engine.playerProjectiles.find((projectile) => projectile.parriesProjectiles);
  assert.ok(counteringArc, 'normal combat-knife input created the countering arc');
  assert.equal(projectileIntersectsTarget(counteringArc, parryable), true, 'the released parry-class bolt reaches the real knife arc');
  assert.equal(projectileIntersectsTarget(counteringArc, dodgeOnly), true, 'the released dodge-class bolt reaches that same knife arc');
  engine.handlePlayerProjectiles();

  assert.equal(engine.enemyProjectiles.includes(parryable), false, 'the parry-class echo is removed through the engine combat path');
  assert.equal(engine.enemyProjectiles.includes(dodgeOnly), true, 'a normal parry cannot delete the dodge-class present bolt');

  // Separate the player from the countering-arc placement before the real dodge
  // run. This is a 220ms forward projection of the same released bolt, so a
  // stationary player would meet its future trajectory rather than teleporting
  // onto the projectile's current rectangle.
  const dodgeLookaheadMs = 220;
  engine.player.x = dodgeOnly.x + dodgeOnly.vx * dodgeLookaheadMs / 1000;
  engine.player.y = dodgeOnly.y + dodgeOnly.vy * dodgeLookaheadMs / 1000;
  const startY = engine.player.y;
  const stationaryPlayer = { ...engine.player };
  const stationaryTrajectory = structuredClone(dodgeOnly);
  let stationaryHit = false;
  for (let frame = 0; frame < 18 && !stationaryHit; frame += 1) {
    updateHostileAttackEntity(stationaryTrajectory, 1000 / 60, stationaryPlayer, [engine.boss], {
      sources: [engine.boss], projectiles: [stationaryTrajectory], timeState: {}
    });
    stationaryHit = projectileIntersectsTarget(stationaryTrajectory, stationaryPlayer);
  }
  assert.equal(stationaryHit, true, 'without movement, this same released dodge bolt reaches the projected starting rectangle');
  engine.input.setVirtualMovement(0, 1);
  for (let frame = 0; frame < 90 && engine.state === 'playing'; frame += 1) {
    engine.update(1000 / 60);
    engine.input.endFrame();
  }
  assert.ok(engine.player.y > startY, 'actual movement left the bolt lane');
  assert.equal(engine.player.health, healthBeforeDodge, 'leaving the dodge path avoids damage without invulnerability');
});

test('runFrame freezes a live final-boss warning on pause and leaving the trial clears its director reservation', (t) => {
  const { engine } = makeFinalTrial();
  const previousRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  t.after(() => {
    if (previousRaf === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = previousRaf;
  });
  t.after(() => { engine.input.destroy(); });
  engine.renderer.render = () => {};

  let timestamp = 100;
  for (let frame = 0; frame < 30 && engine.boss.attackState?.phase !== 'telegraph'; frame += 1) {
    engine.input.setVirtualMovement(frame < 15 ? 1 : -1, 0);
    engine.frame(timestamp);
    timestamp += 50;
  }
  assert.equal(engine.boss.attackState?.phase, 'telegraph');
  const frozen = structuredClone({
    attackState: engine.boss.attackState,
    telegraphs: engine.boss.attackTelegraphs,
    projectiles: engine.enemyProjectiles,
    reservation: engine.hostileAttackDirector.budget.reserved
  });

  engine.input.setVirtualButton('Escape', true);
  engine.frame(timestamp);
  assert.equal(engine.paused, true);
  engine.frame(timestamp + 5000);
  assert.deepEqual({
    attackState: engine.boss.attackState,
    telegraphs: engine.boss.attackTelegraphs,
    projectiles: engine.enemyProjectiles,
    reservation: engine.hostileAttackDirector.budget.reserved
  }, frozen, 'paused frames must not age warnings, release projectiles, or alter reservations');

  engine.resume();
  assert.deepEqual(engine.input.getMovementVector(), { x: 0, y: 0 }, 'pause releases held virtual input before play resumes');
  engine.input.setVirtualMovement(1, 0);
  engine.frame(timestamp + 5050);
  assert.ok(engine.boss.attackState.elapsedMs > frozen.attackState.elapsedMs, 'a fresh post-resume movement advances the warning');

  engine.quit();
  assert.deepEqual({
    reservation: engine.hostileAttackDirector.budget.reserved,
    activeCast: engine.boss?.attackState?.castId ?? null,
    telegraphs: engine.boss?.attackTelegraphs?.length ?? 0
  }, {
    reservation: 0,
    activeCast: null,
    telegraphs: 0
  }, 'leaving a hidden trial must not retain a live director source or reservation');
  assert.equal(engine.enemyProjectiles.length, 0);
  assert.equal(engine.playerProjectiles.length, 0);
  engine.quit();
  assert.equal(engine.hostileAttackDirector.budget.reserved, 0, 'a repeated quit remains idempotently clear');
  engine.start('normal');
  assert.equal(engine.hostileAttackDirector.budget.reserved, 0, 'a new run has no carried hidden-trial reservation');
});

test('an actual finishing projectile triggers the hidden reward once and leaves no live boss', () => {
  const { engine, storage } = makeFinalTrial();
  // Isolate the last blow with adds already defeated and the boss at 5 HP.
  // Projectile creation, travel, damage, removal and the ending transition stay real.
  engine.enemies = [];
  engine.boss.health = 5;
  const beforeScore = engine.score;
  engine.input.setVirtualButton('Space', true);
  for (let frame = 0; frame < 600 && engine.state === 'playing'; frame += 1) {
    engine.update(1000 / 60);
    engine.input.endFrame();
  }
  assert.equal(engine.boss, null);
  assert.equal(engine.runStage, 'hidden_victory');
  assert.equal(engine.hiddenTrialRun.completed, true);
  assert.equal(engine.profile.hiddenTrial.clears, 1);
  assert.equal(engine.score, beforeScore + 300 + 55 * 20 + 800 + HIDDEN_TRIAL_SCORE_BONUS);
  assert.equal(JSON.parse(storage.getItem('prism-era-collection-profile-v1')).hiddenTrial.clears, 1);
  assert.equal(engine.completeHiddenTrial(), false);
  assert.equal(engine.profile.hiddenTrial.clears, 1);
});
