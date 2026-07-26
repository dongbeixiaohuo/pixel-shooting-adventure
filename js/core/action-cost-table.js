export const ACTION_COSTS = Object.freeze({
  moveMsPerPixel: 5,
  baseActionPulseMs: 200,
  shoot: 0.18,
  weaponSkill: 0.45,
  switchWeapon: 0.12,
  pickupUltimateGem: 0.18,
  pickupAdvancedGem: 0.16,
  pickupShieldGem: 0.14,
  pickupRelic: 0.28
});

export function getActionTimeMs(action, costs = ACTION_COSTS) {
  const multiplier = costs[action];
  if (!Number.isFinite(multiplier)) {
    return 0;
  }

  return Math.round(costs.baseActionPulseMs * multiplier * 100) / 100;
}
