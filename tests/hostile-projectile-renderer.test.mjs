import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BOSS_SIGNATURES,
  COUNTER_VISUALS,
  HostileProjectileRenderer
} from '../js/game/hostile-projectile-renderer.js';
import { HOSTILE_ATTACK_PROFILES } from '../js/game/hostile-attack-data.js';
import { wallSpawnGeometry, wallCollisionShapes, wallEntryCue } from '../js/game/hostile-wall-geometry.js';
import {
  cancelHostileSpawnReservation,
  spawnHostileActionEntities
} from '../js/game/hostile-attack-system.js';

const BASE_ATTACK = Object.freeze({
  hostileAttack: true,
  primitive: 'aimed',
  visualKind: 'fixture-bolt',
  counterKind: 'dodge',
  x: 100,
  y: 120,
  width: 32,
  height: 24,
  vx: 120,
  vy: 0,
  trail: [],
  collisionShapes: []
});

test('beam warnings tint the exact damaging corridor and outline its rounded ends', () => {
  for (const [x2, y2] of [[700, 100], [100, 550], [700, 500]]) {
    const recorder = createRecordingContext();
    const renderer = new HostileProjectileRenderer(recorder.ctx);
    assert.equal(renderer.drawTelegraph({ kind: 'line', counterKind: 'dodge', width: 2,
      dangerWidth: 24, x1: 100, y1: 100, x2, y2, ageMs: 500, chargeMs: 500 }), true);
    const angle = Math.atan2(y2 - 100, x2 - 100);
    for (const sign of [-1, 1]) {
      for (const [x, y] of [[100, 100], [x2, y2]]) {
        const edge = { x: x - Math.sin(angle) * 12 * sign, y: y + Math.cos(angle) * 12 * sign };
        assert.ok(recorder.geometryPoints.some((point) => Math.hypot(point.x - edge.x, point.y - edge.y) < 0.001),
          'the warning must show both actual width boundaries');
      }
    }
    assert.equal(recorder.arcs.length, 2, 'line collision includes rounded end caps');
    assert.ok(recorder.arcs.every((arc) => arc.radius === 12));
    assert.ok(recorder.strokes.every((stroke) => stroke.lineWidth <= 4));
    assert.equal(recorder.fills.length, 1);
    assert.ok(recorder.fills[0].alpha > 0 && recorder.fills[0].alpha < 0.2);
    assert.equal(recorder.positiveShadowBlurs.length, 0);
    assert.equal(recorder.saveCount, recorder.restoreCount);
  }
});

test('beam warning edges retain a thin dark backing on bright battlefield backgrounds', () => {
  const recorder = createRecordingContext();
  new HostileProjectileRenderer(recorder.ctx).drawTelegraph({ kind: 'line', counterKind: 'dodge',
    width: 2, dangerWidth: 12, x1: 0, y1: 75, x2: 800, y2: 75, ageMs: 500, chargeMs: 500 });
  assert.equal(recorder.strokes.length, 2);
  assert.equal(recorder.strokes[0].style, '#07131d');
  assert.equal(recorder.strokes[1].style, COUNTER_VISUALS.dodge.stroke);
  assert.ok(recorder.strokes[0].lineWidth > recorder.strokes[1].lineWidth);
  assert.ok(recorder.strokes.every(stroke => stroke.lineWidth <= 4));
  assert.equal(recorder.fills.length, 1);
});

test('area warnings outline every collision shape without filling safe holes or the battlefield', () => {
  const shapes = [
    { type: 'rect', x: 0, y: 0, width: 180, height: 600 },
    { type: 'circle', x: 300, y: 250, radius: 35 },
    { type: 'ring', x: 300, y: 250, radius: 90, innerRadius: 70 },
    { type: 'sector-complement', x: 300, y: 250, radius: 120, safeAngle: 0, safeRadians: 0.5 },
    { type: 'line', x1: 100, y1: 100, x2: 250, y2: 200, width: 12 }
  ];
  for (const reducedEffects of [false, true]) {
    for (const shape of shapes) {
      const recorder = createRecordingContext();
      assert.equal(new HostileProjectileRenderer(recorder.ctx).drawTelegraph({ kind: 'area',
        counterKind: 'reposition', shapes: [shape], ageMs: 400, chargeMs: 500 }, { reducedEffects }), true);
      assert.equal(recorder.fills.length, 1);
      assert.ok(recorder.fills[0].alpha > 0 && recorder.fills[0].alpha < 0.2);
      assert.ok(recorder.strokes.some(s => s.style === '#07131d'));
      assert.ok(recorder.strokes.some(s => s.style === COUNTER_VISUALS.reposition.stroke));
      assert.ok(recorder.strokes.every(s => s.lineWidth <= 4));
      assert.equal(recorder.positiveShadowBlurs.length, 0);
      assert.equal(recorder.saveCount, recorder.restoreCount);
      if (shape.type === 'ring') assert.deepEqual(recorder.arcs.map(a => a.radius), [90, 70]);
    }
  }
});

