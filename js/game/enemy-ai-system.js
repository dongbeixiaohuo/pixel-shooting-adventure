import { clamp, distance, normalize, randomBetween } from '../core/math.js';
import { createEnemy, pickEnemyType } from './encounter-system.js';
import { setHostileVisualState } from './hostile-visual-system.js';
import {
  advanceTelegraph,
  advanceTelegraphGroup,
  createAimedTelegraph,
  createRadialTelegraphs,
  createSpreadTelegraphs
} from './telegraph-system.js';
import { WORLD } from './world-data.js';

export function updateEnemies(options) {
  const { enemies, player, threat, deltaMs, enemyProjectiles, onHealText, onStatusTick, onCurseExpire } = options;
  const playerCenter = getEntityCenter(player);
  const aggression = threat.modifiers.enemyAggression;

  for (const enemy of enemies) {
    applyStatusEffects(enemy, deltaMs, { onStatusTick, onCurseExpire });
    enemy.phase += deltaMs / 450;
    const enemyCenter = getEntityCenter(enemy);
    const distanceToPlayer = distance(enemyCenter, playerCenter);
    const speed = enemy.speed * getSlowFactor(enemy, deltaMs);
    const toPlayer = normalize({
      x: playerCenter.x - enemyCenter.x,
      y: playerCenter.y - enemyCenter.y
    });
    if (Math.abs(toPlayer.x) > 0.01) {
      enemy.facingX = Math.sign(toPlayer.x);
      if (enemy.visual) enemy.visual.facingX = enemy.facingX;
    }

    if (enemy.type === 'sniper') {
      enemy.x -= speed * 0.35 * aggression * deltaMs / 1000;
      enemy.y += Math.sin(enemy.phase) * 35 * deltaMs / 1000;
      if (advanceTelegraph(enemy, deltaMs * aggression)) {
        setHostileVisualState(enemy, 'attack');
        enemyProjectiles.push(createEnemyShot(enemy, player, 360, enemy.damage, '#ffcd54'));
        enemy.telegraph = null;
        enemy.fireCooldownMs = randomBetween(1300, 2200);
      } else if (!enemy.telegraph) {
        enemy.fireCooldownMs -= deltaMs * aggression;
        if (enemy.fireCooldownMs <= 0) {
          enemy.telegraph = createAimedTelegraph(enemy, player, {
            kind: 'sniper',
            color: '#ffcd54',
            chargeMs: 520,
            width: 3
          });
          setHostileVisualState(enemy, 'windup', { durationMs: enemy.telegraph.chargeMs });
        }
      }
    } else if (enemy.type === 'dodger') {
      enemy.x += toPlayer.x * speed * 0.45 * aggression * deltaMs / 1000;
      enemy.y += (toPlayer.y * speed + Math.sin(enemy.phase) * 130) * aggression * deltaMs / 1000;
    } else if (enemy.type === 'support') {
      enemy.x += toPlayer.x * speed * 0.35 * aggression * deltaMs / 1000;
      enemy.y += toPlayer.y * speed * 0.35 * aggression * deltaMs / 1000;
      enemy.specialCooldownMs -= deltaMs;
      if (enemy.specialCooldownMs <= 0) {
        const healed = healNearbyEnemies(enemy, enemies, onHealText);
        if (healed > 0) setHostileVisualState(enemy, 'attack');
        enemy.specialCooldownMs = 2600;
      }
    } else if (enemy.type === 'shield_guard') {
      enemy.shieldActive = distanceToPlayer > 58;
      const speedFactor = enemy.shieldActive ? 0.42 : 0.82;
      enemy.x += toPlayer.x * speed * speedFactor * aggression * deltaMs / 1000;
      enemy.y += toPlayer.y * speed * speedFactor * aggression * deltaMs / 1000;
      enemy.y += Math.sin(enemy.phase) * 18 * deltaMs / 1000;
    } else if (enemy.type === 'splitter') {
      enemy.x += toPlayer.x * speed * 0.88 * aggression * deltaMs / 1000;
      enemy.y += (toPlayer.y * speed * 0.88 + Math.sin(enemy.phase * 1.5) * 46) * aggression * deltaMs / 1000;
    } else if (enemy.type === 'time_warper') {
      enemy.x += toPlayer.x * speed * 0.24 * aggression * deltaMs / 1000;
      enemy.y += Math.sin(enemy.phase) * 54 * deltaMs / 1000;
      if (advanceTelegraph(enemy, deltaMs * aggression)) {
        setHostileVisualState(enemy, 'attack');
        const shot = createEnemyShot(enemy, player, 150, enemy.damage, '#ffd166', 18);
        shot.timeWarp = true;
        shot.lifeMs = 3800;
        enemyProjectiles.push(shot);
        enemy.telegraph = null;
        enemy.fireCooldownMs = randomBetween(1800, 2800);
      } else if (!enemy.telegraph) {
        enemy.fireCooldownMs -= deltaMs * aggression;
        if (enemy.fireCooldownMs <= 0) {
          enemy.telegraph = createAimedTelegraph(enemy, player, {
            kind: 'time_warp',
            color: '#5ee7ff',
            chargeMs: 680,
            width: 5
          });
          setHostileVisualState(enemy, 'windup', { durationMs: enemy.telegraph.chargeMs });
        }
      }
    } else if (enemy.type === 'hazard') {
      enemy.x += toPlayer.x * speed * 0.2 * aggression * deltaMs / 1000;
      enemy.y += Math.cos(enemy.phase) * 50 * deltaMs / 1000;
      enemy.fireCooldownMs -= deltaMs * aggression;
      if (enemy.fireCooldownMs <= 0) {
        setHostileVisualState(enemy, 'attack');
        enemyProjectiles.push(createEnemyShot(enemy, player, 180, enemy.damage, '#ff58d2', 36));
        enemy.fireCooldownMs = 1700;
      }
    } else {
      enemy.x += toPlayer.x * speed * aggression * deltaMs / 1000;
      enemy.y += toPlayer.y * speed * aggression * deltaMs / 1000;
    }

    enemy.x = clamp(enemy.x, -80, WORLD.width + 360);
    enemy.y = clamp(enemy.y, 28, WORLD.height - enemy.height - 28);
  }
}

