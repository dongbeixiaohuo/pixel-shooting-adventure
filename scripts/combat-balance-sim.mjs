import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { normalize } from '../js/core/math.js';
import { applyUpgrade, createPlayerProgression, UPGRADE_DEFINITIONS } from '../js/core/progression.js';
import { calculateThreat } from '../js/core/threat-system.js';
import { TimeController } from '../js/core/time-controller.js';
import {
  createFinisherProjectile,
  createProjectiles,
  getWeaponStats,
  tryEvolveWeapon,
  WEAPON_ORDER
} from '../js/core/weapon-system.js';
import { applyPlayerDamage, resolveIncomingDamage, resolvePlayerProjectileHits } from '../js/game/combat-system.js';
import { buildEncounter, createEnemy, getThemeForLevel } from '../js/game/encounter-system.js';
import { updateEnemies } from '../js/game/enemy-ai-system.js';
import { GameEngine } from '../js/game/game-engine.js';
import { updatePlayerAttack, createPlayerAttackState } from '../js/game/player-attack-system.js';
import { updateProjectiles } from '../js/game/motion-system.js';
import { getBossGemDrops, getEnemyGemDrops } from '../js/game/resource-system.js';
import { WeaponTriggerSystem } from '../js/game/weapon-trigger-system.js';
import { WORLD } from '../js/game/world-data.js';

const STEP_MS = 16.67;
const MAX_DUEL_MS = 20_000;
const ENCOUNTER_LEVEL_BY_WEAPON_LEVEL = Object.freeze({ 1: 1, 3: 10, 5: 25 });
const DUEL_DISTANCE = Object.freeze({
  combat_knife: 44,
  pierce_lance: 132,
  orbit_blade: 135,
  scatter_fang: 50,
  spirit_bell: 170
});

export const BALANCE_TARGETS = Object.freeze({
  weaponTtk: Object.freeze({
    1: Object.freeze({ normal: [0.45, 2.4], elite: [1.5, 6] }),
    3: Object.freeze({ normal: [0.4, 2], elite: [1.2, 5] }),
    5: Object.freeze({ normal: [0.35, 1.7], elite: [1, 4.2] })
  }),
  enemy: Object.freeze({
    lateTankTtkSeconds: [1.2, 3.2],
    level29KiteDamageTaken: [25, 160],
    level29FirstHitSeconds: [2, 8],
    level49PeakThreatBodies: [16, 30]
  }),
  economy: Object.freeze({
    speedMaxLevel: [4, 12],
    bulletSizeMaxLevel: [3, 10],
    weaponMaxLevel: [6, 14],
    shootingSpeedMaxLevel: [10, 22],
    healthMaxLevel: [6, 16],
    shieldMaxLevel: [5, 15],
    evolutionReadyLevel: [6, 14],
    normalPortfolioMaxLevel: [8, 18],
    ultimatePortfolioMaxLevel: [14, 25],
    masteryBuildReadyLevel: [8, 18],
    weaponShortfallAtLevel5: [1, 6]
  }),
  stationary: Object.freeze({
    rewardRatio: [0.45, 0.9],
    riskRatio: [0.2, 1.1],
    utilityRatio: [0.45, 0.9]
  })
});

