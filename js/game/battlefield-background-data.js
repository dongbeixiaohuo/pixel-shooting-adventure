import { getBossEcosystemForLevel, getEcosystemStage } from './boss-ecosystem-data.js';

const KIT_DEFINITIONS = [
  kit({
    ecosystemId: 'thorn_court',
    name: '藤冠狩庭',
    assetPrefix: 'thorn-court',
    motif: 'thorn_grove',
    motion: 'pollen_drift',
    palette: colors('#061319', '#0b211c', '#153329', '#2f6846', '#65e7a0', '#ffcd54', '#ff6f5c', '#102823'),
    stages: ['hunting_threshold', 'thorn_fence', 'spore_nursery', 'crown_approach', 'crown_hunting_ring']
  }),
  kit({
    ecosystemId: 'verdant_core',
    name: '翠核眷族',
    assetPrefix: 'verdant-core',
    motif: 'heartwood_chamber',
    motion: 'life_afterimage',
    palette: colors('#091512', '#17271f', '#354536', '#66794f', '#a7e16f', '#ffc857', '#e66f5c', '#182720'),
    stages: ['heartwood_entry', 'sap_conduits', 'rebirth_nursery', 'mother_root_shadow', 'verdant_core_chamber']
  }),
  kit({
    ecosystemId: 'solar_array',
    name: '日冕阵列',
    assetPrefix: 'solar-array',
    motif: 'heliostat_desert',
    motion: 'solar_dust',
    palette: colors('#101426', '#25243a', '#57513b', '#8d793e', '#ffd45c', '#5ee7ff', '#ff6f5c', '#23273b'),
    stages: ['dawn_apron', 'mirror_rail', 'heliostat_field', 'corona_lock', 'solar_crosshair']
  }),
  kit({
    ecosystemId: 'heat_ledger',
    name: '热债账庭',
    assetPrefix: 'heat-ledger',
    motif: 'furnace_ledger',
    motion: 'heat_shimmer',
    palette: colors('#130f14', '#25181c', '#3a2728', '#7a3d35', '#ff654d', '#5ee7ff', '#ffbf3f', '#231a1d'),
    stages: ['debtor_yard', 'furnace_lines', 'audit_chamber', 'creditor_shadow', 'heat_ledger_ring']
  }),
  kit({
    ecosystemId: 'seventh_anchor',
    name: '第七锚群',
    assetPrefix: 'seventh-anchor',
    motif: 'drowned_anchor_station',
    motion: 'anchor_echo',
    palette: colors('#061521', '#0b2632', '#173847', '#36667a', '#58d6ff', '#d6b15c', '#ff6f5c', '#102b35'),
    stages: ['drowned_quay', 'mooring_chains', 'echo_basin', 'seventh_descent', 'anchor_clock']
  }),
  kit({
    ecosystemId: 'memory_tide',
    name: '忆潮鲸群',
    assetPrefix: 'memory-tide',
    motif: 'whalebone_archive',
    motion: 'memory_current',
    palette: colors('#0a1024', '#171c38', '#273052', '#465a7c', '#35aee8', '#a58bff', '#ff6f87', '#171f39'),
    stages: ['archive_shore', 'bone_stacks', 'recall_current', 'whale_shadow', 'mnemonic_maw']
  }),
  kit({
    ecosystemId: 'fallen_poles',
    name: '坠星双极',
    assetPrefix: 'fallen-poles',
    motif: 'split_observatory',
    motion: 'polar_stardust',
    palette: colors('#0f121d', '#1d2032', '#30364e', '#59627e', '#aeb8ff', '#78e7ff', '#ff6f9c', '#202438'),
    stages: ['observatory_rift', 'north_south_nodes', 'orbit_lattice', 'twin_convergence', 'binary_crater']
  }),
  kit({
    ecosystemId: 'atlas_gate',
    name: '断层门阵',
    assetPrefix: 'atlas-gate',
    motif: 'fault_gate_fortress',
    motion: 'gate_shift',
    palette: colors('#0f141c', '#1e2633', '#323b49', '#626d7d', '#a7b0ff', '#b9f27c', '#ff8c5a', '#242d39'),
    stages: ['fault_foothold', 'gate_tracks', 'moving_bastions', 'atlas_shadow', 'gravity_gate_court']
  }),
  kit({
    ecosystemId: 'entropy_forge',
    name: '熵炉余烬',
    assetPrefix: 'entropy-forge',
    motif: 'obsidian_crucible',
    motion: 'entropy_cinders',
    palette: colors('#130b13', '#27131c', '#3d2027', '#68333a', '#ff4b2b', '#56d9c8', '#ffbf3f', '#24151c'),
    stages: ['obsidian_apron', 'slag_channels', 'overheat_vents', 'executor_shadow', 'entropy_crucible']
  }),
  kit({
    ecosystemId: 'collapse_protocol',
    name: '崩解协议军',
    assetPrefix: 'collapse-protocol',
    motif: 'broken_command_center',
    motion: 'protocol_scan',
    palette: colors('#06111b', '#111f2b', '#203244', '#3e5364', '#ff4b3e', '#58d6ff', '#f1fff8', '#152431'),
    stages: ['command_ruin', 'module_lanes', 'rewrite_matrix', 'vanguard_override', 'collapse_core']
  }),
  kit({
    ecosystemId: 'null_court',
    name: '零点王庭',
    assetPrefix: 'null-court',
    motif: 'prism_void_palace',
    motion: 'null_shards',
    palette: colors('#05070b', '#11151a', '#22282d', '#48535a', '#f1fff8', '#58d6ff', '#ff58d2', '#171c21'),
    stages: ['white_threshold', 'mirror_gallery', 'borrowed_fragments', 'regent_shadow', 'zero_throne']
  })
];