function applyStatusEffects(enemy, deltaMs, callbacks = {}) {
  if ((enemy.dotMs ?? 0) > 0 && (enemy.dotDps ?? 0) > 0) {
    const damage = enemy.dotDps * deltaMs / 1000;
    enemy.health -= damage;
    enemy.dotMs = Math.max(0, enemy.dotMs - deltaMs);
    enemy.toxicDripCooldownMs = Math.max(0, (enemy.toxicDripCooldownMs ?? 0) - deltaMs);
    if (enemy.toxicDripCooldownMs === 0) {
      callbacks.onStatusTick?.(enemy, 'toxic_drip');
      enemy.toxicDripCooldownMs = 220;
    }
  }

  if ((enemy.curseMs ?? 0) > 0) {
    enemy.curseMs = Math.max(0, enemy.curseMs - deltaMs);
    if (enemy.curseMs === 0) {
      enemy.damageTakenMultiplier = 1;
      callbacks.onCurseExpire?.(enemy);
      enemy.curseSourceWeaponId = null;
    }
  }
}

export function updateBoss(options) {
  const { boss, enemies, enemyProjectiles, player, threat, deltaMs, worldTimeMs, level, theme } = options;
  if (!boss) return;

  const playerCenter = getEntityCenter(player);
  const bossCenter = getEntityCenter(boss);
  if (Math.abs(playerCenter.x - bossCenter.x) > 0.01) {
    boss.facingX = Math.sign(playerCenter.x - bossCenter.x);
    if (boss.visual) boss.visual.facingX = boss.facingX;
  }

  applyStatusEffects(boss, deltaMs, {
    onStatusTick: options.onStatusTick,
    onCurseExpire: options.onCurseExpire
  });
  updateBossPose(boss, deltaMs, worldTimeMs);
  boss.activeTimeRule = boss.timeRule ?? boss.archetype ?? 'phase_barrage';

  if (['pressure_vines', 'solar_sniper_lines', 'entropy_overload'].includes(boss.timeRule) || boss.archetype === 'rhythm_gatekeeper') {
    updateRhythmGatekeeper(options);
    return;
  }

  if (boss.timeRule === 'life_afterimage') {
    updateAfterimageBoss(options);
    return;
  }
  if (boss.timeRule === 'heat_debt') {
    updateHeatDebtBoss(options);
    return;
  }
  if (boss.timeRule === 'anchor_echo') {
    updateAnchorEchoBoss(options);
    return;
  }
  if (boss.timeRule === 'memory_barrage') {
    updateMemoryBarrageBoss(options);
    return;
  }
  if (boss.timeRule === 'gravity_split') {
    updateGravitySplitBoss(options);
    return;
  }
  if (boss.timeRule === 'gravity_gate') {
    updateGravityGateBoss(options);
    return;
  }
  if (boss.timeRule === 'protocol_collapse') {
    updateProtocolCollapseBoss(options);
    return;
  }
  if (boss.timeRule === 'null_regent') {
    updateNullRegentBoss(options);
    return;
  }

  updateGenericBoss({ boss, enemies, enemyProjectiles, player, threat, deltaMs, level, theme });
}