export function simulateWeaponDuel({
  weaponId,
  weaponLevel,
  targetRank,
  seed = 0x4a3b2c1d,
  maxMs = MAX_DUEL_MS,
  targetOffsetY = 0,
  targetDistance = DUEL_DISTANCE[weaponId] ?? 220
}) {
  return withSeededRandom(seed, () => {
    const encounterLevel = ENCOUNTER_LEVEL_BY_WEAPON_LEVEL[weaponLevel];
    const targetType = targetRank === 'elite' ? 'tank' : 'charger';
    const target = createEnemy(targetType, {
      level: encounterLevel,
      index: 0,
      theme: getThemeForLevel(encounterLevel)
    });
    const simulation = createCombatSimulation({
      level: encounterLevel,
      weaponId,
      weaponLevel,
      enemies: [target]
    });
    const origin = getPlayerAttackOrigin(simulation.player);
    target.x = origin.x + targetDistance - target.width / 2;
    target.y = origin.y + targetOffsetY - target.height / 2;
    target.speed = 0;
    target.fireCooldownMs = maxMs * 2;
    target.specialCooldownMs = maxMs * 2;
    target.shieldActive = false;
    const startingHealth = target.health;

    while (simulation.realTimeMs < maxMs && simulation.enemies.length > 0) {
      stepCombatSimulation(simulation, {
        realDeltaMs: STEP_MS,
        worldDeltaMs: STEP_MS,
        shoot: true
      });
    }

    return {
      weaponId,
      weaponLevel,
      targetRank,
      encounterLevel,
      targetHealth: startingHealth,
      ttkSeconds: round(simulation.realTimeMs / 1000, 3),
      damage: round(startingHealth - Math.max(0, target.health), 2),
      hits: simulation.hits,
      attacks: simulation.attacks,
      killed: simulation.enemies.length === 0 || target.health <= 0,
      censored: simulation.enemies.length > 0 && target.health > 0
    };
  });
}

export function measureWeaponMatrix({ samples = 5 } = {}) {
  const metrics = [];
  for (const weaponId of WEAPON_ORDER) {
    for (const weaponLevel of [1, 3, 5]) {
      for (const targetRank of ['normal', 'elite']) {
        const observations = Array.from({ length: samples }, (_, index) => simulateWeaponDuel({
          weaponId,
          weaponLevel,
          targetRank,
          seed: hashSeed(`${weaponId}:${weaponLevel}:${targetRank}:${index}`),
          targetOffsetY: (index - (samples - 1) / 2) * 2
        }));
        const values = observations.map((entry) => entry.ttkSeconds);
        const target = BALANCE_TARGETS.weaponTtk[weaponLevel][targetRank];
        const value = mean(values);
        metrics.push(metric({
          id: `A.${weaponId}.L${weaponLevel}.${targetRank}`,
          value,
          target,
          samples,
          details: {
            p50: percentile(values, 0.5),
            min: Math.min(...values),
            max: Math.max(...values),
            censored: observations.filter((entry) => entry.censored).length,
            meanHits: round(mean(observations.map((entry) => entry.hits)), 2),
            meanAttacks: round(mean(observations.map((entry) => entry.attacks)), 2)
          }
        }));
      }
    }
  }
  return metrics;
}

export function measureEnemyCurve({ samples = 8 } = {}) {
  const actualLateTank = Array.from({ length: samples }, (_, index) => simulateLateTank(index));
  const level29Kite = Array.from({ length: samples }, (_, index) => simulateEncounter({
    level: 29,
    strategy: 'kite',
    weaponId: 'basic_knife',
    weaponLevel: 5,
    seed: 0x290000 + index,
    durationMs: 20_000
  }));
  const level29Contact = Array.from({ length: samples }, (_, index) => simulateEncounter({
    level: 29,
    strategy: 'kite',
    shoot: false,
    seed: 0x291000 + index,
    durationMs: 12_000
  }));
  const level49Density = Array.from({ length: samples }, (_, index) => simulateEncounter({
    level: 49,
    strategy: 'kite',
    weaponId: 'basic_knife',
    weaponLevel: 5,
    seed: 0x490000 + index,
    durationMs: 20_000
  }));

  return [
    metricFromSamples('B.lateTankTtkSeconds', actualLateTank.map((entry) => entry.ttkSeconds), BALANCE_TARGETS.enemy.lateTankTtkSeconds),
    metricFromSamples('B.level29KiteDamageTaken', level29Kite.map((entry) => entry.damageTaken), BALANCE_TARGETS.enemy.level29KiteDamageTaken),
    metricFromSamples('B.level29FirstHitSeconds', level29Contact.map((entry) => entry.firstHitSeconds), BALANCE_TARGETS.enemy.level29FirstHitSeconds),
    metricFromSamples('B.level49PeakThreatBodies', level49Density.map((entry) => entry.peakThreatBodies), BALANCE_TARGETS.enemy.level49PeakThreatBodies)
  ];
}

