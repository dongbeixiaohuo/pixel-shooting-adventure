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
      { atMs: 0, historyIndex: 0, speed: 265, lifeMs: 2600, size: 9, targetRule: 'stop_history' },
      { atMs: 180, historyIndex: 1, speed: 285, lifeMs: 2400, size: 9, targetRule: 'stop_history' },
      { atMs: 360, historyIndex: 2, speed: 305, lifeMs: 2200, size: 9, targetRule: 'stop_history' }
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
        shape: 'circle', radius: 42, activeMs: 1600, pulseMs: 400,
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

test('chapter 9 teaches entropy dashes/bubble layers/overload links before Vulcan vents', () => {
  assertChapter([
    ['slag_runner', '熵化折冲', ['entropy_zigzag'], ['dodge', 'reposition']],
    ['entropy_bladder', '炉渣破环', ['slag_bubble'], ['parry', 'dodge']],
    ['furnace_mender', '过载转移', ['overload_transfer'], ['parry', 'dodge']],
    ['vulcan_executor', '熵炉泄压', ['slag_spiral', 'pressure_lane', 'overload_mix'], ['parry', 'dodge', 'reposition']]
  ]);
});

test('chapter 10 teaches shield protocols/prediction/broadcasts before the vanguard cycle', () => {
  assertChapter([
    ['protocol_warden', '盾序切换', ['guard_mode', 'advance_mode', 'pulse_mode'], ['parry', 'dodge']],
    ['protocol_seer', '交点预测', ['intersection_scan'], ['dodge', 'reposition']],
    ['protocol_rewriter', '规则广播', ['cadence_broadcast'], ['parry']],
    ['null_vanguard', '三协议崩解', ['aim_protocol', 'gate_protocol', 'echo_protocol'], ['parry', 'dodge', 'reposition']]
  ]);
});

test('chapter 11 teaches axes/beats/fixed echoes before the final three-system exam', () => {
  assertChapter([
    ['null_knight', '零轴断行', ['axis_break'], ['dodge', 'reposition']],
    ['zero_cantor', '静默节拍', ['silent_beats'], ['reposition']],
    ['whiteout_mimic', '残响拼接', ['thorn_anchor_echo', 'solar_memory_echo'], ['parry', 'dodge', 'reposition']],
    ['null_regent', '王庭终局', ['gravity_gate_final', 'anchor_echo_final', 'memory_tide_final'], ['parry', 'dodge', 'reposition']]
  ]);
});

