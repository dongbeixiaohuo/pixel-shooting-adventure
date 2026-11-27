import { applyUpgrade, createPlayerProgression, REGULAR_UPGRADE_IDS, UPGRADE_DEFINITIONS } from '../core/progression.js';
import { WEAPONS, WEAPON_ORDER, WEAPON_MASTERIES } from '../core/weapon-system.js';
import { TIME_RELICS } from './time-relic-system.js';

const TIME_RELIC_IDS = TIME_RELICS.map((relic) => relic.id);

// A non-ranked level entrance, not a serialization of live combat or the collection profile.
export const CAMPAIGN_CHECKPOINT_VERSION = 1;
export const CHECKPOINT_MAX_LENGTH = 32768;
const GEM_TYPES = ['normal', 'ultimate', 'advanced', 'shield', 'relic'];
const CATALYSTS = ['attack_core', 'speed_core', 'precision_core', 'magnet_core'];
const weaponIds = new Set(WEAPON_ORDER);
const finite = (value, min, max, integer = false) => {
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new Error('invalid-number');
  return value;
};
const count = (value, max = 1e9) => finite(value, 0, max, true);
const text = (value, max) => {
  if (typeof value !== 'string' || value.length > max) throw new Error('invalid-text');
  return value;
};
const ids = (value, allowed, max) => {
  if (!Array.isArray(value) || value.length > max || value.some((id) => !allowed.includes(id))) throw new Error('invalid-list');
  return [...new Set(value)];
};