function simulateLateTank(index) {
  return withSeededRandom(0x550000 + index, () => {
    const target = createEnemy('tank', {
      level: 55,
      index: 0,
      theme: getThemeForLevel(55),
      encounterRule: 'null_pressure'
    });
    const simulation = createCombatSimulation({ level: 55, weaponId: 'combat_knife', weaponLevel: 5, enemies: [target] });
    const origin = getPlayerAttackOrigin(simulation.player);
    target.x = origin.x + DUEL_DISTANCE.combat_knife - target.width / 2;
    target.y = origin.y + (index - 3.5) * 1.5 - target.height / 2;
    target.speed = 0;
    target.fireCooldownMs = 40_000;
    target.specialCooldownMs = 40_000;
    while (simulation.realTimeMs < MAX_DUEL_MS && simulation.enemies.length > 0) {
      stepCombatSimulation(simulation, { realDeltaMs: STEP_MS, worldDeltaMs: STEP_MS, shoot: true });
    }
    return {
      ttkSeconds: round(simulation.realTimeMs / 1000, 3),
      killed: simulation.enemies.length === 0
    };
  });
}

export function measureEconomy({ trials = 400, maxLevel = 25 } = {}) {
  const records = Array.from({ length: trials }, (_, trial) => simulateEconomyTrial({
    seed: 0x700000 + trial,
    maxLevel
  }));
  const definitions = [
    ['speedMaxLevel', 'speed'],
    ['bulletSizeMaxLevel', 'bulletSize'],
    ['weaponMaxLevel', 'weapon'],
    ['shootingSpeedMaxLevel', 'shootingSpeed'],
    ['healthMaxLevel', 'health'],
    ['shieldMaxLevel', 'shield']
  ];
  const metrics = definitions.map(([metricId, recordId]) => metricFromSamples(
    `C.${metricId}`,
    records.map((entry) => entry.maxLevels[recordId]),
    BALANCE_TARGETS.economy[metricId],
    { aggregate: 'p50', p90: true }
  ));
  for (const id of ['evolutionReadyLevel', 'normalPortfolioMaxLevel', 'ultimatePortfolioMaxLevel', 'masteryBuildReadyLevel']) {
    metrics.push(metricFromSamples(
      `C.${id}`,
      records.map((entry) => entry[id]),
      BALANCE_TARGETS.economy[id],
      { aggregate: 'p50', p90: true }
    ));
  }
  metrics.push(metricFromSamples(
    'C.weaponShortfallAtLevel5',
    records.map((entry) => entry.weaponShortfallAtLevel5),
    BALANCE_TARGETS.economy.weaponShortfallAtLevel5,
    { aggregate: 'mean' }
  ));
  return metrics;
}

export function simulateEconomyTrial({ seed, maxLevel = 25 }) {
  return withSeededRandom(seed, () => {
    const perLevel = [];
    const cumulative = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
    for (let level = 1; level <= maxLevel; level += 1) {
      const encounter = buildEncounter({ level, mode: 'normal' });
      for (const enemy of encounter.enemies) {
        for (const type of getEnemyGemDrops(enemy, Math.random)) cumulative[type] += 1;
      }
      if (encounter.boss) {
        for (const drop of getBossGemDrops(level)) {
          if (drop.type !== 'weapon') cumulative[drop.type] += 1;
        }
      }
      perLevel.push({ ...cumulative });
    }

    const maxLevels = Object.fromEntries(
      Object.keys(UPGRADE_DEFINITIONS).map((upgradeId) => [upgradeId, firstMaxUpgradeLevel(upgradeId, perLevel)])
    );
    const evolutionReadyLevel = firstEvolutionLevel(perLevel);
    return {
      maxLevels,
      evolutionReadyLevel,
      normalPortfolioMaxLevel: firstResourceThresholdLevel(perLevel, 'normal', totalCost(['speed', 'bulletSize'])),
      ultimatePortfolioMaxLevel: firstResourceThresholdLevel(perLevel, 'ultimate', totalCost(['weapon', 'shootingSpeed'])),
      masteryBuildReadyLevel: firstResourceThresholdLevel(perLevel, 'advanced', totalCost(['health']) + 2),
      weaponShortfallAtLevel5: Math.max(0, totalCost(['weapon']) - (perLevel[4]?.ultimate ?? 0))
    };
  });
}

