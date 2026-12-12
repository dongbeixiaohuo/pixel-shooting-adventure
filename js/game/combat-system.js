import { clamp, normalize, rectsIntersect } from '../core/math.js';
import { hostileAttackIntersectsRect } from './hostile-attack-system.js';
import { createHostileVisual } from './hostile-visual-system.js';
import { WORLD } from './world-data.js';

const resolvingPlayerProjectiles = new WeakSet();

export function applyPlayerDamage({ player, progression, amount }) {
  if (player.godMode) {
    const feedback = !(player.godFeedbackMs > 0);
    if (feedback) player.godFeedbackMs = 420;
    return { result: 'protected', feedback };
  }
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
    enemyProjectiles = [],
    enemies,
    boss,
    onEnemyDefeated,
    onBossDefeated,
    onDamageText,
    onImpactEffect,
    onWeaponHit,
    onHostileAttachmentDamaged,
    onHostileAttachmentDestroyed
  } = options;

  let bossDefeated = isDefeatedBoss(boss);
  const projectileBatch = [];

  try {
    const initialCount = projectiles.length;
    for (let index = 0; index < initialCount; index += 1) {
      const bullet = projectiles[index];
      if (!bullet || (typeof bullet !== 'object' && typeof bullet !== 'function')) continue;
      if (resolvingPlayerProjectiles.has(bullet)) continue;
      resolvingPlayerProjectiles.add(bullet);
      projectileBatch.push(bullet);
    }

    for (let b = projectileBatch.length - 1; b >= 0; b -= 1) {
      const bullet = projectileBatch[b];
      if (!projectiles.includes(bullet) || bullet.collides === false) {
        continue;
      }

      const zoneProjectile = (bullet.zoneRadius ?? 0) > 0;
      const zonePulseReady = zoneProjectile && canApplyZonePulse(bullet);
      const attachmentCandidates = zonePulseReady
        ? enemyProjectiles.filter(isLiveHostileAttachment)
        : enemyProjectiles;
      let attachmentHit = false;
      let zoneProjectileInactive = false;
      for (let attachmentIndex = attachmentCandidates.length - 1; attachmentIndex >= 0; attachmentIndex -= 1) {
        const attachment = attachmentCandidates[attachmentIndex];
        if (
          (zoneProjectile && !enemyProjectiles.includes(attachment)) ||
          !isLiveHostileAttachment(attachment) ||
          !Number.isFinite(bullet.damage) ||
          bullet.damage <= 0 ||
          (zoneProjectile
            ? (!zonePulseReady || !canHitAttachmentOnZonePulse(bullet, attachment))
            : !canHitTargetAgain(bullet, attachment)) ||
          !playerProjectileIntersectsAttachment(bullet, attachment)
        ) {
          continue;
        }

        attachmentHit = true;
        if (zoneProjectile) recordAttachmentZonePulseHit(bullet, attachment);
        else recordProjectileHit(bullet, attachment);
        const damage = bullet.damage;
        const previousHealth = attachment.remainingHealth;
        const remainingHealth = previousHealth - damage;
        const zeroTolerance = Number.EPSILON * Math.max(Math.abs(previousHealth), Math.abs(damage)) * 8;
        attachment.remainingHealth = remainingHealth <= zeroTolerance ? 0 : remainingHealth;
        if (!zoneProjectile) bullet.pierceLeft -= 1;
        const destroyed = attachment.remainingHealth === 0;
        if (destroyed) {
          attachment.removed = true;
          attachment.expired = true;
          attachment.expiredReason = 'attachment-destroyed';
          attachment.collides = false;
          attachment.collisionShapes = [];
        }
        if (!zoneProjectile && bullet.pierceLeft <= 0 && !bullet.deferRemovalOnDeplete) {
          const index = projectiles.indexOf(bullet);
          if (index >= 0) projectiles.splice(index, 1);
        }

        let callbackThrew = false;
        let callbackError;
        try {
          onHostileAttachmentDamaged?.(attachment, damage, bullet);
        } catch (error) {
          callbackThrew = true;
          callbackError = error;
        }
        if (zoneProjectile && !isActivePlayerProjectile(projectiles, bullet)) {
          zoneProjectileInactive = true;
        }
        if (destroyed) {
          try {
            onHostileAttachmentDestroyed?.(attachment, bullet);
          } catch (error) {
            if (!callbackThrew) callbackError = error;
            callbackThrew = true;
          }
        }
        if (zoneProjectile && !isActivePlayerProjectile(projectiles, bullet)) {
          zoneProjectileInactive = true;
        }
        if (callbackThrew) throw callbackError;
        if (zoneProjectileInactive) break;
        if (!zoneProjectile) break;
      }

      if (!zoneProjectile && attachmentHit && (bullet.pierceLeft <= 0 || !projectiles.includes(bullet))) {
        continue;
      }

      if (zoneProjectile) {
        if (zoneProjectileInactive || !isActivePlayerProjectile(projectiles, bullet)) {
          continue;
        }
        bossDefeated = applyZoneDamage({
          projectile: bullet,
          enemies,
          boss,
          bossDefeated,
          onEnemyDefeated,
          onBossDefeated,
          onDamageText,
          onImpactEffect
        });
        continue;
      }

      let hit = false;

      for (let e = enemies.length - 1; e >= 0; e -= 1) {
        const enemy = enemies[e];
        if (bullet.targetOnly && bullet.targetOnly !== enemy) continue;
        if (!canHitTargetAgain(bullet, enemy)) continue;
        if (!projectileIntersectsTarget(bullet, enemy)) continue;

        hit = true;
        recordProjectileHit(bullet, enemy);
        const damage = getProjectileDamageAgainstEnemy(enemy, getDirectProjectileDamage(bullet, enemy, true));
        enemy.health -= damage;
        bullet.pierceLeft -= 1;
        onDamageText?.(enemy, damage, bullet);
        onWeaponHit?.({ projectile: bullet, target: enemy, damage });
        onImpactEffect?.({
          kind: 'weapon_hit',
          target: enemy,
          projectile: bullet,
          damage
        });
        applyDirectProjectileEffects(enemy, bullet, onImpactEffect);
        applyChainDamage({
          projectile: bullet,
          source: enemy,
          enemies,
          excludedEnemy: enemy,
          onEnemyDefeated,
          onDamageText,
          onImpactEffect
        });
        applyPullEffect({
          projectile: bullet,
          source: enemy,
          enemies,
          excludedEnemy: enemy,
          onImpactEffect
        });

        if ((bullet.blastRadius ?? 0) > 0) {
          bossDefeated = applyBlastDamage({
            projectile: bullet,
            source: enemy,
            enemies,
            boss,
            excludedEnemy: enemy,
            bossDefeated,
            onEnemyDefeated,
            onBossDefeated,
            onDamageText,
            onImpactEffect
          });
        }

        if (enemy.health <= 0) {
          removeDefeatedEnemy(enemy, enemies, onEnemyDefeated, bullet);
        }
        if (!bullet.hitAllTargets) break;
      }

      if (isDefeatedBoss(boss)) bossDefeated = true;
      if (
        (!hit || bullet.hitAllTargets) &&
        !bossDefeated &&
        isLiveBoss(boss) &&
        (!bullet.targetOnly || bullet.targetOnly === boss) &&
        canHitTargetAgain(bullet, boss) &&
        projectileIntersectsTarget(bullet, boss)
      ) {
        hit = true;
        recordProjectileHit(bullet, boss);
        const damage = getProjectileDamageAgainstEnemy(boss, getDirectProjectileDamage(bullet, boss));
        boss.health -= damage;
        bullet.pierceLeft -= 1;
        onDamageText?.(boss, damage, bullet);
        onWeaponHit?.({ projectile: bullet, target: boss, damage });
        onImpactEffect?.({
          kind: 'weapon_hit',
          target: boss,
          projectile: bullet,
          damage
        });
        applyDirectProjectileEffects(boss, bullet, onImpactEffect);
        applyChainDamage({
          projectile: bullet,
          source: boss,
          enemies,
          excludedEnemy: null,
          onEnemyDefeated,
          onDamageText,
          onImpactEffect
        });
        applyPullEffect({
          projectile: bullet,
          source: boss,
          enemies,
          excludedEnemy: null,
          onImpactEffect
        });
        if ((bullet.blastRadius ?? 0) > 0) {
          bossDefeated = applyBlastDamage({
            projectile: bullet,
            source: boss,
            enemies,
            boss,
            excludedEnemy: null,
            bossDefeated,
            onEnemyDefeated,
            onBossDefeated,
            onDamageText,
            onImpactEffect
          });
        }
        if (isDefeatedBoss(boss)) {
          bossDefeated = true;
          onBossDefeated?.(boss);
        }
      }

      if (hit && bullet.pierceLeft <= 0 && !bullet.deferRemovalOnDeplete) {
        const index = projectiles.indexOf(bullet);
        if (index >= 0) projectiles.splice(index, 1);
      }
    }

    return { bossDefeated };
  } finally {
    for (const bullet of projectileBatch) resolvingPlayerProjectiles.delete(bullet);
  }
}

