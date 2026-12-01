import { CHARACTER_ANIMATION_SPECS, QUICK_THORN_HOUND_VISUAL_ID } from '../js/game/character-animation-data.js';
import { WEAPON_ORDER } from '../js/core/weapon-system.js';
import { BOSS_MINION_DEFINITIONS } from '../js/game/boss-ecosystem-data.js';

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
  enemyJob('charger', 'assets/source/characters/charger-source.png', [
    ...COMMON, '#173b26', '#28683f', '#31d17f', '#7dff9b', '#ff6f5c', '#ffb84a'
  ]),
  enemyJob('dodger', 'assets/source/characters/dodger-source.png', [
    ...COMMON, '#102a26', '#1f5549', '#4e8d78', '#a8f5d0', '#8d7cff', '#ff6f5c'
  ]),
  enemyJob('sniper', 'assets/source/characters/sniper-source.png', [
    ...COMMON, '#4c3217', '#8a5c1e', '#ffcd54', '#fff2a8', '#ff6f5c', '#5ee7ff'
  ]),
  enemyJob('tank', 'assets/source/characters/tank-source.png', [
    ...COMMON, '#142f20', '#245438', '#3f7f4f', '#7dff9b', '#b6d58a', '#ff6f5c'
  ]),
  enemyJob('speedster', 'assets/source/characters/speedster-source.png', [
    ...COMMON, '#10271d', '#25462d', '#3f7f4f', '#7dff9b', '#5ee7ff', '#ffb84a'
  ]),
  enemyJob('support', 'assets/source/characters/support-source.png', [
    ...COMMON, '#2f2610', '#70561a', '#ffcd54', '#fff2a8', '#7dff9b', '#5ee7ff'
  ]),
  enemyJob('shield_guard', 'assets/source/characters/shield-guard-source.png', [
    ...COMMON, '#20282e', '#38454d', '#53656c', '#5ee7ff', '#74ffd6', '#f7fbff', '#ffb84a'
  ]),
  enemyJob('hazard', 'assets/source/characters/hazard-source.png', [
    ...COMMON, '#27101f', '#54203d', '#8e2f5e', '#d64f83', '#ff58d2', '#f0d7ad', '#ff8d3e'
  ]),
  enemyJob('splitter', 'assets/source/characters/splitter-source.png', [
    ...COMMON, '#111a2c', '#243b54', '#31647a', '#44f5ff', '#bffcff', '#8d7cff'
  ]),
  enemyJob('time_warper', 'assets/source/characters/time-warper-source.png', [
    ...COMMON, '#241d18', '#4d3927', '#80603a', '#b78a55', '#ffd166', '#f4e2c0', '#5ee7ff'
  ]),
  job(`enemy:${QUICK_THORN_HOUND_VISUAL_ID}`, 'assets/source/characters/quick-thorn-hound-source.png', [
    '#130e18', '#211720', '#30202c', '#432735', '#553341', '#6d414a', '#825353', '#98645a',
    '#ac7864', '#c18b6b', '#d3a47d', '#e4ba8e', '#edd2a9', '#f6e6c7',
    '#984816', '#c26820', '#f09733', '#ffc85a'
  ]),
  ...BOSS_MINION_DEFINITIONS.map(minion => job(`enemy:${minion.id}`, null, [], { chapterMinion: minion })),
  job('boss:rhythm_gatekeeper', 'assets/source/characters/rhythm-gatekeeper-source.png', [
    ...COMMON, '#10291b', '#225f39', '#31d17f', '#7dff9b', '#ffcd54', '#ff6f5c',
    '#5ee7ff', '#8d7cff'
  ], {
    packedRows: true,
    framePadding: 4,
    frameRegions: BOSS_FRAME_REGIONS,
    rowSources: { 6: 'assets/source/characters/rhythm-gatekeeper-death-source.png' }
  }),
  job('boss:forest_guardian', 'assets/source/bosses/forest-guardian-concept.png', [
    ...COMMON, '#0d1d13', '#173b26', '#225f39', '#31d17f', '#62d66f', '#7dff9b',
    '#d9e7b0', '#fff4ca', '#d89a35', '#ff6f5c'
  ], {
    framePadding: 5,
    conceptAnimation: {
      accent: '#31d17f',
      secondary: '#7dff9b'
    }
  }),
  job('boss:helion', 'assets/source/bosses/helion-concept.png', [
    ...COMMON, '#241708', '#4d2d0a', '#8a5c1e', '#d89a35', '#ffb84a', '#ffcd54',
    '#fff2a8', '#fff8de', '#ff6f5c', '#ff3d3d'
  ], {
    framePadding: 5,
    conceptAnimation: {
      accent: '#ffcd54',
      secondary: '#fff2a8'
    }
  }),
  job('boss:mnemosyne', 'assets/source/bosses/mnemosyne-concept.png', [
    ...COMMON, '#071024', '#0c1f48', '#14366f', '#205fa6', '#35aee8', '#58d6ff',
    '#a5efff', '#ecfbff', '#806dff', '#ff6f5c'
  ], {
    framePadding: 4,
    conceptAnimation: {
      accent: '#58d6ff',
      secondary: '#a5efff'
    }
  }),
  job('boss:atlas_gatekeeper', 'assets/source/bosses/atlas-gatekeeper-concept.png', [
    ...COMMON, '#11141c', '#242a36', '#3c4353', '#626b80', '#8993ad', '#a7b0ff',
    '#dbe0ff', '#f5f7ff', '#9a6f55', '#ff6f5c'
  ], {
    framePadding: 4,
    conceptAnimation: {
      accent: '#a7b0ff',
      secondary: '#dbe0ff'
    }
  }),
  job('boss:vulcan_executor', 'assets/source/bosses/vulcan-executor-concept.png', [
    ...COMMON, '#140d0d', '#291517', '#4a2020', '#76251f', '#b43524', '#ff4b2b',
    '#ff7b22', '#ffbf3f', '#fff0a8', '#ff6f5c'
  ], {
    framePadding: 4,
    conceptAnimation: {
      accent: '#ff654d',
      secondary: '#ffbf3f'
    }
  }),
  job('boss:null_regent', 'assets/source/bosses/null-regent-concept.png', [
    ...COMMON, '#0b1018', '#1c2430', '#3b4656', '#707b8e', '#aeb9c9', '#d8f7ff',
    '#f1fff8', '#ffffff', '#58d6ff', '#d6aa4d', '#ff6f5c'
  ], {
    framePadding: 4,
    conceptAnimation: {
      accent: '#f1fff8',
      secondary: '#58d6ff'
    }
  }),
  job('boss:solar_sniper_array', 'assets/source/bosses/solar-sniper-array-concept.png', [
    ...COMMON, '#17150f', '#302b20', '#5b4927', '#8e6b25', '#c9962f', '#ffcd54',
    '#ffe27a', '#fff1b8', '#fff9e4', '#ff6f5c'
  ], {
    framePadding: 4,
    conceptAnimation: {
      accent: '#ffcd54',
      secondary: '#fff1b8'
    }
  }),
  job('boss:seventh_anchor', 'assets/source/bosses/seventh-anchor-concept.png', [
    ...COMMON, '#07131f', '#10283b', '#16445d', '#1f6f8a', '#2da8c7', '#58d6ff',
    '#a5efff', '#e8fbff', '#a88745', '#ff6f5c'
  ], {
    framePadding: 4,
    conceptAnimation: {
      accent: '#58d6ff',
      secondary: '#a5efff'
    }
  }),
  job('boss:fallen_star_twins', 'assets/source/bosses/fallen-star-twins-concept.png', [
    ...COMMON, '#10131a', '#272c36', '#414957', '#697386', '#949eb4', '#aeb8ff',
    '#c9ecff', '#f1f5ff', '#7d82bf', '#ff6f5c'
  ], {
    framePadding: 4,
    conceptAnimation: {
      accent: '#aeb8ff',
      secondary: '#c9ecff'
    }
  }),
  job('boss:null_vanguard', 'assets/source/bosses/null-vanguard-concept.png', [
    ...COMMON, '#100b0d', '#251014', '#43151b', '#70202a', '#a52b35', '#ff4b3e',
    '#ff8177', '#f1fff8', '#58d6ff', '#ff6f5c'
  ], {
    framePadding: 4,
    conceptAnimation: {
      accent: '#ff4b3e',
      secondary: '#f1fff8'
    }
  })
]);

function enemyJob(id, source, palette) {
  return job(`enemy:${id}`, source, palette, {
    variantStyle: { bodyPlan: id }
  });
}

function job(key, source, palette, options = {}) {
  return Object.freeze({
    key,
    source,
    chapterMinion: options.chapterMinion ?? null,
    output: CHARACTER_ANIMATION_SPECS[key].image,
    metadata: CHARACTER_ANIMATION_SPECS[key].metadata,
    palette: Object.freeze(palette),
    alphaThreshold: 96,
    packedRows: options.packedRows ?? false,
    framePadding: options.framePadding ?? 0,
    frameRegions: options.frameRegions ?? Object.freeze([]),
    rowSources: Object.freeze({ ...(options.rowSources ?? {}) }),
    conceptAnimation: options.conceptAnimation
      ? Object.freeze({ ...options.conceptAnimation })
      : null,
    variantStyle: options.variantStyle
      ? Object.freeze({ ...options.variantStyle })
      : null,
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
