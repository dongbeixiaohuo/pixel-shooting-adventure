import assert from 'node:assert/strict';

import { applyUpgrade, createPlayerProgression } from '../js/core/progression.js';
import { estimateChargeDpsRatio, getWeaponEffectProfile } from '../js/core/weapon-effect-profiles.js';
import { getWeaponStats, WEAPON_ORDER, WEAPONS } from '../js/core/weapon-system.js';
import { buildEncounter, createEnemy, getThemeForLevel } from '../js/game/encounter-system.js';
import { getBossGemDrops, getEnemyGemDrops } from '../js/game/resource-system.js';

const originalRandom = Math.random;
Math.random = createSeededRandom(0x51a7f00d);

try {
  const expectedDrops = simulateDrops(4000, 10);
  const progression = createPlayerProgression();
  const gems = { normal: 30, ultimate: 8, advanced: 0, shield: 0 };

  for (let index = 0; index < 3; index += 1) {
    assert.equal(applyUpgrade(progression, gems, 'bulletSize').applied, true);
  }
  assert.equal(applyUpgrade(progression, gems, 'bulletSize').reason, 'max-level');
  assert.equal(progression.bladeSizeMultiplier, 1.75);
  assert.equal(progression.bladeDamageMultiplier, 1.35);
  assert.equal(progression.bladePierceBonus, 2);

  for (let index = 0; index < 4; index += 1) {
    assert.equal(applyUpgrade(progression, gems, 'weapon').applied, true);
  }
  assert.equal(gems.ultimate, 0, 'four weapon levels should cost eight ultimate gems in total');

  assert.ok(expectedDrops.ultimate >= 7.5, `expected ultimate drops by level 10 are too low: ${expectedDrops.ultimate}`);
  assert.ok(expectedDrops.ultimate <= 10.5, `expected ultimate drops by level 10 are too high: ${expectedDrops.ultimate}`);

  for (const weaponId of WEAPON_ORDER) {
    assert.equal(WEAPONS[weaponId].levelCurve.length, 5);
  }

  const signatureRatios = auditWeaponSignatures();

  const lateTank = createEnemy('tank', {
    level: 55,
    index: 0,
    theme: getThemeForLevel(55),
    encounterRule: 'null_pressure'
  });
  const blade = getWeaponStats('combat_knife', 5);
  const bladeTtkSeconds = lateTank.maxHealth / blade.estimatedDps;
  assert.ok(bladeTtkSeconds <= 3, `late tank ideal TTK is too high: ${bladeTtkSeconds.toFixed(2)}s`);

  console.log(JSON.stringify({
    checkpoints: {
      level10EnemyAndBossDrops: expectedDrops,
      note: '不含连击奖励和重复武器棱核转化，因此是偏保守预算'
    },
    bladeWidthCap: {
      sizeMultiplier: progression.bladeSizeMultiplier,
      damageMultiplier: progression.bladeDamageMultiplier,
      pierceBonus: progression.bladePierceBonus
    },
    weaponForgeCostLv1ToLv5: 8,
    signatureRatios,
    lateTank: {
      health: lateTank.maxHealth,
      combatKnifeLv5Dps: blade.estimatedDps,
      idealTtkSeconds: Number(bladeTtkSeconds.toFixed(2))
    }
  }, null, 2));
} finally {
  Math.random = originalRandom;
}

function simulateDrops(trials, maxLevel) {
  const totals = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };

  for (let trial = 0; trial < trials; trial += 1) {
    for (let level = 1; level <= maxLevel; level += 1) {
      const encounter = buildEncounter({ level, mode: 'normal' });
      for (const enemy of encounter.enemies) {
        for (const drop of getEnemyGemDrops(enemy)) {
          totals[drop] += 1;
        }
      }
      if (encounter.boss) {
        for (const drop of getBossGemDrops(level)) {
          if (drop.type !== 'weapon') totals[drop.type] += 1;
        }
      }
    }
  }

  return Object.fromEntries(
    Object.entries(totals).map(([type, count]) => [type, Number((count / trials).toFixed(2))])
  );
}

function auditWeaponSignatures() {
  const audit = [];
  for (const weaponId of WEAPON_ORDER) {
    const profile = getWeaponEffectProfile(weaponId);
    for (const level of [1, 5]) {
      const stats = getWeaponStats(weaponId, level);
      if (profile.attackMode === 'charge') {
        const tap = estimateChargeDpsRatio(profile, profile.charge.minMs / profile.charge.maxMs, stats.cooldownMs);
        const full = estimateChargeDpsRatio(profile, 1, stats.cooldownMs);
        assert.ok(tap >= 0.78, `${weaponId} Lv.${level} tap ${tap}`);
        assert.ok(full <= 1.12, `${weaponId} Lv.${level} full ${full}`);
        audit.push({ weaponId, level, tap: roundRatio(tap), full: roundRatio(full) });
        continue;
      }

      const ratio = weaponId === 'rune_codex'
        ? (() => {
            const pulses = Math.ceil(stats.zoneDurationMs / stats.zoneTickMs);
            return (pulses * profile.baseDamageScale + profile.finisher.damageScale) / pulses;
          })()
        : profile.expectedDamageScale / profile.baselineDamageScale;
      assert.ok(ratio >= 0.92 && ratio <= 1.08, `${weaponId} Lv.${level} ratio ${ratio}`);
      audit.push({ weaponId, level, ratio: roundRatio(ratio) });
    }
  }
  return audit;
}

function roundRatio(value) {
  return Number(value.toFixed(3));
}

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}