function updateBossPose(boss, deltaMs, worldTimeMs) {
  boss.rotation += deltaMs / 1300;
  boss.x += (WORLD.width - 150 - boss.x) * Math.min(1, deltaMs / 1200);
  boss.y += Math.sin(worldTimeMs / 480) * 42 * deltaMs / 1000;
  boss.y = clamp(boss.y, 72, WORLD.height - boss.height - 42);

  const healthRatio = boss.health / boss.maxHealth;
  const nextPhase = healthRatio < 0.34 ? 3 : healthRatio < 0.67 ? 2 : 1;
  if (nextPhase !== boss.phase) {
    boss.phase = nextPhase;
    setHostileVisualState(boss, 'phase');
  }
}

function updateRhythmGatekeeper(options) {
  const { boss, enemyProjectiles, player, threat, deltaMs, timeState = {} } = options;
  const aggression = threat.modifiers.enemyAggression;
  const rule = getRhythmRule(boss.timeRule);
  const actionChargeMs = (timeState.actionPulseMs ?? 0) * rule.actionCharge;
  const movementChargeMs = (timeState.movementDistance ?? 0) * rule.movementCharge;

  if (boss.telegraphs.length > 0) {
    const ready = advanceTelegraphGroup(boss, boss.telegraphs, deltaMs * aggression + actionChargeMs + movementChargeMs);
    if (ready) {
      setHostileVisualState(boss, 'attack');
      fireTelegraphedVolley(boss, enemyProjectiles, rule.projectileSpeed);
      boss.telegraphs = [];
      boss.fireCooldownMs = 1250 - boss.phase * 110;
    }
    return;
  }

  boss.fireCooldownMs -= deltaMs * aggression + actionChargeMs + movementChargeMs;
  if (boss.fireCooldownMs <= 0) {
    boss.telegraphs = createSpreadTelegraphs(boss, player, {
      kind: boss.timeRule ?? 'rhythm_gatekeeper',
      color: boss.color,
      count: rule.baseCount + boss.phase * rule.phaseCount,
      spread: rule.spread,
      chargeMs: Math.max(rule.minimumChargeMs, rule.chargeMs - (threat.score ?? 0) * 35),
      width: 4
    });
    setHostileVisualState(boss, 'windup', { durationMs: boss.telegraphs[0]?.chargeMs });
  }
}

function getRhythmRule(timeRule) {
  return {
    solar_sniper_lines: {
      actionCharge: 0.15,
      movementCharge: 5.5,
      baseCount: 2,
      phaseCount: 1,
      spread: Math.PI / 5,
      chargeMs: 680,
      minimumChargeMs: 320,
      projectileSpeed: 390
    },
    entropy_overload: {
      actionCharge: 1.15,
      movementCharge: 3.2,
      baseCount: 5,
      phaseCount: 3,
      spread: Math.PI * 1.35,
      chargeMs: 560,
      minimumChargeMs: 240,
      projectileSpeed: 310
    }
  }[timeRule] ?? {
    actionCharge: 0.8,
    movementCharge: 0,
    baseCount: 3,
    phaseCount: 2,
    spread: Math.PI / 2,
    chargeMs: 820,
    minimumChargeMs: 420,
    projectileSpeed: 250
  };
}

