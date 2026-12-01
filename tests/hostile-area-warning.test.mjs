import test from 'node:test';
import assert from 'node:assert/strict';
import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';
import { HostileAttackDirector, updateHostileAttackEntity, hostileAttackIntersectsRect } from '../js/game/hostile-attack-system.js';
import { updateProjectiles } from '../js/game/motion-system.js';

function startCast(profileId, patternId) {
  const profile = getHostileAttackProfile(profileId);
  const source = { id: profileId, attackProfileId: profileId, x: 600, y: 260, w: 40, h: 40,
    health: 1, maxHealth: 100, damage: 20, attackTelegraphs: [] };
  const frame = { sources: [source], player: { x: 170, y: 140, w: 20, h: 20 }, projectiles: [], deltaMs: 0,
    timeState: { playerAttackCount: 1, actionPulseMs: 1 } };
  const director = new HostileAttackDirector();
  director.setBossMode(true);
  director.update(frame);
  const rotation = profile.phases.at(-1)?.rotation ?? profile.rotation;
  source.attackState.rotationIndex = rotation.indexOf(patternId);
  source.attackState.cooldownMs = 0;
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(source.attackState.patternId, patternId);
  return { source, frame, director, pattern: profile.patterns[patternId] };
}

test('all three silent beats have independent warnings before the first beat releases', () => {
  const { source, pattern } = startCast('zero_cantor', 'silent_beats');
  assert.equal(source.attackTelegraphs.length, pattern.actions.length,
    'three expanding beats cannot be represented by one small circle');
});

test('the hound prepares its pounce without planting a moving strip under its feet', () => {
  const { source } = startCast('thorn_hound', 'leap_sprout');
  assert.ok(source.attackTelegraphs.some(warning => warning.counterKind === 'dodge'));
  assert.ok(!source.attackTelegraphs.some(warning => warning.visualKind === 'sprout_line'));
});

test('half-field warnings show the actual rectangle, not an offscreen horizontal line', () => {
  const { source, frame, director, pattern } = startCast('fallen_star_twins', 'north_tide');
  const warnings = structuredClone(source.attackTelegraphs);
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  const zone = frame.projectiles.find(e => e.primitive === 'zone');
  updateHostileAttackEntity(zone, zone.pulseMs, frame.player, frame.sources);
  assert.ok(zone.collides && zone.collisionShapes.length);
  assert.ok(warnings.some(w => JSON.stringify(w.shapes) === JSON.stringify(zone.collisionShapes)));
});

for (const [profileId, patternId, north] of [
  ['fallen_star_twins', 'north_tide', true],
  ['fallen_star_twins', 'south_tide', false],
  ['null_regent', 'gravity_gate_final', true]
]) {
  test(`${profileId}/${patternId} covers the authored north or south half, independent of the player's x position`, () => {
    for (const playerX of [170, 620]) {
      const { source, frame, director, pattern } = startCast(profileId, patternId);
      frame.player.x = playerX;
      director.update({ ...frame, deltaMs: pattern.telegraphMs - 1 });
      const actionIndex = pattern.actions.findIndex(action => action.params.shape === 'half_field');
      const expected = [{ type: 'rect', x: 0, y: north ? 0 : 300, width: 800, height: 300 }];
      assert.deepEqual(source.attackTelegraphs.find(w => w.actionIndex === actionIndex).shapes, expected);
      director.update({ ...frame, deltaMs: 1 });
      if (pattern.actions[actionIndex].atMs) director.update({ ...frame, deltaMs: pattern.actions[actionIndex].atMs });
      const zone = frame.projectiles.find(entity => entity.zoneShape === 'half_field');
      assert.deepEqual(zone.attackTelegraph.shapes, expected);
      updateHostileAttackEntity(zone, zone.pulseOffsetMs, frame.player, frame.sources);
      assert.deepEqual(zone.collisionShapes, expected);
      assert.ok(hostileAttackIntersectsRect(zone, { x: 720, y: north ? 100 : 480, width: 20, height: 20 }));
      assert.equal(hostileAttackIntersectsRect(zone, { x: 80, y: north ? 480 : 100, width: 20, height: 20 }), false);
      frame.player.x = 600; frame.player.y = north ? 100 : 480;
      const insideY = frame.player.y;
      updateHostileAttackEntity(zone, 16, frame.player, frame.sources);
      assert.ok(north ? frame.player.y < insideY : frame.player.y > insideY, 'gravity follows the advertised pole');
      frame.player.y = north ? 480 : 100;
      const safeY = frame.player.y;
      updateHostileAttackEntity(zone, 16, frame.player, frame.sources);
      assert.equal(frame.player.y, safeY, 'the opposite half must not pull the player');
    }
  });
}

