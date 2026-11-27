export const TIME_RELICS = Object.freeze([
  Object.freeze({
    id: 'stillness_charge',
    name: '静观电容',
    school: '停驻爆发',
    description: '停住观察积蓄能量；下次真实位移释放范围冲击。最多蓄力 1.2 秒，随后进入 6 秒世界时间冷却。',
  }),
  Object.freeze({
    id: 'restart_echo',
    name: '重启回声',
    school: '停驻爆发',
    description: '停驻至少 0.18 秒后恢复移动，在刚才的位置留下一次弱化回声冲击。',
  }),
  Object.freeze({
    id: 'afterglow_cell',
    name: '余辉电池',
    school: '余辉续航',
    description: '冻结余弹的可用时间增加 240ms，世界行动补充余辉的效率提高 75%。',
  }),
  Object.freeze({
    id: 'pressure_cycle',
    name: '高压循环',
    school: '高压连射',
    description: '持续攻击在 1.2 秒内逐步提升至 +35% 弹体伤害；停火后随世界时间散热。',
  }),
  Object.freeze({
    id: 'dodge_capacitor',
    name: '闪避电容',
    school: '完美闪避',
    description: '每次完美闪避缩短 900ms 武器技能冷却，并恢复 120ms 余辉。',
  }),
  Object.freeze({
    id: 'path_fold',
    name: '路径折叠',
    school: '路径陷阱',
    description: '重新经过至少 0.8 秒前的旧位置会触发回声冲击，并缩短武器技能冷却。',
  }),
]);

export const TIME_RELIC_LIMIT = 4;

export function createTimeRelicDraft(relicIds, random = Math.random) {
  const owned = new Set(relicIds);
  const pool = TIME_RELICS.map((relic) => relic.id).filter((id) => !owned.has(id));
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [pool[index], pool[swap]] = [pool[swap], pool[index]];
  }
  return pool.slice(0, 3);
}

export function getTimeRelicEffects(state = { attackHeatMs: 0 }, relicIds = []) {
  return {
    afterglowCapacityBonusMs: relicIds.includes('afterglow_cell') ? 240 : 0,
    afterglowRechargeMultiplier: relicIds.includes('afterglow_cell') ? 1.75 : 1,
    ...(relicIds.includes('pressure_cycle') ? {
      attackDamageMultiplier: 1 + 0.35 * state.attackHeatMs / 1200,
    } : {}),
  };
}

export function createTimeRelicState() {
  return {
    stillnessChargeMs: 0,
    attackHeatMs: 0,
    frozenMs: 0,
    lastFrozenPosition: null,
    path: [],
    cooldowns: Object.create(null),
  };
}

export function advanceTimeRelics(state, {
  relicIds,
  realDeltaMs,
  worldDeltaMs,
  movementDistance,
  attacking,
  hasEnemies,
  perfectDodgeCount = 0,
  player,
  worldTimeMs,
}) {
  const events = [];
  if (relicIds.includes('dodge_capacitor') && perfectDodgeCount > 0) {
    events.push({
      type: 'dodge_capacitor',
      skillCooldownReductionMs: 900 * perfectDodgeCount,
      afterglowRestoreMs: 120 * perfectDodgeCount,
    });
  }
  if (relicIds.includes('pressure_cycle')) {
    state.attackHeatMs = attacking && worldDeltaMs > 0
      ? Math.min(1200, state.attackHeatMs + worldDeltaMs)
      : Math.max(0, state.attackHeatMs - worldDeltaMs * 0.5);
  }
  const previousFrozenMs = state.frozenMs;
  if (worldDeltaMs === 0) {
    state.frozenMs += realDeltaMs;
    state.lastFrozenPosition = { x: player.x, y: player.y };
  } else {
    state.frozenMs = 0;
  }

  if (
    relicIds.includes('restart_echo')
    && worldDeltaMs > 0
    && movementDistance > 0
    && previousFrozenMs >= 180
    && worldTimeMs >= (state.cooldowns.restart_echo ?? 0)
    && state.lastFrozenPosition
  ) {
    events.push({
      type: 'restart_echo',
      x: state.lastFrozenPosition.x,
      y: state.lastFrozenPosition.y,
      radius: 84,
      damage: 16,
    });
    state.cooldowns.restart_echo = worldTimeMs + 1800;
  }

  if (relicIds.includes('path_fold') && worldDeltaMs > 0 && movementDistance > 0) {
    if (worldTimeMs >= (state.cooldowns.path_fold ?? 0)) {
      const oldPosition = state.path.find((point) => (
        worldTimeMs - point.worldTimeMs >= 800
        && Math.hypot(player.x - point.x, player.y - point.y) <= 18
      ));
      if (oldPosition) {
        events.push({
          type: 'path_fold',
          x: oldPosition.x,
          y: oldPosition.y,
          radius: 96,
          damage: 22,
          skillCooldownReductionMs: 600,
        });
        state.cooldowns.path_fold = worldTimeMs + 2400;
      }
    }

    const lastPosition = state.path[state.path.length - 1];
    if (
      !lastPosition
      || (
        worldTimeMs - lastPosition.worldTimeMs >= 100
        && Math.hypot(player.x - lastPosition.x, player.y - lastPosition.y) >= 12
      )
    ) {
      state.path.push({ x: player.x, y: player.y, worldTimeMs });
    }
    state.path = state.path.filter((point) => worldTimeMs - point.worldTimeMs <= 6000);
  }

  if (relicIds.includes('stillness_charge')) {
    const readyAt = state.cooldowns.stillness_charge ?? 0;
    if (
      worldDeltaMs > 0
      && movementDistance > 0
      && state.stillnessChargeMs >= 200
      && worldTimeMs >= readyAt
    ) {
      const chargeRatio = Math.min(1, state.stillnessChargeMs / 1200);
      events.push({
        type: 'stillness_burst',
        x: player.x,
        y: player.y,
        radius: 90 + 50 * chargeRatio,
        damage: 18 + 25 * chargeRatio,
      });
      state.stillnessChargeMs = 0;
      state.cooldowns.stillness_charge = worldTimeMs + 6000;
    } else if (worldDeltaMs === 0 && !attacking && hasEnemies && worldTimeMs >= readyAt) {
      state.stillnessChargeMs = Math.min(1200, state.stillnessChargeMs + realDeltaMs);
    }
  }
  return events;
}