test('wall warnings outline the real thickness and preserve a visible offscreen arrival cue', () => {
  for (const reducedEffects of [false, true]) {
    const recorder = createRecordingContext();
    const warning = { kind: 'wall', counterKind: 'reposition', visualKind: 'gravity_gate', ageMs: 700, chargeMs: 740,
      shapes: [{ type: 'rect', x: 800, y: 0, width: 30, height: 258 },
        { type: 'rect', x: 800, y: 342, width: 30, height: 258 }],
      entryCue: { paths: [[{x:793,y:246},{x:783,y:250},{x:793,y:254}],
        [{x:793,y:346},{x:783,y:350},{x:793,y:354}]] } };
    assert.equal(new HostileProjectileRenderer(recorder.ctx).drawTelegraph(warning, { reducedEffects }), true);
    assert.ok(recorder.geometryPoints.some(p => p.x === 830 && p.y === 258));
    assert.ok(recorder.geometryPoints.some(p => p.x === 783 && p.y === 250), 'the incoming direction must remain on screen');
    assert.ok(!recorder.geometryPoints.some(p => p.y > 258 && p.y < 342), 'no line may plug the safe gap');
    assert.ok(recorder.strokes.some(s => s.style === '#07131d'));
    assert.ok(recorder.strokes.every(s => s.lineWidth <= 4));
    assert.equal(recorder.fills.length, 2, 'only the two solid wall bodies are tinted');
    assert.equal(recorder.positiveShadowBlurs.length, 0);
    assert.equal(recorder.saveCount, recorder.restoreCount);
  }
});

for (const direction of ['left', 'right', 'up', 'down']) {
  test(`wall arrival arrows avoid a ${direction} entry HUD without moving the gap or wall`, () => {
    const horizontal = direction === 'left' || direction === 'right';
    const positive = direction === 'right' || direction === 'down';
    const extent = horizontal ? 800 : 600;
    const blocked = horizontal
      ? { x: positive ? 0 : 660, y: 0, width: 140, height: 600 }
      : { x: 0, y: positive ? 0 : 460, width: 800, height: 140 };
    const arrowCenters = [];
    for (let index = 0; index < 3; index += 1) {
      const wall = wallSpawnGeometry({ direction, thickness: 28, gapSize: 96,
        speed: 100, attachedToSource: false }, { x: 600, y: 280 }, 300, index);
      const warning = { kind: 'wall', counterKind: 'reposition', shapes: wallCollisionShapes(wall),
        entryCue: wallEntryCue(wall), ageMs: 699, chargeMs: 700 };
      const original = structuredClone(warning), recorder = createRecordingContext();
      assert.equal(new HostileProjectileRenderer(recorder.ctx).drawTelegraph(warning,
        { warningOcclusions: [blocked] }), true);
      const arrows = recorder.geometryPoints.slice(-6);
      for (const p of arrows) {
        const along = horizontal ? p.x : p.y, cross = horizontal ? p.y : p.x;
        assert.ok(positive ? along > 140 : along < extent - 140, 'arrow must leave the covered edge');
        assert.ok(cross < 252 || cross > 348, 'arrow cannot suggest a blocked safety gap');
      }
      arrowCenters.push(horizontal ? arrows[1].x : arrows[1].y);
      assert.deepEqual(warning, original, 'visual placement must not mutate source warning geometry');
      assert.equal(recorder.fills.length, warning.shapes.length);
    }
    assert.equal(new Set(arrowCenters).size, 3, 'three walls must retain three distinct arrival arrows');
  });
}

test('charge preparation stays at the attacker even on a long diagonal or a multi-turn path', () => {
  const points = [{ x: 100, y: 100 }, { x: 400, y: 400 }, { x: 600, y: 80 }];
  for (const visualKind of ['thorn_leap', 'debt_dash']) {
    const recorder = createRecordingContext();
    assert.equal(new HostileProjectileRenderer(recorder.ctx).drawTelegraph({ kind: 'path', visualKind,
      counterKind: 'dodge', points, dangerWidth: 30, ageMs: 100, chargeMs: 200 }), true);
    const marks = [...recorder.geometryPoints, ...recorder.fillRects];
    assert.ok(marks.length);
    assert.ok(marks.every(p => Math.hypot(p.x - 100, p.y - 100) <= 30));
    assert.ok(recorder.lineDashes.every(dash => !dash.length));
  }
});

test('invalid area and charge warnings fail closed and restore the canvas', () => {
  for (const warning of [
    { kind: 'area', shapes: [{ type: 'circle', x: NaN, y: 20, radius: 30 }] },
    { kind: 'area', shapes: [] },
    { kind: 'path', points: [{ x: 1, y: 1 }, { x: Infinity, y: 2 }], dangerWidth: 30 },
    { kind: 'path', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }], dangerWidth: -1 }
  ]) {
    const recorder = createRecordingContext();
    assert.equal(new HostileProjectileRenderer(recorder.ctx).drawTelegraph(warning), false);
    assert.equal(recorder.strokes.length, 0);
    assert.equal(recorder.saveCount, recorder.restoreCount);
  }
});

test('counter visuals and boss signatures expose the authored presentation contract', () => {
  assert.equal(Object.isFrozen(COUNTER_VISUALS), true);
  assert.equal(Object.isFrozen(BOSS_SIGNATURES), true);
  assert.deepEqual(COUNTER_VISUALS.parry, {
    stroke: '#7ffcff',
    fill: 'transparent',
    lineWidth: 2
  });
  assert.equal(COUNTER_VISUALS.dodge.fill, '#ff6b45');
  assert.equal(COUNTER_VISUALS.dodge.stroke, '#ffd0a8');
  assert.equal(COUNTER_VISUALS.reposition.stroke, '#b86cff');
  assert.equal(COUNTER_VISUALS.reposition.fill, 'rgba(184,108,255,0.18)');
  assert.deepEqual(BOSS_SIGNATURES, {
    rhythm_gatekeeper: 'crown',
    forest_guardian: 'tree',
    solar_sniper_array: 'sun',
    helion: 'furnace',
    seventh_anchor: 'anchor',
    mnemosyne: 'wave',
    fallen_star_twins: 'twin',
    atlas_gatekeeper: 'gate',
    vulcan_executor: 'anvil',
    null_vanguard: 'protocol',
    null_regent: 'throne'
  });
});

