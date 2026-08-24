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
