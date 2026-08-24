import test from 'node:test';
import assert from 'node:assert/strict';
import { HOSTILE_ATTACK_PROFILES } from '../js/game/hostile-attack-data.js';

function assertChapter(rows) {
  for (const [id, name, rotation, counters] of rows) {
    const profile = HOSTILE_ATTACK_PROFILES[id];
    assert.ok(profile, id);
    assert.equal(profile.name, name);
    assert.deepEqual(profile.rotation, rotation);
    const actualCounters = [...new Set(Object.values(profile.patterns).flatMap((entry) => entry.actions.map((action) => action.counterKind)))];
    assert.deepEqual(new Set(actualCounters), new Set(counters), id);
  }
}

test('chapter 1 teaches charge/leaf/spore before the three-beat boss exam', () => {
  assertChapter([
    ['thorn_hound', '棘跃扑杀', ['leap_sprout'], ['dodge', 'reposition']],
    ['vine_duelist', '藤影剪步', ['cross_cut'], ['parry']],
    ['spore_chanter', '孢囊接力', ['spore_pass'], ['parry', 'reposition']],
    ['rhythm_gatekeeper', '三拍围猎', ['needle_rain', 'vine_cross', 'thorn_wall'], ['parry', 'dodge', 'reposition']]
  ]);
  assert.deepEqual(HOSTILE_ATTACK_PROFILES.rhythm_gatekeeper.phases.map((phase) => phase.rotation.length), [1, 2, 3]);
});

test('chapter 2 teaches rings/pods/tethers before the afterimage boss exam', () => {
  assertChapter([
    ['bark_colossus', '年轮震荡', ['growth_rings'], ['reposition']],
    ['rebirth_pod', '根爆遗蜕', ['death_pod'], ['parry', 'reposition']],
    ['sap_caretaker', '树液牵引', ['sap_tether'], ['dodge']],
    ['forest_guardian', '生命残像', ['present_crown', 'past_crown'], ['parry', 'dodge']]
  ]);
});

test('chapter 3 teaches locked beams/ricochets/petals before the solar-grid boss exam', () => {
  assertChapter([
    ['sunline_acolyte', '日线裁决', ['sunline'], ['dodge']],
    ['heliostat_wisp', '棱镜折返', ['prism_return'], ['parry', 'dodge']],
    ['flare_bloom', '耀斑花开', ['flare_petals'], ['parry', 'reposition']],
    ['solar_sniper_array', '旋转日冕格', ['solar_lines', 'rotating_grid'], ['dodge', 'reposition']]
  ]);
});

test('chapter 4 teaches action heat/shield debt/attack rings before Helion clears the debt', () => {
  assertChapter([
    ['cinder_debtor', '催债冲刺', ['debt_charge'], ['dodge', 'reposition']],
    ['furnace_guard', '炉门反冲', ['furnace_recoil'], ['dodge']],
    ['heat_auditor', '热税刻印', ['tax_ring'], ['reposition']],
    ['helion', '热债清算', ['heat_meter', 'furnace_gate', 'debt_clear'], ['dodge', 'reposition']]
  ]);
});

test('chapter 5 teaches tracks/double-speed spears/tethers before the seven-anchor replay', () => {
  assertChapter([
    ['anchor_skater', '锚轨横切', ['anchor_track'], ['reposition', 'dodge']],
    ['echo_lancer', '双速锚矛', ['double_spear'], ['parry', 'dodge']],
    ['mooring_warden', '系泊缆索', ['mooring_cable'], ['parry', 'dodge']],
    ['seventh_anchor', '七锚回放', ['seven_lines', 'delayed_replay'], ['parry', 'dodge']]
  ]);
  assert.deepEqual(HOSTILE_ATTACK_PROFILES.seventh_anchor.phases, [
    { minHealthRatio: 0.55, rotation: ['seven_lines'] },
    { minHealthRatio: 0, rotation: ['seven_lines', 'delayed_replay'] }
  ]);
});

