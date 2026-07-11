import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ATTACK_SIGNATURE_ORDER,
  WEAPON_EFFECT_PROFILES,
  estimateChargeDpsRatio,
  getChargeReleasePlan,
  getWeaponEffectProfile
} from '../js/core/weapon-effect-profiles.js';
import { getWeaponStats, WEAPON_ORDER } from '../js/core/weapon-system.js';

test('all collectible weapons have complete and unique attack signatures', () => {
  assert.deepEqual(ATTACK_SIGNATURE_ORDER, WEAPON_ORDER);
  assert.deepEqual(Object.keys(WEAPON_EFFECT_PROFILES), WEAPON_ORDER);
  assert.equal(new Set(Object.values(WEAPON_EFFECT_PROFILES).map((profile) => profile.projectileVisual)).size, 15);

  for (const weaponId of WEAPON_ORDER) {
    const profile = getWeaponEffectProfile(weaponId);
    assert.ok(['automatic', 'burst', 'charge', 'windup'].includes(profile.attackMode));
    assert.notEqual(profile.projectileVisual, 'standard');
    assert.ok(profile.trailVisual.maxSegments >= 0 && profile.trailVisual.maxSegments <= 10);
    assert.ok(profile.impactVisual);
    assert.ok(profile.finisher.type);
    assert.ok(profile.screenImpact.minIntervalMs >= 80);
    assert.ok(profile.screenImpact.intensity <= (profile.highRate ? 2.5 : 12));
  }
});

test('non-charge signatures preserve their former expected damage budget', () => {
  for (const profile of Object.values(WEAPON_EFFECT_PROFILES)) {
    if (profile.attackMode === 'charge') continue;
    const ratio = profile.expectedDamageScale / profile.baselineDamageScale;
    assert.ok(ratio >= 0.92 && ratio <= 1.08, `${profile.id} budget ratio ${ratio}`);
  }
});

test('charge weapons keep tap and full-charge DPS inside approved bounds at level one and five', () => {
  for (const weaponId of ['thunder_bow', 'chrono_cannon']) {
    const profile = getWeaponEffectProfile(weaponId);
    for (const level of [1, 5]) {
      const cooldownMs = getWeaponStats(weaponId, level).cooldownMs;
      const tap = estimateChargeDpsRatio(profile, profile.charge.minMs / profile.charge.maxMs, cooldownMs);
      const full = estimateChargeDpsRatio(profile, 1, cooldownMs);
      assert.ok(tap >= 0.78, `${weaponId} Lv.${level} tap ratio ${tap}`);
      assert.ok(full <= 1.12, `${weaponId} Lv.${level} full ratio ${full}`);
    }
    assert.ok(getChargeReleasePlan(profile, 1).projectileCount >= 1);
  }
});

test('unknown weapon profiles fail loudly instead of falling back', () => {
  assert.throws(() => getWeaponEffectProfile('missing_weapon'), /Unknown weapon effect profile/);
});