test('parry stays hollow while dodge and reposition retain their counter colors across visual kinds', () => {
  for (const [counterKind, visualKind] of [
    ['parry', 'not-a-cyan-name'],
    ['dodge', 'not-an-orange-name'],
    ['reposition', 'not-a-violet-name']
  ]) {
    const recorder = createRecordingContext();
    const renderer = new HostileProjectileRenderer(recorder.ctx);

    assert.equal(renderer.drawAttack({ ...BASE_ATTACK, counterKind, visualKind }), true);
    assert.equal(recorder.saveCount, 1);
    assert.equal(recorder.restoreCount, 1);
    assert.ok(recorder.strokes.some((entry) => entry.style === COUNTER_VISUALS[counterKind].stroke));

    const coreFills = recorder.fills.filter((entry) => entry.role === 'path');
    if (counterKind === 'parry') {
      assert.equal(coreFills.length, 0, 'parry projectile core must remain hollow');
    } else {
      assert.ok(coreFills.some((entry) => entry.style === COUNTER_VISUALS[counterKind].fill));
    }
  }
});

test('all six telegraph kinds draw real geometry with bounded charge presentation', () => {
  const fixtures = [
    { kind: 'line', x1: 10, y1: 20, x2: 110, y2: 120 },
    { kind: 'cone', x1: 20, y1: 30, leftX: 100, leftY: 20, rightX: 90, rightY: 120 },
    { kind: 'circle', x: 90, y: 80, radius: 34 },
    { kind: 'lane', x1: 0, y1: 160, x2: 800, y2: 160 },
    { kind: 'path', points: [{ x: 10, y: 10 }, { x: 30, y: 50 }, { x: 90, y: 70 }] },
    {
      kind: 'wall', x1: 210, y1: 0, x2: 210, y2: 600,
      gapStartX: 210, gapStartY: 240, gapEndX: 210, gapEndY: 340
    }
  ];

  for (const fixture of fixtures) {
    const recorder = createRecordingContext();
    const renderer = new HostileProjectileRenderer(recorder.ctx);
    assert.equal(renderer.drawTelegraph({
      ...fixture,
      counterKind: fixture.kind === 'wall' ? 'reposition' : 'dodge',
      ageMs: 250,
      chargeMs: 500,
      width: 3
    }), true, fixture.kind);
    assert.ok(recorder.strokes.length > 0, `${fixture.kind} should stroke geometry`);
    assert.equal(recorder.saveCount, 1);
    assert.equal(recorder.restoreCount, 1);
  }

  const start = createRecordingContext();
  new HostileProjectileRenderer(start.ctx).drawTelegraph({
    kind: 'line', counterKind: 'parry', ageMs: -500, chargeMs: 100,
    width: 4, x1: 0, y1: 0, x2: 100, y2: 100
  });
  assert.equal(start.strokes[0].alpha, 0.35);
  assert.equal(start.strokes[0].lineWidth, 4);

  const end = createRecordingContext();
  new HostileProjectileRenderer(end.ctx).drawTelegraph({
    kind: 'line', counterKind: 'parry', ageMs: 500, chargeMs: 100,
    width: 4, x1: 0, y1: 0, x2: 100, y2: 100
  });
  assert.equal(end.strokes[0].alpha, 0.9);
  assert.equal(end.strokes[0].lineWidth, 6);

  const wide = createRecordingContext();
  new HostileProjectileRenderer(wide.ctx).drawTelegraph({
    kind: 'line', counterKind: 'parry', ageMs: 100, chargeMs: 100,
    width: 200, x1: 0, y1: 0, x2: 100, y2: 100
  });
  assert.equal(wide.strokes[0].lineWidth, 6, 'telegraph strokes remain readable even with polluted widths');

  for (const width of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
    const invalidWidth = createRecordingContext();
    new HostileProjectileRenderer(invalidWidth.ctx).drawTelegraph({
      kind: 'line', counterKind: 'parry', ageMs: 0, chargeMs: 100,
      width, x1: 0, y1: 0, x2: 100, y2: 100
    });
    assert.equal(invalidWidth.strokes[0].lineWidth, 2, `${width} falls back to the default width`);
  }

  const fullCircle = createRecordingContext();
  const reducedCircle = createRecordingContext();
  const circle = { kind: 'circle', counterKind: 'reposition', ageMs: 50, chargeMs: 100, x: 80, y: 90, radius: 30 };
  new HostileProjectileRenderer(fullCircle.ctx).drawTelegraph(circle);
  new HostileProjectileRenderer(reducedCircle.ctx).drawTelegraph(circle, { reducedEffects: true });
  assert.ok(fullCircle.arcs.length > reducedCircle.arcs.length, 'full effects add the growing charge ring');
  assert.ok(fullCircle.lineDashes.every(dash => !dash.length), 'no dashed boundary overlays');
});