function updateAfterimageBoss(options) {
  const { boss, enemyProjectiles, player, threat, deltaMs } = options;
  boss.afterimageTarget ??= getEntityCenter(player);

  if (boss.telegraphs.length > 0) {
    if (advanceTelegraphGroup(boss, boss.telegraphs, deltaMs * threat.modifiers.enemyAggression)) {
      const [afterimageTarget, currentTarget] = boss.afterimageTargets;
      setHostileVisualState(boss, 'attack');
      fireAimedBossShot(boss, enemyProjectiles, afterimageTarget, 260, {
        timeRule: 'life_afterimage',
        color: '#7dff9b'
      });
      fireAimedBossShot(boss, enemyProjectiles, currentTarget, 330, { timeRule: 'life_afterimage' });
      boss.afterimageTarget = currentTarget;
      boss.afterimageTargets = null;
      boss.telegraphs = [];
      boss.fireCooldownMs = 1150 - boss.phase * 120;
    }
    return;
  }

  boss.fireCooldownMs -= deltaMs * threat.modifiers.enemyAggression;
  if (boss.fireCooldownMs > 0) return;

  const current = getEntityCenter(player);
  const chargeMs = Math.max(340, 620 - boss.phase * 60);
  boss.afterimageTargets = [boss.afterimageTarget, current];
  boss.telegraphs = boss.afterimageTargets.map((target, index) => createAimedTelegraph(
    boss,
    { x: target.x, y: target.y, width: 0, height: 0 },
    {
      kind: 'life_afterimage',
      color: index === 0 ? '#7dff9b' : boss.color,
      chargeMs,
      width: index === 0 ? 3 : 5
    }
  ));
  setHostileVisualState(boss, 'windup', { durationMs: chargeMs });
}

function updateHeatDebtBoss(options) {
  const { boss, enemyProjectiles, threat, deltaMs, timeState = {} } = options;
  boss.ruleCharge ??= 0;
  boss.ruleCharge += (timeState.movementDistance ?? 0) * 0.62 + (timeState.actionPulseMs ?? 0) * 0.08;

  if (boss.pendingHeatBurst) {
    if (advanceTelegraphGroup(boss, boss.telegraphs, deltaMs * threat.modifiers.enemyAggression)) {
      setHostileVisualState(boss, 'attack');
      fireRadialBossBurst(
        boss,
        enemyProjectiles,
        boss.pendingHeatBurst.count,
        boss.pendingHeatBurst.speed,
        'heat_debt'
      );
      boss.pendingHeatBurst = null;
      boss.telegraphs = [];
      boss.ruleCharge = 0;
      boss.fireCooldownMs = 1650 - boss.phase * 120;
    }
    return;
  }

  boss.fireCooldownMs -= deltaMs * threat.modifiers.enemyAggression;
  if (boss.ruleCharge < 100 && boss.fireCooldownMs > 0) return;

  const chargeMs = Math.max(300, 520 - boss.phase * 40);
  boss.pendingHeatBurst = {
    count: 8 + boss.phase * 2,
    speed: 220 + boss.phase * 18
  };
  boss.telegraphs = createRadialTelegraphs(boss, {
    kind: 'heat_debt',
    color: '#ffcd54',
    count: boss.pendingHeatBurst.count,
    chargeMs,
    width: 4
  });
  setHostileVisualState(boss, 'windup', { durationMs: chargeMs });
}