export function normalizeCampaignCheckpoint(input) {
  try {
    const serialized = typeof input === 'string' ? input : JSON.stringify(input);
    if (!serialized || serialized.length > CHECKPOINT_MAX_LENGTH) return null;
    const value = JSON.parse(serialized);
    if (value?.version !== CAMPAIGN_CHECKPOINT_VERSION || value.mode !== 'normal') return null;
    const level = finite(value.level, 1, 55, true);
    const upgradeLevels = Object.fromEntries(REGULAR_UPGRADE_IDS.map((id) => [id, finite(value.upgradeLevels?.[id], 1, UPGRADE_DEFINITIONS[id].maxLevel, true)]));
    const spentChoices = Object.values(upgradeLevels).reduce((sum, value) => sum + value - 1, 0);
    if (spentChoices > level - 1) return null;
    const upgradeDraftCharges = count(value.upgradeDraftCharges, Math.min(3, level - 1 - spentChoices));
    const upgradeDraftLevel = finite(value.upgradeDraftLevel, 1, level, true);
    const upgradeDraft = ids(value.upgradeDraft, REGULAR_UPGRADE_IDS, 3);
    if (upgradeDraft.some((id) => upgradeLevels[id] >= UPGRADE_DEFINITIONS[id].maxLevel)) return null;
    const unlockedWeapons = ids(value.unlockedWeapons, WEAPON_ORDER, WEAPON_ORDER.length);
    if (!unlockedWeapons.includes('basic_knife') || !unlockedWeapons.includes(value.activeWeaponId)) return null;
    const secondaryWeaponId = value.secondaryWeaponId ?? null;
    if (secondaryWeaponId !== null && !unlockedWeapons.includes(secondaryWeaponId)) return null;
    const weaponLevels = Object.fromEntries(WEAPON_ORDER.map((id) => [id, finite(value.weaponLevels?.[id], 1, 5, true)]));
    if (WEAPON_ORDER.some((id) => !unlockedWeapons.includes(id) && weaponLevels[id] !== 1)) return null;
    const weaponEvolutions = {};
    const weaponMasteries = {};
    for (const [id, routeId] of Object.entries(value.weaponEvolutions ?? {})) {
      if (!weaponIds.has(id) || !unlockedWeapons.includes(id) || weaponLevels[id] !== 5
        || !WEAPONS[id].evolutions.some((route) => route.id === routeId)) return null;
      weaponEvolutions[id] = routeId;
    }
    for (const [id, masteryId] of Object.entries(value.weaponMasteries ?? {})) {
      if (!Object.hasOwn(weaponEvolutions, id) || !WEAPON_MASTERIES.some((item) => item.id === masteryId)) return null;
      weaponMasteries[id] = masteryId;
    }
    if (typeof value.firstUpgradeGuideShown !== 'boolean') return null;
    if (!Array.isArray(value.buildHighlights) || value.buildHighlights.length > 60) return null;
    const maxHealth = 100 + (upgradeLevels.health - 1) * 20;
    return {
      version: CAMPAIGN_CHECKPOINT_VERSION, mode: 'normal',
      ...(value.testOnly === true ? { testOnly: true } : {}),
      level, playerName: text(value.playerName, 16).trim() || '匿名猎手',
      savedAt: count(value.savedAt, Number.MAX_SAFE_INTEGER), score: count(value.score),
      worldTimeMs: finite(value.worldTimeMs, 0, 1e12), fireClockMs: finite(value.fireClockMs, 0, 1e12),
      skillCooldownMs: finite(value.skillCooldownMs, 0, 6500),
      timeRelicIds: ids(value.timeRelicIds ?? [], TIME_RELIC_IDS, 4),
      afterglowMs: finite(value.afterglowMs ?? 360, 0, 1260),
      supplyAfterglowBonusMs: finite(value.supplyAfterglowBonusMs ?? 0, 0, 660),
      health: finite(value.health, Number.MIN_VALUE, maxHealth), shieldCharges: count(value.shieldCharges, 10000),
      upgradeLevels, gems: Object.fromEntries(GEM_TYPES.map((id) => [id, count(value.gems?.[id])])),
      unlockedWeapons, activeWeaponId: value.activeWeaponId, secondaryWeaponId, weaponLevels, weaponEvolutions, weaponMasteries,
      catalysts: ids(value.catalysts, CATALYSTS, 32),
      upgradeDraft, upgradeDraftCharges, upgradeDraftLevel, firstUpgradeGuideShown: value.firstUpgradeGuideShown,
      maxCombo: count(value.maxCombo), perfectDodges: count(value.perfectDodges), buildHeat: count(value.buildHeat),
      buildHighlights: value.buildHighlights.map((item) => ({ id: text(item.id, 120), name: text(item.name, 100) }))
    };
  } catch { return null; }
}

export function captureCampaignCheckpoint(engine) {
  if (engine.mode !== 'normal' || engine.runStage !== 'campaign') return null;
  return normalizeCampaignCheckpoint({
    version: CAMPAIGN_CHECKPOINT_VERSION, mode: 'normal', level: engine.level,
    ...(engine.testModes?.tainted ? { testOnly: true } : {}),
    playerName: engine.currentPlayerName, savedAt: Date.now(), score: engine.score,
    worldTimeMs: engine.worldTimeMs, fireClockMs: engine.fireClockMs,
    skillCooldownMs: Math.max(0, engine.skillReadyAt - engine.worldTimeMs),
    timeRelicIds: [...engine.timeRelicIds], afterglowMs: engine.afterglow.remainingMs,
    supplyAfterglowBonusMs: engine.supplyAfterglowBonusMs,
    health: engine.player.health, shieldCharges: engine.player.shieldCharges,
    upgradeLevels: Object.fromEntries(REGULAR_UPGRADE_IDS.map((id) => [id, engine.progression[UPGRADE_DEFINITIONS[id].levelKey]])),
    gems: engine.gems, unlockedWeapons: engine.unlockedWeapons, activeWeaponId: engine.activeWeaponId,
    secondaryWeaponId: engine.secondaryWeaponId ?? null, weaponLevels: engine.weaponLevels,
    weaponEvolutions: Object.fromEntries(Object.entries(engine.weaponEvolutions).map(([id, route]) => [id, route.id])),
    weaponMasteries: Object.fromEntries(Object.entries(engine.weaponMasteries).map(([id, mastery]) => [id, mastery.id])),
    catalysts: engine.catalysts, upgradeDraft: engine.upgradeDraft, upgradeDraftCharges: engine.upgradeDraftCharges,
    upgradeDraftLevel: engine.upgradeDraftLevel, firstUpgradeGuideShown: engine.firstUpgradeGuideShown,
    maxCombo: engine.combo.maxCombo, perfectDodges: engine.perfectDodges, buildHeat: engine.buildHeat,
    buildHighlights: engine.buildHighlights
  });
}

