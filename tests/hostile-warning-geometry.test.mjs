import test from 'node:test';
import assert from 'node:assert/strict';
import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';
import { HostileAttackDirector, MAX_HOSTILE_ATTACK_ENTITIES } from '../js/game/hostile-attack-system.js';

function cast(profileId, patternId) {
  const profile = getHostileAttackProfile(profileId);
  const source = { id: `source-${profileId}`, attackProfileId: profileId, x: 660, y: 260,
    w: 40, h: 40, health: 1, maxHealth: 100, damage: 20, attackTelegraphs: [] };
  const ally = { id: 'support-target', x: 360, y: 390, w: 20, h: 20, health: 10, maxHealth: 100 };
  const frame = { sources: [source, ally], player: { x: 170, y: 140, w: 20, h: 20 }, projectiles: [], deltaMs: 0 };
  if (patternId === 'gap_laser') frame.projectiles.push({ hostileAttack: true, primitive: 'wall',
    attackEntityId: 'existing-open-wall', x: 0, y: 280, width: 800, height: 20,
    lifeMs: 3000, gapCenter: 180, gapSize: 90, direction: 'down' });
  const director = new HostileAttackDirector({ profileLookup: (candidate) => candidate === source ? profile : null,
    logger: { warn() {} } });
  director.setBossMode(true);
  director.update(frame);
  const rotation = profile.phases.at(-1)?.rotation ?? profile.rotation;
  assert.ok(rotation.includes(patternId));
  source.attackState.rotationIndex = rotation.indexOf(patternId);
  source.attackState.cooldownMs = 0;
  director.update(frame);
  assert.equal(source.attackState.phase, 'telegraph');
  assert.equal(source.attackState.patternId, patternId);
  return { source, frame, director, pattern: profile.patterns[patternId] };
}

function sameLine(warning, shape) {
  return warning.counterKind === 'dodge' && ['line', 'lane'].includes(warning.kind)
    && ['x1', 'y1', 'x2', 'y2'].every((key) => Math.abs(warning[key] - shape[key]) < 0.001);
}

for (const [profileId, patternId, expectedCount] of [
  ['rhythm_gatekeeper', 'vine_cross', 2],
  ['sap_caretaker', 'sap_tether', 1],
  ['sunline_acolyte', 'sunline', 1],
  ['solar_sniper_array', 'solar_lines', 3],
  ['solar_sniper_array', 'rotating_grid', 1],
  ['helion', 'furnace_gate', 2],
  ['mooring_warden', 'mooring_cable', 1],
  ['fallen_star_twins', 'crossing_stars', 2],
  ['atlas_gatekeeper', 'gap_laser', 1],
  ['furnace_mender', 'overload_transfer', 1],
  ['vulcan_executor', 'pressure_lane', 2],
  ['vulcan_executor', 'overload_mix', 1],
  ['protocol_seer', 'intersection_scan', 1],
  ['whiteout_mimic', 'solar_memory_echo', 1]
]) test(`${profileId}/${patternId} warns every actual beam lane before damage`, () => {
  const { source, frame, director } = cast(profileId, patternId);
  const warnings = structuredClone(source.attackTelegraphs);
  for (let n = 0; n < 100 && !frame.projectiles.some((entity) => entity.primitive === 'beam'); n += 1) {
    director.update({ ...frame, deltaMs: 50 });
  }
  const beams = frame.projectiles.filter((entity) => entity.primitive === 'beam');
  assert.equal(beams.length, expectedCount, 'the authored attack must really release');
  for (const beam of beams) {
    const line = beam.collisionShapes[0];
    assert.ok(warnings.some((warning) => sameLine(warning, line) && warning.dangerWidth === line.width),
      `unwarned damaging lane: ${JSON.stringify({ line, warnings })}`);
  }
  assert.ok(warnings.every((warning) => warning.width <= 2), 'warnings must not become thick full-screen bars');
});

