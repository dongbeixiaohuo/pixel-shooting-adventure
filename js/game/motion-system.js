import { clamp, distance, normalize } from '../core/math.js';
import { isFiniteHostileEntity, updateHostileAttackEntity } from './hostile-attack-system.js';
import { WORLD } from './world-data.js';

function shouldRemoveHostileProjectile(projectile) {
  const fading = Number.isFinite(projectile.fadeMs) && projectile.fadeMs > 0;
  return !fading && (!isFiniteHostileEntity(projectile) || projectile.expired || projectile.lifeMs <= 0);
}

function notifyHostileExpiration(projectile, options) {
  if (projectile.expireNotified) return;
  projectile.expireNotified = true;
  projectile.removed = true;
  const reason = projectile.expiredReason ?? (projectile.lifeMs <= 0 ? 'life-ended' : 'expired');
  options.onExpire?.(projectile, reason);
}

export function updateProjectiles(projectiles, deltaMs, player, options = {}) {
  const hostileChildBatches = [];
  const wallFollowers = [];
  let hostileRuntime;
  const shouldUpdate = typeof options.shouldUpdate === 'function'
    ? options.shouldUpdate
    : null;
  for (let index = 0; index < projectiles.length; index += 1) {
    const projectile = projectiles[index];
    if (shouldUpdate && !shouldUpdate(projectile, index)) continue;
    if (projectile.hostileAttack) {
      hostileRuntime ??= { ...options, projectiles: options.projectiles ?? projectiles };
      let followsWall = false;
      try { followsWall = projectile.primitive === 'charge' && projectile.params?.followWall === true; }
      catch { /* The normal hostile update will reject the malformed entity. */ }
      if (followsWall) {
        wallFollowers.push(projectile);
        continue;
      }
      const children = updateHostileAttackEntity(projectile, deltaMs, player, hostileRuntime);
      if (children.length > 0) hostileChildBatches.push({ parent: projectile, children });
      continue;
    }
    projectile.ageMs += deltaMs;

    applyHoming(projectile, deltaMs, options.targets ?? []);

    const totalLifeMs = projectile.maxLifeMs ?? projectile.ageMs + projectile.lifeMs;
    const progress = clamp(projectile.ageMs / Math.max(1, totalLifeMs), 0, 1);
    if (projectile.returns && progress >= 0.5 && projectile.returnPhase !== 'inbound') {
      const toPlayer = normalize({
        x: player.x + player.width / 2 - projectile.x,
        y: player.y + player.height / 2 - projectile.y
      });
      const speed = Math.hypot(projectile.vx, projectile.vy);
      projectile.vx = toPlayer.x * speed;
      projectile.vy = toPlayer.y * speed;
      projectile.returnPhase = 'inbound';
      if (!projectile.returnDamageApplied) {
        projectile.damage *= projectile.returnDamageMultiplier ?? 1;
        projectile.returnDamageApplied = true;
      }
      projectile.hitTimes?.clear?.();
    } else if (projectile.returns && !projectile.returnPhase) {
      projectile.returnPhase = 'outbound';
    }

    if (projectile.sweep) {
      projectile.prevX = projectile.x;
      projectile.prevY = projectile.y;
    }
    projectile.x += projectile.vx * deltaMs / 1000;
    projectile.y += projectile.vy * deltaMs / 1000;
    updateVisualMotion(projectile, progress);
    sampleTrail(projectile);
    projectile.lifeMs -= deltaMs;
  }

  // Dependency order, not storage order: update each wall before its following body.
  for (const projectile of wallFollowers) {
    updateHostileAttackEntity(projectile, deltaMs, player, hostileRuntime);
  }

  for (let i = projectiles.length - 1; i >= 0; i -= 1) {
    const projectile = projectiles[i];
    if (shouldUpdate && !shouldUpdate(projectile, i)) continue;
    if (projectile.hostileAttack) {
      if (shouldRemoveHostileProjectile(projectile)) {
        notifyHostileExpiration(projectile, options);
        if (!(projectile.splitChildrenPending > 0)) projectiles.splice(i, 1);
      }
      continue;
    }
    if (!shouldKeepProjectile(projectile)) {
      if (!projectile.expireNotified) {
        projectile.expireNotified = true;
        if (projectile.terminalEvent) {
          projectile.terminalEvent.x = projectile.x + (projectile.width ?? 0) / 2;
          projectile.terminalEvent.y = projectile.y + (projectile.height ?? 0) / 2;
        }
        options.onExpire?.(projectile);
      }
      projectiles.splice(i, 1);
    }
  }
  for (const { parent, children } of hostileChildBatches) {
    for (const child of children) {
      if (shouldRemoveHostileProjectile(child)) notifyHostileExpiration(child, options);
      else projectiles.push(child);
    }
    parent.splitChildrenPending = 0;
    const parentIndex = projectiles.indexOf(parent);
    if (parentIndex >= 0) projectiles.splice(parentIndex, 1);
  }
}