test('area warnings tint the floor and spread shots build up at the muzzle', () => {
  for (const telegraph of [
    { kind: 'circle', counterKind: 'reposition', x: 80, y: 90, radius: 30 },
    { kind: 'cone', counterKind: 'dodge', x1: 10, y1: 10, leftX: 80, leftY: 20, rightX: 70, rightY: 90 }
  ]) {
    const recorder = createRecordingContext();
    assert.equal(new HostileProjectileRenderer(recorder.ctx).drawTelegraph({
      ...telegraph, ageMs: 100, chargeMs: 100
    }), true);
    assert.ok(recorder.strokes.length > 0);
    assert.equal(recorder.fills.length, 1);
    if (telegraph.kind === 'circle') assert.ok(recorder.fills[0].alpha > 0 && recorder.fills[0].alpha < 0.2);
    else assert.ok(recorder.geometryPoints.every(p => Math.hypot(p.x - 10, p.y - 10) < 28));
  }
});

test('active parry zones have a tinted danger body and dark keylined boundaries', () => {
  const recorder = createRecordingContext();
  assert.equal(new HostileProjectileRenderer(recorder.ctx).drawAttack({
    ...BASE_ATTACK, primitive: 'zone', counterKind: 'parry',
    collisionShapes: [{ type: 'circle', x: 100, y: 100, radius: 50 }]
  }), true);
  assert.ok(recorder.fills.some(fill => fill.style === COUNTER_VISUALS.parry.stroke
    && fill.alpha > 0 && fill.alpha < 0.4));
  assert.ok(recorder.strokes.some(stroke => stroke.style === '#07131d' && stroke.lineWidth === 4));
  assert.ok(recorder.strokes.some(stroke => stroke.style === COUNTER_VISUALS.parry.stroke));
});

test('known telegraph counters keep their contract stroke while unknown counters may use authored color', () => {
  const known = createRecordingContext();
  new HostileProjectileRenderer(known.ctx).drawTelegraph({
    kind: 'line', counterKind: 'parry', color: '#ff00ff', ageMs: 0, chargeMs: 100,
    x1: 0, y1: 0, x2: 100, y2: 100
  });
  assert.equal(known.strokes[0].style, '#7ffcff');

  const fallback = createRecordingContext();
  new HostileProjectileRenderer(fallback.ctx).drawTelegraph({
    kind: 'line', counterKind: 'unknown', color: '#12ab34', ageMs: 0, chargeMs: 100,
    x1: 0, y1: 0, x2: 100, y2: 100
  });
  assert.equal(fallback.strokes[0].style, '#12ab34');
});

test('invalid telegraph geometry skips safely and always restores canvas state', () => {
  const invalid = [
    { kind: 'line', x1: 0, y1: 0, x2: Number.POSITIVE_INFINITY, y2: 20 },
    { kind: 'circle', x: 20, y: 20, radius: -1 },
    { kind: 'path', points: [{ x: 1, y: 1 }] },
    { kind: 'cone', x1: 0, y1: 0, leftX: 0, leftY: 0, rightX: 0, rightY: 0 }
  ];
  for (const telegraph of invalid) {
    const recorder = createRecordingContext();
    const renderer = new HostileProjectileRenderer(recorder.ctx);
    assert.doesNotThrow(() => renderer.drawTelegraph({
      ...telegraph, counterKind: 'dodge', ageMs: 0, chargeMs: 500
    }));
    assert.equal(recorder.strokes.length, 0);
    assert.equal(recorder.saveCount, recorder.restoreCount);
  }
});

test('beam, zone, wall, attachment and ordinary projectile render from collision geometry', () => {
  const beam = createRecordingContext();
  assert.equal(new HostileProjectileRenderer(beam.ctx).drawAttack({
    ...BASE_ATTACK,
    primitive: 'beam',
    x1: 20, y1: 30, x2: 220, y2: 130, beamWidth: 14
  }), true);
  assert.ok(beam.lines.some((line) => line.x === 220 && line.y === 130));
  const beamBody = beam.strokes.find((entry) => entry.lineWidth === 14);
  assert.ok(beamBody);
  assert.equal(beamBody.style, COUNTER_VISUALS.dodge.fill);
  assert.ok(beamBody.alpha <= 0.24, 'the full collision width is a translucent danger core');
  assert.equal(
    beam.strokes.some((entry) => entry.lineWidth > 3 && entry.alpha === 1),
    false,
    'beams do not render as opaque slabs'
  );

  const zone = createRecordingContext();
  const collisionShapes = [
    { type: 'rect', x: 10, y: 20, width: 30, height: 40 },
    { type: 'line', x1: 40, y1: 50, x2: 90, y2: 100, width: 6 },
    { type: 'circle', x: 110, y: 120, radius: 12 },
    { type: 'ring', x: 150, y: 160, radius: 28, innerRadius: 18 },
    { type: 'sector-complement', x: 220, y: 200, radius: 35, safeAngle: 0.5, safeRadians: 0.8 },
    { type: 'rect', x: 260, y: 20, width: 10, height: 12 },
    { type: 'circle', x: 290, y: 40, radius: 8 },
    { type: 'line', x1: 300, y1: 50, x2: 320, y2: 70, width: 3 },
    { type: 'circle', x: 999, y: 999, radius: 99 }
  ];
  assert.equal(new HostileProjectileRenderer(zone.ctx).drawAttack({
    ...BASE_ATTACK, primitive: 'zone', counterKind: 'reposition', collisionShapes
  }), true);
  assert.ok(zone.rects.length >= 2);
  assert.ok(zone.arcs.some((arc) => arc.radius === 28));
  assert.ok(zone.arcs.some((arc) => arc.radius === 18));
  assert.ok(zone.arcs.some((arc) => arc.radius === 35));
  assert.equal(zone.arcs.some((arc) => arc.x === 999), false, 'zone traversal is capped at eight shapes');
  assert.ok(
    zone.strokes.some((entry) => entry.style === COUNTER_VISUALS.reposition.fill && entry.lineWidth === 6),
    'line zones use a translucent collision core'
  );
  assert.equal(
    zone.strokes.some((entry) => entry.style === COUNTER_VISUALS.reposition.stroke && entry.lineWidth > 2),
    false,
    'line zones keep opaque violet strokes on their thin boundaries only'
  );

  const wall = createRecordingContext();
  assert.equal(new HostileProjectileRenderer(wall.ctx).drawAttack({
    ...BASE_ATTACK,
    primitive: 'wall',
    counterKind: 'reposition',
    collisionShapes: [
      { type: 'rect', x: 200, y: 0, width: 24, height: 220 },
      { type: 'rect', x: 200, y: 320, width: 24, height: 280 }
    ]
  }), true);
  assert.equal(wall.fillRects.length, 2, 'wall fills the two collision rectangles around its gap');

  const attachment = createRecordingContext();
  assert.equal(new HostileProjectileRenderer(attachment.ctx).drawAttack({
    ...BASE_ATTACK, primitive: 'attachment', attachmentKind: 'shield', centerX: 130, centerY: 150, radius: 18,
    shieldActive: true
  }), true);
  assert.ok(attachment.arcs.some((arc) => arc.x === 130 && arc.y === 150 && arc.radius === 16.5),
    'attachment keeps a collision-bounded outer body');
});

