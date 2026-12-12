import { AUTHORED_ATTACK_DATA, createPackedAttackRegistry, defineAttackProfile, getHostileAttackProfile } from './hostile-attack-data.js';
import { AWAKEN_AT, QUICK_GUARDIANS } from './quick-run-system.js';

export const QUICK_ATTACK_PROFILES = import.meta.env?.DEV === false
  ? createPackedAttackRegistry(AUTHORED_ATTACK_DATA.quick)
  : buildQuickProfiles();

// Packed clients already have these variants. Keep their preparation out of boot.
function buildQuickProfiles() {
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

  return Object.freeze(Object.fromEntries([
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
}

// Each returning encounter opens with the lesson signalled by its guardian.
// Leave the authored warnings, hit shapes and the shared daily rotation intact.
const boss = QUICK_ATTACK_PROFILES.quick_boss;
// Keep solo attacks separate until the last damaging frame. Trim only the
// downtime between them so upgraded blades can see the complete lesson.
const intro = { ...boss, initialCooldownMs: 80, patterns: { ...boss.patterns,
  vine_cross: { ...boss.patterns.vine_cross, recoverMs: 500 }
} };
const trials = [
  ['crossfire', 'cross_followup', 'thorn_wall', 'needle_rain'],
  ['needle_rain', 'crossfire', 'cross_followup', 'thorn_wall'],
  ['thorn_wall', 'vine_cross', 'crossfire', 'cross_followup']
].map((rotation, index) => {
  const { visualId, signature } = QUICK_GUARDIANS[index];
  // The director cancels the previous cast and grants a 700 ms transition.
  // Keep the full first warning on every repetition in the casual mode.
  const move = getHostileAttackProfile(visualId).patterns[signature];
  return { ...boss, initialCooldownMs: 220, rotation, phases: [
    { minHealthRatio: AWAKEN_AT, rotation },
    { minHealthRatio: 0, rotation: [signature, 'needle_rain', signature, 'vine_cross'] }
  ], patterns: {
    ...boss.patterns,
    [signature]: { ...move, repeatTelegraphScale: 1 },
    needle_rain: { ...boss.patterns.needle_rain, recoverMs: 600 },
    cross_followup: { ...boss.patterns.cross_followup, recoverMs: 850 },
    thorn_wall: { ...boss.patterns.thorn_wall, recoverMs: 1900 }
  } };
});

export function getQuickAttackProfile(source) {
  const id = typeof source === 'string' ? source : source?.attackProfileId;
  if (id === 'quick_boss' && source.intro) return intro;
  if (id === 'quick_boss' && trials[source.trial]) return trials[source.trial];
  return typeof id === 'string' && Object.hasOwn(QUICK_ATTACK_PROFILES, id) ? QUICK_ATTACK_PROFILES[id] : null;
}