test('chapter 6 teaches recorded movement/stops/routes before the reverse-tide boss exam', () => {
  assertChapter([
    ['memory_fry', '迟影追游', ['delayed_swim'], ['dodge']],
    ['recall_scribe', '三刻回忆弹', ['three_stops'], ['parry']],
    ['archive_maw', '路径封存', ['archive_route'], ['reposition']],
    ['mnemosyne', '潮汐回卷', ['record_tide', 'reverse_tide', 'mirror_tide'], ['parry', 'dodge', 'reposition']]
  ]);
  assert.deepEqual(HOSTILE_ATTACK_PROFILES.mnemosyne.phases, [
    { minHealthRatio: 0.67, rotation: ['record_tide'] },
    { minHealthRatio: 0.34, rotation: ['record_tide', 'reverse_tide'] },
    { minHealthRatio: 0, rotation: ['record_tide', 'reverse_tide', 'mirror_tide'] }
  ]);
  assert.deepEqual(HOSTILE_ATTACK_PROFILES.memory_fry.patterns.delayed_swim.actions[0].params, {
    speed: 320, durationMs: 760, width: 24,
    targetRule: 'history_oldest', pathRule: 'recorded_player_segment'
  });
  assert.deepEqual(
    HOSTILE_ATTACK_PROFILES.recall_scribe.patterns.three_stops.actions.map((action) => ({
      atMs: action.atMs,
      historyIndex: action.params.historyIndex,
      speed: action.params.speed,
      lifeMs: action.params.lifeMs,
      size: action.params.size,
      targetRule: action.params.targetRule
    })),
    [
      { atMs: 0, historyIndex: 0, speed: 265, lifeMs: 2600, size: 9, targetRule: 'history_three_stops' },
      { atMs: 180, historyIndex: 1, speed: 285, lifeMs: 2400, size: 9, targetRule: 'history_three_stops' },
      { atMs: 360, historyIndex: 2, speed: 305, lifeMs: 2200, size: 9, targetRule: 'history_three_stops' }
    ]
  );
  assert.deepEqual(
    HOSTILE_ATTACK_PROFILES.archive_maw.patterns.archive_route.actions.map((action) => action.params),
    [
      {
        attachmentKind: 'mine', health: 10, armMs: 450, activeMs: 2800, radius: 14,
        targetRule: 'history_three_stops', spawnAtEachHistoryPoint: true, tag: 'archive_route'
      },
      {
        shape: 'circle', radius: 42, activeMs: 1200, pulseMs: 400,
        orderFromHistory: true, requiresAliveTag: 'archive_route', targetRule: 'history_three_stops'
      }
    ]
  );
});

