import { clamp, roundTo } from './math.js';

export class TimeController {
  constructor(options = {}) {
    this.walkScale = options.walkScale ?? 1;
    this.sprintScale = options.sprintScale ?? 1.35;
    this.stillnessGraceMs = options.stillnessGraceMs ?? 1800;
    this.maxPressure = options.maxPressure ?? 5;
    this.worldTimeMs = 0;
    this.stationaryMs = 0;
    this.pressure = 0;
    this.lastScale = 0;
  }

  update(deltaMs, input = {}) {
    const moving = Boolean(input.moving);

    if (moving) {
      this.stationaryMs = 0;
      this.pressure = 0;
      this.lastScale = input.sprinting ? this.sprintScale : this.walkScale;
      this.worldTimeMs = roundTo(this.worldTimeMs + deltaMs * this.lastScale, 2);
      return this.getState();
    }

    this.stationaryMs += deltaMs;
    const overtimeMs = Math.max(0, this.stationaryMs - this.stillnessGraceMs);
    this.pressure = roundTo(clamp(overtimeMs / 1000, 0, this.maxPressure), 2);
    this.lastScale = 0;
    return this.getState();
  }

  getState() {
    const flowing = this.lastScale > 0;
    return {
      scale: this.lastScale,
      label: flowing ? '时间流动中...' : '时间静止',
      tone: flowing ? 'flowing' : 'frozen',
      pressure: this.pressure,
      worldTimeMs: this.worldTimeMs
    };
  }
}
