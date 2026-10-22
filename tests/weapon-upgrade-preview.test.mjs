import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayerProgression } from '../js/core/progression.js';
import { getWeaponStats } from '../js/core/weapon-system.js';
import { GameEngine } from '../js/game/game-engine.js';
import { getResonanceBonuses } from '../js/game/long-term-challenge-system.js';

function makePreviewEngine({
  weaponId = 'basic_knife',
  level = 3,
  resonance = 0,
  evolution = null,
  mastery = null
} = {}) {
  const progression = createPlayerProgression();
  return Object.assign(Object.create(GameEngine.prototype), {
    activeWeaponId: weaponId,
    weaponLevels: { [weaponId]: level },
    weaponEvolutions: evolution ? { [weaponId]: evolution } : {},
    weaponMasteries: mastery ? { [weaponId]: mastery } : {},
    catalysts: [],
    progression,
    gems: { normal: 7, ultimate: 5, advanced: 3, shield: 1, relic: 2 },
    mode: 'normal',
    profile: { resonance: { [weaponId]: resonance } },
    threat: { modifiers: { playerCooldownMultiplier: 9 } }
  });
}

function expectedFixedPreview(weaponId, level, progression, resonancePoints, options = {}) {
  const resonance = getResonanceBonuses(resonancePoints).modifiers;
  const stats = getWeaponStats(weaponId, level, {
    ...resonance,
    cooldownMultiplier: resonance.cooldownMultiplier * (progression.shootCooldownMs / 200),
    ...options
  });
  const damage = Math.max(1, Math.round(stats.damage * progression.bladeDamageMultiplier));
  const projectileSize = Math.round(stats.projectileSize * progression.bladeSizeMultiplier);
  const pierce = Math.max(1, stats.pierce + progression.bladePierceBonus);
  return {
    damage,
    projectileSize,
    pierce,
    cooldownMs: stats.cooldownMs,
    estimatedDps: Math.round(damage * stats.projectileCount * 1000 / stats.cooldownMs),
    blastRadius: stats.blastRadius
  };
}

test('weapon upgrade preview matches permanent resonance and run-fixed projectile formulas without mutating state', () => {
  const engine = makePreviewEngine({ level: 3, resonance: 2 });
  Object.assign(engine.progression, {
    weaponLevel: 1,
    shootCooldownMs: 164,
    bladeSizeMultiplier: 1.45,
    bladeDamageMultiplier: 1.2,
    bladePierceBonus: 1
  });
  const before = structuredClone({ progression: engine.progression, gems: engine.gems });

  const state = engine.getWeaponUpgradeState();
  const currentExpected = expectedFixedPreview('basic_knife', 3, engine.progression, 2);
  const nextExpected = expectedFixedPreview('basic_knife', 4, engine.progression, 2);

  assert.equal(state.current.scope, 'fixed');
  assert.equal(state.current.damage, currentExpected.damage, 'damage keeps weapon rounding before blade rounding');
  assert.equal(state.current.projectileSize, currentExpected.projectileSize, 'size keeps weapon rounding before blade rounding');
  assert.equal(state.current.pierce, currentExpected.pierce);
  assert.equal(state.current.cooldownMs, currentExpected.cooldownMs, 'run cooldown applies without dynamic threat');
  assert.equal(state.current.estimatedDps, currentExpected.estimatedDps);
  assert.equal(state.next.damage, nextExpected.damage);
  assert.equal(state.next.projectileSize, nextExpected.projectileSize);
  assert.equal(state.next.cooldownMs, nextExpected.cooldownMs);
  assert.deepEqual({ progression: engine.progression, gems: engine.gems }, before, 'preview must not sync level or spend currency');
});

test('route and mastery cards expose comparable fixed previews including blast radius', () => {
  const evolution = { id: 'doomsday_second', name: '末秒炮', path: 'burst', color: '#ff3d5a' };
  const engine = makePreviewEngine({ weaponId: 'chrono_cannon', level: 5, resonance: 4, evolution });
  Object.assign(engine.progression, {
    shootCooldownMs: 146,
    bladeSizeMultiplier: 1.75,
    bladeDamageMultiplier: 1.35,
    bladePierceBonus: 2
  });

  const state = engine.getWeaponUpgradeState();
  const route = state.routes.find((item) => item.id === 'rewind_mortar');
  const mastery = state.masteries.find((item) => item.id === 'overdrive');
  const routeExpected = expectedFixedPreview('chrono_cannon', 5, engine.progression, 4, {
    evolutionRouteId: 'rewind_mortar'
  });
  const masteryExpected = expectedFixedPreview('chrono_cannon', 5, engine.progression, 4, {
    evolutionRouteId: 'doomsday_second',
    masteryId: 'overdrive'
  });

  assert.equal(route.preview.scope, 'fixed');
  assert.equal(route.preview.damage, routeExpected.damage);
  assert.equal(route.preview.cooldownMs, routeExpected.cooldownMs);
  assert.equal(route.preview.projectileSize, routeExpected.projectileSize);
  assert.equal(route.preview.pierce, routeExpected.pierce);
  assert.equal(route.preview.estimatedDps, routeExpected.estimatedDps);
  assert.equal(route.preview.blastRadius, routeExpected.blastRadius);
  assert.equal(mastery.preview.scope, 'fixed');
  assert.equal(mastery.preview.damage, masteryExpected.damage);
  assert.equal(mastery.preview.cooldownMs, masteryExpected.cooldownMs);
  assert.equal(mastery.preview.projectileSize, masteryExpected.projectileSize);
  assert.equal(mastery.preview.pierce, masteryExpected.pierce);
  assert.equal(mastery.preview.estimatedDps, masteryExpected.estimatedDps);
  assert.equal(mastery.preview.blastRadius, masteryExpected.blastRadius);
});