test('chapter 7 teaches north pull/south return/polar split before the twin-star exam', () => {
  assertChapter([
    ['northstar_raider', '北极俯冲', ['north_dive'], ['dodge', 'reposition']],
    ['southstar_dancer', '南弧回刃', ['south_arc'], ['parry', 'dodge']],
    ['binary_shard', '极性裂生', ['polar_split'], ['parry', 'dodge']],
    ['fallen_star_twins', '双极交替', ['north_tide', 'south_tide', 'crossing_stars'], ['parry', 'dodge', 'reposition']]
  ]);
  assert.deepEqual(
    ['northstar_raider', 'southstar_dancer', 'binary_shard', 'fallen_star_twins']
      .map((profileId) => [HOSTILE_ATTACK_PROFILES[profileId].boss, HOSTILE_ATTACK_PROFILES[profileId].initialCooldownMs]),
    [[false, 600], [false, 600], [false, 600], [true, 600]]
  );

  assert.deepEqual(HOSTILE_ATTACK_PROFILES.northstar_raider.patterns.north_dive.actions, [
    {
      atMs: 0, primitive: 'charge', counterKind: 'dodge', visualKind: 'northstar_dive', damageShare: 0.7, maxHits: 1,
      params: { speed: 440, durationMs: 480, width: 26, targetRule: 'snapshot', originRule: 'edge_top' }
    },
    {
      atMs: 360, primitive: 'zone', counterKind: 'reposition', visualKind: 'north_pull', damageShare: 0.3, maxHits: 3,
      params: { shape: 'circle', radius: 68, activeMs: 900, pulseMs: 300, targetRule: 'snapshot', pullY: -90 }
    }
  ]);
  assert.deepEqual(
    [
      ['northstar_raider', 'north_dive'],
      ['southstar_dancer', 'south_arc'],
      ['binary_shard', 'polar_split'],
      ['fallen_star_twins', 'north_tide'],
      ['fallen_star_twins', 'south_tide'],
      ['fallen_star_twins', 'crossing_stars']
    ].map(([profileId, patternId]) => {
      const pattern = HOSTILE_ATTACK_PROFILES[profileId].patterns[patternId];
      return [patternId, pattern.telegraphMs, pattern.recoverMs, pattern.threatCost, pattern.telegraph, pattern.fullScreen];
    }),
    [
      ['north_dive', 720, 1080, 3, { kind: 'path', color: '#ff6b45' }, false],
      ['south_arc', 580, 1040, 2, { kind: 'path', color: '#7ffcff' }, false],
      ['polar_split', 600, 1160, 2, { kind: 'cone', color: '#7ffcff' }, false],
      ['north_tide', 820, 850, 3, { kind: 'lane', color: '#b86cff' }, false],
      ['south_tide', 840, 900, 3, { kind: 'lane', color: '#b86cff' }, false],
      ['crossing_stars', 920, 1250, 4, { kind: 'wall', color: '#ff6b45', safeGap: 90 }, true]
    ]
  );
  assert.deepEqual(HOSTILE_ATTACK_PROFILES.southstar_dancer.patterns.south_arc.actions, [
    {
      atMs: 0, primitive: 'curve', counterKind: 'parry', visualKind: 'hollow_south_arc', damageShare: 0.45, maxHits: 1,
      params: { speed: 290, angularVelocity: -1.05, lifeMs: 2300, size: 10, targetRule: 'snapshot', originRule: 'edge_bottom' }
    },
    {
      atMs: 620, primitive: 'return', counterKind: 'dodge', visualKind: 'solid_south_return', damageShare: 0.55, maxHits: 1,
      params: { speed: 270, returnAfterMs: 620, returnSpeed: 345, lifeMs: 2400, size: 14, targetRule: 'current', originRule: 'edge_bottom' }
    }
  ]);
  assert.deepEqual(HOSTILE_ATTACK_PROFILES.binary_shard.patterns.polar_split.trigger, {
    type: 'hurt', threshold: 1
  });
  assert.deepEqual(HOSTILE_ATTACK_PROFILES.binary_shard.patterns.polar_split.actions, [
    {
      atMs: 0, primitive: 'split', counterKind: 'parry', visualKind: 'binary_parent', damageShare: 0.3, maxHits: 1,
      params: { speed: 190, splitAfterMs: 520, childCount: 2, childSpeed: 290, lifeMs: 2400, size: 13, targetRule: 'snapshot' }
    },
    {
      atMs: 520, primitive: 'homing', counterKind: 'dodge', visualKind: 'north_position_shard', damageShare: 0.35, maxHits: 1,
      params: { speed: 175, turnRate: 1.8, homingMs: 850, lifeMs: 2300, size: 12, targetRule: 'current', spawnFromSplitChild: 0 }
    },
    {
      atMs: 520, primitive: 'curve', counterKind: 'dodge', visualKind: 'south_direction_shard', damageShare: 0.35, maxHits: 1,
      params: { speed: 265, angularVelocity: 0.72, lifeMs: 2200, size: 12, targetRule: 'predicted', leadMs: 180, spawnFromSplitChild: 1 }
    }
  ]);
  assert.deepEqual(HOSTILE_ATTACK_PROFILES.fallen_star_twins.phases, [
    { minHealthRatio: 0.67, rotation: ['north_tide'] },
    { minHealthRatio: 0.34, rotation: ['north_tide', 'south_tide'] },
    { minHealthRatio: 0, rotation: ['north_tide', 'south_tide', 'crossing_stars'] }
  ]);
  assert.deepEqual(
    ['north_tide', 'south_tide'].map((patternId) => HOSTILE_ATTACK_PROFILES.fallen_star_twins.patterns[patternId].actions[0].params),
    [
      { shape: 'half_field', radius: 300, activeMs: 900, pulseMs: 300, targetRule: 'edge_top', pullY: -78 },
      { shape: 'half_field', radius: 300, activeMs: 900, pulseMs: 300, targetRule: 'edge_bottom', pullY: 78 }
    ]
  );
  assert.deepEqual(HOSTILE_ATTACK_PROFILES.fallen_star_twins.patterns.crossing_stars.actions, [
    {
      atMs: 0, primitive: 'curve', counterKind: 'parry', visualKind: 'hollow_cross_star', damageShare: 0.45, maxHits: 1,
      params: { speed: 305, angularVelocity: 0.82, lifeMs: 2600, size: 10, targetRule: 'snapshot', mirroredPair: true }
    },
    {
      atMs: 300, primitive: 'beam', counterKind: 'dodge', visualKind: 'polar_cross_axis', damageShare: 0.55, maxHits: 1,
      params: { length: 980, width: 16, activeMs: 420, targetRule: 'axis', cross: true }
    }
  ]);
});

test('chapter 8 teaches push walls/gates/gap shots before Atlas moves the whole gate', () => {
  assertChapter([
    ['fault_ram', '推墙冲城', ['ram_wall'], ['dodge', 'reposition']],
    ['gate_bastion', '三轨落闸', ['three_gates'], ['reposition']],
    ['lattice_marksman', '穿隙测距', ['gap_shot'], ['parry']],
    ['atlas_gatekeeper', '移动城门', ['advancing_gate', 'gap_laser', 'return_gate'], ['parry', 'dodge', 'reposition']]
  ]);
});