function updateVisualMotion(projectile, progress) {
  projectile.visualOffsetX = 0;
  projectile.visualOffsetY = 0;

  if ((projectile.arcHeight ?? 0) > 0) {
    projectile.visualOffsetY = -Math.sin(Math.PI * progress) * projectile.arcHeight;
  }

  if ((projectile.spiralAmplitude ?? 0) > 0) {
    const direction = normalize({ x: projectile.vx, y: projectile.vy });
    const offset = Math.sin(progress * Math.PI * 4 + (projectile.spiralPhase ?? 0))
      * projectile.spiralAmplitude
      * (1 - progress);
    projectile.visualOffsetX += -direction.y * offset;
    projectile.visualOffsetY += direction.x * offset;
  }
}

function sampleTrail(projectile) {
  const maxSegments = projectile.trailMaxSegments ?? 0;
  if (!Array.isArray(projectile.trail) || maxSegments <= 0) {
    return;
  }

  const sample = { x: projectile.x, y: projectile.y };
  const previous = projectile.trail.at(-1);
  if (!previous || distance(previous, sample) >= 4) {
    projectile.trail.push(sample);
  }
  while (projectile.trail.length > maxSegments) {
    projectile.trail.shift();
  }
}

function applyHoming(projectile, deltaMs, targets) {
  const strength = projectile.homingStrength ?? 0;
  const range = projectile.homingRange ?? 0;
  if (strength <= 0 || range <= 0 || projectile.beam || projectile.zone || projectile.summon || targets.length === 0) {
    return;
  }

  const projectileCenter = getCenter(projectile);
  let target = null;
  let nearestDistance = Infinity;
  for (const entity of targets) {
    if (!entity) continue;
    const candidateDistance = distance(projectileCenter, getCenter(entity));
    if (candidateDistance <= range && candidateDistance < nearestDistance) {
      target = entity;
      nearestDistance = candidateDistance;
    }
  }

  if (!target) {
    return;
  }

  const targetCenter = getCenter(target);
  const speed = Math.hypot(projectile.vx, projectile.vy);
  if (speed <= 0) {
    return;
  }

  const desired = normalize({
    x: targetCenter.x - projectileCenter.x,
    y: targetCenter.y - projectileCenter.y
  });
  const blend = Math.min(1, strength * deltaMs / 1000);
  const steered = normalize({
    x: projectile.vx / speed * (1 - blend) + desired.x * blend,
    y: projectile.vy / speed * (1 - blend) + desired.y * blend
  });

  projectile.vx = steered.x * speed;
  projectile.vy = steered.y * speed;
}

export function updateGems(gemsOnMap, deltaMs, player) {
  const playerCenter = {
    x: player.x + player.width / 2,
    y: player.y + player.height / 2
  };

  for (let index = gemsOnMap.length - 1; index >= 0; index -= 1) {
    const gem = gemsOnMap[index];
    gem.ageMs = (gem.ageMs ?? 0) + deltaMs;
    gem.rotation += deltaMs / 350;
    const gemCenter = { x: gem.x + gem.width / 2, y: gem.y + gem.height / 2 };
    const pullDistance = distance(gemCenter, playerCenter);
    if (pullDistance < 110) {
      const pull = normalize({ x: playerCenter.x - gemCenter.x, y: playerCenter.y - gemCenter.y });
      const speed = 260 * (1 - pullDistance / 140);
      gem.x += pull.x * speed * deltaMs / 1000;
      gem.y += pull.y * speed * deltaMs / 1000;
    } else {
      gem.x += (gem.vx ?? 0) * deltaMs / 1000;
      gem.y += (gem.vy ?? 0) * deltaMs / 1000;
    }

    if (gem.x + gem.width < 0
      || gem.x > WORLD.width
      || gem.y + gem.height < 0
      || gem.y > WORLD.height) {
      gemsOnMap.splice(index, 1);
    }
  }
}

function shouldKeepProjectile(projectile) {
  const topBound = projectile.allowOffscreenSpawn ? -260 : -80;
  const intersectsWorld = projectile.shape === 'line'
    ? (
        Math.max(projectile.startX, projectile.endX) > -80
        && Math.min(projectile.startX, projectile.endX) < WORLD.width + 80
        && Math.max(projectile.startY, projectile.endY) > topBound
        && Math.min(projectile.startY, projectile.endY) < WORLD.height + 80
      )
    : (
        projectile.x > -80
        && projectile.x < WORLD.width + 80
        && projectile.y > topBound
        && projectile.y < WORLD.height + 80
      );
  return (
    !projectile.removed
    && projectile.lifeMs > 0 &&
    intersectsWorld &&
    projectile.pierceLeft !== 0
  );
}

function getCenter(entity) {
  return {
    x: entity.x + (entity.width ?? 0) / 2,
    y: entity.y + (entity.height ?? 0) / 2
  };
}