export function resolveProjectileParries({
  playerProjectiles = [],
  enemyProjectiles = [],
  onParry,
  onHostileRemoved
} = {}) {
  let parriedCount = 0;
  let empoweredBlades = 0;

  for (const blade of playerProjectiles) {
    if (!blade.parriesProjectiles || blade.collides === false) {
      continue;
    }

    let bladeParries = 0;
    const hostileSnapshot = enemyProjectiles.slice().reverse();
    for (const hostileProjectile of hostileSnapshot) {
      if (!hostileProjectile || hostileProjectile.removed || hostileProjectile.collides === false) {
        continue;
      }
      if (hostileProjectile.hostileAttack) {
        if (hostileProjectile.counterKind !== 'parry' || hostileProjectile.parryable !== true) {
          continue;
        }
      } else if (hostileProjectile.parryable === false) {
        continue;
      }
      if (!projectileIntersectsTarget(blade, hostileProjectile)) {
        continue;
      }

      const index = enemyProjectiles.indexOf(hostileProjectile);
      if (index < 0 || hostileProjectile.removed) continue;
      if (hostileProjectile.hostileAttack) hostileProjectile.removed = true;
      enemyProjectiles.splice(index, 1);
      bladeParries += 1;
      parriedCount += 1;
      if (hostileProjectile.hostileAttack) {
        onHostileRemoved?.(hostileProjectile, 'parried');
      }
      onParry?.({ blade, hostileProjectile });
    }

    if (bladeParries <= 0 || blade.parryDamageCap === 0) {
      continue;
    }

    blade.parryBaseDamage ??= blade.damage;
    blade.parriedProjectileCount = (blade.parriedProjectileCount ?? 0) + bladeParries;
    const damageBonus = Math.min(
      blade.parryDamageCap ?? 0.75,
      blade.parriedProjectileCount * (blade.parryDamageBonus ?? 0.25)
    );
    blade.damage = Math.ceil(blade.parryBaseDamage * (1 + damageBonus));
    empoweredBlades += 1;
  }

  return { parriedCount, empoweredBlades };
}

