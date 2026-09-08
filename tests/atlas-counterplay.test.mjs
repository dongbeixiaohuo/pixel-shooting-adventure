import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';
import { hostileAttackIntersectsRect } from '../js/game/hostile-attack-system.js';
import { projectileIntersectsTarget } from '../js/game/combat-system.js';

const STEP_MS = 1000 / 60;

function makeAtlasScene(t, { healthRatio, y, x = 440, fire = true }) {
  const { engine } = makeQuickEngine({ random: () => 0.5 });
  t.after(() => engine.input.destroy());
  engine.start('normal');
  // Isolate the actual level-40 boss and its authored phase. This is not a
  // natural campaign arrival or a full encounter with its accompanying minions.
  engine.level = 40;
  engine.spawnLevel();
  engine.enemies = [];
  engine.boss.health = engine.boss.maxHealth * healthRatio;
  Object.assign(engine.player, { x, y });
  assert.equal(getHostileAttackProfile(engine.boss).id, 'atlas_gatekeeper');
  assert.equal(engine.player.health, 100);
  assert.equal(engine.player.invulnerableMs, 0);
  assert.equal(engine.player.shieldCharges, 0);
  // The stationary controls use real fire; the later cases use movement.
  // Never advance a frozen world by injecting a time multiplier.
  engine.input.setVirtualButton('Space', fire);
  return engine;
}

function tick(engine) {
  engine.update(STEP_MS);
  engine.input.endFrame();
}

function warningLine(warning) {
  return { type: 'line', x1: warning.x1, y1: warning.y1, x2: warning.x2, y2: warning.y2, width: warning.dangerWidth };
}

test('moving into the advertised Atlas gap lets the actual wall pass, while staying outside takes wall damage', (t) => {
  const results = [];
  for (const reposition of [false, true]) {
    const engine = makeAtlasScene(t, { healthRatio: 1, y: 360 });
    let warning;
    let wall;
    let overlapped = false;
    let crossed = false;
    let moved = false;
    let initialHits;

    for (let frame = 0; frame < 600 && engine.state === 'playing'; frame += 1) {
      warning ??= engine.boss.attackTelegraphs?.find((item) => Number.isFinite(item.gapStartY) && Number.isFinite(item.gapEndY));
      const targetY = warning ? (warning.gapStartY + warning.gapEndY - engine.player.height) / 2 : null;
      engine.input.setVirtualMovement(0, reposition && targetY !== null && engine.player.y > targetY ? -1 : 0);
      const previousY = engine.player.y;
      tick(engine);
      moved ||= engine.player.y < previousY;
      if (!wall) {
        wall = engine.enemyProjectiles.find((entity) => entity.visualKind === 'atlas_advancing_gate');
        if (wall) initialHits = wall.remainingHits;
      }
      if (wall) {
        overlapped ||= wall.x < engine.player.x + engine.player.width && wall.x + wall.width > engine.player.x;
        crossed = overlapped && wall.x + wall.width < engine.player.x;
      }
      if (engine.player.health < 100 || crossed) break;
    }

    assert.ok(warning && wall, 'the real director must warn and release its advancing gate');
    assert.equal(wall.sourceId, engine.boss.id);
    assert.equal(wall.counterKind, 'reposition');
    assert.equal(overlapped, true, 'a far-away wall is not evidence that its gap is safe');
    assert.equal(wall.patternId, 'advancing_gate');
    assert.ok(engine.enemyProjectiles.every((entity) => entity.patternId === 'advancing_gate'), 'no later laser can decide this check');
    assert.ok(engine.player.x + engine.player.width < engine.boss.x, 'boss contact cannot explain damage');
    if (reposition) {
      assert.equal(moved, true, 'the player must reach the gap using actual input, not a coordinate rewrite');
      assert.ok(engine.player.y >= warning.gapStartY);
      assert.ok(engine.player.y + engine.player.height <= warning.gapEndY);
      assert.equal(crossed, true, 'the entire live wall must pass the player before success');
      assert.ok(engine.enemyProjectiles.includes(wall) && !wall.expired && !wall.removed && wall.lifeMs > 0,
        'an expired or removed wall cannot prove safe passage');
      assert.equal(engine.player.health, 100);
      assert.equal(engine.player.invulnerableMs, 0, 'the safe passage is not protected by hit immunity');
    } else {
      assert.equal(moved, false);
      assert.equal(engine.player.health, 100 - wall.damagePerHit);
      assert.equal(wall.remainingHits, initialHits - 1, 'the gate must actually spend its damage hit');
    }
    results.push(engine.player.health);
  }
  assert.ok(results[0] < results[1]);
});

