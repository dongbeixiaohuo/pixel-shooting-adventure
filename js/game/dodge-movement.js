// Net displacement over the last 100 ms, not distance in one render frame.
// Resting or pushing against a wall clears eligibility immediately.
export class DodgeMovementWindow {
  constructor() { this.samples = []; }

  record(dx, dy, deltaMs) {
    if (!(deltaMs > 0) || !Number.isFinite(deltaMs + dx + dy) || Math.hypot(dx, dy) < 0.001) {
      this.samples.length = 0;
      return 0;
    }
    this.samples.push({ dx, dy, ms: deltaMs });
    let excess = this.samples.reduce((sum, sample) => sum + sample.ms, 0) - 100;
    while (excess > 0 && this.samples.length) {
      const first = this.samples[0];
      if (first.ms <= excess) {
        excess -= first.ms;
        this.samples.shift();
      } else {
        const fraction = (first.ms - excess) / first.ms;
        first.dx *= fraction; first.dy *= fraction; first.ms -= excess;
        excess = 0;
      }
    }
    let x = 0; let y = 0;
    for (const sample of this.samples) { x += sample.dx; y += sample.dy; }
    return Math.hypot(x, y);
  }
}