export function measureStationarySafety({ samples = 10 } = {}) {
  const stationary = [];
  const kite = [];
  for (let index = 0; index < samples; index += 1) {
    const seed = 0x190000 + index;
    stationary.push(simulateEncounter({ level: 19, strategy: 'stationary', seed, durationMs: 20_000, setupForward: true }));
    kite.push(simulateEncounter({ level: 19, strategy: 'kite', seed, durationMs: 20_000, setupForward: true }));
  }
  const stationaryReward = mean(stationary.map((entry) => entry.reward));
  const kiteReward = mean(kite.map((entry) => entry.reward));
  const stationaryRisk = mean(stationary.map((entry) => entry.damageTaken));
  const kiteRisk = mean(kite.map((entry) => entry.damageTaken));
  const rewardRatio = safeRatio(stationaryReward, kiteReward);
  const riskRatio = safeRatio(stationaryRisk, kiteRisk);
  const stationaryUtility = stationaryReward / (1 + stationaryRisk / 50);
  const kiteUtility = kiteReward / (1 + kiteRisk / 50);
  const utilityRatio = safeRatio(stationaryUtility, kiteUtility);

  return [
    metric({ id: 'D.rewardRatio', value: rewardRatio, target: BALANCE_TARGETS.stationary.rewardRatio, samples }),
    metric({ id: 'D.riskRatio', value: riskRatio, target: BALANCE_TARGETS.stationary.riskRatio, samples }),
    metric({ id: 'D.utilityRatio', value: utilityRatio, target: BALANCE_TARGETS.stationary.utilityRatio, samples, details: {
      stationary: summarizeEncounterSamples(stationary),
      kite: summarizeEncounterSamples(kite)
    } })
  ];
}