test('chapter 11 profiles preserve every authored axis, beat, echo, phase, and final-exam parameter', () => {
  const contract = (profileId) => {
    const profile = HOSTILE_ATTACK_PROFILES[profileId];
    assert.ok(profile, profileId);
    return {
      boss: profile.boss,
      initialCooldownMs: profile.initialCooldownMs,
      rotation: profile.rotation,
      phases: profile.phases,
      patterns: profile.rotation.map((patternId) => profile.patterns[patternId])
    };
  };
  const action = (atMs, primitive, counterKind, visualKind, damageShare, params, maxHits = 1) => ({
    atMs, primitive, counterKind, visualKind, damageShare, maxHits, params
  });
  const pattern = (id, telegraphMs, recoverMs, threatCost, telegraph, actions, fullScreen = false) => ({
    id, telegraphMs, repeatTelegraphScale: 0.75, recoverMs, threatCost, fullScreen,
    trigger: { type: 'cooldown' }, telegraph, actions
  });

  assert.deepEqual(contract('null_knight'), {
    boss: false, initialCooldownMs: 600, rotation: ['axis_break'], phases: [],
    patterns: [pattern('axis_break', 720, 1120, 3, { kind: 'lane', color: '#ff6b45' }, [
      action(0, 'charge', 'dodge', 'null_axis_cut', 0.7,
        { speed: 430, durationMs: 500, width: 32, targetRule: 'axis', axisLock: true }),
      action(420, 'zone', 'reposition', 'axis_reverse_pull', 0.3,
        { shape: 'lane', radius: 60, activeMs: 720, pulseMs: 360, targetRule: 'axis', pullOppositeCharge: 82 }, 2)
    ])]
  });
  assert.deepEqual(contract('zero_cantor'), {
    boss: false, initialCooldownMs: 600, rotation: ['silent_beats'], phases: [],
    patterns: [pattern('silent_beats', 760, 1380, 3, { kind: 'circle', color: '#b86cff' }, [
      action(0, 'zone', 'reposition', 'silent_ring_one', 0.34,
        { shape: 'ring', radius: 54, activeMs: 500, pulseMs: 250, targetRule: 'current', beat: 1 }),
      action(360, 'zone', 'reposition', 'silent_ring_two', 0.33,
        { shape: 'ring', radius: 92, activeMs: 500, pulseMs: 250, targetRule: 'current', beat: 2 }),
      action(720, 'zone', 'reposition', 'silent_ring_three', 0.33,
        { shape: 'ring', radius: 132, activeMs: 500, pulseMs: 250, targetRule: 'current', beat: 3 })
    ])]
  });
  assert.deepEqual(contract('whiteout_mimic'), {
    boss: false, initialCooldownMs: 600,
    rotation: ['thorn_anchor_echo', 'solar_memory_echo'], phases: [],
    patterns: [
      pattern('thorn_anchor_echo', 700, 1160, 3, { kind: 'path', color: '#7ffcff' }, [
        action(0, 'spread', 'parry', 'mimic_leaf_cross', 0.45,
          { count: 2, spread: 1.12, speed: 320, lifeMs: 2200, size: 9, targetRule: 'snapshot' }),
        action(300, 'return', 'dodge', 'mimic_anchor_replay', 0.55,
          { speed: 220, returnAfterMs: 480, returnSpeed: 330, lifeMs: 2600, size: 13, targetRule: 'snapshot' })
      ]),
      pattern('solar_memory_echo', 760, 1280, 4, { kind: 'wall', color: '#b86cff', safeGap: 86 }, [
        action(0, 'beam', 'dodge', 'mimic_sunline', 0.5,
          { length: 980, width: 13, activeMs: 320, targetRule: 'history_recent' }),
        action(260, 'zone', 'reposition', 'mimic_memory_lane', 0.5,
          { shape: 'ordered_lanes', radius: 48, activeMs: 1600, pulseMs: 400, orderFromHistory: true, targetRule: 'history_three_stops' }, 3)
      ], true)
    ]
  });
  assert.deepEqual(contract('null_regent'), {
    boss: true, initialCooldownMs: 600,
    rotation: ['gravity_gate_final', 'anchor_echo_final', 'memory_tide_final'],
    phases: [
      { minHealthRatio: 0.67, rotation: ['gravity_gate_final'] },
      { minHealthRatio: 0.34, rotation: ['gravity_gate_final', 'anchor_echo_final'] },
      { minHealthRatio: 0, rotation: ['gravity_gate_final', 'anchor_echo_final', 'memory_tide_final'] }
    ],
    patterns: [
      pattern('gravity_gate_final', 940, 1200, 4, { kind: 'wall', color: '#b86cff', safeGap: 96 }, [
        action(0, 'wall', 'reposition', 'regent_gravity_gate', 0.65,
          { direction: 'left', speed: 88, thickness: 36, gapSize: 96, activeMs: 4800, targetRule: 'lane' }),
        action(240, 'zone', 'reposition', 'regent_gravity_pull', 0.35,
          { shape: 'half_field', radius: 280, activeMs: 900, pulseMs: 300, targetRule: 'edge_top', pullY: -72 }, 3)
      ], true),
      pattern('anchor_echo_final', 900, 1120, 4, { kind: 'path', color: '#ff6b45' }, [
        action(0, 'spread', 'parry', 'regent_anchor_first', 0.4,
          { count: 7, spread: 1.4, speed: 335, lifeMs: 2400, size: 8, targetRule: 'snapshot' }),
        action(460, 'spread', 'dodge', 'regent_anchor_echo', 0.6,
          { count: 7, spread: 1.4, speed: 185, lifeMs: 3400, size: 14, targetRule: 'history_recent' })
      ], true),
      pattern('memory_tide_final', 960, 1380, 4, { kind: 'wall', color: '#b86cff', safeGap: 92 }, [
        action(0, 'return', 'dodge', 'regent_reverse_tide', 0.45,
          { speed: 230, returnAfterMs: 520, returnSpeed: 330, lifeMs: 2800, size: 13, targetRule: 'history_oldest', reverseRecordedPath: true }),
        action(260, 'curve', 'parry', 'regent_mirror_crown', 0.25,
          { speed: 275, angularVelocity: 0.76, lifeMs: 2600, size: 9, targetRule: 'history_recent', mirroredPair: true }),
        action(360, 'zone', 'reposition', 'regent_memory_floor', 0.3,
          { shape: 'ordered_lanes', radius: 50, activeMs: 1600, pulseMs: 400, orderFromHistory: true, targetRule: 'history_three_stops' }, 3)
      ], true)
    ]
  });
});