export function getProjectileDamageAgainstEnemy(enemy, damage) {
  const cursedDamage = (enemy.curseMs ?? 0) > 0
    ? Math.ceil(damage * (enemy.damageTakenMultiplier ?? 1))
    : damage;

  if (!enemy.shieldActive) {
    return cursedDamage;
  }

  const reduction = clamp(enemy.shieldDamageReduction ?? 0.55, 0, 0.85);
  return Math.max(1, Math.ceil(cursedDamage * (1 - reduction)));
}

function getDirectProjectileDamage(projectile, target, allowExecute = false) {
  if (allowExecute && (target.maxHealth ?? 0) > 0
    && target.health / target.maxHealth <= (projectile.executeThreshold ?? 0)) {
    return target.health;
  }
  if (!projectile.farDamageMultiplier) return projectile.damage;
  const center = getCenter(target);
  const distance = Math.hypot(center.x - (projectile.shotOriginX ?? center.x), center.y - (projectile.shotOriginY ?? center.y));
  const start = projectile.farDamageStart ?? 260;
  const ratio = clamp((distance - start) / start, 0, 1);
  return projectile.damage * (1 + (projectile.farDamageMultiplier - 1) * ratio);
}

export function projectileIntersectsTarget(projectile, target) {
  if (projectile.shape === 'arc') {
    const center = getCenter(target);
    const dx = center.x - projectile.centerX;
    const dy = center.y - projectile.centerY;
    const targetRadius = Math.max(target.width ?? 0, target.height ?? 0) / 2;
    const radialHit = Math.hypot(dx, dy) <= projectile.arcRadius + targetRadius;
    const delta = normalizeAngle(Math.atan2(dy, dx) - projectile.angle);
    return radialHit && Math.abs(delta) <= projectile.arcWidth / 2;
  }

  if (projectile.shape === 'line') {
    const center = getCenter(target);
    const targetRadius = Math.max(target.width ?? 0, target.height ?? 0) / 2;
    return distanceToSegment(
      center.x,
      center.y,
      projectile.startX,
      projectile.startY,
      projectile.endX,
      projectile.endY
    ) <= projectile.lineWidth / 2 + targetRadius;
  }

  if ((projectile.zoneRadius ?? 0) > 0) {
    return getCenterDistance(projectile, target) <= projectile.zoneRadius;
  }

  if (rectsIntersect(projectile, target)) return true;
  if (!projectile.sweep || projectile.prevX == null) return false;
  // A 4px knife can travel 40px in a single frame. Test the segment against
  // the expanded target on both axes and the segment normal. Use twice the
  // centre distances, with strict edges just like rectsIntersect.
  const dx = projectile.x - projectile.prevX, dy = projectile.y - projectile.prevY;
  const x = projectile.x + projectile.prevX + projectile.width - 2 * target.x - target.width;
  const y = projectile.y + projectile.prevY + projectile.height - 2 * target.y - target.height;
  const w = projectile.width + target.width, h = projectile.height + target.height;
  return Math.abs(x) < w + Math.abs(dx) && Math.abs(y) < h + Math.abs(dy)
    && Math.abs(x * dy - y * dx) < w * Math.abs(dy) + h * Math.abs(dx);
}