export function simulateEncounter({
  level,
  strategy,
  seed,
  durationMs,
  weaponId = 'basic_knife',
  weaponLevel = 5,
  shoot = true,
  setupForward = false
}) {
  return withSeededRandom(seed, () => {
    const encounter = buildEncounter({ level, mode: 'normal' });
    const simulation = createCombatSimulation({
      level,
      weaponId,
      weaponLevel,
      enemies: encounter.enemies,
      boss: encounter.boss
    });
    simulation.player.health = 1000;
    simulation.player.maxHealth = 1000;
    simulation.progression.health = 1000;
    simulation.progression.maxHealth = 1000;
    simulation.time = new TimeController();
    simulation.worldTimeMs = 0;
    let verticalDirection = -1;
    const initialEnemyHealth = totalHealth(simulation.enemies, simulation.boss);
    let peakThreatBodies = simulation.enemies.length + (simulation.boss ? 2.4 : 0);

    while (simulation.realTimeMs < durationMs) {
      const previous = { x: simulation.player.x, y: simulation.player.y };
      const inSetup = simulation.realTimeMs < 2500;
      let movement = { x: 0, y: 0 };
      if (strategy === 'kite' || inSetup) {
        if (simulation.player.y < 90) verticalDirection = 1;
        if (simulation.player.y > WORLD.height - 110) verticalDirection = -1;
        movement = normalize({ x: setupForward && inSetup ? 0.35 : 0, y: verticalDirection });
      }
      const speed = simulation.progression.speed * simulation.threat.modifiers.playerSpeedMultiplier;
      simulation.player.x = clampPosition(simulation.player.x + movement.x * speed * STEP_MS / 1000, 0, WORLD.width - simulation.player.width);
      simulation.player.y = clampPosition(simulation.player.y + movement.y * speed * STEP_MS / 1000, 0, WORLD.height - simulation.player.height);
      const movementDistance = Math.hypot(simulation.player.x - previous.x, simulation.player.y - previous.y);

      simulation.realTimeMs += STEP_MS;
      simulation.fireClockMs += STEP_MS;
      processAttack(simulation, shoot);
      const timeState = simulation.time.update(STEP_MS, { movementDistance, sprinting: false });
      simulation.worldTimeMs = timeState.worldTimeMs;
      if (timeState.stationaryBacklashDamage > 0) {
        const beforeHealth = simulation.player.health;
        applyPlayerDamage({
          player: simulation.player,
          progression: simulation.progression,
          amount: timeState.stationaryBacklashDamage,
          bypassInvulnerability: true
        });
        if (simulation.player.health < beforeHealth && simulation.firstHitMs === null) {
          simulation.firstHitMs = simulation.realTimeMs;
        }
      }
      simulation.threat = calculateThreat({
        level,
        enemies: simulation.enemies,
        projectiles: simulation.enemyProjectiles,
        boss: simulation.boss,
        timePressure: timeState.pressure
      });
      const projectileDeltaMs = timeState.worldDeltaMs > 0 ? timeState.worldDeltaMs : STEP_MS;
      advancePlayerProjectiles(simulation, projectileDeltaMs);
      if (timeState.worldDeltaMs <= 0) {
        resolvePlayerHits(simulation);
        continue;
      }

      simulation.player.invulnerableMs = Math.max(0, simulation.player.invulnerableMs - timeState.worldDeltaMs);
      updateSummons(simulation, timeState.worldDeltaMs);
      updateProjectiles(simulation.enemyProjectiles, timeState.worldDeltaMs, simulation.player);
      updateEnemies({
        enemies: simulation.enemies,
        player: simulation.player,
        threat: simulation.threat,
        deltaMs: timeState.worldDeltaMs,
        enemyProjectiles: simulation.enemyProjectiles
      });
      cleanupStatusKills(simulation);
      resolvePlayerHits(simulation);
      const beforeHealth = simulation.player.health;
      let contactHit = false;
      resolveIncomingDamage({
        player: simulation.player,
        progression: simulation.progression,
        enemies: simulation.enemies,
        enemyProjectiles: simulation.enemyProjectiles,
        boss: simulation.boss,
        movementDistance,
        onContactAttack: ({ source }) => {
          contactHit = source?.type ?? 'contact';
        }
      });
      if (simulation.player.health < beforeHealth && simulation.firstHitMs === null) {
        simulation.firstHitMs = simulation.realTimeMs;
        simulation.firstHitKind = contactHit || 'projectile';
      }
      peakThreatBodies = Math.max(
        peakThreatBodies,
        simulation.enemies.length + (simulation.boss ? 2.4 : 0) + simulation.enemyProjectiles.length * 0.25
      );
    }

    const remainingHealth = totalHealth(simulation.enemies, simulation.boss);
    const damageDealt = Math.max(0, initialEnemyHealth - remainingHealth);
    return {
      strategy,
      damageTaken: round(1000 - simulation.player.health, 2),
      damageDealt: round(damageDealt, 2),
      kills: simulation.kills,
      reward: round(simulation.kills + damageDealt / Math.max(1, initialEnemyHealth / Math.max(1, encounter.enemies.length)), 3),
      firstHitSeconds: simulation.firstHitMs === null ? durationMs / 1000 : round(simulation.firstHitMs / 1000, 3),
      firstHitKind: simulation.firstHitKind,
      peakThreatBodies: round(peakThreatBodies, 2),
      worldSeconds: round(simulation.worldTimeMs / 1000, 3)
    };
  });
}