test('chapter 10 profiles preserve every protocol timing, dependency, cadence, phase, and budget parameter', () => {
  const contract = (profileId) => {
    const profile = HOSTILE_ATTACK_PROFILES[profileId];
    assert.ok(profile, profileId);
    return {
      boss: profile.boss,
      initialCooldownMs: profile.initialCooldownMs,
      rotation: profile.rotation,
      phases: profile.phases,
      patterns: profile.rotation.map((patternId) => profile.patterns[patternId])
    };
  };
  const action = (atMs, primitive, counterKind, visualKind, damageShare, params, maxHits = 1) => ({
    atMs, primitive, counterKind, visualKind, damageShare, maxHits, params
  });
  const pattern = (id, telegraphMs, recoverMs, threatCost, telegraph, actions, options = {}) => ({
    id, telegraphMs, repeatTelegraphScale: 0.75, recoverMs, threatCost,
    fullScreen: options.fullScreen ?? false,
    trigger: { type: 'cooldown' },
    telegraph,
    actions
  });

  assert.deepEqual(contract('protocol_warden'), {
    boss: false, initialCooldownMs: 600,
    rotation: ['guard_mode', 'advance_mode', 'pulse_mode'], phases: [],
    patterns: [
      pattern('guard_mode', 600, 760, 2, { kind: 'cone', color: '#ff6b45' }, [
        action(0, 'attachment', 'dodge', 'protocol_front_shield', 0,
          { attachmentKind: 'shield', health: 22, armMs: 0, activeMs: 1600, radius: 22, targetRule: 'fixed', tag: 'protocol_shield' }),
        action(260, 'spread', 'dodge', 'guard_recoil', 1,
          { count: 3, spread: 0.82, speed: 220, lifeMs: 1900, size: 14, targetRule: 'snapshot', requiresAliveTag: 'protocol_shield' })
      ]),
      pattern('advance_mode', 620, 820, 2, { kind: 'path', color: '#ff6b45' }, [
        action(0, 'charge', 'dodge', 'protocol_advance', 1,
          { speed: 340, durationMs: 520, width: 30, targetRule: 'snapshot' })
      ]),
      pattern('pulse_mode', 560, 900, 2, { kind: 'circle', color: '#7ffcff' }, [
        action(0, 'radial', 'parry', 'hollow_protocol_pulse', 1,
          { count: 6, gapRadians: 0.82, speed: 280, lifeMs: 2200, size: 9, targetRule: 'snapshot' })
      ])
    ]
  });
  assert.deepEqual(contract('protocol_seer'), {
    boss: false, initialCooldownMs: 600,
    rotation: ['intersection_scan'], phases: [],
    patterns: [pattern('intersection_scan', 720, 1260, 3, { kind: 'path', color: '#b86cff' }, [
      action(0, 'zone', 'reposition', 'predicted_intersection', 0.35,
        { shape: 'circle', radius: 46, activeMs: 820, pulseMs: 410, targetRule: 'predicted', leadMs: 420 }, 2),
      action(420, 'beam', 'dodge', 'intersection_scanline', 0.65,
        { length: 980, width: 14, activeMs: 360, targetRule: 'predicted', leadMs: 420 })
    ])]
  });
  assert.deepEqual(contract('protocol_rewriter'), {
    boss: false, initialCooldownMs: 600,
    rotation: ['cadence_broadcast'], phases: [],
    patterns: [pattern('cadence_broadcast', 580, 1400, 2, { kind: 'circle', color: '#7ffcff' }, [
      action(0, 'attachment', 'parry', 'hollow_protocol_broadcast', 0.2,
        { attachmentKind: 'broadcast', health: 14, armMs: 0, activeMs: 2200, radius: 16, targetRule: 'current', tag: 'protocol_broadcast', cadenceSequence: [0.72, 1, 0.84] }),
      action(540, 'radial', 'parry', 'broadcast_sync_pulse', 0.8,
        { count: 5, gapRadians: 0.9, speed: 230, lifeMs: 2100, size: 8, targetRule: 'snapshot', requiresAliveTag: 'protocol_broadcast' })
    ])]
  });
  assert.deepEqual(contract('null_vanguard'), {
    boss: true, initialCooldownMs: 600,
    rotation: ['aim_protocol', 'gate_protocol', 'echo_protocol'],
    phases: [
      { minHealthRatio: 0.67, rotation: ['aim_protocol'] },
      { minHealthRatio: 0.34, rotation: ['aim_protocol', 'gate_protocol'] },
      { minHealthRatio: 0, rotation: ['aim_protocol', 'gate_protocol', 'echo_protocol'] }
    ],
    patterns: [
      pattern('aim_protocol', 800, 760, 3, { kind: 'line', color: '#7ffcff' }, [
        action(0, 'spread', 'parry', 'protocol_aim_burst', 1,
          { count: 3, spread: 0.62, speed: 330, lifeMs: 2300, size: 9, targetRule: 'predicted', leadMs: 220 })
      ]),
      pattern('gate_protocol', 900, 1080, 4, { kind: 'wall', color: '#b86cff', safeGap: 88 }, [
        action(0, 'wall', 'reposition', 'protocol_gate_wall', 1,
          { direction: 'left', speed: 94, thickness: 32, gapSize: 88, activeMs: 4600, targetRule: 'lane' })
      ], { fullScreen: true }),
      pattern('echo_protocol', 880, 1180, 3, { kind: 'path', color: '#ff6b45' }, [
        action(0, 'aimed', 'parry', 'protocol_first_echo', 0.4,
          { speed: 340, lifeMs: 2100, size: 9, targetRule: 'snapshot' }),
        action(420, 'return', 'dodge', 'protocol_slow_echo', 0.6,
          { speed: 205, returnAfterMs: 560, returnSpeed: 320, lifeMs: 2800, size: 14, targetRule: 'history_recent' })
      ])
    ]
  });
});