for (const [profileId, patternId] of [
  ['mnemosyne', 'mirror_tide'], ['whiteout_mimic', 'solar_memory_echo'], ['null_regent', 'memory_tide_final']
]) {
  const history = [{ x: 180, y: 80 }, { x: 360, y: 280 }, { x: 600, y: 580 }];
  test(`${profileId}/${patternId} warns horizontal memory lanes rather than three circular spots`, () => {
    const { source, frame, director, pattern } = startCast(profileId, patternId);
    source.attackState.history = structuredClone(history);
    // Pin the already-recorded sample window; this test exercises its replay, not sampling.
    source.attackState.historySampleMs = pattern.telegraphMs + Math.max(...pattern.actions.map(a => a.atMs)) + 1;
    director.update({ ...frame, deltaMs: pattern.telegraphMs - 1 });
    const actionIndex = pattern.actions.findIndex(action => action.params.shape === 'ordered_lanes');
    const radius = pattern.actions[actionIndex].params.radius;
    const expected = history.map(point => [{ type: 'rect', x: 0, y: Math.max(0, point.y - radius),
      width: 800, height: Math.min(600, point.y + radius) - Math.max(0, point.y - radius) }]);
    assert.deepEqual(source.attackTelegraphs.filter(w => w.actionIndex === actionIndex).map(w => w.shapes), expected);
    director.update({ ...frame, deltaMs: 1 });
    director.update({ ...frame, deltaMs: pattern.actions[actionIndex].atMs });
    const zones = frame.projectiles.filter(entity => entity.zoneShape === 'ordered_lanes');
    assert.deepEqual(zones.map(zone => zone.attackTelegraph.shapes), expected);
    zones.forEach((zone, index) => {
      updateHostileAttackEntity(zone, zone.pulseOffsetMs, frame.player, frame.sources);
      assert.deepEqual(zone.collisionShapes, expected[index]);
      assert.ok(hostileAttackIntersectsRect(zone, { x: 750, y: history[index].y, width: 10, height: 10 }));
      assert.equal(hostileAttackIntersectsRect(zone, { x: 750, y: history[index].y - radius - 20, width: 10, height: 10 }), false);
    });
  });

  test(`${profileId}/${patternId} activates oldest to newest once each with a full final beat`, () => {
    const { source, frame, director, pattern } = startCast(profileId, patternId);
    source.attackState.history = structuredClone(history);
    source.attackState.historySampleMs = pattern.telegraphMs + Math.max(...pattern.actions.map(a => a.atMs)) + 1;
    director.update({ ...frame, deltaMs: pattern.telegraphMs });
    const action = pattern.actions.find(action => action.params.shape === 'ordered_lanes');
    director.update({ ...frame, deltaMs: action.atMs });
    const zones = frame.projectiles.filter(entity => entity.zoneShape === 'ordered_lanes');
    assert.equal(zones.length, 3);
    assert.deepEqual(zones.map(zone => zone.pulseOffsetMs), [1, 2, 3].map(order => order * action.params.pulseMs));
    assert.deepEqual(zones.map(zone => ({ x: zone.centerX, y: zone.centerY })), history);
    const expectedBudget = source.damage * action.damageShare;
    assert.ok(Math.abs(zones.reduce((sum, zone) => sum + zone.damage * zone.remainingHits, 0) - expectedBudget) < 1e-9);
    const beat = action.params.pulseMs;
    let previousAge = 0;
    for (const age of [beat - 1, beat, 2 * beat - 1, 2 * beat, 3 * beat - 1, 3 * beat, 4 * beat - 1, 4 * beat]) {
      for (const zone of zones) updateHostileAttackEntity(zone, age - previousAge, frame.player, frame.sources);
      const activeIndex = Math.floor(age / beat) - 1;
      const expected = activeIndex >= 0 && activeIndex < 3 ? [activeIndex] : [];
      assert.deepEqual(zones.flatMap((zone, index) => zone.collides && !zone.expired ? [index] : []), expected,
        `age ${age}: previous lanes must end before the next lane activates`);
      for (const [index, zone] of zones.entries()) {
        if (age < zone.pulseOffsetMs) assert.ok(zone.attackTelegraph, `lane ${index} lost its arming warning`);
        else assert.equal(zone.attackTelegraph, null, `lane ${index} must not advertise an extra pulse`);
      }
      previousAge = age;
    }
  });
}