function playerProjectileIntersectsAttachment(projectile, attachment) {
  if ((projectile.zoneRadius ?? 0) > 0) {
    return getCenterDistance(projectile, attachment) <= projectile.zoneRadius;
  }
  if (projectile.shape === 'line' || projectile.shape === 'arc') {
    return projectileIntersectsTarget(projectile, attachment);
  }
  return hostileAttackIntersectsRect(attachment, projectile);
}

function attachmentZonePulseNumber(projectile) {
  return (projectile.zonePulseCount ?? 0) + 1;
}

function canHitAttachmentOnZonePulse(projectile, attachment) {
  const ledger = projectile.zoneAttachmentHitLedger;
  return !(ledger instanceof Map) || ledger.get(attachment) !== attachmentZonePulseNumber(projectile);
}

function recordAttachmentZonePulseHit(projectile, attachment) {
  if (!(projectile.zoneAttachmentHitLedger instanceof Map)) {
    projectile.zoneAttachmentHitLedger = new Map();
  }
  projectile.zoneAttachmentHitLedger.set(attachment, attachmentZonePulseNumber(projectile));
}

function isLiveHostileAttachment(attachment) {
  return Boolean(attachment?.hostileAttack)
    && attachment.primitive === 'attachment'
    && !attachment.removed
    && !attachment.expired
    && Number.isFinite(attachment.remainingHealth)
    && attachment.remainingHealth > 0;
}

function isActivePlayerProjectile(projectiles, projectile) {
  return projectiles.includes(projectile) && projectile.collides !== false;
}

function isValidBoss(boss) {
  return Boolean(boss) && Number.isFinite(boss.health);
}

function isLiveBoss(boss) {
  return isValidBoss(boss) && boss.health > 0;
}

function isDefeatedBoss(boss) {
  return isValidBoss(boss) && boss.health <= 0;
}

function normalizeAngle(value) {
  return Math.atan2(Math.sin(value), Math.cos(value));
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy || 1;
  const ratio = clamp(((px - x1) * dx + (py - y1) * dy) / lengthSquared, 0, 1);
  return Math.hypot(px - (x1 + dx * ratio), py - (y1 + dy * ratio));
}