function updateAnchorEchoBoss(options) {
  const { boss, enemyProjectiles, player, threat, deltaMs } = options;

  if (boss.pendingAnchorEcho) {
    if (advanceTelegraphGroup(boss, boss.telegraphs, deltaMs * threat.modifiers.enemyAggression)) {
      setHostileVisualState(boss, 'attack');
      for (const offset of [-0.34, 0, 0.34]) {
        fireBossProjectile(
          boss,
          enemyProjectiles,
          boss.pendingAnchorEcho.baseAngle + offset,
          offset === 0 ? 320 : 230,
          {
            timeRule: 'anchor_echo',
            echo: offset !== 0
          }
        );
      }
      boss.pendingAnchorEcho = null;
      boss.telegraphs = [];
      boss.fireCooldownMs = 1320 - boss.phase * 140;
    }
    return;
  }

  boss.fireCooldownMs -= deltaMs * threat.modifiers.enemyAggression;
  if (boss.fireCooldownMs > 0) return;

  const target = getEntityCenter(player);
  const center = getEntityCenter(boss);
  const baseAngle = Math.atan2(target.y - center.y, target.x - center.x);
  const chargeMs = Math.max(340, 620 - boss.phase * 60);
  boss.pendingAnchorEcho = { baseAngle };
  boss.telegraphs = createSpreadTelegraphs(boss, player, {
    kind: 'anchor_echo',
    color: '#58d6ff',
    count: 3,
    spread: 0.68,
    chargeMs,
    width: 4
  });
  setHostileVisualState(boss, 'windup', { durationMs: chargeMs });
}

function updateMemoryBarrageBoss(options) {
  const { boss, enemyProjectiles, player, threat, deltaMs, timeState = {} } = options;
  boss.memoryTargets ??= [];
  if ((timeState.movementDistance ?? 0) > 0 || boss.memoryTargets.length === 0) {
    boss.memoryTargets.push(getEntityCenter(player));
    boss.memoryTargets = boss.memoryTargets.slice(-5);
  }

  if (boss.pendingMemoryBarrage) {
    if (advanceTelegraphGroup(boss, boss.telegraphs, deltaMs * threat.modifiers.enemyAggression)) {
      setHostileVisualState(boss, 'attack');
      for (const target of boss.pendingMemoryBarrage.targets) {
        fireAimedBossShot(boss, enemyProjectiles, target, 285, { timeRule: 'memory_barrage' });
      }
      boss.pendingMemoryBarrage = null;
      boss.telegraphs = [];
      boss.fireCooldownMs = 1500 - boss.phase * 150;
    }
    return;
  }

  boss.fireCooldownMs -= deltaMs * threat.modifiers.enemyAggression;
  if (boss.fireCooldownMs > 0) return;

  const chargeMs = Math.max(360, 680 - boss.phase * 70);
  const targets = boss.memoryTargets.map((target) => ({ ...target }));
  boss.pendingMemoryBarrage = { targets };
  boss.telegraphs = targets.map((target, index) => createAimedTelegraph(
    boss,
    { x: target.x, y: target.y, width: 0, height: 0 },
    {
      kind: 'memory_barrage',
      color: index === targets.length - 1 ? '#a5efff' : boss.color,
      chargeMs,
      width: index === targets.length - 1 ? 5 : 3
    }
  ));
  setHostileVisualState(boss, 'windup', { durationMs: chargeMs });
}

function updateGravitySplitBoss(options) {
  const { boss, enemyProjectiles, player, threat, deltaMs } = options;

  if (boss.pendingGravitySplit) {
    if (advanceTelegraphGroup(boss, boss.telegraphs, deltaMs * threat.modifiers.enemyAggression)) {
      setHostileVisualState(boss, 'attack');
      for (const offset of [-0.9, -0.52, 0.52, 0.9]) {
        fireBossProjectile(boss, enemyProjectiles, boss.pendingGravitySplit.baseAngle + offset, 270, {
          timeRule: 'gravity_split',
          gravityPole: offset < 0 ? 'north' : 'south'
        });
      }
      boss.pendingGravitySplit = null;
      boss.telegraphs = [];
      boss.fireCooldownMs = 1250 - boss.phase * 110;
    }
    return;
  }

  boss.fireCooldownMs -= deltaMs * threat.modifiers.enemyAggression;
  if (boss.fireCooldownMs > 0) return;

  const target = getEntityCenter(player);
  const center = getEntityCenter(boss);
  const baseAngle = Math.atan2(target.y - center.y, target.x - center.x);
  const chargeMs = Math.max(340, 640 - boss.phase * 60);
  boss.pendingGravitySplit = { baseAngle };
  boss.telegraphs = [-0.9, -0.52, 0.52, 0.9].map((offset) => {
    const angle = baseAngle + offset;
    return createAimedTelegraph(
      boss,
      { x: center.x + Math.cos(angle) * 900, y: center.y + Math.sin(angle) * 900, width: 0, height: 0 },
      {
        kind: 'gravity_split',
        color: offset < 0 ? '#c9ecff' : '#aeb8ff',
        chargeMs,
        width: 4
      }
    );
  });
  setHostileVisualState(boss, 'windup', { durationMs: chargeMs });
}

