import { ATTACK_PRIMITIVE, COUNTER_KIND, THREAT_LIMITS, getHostileAttackProfile, getPatternTelegraphMs } from './hostile-attack-data.js';
import { clamp, normalize, rectsIntersect } from '../core/math.js';

export class HostileThreatBudget {
  constructor() {
    this.limit = THREAT_LIMITS.normal;
    this.reservations = new Map();
    this.reserved = 0;
    this.fullScreenCastId = null;
  }

  setBossMode(active) {
    this.limit = active ? THREAT_LIMITS.boss : THREAT_LIMITS.normal;
  }

  reserve({ castId, cost, fullScreen = false }) {
    if (!castId || this.reservations.has(castId)) return false;
    if (fullScreen && this.fullScreenCastId !== null) return false;
    if (this.fullScreenCastId !== null && cost > 1) return false;

    if (fullScreen) {
      for (const reservation of this.reservations.values()) {
        if (reservation.cost > 1) return false;
      }
    }

    if (this.reserved + cost > this.limit) return false;

    this.reservations.set(castId, Object.freeze({ cost, fullScreen }));
    this.reserved += cost;
    if (fullScreen) this.fullScreenCastId = castId;
    return true;
  }

  release(castId) {
    const reservation = this.reservations.get(castId);
    if (!reservation) return false;

    this.reservations.delete(castId);
    this.reserved = Math.max(0, this.reserved - reservation.cost);
    if (this.fullScreenCastId === castId) this.fullScreenCastId = null;
    return true;
  }

  reset() {
    this.reservations.clear();
    this.reserved = 0;
    this.fullScreenCastId = null;
  }
}
