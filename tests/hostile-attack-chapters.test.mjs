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