function updateGravityGateBoss(options) {
  const { boss, enemyProjectiles, player, threat, deltaMs } = options;
  const aggression = threat.modifiers.enemyAggression;

  if (boss.pendingGravityGate) {
    for (const telegraph of boss.telegraphs) {
      telegraph.ageMs += deltaMs * aggression;
    }
    if (boss.telegraphs.every((telegraph) => telegraph.ageMs >= telegraph.chargeMs)) {
      setHostileVisualState(boss, 'attack');
      for (const y of boss.pendingGravityGate.wallYs) {
        enemyProjectiles.push({
          owner: 'enemy',
          x: boss.x,
          y,
          width: 14,
          height: 30,
          vx: -235 - boss.phase * 18,
          vy: 0,
          damage: boss.damage,
          color: boss.color,
          lifeMs: 3600,
          ageMs: 0,
          timeRule: 'gravity_gate'
        });
      }
      boss.pendingGravityGate = null;
      boss.telegraphs = [];
      boss.fireCooldownMs = 1700 - boss.phase * 160;
    }
    return;
  }

  boss.fireCooldownMs -= deltaMs * aggression;
  if (boss.fireCooldownMs > 0) return;

  const gapY = getEntityCenter(player).y;
  const wallYs = [];
  for (let y = 60; y <= WORLD.height - 40; y += 60) {
    if (Math.abs(y - gapY) <= 35) continue;
    wallYs.push(y);
  }
  const chargeMs = Math.max(380, 720 - boss.phase * 70);
  boss.pendingGravityGate = { gapY, wallYs };
  boss.telegraphs = wallYs.map((y) => ({
    type: 'line',
    kind: 'gravity_gate',
    x1: 0,
    y1: y,
    x2: WORLD.width,
    y2: y,
    color: '#a7b0ff',
    width: 4,
    ageMs: 0,
    chargeMs
  }));
  setHostileVisualState(boss, 'windup', { durationMs: chargeMs });
}

function updateProtocolCollapseBoss(options) {
  const { boss, enemyProjectiles, player, threat, deltaMs } = options;

  if (boss.pendingProtocolCollapse) {
    if (advanceTelegraphGroup(boss, boss.telegraphs, deltaMs * threat.modifiers.enemyAggression)) {
      const pending = boss.pendingProtocolCollapse;
      setHostileVisualState(boss, 'attack');
      if (pending.cycle === 0) {
        fireRadialBossBurst(
          boss,
          enemyProjectiles,
          pending.radialCount,
          pending.projectileSpeed,
          'protocol_collapse'
        );
      } else {
        for (const offset of pending.offsets) {
          fireBossProjectile(boss, enemyProjectiles, pending.baseAngle + offset, pending.projectileSpeed, {
            timeRule: 'protocol_collapse',
            protocolCycle: pending.cycle
          });
        }
      }
      boss.pendingProtocolCollapse = null;
      boss.telegraphs = [];
      boss.fireCooldownMs = 1050 - boss.phase * 120;
    }
    return;
  }

  boss.fireCooldownMs -= deltaMs * threat.modifiers.enemyAggression;
  if (boss.fireCooldownMs > 0) return;

  const cycle = ((boss.ruleCycle ?? -1) + 1) % 3;
  const chargeMs = Math.max(320, 600 - boss.phase * 55);
  boss.ruleCycle = cycle;

  if (cycle === 0) {
    boss.pendingProtocolCollapse = {
      cycle,
      radialCount: 8 + boss.phase * 2,
      projectileSpeed: 245
    };
    boss.telegraphs = createRadialTelegraphs(boss, {
      kind: 'protocol_collapse_radial',
      color: '#ff4b3e',
      count: boss.pendingProtocolCollapse.radialCount,
      chargeMs,
      width: 4
    });
  } else {
    const target = getEntityCenter(player);
    const center = getEntityCenter(boss);
    const baseAngle = Math.atan2(target.y - center.y, target.x - center.x);
    const offsets = cycle === 1 ? [-0.42, -0.2, 0, 0.2, 0.42] : [-0.72, -0.36, 0, 0.36, 0.72];
    boss.pendingProtocolCollapse = {
      cycle,
      baseAngle,
      offsets,
      projectileSpeed: cycle === 1 ? 340 : 220
    };
    boss.telegraphs = offsets.map((offset) => {
      const angle = baseAngle + offset;
      return createAimedTelegraph(
        boss,
        { x: center.x + Math.cos(angle) * 900, y: center.y + Math.sin(angle) * 900, width: 0, height: 0 },
        {
          kind: cycle === 1 ? 'protocol_collapse_narrow' : 'protocol_collapse_wide',
          color: cycle === 1 ? '#ff8177' : '#ff4b3e',
          chargeMs,
          width: cycle === 1 ? 4 : 5
        }
      );
    });
  }
  setHostileVisualState(boss, 'windup', { durationMs: chargeMs });
}