test('delayed beams stay warned until their own release and use the last warned origin', () => {
  const { source, frame, director, pattern } = cast('vulcan_executor', 'overload_mix');
  source.x -= 80;
  source.y += 40;
  director.update({ ...frame, deltaMs: pattern.telegraphMs - 1 });
  const warnings = structuredClone(source.attackTelegraphs.filter((warning) => warning.counterKind === 'dodge'));
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].x1, 600);
  assert.equal(warnings[0].y1, 320);
  director.update({ ...frame, deltaMs: 1 });
  assert.equal(source.attackState.phase, 'release');
  assert.equal(frame.projectiles.filter((entity) => entity.primitive === 'beam').length, 0);
  assert.equal(source.attackTelegraphs.length, 1, 'the pending beam must not lose its warning with the first action');
  source.x -= 160;
  source.y += 90;
  director.update({ ...frame, deltaMs: 319 });
  assert.equal(source.attackTelegraphs.length, 1);
  director.update({ ...frame, deltaMs: 1 });
  const beam = frame.projectiles.find((entity) => entity.primitive === 'beam');
  assert.ok(beam);
  assert.ok(sameLine(warnings[0], beam.collisionShapes[0]), 'a delayed beam must not jump to the moving source');
  assert.equal(source.attackTelegraphs.length, 0, 'a released beam no longer needs a pending warning');
});

test('compound beam warnings do not advertise the first curved bullets as a safe-gap wall', () => {
  for (const [profile, pattern] of [['fallen_star_twins', 'crossing_stars'], ['vulcan_executor', 'overload_mix']]) {
    const { source } = cast(profile, pattern);
    assert.ok(source.attackTelegraphs.some((warning) => warning.counterKind === 'parry'));
    assert.ok(source.attackTelegraphs.every((warning) => warning.kind !== 'wall' && warning.safeGap === undefined));
  }
});

function fillCapacity(projectiles, count) {
  projectiles.push(...Array.from({ length: count }, (_, index) => ({
    hostileAttack: true, attackEntityId: `capacity-fixture-${index}`, removed: false
  })));
}

test('capacity-deferred beams keep their warning and entity IDs until an atomic release is possible', () => {
  const { source, frame, director, pattern } = cast('solar_sniper_array', 'solar_lines');
  fillCapacity(frame.projectiles, MAX_HOSTILE_ATTACK_ENTITIES);
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  assert.equal(source.attackState.phase, 'release');
  assert.equal(source.attackTelegraphs.length, 3);
  assert.equal(director.nextEntityId, 1, 'previews and blocked spawns must not allocate IDs');
  const warnings = structuredClone(source.attackTelegraphs);
  frame.projectiles.length = 0;
  source.y += 90;
  director.update(frame);
  assert.equal(frame.projectiles.length, 3);
  assert.equal(source.attackTelegraphs.length, 0);
  for (const beam of frame.projectiles) assert.ok(warnings.some(w => sameLine(w, beam.collisionShapes[0])));
});

test('destroying a required attachment cancels a pending beam and removes its warning', () => {
  const { source, frame, director, pattern } = cast('sap_caretaker', 'sap_tether');
  fillCapacity(frame.projectiles, MAX_HOSTILE_ATTACK_ENTITIES - 1);
  director.update({ ...frame, deltaMs: pattern.telegraphMs });
  assert.equal(source.attackState.phase, 'release');
  const attachment = frame.projectiles.find(entity => entity.primitive === 'attachment');
  assert.ok(attachment);
  assert.equal(source.attackTelegraphs.length, 1);
  assert.equal(frame.projectiles.some(entity => entity.primitive === 'beam'), false);
  director.onEntityRemoved(attachment);
  director.update(frame);
  assert.equal(source.attackState.phase, 'recover');
  assert.equal(source.attackTelegraphs.length, 0);
  assert.equal(frame.projectiles.some(entity => entity.primitive === 'beam'), false);
});

