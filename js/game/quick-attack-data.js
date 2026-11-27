import { AUTHORED_ATTACK_DATA, createPackedAttackRegistry, defineAttackProfile, getHostileAttackProfile } from './hostile-attack-data.js';

// Short-run lessons reuse the authored shapes/collision system, not campaign rotations.
const leap = getHostileAttackProfile('thorn_hound').patterns.leap_sprout;
const blades = getHostileAttackProfile('vine_duelist').patterns.cross_cut;
const crown = getHostileAttackProfile('rhythm_gatekeeper').patterns;
const needles = {
  ...crown.needle_rain, telegraphMs: 1000, repeatTelegraphScale: 1, recoverMs: 2400,
  actions: crown.needle_rain.actions.map((a) => ({ ...a, params: { ...a.params, count: 5, speed: 250 } }))
};
const cross = {
  ...crown.vine_cross, telegraphMs: 1100, repeatTelegraphScale: 1,
  actions: crown.vine_cross.actions.map((a) => ({ ...a, params: { ...a.params, axisLock: true } }))
};
const wall = {
  ...crown.thorn_wall, telegraphMs: 1100, repeatTelegraphScale: 1, recoverMs: 5200,
  telegraph: { ...crown.thorn_wall.telegraph, safeGap: 144 },
  actions: crown.thorn_wall.actions.map((a) => ({ ...a, params: { ...a.params, speed: 150, thickness: 18, gapSize: 144 } }))
};

export const QUICK_ATTACK_PROFILES = import.meta.env?.DEV === false
  ? createPackedAttackRegistry(AUTHORED_ATTACK_DATA.quick)
  : Object.freeze(Object.fromEntries([
  defineAttackProfile({
    id: 'quick_dodge', name: '侧移躲冲刺', rotation: ['leap'],
    patterns: [{ ...leap, id: 'leap', telegraphMs: 1000, repeatTelegraphScale: 1,
      actions: [{ ...leap.actions[0], damageShare: 1, params: { ...leap.actions[0].params, speed: 340 } }] }]
  }),
  defineAttackProfile({
    id: 'quick_parry', name: '投刃挡空心弹', rotation: ['blades'],
    patterns: [{ ...blades, id: 'blades', telegraphMs: 900, repeatTelegraphScale: 1,
      actions: blades.actions.map((a) => ({ ...a, params: { ...a.params, speed: 250 } })) }]
  }),
  defineAttackProfile({
    id: 'quick_reposition', name: '寻找墙体缺口', rotation: ['wall'],
    patterns: [{ ...wall, id: 'wall' }]
  }),
  defineAttackProfile({
    id: 'quick_boss', name: '三拍试炼', boss: true,
    // Health never skips a lesson; a skilled player can still defeat the Boss early.
    rotation: ['needle_rain', 'vine_cross', 'thorn_wall', 'crossfire', 'cross_followup'],
    // Overlap two separately warned casts. One multi-action cast would only warn its first action.
    patterns: [needles, cross, wall,
      { ...needles, id: 'crossfire', recoverMs: 0,
        actions: needles.actions.map((a) => ({ ...a, damageShare: 0.5 })) },
      { ...cross, id: 'cross_followup', recoverMs: 2400,
        actions: cross.actions.map((a) => ({ ...a, damageShare: 0.5 })) }
    ]
  })
].map((profile) => [profile.id, profile])));

export function getQuickAttackProfile(source) {
  const id = typeof source === 'string' ? source : source?.attackProfileId;
  return typeof id === 'string' && Object.hasOwn(QUICK_ATTACK_PROFILES, id) ? QUICK_ATTACK_PROFILES[id] : null;
}