function canHitTargetAgain(projectile, target) {
  if (!Number.isFinite(projectile.hitIntervalMs) && projectile.hitIntervalMs !== Infinity) {
    return true;
  }
  projectile.hitTimes ??= new Map();
  const lastHitAt = projectile.hitTimes.get(target);
  if (lastHitAt === undefined) {
    return true;
  }
  return (projectile.ageMs ?? 0) - lastHitAt >= projectile.hitIntervalMs;
}

function recordProjectileHit(projectile, target) {
  if (!Number.isFinite(projectile.hitIntervalMs) && projectile.hitIntervalMs !== Infinity) {
    return;
  }
  projectile.hitTimes ??= new Map();
  projectile.hitTimes.set(target, projectile.ageMs ?? 0);
}

function applyDirectProjectileEffects(target, projectile, onImpactEffect) {
  if ((projectile.slowMs ?? 0) > 0) {
    target.slowMs = Math.max(target.slowMs ?? 0, projectile.slowMs);
    target.slowMultiplier = Math.min(target.slowMultiplier ?? 1, projectile.slowMultiplier ?? 1);
    onImpactEffect?.({ kind: 'slow', target, projectile });
  }

  if ((projectile.dotMs ?? 0) > 0 || (projectile.curseMs ?? 0) > 0) {
    target.dotMs = Math.max(target.dotMs ?? 0, projectile.dotMs ?? 0);
    target.dotDps = Math.max(target.dotDps ?? 0, projectile.dotDps ?? 0);
    target.curseMs = Math.max(target.curseMs ?? 0, projectile.curseMs ?? 0);
    target.damageTakenMultiplier = Math.max(target.damageTakenMultiplier ?? 1, projectile.damageTakenMultiplier ?? 1);
    target.curseSourceWeaponId = projectile.weaponId;
    target.toxicDripCooldownMs ??= 0;
    onImpactEffect?.({ kind: 'curse', target, projectile });
  }
}

function applyChainDamage({ projectile, source, enemies, excludedEnemy, onEnemyDefeated, onDamageText, onImpactEffect }) {
  let jumps = projectile.chainJumps ?? 0;
  const radius = projectile.chainRadius ?? 0;
  if (jumps <= 0 || radius <= 0) {
    return;
  }

  const hit = new Set([excludedEnemy]);
  let chainSource = source;
  let visibleJumps = 0;
  let chained = false;
  while (jumps > 0) {
    const target = findNearestChainTarget(chainSource, enemies, hit, radius);
    if (!target) {
      break;
    }

    hit.add(target);
    chained = true;
    const damage = getProjectileDamageAgainstEnemy(target, Math.max(1, Math.ceil(projectile.damage * 0.65)));
    target.health -= damage;
    onDamageText?.(target, damage);
    if (visibleJumps < 5) {
      const sourceCenter = getCenter(chainSource);
      const targetCenter = getCenter(target);
      onImpactEffect?.({
        kind: 'chain',
        source: chainSource,
        target,
        projectile,
        sourceX: sourceCenter.x,
        sourceY: sourceCenter.y,
        targetX: targetCenter.x,
        targetY: targetCenter.y
      });
      visibleJumps += 1;
    }
    applyDirectProjectileEffects(target, projectile, onImpactEffect);
    if (target.health <= 0) {
      onEnemyDefeated?.(target, projectile);
      const index = enemies.indexOf(target);
      if (index >= 0) {
        enemies.splice(index, 1, ...createSplitChildren(target));
      }
    }
    chainSource = target;
    jumps -= 1;
  }

  if (chained && projectile.fullCharge && projectile.isFinalReleaseProjectile) {
    const center = getCenter(chainSource);
    onImpactEffect?.({
      kind: 'lightning_mark',
      source: chainSource,
      target: chainSource,
      projectile,
      sourceX: center.x,
      sourceY: center.y,
      targetX: center.x,
      targetY: center.y
    });
  }
}