test('chapter 8 renders every wall from the exact two collision rectangles around its authored gap', () => {
  const wallCases = [
    ['fault_ram', 'ram_wall'],
    ['gate_bastion', 'three_gates'],
    ['atlas_gatekeeper', 'advancing_gate'],
    ['atlas_gatekeeper', 'return_gate']
  ];

  for (const [profileId, patternId] of wallCases) {
    const profile = HOSTILE_ATTACK_PROFILES[profileId];
    const pattern = profile.patterns[patternId];
    const action = pattern.actions.find((candidate) => candidate.primitive === 'wall');
    const source = { id: `${profileId}-source`, x: 700, y: 260, width: 40, height: 40, damage: 20 };
    const projectiles = patternId === 'return_gate' ? [{
      hostileAttack: true,
      primitive: 'wall',
      sourceId: source.id,
      gapCenter: 214,
      removed: false,
      expired: false
    }] : [];
    let nextId = 0;
    const walls = spawnHostileActionEntities({
      source,
      profile,
      pattern,
      action,
      actionIndex: pattern.actions.indexOf(action),
      state: { castId: `${profileId}-${patternId}`, targetSnapshot: { x: 310, y: 270 }, history: [] },
      frame: {
        player: { x: 300, y: 260, width: 20, height: 20 },
        sources: [source],
        projectiles
      },
      allocateEntityId: () => `${profileId}-${patternId}-${++nextId}`
    });

    for (const wall of walls) {
      const recorder = createRecordingContext();
      assert.equal(new HostileProjectileRenderer(recorder.ctx).drawAttack(wall), true, `${profileId}.${patternId}`);
      assert.deepEqual(
        recorder.fillRects.map(({ x, y, width, height }) => ({ x, y, width, height })),
        wall.collisionShapes.map(({ x, y, width, height }) => ({ x, y, width, height })),
        `${profileId}.${patternId} visible wall geometry`
      );
      const horizontalMotion = wall.direction === 'left' || wall.direction === 'right';
      const [beforeGap, afterGap] = recorder.fillRects;
      const visibleGap = horizontalMotion
        ? afterGap.y - (beforeGap.y + beforeGap.height)
        : afterGap.x - (beforeGap.x + beforeGap.width);
      assert.equal(visibleGap, wall.gapSize, `${profileId}.${patternId} visible gap`);
    }
    cancelHostileSpawnReservation(walls);
  }
});

test('shared primitives keep one stable silhouette instead of arbitrary per-name glyphs', () => {
  for (const [primitive, first, second] of [
    ['charge', 'debt_dash', 'memory_route_charge'],
    ['aimed', 'oldest_memory_bolt', 'recent_memory_bolt']
  ]) {
    for (const reducedEffects of [false, true]) {
      const signatures = [first, second].map((visualKind) => {
        const recorder = createRecordingContext();
        assert.equal(new HostileProjectileRenderer(recorder.ctx).drawAttack({
          ...BASE_ATTACK, primitive, visualKind
        }, { reducedEffects }), true);
        return recorder.pathSignature;
      });
      assert.equal(signatures[0], signatures[1], `${first} and ${second} should share their primitive silhouette`);
    }
  }
});

test('projectile silhouettes communicate direction and mutable attack phases', () => {
  const cases = [
    [{ ...BASE_ATTACK, vx: 120, vy: 0 }, { ...BASE_ATTACK, vx: 0, vy: 120 }],
    [{ ...BASE_ATTACK, primitive: 'return', motionPhase: 'outbound' },
      { ...BASE_ATTACK, primitive: 'return', motionPhase: 'return' }],
    [{ ...BASE_ATTACK, primitive: 'split', ageMs: 0, splitAfterMs: 400 },
      { ...BASE_ATTACK, primitive: 'split', ageMs: 399, splitAfterMs: 400 }],
    [{ ...BASE_ATTACK, primitive: 'homing', homingMs: 500 },
      { ...BASE_ATTACK, primitive: 'homing', homingMs: 0 }],
    [{ ...BASE_ATTACK, ageMs: 0 }, { ...BASE_ATTACK, ageMs: 120 }]
  ];
  for (const pair of cases) {
    const signatures = pair.map((entity) => {
      const recorder = createRecordingContext();
      new HostileProjectileRenderer(recorder.ctx).drawAttack(entity, { reducedEffects: true });
      return recorder.pathSignature;
    });
    assert.notEqual(signatures[0], signatures[1]);
  }
});

