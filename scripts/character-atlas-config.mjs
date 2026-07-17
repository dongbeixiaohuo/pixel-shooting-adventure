import { CHARACTER_ANIMATION_SPECS } from '../js/game/character-animation-data.js';

const COMMON = ['#061019', '#132b35', '#f1fff8', '#f0b889'];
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
  job('player:basic_knife', 'assets/source/characters/hunter-basic-knife-source.png', [
    ...COMMON, '#1d4960', '#3183a8', '#5ee7ff', '#00ff88', '#ffcd54', '#8d7cff'
  ]),
  job('enemy:charger', 'assets/source/characters/charger-source.png', [
    ...COMMON, '#173b26', '#28683f', '#31d17f', '#7dff9b', '#ff6f5c', '#ffb84a'
  ]),
  job('enemy:sniper', 'assets/source/characters/sniper-source.png', [
    ...COMMON, '#4c3217', '#8a5c1e', '#ffcd54', '#fff2a8', '#ff6f5c', '#5ee7ff'
  ]),
  job('enemy:tank', 'assets/source/characters/tank-source.png', [
    ...COMMON, '#142f20', '#245438', '#3f7f4f', '#7dff9b', '#b6d58a', '#ff6f5c'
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
