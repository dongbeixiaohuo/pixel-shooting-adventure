import { clamp, distance, normalize, randomBetween } from '../core/math.js';
import { createEnemy, pickEnemyType } from './encounter-system.js';
import { advanceTelegraph, advanceTelegraphGroup, createAimedTelegraph, createSpreadTelegraphs } from './telegraph-system.js';
import { WORLD } from './world-data.js';

export function updateEnemies(options) {
  const { enemies, player, threat, deltaMs, enemyProjectiles, onHealText } = options;
  const playerCenter = getEntityCenter(player);
  const aggression = threat.modifiers.enemyAggression;

  for (const enemy of enemies) {
    applyStatusEffects(enemy, deltaMs);
    enemy.phase += deltaMs / 450;
    const enemyCenter = getEntityCenter(enemy);
    const distanceToPlayer = distance(enemyCenter, playerCenter);
    const speed = enemy.speed * getSlowFactor(enemy, deltaMs);
    const toPlayer = normalize({
      x: playerCenter.x - enemyCenter.x,
      y: playerCenter.y - enemyCenter.y
    });

    if (enemy.type === 'sniper') {
      enemy.x -= speed * 0.35 * aggression * deltaMs / 1000;
      enemy.y += Math.sin(enemy.phase) * 35 * deltaMs / 1000;
      if (advanceTelegraph(enemy, deltaMs * aggression)) {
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
        healNearbyEnemies(enemy, enemies, onHealText);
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
        }
      }
    } else if (enemy.type === 'hazard') {
      enemy.x += toPlayer.x * speed * 0.2 * aggression * deltaMs / 1000;
      enemy.y += Math.cos(enemy.phase) * 50 * deltaMs / 1000;
      enemy.fireCooldownMs -= deltaMs * aggression;
      if (enemy.fireCooldownMs <= 0) {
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

function applyStatusEffects(enemy, deltaMs) {
  if ((enemy.dotMs ?? 0) > 0 && (enemy.dotDps ?? 0) > 0) {
    const damage = enemy.dotDps * deltaMs / 1000;
    enemy.health -= damage;
    enemy.dotMs = Math.max(0, enemy.dotMs - deltaMs);
  }

  if ((enemy.curseMs ?? 0) > 0) {
    enemy.curseMs = Math.max(0, enemy.curseMs - deltaMs);
    if (enemy.curseMs === 0) {
      enemy.damageTakenMultiplier = 1;
    }
  }
}

export function updateBoss(options) {
  const { boss, enemies, enemyProjectiles, player, threat, deltaMs, worldTimeMs, level, theme } = options;
  if (!boss) return;

  applyStatusEffects(boss, deltaMs);
  updateBossPose(boss, deltaMs, worldTimeMs);

  if (boss.archetype === 'rhythm_gatekeeper') {
    updateRhythmGatekeeper(options);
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
  boss.phase = healthRatio < 0.34 ? 3 : healthRatio < 0.67 ? 2 : 1;
}

function updateRhythmGatekeeper(options) {
  const { boss, enemyProjectiles, player, threat, deltaMs, timeState = {} } = options;
  const aggression = threat.modifiers.enemyAggression;
  const actionChargeMs = (timeState.actionPulseMs ?? 0) * 0.8;

  if (boss.telegraphs.length > 0) {
    const ready = advanceTelegraphGroup(boss, boss.telegraphs, deltaMs * aggression + actionChargeMs);
    if (ready) {
      fireTelegraphedVolley(boss, enemyProjectiles);
      boss.telegraphs = [];
      boss.fireCooldownMs = 1250 - boss.phase * 110;
    }
    return;
  }

  boss.fireCooldownMs -= deltaMs * aggression + actionChargeMs;
  if (boss.fireCooldownMs <= 0) {
    boss.telegraphs = createSpreadTelegraphs(boss, player, {
      kind: 'rhythm_gatekeeper',
      color: boss.color,
      count: 3 + boss.phase * 2,
      spread: Math.PI / 2,
      chargeMs: Math.max(420, 820 - (threat.score ?? 0) * 35),
      width: 4
    });
  }
}

function updateGenericBoss(options) {
  const { boss, enemies, enemyProjectiles, player, threat, deltaMs, level, theme } = options;
  boss.fireCooldownMs -= deltaMs * threat.modifiers.enemyAggression;
  boss.summonCooldownMs -= deltaMs;

  if (boss.fireCooldownMs <= 0) {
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
    enemies.push(createEnemy(pickEnemyType(level), {
      level,
      index: enemies.length,
      theme
    }));
    boss.summonCooldownMs = 5200 - boss.phase * 600;
  }
}

function fireTelegraphedVolley(boss, enemyProjectiles) {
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
      vx: direction.x * 250,
      vy: direction.y * 250,
      damage: boss.damage,
      color: boss.color,
      lifeMs: 3000,
      ageMs: 0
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