export function measureBalanceSuite(options = {}) {
  const startedAt = Date.now();
  const metrics = [
    ...measureWeaponMatrix({ samples: options.weaponSamples ?? 5 }),
    ...measureEnemyCurve({ samples: options.enemySamples ?? 8 }),
    ...measureEconomy({ trials: options.economyTrials ?? 400 }),
    ...measureStationarySafety({ samples: options.stationarySamples ?? 10 })
  ];
  const converged = metrics.filter((entry) => entry.converged).length;
  return {
    generatedAt: new Date().toISOString(),
    methodology: 'production attack state machine + projectile motion/collision + weapon triggers + enemy AI/incoming damage + production encounter drops/upgrades',
    summary: {
      converged,
      total: metrics.length,
      progress: round(converged / metrics.length, 4),
      durationMs: Date.now() - startedAt
    },
    metrics
  };
}

function createCombatSimulation({ level, weaponId, weaponLevel, enemies, boss = null }) {
  const player = {
    x: 96,
    y: 290,
    width: 20,
    height: 20,
    health: 100,
    maxHealth: 100,
    invulnerableMs: 0,
    shieldCharges: 0,
    counterWindowMs: 0,
    dualWield: false
  };
  const simulation = {
    level,
    weaponId,
    weaponLevel,
    player,
    progression: createPlayerProgression(),
    enemies,
    boss,
    playerProjectiles: [],
    enemyProjectiles: [],
    weaponTriggers: new WeaponTriggerSystem(),
    attackState: createPlayerAttackState(),
    lastShotAt: -Infinity,
    attackOrdinal: 0,
    fireClockMs: 0,
    realTimeMs: 0,
    worldTimeMs: 0,
    attacks: 0,
    hits: 0,
    kills: 0,
    damageDealt: 0,
    firstHitMs: null,
    firstHitKind: null,
    threat: calculateThreat({ level, enemies, projectiles: [], boss, timePressure: 0 })
  };
  simulation.weaponEffects = { emit() {} };
  simulation.particles = { burst() {} };
  simulation.audio = null;
  simulation.getNearestEntityTarget = (origin) => getNearestEntity(origin, simulation.enemies, simulation.boss);
  simulation.pushPlayerProjectiles = (entries) => GameEngine.prototype.pushPlayerProjectiles.call(simulation, entries);
  return simulation;
}

function stepCombatSimulation(simulation, { realDeltaMs, worldDeltaMs, shoot }) {
  simulation.realTimeMs += realDeltaMs;
  simulation.fireClockMs += realDeltaMs;
  simulation.worldTimeMs += worldDeltaMs;
  simulation.threat = calculateThreat({
    level: simulation.level,
    enemies: simulation.enemies,
    projectiles: simulation.enemyProjectiles,
    boss: simulation.boss,
    timePressure: 0
  });
  processAttack(simulation, shoot);
  advancePlayerProjectiles(simulation, worldDeltaMs);
  updateSummons(simulation, worldDeltaMs);
  updateEnemies({
    enemies: simulation.enemies,
    player: simulation.player,
    threat: simulation.threat,
    deltaMs: worldDeltaMs,
    enemyProjectiles: simulation.enemyProjectiles
  });
  cleanupStatusKills(simulation);
  resolvePlayerHits(simulation);
}

function processAttack(simulation, shoot) {
  const stats = getWeaponStats(simulation.weaponId, simulation.weaponLevel, {
    cooldownMultiplier: simulation.threat.modifiers.playerCooldownMultiplier
  });
  const result = updatePlayerAttack(simulation.attackState, {
    profile: stats.effectProfile,
    weaponId: simulation.weaponId,
    nowMs: simulation.fireClockMs,
    cooldownReady: simulation.fireClockMs - simulation.lastShotAt >= stats.cooldownMs,
    shoot: { down: shoot, pressed: shoot && simulation.fireClockMs === STEP_MS, released: false }
  });
  simulation.attackState = result.state;
  for (const command of result.commands) {
    if (command.type !== 'fire') continue;
    if (command.startsCycle) {
      simulation.lastShotAt = simulation.fireClockMs;
      simulation.attackOrdinal += 1;
      simulation.attacks += 1;
      simulation.time?.recordShot?.();
    }
    releaseProjectiles(simulation, command);
  }
}