test('chapter 8 profiles preserve every authored timing, phase, gap, follow, and inversion parameter', () => {
  const profileContract = (profileId) => {
    const profile = HOSTILE_ATTACK_PROFILES[profileId];
    assert.ok(profile, profileId);
    return {
      boss: profile.boss,
      initialCooldownMs: profile.initialCooldownMs,
      phases: profile.phases,
      patterns: profile.rotation.map((patternId) => {
        const pattern = profile.patterns[patternId];
        return {
          id: pattern.id,
          telegraphMs: pattern.telegraphMs,
          repeatTelegraphScale: pattern.repeatTelegraphScale,
          recoverMs: pattern.recoverMs,
          threatCost: pattern.threatCost,
          fullScreen: pattern.fullScreen,
          trigger: pattern.trigger,
          telegraph: pattern.telegraph,
          actions: pattern.actions
        };
      })
    };
  };
  const authoredAction = (primitive, counterKind, visualKind, damageShare, params, atMs = 0) => ({
    atMs, primitive, counterKind, visualKind, damageShare, maxHits: 1, params
  });
  const authoredPattern = (id, telegraphMs, recoverMs, threatCost, fullScreen, telegraph, actions) => ({
    id, telegraphMs, repeatTelegraphScale: 0.75, recoverMs, threatCost, fullScreen,
    trigger: { type: 'cooldown' }, telegraph, actions
  });

  assert.deepEqual(profileContract('fault_ram'), {
    boss: false, initialCooldownMs: 600, phases: [],
    patterns: [authoredPattern('ram_wall', 740, 1250, 4, true,
      { kind: 'wall', color: '#b86cff', safeGap: 72 }, [
        authoredAction('wall', 'reposition', 'short_fault_wall', 0.35,
          { direction: 'left', speed: 105, thickness: 30, gapSize: 72, activeMs: 3600, targetRule: 'lane', attachedToSource: true }),
        authoredAction('charge', 'dodge', 'fault_ram_body', 0.65,
          { speed: 350, durationMs: 720, width: 34, targetRule: 'snapshot', followWall: true }, 240)
      ])]
  });
  assert.deepEqual(profileContract('gate_bastion'), {
    boss: false, initialCooldownMs: 600, phases: [],
    patterns: [authoredPattern('three_gates', 760, 1460, 4, true,
      { kind: 'wall', color: '#b86cff', safeGap: 76 }, [
        authoredAction('wall', 'reposition', 'three_lane_gates', 1,
          { direction: 'down', speed: 88, thickness: 28, gapSize: 76, activeMs: 4200, targetRule: 'lane', wallCount: 3, fixedOpenLane: true })
      ])]
  });
  assert.deepEqual(profileContract('lattice_marksman'), {
    boss: false, initialCooldownMs: 600, phases: [],
    patterns: [authoredPattern('gap_shot', 560, 900, 1, false,
      { kind: 'line', color: '#7ffcff' }, [
        authoredAction('aimed', 'parry', 'hollow_lattice_piercer', 1,
          { speed: 410, lifeMs: 2200, size: 8, targetRule: 'lane', requireOpenWallGap: true, pierce: 2 })
      ])]
  });
  assert.deepEqual(profileContract('atlas_gatekeeper'), {
    boss: true, initialCooldownMs: 600,
    phases: [
      { minHealthRatio: 0.67, rotation: ['advancing_gate'] },
      { minHealthRatio: 0.34, rotation: ['advancing_gate', 'gap_laser'] },
      { minHealthRatio: 0, rotation: ['advancing_gate', 'gap_laser', 'return_gate'] }
    ],
    patterns: [
      authoredPattern('advancing_gate', 900, 1120, 4, true,
        { kind: 'wall', color: '#b86cff', safeGap: 86 }, [
          authoredAction('wall', 'reposition', 'atlas_advancing_gate', 1,
            { direction: 'left', speed: 82, thickness: 38, gapSize: 86, activeMs: 5200, targetRule: 'lane' })
        ]),
      authoredPattern('gap_laser', 820, 900, 3, false,
        { kind: 'line', color: '#ff6b45' }, [
          authoredAction('aimed', 'parry', 'atlas_gap_marker', 0.25,
            { speed: 360, lifeMs: 1800, size: 8, targetRule: 'lane', requireOpenWallGap: true }),
          authoredAction('beam', 'dodge', 'atlas_gap_laser', 0.75,
            { length: 980, width: 15, activeMs: 360, targetRule: 'lane', requireOpenWallGap: true }, 280)
        ]),
      authoredPattern('return_gate', 940, 1320, 4, true,
        { kind: 'wall', color: '#b86cff', safeGap: 92 }, [
          authoredAction('wall', 'reposition', 'atlas_return_gate', 1,
            { direction: 'right', speed: 112, thickness: 34, gapSize: 92, activeMs: 4300, targetRule: 'lane', invertPreviousGap: true })
        ])
    ]
  });
});