test('a placed zone remains visibly warned during its own activation delay', () => {
  const { frame, director, pattern } = startCast('heat_auditor', 'tax_ring');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  const zone = frame.projectiles.find(e => e.primitive === 'zone');
  assert.equal(zone.collides, false);
  assert.ok(zone.attackTelegraph?.shapes?.length, 'the floor must not disappear while it is arming');
  const predicted = structuredClone(zone.attackTelegraph.shapes);
  updateHostileAttackEntity(zone, zone.pulseMs, frame.player, frame.sources);
  assert.ok(zone.collides);
  assert.deepEqual(zone.collisionShapes, predicted);
  assert.equal(zone.attackTelegraph, null, 'active damage must not retain its pre-activation warning');
});

test('each authored silent beat has a real damaging window before it expires', () => {
  const { frame, director, pattern } = startCast('zero_cantor', 'silent_beats');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  director.update({ ...frame, deltaMs: 360 });
  director.update({ ...frame, deltaMs: 360 });
  assert.equal(frame.projectiles.length, 3);
  for (const zone of frame.projectiles) {
    updateHostileAttackEntity(zone, zone.pulseMs, frame.player, frame.sources);
    assert.ok(zone.collides && !zone.expired && zone.damage > 0, `${zone.visualKind} expired without damage`);
    assert.ok(hostileAttackIntersectsRect(zone, { x: zone.centerX + zone.radius, y: zone.centerY, width: 1, height: 1 }));
  }
});

test('a charge warning ends at its actual travel distance rather than the aimed player point', () => {
  const { source, frame, director, pattern } = startCast('protocol_warden', 'advance_mode');
  const warning = structuredClone(source.attackTelegraphs[0]);
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  const charge = frame.projectiles.find(e => e.primitive === 'charge');
  updateHostileAttackEntity(charge, charge.lifeMs - 1, frame.player, frame.sources);
  const center = { x: charge.x + charge.width / 2, y: charge.y + charge.height / 2 };
  assert.ok(warning.points && Math.hypot(warning.points.at(-1).x - center.x, warning.points.at(-1).y - center.y) < 1,
    'the arrow must describe the actual travel, not a longer ray to the player');
  assert.equal(warning.dangerWidth, charge.width);
});

test('delayed current-target rings keep their warning and follow the player until their own release', () => {
  const { source, frame, director, pattern } = startCast('zero_cantor', 'silent_beats');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  assert.deepEqual(source.attackTelegraphs.map(w => w.actionIndex), [1, 2]);
  frame.player.x = 360;
  frame.player.y = 210;
  director.update({ ...frame, deltaMs: 359 });
  const pending = structuredClone(source.attackTelegraphs.find(w => w.actionIndex === 1));
  assert.equal(pending.shapes[0].x, 370);
  assert.equal(pending.shapes[0].y, 220);
  director.update({ ...frame, deltaMs: 1 });
  assert.deepEqual(source.attackTelegraphs.map(w => w.actionIndex), [2]);
  const zone = frame.projectiles.find(e => e.visualKind === 'silent_ring_two');
  assert.deepEqual(zone.attackTelegraph.shapes, pending.shapes);
  updateHostileAttackEntity(zone, 250, frame.player, frame.sources);
  assert.deepEqual(zone.collisionShapes, pending.shapes);
});

