export const AFTERGLOW_BASE_MS = 360;
export const AFTERGLOW_RECHARGE_PER_WORLD_MS = 0.35;

export function createAfterglowState() {
  return { remainingMs: AFTERGLOW_BASE_MS };
}

export function advanceAfterglow(state, {
  worldDeltaMs,
  realDeltaMs,
  hasPlayerProjectiles,
  capacityBonusMs = 0,
  rechargeMultiplier = 1,
}) {
  const capacityMs = AFTERGLOW_BASE_MS + capacityBonusMs;
  state.remainingMs = Math.min(state.remainingMs, capacityMs);

  if (worldDeltaMs > 0) {
    state.remainingMs = Math.min(
      capacityMs,
      state.remainingMs + worldDeltaMs * AFTERGLOW_RECHARGE_PER_WORLD_MS * rechargeMultiplier,
    );
    return {
      projectileDeltaMs: worldDeltaMs,
      capacityMs,
      afterglowActive: false,
    };
  }

  const projectileDeltaMs = hasPlayerProjectiles
    ? Math.min(realDeltaMs, state.remainingMs)
    : 0;
  state.remainingMs = Math.max(0, state.remainingMs - projectileDeltaMs);
  return {
    projectileDeltaMs,
    capacityMs,
    afterglowActive: projectileDeltaMs > 0,
  };
}