test('the natural Atlas return gate crosses the player safely only after moving into its warned gap', (t) => {
  for (const reposition of [false, true]) {
    const engine = makeAtlasScene(t, { healthRatio: 0.25, x: 200, y: 360, fire: false });
    const patterns = new Set();
    let warning;
    let wall;
    let initialHits;
    let overlapped = false;
    let crossed = false;

    for (let frame = 0; frame < 1000 && engine.state === 'playing'; frame += 1) {
      if (!warning && engine.boss.attackState?.patternId === 'return_gate') {
        const candidate = engine.boss.attackTelegraphs.find((item) => Number.isFinite(item.gapStartY));
        if (candidate) warning = structuredClone(candidate);
      }
      const targetY = warning ? (warning.gapStartY + warning.gapEndY - engine.player.height) / 2 : null;
      // Both controls keep time moving without shooting away the low-health
      // fixture boss. Only the responding player also moves toward the gap.
      engine.input.setVirtualMovement(frame % 2 ? 1 : -1, reposition && targetY !== null && engine.player.y > targetY ? -1 : 0);
      tick(engine);
      for (const entity of engine.enemyProjectiles) patterns.add(entity.patternId);
      if (!wall) {
        wall = engine.enemyProjectiles.find((entity) => entity.visualKind === 'atlas_return_gate');
        if (wall) initialHits = wall.remainingHits;
      }
      if (wall) {
        overlapped ||= wall.x < engine.player.x + engine.player.width && wall.x + wall.width > engine.player.x;
        crossed = overlapped && wall.x > engine.player.x + engine.player.width;
      }
      if (engine.player.health < 100 || crossed) break;
    }

    assert.deepEqual([...patterns], ['advancing_gate', 'gap_laser', 'return_gate'], 'do not skip the real opening gate and gap laser');
    assert.ok(warning && wall);
    assert.equal(wall.sourceId, engine.boss.id);
    assert.equal(wall.direction, 'right');
    assert.equal(wall.counterKind, 'reposition');
    assert.equal(wall.gapCenter, (warning.gapStartY + warning.gapEndY) / 2);
    assert.equal(wall.gapSize, warning.gapEndY - warning.gapStartY);
    assert.equal(overlapped, true);
    assert.ok(engine.player.x + engine.player.width < engine.boss.x);
    if (reposition) {
      assert.ok(engine.player.y < 360, 'actual input moved the player, not fixture placement');
      assert.ok(engine.player.y >= warning.gapStartY && engine.player.y + engine.player.height <= warning.gapEndY);
      assert.equal(crossed, true);
      assert.ok(engine.enemyProjectiles.includes(wall) && !wall.expired && !wall.removed && wall.lifeMs > 0);
      assert.equal(engine.player.health, 100);
      assert.equal(engine.player.invulnerableMs, 0);
      assert.equal(wall.remainingHits, initialHits);
    } else {
      assert.equal(engine.player.y, 360);
      assert.equal(engine.player.health, 100 - wall.damagePerHit);
      assert.equal(wall.remainingHits, initialHits - 1);
    }
  }
});