test('buds take root once, at the actual landing, for a full pulse before dealing damage', () => {
  const { source, frame, director, pattern } = startCast('thorn_hound', 'leap_sprout');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  const charge = frame.projectiles.find(e => e.primitive === 'charge');
  updateHostileAttackEntity(charge, 419, frame.player, frame.sources);
  director.update({ ...frame, deltaMs: 419 });
  assert.ok(!source.attackTelegraphs.some(w => w.visualKind === 'sprout_line'));
  director.update({ ...frame, deltaMs: 1 });
  const zone = frame.projectiles.find(e => e.primitive === 'zone');
  assert.equal(zone.centerX, charge.x + charge.width / 2);
  assert.equal(zone.centerY, charge.y + charge.height / 2);
  const warning = structuredClone(zone.attackTelegraph);
  assert.equal(warning.visualKind, 'sprout_line');
  assert.equal(warning.chargeMs, 400);
  frame.player.x = 700;
  source.x = 500;
  updateHostileAttackEntity(zone, 399, frame.player, frame.sources);
  assert.equal(zone.collides, false);
  assert.deepEqual(zone.attackTelegraph.shapes, warning.shapes);
  updateHostileAttackEntity(zone, 1, frame.player, frame.sources);
  assert.equal(zone.collides, true);
  assert.deepEqual(zone.collisionShapes, warning.shapes);
  assert.equal(source.attackTelegraphs.length, 0);
});

for (const [profileId, patternId] of [
  ['bark_colossus', 'growth_rings'], ['fallen_star_twins', 'south_tide'],
  ['solar_sniper_array', 'rotating_grid'], ['vulcan_executor', 'pressure_lane'],
  ['flare_bloom', 'flare_petals'], ['archive_maw', 'archive_route'],
  ['mnemosyne', 'mirror_tide'], ['protocol_seer', 'intersection_scan']
]) {
  test(`${profileId}/${patternId} warns the actual first pulse shapes of every released active zone`, () => {
    const { source, frame, director, pattern } = startCast(profileId, patternId);
    source.attackState.history = [{ x: 170, y: 150 }, { x: 190, y: 170 }, { x: 210, y: 190 }];
    director.update({ ...frame, deltaMs: pattern.telegraphMs - 1 });
    let warnings = structuredClone(source.attackTelegraphs.filter(w => w.kind === 'area'));
    assert.ok(warnings.length > 0);
    director.update({ ...frame, deltaMs: 1 });
    for (const action of pattern.actions.filter(a => a.atMs > 0)) {
      director.update({ ...frame, deltaMs: action.atMs - source.attackState.elapsedMs - 1 });
      const index = pattern.actions.indexOf(action);
      // History/current rules may update until this delayed action actually releases.
      warnings = [...warnings.filter(w => w.actionIndex !== index),
        ...structuredClone(source.attackTelegraphs.filter(w => w.kind === 'area' && w.actionIndex === index))];
      director.update({ ...frame, deltaMs: 1 });
    }
    const zones = frame.projectiles.filter(e => e.primitive === 'zone' && e.pulseOffsetMs < e.activeMs);
    assert.equal(zones.length, warnings.length);
    for (const zone of zones) {
      assert.ok(warnings.some(w => JSON.stringify(w.shapes) === JSON.stringify(zone.attackTelegraph.shapes)));
      const predicted = structuredClone(zone.attackTelegraph.shapes);
      updateHostileAttackEntity(zone, zone.pulseOffsetMs, frame.player, frame.sources);
      assert.deepEqual(zone.collisionShapes, predicted);
    }
  });
}

for (const [profileId, patternId] of [
  ['cinder_debtor', 'debt_charge'], ['memory_fry', 'delayed_swim'],
  ['northstar_raider', 'north_dive'], ['slag_runner', 'entropy_zigzag'], ['null_knight', 'axis_break']
]) {
  test(`${profileId}/${patternId} charge endpoint matches actual path, lifetime and origin rules`, () => {
    const { source, frame, director, pattern } = startCast(profileId, patternId);
    frame.timeState.actionPulseMs = 500;
    source.attackState.history = [{ x: 610, y: 280 }, { x: 600, y: 260 }, { x: 570, y: 270 }];
    director.update({ ...frame, deltaMs: pattern.telegraphMs - 1 });
    const warning = structuredClone(source.attackTelegraphs.find(w => w.dangerWidth && w.kind === 'path'));
    director.update({ ...frame, deltaMs: 1 });
    const charge = frame.projectiles.find(e => e.primitive === 'charge');
    assert.deepEqual(warning.points[0], { x: charge.x + charge.width / 2, y: charge.y + charge.height / 2 });
    assert.equal(warning.dangerWidth, charge.width);
    updateHostileAttackEntity(charge, charge.lifeMs, frame.player, frame.sources);
    const end = warning.points.at(-1);
    assert.ok(Math.hypot(end.x - charge.x - charge.width / 2, end.y - charge.y - charge.height / 2) < 0.0001);
  });
}

