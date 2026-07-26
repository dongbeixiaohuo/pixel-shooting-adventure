import { CHARACTER_ANIMATION_SPECS } from '../js/game/character-animation-data.js';
import { WEAPON_ORDER } from '../js/core/weapon-system.js';

const COMMON = ['#061019', '#132b35', '#f1fff8', '#f0b889'];
const HUNTER = Object.freeze([
  ...COMMON,
  '#1d4960', '#3183a8', '#49a7ff', '#5ee7ff', '#00ff88', '#74ffd6',
  '#8d7cff', '#ff58d2', '#ff6f5c', '#ffb84a', '#ffcd54'
]);
const PLAYER_SOURCE_BY_WEAPON = Object.freeze({
  basic_knife: 'assets/source/characters/hunter-basic-knife-source.png',
  combat_knife: 'assets/source/characters/hunter-combat-knife-source.png',
  pierce_lance: 'assets/source/characters/hunter-pierce-lance-source.png',
  orbit_blade: 'assets/source/characters/hunter-orbit-blade-source.png',
  scatter_fang: 'assets/source/characters/hunter-scatter-fang-source.png',
  pulse_rifle: 'assets/source/characters/hunter-pulse-rifle-source.png',
  void_repeater: 'assets/source/characters/hunter-void-repeater-source.png',
  thunder_bow: 'assets/source/characters/hunter-thunder-bow-source.png',
  chrono_cannon: 'assets/source/characters/hunter-chrono-cannon-source.png',
  singularity_lotus: 'assets/source/characters/hunter-singularity-lotus-source.png',
  starfall_staff: 'assets/source/characters/hunter-starfall-staff-source.png',
  prism_beam: 'assets/source/characters/hunter-prism-beam-source.png',
  rune_codex: 'assets/source/characters/hunter-rune-codex-source.png',
  spirit_bell: 'assets/source/characters/hunter-spirit-bell-source.png',
  corrosive_hex: 'assets/source/characters/hunter-corrosive-hex-source.png'
});
const BOSS_FRAME_REGIONS = Object.freeze([
  packedRow(72, 172, [[74, 151], [270, 354], [465, 549], [643, 727]]),
  packedRow(263, 356, [[58, 164], [264, 368], [459, 558], [643, 746]]),
  packedRow(446, 543, [[53, 200], [312, 479], [573, 700]]),
  packedRow(638, 730, [
    [57, 154], [254, 354], [472, 567], [669, 789], [880, 986], [1098, 1181]
  ]),
  packedRow(817, 904, [[63, 144], [254, 326]]),
  packedRow(979, 1073, [
    [55, 146], [250, 348], [460, 563], [679, 767], [882, 982], [1093, 1168]
  ]),
  packedRow(257, 552, [
    [30, 253], [300, 533], [586, 823], [864, 1145],
    [1199, 1403], [1454, 1641], [1702, 1888], [1943, 2132]
  ])
]);

export const CHARACTER_ATLAS_JOBS = Object.freeze([
  ...WEAPON_ORDER.map((weaponId) => job(
    `player:${weaponId}`,
    PLAYER_SOURCE_BY_WEAPON[weaponId],
    HUNTER
  )),
  job('enemy:charger', 'assets/source/characters/charger-source.png', [
    ...COMMON, '#173b26', '#28683f', '#31d17f', '#7dff9b', '#ff6f5c', '#ffb84a'
  ]),
  job('enemy:dodger', 'assets/source/characters/dodger-source.png', [
    ...COMMON, '#102a26', '#1f5549', '#4e8d78', '#a8f5d0', '#8d7cff', '#ff6f5c'
  ]),
  job('enemy:sniper', 'assets/source/characters/sniper-source.png', [
    ...COMMON, '#4c3217', '#8a5c1e', '#ffcd54', '#fff2a8', '#ff6f5c', '#5ee7ff'
  ]),
  job('enemy:tank', 'assets/source/characters/tank-source.png', [
    ...COMMON, '#142f20', '#245438', '#3f7f4f', '#7dff9b', '#b6d58a', '#ff6f5c'
  ]),
  job('enemy:speedster', 'assets/source/characters/speedster-source.png', [
    ...COMMON, '#10271d', '#25462d', '#3f7f4f', '#7dff9b', '#5ee7ff', '#ffb84a'
  ]),
  job('enemy:support', 'assets/source/characters/support-source.png', [
    ...COMMON, '#2f2610', '#70561a', '#ffcd54', '#fff2a8', '#7dff9b', '#5ee7ff'
  ]),
  job('enemy:shield_guard', 'assets/source/characters/shield-guard-source.png', [
    ...COMMON, '#20282e', '#38454d', '#53656c', '#5ee7ff', '#74ffd6', '#f7fbff', '#ffb84a'
  ]),
  job('enemy:hazard', 'assets/source/characters/hazard-source.png', [
    ...COMMON, '#27101f', '#54203d', '#8e2f5e', '#d64f83', '#ff58d2', '#f0d7ad', '#ff8d3e'
  ]),
  job('enemy:splitter', 'assets/source/characters/splitter-source.png', [
    ...COMMON, '#111a2c', '#243b54', '#31647a', '#44f5ff', '#bffcff', '#8d7cff'
  ]),
  job('enemy:time_warper', 'assets/source/characters/time-warper-source.png', [
    ...COMMON, '#241d18', '#4d3927', '#80603a', '#b78a55', '#ffd166', '#f4e2c0', '#5ee7ff'
  ]),
  job('boss:rhythm_gatekeeper', 'assets/source/characters/rhythm-gatekeeper-source.png', [
    ...COMMON, '#10291b', '#225f39', '#31d17f', '#7dff9b', '#ffcd54', '#ff6f5c',
    '#5ee7ff', '#8d7cff'
  ], {
    packedRows: true,
    framePadding: 4,
    frameRegions: BOSS_FRAME_REGIONS,
    rowSources: { 6: 'assets/source/characters/rhythm-gatekeeper-death-source.png' }
  })
]);

function job(key, source, palette, options = {}) {
  return Object.freeze({
    key,
    source,
    output: CHARACTER_ANIMATION_SPECS[key].image,
    metadata: CHARACTER_ANIMATION_SPECS[key].metadata,
    palette: Object.freeze(palette),
    alphaThreshold: 96,
    packedRows: options.packedRows ?? false,
    framePadding: options.framePadding ?? 0,
    frameRegions: options.frameRegions ?? Object.freeze([]),
    rowSources: Object.freeze({ ...(options.rowSources ?? {}) }),
    spec: CHARACTER_ANIMATION_SPECS[key]
  });
}

function packedRow(top, bottom, ranges) {
  return Object.freeze(ranges.map(([left, right]) => Object.freeze({
    left,
    right,
    top,
    bottom
  })));
}
