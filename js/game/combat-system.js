import { clamp, normalize, rectsIntersect } from '../core/math.js';
import { WORLD } from './world-data.js';

export function applyPlayerDamage({ player, progression, amount }) {
  if (player.invulnerableMs > 0) {
    return { result: 'ignored' };
  }

  if (player.shieldCharges > 0) {
    player.shieldCharges -= 1;
    progression.shieldCharges = player.shieldCharges;
    player.invulnerableMs = 480;
    return { result: 'shielded', message: '护盾抵消伤害。' };
  }

  player.health = Math.max(0, player.health - amount);
  player.invulnerableMs = 620;

  return {
    result: player.health <= 0 ? 'dead' : 'damaged'
  };
}

export function resolvePlayerProjectileHits(options) {
  const {
    projectiles,
    enemies,
    boss,
    onEnemyDefeated,
    onBossDefeated,
    onDamageText
  } = options;

  let bossDefeated = false;

  for (let b = projectiles.length - 1; b >= 0; b -= 1) {
    const bullet = projectiles[b];
    let hit = false;

    for (let e = enemies.length - 1; e >= 0; e -= 1) {
      const enemy = enemies[e];
      if (!rectsIntersect(bullet, enemy)) continue;

      hit = true;
      enemy.health -= bullet.damage;
      bullet.pierceLeft -= 1;
      onDamageText?.(enemy, bullet.damage);

      if (enemy.health <= 0) {
        onEnemyDefeated?.(enemy);
        enemies.splice(e, 1);
      }
      break;
    }

    if (!hit && !bossDefeated && boss && rectsIntersect(bullet, boss)) {
      hit = true;
      boss.health -= bullet.damage;
      bullet.pierceLeft -= 1;
      onDamageText?.(boss, bullet.damage);
      if (boss.health <= 0) {
        bossDefeated = true;
        onBossDefeated?.(boss);
      }
    }

    if (hit && bullet.pierceLeft <= 0) {
      projectiles.splice(b, 1);
    }
  }

  return { bossDefeated };
}

export function resolveIncomingDamage(options) {
  const {
    player,
    progression,
    enemies,
    enemyProjectiles,
    boss,
    onDamage,
    onShielded
  } = options;

  let dead = false;

  for (let i = enemyProjectiles.length - 1; i >= 0; i -= 1) {
    const projectile = enemyProjectiles[i];
    if (rectsIntersect(player, projectile)) {
      const outcome = applyPlayerDamage({ player, progression, amount: projectile.damage });
      notifyDamageOutcome(outcome, { player, onDamage, onShielded });
      dead ||= outcome.result === 'dead';
      enemyProjectiles.splice(i, 1);
    }
  }

  for (const enemy of enemies) {
    if (rectsIntersect(player, enemy)) {
      const outcome = applyPlayerDamage({ player, progression, amount: enemy.damage });
      notifyDamageOutcome(outcome, { player, onDamage, onShielded });
      dead ||= outcome.result === 'dead';
      pushPlayerAway(player, enemy);
    }
  }

  if (boss && rectsIntersect(player, boss)) {
    const outcome = applyPlayerDamage({ player, progression, amount: boss.damage });
    notifyDamageOutcome(outcome, { player, onDamage, onShielded });
    dead ||= outcome.result === 'dead';
  }

  return { dead };
}

function notifyDamageOutcome(outcome, { player, onDamage, onShielded }) {
  if (outcome.result === 'shielded') {
    onShielded?.(player, outcome);
  } else if (outcome.result === 'damaged' || outcome.result === 'dead') {
    onDamage?.(player, outcome);
  }
}

function pushPlayerAway(player, source) {
  const away = normalize({
    x: player.x - source.x,
    y: player.y - source.y
  });

  player.x = clamp(player.x + away.x * 18, 0, WORLD.width - player.width);
  player.y = clamp(player.y + away.y * 18, 0, WORLD.height - player.height);
}