test('placed warning clears on expiry and exhausted damage cannot advertise another pulse', () => {
  const { frame, director, pattern } = startCast('heat_auditor', 'tax_ring');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  const zone = frame.projectiles.find(e => e.primitive === 'zone');
  assert.ok(zone.attackTelegraph);
  zone.remainingHits = 0;
  updateHostileAttackEntity(zone, 0, frame.player, frame.sources);
  assert.equal(zone.attackTelegraph, null);
  updateHostileAttackEntity(zone, zone.lifeMs, frame.player, frame.sources);
  assert.equal(zone.attackTelegraph, null);
  assert.equal(zone.collides, false);
});

test('the last archived history location gets both an activation warning and a damaging window', () => {
  const { source, frame, director, pattern } = startCast('archive_maw', 'archive_route');
  source.attackState.history = [{ x: 180, y: 150 }, { x: 220, y: 170 }, { x: 260, y: 190 }];
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  director.update({ ...frame, deltaMs: 450 });
  const zones = frame.projectiles.filter(e => e.primitive === 'zone');
  assert.equal(zones.length, 3);
  const last = zones.at(-1);
  assert.ok(last.attackTelegraph, 'the third history stop must be visibly warned before its beat');
  updateHostileAttackEntity(last, last.pulseOffsetMs, frame.player, frame.sources,
    { sources: frame.sources, projectiles: frame.projectiles, timeState: {} });
  assert.ok(last.collides && !last.expired && last.damage > 0, 'the third beat expired before activation');
  assert.ok(hostileAttackIntersectsRect(last, { x: last.centerX, y: last.centerY, width: 1, height: 1 }));
});

test('a wall-following charge has a separate dodge warning before it enters the wall gap', () => {
  const { source, frame, director, pattern } = startCast('fault_ram', 'ram_wall');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  updateProjectiles(frame.projectiles, 239, frame.player, { targets: frame.sources });
  director.update({ ...frame, deltaMs: 239 });
  assert.ok(source.attackTelegraphs.some(w => w.counterKind === 'dodge' && w.actionIndex === 1),
    'the wall gap must not be advertised as safe while an unannounced charging body enters it');
});

test('the real wall/charge update keeps the charging body collision centered on its visible source', () => {
  const { source, frame, director, pattern } = startCast('fault_ram', 'ram_wall');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  updateProjectiles(frame.projectiles, 240, frame.player, { targets: frame.sources });
  director.update({ ...frame, deltaMs: 240 });
  const charge = frame.projectiles.find(e => e.primitive === 'charge');
  assert.ok(charge);
  for (let i = 0; i < 5; i++) {
    updateProjectiles(frame.projectiles, 16, frame.player, { targets: frame.sources });
    assert.ok(!charge.expired && frame.projectiles.includes(charge), 'the real update dropped a charge with a live wall');
    assert.ok(Math.hypot(source.x + source.w / 2 - charge.x - charge.width / 2,
      source.y + source.h / 2 - charge.y - charge.height / 2) < 0.001,
    'the sprite and its damaging charge rectangle diverged');
  }
});

test('explicit related-wall updates do not leave charge collision behind the visible source', () => {
  const { source, frame, director, pattern } = startCast('fault_ram', 'ram_wall');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  director.update({ ...frame, deltaMs: 240 });
  const charge = frame.projectiles.find(e => e.primitive === 'charge');
  updateProjectiles(frame.projectiles, 16, frame.player,
    { targets: frame.sources, projectiles: frame.projectiles });
  assert.ok(!charge.expired && frame.projectiles.includes(charge));
  assert.ok(Math.hypot(source.x + source.w / 2 - charge.x - charge.width / 2,
    source.y + source.h / 2 - charge.y - charge.height / 2) < 0.001,
  'the charge collision moved to the wall after the source position was already synchronized');
});