function applyPullEffect({ projectile, source, enemies, excludedEnemy, onImpactEffect }) {
  const radius = projectile.pullRadius ?? 0;
  const strength = projectile.pullStrength ?? 0;
  if (radius <= 0 || strength <= 0) {
    return;
  }

  const sourceCenter = getCenter(source);
  for (const enemy of enemies) {
    if (enemy === excludedEnemy || getCenterDistance(source, enemy) > radius) {
      continue;
    }

    const enemyCenter = getCenter(enemy);
    const pull = normalize({
      x: sourceCenter.x - enemyCenter.x,
      y: sourceCenter.y - enemyCenter.y
    });
    enemy.x += pull.x * strength;
    enemy.y += pull.y * strength;
    onImpactEffect?.({ kind: 'pull', source, target: enemy, projectile });
  }
}

function applyBlastDamage({
  projectile,
  source,
  enemies,
  boss,
  excludedEnemy,
  bossDefeated,
  onEnemyDefeated,
  onBossDefeated,
  onDamageText,
  onImpactEffect
}) {
  const radius = projectile.blastRadius ?? 0;
  if (radius <= 0) {
    return bossDefeated;
  }

  const splashDamage = Math.max(1, Math.ceil(projectile.damage * 0.58));
  for (let i = enemies.length - 1; i >= 0; i -= 1) {
    const enemy = enemies[i];
    if (enemy === excludedEnemy || getCenterDistance(source, enemy) > radius) {
      continue;
    }

    const damage = getProjectileDamageAgainstEnemy(enemy, splashDamage);
    enemy.health -= damage;
    onDamageText?.(enemy, damage);
    onImpactEffect?.({ kind: 'blast', source, target: enemy, projectile });
    if (enemy.health <= 0) {
      onEnemyDefeated?.(enemy, projectile);
      enemies.splice(i, 1, ...createSplitChildren(enemy));
    }
  }

  if (isDefeatedBoss(boss)) bossDefeated = true;
  if (isLiveBoss(boss) && boss !== source && !bossDefeated && getCenterDistance(source, boss) <= radius) {
    const damage = getProjectileDamageAgainstEnemy(boss, splashDamage);
    boss.health -= damage;
    onDamageText?.(boss, damage);
    if (isDefeatedBoss(boss)) {
      bossDefeated = true;
      onBossDefeated?.(boss);
    }
  }

  return bossDefeated;
}

function applyZoneDamage({
  projectile,
  enemies,
  boss,
  bossDefeated,
  onEnemyDefeated,
  onBossDefeated,
  onDamageText,
  onImpactEffect
}) {
  if (!canApplyZonePulse(projectile)) {
    return bossDefeated;
  }

  const radius = projectile.zoneRadius ?? 0;
  const ageMs = projectile.ageMs ?? 0;

  projectile.lastZonePulseAt = ageMs;
  projectile.zonePulseCount = (projectile.zonePulseCount ?? 0) + 1;
  projectile.zoneNodeIndex = (projectile.zonePulseCount - 1) % 4;

  applyPullEffect({
    projectile,
    source: projectile,
    enemies,
    excludedEnemy: null,
    onImpactEffect
  });

  for (let i = enemies.length - 1; i >= 0; i -= 1) {
    const enemy = enemies[i];
    if (getCenterDistance(projectile, enemy) > radius) {
      continue;
    }

    const damage = getProjectileDamageAgainstEnemy(enemy, projectile.damage);
    enemy.health -= damage;
    onDamageText?.(enemy, damage);
    onImpactEffect?.({ kind: 'zone', source: projectile, target: enemy, projectile });
    applyDirectProjectileEffects(enemy, projectile, onImpactEffect);
    if (enemy.health <= 0) {
      onEnemyDefeated?.(enemy, projectile);
      enemies.splice(i, 1, ...createSplitChildren(enemy));
    }
  }

  if (isDefeatedBoss(boss)) bossDefeated = true;
  if (isLiveBoss(boss) && !bossDefeated && getCenterDistance(projectile, boss) <= radius) {
    const damage = getProjectileDamageAgainstEnemy(boss, projectile.damage);
    boss.health -= damage;
    onDamageText?.(boss, damage);
    onImpactEffect?.({ kind: 'zone', source: projectile, target: boss, projectile });
    applyDirectProjectileEffects(boss, projectile, onImpactEffect);
    if (isDefeatedBoss(boss)) {
      bossDefeated = true;
      onBossDefeated?.(boss);
    }
  }

  return bossDefeated;
}