test('attachments expose their authored device, arming and shield states without relying on color', () => {
  const signatures = new Set();
  for (const attachmentKind of ['spore', 'pod', 'tether', 'mine', 'anchor', 'shield', 'broadcast']) {
    const recorder = createRecordingContext();
    new HostileProjectileRenderer(recorder.ctx).drawAttack({
      ...BASE_ATTACK, primitive: 'attachment', attachmentKind, centerX: 100, centerY: 100, radius: 20,
      shieldActive: true
    }, { reducedEffects: true });
    signatures.add(recorder.pathSignature);
  }
  assert.equal(signatures.size, 7, 'every device must not remain the same diamond');
  for (const pair of [
    [{ attachmentKind: 'mine', armed: false, armMs: 200 }, { attachmentKind: 'mine', armed: true, armMs: 0 }],
    [{ attachmentKind: 'pod', armed: false, armMs: 200 }, { attachmentKind: 'pod', armed: true, armMs: 0 }],
    [{ attachmentKind: 'shield', shieldActive: true }, { attachmentKind: 'shield', shieldActive: false }]
  ]) {
    const states = pair.map((state) => {
      const recorder = createRecordingContext();
      new HostileProjectileRenderer(recorder.ctx).drawAttack({
        ...BASE_ATTACK, primitive: 'attachment', centerX: 100, centerY: 100, radius: 20, ...state
      }, { reducedEffects: true });
      return recorder.pathSignature;
    });
    assert.notEqual(states[0], states[1]);
  }
});

test('axis warnings and beams keep one stable direction marker instead of tiny per-name ticks', () => {
  for (const reducedEffects of [false, true]) {
    for (const mode of ['warning', 'beam']) {
      const signatures = ['debt_dash', 'memory_route_charge'].map((visualKind) => {
        const recorder = createRecordingContext();
        const renderer = new HostileProjectileRenderer(recorder.ctx);
        if (mode === 'warning') {
          renderer.drawTelegraph({ kind: 'line', counterKind: 'dodge', visualKind,
            x1: 100, y1: 100, x2: 500, y2: 300, width: 2, ageMs: 250, chargeMs: 500 },
          { reducedEffects });
        } else {
          renderer.drawAttack({ ...BASE_ATTACK, primitive: 'beam', visualKind,
            lineX1: 100, lineY1: 100, lineX2: 500, lineY2: 300, beamWidth: 18 }, { reducedEffects });
        }
        return recorder.pathSignature;
      });
      assert.equal(signatures[0], signatures[1], `${mode} should read by geometry, not tiny name ticks`);
    }
  }
});

test('all eight attack primitives have distinct silhouettes inside the projectile rectangle', () => {
  const signatures = new Set();
  for (const primitive of ['aimed', 'spread', 'radial', 'curve', 'return', 'split', 'homing', 'charge']) {
    const recorder = createRecordingContext();
    const renderer = new HostileProjectileRenderer(recorder.ctx);
    assert.equal(renderer.drawAttack({ ...BASE_ATTACK, primitive }, { reducedEffects: true }), true);

    for (const point of recorder.geometryPoints) {
      assert.ok(point.x >= BASE_ATTACK.x - 1e-9 && point.x <= BASE_ATTACK.x + BASE_ATTACK.width + 1e-9, `${point.x} outside x bounds`);
      assert.ok(point.y >= BASE_ATTACK.y - 1e-9 && point.y <= BASE_ATTACK.y + BASE_ATTACK.height + 1e-9, `${point.y} outside y bounds`);
    }
    for (const arc of recorder.arcs) {
      assert.ok(arc.x - arc.radius >= BASE_ATTACK.x - 1e-9);
      assert.ok(arc.x + arc.radius <= BASE_ATTACK.x + BASE_ATTACK.width + 1e-9);
      assert.ok(arc.y - arc.radius >= BASE_ATTACK.y - 1e-9);
      assert.ok(arc.y + arc.radius <= BASE_ATTACK.y + BASE_ATTACK.height + 1e-9);
    }
    signatures.add(recorder.pathSignature);
  }
  assert.equal(signatures.size, 8);
});

test('glyph stroke extents and reposition grid stay inside even a two-pixel collision rectangle', () => {
  const recorder = createRecordingContext();
  const entity = {
    ...BASE_ATTACK,
    counterKind: 'reposition',
    x: 10,
    y: 20,
    width: 2,
    height: 2,
    visualKind: 'tiny-grid'
  };
  assert.equal(new HostileProjectileRenderer(recorder.ctx).drawAttack(entity, { reducedEffects: true }), true);
  const halfStroke = Math.max(...recorder.strokes.map((stroke) => stroke.lineWidth)) / 2;
  for (const point of recorder.geometryPoints) {
    assert.ok(point.x >= entity.x + halfStroke - 1e-9);
    assert.ok(point.x <= entity.x + entity.width - halfStroke + 1e-9);
    assert.ok(point.y >= entity.y + halfStroke - 1e-9);
    assert.ok(point.y <= entity.y + entity.height - halfStroke + 1e-9);
  }
  assert.ok(recorder.strokes.length >= 2, 'reposition keeps an internal grid as well as its boundary');
});