test('wall-following warning leaves a player-sized crossing space in front of the charging body', () => {
  const { source, frame, director, pattern } = startCast('fault_ram', 'ram_wall');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  updateProjectiles(frame.projectiles, 239, frame.player, { targets: frame.sources });
  director.update({ ...frame, deltaMs: 239 });
  const warning = structuredClone(source.attackTelegraphs.find(w => w.actionIndex === 1));
  director.update({ ...frame, deltaMs: 1 });
  const charge = frame.projectiles.find(e => e.primitive === 'charge');
  const wall = frame.projectiles.find(e => e.primitive === 'wall');
  assert.ok(warning?.points, 'the wall-following path needs real geometry');
  assert.deepEqual(warning.points[0], { x: charge.x + charge.width / 2, y: charge.y + charge.height / 2 });
  assert.equal(warning.dangerWidth, charge.width);
  const crossing = { x: wall.x + wall.width, y: wall.gapCenter - 16, width: 32, height: 32 };
  assert.equal(hostileAttackIntersectsRect(wall, crossing), false);
  assert.equal(hostileAttackIntersectsRect(charge, crossing), false,
    'the body must follow behind the wall rather than plug its entire safe crossing');
});

test('pushing a wall is bounded by authored charge speed and independent of entity order or frame size', () => {
  const endpoints = [];
  for (const reversed of [false, true]) {
    for (const deltaMs of [16, 720]) {
      const { frame, director, pattern } = startCast('fault_ram', 'ram_wall');
      director.update({ ...frame, deltaMs: pattern.telegraphMs });
      updateProjectiles(frame.projectiles, 240, frame.player, { targets: frame.sources });
      director.update({ ...frame, deltaMs: 240 });
      const charge = frame.projectiles.find(e => e.primitive === 'charge');
      const wall = frame.projectiles.find(e => e.primitive === 'wall');
      const start = wall.x;
      if (reversed) frame.projectiles.reverse();
      for (let elapsed = 0; elapsed < 720; elapsed += deltaMs) {
        updateProjectiles(frame.projectiles, deltaMs, frame.player, { targets: frame.sources });
        assert.ok(Math.abs(wall.x - start) <= 350 * Math.min(720, elapsed + deltaMs) / 1000 + 0.001,
          'wall/source feedback must not multiply movement every frame');
      }
      assert.ok(Math.abs(wall.x - start + 252) < 0.001);
      assert.ok(charge.expired);
      endpoints.push([wall.x, wall.y, charge.x, charge.y]);
      updateProjectiles(frame.projectiles, 100, frame.player, { targets: frame.sources });
      assert.ok(Math.abs(wall.x - start + 252 + 10.5) < 0.001, 'after the push the wall continues without snapping back');
    }
  }
  for (const values of endpoints.slice(1)) {
    values.forEach((value, index) => assert.ok(Math.abs(value - endpoints[0][index]) < 0.001));
  }
});

test('a vanished bound wall cancels its charge instead of rebinding to a replacement object', () => {
  const { frame, director, pattern } = startCast('fault_ram', 'ram_wall');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  director.update({ ...frame, deltaMs: 240 });
  const charge = frame.projectiles.find(e => e.primitive === 'charge');
  const wall = frame.projectiles.find(e => e.primitive === 'wall');
  const impostor = { ...wall };
  frame.projectiles.splice(frame.projectiles.indexOf(wall), 1, impostor);
  updateProjectiles(frame.projectiles, 16, frame.player,
    { targets: frame.sources, projectiles: frame.projectiles });
  assert.ok(charge.expired && !charge.collides && !frame.projectiles.includes(charge));
});

test('a wall-following body previews an unattached wall at the wall own travel speed', () => {
  const { source, frame, director, pattern } = startCast('fault_ram', 'ram_wall');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  const wall = frame.projectiles.find(e => e.primitive === 'wall');
  wall.attachedToSource = false;
  director.update({ ...frame, deltaMs: 239 });
  const warning = source.attackTelegraphs.find(w => w.actionIndex === 1);
  assert.ok(Math.abs(warning.points[1].x - warning.points[0].x + 105 * 0.72) < 0.001);
  director.update({ ...frame, deltaMs: 1 });
  const charge = frame.projectiles.find(e => e.primitive === 'charge');
  updateProjectiles(frame.projectiles, 720, frame.player, { targets: frame.sources });
  assert.ok(Math.abs(charge.x + charge.width / 2 - warning.points[1].x) < 0.001);
});

test('canceling a push releases the wall to its normal speed without a position jump', () => {
  const { frame, director, pattern } = startCast('fault_ram', 'ram_wall');
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  director.update({ ...frame, deltaMs: 240 });
  const charge = frame.projectiles.find(e => e.primitive === 'charge');
  const wall = frame.projectiles.find(e => e.primitive === 'wall');
  updateProjectiles(frame.projectiles, 16, frame.player, { targets: frame.sources });
  const before = wall.x;
  charge.removed = true;
  frame.projectiles.splice(frame.projectiles.indexOf(charge), 1);
  updateProjectiles(frame.projectiles, 100, frame.player, { targets: frame.sources });
  assert.ok(Math.abs(wall.x - before + 10.5) < 0.001);
});