function canApplyZonePulse(projectile) {
  const radius = projectile.zoneRadius ?? 0;
  const ageMs = projectile.ageMs ?? 0;
  return radius > 0
    && ageMs >= (projectile.activationDelayMs ?? 0)
    && (projectile.zonePulseCount ?? 0) < (projectile.zonePulseLimit ?? Infinity)
    && ageMs - (projectile.lastZonePulseAt ?? -Infinity) >= (projectile.zoneTickMs ?? 360);
}

function removeDefeatedEnemy(enemy, enemies, onEnemyDefeated, projectile) {
  if (enemy.health > 0) {
    return;
  }

  const index = enemies.indexOf(enemy);
  if (index < 0) {
    return;
  }

  onEnemyDefeated?.(enemy, projectile);
  enemies.splice(index, 1, ...createSplitChildren(enemy));
}

export function createSplitChildren(enemy) {
  const count = enemy.splitChildren ?? 0;
  const generation = enemy.splitGeneration ?? 0;
  if (count <= 0 || generation >= 1) {
    return [];
  }

  const childSize = Math.max(12, Math.round(enemy.width * 0.62));
  const childHealth = Math.max(6, Math.round((enemy.maxHealth ?? enemy.health) * 0.24));
  const spread = Math.max(14, enemy.width * 0.8);

  return Array.from({ length: count }, (_, index) => {
    const side = index % 2 === 0 ? -1 : 1;
    const x = clamp(enemy.x + side * spread, -40, WORLD.width + 280);
    const y = clamp(enemy.y + (index - (count - 1) / 2) * 18, 36, WORLD.height - childSize - 36);
    const facingX = enemy.facingX ?? enemy.visual?.facingX ?? -1;
    return {
      ...enemy,
      id: `${enemy.id ?? enemy.type}-split-${index}`,
      attackState: null,
      attackTelegraphs: [],
      attackSignals: {},
      name: `${enemy.name ?? '分裂者'}·分裂体`,
      rank: 'basic',
      x,
      y,
      width: childSize,
      height: childSize,
      health: childHealth,
      maxHealth: childHealth,
      speed: enemy.speed * 1.28,
      damage: Math.max(4, Math.round(enemy.damage * 0.62)),
      color: enemy.familySecondary ?? '#66faff',
      splitChildren: 0,
      splitGeneration: generation + 1,
      visualScale: 0.62,
      shieldActive: false,
      shieldDamageReduction: 0,
      fireCooldownMs: 1400 + index * 160,
      specialCooldownMs: 2200,
      familyCooldownMs: 2400 + index * 180,
      familyAbilityEnabled: false,
      familyTelegraphs: [],
      familyMemory: [],
      phase: enemy.phase + index * 0.7,
      facingX,
      visual: createHostileVisual(x, y, facingX)
    };
  });
}

