// Cosmetic feedback only: never displace a collision box or advance combat time.
const STYLES = Object.freeze({
  scatter_fang: { style: 'fang', color: '#ffd28a', radius: 24, kick: 3, intensity: 0, lifeMs: 170 },
  pierce_lance: { style: 'lance', color: '#ffe6a3', radius: 32, kick: 4, intensity: 0, lifeMs: 190 },
  chrono_cannon: { style: 'chrono', color: '#b1f7ff', radius: 42, kick: 5, intensity: 4, lifeMs: 260 }
});

const BLADE_CHIP = { style: 'blade_chip', color: '#ffcf7e', radius: 17, kick: 2, intensity: 0, lifeMs: 155 };
const RIPOSTE = { style: 'riposte', color: '#ffefb1', radius: 28, kick: 5, intensity: 0, lifeMs: 210 };

export function getStrikeStyle(projectile = {}) {
  const base = STYLES[projectile.weaponId];
  if (!base && !projectile.countered) return null;
  return projectile.countered
    ? { ...(base ?? STYLES.pierce_lance), style: 'counter', color: '#fff4ba', intensity: 6, kick: 5, lifeMs: 230 }
    : base;
}

export function impactDirection(projectile = {}) {
  const moving = projectile.vx || projectile.vy;
  const x = moving ? projectile.vx ?? 0 : projectile.direction?.x ?? 1;
  const y = moving ? projectile.vy ?? 0 : projectile.direction?.y ?? 0;
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

export function hitRenderOffset(target, reduced = false) {
  const hit = target.hitReaction;
  if (!hit || reduced) return { x: 0, y: 0 };
  const ratio = Math.max(0, hit.remainingMs / 160);
  return { x: hit.direction.x * hit.kick * ratio, y: hit.direction.y * hit.kick * ratio };
}

export function advanceHitReactions(targets, deltaMs) {
  for (const target of targets) {
    if (target.hitReaction) target.hitReaction.remainingMs = Math.max(0, target.hitReaction.remainingMs - deltaMs);
  }
}

export class CombatFeedback {
  constructor() {
    this.lastHits = new WeakMap();
    this.damageNumbers = new WeakMap();
  }

  impact(effect, effects, nowMs) {
    const { target, projectile = {} } = effect;
    const blade = projectile.weaponId === 'basic_knife' && !projectile.crown;
    const style = blade ? (projectile.countered ? RIPOSTE : BLADE_CHIP) : getStrikeStyle(projectile);
    if (!style || !['weapon_hit', 'blast'].includes(effect.kind)) return null;
    const previous = this.lastHits.get(target);
    if (projectile.attackId && previous?.id === projectile.attackId && nowMs - previous.at < 100) {
      return { ...style, repeated: true };
    }
    this.lastHits.set(target, { id: projectile.attackId, at: nowMs });
    const direction = impactDirection(projectile);
    target.hitReaction = { direction, kick: style.kick, remainingMs: 160 };
    effects?.emit({ ...style, kind: 'combat_strike', weaponId: projectile.weaponId, x: target.x + target.width / 2,
      y: target.y + target.height / 2, direction, timeDomain: 'real', layer: 'combat' });
    return style;
  }

  damageText(particles, target, damage, projectile = {}) {
    const previous = this.damageNumbers.get(target);
    // A short-run volley can hit with the blade and several satellites at once.
    // Space successive totals by at least one line of floater travel.
    if ((projectile.sweep && previous?.floater?.lifeMs > 500)
      || (projectile.weaponId === 'scatter_fang' && projectile.attackId
        && previous?.id === projectile.attackId && previous.floater?.lifeMs > 650)) {
      previous.damage += damage;
      previous.floater.value = `-${Math.max(1, Math.round(previous.damage))}`;
      return;
    }
    const color = projectile.countered ? '#fff4ba' : projectile.weaponId === 'prism_beam' ? '#9cf7ff' : '#fff2a8';
    const floater = particles.text(target.x + target.width / 2, target.y, `-${Math.max(1, Math.round(damage))}`, color);
    this.damageNumbers.set(target, { id: projectile.attackId, damage, floater });
  }
}

export function drawCombatStrike(ctx, effect) {
  const ratio = effect.lifeRatio ?? 1;
  const radius = effect.radius * (0.55 + (1 - ratio) * 0.65);
  ctx.translate(effect.x, effect.y);
  ctx.rotate(Math.atan2(effect.direction?.y ?? 0, effect.direction?.x ?? 1));
  if (effect.style === 'blade_chip' || effect.style === 'riposte' || effect.style === 'split_shell') {
    drawBladeContact(ctx, effect.style, radius, ratio);
    return;
  }
  ctx.strokeStyle = effect.color;
  ctx.fillStyle = effect.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (effect.style === 'fang') {
    // A compact pair of jaws closes around the impact, not a full-screen flash.
    for (const side of [-1, 1]) {
      ctx.moveTo(-radius * 0.55, side * radius);
      ctx.lineTo(radius * 0.2, side * radius * 0.4);
      ctx.lineTo(radius * 0.65, side * radius * 0.8);
    }
  } else if (effect.style === 'lance') {
    ctx.moveTo(-radius, 0); ctx.lineTo(radius, 0);
    ctx.moveTo(-radius * 0.2, -8); ctx.lineTo(radius * 0.6, 0); ctx.lineTo(-radius * 0.2, 8);
  } else if (effect.style === 'chrono') {
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      ctx.moveTo(Math.cos(a) * radius * 0.6, Math.sin(a) * radius * 0.6);
      ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
    }
    ctx.moveTo(radius * 0.6, 0);
    ctx.arc(0, 0, radius * 0.6, 0, Math.PI * 2);
  } else {
    ctx.moveTo(-radius, 0); ctx.lineTo(0, -radius * 0.65);
    ctx.lineTo(radius, 0); ctx.lineTo(0, radius * 0.65); ctx.closePath();
    ctx.moveTo(-radius * 0.5, 0); ctx.lineTo(radius * 0.5, 0);
  }
  ctx.stroke();
  // No repeated flashing: the center simply fades with the event.
  ctx.fillRect(-2, -2, 4, 4);
}

