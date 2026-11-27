export class WeaponTriggerSystem {
  constructor() {
    this.targetMarks = new WeakMap();
    this.attackMarks = new Map();
    this.queue = [];
  }

  recordHit({ projectile, target, nowMs }) {
    if (projectile.triggered) {
      return [];
    }

    let event = null;
    switch (projectile.weaponId) {
      case 'basic_knife':
        if (this.incrementTarget(target, 'rune') >= 3) {
          this.setTarget(target, 'rune', 0);
          event = this.makeEvent(projectile, target, nowMs, 'rune_cross', 0, 0.55, 34);
        }
        break;
      case 'combat_knife':
        if (this.incrementTarget(target, 'mirror') >= 2) {
          this.setTarget(target, 'mirror', 0);
          event = this.makeEvent(projectile, target, nowMs, 'mirror_slash', 90, 0.36, 0, {
            lineLength: 92,
            direction: projectile.direction
          });
        }
        break;
      case 'orbit_blade': {
        const key = `orbit:${projectile.attackId}`;
        const phases = this.getTarget(target, key) ?? new Set();
        phases.add(projectile.returnPhase);
        this.setTarget(target, key, phases);
        if (phases.has('outbound') && phases.has('inbound')) {
          this.setTarget(target, key, null);
          event = this.makeEvent(projectile, target, nowMs, 'echo_cut', 0, 0.08, 0, {
            lineLength: 120,
            direction: projectile.direction
          });
        }
        break;
      }
      case 'scatter_fang': {
        const hits = this.incrementAttackTarget(projectile.attackId, target, nowMs);
        if (hits >= Math.ceil(projectile.expectedHitCount * 0.6)) {
          this.attackMarks.delete(projectile.attackId);
          event = this.makeEvent(projectile, target, nowMs, 'bite', 0, 0.18, 28);
        }
        break;
      }
      case 'pulse_rifle': {
        const hits = this.incrementAttackTarget(projectile.attackId, target, nowMs);
        if (hits >= 3) {
          this.attackMarks.delete(projectile.attackId);
          event = this.makeEvent(projectile, target, nowMs, 'cross_pulse', 0, 0.16, 26);
        }
        break;
      }
      case 'void_repeater':
        if (this.incrementTarget(target, 'void') >= 3) {
          this.setTarget(target, 'void', 0);
          event = this.makeEvent(projectile, target, nowMs, 'void_rift', 0, 0.09, projectile.riftPullRadius, {
            durationMs: 520,
            zonePulseLimit: 2,
            zoneTickMs: 260,
            slowMs: projectile.riftSlowMs,
            slowMultiplier: projectile.riftSlowMultiplier,
            pullRadius: projectile.riftPullRadius,
            pullStrength: projectile.riftPullStrength
          });
        }
        break;
      case 'chrono_cannon': {
        const key = `chrono:${projectile.attackId}`;
        if ((projectile.chargeRatio ?? 0) >= 0.35 && !this.attackMarks.has(key)) {
          this.attackMarks.set(key, { createdAtMs: nowMs });
          event = this.makeEvent(
            projectile,
            target,
            nowMs,
            'rewind_echo',
            180,
            projectile.finisherDamageScale,
            projectile.blastRadius,
            { targetOnly: target }
          );
        }
        break;
      }
      case 'starfall_staff':
        if (projectile.isFinalMeteor) {
          const meteor = projectile.evolutionId === 'meteor_covenant';
          event = this.makeEvent(projectile, target, nowMs, 'starburst', 0, meteor ? 0.28 : 0.16, meteor ? 56 : 38);
        }
        break;
    }

    if (event) {
      this.queue.push(event);
    }
    return event ? [event] : [];
  }

  drain(nowMs) {
    for (const [attackId, mark] of this.attackMarks) {
      if (nowMs - mark.createdAtMs > 2000) {
        this.attackMarks.delete(attackId);
      }
    }
    const due = this.queue.filter((event) => event.dueAtMs <= nowMs);
    this.queue = this.queue.filter((event) => event.dueAtMs > nowMs);
    return due.sort((left, right) => left.dueAtMs - right.dueAtMs);
  }

  clear() {
    this.targetMarks = new WeakMap();
    this.attackMarks.clear();
    this.queue.length = 0;
  }

  incrementTarget(target, key) {
    const next = (this.getTarget(target, key) ?? 0) + 1;
    this.setTarget(target, key, next);
    return next;
  }

  getTarget(target, key) {
    return this.targetMarks.get(target)?.get(key);
  }

  setTarget(target, key, value) {
    let marks = this.targetMarks.get(target);
    if (!marks) {
      marks = new Map();
      this.targetMarks.set(target, marks);
    }
    if (value === null) {
      marks.delete(key);
    } else {
      marks.set(key, value);
    }
  }

  incrementAttackTarget(attackId, target, nowMs) {
    let mark = this.attackMarks.get(attackId);
    if (!mark) {
      mark = { createdAtMs: nowMs, targets: new WeakMap() };
      this.attackMarks.set(attackId, mark);
    }
    const next = (mark.targets.get(target) ?? 0) + 1;
    mark.targets.set(target, next);
    return next;
  }

  makeEvent(projectile, target, nowMs, kind, delayMs, damageScale, radius, extra = {}) {
    return {
      kind,
      weaponId: projectile.weaponId,
      attackId: projectile.attackId,
      target,
      x: target.x + target.width / 2,
      y: target.y + target.height / 2,
      damage: Math.max(0.25, Number((projectile.baseAttackDamage * damageScale).toFixed(2))),
      color: projectile.color,
      radius,
      dueAtMs: nowMs + delayMs,
      ...extra
    };
  }
}