test('Atlas marker parry leaves the laser live, and adding a real sidestep avoids both', (t) => {
  for (const response of ['none', 'parry', 'parry-and-dodge']) {
    const parry = response !== 'none';
    const engine = makeAtlasScene(t, { healthRatio: 0.5, x: 610, y: 305, fire: false });
    // Both cases receive the same ordinary level-1 melee weapon as an explicit
    // interaction fixture, not a claim it was earned in this isolated run.
    engine.unlockedWeapons.push('combat_knife');
    engine.activeWeaponId = 'combat_knife';
    let marker;
    let initialHits;
    let beam;
    let beamWarning;

    for (let frame = 0; frame < 500 && engine.state === 'playing'; frame += 1) {
      // Step upward within the moving wall's still-open gap; leaving that gap
      // downward while the wall overlaps would trade the laser for wall damage.
      const dodge = response === 'parry-and-dodge' && marker && engine.player.y > 285;
      engine.input.setVirtualMovement(dodge ? 0 : frame % 2 ? 1 : -1, dodge ? -1 : 0);
      tick(engine);
      if (!marker) {
        marker = engine.enemyProjectiles.find((entity) => entity.visualKind === 'atlas_gap_marker');
        if (marker) {
          initialHits = marker.remainingHits;
          beamWarning = structuredClone(engine.boss.attackTelegraphs.find((warning) => warning.counterKind === 'dodge'));
          assert.ok(beamWarning);
          assert.equal(hostileAttackIntersectsRect({ collisionShapes: [warningLine(beamWarning)] }, engine.player), true);
          assert.equal(engine.player.health, 100, 'the marker is reached without earlier damage or earned hit immunity');
          assert.equal(engine.player.invulnerableMs, 0);
          assert.equal(marker.counterKind, 'parry');
          assert.ok(marker.lifeMs > 0 && !marker.expired && !marker.removed);
          if (parry) {
            const lifeBefore = marker.lifeMs;
            engine.input.setVirtualButton('Space', true);
            engine.processAttackInput();
            const arc = engine.playerProjectiles.find((entity) => entity.parriesProjectiles);
            assert.ok(arc, 'ordinary attack input creates the knife arc');
            assert.equal(projectileIntersectsTarget(arc, marker), true, 'the actual knife must reach the released marker');
            engine.handlePlayerProjectiles();
            assert.equal(engine.enemyProjectiles.includes(marker), false);
            assert.equal(marker.remainingHits, initialHits, 'a parry removes the bolt without spending a player damage hit');
            assert.equal(marker.lifeMs, lifeBefore, 'the bolt was not removed by aging it out');
            assert.equal(engine.player.health, 100);
            engine.input.setVirtualButton('Space', false);
          }
        }
      }
      beam ??= engine.enemyProjectiles.find((entity) => entity.visualKind === 'atlas_gap_laser');
      if (beam && !engine.enemyProjectiles.includes(beam)) break;
    }

    assert.ok(marker && beam, 'both actions must be genuinely released, including after the parry');
    assert.equal(marker.sourceId, engine.boss.id);
    assert.equal(beam.sourceId, marker.sourceId);
    assert.equal(beam.castId, marker.castId, 'do not substitute a later unrelated laser');
    assert.equal(beam.counterKind, 'dodge');
    assert.equal(beam.expired, true);
    assert.ok(Math.abs(beam.ageMs - getHostileAttackProfile(engine.boss).patterns.gap_laser.actions[1].params.activeMs) < 0.000001,
      'observe the authored active lifetime, allowing only floating-point accumulation error');
    assert.equal(engine.enemyProjectiles.includes(marker), false);
    if (response === 'parry-and-dodge') {
      assert.ok(engine.player.y <= 285);
      assert.equal(hostileAttackIntersectsRect({ collisionShapes: [warningLine(beamWarning)] }, engine.player), false);
      assert.equal(marker.remainingHits, initialHits);
      assert.equal(beam.remainingHits, 1);
      assert.equal(engine.player.health, 100);
      assert.equal(engine.player.invulnerableMs, 0);
    } else if (parry) {
      assert.equal(marker.remainingHits, initialHits);
      assert.equal(beam.remainingHits, 0, 'standing in the later laser still requires a dodge, not just the earlier parry');
      assert.equal(engine.player.health, 100 - beam.damagePerHit);
    } else {
      assert.equal(marker.remainingHits, initialHits - 1, 'without a knife sweep, this same kind of bolt really hits');
      assert.equal(engine.player.health, 100 - marker.damagePerHit);
    }
  }
});

