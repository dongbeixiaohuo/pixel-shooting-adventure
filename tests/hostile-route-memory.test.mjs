import test from 'node:test';
import assert from 'node:assert/strict';

import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';
import {
  HostileAttackDirector,
  spawnHostileActionEntities,
  updateHostileAttackEntity
} from '../js/game/hostile-attack-system.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

function source(profileId, id = profileId) {
  return {
    id, attackProfileId: profileId, name: profileId, x: 600, y: 260, width: 40, height: 40,
    health: 100, maxHealth: 100, damage: 20, attackTelegraphs: []
  };
}

function directSpawn(profileId, patternId, state, frame, id = profileId) {
  const profile = getHostileAttackProfile(profileId);
  const pattern = profile.patterns[patternId];
  return spawnHostileActionEntities({
    source: source(profileId, id), profile, pattern, action: pattern.actions[0], actionIndex: 0,
    state, frame, allocateEntityId: (() => { let next = 1; return () => next++; })()
  });
}

function path(points, offset = 0) {
  return points.map((point, index) => ({ x: point.x + offset + index, y: point.y + offset }));
}

test('mnemosyne replays its released recording, backwards and mirrored, after the player keeps moving', () => {
  const first = Array.from({ length: 9 }, (_, index) => ({ x: 90 + index * 30, y: 120 + index * 12 }));
  const later = Array.from({ length: 8 }, (_, index) => ({ x: 500 + index * 9, y: 420 - index * 11 }));
  const state = { castId: 'mnemosyne-first', targetSnapshot: { x: 310, y: 220 }, history: structuredClone(first) };
  const frame = { player: { x: 300, y: 210, width: 20, height: 20 }, projectiles: [] };

  const recorded = directSpawn('mnemosyne', 'record_tide', state, frame);
  const expected = first.slice(-8);
  assert.deepEqual(recorded[0].path, expected);

  state.history = structuredClone(later);
  const reversed = directSpawn('mnemosyne', 'reverse_tide', state, frame);
  const mirrored = directSpawn('mnemosyne', 'mirror_tide', state, frame);
  assert.deepEqual(reversed[0].path, expected.toReversed());
  assert.deepEqual(mirrored[0].path, expected.map(({ x, y }) => ({ x: 800 - x, y })));
  assert.deepEqual(mirrored[0].targetSnapshot, { x: 800 - expected.at(-1).x, y: expected.at(-1).y });

  const mover = mirrored[0];
  const start = { x: mover.x + mover.width / 2, y: mover.y + mover.height / 2 };
  updateHostileAttackEntity(mover, 240, frame.player, [], { projectiles: [mover] });
  assert.notDeepEqual({ x: mover.x + mover.width / 2, y: mover.y + mover.height / 2 }, start,
    'the mirrored replay must actually travel its reflected route');
});

test('archive maw locks mine centers at first release and reuses them for delayed ordered blasts', () => {
  const profile = getHostileAttackProfile('archive_maw');
  const caster = source('archive_maw');
  const frame = { sources: [caster], player: { x: 160, y: 140, width: 20, height: 20 }, projectiles: [], deltaMs: 0, timeState: {} };
  const director = new HostileAttackDirector();
  director.update(frame);
  caster.attackState.cooldownMs = 0;
  director.update(frame);
  caster.attackState.history = [{ x: 180, y: 150 }, { x: 240, y: 190 }, { x: 300, y: 230 }];
  caster.attackState.historySampleMs = 10000;
  director.update({ ...frame, deltaMs: profile.patterns.archive_route.telegraphMs });
  const mines = frame.projectiles.filter((entity) => entity.primitive === 'attachment');
  const locked = mines.map((mine) => ({ x: mine.x + mine.width / 2, y: mine.y + mine.height / 2 }));
  assert.deepEqual(locked, [{ x: 180, y: 150 }, { x: 240, y: 190 }, { x: 300, y: 230 }]);

  caster.attackState.history = [{ x: 610, y: 420 }, { x: 660, y: 460 }, { x: 700, y: 500 }];
  director.update({ ...frame, deltaMs: 450 });
  const zones = frame.projectiles.filter((entity) => entity.primitive === 'zone');
  assert.deepEqual(zones.map((zone) => ({ x: zone.centerX, y: zone.centerY })), locked);
  assert.deepEqual(zones.map((zone) => zone.attackTelegraph.shapes[0].type), ['circle', 'circle', 'circle']);
});

