// Monotonic foreground time, independent of the capped combat simulation clock.
export class ActivePlayClock {
  constructor() {
    this.reset();
  }

  reset() {
    this.lastAt = null;
    this.active = false;
  }

  sample(timestamp, active) {
    if (!Number.isFinite(timestamp) || timestamp < 0) return 0;
    // A RAF timestamp can slightly precede an input event's performance.now().
    const now = Math.max(this.lastAt ?? timestamp, timestamp);
    const elapsed = this.active && this.lastAt !== null ? now - this.lastAt : 0;
    this.lastAt = now;
    this.active = Boolean(active);
    return elapsed;
  }
}