test('charge uses a bounded round join so its leading bar stroke stays inside collision bounds', () => {
  const recorder = createRecordingContext();
  const entity = { ...BASE_ATTACK, primitive: 'charge', visualKind: 'debt_dash' };
  assert.equal(new HostileProjectileRenderer(recorder.ctx).drawAttack(entity, { reducedEffects: true }), true);
  const stroke = recorder.strokes[0];
  assert.equal(stroke.lineJoin, 'round');
  const halfStroke = stroke.lineWidth / 2;
  for (const point of recorder.paths[0].points) {
    assert.ok(point.x >= entity.x + halfStroke - 1e-9);
    assert.ok(point.x <= entity.x + entity.width - halfStroke + 1e-9);
    assert.ok(point.y >= entity.y + halfStroke - 1e-9);
    assert.ok(point.y <= entity.y + entity.height - halfStroke + 1e-9);
  }
});

test('trail drawing is bounded, mutation-free, and reduced effects never enable blur', () => {
  const trail = Object.freeze(Array.from({ length: 20 }, (_, index) => Object.freeze({
    x: -100 - index,
    y: -200 - index
  })));
  const entity = Object.freeze({ ...BASE_ATTACK, trail });

  for (const [reducedEffects, maximum] of [[false, 12], [true, 4]]) {
    const recorder = createRecordingContext();
    assert.equal(new HostileProjectileRenderer(recorder.ctx).drawAttack(entity, { reducedEffects }), true);
    const trailPoints = recorder.geometryPoints.filter((point) => point.x < 0);
    assert.ok(trailPoints.length <= maximum);
    assert.equal(recorder.strokes[0].style, '#07131d');
    assert.ok(recorder.strokes[0].lineWidth >= 3, 'the trajectory needs a dark readable backbone');
    assert.deepEqual(entity.trail, trail);
    if (reducedEffects) assert.deepEqual(recorder.positiveShadowBlurs, []);
  }
});

test('offscreen attacks draw exactly one clamped edge triangle while onscreen attacks draw none', () => {
  const viewport = { x: 0, y: 0, width: 800, height: 600 };
  const offscreen = createRecordingContext();
  const renderer = new HostileProjectileRenderer(offscreen.ctx);
  assert.equal(renderer.drawEdgeIndicator({
    ...BASE_ATTACK, x: 900, y: 250, counterKind: 'parry'
  }, viewport), true);
  assert.equal(offscreen.fills.length, 1);
  assert.equal(offscreen.paths.filter((path) => path.closed && path.points.length === 3).length, 1);
  for (const point of offscreen.geometryPoints) {
    assert.ok(point.x >= 10 && point.x <= 790);
    assert.ok(point.y >= 10 && point.y <= 590);
  }
  assert.equal(offscreen.fills[0].style, '#7ffcff');

  const onscreen = createRecordingContext();
  assert.equal(new HostileProjectileRenderer(onscreen.ctx).drawEdgeIndicator(BASE_ATTACK, viewport), false);
  assert.equal(onscreen.fills.length, 0);
});

test('boss signatures remain readable in reduced effects without enabling shadow blur', () => {
  const full = createRecordingContext();
  const reduced = createRecordingContext();
  const entity = { ...BASE_ATTACK, profileId: 'null_regent' };
  new HostileProjectileRenderer(full.ctx).drawAttack(entity);
  new HostileProjectileRenderer(reduced.ctx).drawAttack(entity, { reducedEffects: true });
  assert.equal(reduced.strokes.length, full.strokes.length);
  assert.ok(reduced.strokes.length > 1, 'reduced effects retains the boss signature accent');
  assert.deepEqual(full.positiveShadowBlurs, []);
  assert.deepEqual(reduced.positiveShadowBlurs, []);
});

test('all authored boss signatures produce distinct lightweight accents', () => {
  const signatures = new Set();
  for (const profileId of Object.keys(BOSS_SIGNATURES)) {
    const recorder = createRecordingContext();
    new HostileProjectileRenderer(recorder.ctx).drawAttack({ ...BASE_ATTACK, profileId });
    signatures.add(JSON.stringify(recorder.paths.slice(1).map((path) => path.operations)));
  }
  assert.equal(signatures.size, Object.keys(BOSS_SIGNATURES).length);
});

test('polluted and revoked inputs fail closed without breaking canvas restore balance', () => {
  const recorder = createRecordingContext();
  const renderer = new HostileProjectileRenderer(recorder.ctx);
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();

  assert.doesNotThrow(() => renderer.drawAttack(proxy));
  assert.doesNotThrow(() => renderer.drawTelegraph(proxy));
  assert.doesNotThrow(() => renderer.drawEdgeIndicator(proxy, { width: 800, height: 600 }));
  assert.doesNotThrow(() => renderer.drawAttack({ ...BASE_ATTACK, trail: proxy }));
  assert.doesNotThrow(() => renderer.drawAttack({ ...BASE_ATTACK, primitive: 'zone', collisionShapes: proxy }));
  assert.equal(recorder.saveCount, recorder.restoreCount);
});