test('a later archive cast does not preview or release the previous cast route', () => {
  const profile = getHostileAttackProfile('archive_maw');
  const first = [{ x: 150, y: 140 }, { x: 210, y: 180 }, { x: 270, y: 220 }];
  const second = [{ x: 510, y: 360 }, { x: 570, y: 400 }, { x: 630, y: 440 }];
  const later = [{ x: 680, y: 180 }, { x: 710, y: 220 }, { x: 740, y: 260 }];
  const caster = source('archive_maw', 'archive-two-casts');
  const frame = { sources: [caster], player: { x: 160, y: 140, width: 20, height: 20 }, projectiles: [], deltaMs: 0, timeState: {} };
  const director = new HostileAttackDirector();
  const cast = (route) => {
    caster.attackState.cooldownMs = 0;
    director.update(frame);
    caster.attackState.history = structuredClone(route);
    caster.attackState.historySampleMs = 10000;
    director.update({ ...frame, deltaMs: profile.patterns.archive_route.telegraphMs });
    return caster.attackState.castId;
  };

  director.update(frame);
  const firstCastId = cast(first);
  director.update({ ...frame, deltaMs: 450 });
  assert.deepEqual(frame.projectiles.filter((entity) => entity.castId === firstCastId && entity.primitive === 'zone')
    .map((zone) => ({ x: zone.centerX, y: zone.centerY })), first);
  director.update({ ...frame, deltaMs: profile.patterns.archive_route.recoverMs });

  caster.attackState.history = structuredClone(second);
  caster.attackState.cooldownMs = 0;
  director.update(frame);
  assert.deepEqual(caster.attackTelegraphs.filter((warning) => warning.actionIndex === 1)
    .map((warning) => warning.targetSnapshot), second,
  'the next windup must follow its current history before its mines release');
  director.update({ ...frame, deltaMs: profile.patterns.archive_route.telegraphMs });
  const secondCastId = caster.attackState.castId;
  caster.attackState.history = structuredClone(later);
  director.update({ ...frame, deltaMs: 450 });
  assert.deepEqual(frame.projectiles.filter((entity) => entity.castId === secondCastId && entity.primitive === 'zone')
    .map((zone) => ({ x: zone.centerX, y: zone.centerY })), second);
  assert.deepEqual(frame.projectiles.filter((entity) => entity.castId === firstCastId && entity.primitive === 'zone')
    .map((zone) => ({ x: zone.centerX, y: zone.centerY })), first,
  'existing floors retain their own frozen route');
});

test('real engine virtual input supplies a bounded delayed_swim route captured on release', () => {
  const { engine } = makeQuickEngine();
  engine.state = 'playing';
  engine.advanceLevelIfClear = () => {};
  engine.renderer.render = () => {};
  const caster = source('memory_fry');
  const frame = () => ({ sources: [caster], player: engine.player, projectiles: engine.enemyProjectiles,
    deltaMs: 0, timeState: engine.getHostileTimeState() });
  const director = engine.hostileAttackDirector;
  director.update(frame());
  caster.attackState.cooldownMs = 1000000;
  engine.input.setVirtualMovement(1, 0);
  for (let index = 0; index < 4; index += 1) {
    engine.update(250);
    director.update({ ...frame(), deltaMs: 250 });
  }
  engine.input.setVirtualMovement(0, 1);
  for (let index = 0; index < 4; index += 1) {
    engine.update(250);
    director.update({ ...frame(), deltaMs: 250 });
  }
  engine.input.setVirtualMovement(0, 0);
  const sampled = structuredClone(caster.attackState.history);
  assert.equal(sampled.length, 8);
  assert.ok(new Set(sampled.map((point) => `${point.x},${point.y}`)).size > 2);

  const pattern = getHostileAttackProfile('memory_fry').patterns.delayed_swim;
  caster.attackState.cooldownMs = 0;
  director.update(frame());
  director.update({ ...frame(), deltaMs: pattern.telegraphMs });
  const charge = engine.enemyProjectiles.find((entity) => entity.primitive === 'charge');
  const releasedRoute = structuredClone(caster.attackState.history);
  assert.deepEqual(charge.path, releasedRoute);
  engine.input.setVirtualMovement(-1, 0);
  engine.update(250);
  director.update({ ...frame(), deltaMs: 250 });
  engine.input.setVirtualMovement(0, 0);
  assert.notDeepEqual(caster.attackState.history, releasedRoute);
  assert.deepEqual(charge.path, releasedRoute, 'later real movement cannot rewrite a released route');
  const center = { x: charge.x + charge.width / 2, y: charge.y + charge.height / 2 };
  updateHostileAttackEntity(charge, 200, engine.player, [], { projectiles: [charge] });
  assert.notDeepEqual({ x: charge.x + charge.width / 2, y: charge.y + charge.height / 2 }, center);
});