export const BATTLEFIELD_BACKGROUND_KITS = Object.freeze(Object.fromEntries(
  KIT_DEFINITIONS.map((definition) => [definition.ecosystemId, defineKit(definition)])
));

export const BATTLEFIELD_BACKGROUND_LIST = Object.freeze(Object.values(BATTLEFIELD_BACKGROUND_KITS));

export function getBattlefieldBackground(level) {
  const ecosystem = getBossEcosystemForLevel(level);
  const kitDefinition = BATTLEFIELD_BACKGROUND_KITS[ecosystem.id];
  if (!kitDefinition) return null;
  return kitDefinition.stages[getEcosystemStage(level) - 1] ?? null;
}

export function getBackgroundAnimation(scene, worldTimeMs, bossPhase = 1) {
  const time = Math.max(0, Number(worldTimeMs) || 0);
  const seed = scene.motionSeed;
  const pulse = 0.78 + Math.sin(time / (390 + seed * 17) + seed * 0.37) * 0.22;
  const animation = {
    ambientOffsetX: Math.round(Math.sin(time / (680 + seed * 23) + seed) * (4 + seed % 4)),
    ambientOffsetY: Math.floor((time / (64 + seed * 3) + seed * 7) % 54),
    structureShift: Number(Math.sin(time / (500 + seed * 19) + seed * 0.21).toFixed(4)),
    pulse: Number((scene.pulseIntensity * pulse).toFixed(4)),
    frame: Math.floor(time / (150 + seed * 5)) % 8,
    scanOffset: Math.floor((time / (42 + seed * 2) + seed * 11) % 96),
    arenaInfluence: 0
  };

  if (scene.bossArena) {
    const phase = Math.max(1, Math.min(3, Math.floor(Number(bossPhase) || 1)));
    animation.arenaInfluence = Number(((0.24 + phase * 0.17) * pulse).toFixed(4));
  }

  return Object.freeze(animation);
}

function kit(definition) {
  return definition;
}

function colors(dark, base, material, structure, accent, secondary, danger, quiet) {
  return Object.freeze({ dark, base, material, structure, accent, secondary, danger, quiet });
}

function defineKit(definition) {
  const motionSeed = KIT_DEFINITIONS.findIndex((candidate) => candidate.ecosystemId === definition.ecosystemId) + 1;
  const stages = definition.stages.map((stageId, index) => Object.freeze({
    ecosystemId: definition.ecosystemId,
    ecosystemName: definition.name,
    motif: definition.motif,
    motion: definition.motion,
    motionSeed,
    palette: definition.palette,
    stage: index + 1,
    id: `${definition.ecosystemId}_${stageId}`,
    asset: `assets/backgrounds/${definition.assetPrefix}-stage-${index + 1}.png`,
    ambientCount: 5 + index * 2 + motionSeed % 2,
    pulseIntensity: Number((0.12 + index * 0.12).toFixed(2)),
    bossArena: index === 4
  }));

  return Object.freeze({
    ecosystemId: definition.ecosystemId,
    name: definition.name,
    assetPrefix: definition.assetPrefix,
    motif: definition.motif,
    motion: definition.motion,
    motionSeed,
    palette: definition.palette,
    stages: Object.freeze(stages)
  });
}