export function restoreCampaignCheckpoint(engine, point) {
  // Call only with a normalized checkpoint, immediately after resetRun('normal').
  engine.resumedCampaign = true;
  engine.level = point.level;
  engine.score = point.score;
  engine.worldTimeMs = point.worldTimeMs;
  engine.fireClockMs = point.fireClockMs;
  engine.time.worldTimeMs = point.worldTimeMs;
  engine.timeState = engine.time.getState();
  engine.skillReadyAt = point.worldTimeMs + point.skillCooldownMs;
  engine.progression = createPlayerProgression();
  for (const id of REGULAR_UPGRADE_IDS) {
    for (let level = 1; level < point.upgradeLevels[id]; level += 1) {
      applyUpgrade(engine.progression, { normal: 100, ultimate: 100, advanced: 100, shield: 100 }, id);
    }
  }
  Object.assign(engine.player, { health: point.health, maxHealth: engine.progression.maxHealth, shieldCharges: point.shieldCharges, invulnerableMs: 650 });
  engine.progression.health = point.health;
  engine.progression.shieldCharges = point.shieldCharges;
  engine.activeWeaponId = point.activeWeaponId;
  engine.secondaryWeaponId = point.secondaryWeaponId;
  engine.player.weaponId = point.activeWeaponId;
  engine.weaponLevels = { ...point.weaponLevels };
  engine.progression.weaponLevel = point.weaponLevels[point.activeWeaponId];
  // Keep newer permanent discoveries; a checkpoint must never roll a collection back.
  engine.unlockedWeapons = [...new Set([...engine.unlockedWeapons, ...point.unlockedWeapons])];
  engine.weaponEvolutions = Object.fromEntries(Object.entries(point.weaponEvolutions)
    .map(([id, routeId]) => [id, { ...WEAPONS[id].evolutions.find((route) => route.id === routeId) }]));
  engine.weaponMasteries = Object.fromEntries(Object.entries(point.weaponMasteries)
    .map(([id, masteryId]) => [id, { ...WEAPON_MASTERIES.find((item) => item.id === masteryId), evolutionRouteId: point.weaponEvolutions[id] }]));
  engine.gems = { ...point.gems };
  engine.catalysts = [...point.catalysts];
  engine.upgradeDraft = [...point.upgradeDraft];
  engine.upgradeDraftCharges = point.upgradeDraftCharges;
  engine.upgradeDraftLevel = point.upgradeDraftLevel;
  engine.firstUpgradeGuideShown = point.firstUpgradeGuideShown;
  engine.combo.maxCombo = point.maxCombo;
  engine.perfectDodges = point.perfectDodges;
  engine.lastRelicPerfectDodges = point.perfectDodges;
  engine.timeRelicIds = [...point.timeRelicIds];
  engine.supplyAfterglowBonusMs = point.supplyAfterglowBonusMs;
  engine.afterglowCapacityMs = 360 + (point.timeRelicIds.includes('afterglow_cell') ? 240 : 0) + point.supplyAfterglowBonusMs;
  engine.afterglow.remainingMs = point.afterglowMs;
  engine.buildHeat = point.buildHeat;
  engine.buildHighlights = point.buildHighlights.map((item) => ({ ...item }));
}