test('recordings replace per source and clear falls back safely for empty or short histories', () => {
  const first = [{ x: 110, y: 120 }, { x: 160, y: 150 }];
  const replacement = Array.from({ length: 10 }, (_, index) => ({ x: 300 + index * 11, y: 180 + index }));
  const otherRoute = [{ x: 610, y: 90 }];
  const frame = { player: { x: 300, y: 200, width: 20, height: 20 }, projectiles: [] };
  const firstState = { castId: 'first', targetSnapshot: { x: 300, y: 200 }, history: structuredClone(first) };
  const secondState = { castId: 'second', targetSnapshot: { x: 300, y: 200 }, history: structuredClone(otherRoute) };

  directSpawn('mnemosyne', 'record_tide', firstState, frame, 'mnemosyne-a');
  firstState.history = structuredClone(replacement);
  directSpawn('mnemosyne', 'record_tide', firstState, frame, 'mnemosyne-a');
  assert.deepEqual(directSpawn('mnemosyne', 'reverse_tide', firstState, frame, 'mnemosyne-a')[0].path,
    replacement.slice(-8).toReversed());
  assert.deepEqual(directSpawn('mnemosyne', 'reverse_tide', secondState, frame, 'mnemosyne-b')[0].path,
    otherRoute.toReversed(), 'a different source cannot replay another source recording');

  const caster = source('mnemosyne', 'mnemosyne-clear');
  caster.attackState = firstState;
  const director = new HostileAttackDirector();
  director.clear({ sources: [caster], projectiles: frame.projectiles, reason: 'level-reset' });
  caster.attackState.castId = 'after-clear';
  caster.attackState.targetSnapshot = { x: 300, y: 200 };
  caster.attackState.history = [];
  assert.equal(directSpawn('mnemosyne', 'reverse_tide', caster.attackState, frame, caster.id)[0].path, undefined,
    'an intentionally empty recording/fallback remains an inert snapshot route');

  caster.attackState.history = [{ x: 420, y: 260 }];
  assert.deepEqual(directSpawn('mnemosyne', 'reverse_tide', caster.attackState, frame, caster.id)[0].path,
    [{ x: 420, y: 260 }]);

  const emptyRecording = { castId: 'empty-recording', targetSnapshot: { x: 300, y: 200 }, history: [] };
  directSpawn('mnemosyne', 'record_tide', emptyRecording, frame, 'mnemosyne-empty');
  emptyRecording.history = [{ x: 520, y: 340 }];
  assert.equal(directSpawn('mnemosyne', 'reverse_tide', emptyRecording, frame, 'mnemosyne-empty')[0].path,
    undefined, 'an empty stored recording must not become a later live route');
});

test('phase transitions and source defeat discard route recordings before any later replay', () => {
  const recorded = [{ x: 150, y: 120 }, { x: 200, y: 160 }];
  const later = [{ x: 560, y: 360 }];
  const frame = { player: { x: 300, y: 200, width: 20, height: 20 }, projectiles: [], sources: [] };
  const director = new HostileAttackDirector();
  const phaseCaster = source('mnemosyne', 'mnemosyne-phase');
  frame.sources = [phaseCaster];
  director.update(frame);
  phaseCaster.attackState.castId = 'phase-recording';
  phaseCaster.attackState.targetSnapshot = { x: 300, y: 200 };
  phaseCaster.attackState.history = structuredClone(recorded);
  directSpawn('mnemosyne', 'record_tide', phaseCaster.attackState, frame, phaseCaster.id);
  phaseCaster.health = 30;
  director.update(frame);
  phaseCaster.attackState.history = structuredClone(later);
  assert.deepEqual(directSpawn('mnemosyne', 'reverse_tide', phaseCaster.attackState, frame, phaseCaster.id)[0].path,
    later.toReversed());

  const defeated = source('mnemosyne', 'mnemosyne-defeated');
  director.update({ ...frame, sources: [defeated] });
  defeated.attackState.castId = 'defeat-recording';
  defeated.attackState.targetSnapshot = { x: 300, y: 200 };
  defeated.attackState.history = structuredClone(recorded);
  directSpawn('mnemosyne', 'record_tide', defeated.attackState, frame, defeated.id);
  director.onSourceDefeated({ source: defeated, projectiles: frame.projectiles, sources: [defeated] });
  defeated.attackState.history = structuredClone(later);
  assert.deepEqual(directSpawn('mnemosyne', 'reverse_tide', defeated.attackState, frame, defeated.id)[0].path,
    later.toReversed());
});
