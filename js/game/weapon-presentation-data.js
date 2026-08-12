export const PLAYER_WEAPON_POSES = Object.freeze(['idle', 'move-a', 'move-b', 'attack-a', 'attack-b']);

const PRESENTATION_ROWS = [
  ['basic_knife', 'blade', '#00ff88', '#f1fff8', [19, 16], [29, 11], 1],
  ['combat_knife', 'great-blade', '#5ee7ff', '#f1fff8', [18, 17], [31, 9], 2],
  ['pierce_lance', 'lance', '#74ffd6', '#ffcd54', [17, 17], [31, 6], 1],
  ['orbit_blade', 'orbit-ring', '#8d7cff', '#5ee7ff', [16, 16], [29, 8], 1],
  ['scatter_fang', 'knife-rack', '#ffb84a', '#f1fff8', [19, 16], [30, 10], 2],
  ['pulse_rifle', 'rifle', '#49a7ff', '#00ff88', [18, 17], [31, 13], 3],
  ['void_repeater', 'dual-repeater', '#8d7cff', '#ff58d2', [18, 16], [30, 12], 2],
  ['thunder_bow', 'longbow', '#ffcd54', '#5ee7ff', [18, 16], [31, 13], 2],
  ['chrono_cannon', 'shoulder-cannon', '#ff6f5c', '#ffcd54', [17, 16], [31, 10], 4],
  ['singularity_lotus', 'floating-lotus', '#ff58d2', '#8d7cff', [17, 14], [26, 7], 1],
  ['starfall_staff', 'prism-staff', '#5ee7ff', '#ff58d2', [18, 17], [25, 3], 1],
  ['prism_beam', 'beam-emitter', '#f1fff8', '#49a7ff', [17, 17], [31, 12], 3],
  ['rune_codex', 'floating-codex', '#74ffd6', '#49a7ff', [17, 15], [27, 8], 1],
  ['spirit_bell', 'spirit-bell', '#ffcd54', '#74ffd6', [19, 15], [27, 8], 2],
  ['corrosive_hex', 'curse-sigil', '#ff58d2', '#00ff88', [16, 15], [26, 8], 1]
];

export const WEAPON_PRESENTATION_ORDER = Object.freeze(PRESENTATION_ROWS.map(([id]) => id));

export const WEAPON_PRESENTATIONS = Object.freeze(Object.fromEntries(
  PRESENTATION_ROWS.map(([id, silhouette, color, accent, grip, muzzle, recoil]) => [
    id,
    Object.freeze({
      id,
      silhouette,
      color,
      accent,
      grip: Object.freeze(grip),
      muzzle: Object.freeze(muzzle),
      recoil,
      frames: Object.freeze(Object.fromEntries(
        PLAYER_WEAPON_POSES.map((pose) => [pose, `${id}:${pose}`])
      ))
    })
  ])
));

export function resolveWeaponIconFrame(weaponId) {
  const safeWeaponId = WEAPON_PRESENTATIONS[weaponId] ? weaponId : 'basic_knife';
  const index = WEAPON_PRESENTATION_ORDER.indexOf(safeWeaponId);
  return {
    weaponId: safeWeaponId,
    x: (index % 5) * 64,
    y: Math.floor(index / 5) * 64,
    w: 64,
    h: 64
  };
}

export function resolvePlayerWeaponFrame(weaponId, pose = 'idle', phase = 0) {
  const safeWeaponId = WEAPON_PRESENTATIONS[weaponId] ? weaponId : 'basic_knife';
  const weaponIndex = WEAPON_PRESENTATION_ORDER.indexOf(safeWeaponId);
  const framePose = pose === 'shoot'
    ? (phase % 2 ? 'attack-b' : 'attack-a')
    : pose === 'move'
      ? (phase % 2 ? 'move-b' : 'move-a')
      : 'idle';
  const poseIndex = PLAYER_WEAPON_POSES.indexOf(framePose);
  const presentation = WEAPON_PRESENTATIONS[safeWeaponId];
  return {
    key: presentation.frames[framePose],
    weaponId: safeWeaponId,
    pose: framePose,
    x: poseIndex * 32,
    y: weaponIndex * 32,
    w: 32,
    h: 32,
    grip: presentation.grip,
    muzzle: presentation.muzzle,
    recoil: presentation.recoil
  };
}
