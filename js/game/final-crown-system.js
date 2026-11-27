export const CROWN = Object.freeze({ id: 'final_crown', cooldownMs: 650, starLifeMs: 1800,
  starDamage: 300, cannonDamage: 6000, chargeMs: 120, cannonMs: 160, maxStars: 24, maxShards: 96 });
const center = entity => ({ x: entity.x + entity.width / 2, y: entity.y + entity.height / 2 });
const live = entity => entity && entity.health > 0 && !entity.removed;
const direction = (from, to) => {
  const dx = to.x - from.x, dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
};
function nearest(origin, targets) {
  let result = null, best = Infinity;
  for (const target of targets) {
    if (!live(target)) continue;
    const point = center(target), d = Math.hypot(point.x - origin.x, point.y - origin.y);
    if (d < best) { best = d; result = target; }
  }
  return result;
}

export function crownWingPose(player, index, time = 0, convergence = 0) {
  const origin = center(player), side = player.facingX < 0 ? -1 : 1;
  const angle = (110 + index * 28) * Math.PI / 180;
  const idle = { x: origin.x + Math.cos(angle) * 42 * side,
    y: origin.y + Math.sin(angle) * 42 - 12 + Math.sin(time / 260 + index) * 2 };
  return { x: idle.x + (origin.x + side * 26 - idle.x) * convergence,
    y: idle.y + (origin.y + (index - 2.5) * 5 - idle.y) * convergence };
}

export class FinalCrownSystem {
  constructor() { this.clockMs = 0; this.lastFireAt = -650; this.ordinal = 0; this.pending = []; this.shards = []; this.charge = null; }
  fire({ player, targets, projectiles, supplyChoice = false }) {
    if (this.clockMs - this.lastFireAt < CROWN.cooldownMs || this.pending.length) return false;
    const cannon = (this.ordinal + 1) % 4 === 0;
    const count = projectiles.filter(p => p.crown && !p.beam).length;
    if ((!cannon && count + 6 > CROWN.maxStars) || (cannon && projectiles.some(p => p.crown && p.beam))) return false;
    this.lastFireAt = this.clockMs;
    this.ordinal++;
    const origin = center(player), mainTarget = nearest(origin, targets);
    const aim = mainTarget ? center(mainTarget) : { x: origin.x + (player.facingX < 0 ? -1 : 1) * 800, y: origin.y };
    const heading = direction(origin, aim);
    this.aim = heading;
    if (cannon) {
      this.charge = { startedAt: this.clockMs, heading };
      this.pending.push({ at: this.clockMs + CROWN.chargeMs, cannon: true, heading, supplyChoice });
    } else {
      const choices = targets.filter(live);
      for (let wing = 0; wing < 6; wing++) this.pending.push({ at: this.clockMs + wing * 30,
        wing, target: choices.length ? choices[wing % choices.length] : null, heading, supplyChoice });
    }
    return true;
  }
  update(deltaMs, { player, targets, projectiles, onCue }) {
    this.clockMs += deltaMs;
    for (const projectile of projectiles) if (projectile.crown) this.advanceProjectile(projectile, deltaMs, targets);
    for (let i = projectiles.length - 1; i >= 0; i--) {
      if (projectiles[i].crown && projectiles[i].lifeMs <= 0) projectiles.splice(i, 1);
    }
    while (this.pending.length && this.pending[0].at <= this.clockMs) {
      const event = this.pending.shift();
      const origin = event.cannon ? center(player) : crownWingPose(player, event.wing, this.clockMs);
      const target = live(event.target) && targets.includes(event.target) ? event.target : nearest(origin, targets);
      const heading = event.cannon ? event.heading : target ? direction(origin, center(target)) : event.heading;
      const projectile = { crown: true, supplyChoice: event.supplyChoice, owner: 'player', weaponId: CROWN.id, damage: event.cannon ? CROWN.cannonDamage : CROWN.starDamage,
        x: origin.x - 5, y: origin.y - 5, width: 10, height: 10, vx: heading.x * 540, vy: heading.y * 540,
        ageMs: 0, lifeMs: event.cannon ? CROWN.cannonMs : CROWN.starLifeMs,
        maxLifeMs: event.cannon ? CROWN.cannonMs : CROWN.starLifeMs,
        pierceLeft: event.cannon ? 10000 : 1, hitIntervalMs: Infinity, hitTimes: new Map(),
        color: '#a0f8ff', trail: [], trackingTarget: target, angle: Math.atan2(heading.y, heading.x) };
      if (event.cannon) {
        Object.assign(projectile, { beam: true, shape: 'line', hitAllTargets: true, vx: 0, vy: 0,
          startX: origin.x, startY: origin.y, endX: origin.x + heading.x * 1000, endY: origin.y + heading.y * 1000, lineWidth: 12 });
        this.charge = null;
      }
      this.advanceProjectile(projectile, this.clockMs - event.at, targets);
      if (projectile.lifeMs > 0) projectiles.push(projectile);
      onCue?.(event.cannon ? 'cannon' : 'star', event.wing ?? 0);
    }
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const shard = this.shards[i]; shard.lifeMs -= deltaMs;
      if (shard.lifeMs <= 0) this.shards.splice(i, 1);
      else { shard.x += shard.vx * deltaMs / 1000; shard.y += shard.vy * deltaMs / 1000; }
    }
  }
  advanceProjectile(projectile, deltaMs, targets) {
    projectile.ageMs += deltaMs; projectile.lifeMs -= deltaMs;
    if (projectile.beam) return;
    if (!live(projectile.trackingTarget) || !targets.includes(projectile.trackingTarget)) projectile.trackingTarget = nearest(center(projectile), targets);
    if (projectile.trackingTarget) {
      const aim = direction(center(projectile), center(projectile.trackingTarget));
      const blend = 1 - Math.exp(-deltaMs / 65);
      const heading = direction({ x: 0, y: 0 }, { x: projectile.vx * (1 - blend) + aim.x * 540 * blend,
        y: projectile.vy * (1 - blend) + aim.y * 540 * blend });
      projectile.vx = heading.x * 540; projectile.vy = heading.y * 540;
    }
    projectile.x += projectile.vx * deltaMs / 1000; projectile.y += projectile.vy * deltaMs / 1000;
    projectile.angle = Math.atan2(projectile.vy, projectile.vx);
    if (deltaMs > 0) {
      projectile.trail.push(center(projectile));
      if (projectile.trail.length > 6) projectile.trail.shift();
    }
  }
  impact(target, cannon = false) {
    const origin = center(target), count = cannon ? 16 : 8;
    for (let i = 0; i < count && this.shards.length < CROWN.maxShards; i++) {
      const angle = i * Math.PI * 2 / count + this.ordinal;
      const speed = cannon ? 115 : 70;
      this.shards.push({ ...origin, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        angle, lifeMs: 340, maxLifeMs: 340, cannon, burst: i === 0, originX: origin.x, originY: origin.y });
    }
  }
  clear(projectiles = [], { preserveOrdinal = false } = {}) {
    this.pending.length = this.shards.length = 0; this.charge = null;
    for (let i = projectiles.length - 1; i >= 0; i--) if (projectiles[i].crown) projectiles.splice(i, 1);
    if (!preserveOrdinal) { this.ordinal = 0; this.lastFireAt = this.clockMs - CROWN.cooldownMs; }
  }
}
