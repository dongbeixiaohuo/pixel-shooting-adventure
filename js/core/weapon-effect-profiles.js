import { clamp } from './math.js';

export const ATTACK_SIGNATURE_ORDER = Object.freeze([
  'basic_knife',
  'combat_knife',
  'pierce_lance',
  'orbit_blade',
  'scatter_fang',
  'pulse_rifle',
  'void_repeater',
  'thunder_bow',
  'chrono_cannon',
  'singularity_lotus',
  'starfall_staff',
  'prism_beam',
  'rune_codex',
  'spirit_bell',
  'corrosive_hex'
]);

const rows = {
  basic_knife: signature('automatic', 'rune_blade', 'rune_ticks', 8, 'rune_chip',
    { type: 'rune_cross', trigger: 'same_target_hits', count: 3, damageScale: 0.55, radius: 34 },
    { baseDamageScale: 0.84, expectedDamageScale: 0.84 + 0.55 / 3, baselineDamageScale: 1, intensity: 1.6 }),
  combat_knife: signature('automatic', 'prism_crescent', 'mirror_sliver', 6, 'prism_cut',
    { type: 'mirror_slash', trigger: 'same_target_hits', count: 2, delayMs: 90, damageScale: 0.36, lineLength: 92 },
    { baseDamageScale: 0.82, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 2.4 }),
  pierce_lance: signature('windup', 'sun_lance', 'heat_line', 7, 'sun_spark',
    { type: 'sun_endpoint', trigger: 'release', damageScale: 0.18, radius: 30 },
    { windupMs: 70, baseDamageScale: 0.82, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 3.6 }),
  orbit_blade: signature('automatic', 'echo_saw', 'orbit_echo', 10, 'saw_spark',
    { type: 'echo_cut', trigger: 'outbound_and_return', damageScale: 0.08, lineLength: 120 },
    { baseDamageScale: 0.46, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 2.8 }),
  scatter_fang: signature('automatic', 'fang_pellet', 'powder_teeth', 5, 'fang_chip',
    { type: 'bite', trigger: 'same_attack_ratio', ratio: 0.6, damageScale: 0.18, radius: 28 },
    { baseDamageScale: 0.82, expectedDamageScale: 1, baselineDamageScale: 1, highRate: true, intensity: 2.2 }),
  pulse_rifle: signature('burst', 'pulse_bolt', 'pulse_steps', 5, 'pulse_dot',
    { type: 'cross_pulse', trigger: 'same_attack_hits', count: 3, damageScale: 0.16, radius: 26 },
    { burstOffsetsMs: [0, 55, 110], baseDamageScale: 0.28, expectedDamageScale: 1, baselineDamageScale: 1, highRate: true, intensity: 2.1 }),
  void_repeater: signature('automatic', 'void_shard', 'broken_space', 5, 'void_notch',
    { type: 'void_rift', trigger: 'same_target_hits', count: 3, damageScale: 0.09, pulses: 2, durationMs: 520, radius: 72 },
    { baseDamageScale: 0.94, expectedDamageScale: 1, baselineDamageScale: 1, highRate: true, intensity: 2.5 }),
  thunder_bow: signature('charge', 'thunder_arrow', 'electric_thread', 8, 'lightning_hit',
    { type: 'lightning_mark', trigger: 'full_charge_last_chain', damageScale: 0, radius: 38 },
    { charge: { minMs: 120, maxMs: 720, autoReleaseDelayMs: 180, thresholds: [0.35, 0.7, 1], movePenalty: 0.08 }, intensity: 5.4 }),
  chrono_cannon: signature('charge', 'chrono_shell', 'time_blocks', 10, 'chrono_impact',
    { type: 'rewind_echo', trigger: 'charge_at_least', ratio: 0.35, delayMs: 180, damageScale: 0.3, fullDamageScale: 0.5, radius: 42 },
    { charge: { minMs: 120, maxMs: 900, autoReleaseDelayMs: 180, thresholds: [0.35, 0.7, 1], movePenalty: 0.14 }, intensity: 8.5 }),
  singularity_lotus: signature('automatic', 'lotus_petal', 'spiral_dust', 10, 'gravity_tick',
    { type: 'lotus_collapse', trigger: 'field_expire', damageScale: 0.15, radius: 90 },
    { baseDamageScale: 0.5, fieldDamageScale: 0.35, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 7.5 }),
  starfall_staff: signature('windup', 'meteor', 'meteor_sparks', 8, 'meteor_hit',
    { type: 'starburst', trigger: 'last_projectile_hit', damageScale: 0.16, radius: 38 },
    { windupMs: 180, projectileCount: 3, baseDamageScale: 0.28, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 5.5 }),
  prism_beam: signature('windup', 'prism_beam', 'chromatic_edge', 0, 'prism_contact',
    { type: 'prism_afterimage', trigger: 'projectile_expire', damageScale: 0, durationMs: 120 },
    { windupMs: 90, baseDamageScale: 1, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 4.8 }),
  rune_codex: signature('windup', 'rune_zone', 'rune_nodes', 0, 'rune_pulse',
    { type: 'codex_collapse', trigger: 'field_expire', damageScale: 0.8, radius: 58 },
    { windupMs: 120, baseDamageScale: 0.84, expectedDamageScale: 5, baselineDamageScale: 5, intensity: 5.2 }),
  spirit_bell: signature('windup', 'spirit', 'spirit_tail', 6, 'spirit_spark',
    { type: 'spirit_return', trigger: 'summon_expire', damageScale: 0, durationMs: 360 },
    { windupMs: 120, baseDamageScale: 1, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 3.8 }),
  corrosive_hex: signature('automatic', 'hex_bottle', 'toxic_drops', 7, 'corrosive_break',
    { type: 'curse_shatter', trigger: 'curse_expire_or_death', damageScale: 0, durationMs: 260 },
    { baseDamageScale: 1, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 3.2 })
};