test('chapter 9 profiles preserve every authored trigger, timing, phase, budget, and lifecycle parameter', () => {
  const contract = (profileId) => {
    const profile = HOSTILE_ATTACK_PROFILES[profileId];
    assert.ok(profile, profileId);
    return {
      boss: profile.boss,
      initialCooldownMs: profile.initialCooldownMs,
      rotation: profile.rotation,
      phases: profile.phases,
      patterns: profile.rotation.map((patternId) => profile.patterns[patternId])
    };
  };
  const action = (atMs, primitive, counterKind, visualKind, damageShare, params, maxHits = 1) => ({
    atMs, primitive, counterKind, visualKind, damageShare, maxHits, params
  });
  const pattern = (id, telegraphMs, recoverMs, threatCost, telegraph, actions, options = {}) => ({
    id,
    telegraphMs,
    repeatTelegraphScale: 0.75,
    recoverMs,
    threatCost,
    fullScreen: options.fullScreen ?? false,
    trigger: options.trigger ?? { type: 'cooldown' },
    telegraph,
    actions
  });

  assert.deepEqual(contract('slag_runner'), {
    boss: false, initialCooldownMs: 600, rotation: ['entropy_zigzag'], phases: [],
    patterns: [pattern('entropy_zigzag', 700, 1120, 3, { kind: 'path', color: '#ff6b45' }, [
      action(0, 'charge', 'dodge', 'slag_zigzag', 0.7,
        { speed: 380, durationMs: 840, width: 25, targetRule: 'snapshot', segments: 3, zigzagOffset: 82, trailEveryMs: 210 }),
      action(210, 'zone', 'reposition', 'slag_turn_ember', 0.3,
        { shape: 'circle', radius: 24, activeMs: 720, pulseMs: 360, targetRule: 'fixed', originRule: 'charge_turns' }, 2)
    ], { trigger: { type: 'low_health', maxHealthRatio: 0.5 } })]
  });
  assert.deepEqual(contract('entropy_bladder'), {
    boss: false, initialCooldownMs: 600, rotation: ['slag_bubble'], phases: [],
    patterns: [pattern('slag_bubble', 720, 1320, 3, { kind: 'circle', color: '#7ffcff' }, [
      action(0, 'attachment', 'parry', 'hollow_entropy_bubble', 0.15,
        { attachmentKind: 'mine', health: 18, armMs: 650, activeMs: 2600, radius: 24, targetRule: 'current', tag: 'entropy_bubble' }),
      action(650, 'radial', 'parry', 'hollow_slag_ring', 0.45,
        { count: 10, gapRadians: 0.72, speed: 235, lifeMs: 2300, size: 8, targetRule: 'snapshot', requiresAliveTag: 'entropy_bubble' }),
      action(650, 'aimed', 'dodge', 'solid_slag_core', 0.4,
        { speed: 190, lifeMs: 2800, size: 18, targetRule: 'snapshot', requiresAliveTag: 'entropy_bubble' })
    ])]
  });
  assert.deepEqual(contract('furnace_mender'), {
    boss: false, initialCooldownMs: 600, rotation: ['overload_transfer'], phases: [],
    patterns: [pattern('overload_transfer', 720, 1450, 3, { kind: 'line', color: '#ff6b45' }, [
      action(0, 'attachment', 'parry', 'overload_node', 0.2,
        { attachmentKind: 'tether', health: 18, armMs: 0, activeMs: 2700, radius: 14, targetRule: 'lowest_health_ally', tag: 'overload_link' }),
      action(0, 'beam', 'dodge', 'overload_heat_link', 0.8,
        { width: 15, activeMs: 2400, targetRule: 'lowest_health_ally', healPulseMs: 450, speedBuff: 0.12, requiresAliveTag: 'overload_link' })
    ])]
  });
  assert.deepEqual(contract('vulcan_executor'), {
    boss: true, initialCooldownMs: 600,
    rotation: ['slag_spiral', 'pressure_lane', 'overload_mix'],
    phases: [
      { minHealthRatio: 0.67, rotation: ['slag_spiral'] },
      { minHealthRatio: 0.34, rotation: ['slag_spiral', 'pressure_lane'] },
      { minHealthRatio: 0, rotation: ['slag_spiral', 'pressure_lane', 'overload_mix'] }
    ],
    patterns: [
      pattern('slag_spiral', 800, 840, 3, { kind: 'cone', color: '#7ffcff' }, [
        action(0, 'radial', 'parry', 'spiral_slag_shards', 1,
          { count: 12, gapRadians: 0.78, speed: 230, lifeMs: 2800, size: 9, targetRule: 'snapshot', angularVelocity: 0.58 })
      ]),
      pattern('pressure_lane', 880, 1000, 4, { kind: 'wall', color: '#b86cff', safeGap: 96 }, [
        action(0, 'beam', 'dodge', 'directed_pressure_vent', 0.65,
          { length: 980, width: 34, activeMs: 620, targetRule: 'lane', lineCount: 2, safeLane: 1 }),
        action(180, 'zone', 'reposition', 'vent_heat_floor', 0.35,
          { shape: 'lane_complement', radius: 220, activeMs: 900, pulseMs: 450, targetRule: 'lane', safeGap: 96 }, 2)
      ], { fullScreen: true }),
      pattern('overload_mix', 940, 1320, 4, { kind: 'wall', color: '#ff6b45', safeGap: 92 }, [
        action(0, 'curve', 'parry', 'overload_spiral_echo', 0.45,
          { speed: 265, angularVelocity: 0.92, lifeMs: 2700, size: 9, targetRule: 'snapshot', mirroredPair: true }),
        action(320, 'beam', 'dodge', 'overload_vent_core', 0.55,
          { length: 980, width: 24, activeMs: 520, targetRule: 'lane', trackUntilRelease: true })
      ], { fullScreen: true })
    ]
  });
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
