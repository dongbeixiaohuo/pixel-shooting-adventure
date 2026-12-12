export const SIGNATURE_WEAPON_IDS = Object.freeze({
  recall: 'basic_knife',
  spear: 'prism_beam',
  singularity: 'singularity_lotus'
});

export function requestBladeRecall(projectiles) {
  let count = 0;
  for (const projectile of projectiles) {
    if (projectile.weaponId !== SIGNATURE_WEAPON_IDS.recall || projectile.removed || projectile.spark
      || projectile.recalling || (projectile.ageMs ?? 0) < 90) continue;
    projectile.recalling = true;
    projectile.returnPhase = 'inbound';
    projectile.damage = (projectile.damage ?? 1) * 1.5;
    projectile.pierceLeft = Math.max(projectile.pierceLeft ?? 1, 3);
    projectile.lifeMs = Math.max(projectile.lifeMs ?? 0, 1400);
    projectile.hitTimes?.clear?.();
    count += 1;
  }
  return count;
}

export function guideRecalledBlades(projectiles, player) {
  const targetX = player.x + player.width / 2;
  const targetY = player.y + player.height / 2;
  for (const projectile of projectiles) {
    if (!projectile.recalling || projectile.removed) continue;
    const x = projectile.x + projectile.width / 2;
    const y = projectile.y + projectile.height / 2;
    const dx = targetX - x, dy = targetY - y;
    const distance = Math.hypot(dx, dy);
    if (distance <= Math.max(player.width, player.height) / 2 + 6) {
      projectile.removed = true;
      continue;
    }
    const speed = Math.max(520, Math.hypot(projectile.vx ?? 0, projectile.vy ?? 0));
    projectile.vx = dx / distance * speed;
    projectile.vy = dy / distance * speed;
  }
}

const ABSORBABLE_PRIMITIVES = new Set(['aimed', 'spread', 'radial', 'curve', 'return', 'split', 'homing']);

export function absorbIntoSingularities(projectiles, hostileProjectiles) {
  const absorbed = [];
  for (const projectile of projectiles) {
    if (projectile.weaponId !== SIGNATURE_WEAPON_IDS.singularity
      || projectile.persistentType !== 'singularity' || projectile.removed
      || (projectile.ageMs ?? 0) < (projectile.activationDelayMs ?? 0)
      || (projectile.storedShots ?? 0) >= 12) continue;
    const x = projectile.x + projectile.width / 2;
    const y = projectile.y + projectile.height / 2;
    const radius = projectile.absorbRadius ?? projectile.zoneRadius ?? 76;
    for (const hostile of hostileProjectiles) {
      if (hostile.removed || hostile.expired || (projectile.storedShots ?? 0) >= 12
        || (hostile.hostileAttack && !ABSORBABLE_PRIMITIVES.has(hostile.primitive))) continue;
      const hx = hostile.x + (hostile.width ?? 0) / 2;
      const hy = hostile.y + (hostile.height ?? 0) / 2;
      if (Math.hypot(hx - x, hy - y) > radius) continue;
      hostile.removed = true;
      projectile.storedShots = (projectile.storedShots ?? 0) + 1;
      const terminal = projectile.terminalEvent;
      if (terminal) {
        terminal.damage = (terminal.damage ?? 0) * 1.04 + 0.5;
        terminal.radius = (terminal.radius ?? radius) + 4;
      } else {
        projectile.blastRadius = (projectile.blastRadius ?? 0) + 4;
        projectile.damage = (projectile.damage ?? 1) * 1.04;
      }
      absorbed.push(hostile);
    }
  }
  return absorbed;
}

export function recordSpearTrack(tracks = [], track) {
  return [...tracks, track].slice(-3);
}