export function resolveIncomingDamage(options) {
  const {
    player,
    progression,
    enemies,
    enemyProjectiles,
    boss,
    movementDistance = 0,
    nowMs = 0,
    onDamage,
    onShielded,
    onPerfectDodge,
    onContactAttack,
    onHostileRemoved
  } = options;

  let dead = false;
  let perfectDodges = 0;
  const currentNowMs = Number.isFinite(nowMs) ? Math.max(0, nowMs) : 0;

  for (const projectile of enemyProjectiles.slice().reverse()) {
    if (!projectile || enemyProjectiles.indexOf(projectile) < 0) continue;
    const hostileAttack = projectile.hostileAttack === true;
    const remainingHits = projectile.remainingHits ?? 1;
    if (hostileAttack && (!Number.isFinite(remainingHits) || remainingHits <= 0)) {
      projectile.damageExhausted = true;
      projectile.collides = false;
      continue;
    }
    if (hostileAttack && (
      projectile.removed
      || projectile.expired
      || projectile.collides === false
      || projectile.damageExhausted
      || (projectile.consumeOnHit === false
        && currentNowMs < (Number.isFinite(projectile.nextPlayerHitMs) ? projectile.nextPlayerHitMs : 0))
    )) {
      continue;
    }

    const intersects = hostileAttack
      ? hostileAttackIntersectsRect(projectile, player)
      : rectsIntersect(player, projectile);
    if (!intersects) {
      if (isPerfectDodge({ player, projectile, movementDistance })) {
        projectile.perfectDodged = true;
        perfectDodges += 1;
        player.counterWindowMs = Math.max(player.counterWindowMs ?? 0, 900);
        onPerfectDodge?.({ player, projectile, counterWindowMs: player.counterWindowMs });
      }
      continue;
    }

    const outcome = applyPlayerDamage({ player, progression, amount: projectile.damage });
    notifyDamageOutcome(outcome, { player, onDamage, onShielded, source: { kind: 'projectile', entity: projectile } });
    dead ||= outcome.result === 'dead';
    if (outcome.result === 'ignored') {
      if (!hostileAttack) {
        const index = enemyProjectiles.indexOf(projectile);
        if (index >= 0) enemyProjectiles.splice(index, 1);
      }
      continue;
    }

    if (hostileAttack) {
      projectile.remainingHits = Math.max(0, remainingHits - 1);
      const hitCooldownMs = Number.isFinite(projectile.hitCooldownMs)
        ? Math.max(0, projectile.hitCooldownMs)
        : 0;
      projectile.nextPlayerHitMs = currentNowMs + hitCooldownMs;
    }
    if (!hostileAttack || projectile.consumeOnHit !== false) {
      const index = enemyProjectiles.indexOf(projectile);
      if (hostileAttack) projectile.removed = true;
      if (index >= 0) enemyProjectiles.splice(index, 1);
      if (hostileAttack) onHostileRemoved?.(projectile, 'hit');
    } else if (hostileAttack && projectile.remainingHits === 0) {
      projectile.damageExhausted = true;
      projectile.collides = false;
    }
  }

  for (const enemy of enemies) {
    if (rectsIntersect(player, enemy)) {
      const outcome = applyPlayerDamage({ player, progression, amount: enemy.damage });
      notifyDamageOutcome(outcome, { player, onDamage, onShielded, source: { kind: 'enemy', entity: enemy } });
      if (outcome.result !== 'ignored') onContactAttack?.({ source: enemy, target: player, outcome });
      dead ||= outcome.result === 'dead';
      pushPlayerAway(player, enemy);
    }
  }

  if (boss && rectsIntersect(player, boss)) {
    const outcome = applyPlayerDamage({ player, progression, amount: boss.damage });
    notifyDamageOutcome(outcome, { player, onDamage, onShielded, source: { kind: 'boss', entity: boss } });
    if (outcome.result !== 'ignored') onContactAttack?.({ source: boss, target: player, outcome });
    dead ||= outcome.result === 'dead';
  }

  return { dead, perfectDodges };
}

function isPerfectDodge({ player, projectile, movementDistance }) {
  if (projectile.perfectDodged || movementDistance < 8 || player.invulnerableMs > 0) {
    return false;
  }

  const graceBox = {
    x: player.x - 18,
    y: player.y - 18,
    width: player.width + 36,
    height: player.height + 36
  };

  return rectsIntersect(graceBox, projectile);
}

function notifyDamageOutcome(outcome, { player, onDamage, onShielded, source }) {
  if (outcome.result === 'shielded') {
    onShielded?.(player, outcome);
  } else if (outcome.result === 'damaged' || outcome.result === 'dead' || (outcome.result === 'protected' && outcome.feedback)) {
    onDamage?.(player, outcome, source);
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

function getCenterDistance(a, b) {
  const aCenter = getCenter(a);
  const bCenter = getCenter(b);
  return Math.hypot(aCenter.x - bCenter.x, aCenter.y - bCenter.y);
}

function getCenter(entity) {
  return {
    x: entity.x + (entity.width ?? 0) / 2,
    y: entity.y + (entity.height ?? 0) / 2
  };
}

function findNearestChainTarget(source, enemies, excluded, radius) {
  return enemies
    .filter((enemy) => !excluded.has(enemy) && getCenterDistance(source, enemy) <= radius)
    .sort((a, b) => getCenterDistance(source, a) - getCenterDistance(source, b))[0] ?? null;
}