function drawBladeContact(ctx, style, radius, life) {
  // The two halves travel away from the cut; only the cutting edge stays bright.
  const split = style === 'split_shell';
  const strong = style !== 'blade_chip';
  const gap = 2 + (1 - life) * radius * 0.48;
  ctx.lineWidth = strong ? 3 : 2;
  for (const side of [-1, 1]) {
    ctx.fillStyle = split ? '#193c46' : '#79452d';
    ctx.strokeStyle = split ? '#a2e8e5' : '#e5ab66';
    ctx.beginPath();
    ctx.moveTo(1, side * gap);
    ctx.lineTo(radius * 0.45, side * (gap + 2));
    ctx.lineTo(radius * 0.24, side * (gap + (strong ? 8 : 4)));
    ctx.lineTo(-radius * 0.16, side * (gap + 3));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.strokeStyle = '#fff4c9';
  ctx.beginPath();
  ctx.moveTo(-radius * life, 3);
  ctx.lineTo(radius * 0.5, -2);
  ctx.lineTo(radius, -5);
  ctx.stroke();
}

// Quick runs can recall, deflect and dodge several shots in the same frame.
// Keep just the counter window by the player and let instructions take HUD priority.
export function bladeNotice(game, x, y, text, color) {
  if (!game.quickRun?.breaker) game.particles?.text?.(x, y, text, color);
  else if (!game.messagePriorityMs) game.setMessage(text, 800);
}

export function drawCounterReady(ctx, player, quick = false) {
  if (!(player.counterWindowMs > 0)) return;
  const ratio = Math.min(1, player.counterWindowMs / 900);
  const x = player.x + player.width / 2;
  const y = player.y + player.height / 2;
  ctx.save();
  ctx.strokeStyle = '#fff4ba'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
  ctx.stroke();
  const half = quick ? 52 : 29;
  const cx = quick ? Math.max(half, Math.min(x, (ctx.canvas?.width ?? 800) - half)) : x;
  const cy = quick && y < 100 ? y + 46 : y - 32;
  ctx.fillStyle = '#071018'; ctx.fillRect(cx - half, cy - 12, half * 2, 17);
  ctx.fillStyle = '#fff4ba'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
  ctx.fillText(quick ? '完美闪避 · 可反击' : '反击就绪', cx, cy);
  ctx.restore();
}