function releaseProjectiles(simulation, command) {
  const origin = getPlayerAttackOrigin(simulation.player);
  const target = getNearestEntity(origin, simulation.enemies, simulation.boss);
  const targetPoint = target ? getCenter(target) : { x: origin.x + 220, y: origin.y };
  const direction = normalize({ x: targetPoint.x - origin.x, y: targetPoint.y - origin.y });
  pushPlayerProjectiles(simulation, createProjectiles({
    weaponId: simulation.weaponId,
    level: simulation.weaponLevel,
    origin,
    direction,
    targetPoint,
    owner: 'player',
    attackId: command.attackToken,
    attackOrdinal: simulation.attackOrdinal,
    sequenceIndex: command.sequenceIndex,
    damageScale: command.damageScale,
    release: command.release,
    modifiers: {
      cooldownMultiplier: simulation.threat.modifiers.playerCooldownMultiplier
    }
  }));
}

function advancePlayerProjectiles(simulation, deltaMs) {
  updateProjectiles(simulation.playerProjectiles, deltaMs, simulation.player, {
    targets: [...simulation.enemies, simulation.boss].filter(Boolean),
    onExpire: (projectile) => GameEngine.prototype.handlePlayerProjectileExpire.call(simulation, projectile)
  });
}

function updateSummons(simulation, deltaMs) {
  GameEngine.prototype.updateSummons.call(simulation, deltaMs);
}

function resolvePlayerHits(simulation) {
  resolvePlayerProjectileHits({
    projectiles: simulation.playerProjectiles,
    enemies: simulation.enemies,
    boss: simulation.boss,
    onEnemyDefeated: () => {
      simulation.kills += 1;
    },
    onBossDefeated: () => {
      simulation.kills += 1;
      simulation.boss = null;
    },
    onDamageText: (_target, damage) => {
      simulation.damageDealt += damage;
    },
    onWeaponHit: ({ projectile, target }) => {
      simulation.hits += 1;
      simulation.weaponTriggers.recordHit({ projectile, target, nowMs: simulation.worldTimeMs });
    }
  });
  for (const event of simulation.weaponTriggers.drain(simulation.worldTimeMs)) {
    if ((event.damage ?? 0) > 0) pushPlayerProjectiles(simulation, [createFinisherProjectile(event)]);
  }
}

function cleanupStatusKills(simulation) {
  for (let index = simulation.enemies.length - 1; index >= 0; index -= 1) {
    if (simulation.enemies[index].health <= 0) {
      simulation.enemies.splice(index, 1);
      simulation.kills += 1;
    }
  }
  if (simulation.boss?.health <= 0) {
    simulation.boss = null;
    simulation.kills += 1;
  }
}

function pushPlayerProjectiles(simulation, entries) {
  simulation.pushPlayerProjectiles(entries);
}

function firstMaxUpgradeLevel(upgradeId, perLevel) {
  const progression = createPlayerProgression();
  const gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
  let previous = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
  for (let index = 0; index < perLevel.length; index += 1) {
    for (const type of Object.keys(gems)) gems[type] += perLevel[index][type] - previous[type];
    previous = perLevel[index];
    while (applyUpgrade(progression, gems, upgradeId).applied) {
      // Buy this path as soon as its production quote is affordable.
    }
    const definition = UPGRADE_DEFINITIONS[upgradeId];
    if (progression[definition.levelKey] >= definition.maxLevel) return index + 1;
  }
  return perLevel.length + 1;
}

function firstEvolutionLevel(perLevel) {
  const progression = createPlayerProgression();
  const gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
  let previous = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
  for (let index = 0; index < perLevel.length; index += 1) {
    for (const type of Object.keys(gems)) gems[type] += perLevel[index][type] - previous[type];
    previous = perLevel[index];
    while (applyUpgrade(progression, gems, 'weapon').applied) {
      // Production weapon forge costs are consumed before evolution is checked.
    }
    if (tryEvolveWeapon('basic_knife', progression.weaponLevel, ['attack_core'])) return index + 1;
  }
  return perLevel.length + 1;
}