test('the real Atlas gap laser damages its warned lane, while an input-driven sidestep avoids its complete active window', (t) => {
  const results = [];
  for (const dodge of [false, true]) {
    const engine = makeAtlasScene(t, { healthRatio: 0.5, y: 290 });
    let warned = false;
    let lastBeamWarning;
    let beam;
    let observedActiveFrames = 0;
    let liveGateAtRelease = false;
    for (let frame = 0; frame < 480 && engine.state === 'playing'; frame += 1) {
      const visibleWarning = engine.boss.attackState?.patternId === 'gap_laser'
        && engine.boss.attackTelegraphs.find((warning) => warning.counterKind === 'dodge');
      if (visibleWarning) {
        lastBeamWarning = structuredClone(visibleWarning);
        if (!warned) {
          assert.equal(hostileAttackIntersectsRect({ collisionShapes: [warningLine(lastBeamWarning)] }, engine.player), true,
            'the observed warning geometry must actually threaten the starting rectangle');
        }
        warned = true;
      }
      engine.input.setVirtualMovement(0, dodge && warned && engine.player.y < 350 ? 1 : 0);
      tick(engine);
      const released = engine.enemyProjectiles.find((entity) => entity.visualKind === 'atlas_gap_laser');
      if (!beam && released) {
        beam = released;
        const visibleLine = warningLine(lastBeamWarning);
        assert.equal(beam.collisionShapes.length, 1);
        assert.equal(beam.collisionShapes[0].type, 'line');
        for (const field of ['x1', 'y1', 'x2', 'y2', 'width']) {
          assert.ok(Math.abs(beam.collisionShapes[0][field] - visibleLine[field]) < 0.000001,
            `actual beam ${field} must match its last visible warning`);
        }
        assert.equal(hostileAttackIntersectsRect({ collisionShapes: [visibleLine] }, engine.player), !dodge,
          'the actual sidestep must leave the warned danger line, while the control remains inside');
        liveGateAtRelease = engine.enemyProjectiles.some((entity) => entity.visualKind === 'atlas_advancing_gate'
          && entity.sourceId === beam.sourceId && !entity.removed && !entity.expired);
      }
      if (released) observedActiveFrames += 1;
      if (beam && !engine.enemyProjectiles.includes(beam)) break;
    }

    assert.equal(warned, true);
    assert.ok(beam, 'do not call a missing laser successfully dodged');
    assert.equal(liveGateAtRelease, true, 'the laser must follow its actual surviving gate');
    assert.equal(beam.counterKind, 'dodge');
    assert.ok(observedActiveFrames > 1, 'inspect more than the release frame');
    assert.equal(beam.expired, true, 'observe the full beam lifetime, not just the warning');
    assert.equal(engine.enemyProjectiles.includes(beam), false);
    assert.ok(engine.player.x + engine.player.width < engine.boss.x);
    if (dodge) {
      assert.ok(engine.player.y >= 350);
      assert.equal(engine.player.health, 100);
      assert.equal(engine.player.invulnerableMs, 0);
      assert.equal(beam.remainingHits, 1, 'the single-hit laser expires without touching the dodging player');
    } else {
      assert.equal(engine.player.y, 290);
      assert.equal(engine.player.health, 100 - beam.damagePerHit);
      assert.equal(beam.remainingHits, 0, 'stationary control consumes the actual beam hit');
    }
    results.push(engine.player.health);
  }
  assert.ok(results[0] < results[1]);
});