test('charge and area warnings preserve entity identity through release, arming and later pulses', () => {
  for (const [profileId, patternId] of [['cinder_debtor', 'debt_charge'], ['heat_auditor', 'tax_ring']]) {
    const { source, frame, director, pattern } = startCast(profileId, patternId);
    const check = (warning, entity = null) => {
      const actionIndex = entity?.actionIndex ?? warning.actionIndex;
      const action = pattern.actions[actionIndex];
      const expected = {
        profileId, patternId, actionIndex, primitive: action.primitive, visualKind: action.visualKind
      };
      for (const candidate of [warning, entity, entity?.attackTelegraph].filter(Boolean)) {
        if (!candidate.hostileAttack) {
          assert.deepEqual({ actionIndex: candidate.actionIndex, visualKind: candidate.visualKind },
            { actionIndex, visualKind: action.visualKind });
          continue;
        }
        assert.deepEqual({
          profileId: candidate.profileId,
          patternId: candidate.patternId,
          actionIndex: candidate.actionIndex,
          primitive: candidate.primitive,
          visualKind: candidate.visualKind
        }, expected);
      }
    };
    source.attackTelegraphs.forEach(warning => check(warning));
    director.update({ ...frame, deltaMs: pattern.telegraphMs });
    for (const entity of frame.projectiles) {
      const warning = source.attackTelegraphs.find(candidate => candidate.actionIndex === entity.actionIndex);
      if (warning) check(warning, entity);
      else check(entity.attackTelegraph, entity);
    }
    if (patternId !== 'tax_ring') continue;
    const zone = frame.projectiles.find(entity => entity.primitive === 'zone');
    zone.pulseActiveMs = 1;
    updateHostileAttackEntity(zone, 1, frame.player, frame.sources);
    check(zone.attackTelegraph, zone);
    updateHostileAttackEntity(zone, zone.pulseMs - 1, frame.player, frame.sources);
    assert.equal(zone.attackTelegraph, null);
    updateHostileAttackEntity(zone, 1, frame.player, frame.sources);
    check(zone.attackTelegraph, zone);
  }
});

for (const attachedToSource of [true, false]) {
  test(`a wall-following body stops at its warned endpoint when a frame crosses expiry (attached=${attachedToSource})`, () => {
    const { source, frame, director, pattern } = startCast('fault_ram', 'ram_wall');
    director.update({ ...frame, deltaMs: pattern.telegraphMs });
    const wall = frame.projectiles.find(e => e.primitive === 'wall');
    wall.attachedToSource = attachedToSource;
    director.update({ ...frame, deltaMs: 239 });
    const warning = structuredClone(source.attackTelegraphs.find(w => w.actionIndex === 1));
    director.update({ ...frame, deltaMs: 1 });
    const charge = frame.projectiles.find(e => e.primitive === 'charge');
    const wallStart = wall.x;
    updateProjectiles(frame.projectiles, 700, frame.player, { targets: frame.sources });
    assert.equal(charge.lifeMs, 20);
    assert.ok(Math.abs(charge.x + charge.width / 2 - warning.points[0].x - charge.vx * 0.7) < 0.001,
      'the body and warning must already agree before the final frame');
    updateProjectiles(frame.projectiles, 50, frame.player, { targets: frame.sources });
    assert.equal(charge.ageMs, 720, 'the charge clock must stop at its lifetime');
    const expectedWallTravel = (attachedToSource ? 350 : 105) * 0.72 + 105 * 0.03;
    assert.ok(Math.abs(wall.x - wallStart + expectedWallTravel) < 0.001,
      'the wall must resume its own speed for the 30 ms after the charge ends');
    assert.ok(charge.expired && !frame.projectiles.includes(charge));
    assert.ok(Math.abs(charge.x + charge.width / 2 - warning.points.at(-1).x) < 0.001,
      'the body must not inherit wall movement from after its own lifetime');
    assert.ok(Math.abs(source.x + source.w / 2 - warning.points.at(-1).x) < 0.001);
  });
}