function updateNullRegentBoss(options) {
  const { boss, enemyProjectiles, player, threat, deltaMs } = options;

  if (boss.pendingNullRegent) {
    if (advanceTelegraphGroup(boss, boss.telegraphs, deltaMs * threat.modifiers.enemyAggression)) {
      setHostileVisualState(boss, 'attack');
      fireRadialBossBurst(
        boss,
        enemyProjectiles,
        boss.pendingNullRegent.radialCount,
        boss.pendingNullRegent.radialSpeed,
        'null_regent'
      );
      for (const target of boss.pendingNullRegent.lineTargets) {
        fireAimedBossShot(boss, enemyProjectiles, target, 360, {
          timeRule: 'null_regent',
          nullLine: true
        });
      }
      boss.pendingNullRegent = null;
      boss.telegraphs = [];
      boss.fireCooldownMs = 980 - boss.phase * 100;
    }
    return;
  }

  boss.fireCooldownMs -= deltaMs * threat.modifiers.enemyAggression;
  if (boss.fireCooldownMs > 0) return;

  const target = getEntityCenter(player);
  const chargeMs = Math.max(360, 650 - boss.phase * 60);
  const radialCount = 10 + boss.phase * 3;
  const lineTargets = [-90, 0, 90].map((offsetY) => ({ x: target.x, y: target.y + offsetY }));
  boss.pendingNullRegent = {
    radialCount,
    radialSpeed: 250 + boss.phase * 20,
    lineTargets
  };
  boss.telegraphs = [
    ...createRadialTelegraphs(boss, {
      kind: 'null_regent_radial',
      color: '#f1fff8',
      count: radialCount,
      chargeMs,
      width: 3
    }),
    ...lineTargets.map((lineTarget, index) => createAimedTelegraph(
      boss,
      { x: lineTarget.x, y: lineTarget.y, width: 0, height: 0 },
      {
        kind: 'null_regent_line',
        color: index === 1 ? '#58d6ff' : '#d8f7ff',
        chargeMs,
        width: index === 1 ? 6 : 4
      }
    ))
  ];
  setHostileVisualState(boss, 'windup', { durationMs: chargeMs });
}