test('invalid viewports and mixed-invalid attack geometry fail closed before drawing', () => {
  const viewportRecorder = createRecordingContext();
  const viewportRenderer = new HostileProjectileRenderer(viewportRecorder.ctx);
  assert.equal(viewportRenderer.drawEdgeIndicator(
    { ...BASE_ATTACK, x: 900 },
    { x: Number.NaN, y: 0, width: 800, height: 600 }
  ), false);
  assert.equal(viewportRecorder.fills.length, 0);

  const zoneRecorder = createRecordingContext();
  const zoneRenderer = new HostileProjectileRenderer(zoneRecorder.ctx);
  assert.equal(zoneRenderer.drawAttack({
    ...BASE_ATTACK,
    primitive: 'zone',
    collisionShapes: [
      { type: 'rect', x: 10, y: 10, width: 20, height: 20 },
      { type: 'circle', x: 50, y: 50, radius: Number.POSITIVE_INFINITY }
    ]
  }), false);
  assert.equal(zoneRecorder.fills.length, 0);
  assert.equal(zoneRecorder.strokes.length, 0);

  const attachmentRecorder = createRecordingContext();
  assert.equal(new HostileProjectileRenderer(attachmentRecorder.ctx).drawAttack({
    ...BASE_ATTACK,
    primitive: 'attachment',
    x: Number.NaN,
    y: Number.NaN,
    centerX: undefined,
    centerY: undefined,
    radius: 10
  }), false);
  assert.equal(attachmentRecorder.paths.length, 0);
});

test('inherited counter and boss keys use fallback styling without phantom signature accents', () => {
  for (const inheritedKey of ['toString', 'constructor', '__proto__']) {
    const recorder = createRecordingContext();
    const baseline = createRecordingContext();
    assert.equal(new HostileProjectileRenderer(recorder.ctx).drawAttack({
      ...BASE_ATTACK,
      counterKind: inheritedKey,
      profileId: inheritedKey
    }), true);
    new HostileProjectileRenderer(baseline.ctx).drawAttack({ ...BASE_ATTACK, counterKind: inheritedKey });
    assert.ok(recorder.strokes.some((stroke) => stroke.style === '#ff6b45'));
    assert.equal(recorder.strokes.length, baseline.strokes.length,
      `${inheritedKey} must not resolve as a boss signature`);
  }
});

function createRecordingContext() {
  const state = {
    saveCount: 0,
    restoreCount: 0,
    positiveShadowBlurs: [],
    strokes: [],
    fills: [],
    fillRects: [],
    rects: [],
    arcs: [],
    lines: [],
    lineDashes: [],
    paths: [],
    currentPath: null
  };
  const target = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    shadowBlur: 0,
    shadowColor: '',
    save() { state.saveCount += 1; },
    restore() { state.restoreCount += 1; },
    beginPath() {
      state.currentPath = { points: [], closed: false, operations: [] };
      state.paths.push(state.currentPath);
    },
    moveTo(x, y) {
      state.currentPath?.points.push({ x, y });
      state.currentPath?.operations.push(['moveTo', x, y]);
    },
    lineTo(x, y) {
      state.lines.push({ x, y });
      state.currentPath?.points.push({ x, y });
      state.currentPath?.operations.push(['lineTo', x, y]);
    },
    rect(x, y, width, height) {
      state.rects.push({ x, y, width, height });
      state.currentPath?.operations.push(['rect', x, y, width, height]);
    },
    arc(x, y, radius, startAngle, endAngle, anticlockwise = false) {
      state.arcs.push({ x, y, radius, startAngle, endAngle, anticlockwise });
      state.currentPath?.operations.push(['arc', x, y, radius, startAngle, endAngle, anticlockwise]);
    },
    closePath() {
      if (state.currentPath) state.currentPath.closed = true;
      state.currentPath?.operations.push(['closePath']);
    },
    stroke() {
      state.strokes.push({
        style: target.strokeStyle,
        lineWidth: target.lineWidth,
        lineJoin: target.lineJoin,
        alpha: target.globalAlpha,
        role: 'path'
      });
    },
    fill() {
      state.fills.push({ style: target.fillStyle, alpha: target.globalAlpha, role: 'path' });
    },
    fillRect(x, y, width, height) {
      state.fillRects.push({ x, y, width, height, style: target.fillStyle });
      state.fills.push({ style: target.fillStyle, alpha: target.globalAlpha, role: 'rect' });
    },
    strokeRect(x, y, width, height) {
      state.rects.push({ x, y, width, height, stroke: true });
      state.strokes.push({ style: target.strokeStyle, lineWidth: target.lineWidth, alpha: target.globalAlpha, role: 'rect' });
    },
    setLineDash(value) { state.lineDashes.push([...value]); }
  };
  const ctx = new Proxy(target, {
    get(object, name) {
      if (!(name in object)) object[name] = () => {};
      return object[name];
    },
    set(object, name, value) {
      if (name === 'shadowBlur' && Number.isFinite(value) && value > 0) state.positiveShadowBlurs.push(value);
      object[name] = value;
      return true;
    }
  });
  return {
    ctx,
    get saveCount() { return state.saveCount; },
    get restoreCount() { return state.restoreCount; },
    get positiveShadowBlurs() { return state.positiveShadowBlurs; },
    get strokes() { return state.strokes; },
    get fills() { return state.fills; },
    get fillRects() { return state.fillRects; },
    get rects() { return state.rects; },
    get arcs() { return state.arcs; },
    get lines() { return state.lines; },
    get lineDashes() { return state.lineDashes; },
    get paths() { return state.paths; },
    get geometryPoints() { return state.paths.flatMap((path) => path.points); },
    get pathSignature() {
      return JSON.stringify(state.paths.map((path) => ({
        closed: path.closed,
        operations: path.operations
      })));
    }
  };
}
