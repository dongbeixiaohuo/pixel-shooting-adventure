import { distance, normalize } from '../core/math.js';
import { WORLD } from './world-data.js';

export function updateProjectiles(projectiles, deltaMs, player) {
  for (const projectile of projectiles) {
    projectile.ageMs += deltaMs;

    if (projectile.returns && projectile.ageMs > projectile.lifeMs * 0.48) {
      const toPlayer = normalize({
        x: player.x + player.width / 2 - projectile.x,
        y: player.y + player.height / 2 - projectile.y
      });
      const speed = Math.hypot(projectile.vx, projectile.vy);
      projectile.vx = toPlayer.x * speed;
      projectile.vy = toPlayer.y * speed;
    }

    projectile.x += projectile.vx * deltaMs / 1000;
    projectile.y += projectile.vy * deltaMs / 1000;
    projectile.lifeMs -= deltaMs;
  }

  for (let i = projectiles.length - 1; i >= 0; i -= 1) {
    if (!shouldKeepProjectile(projectiles[i])) {
      projectiles.splice(i, 1);
    }
  }
}

export function updateGems(gemsOnMap, deltaMs, player) {
  const playerCenter = {
    x: player.x + player.width / 2,
    y: player.y + player.height / 2
  };

  for (const gem of gemsOnMap) {
    gem.rotation += deltaMs / 350;
    const gemCenter = { x: gem.x + gem.width / 2, y: gem.y + gem.height / 2 };
    const pullDistance = distance(gemCenter, playerCenter);
    if (pullDistance < 110) {
      const pull = normalize({ x: playerCenter.x - gemCenter.x, y: playerCenter.y - gemCenter.y });
      const speed = 260 * (1 - pullDistance / 140);
      gem.x += pull.x * speed * deltaMs / 1000;
      gem.y += pull.y * speed * deltaMs / 1000;
    }
  }
}

function shouldKeepProjectile(projectile) {
  return (
    projectile.lifeMs > 0 &&
    projectile.x > -80 &&
    projectile.x < WORLD.width + 80 &&
    projectile.y > -80 &&
    projectile.y < WORLD.height + 80 &&
    projectile.pierceLeft !== 0
  );
}