function assertIdentity(warning, profileId, patternId, action, actionIndex) {
  assert.deepEqual({
    profileId: warning.profileId,
    patternId: warning.patternId,
    actionIndex: warning.actionIndex,
    primitive: warning.primitive,
    visualKind: warning.visualKind
  }, { profileId, patternId, actionIndex, primitive: action.primitive, visualKind: action.visualKind });
}

test('generic, staged and beam warnings carry the same identity as their released entities', () => {
  for (const [profileId, patternId] of [
    ['vine_duelist', 'cross_cut'], ['recall_scribe', 'three_stops'], ['sap_caretaker', 'sap_tether']
  ]) {
    const { source, frame, director, pattern } = cast(profileId, patternId);
    const warnedActions = new Set();
    const checkWarnings = () => {
      for (const warning of source.attackTelegraphs) {
        const action = pattern.actions[warning.actionIndex];
        assert.ok(action, `${profileId}/${patternId} warning has an action`);
        assert.deepEqual({ actionIndex: warning.actionIndex, visualKind: warning.visualKind },
          { actionIndex: warning.actionIndex, visualKind: action.visualKind });
        warnedActions.add(warning.actionIndex);
      }
    };
    checkWarnings();
    for (let step = 0; step < 12 && frame.projectiles.length < pattern.actions.length; step += 1) {
      director.update({ ...frame, deltaMs: 100 });
      checkWarnings();
    }
    for (const entity of frame.projectiles) {
      const action = pattern.actions[entity.actionIndex];
      assertIdentity(entity, profileId, patternId, action, entity.actionIndex);
    }
    assert.deepEqual([...warnedActions].sort(), pattern.actions.map((_, index) => index));
  }
});

test('double spear warns both actions and replaces each warning only at its actual release', () => {
  const { source, frame, director, pattern } = cast('echo_lancer', 'double_spear');
  assert.equal(source.attackTelegraphs.length, 2);
  assert.deepEqual(source.attackTelegraphs.map(warning => ({
    actionIndex: warning.actionIndex, counterKind: warning.counterKind, chargeMs: warning.chargeMs
  })), [
    { actionIndex: 0, counterKind: 'parry', chargeMs: 570 },
    { actionIndex: 1, counterKind: 'dodge', chargeMs: 810 }
  ]);
  source.attackTelegraphs.forEach(warning => assert.equal(
    warning.visualKind, pattern.actions[warning.actionIndex].visualKind
  ));

  director.update({ ...frame, deltaMs: 570 });
  assert.deepEqual(frame.projectiles.map(entity => entity.visualKind), ['hollow_fast_anchor_spear']);
  assert.deepEqual(source.attackTelegraphs.map(warning => warning.actionIndex), [1]);
  director.update({ ...frame, deltaMs: 239 });
  assert.equal(frame.projectiles.length, 1);
  assert.deepEqual(source.attackTelegraphs.map(warning => warning.actionIndex), [1]);
  director.update({ ...frame, deltaMs: 1 });
  assert.deepEqual(frame.projectiles.map(entity => entity.visualKind), [
    'hollow_fast_anchor_spear', 'solid_slow_anchor_spear'
  ]);
  assert.equal(source.attackTelegraphs.length, 0);
});

test('single-action and specialized casts do not gain duplicate warnings', () => {
  for (const [profileId, patternId, expected] of [
    ['vine_duelist', 'cross_cut', [0]],
    ['sap_caretaker', 'sap_tether', [0, 1]],
    ['thorn_hound', 'leap_sprout', [0, 1]],
    ['recall_scribe', 'three_stops', [0]]
  ]) {
    const { source } = cast(profileId, patternId);
    assert.deepEqual(source.attackTelegraphs.map(warning => warning.actionIndex), expected,
      `${profileId}/${patternId}`);
  }
});