function updateGenericBoss(options) {
  const { boss, enemies, enemyProjectiles, player, threat, deltaMs, level, theme } = options;
  boss.fireCooldownMs -= deltaMs * threat.modifiers.enemyAggression;
  boss.summonCooldownMs -= deltaMs;

  if (boss.fireCooldownMs <= 0) {
    setHostileVisualState(boss, 'attack');
    const shots = 5 + boss.phase * 2;
    for (let i = 0; i < shots; i += 1) {
      const angle = -Math.PI + (i / Math.max(1, shots - 1)) * Math.PI;
      enemyProjectiles.push({
        owner: 'enemy',
        x: boss.x,
        y: boss.y + boss.height / 2,
        width: 9,
        height: 9,
        vx: Math.cos(angle) * 240,
        vy: Math.sin(angle) * 240,
        damage: boss.damage,
        color: boss.color,
        lifeMs: 2800,
        ageMs: 0
      });
    }
    boss.fireCooldownMs = 1000 - boss.phase * 130;
  }

  if (boss.summonCooldownMs <= 0 && enemies.length < 18) {
    setHostileVisualState(boss, 'attack');
    enemies.push(createEnemy(pickEnemyType(level), {
      level,
      index: enemies.length,
      theme
    }));
    boss.summonCooldownMs = 5200 - boss.phase * 600;
  }
}

function fireRadialBossBurst(boss, enemyProjectiles, count, speed, timeRule) {
  for (let index = 0; index < count; index += 1) {
    fireBossProjectile(boss, enemyProjectiles, index / count * Math.PI * 2, speed, { timeRule });
  }
}

function fireAimedBossShot(boss, enemyProjectiles, target, speed, metadata = {}) {
  const center = getEntityCenter(boss);
  const angle = Math.atan2(target.y - center.y, target.x - center.x);
  fireBossProjectile(boss, enemyProjectiles, angle, speed, metadata);
}

function fireBossProjectile(boss, enemyProjectiles, angle, speed, metadata = {}) {
  const center = getEntityCenter(boss);
  enemyProjectiles.push({
    owner: 'enemy',
    x: center.x,
    y: center.y,
    width: 10,
    height: 10,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    damage: boss.damage,
    color: metadata.color ?? boss.color,
    lifeMs: 3200,
    ageMs: 0,
    ...metadata
  });
}

function fireTelegraphedVolley(boss, enemyProjectiles, speed = 250) {
  for (const telegraph of boss.telegraphs) {
    const direction = normalize({
      x: telegraph.x2 - telegraph.x1,
      y: telegraph.y2 - telegraph.y1
    });

    enemyProjectiles.push({
      owner: 'enemy',
      x: telegraph.x1,
      y: telegraph.y1,
      width: 10,
      height: 10,
      vx: direction.x * speed,
      vy: direction.y * speed,
      damage: boss.damage,
      color: boss.color,
      lifeMs: 3000,
      ageMs: 0,
      timeRule: boss.timeRule ?? 'rhythm_gatekeeper'
    });
  }
}

export function createEnemyShot(enemy, player, speed, damage, color, size = 7) {
  const enemyCenter = getEntityCenter(enemy);
  const playerCenter = getEntityCenter(player);
  const direction = normalize({
    x: playerCenter.x - enemyCenter.x,
    y: playerCenter.y - enemyCenter.y
  });

  return {
    owner: 'enemy',
    x: enemyCenter.x,
    y: enemyCenter.y,
    width: size,
    height: size,
    vx: direction.x * speed,
    vy: direction.y * speed,
    damage,
    color,
    lifeMs: 3000,
    ageMs: 0
  };
}

export function healNearbyEnemies(source, enemies, onHealText) {
  let healed = 0;

  for (const enemy of enemies) {
    if (enemy === source) continue;
    if (distance(source, enemy) < 110) {
      const before = enemy.health;
      enemy.health = Math.min(enemy.maxHealth, enemy.health + 12);
      if (enemy.health > before) {
        healed += 1;
        onHealText?.(enemy);
      }
    }
  }

  return healed;
}

function getEntityCenter(entity) {
  return {
    x: entity.x + entity.width / 2,
    y: entity.y + entity.height / 2
  };
}

function getSlowFactor(enemy, deltaMs) {
  if ((enemy.slowMs ?? 0) <= 0) {
    return 1;
  }

  const factor = clamp(enemy.slowMultiplier ?? 0.5, 0.15, 1);
  enemy.slowMs = Math.max(0, enemy.slowMs - deltaMs);
  if (enemy.slowMs === 0) {
    enemy.slowMultiplier = 1;
  }
  return factor;
}