function firstResourceThresholdLevel(perLevel, type, required) {
  const index = perLevel.findIndex((entry) => entry[type] >= required);
  return index < 0 ? perLevel.length + 1 : index + 1;
}

function totalCost(upgradeIds) {
  return upgradeIds.reduce((sum, id) => sum + UPGRADE_DEFINITIONS[id].costs.reduce((subtotal, cost) => subtotal + cost, 0), 0);
}

function summarizeEncounterSamples(samples) {
  return {
    reward: round(mean(samples.map((entry) => entry.reward)), 3),
    damageTaken: round(mean(samples.map((entry) => entry.damageTaken)), 2),
    kills: round(mean(samples.map((entry) => entry.kills)), 2),
    damageDealt: round(mean(samples.map((entry) => entry.damageDealt)), 2),
    worldSeconds: round(mean(samples.map((entry) => entry.worldSeconds)), 3)
  };
}

function metricFromSamples(id, values, target, options = {}) {
  const value = options.aggregate === 'p50' ? percentile(values, 0.5) : mean(values);
  return metric({
    id,
    value,
    target,
    samples: values.length,
    details: {
      mean: round(mean(values), 3),
      p50: percentile(values, 0.5),
      ...(options.p90 ? { p90: percentile(values, 0.9) } : {}),
      min: Math.min(...values),
      max: Math.max(...values)
    }
  });
}

function metric({ id, value, target, samples, details = {} }) {
  const rounded = round(value, 3);
  return {
    id,
    value: rounded,
    target,
    samples,
    converged: rounded >= target[0] && rounded <= target[1],
    deviation: round(distanceToBand(rounded, target), 3),
    details
  };
}

function distanceToBand(value, [min, max]) {
  if (value < min) return (min - value) / Math.max(0.001, min);
  if (value > max) return (value - max) / Math.max(0.001, max);
  return 0;
}

function getPlayerAttackOrigin(player) {
  return { x: player.x + player.width + 4, y: player.y + player.height / 2 };
}

function getCenter(entity) {
  return { x: entity.x + entity.width / 2, y: entity.y + entity.height / 2 };
}

function getNearestEntity(origin, enemies, boss) {
  return [...enemies, boss]
    .filter(Boolean)
    .map((entity) => ({ entity, distance: Math.hypot(getCenter(entity).x - origin.x, getCenter(entity).y - origin.y) }))
    .sort((left, right) => left.distance - right.distance)[0]?.entity ?? null;
}

function totalHealth(enemies, boss) {
  return enemies.reduce((sum, enemy) => sum + Math.max(0, enemy.health), 0) + Math.max(0, boss?.health ?? 0);
}

function mean(values) {
  return round(values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length), 3);
}

function percentile(values, ratio) {
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
  return round(sorted[index] ?? 0, 3);
}

function round(value, precision = 3) {
  const factor = 10 ** precision;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function safeRatio(numerator, denominator) {
  if (denominator <= 0) return numerator <= 0 ? 1 : 99;
  return round(numerator / denominator, 3);
}

function clampPosition(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function hashSeed(value) {
  let hash = 2166136261;
  for (const char of value) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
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

function withSeededRandom(seed, callback) {
  const original = Math.random;
  Math.random = createSeededRandom(seed);
  try {
    return callback();
  } finally {
    Math.random = original;
  }
}

async function runCli() {
  const outputArg = process.argv.find((entry) => entry.startsWith('--output'));
  const outputPath = outputArg?.includes('=')
    ? outputArg.slice(outputArg.indexOf('=') + 1)
    : outputArg ? process.argv[process.argv.indexOf(outputArg) + 1] : null;
  const result = measureBalanceSuite();
  const json = `${JSON.stringify(result, null, 2)}\n`;
  if (outputPath) await writeFile(outputPath, json, 'utf8');
  console.log(JSON.stringify({ output: outputPath, ...result.summary }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runCli();
}