export const WEAPON_EFFECT_PROFILES = Object.freeze(Object.fromEntries(
  ATTACK_SIGNATURE_ORDER.map((id) => [id, freezeProfile({ id, ...rows[id] })])
));

export function getWeaponEffectProfile(weaponId) {
  const profile = WEAPON_EFFECT_PROFILES[weaponId];
  if (!profile) {
    throw new Error(`Unknown weapon effect profile: ${weaponId}`);
  }
  return profile;
}

export function getChargeReleasePlan(profile, ratio) {
  const chargeRatio = clamp(ratio, profile.charge.minMs / profile.charge.maxMs, 1);
  if (profile.id === 'thunder_bow') {
    if (chargeRatio < 0.35) return { chargeRatio, projectileCount: 1, projectileDamageScale: 1.1, finisherDamageScale: 0 };
    if (chargeRatio < 0.7) return { chargeRatio, projectileCount: 3, projectileDamageScale: 0.72, finisherDamageScale: 0 };
    return { chargeRatio, projectileCount: 5, projectileDamageScale: 0.55, finisherDamageScale: 0 };
  }

  if (chargeRatio < 0.35) return { chargeRatio, projectileCount: 1, projectileDamageScale: 0.94, finisherDamageScale: 0 };
  if (chargeRatio < 0.7) return { chargeRatio, projectileCount: 1, projectileDamageScale: 1.25, finisherDamageScale: 0.3 };
  return { chargeRatio, projectileCount: 1, projectileDamageScale: 1.75, finisherDamageScale: 0.5 };
}

export function estimateChargeDpsRatio(profile, ratio, cooldownMs) {
  const release = getChargeReleasePlan(profile, ratio);
  const chargeMs = Math.max(profile.charge.minMs, release.chargeRatio * profile.charge.maxMs);
  const totalScale = release.projectileCount * release.projectileDamageScale + release.finisherDamageScale;
  return totalScale * cooldownMs / (cooldownMs + chargeMs);
}

function signature(attackMode, projectileVisual, trailType, maxSegments, impactVisual, finisher, options) {
  return {
    attackMode,
    projectileVisual,
    trailVisual: { type: trailType, maxSegments },
    impactVisual,
    finisher,
    screenImpact: { intensity: options.intensity, minIntervalMs: 80 },
    ...options
  };
}

function freezeProfile(profile) {
  return Object.freeze({
    ...profile,
    trailVisual: Object.freeze({ ...profile.trailVisual }),
    finisher: Object.freeze({ ...profile.finisher }),
    screenImpact: Object.freeze({ ...profile.screenImpact }),
    charge: profile.charge
      ? Object.freeze({ ...profile.charge, thresholds: Object.freeze([...profile.charge.thresholds]) })
      : null,
    burstOffsetsMs: profile.burstOffsetsMs ? Object.freeze([...profile.burstOffsetsMs]) : null
  });
}
