import { clamp, roundTo } from './math.js';
import { ACTION_COSTS } from './action-cost-table.js';

export class TimeController {
  constructor(options = {}) {
    this.walkScale = options.walkScale ?? 1;
    this.sprintScale = options.sprintScale ?? 1.35;
    this.moveMsPerPixel = options.moveMsPerPixel ?? ACTION_COSTS.moveMsPerPixel;
    this.stillnessGraceMs = options.stillnessGraceMs ?? 1800;
    this.maxPressure = options.maxPressure ?? 5;
    this.stationaryBacklashDamage = options.stationaryBacklashDamage ?? 2;
    this.stationaryBacklashIntervalMs = options.stationaryBacklashIntervalMs ?? 1000;
    this.worldTimeMs = 0;
    this.stationaryMs = 0;
    this.pressure = 0;
    this.lastScale = 0;
    this.lastWorldDeltaMs = 0;
    this.lastMovementDistance = 0;
    this.lastActionPulseMs = 0;
    this.pendingActionTimeMs = 0;
    this.stationaryFireActiveMs = 0;
    this.stationaryBacklashChargeMs = 0;
    this.lastStationaryBacklashDamage = 0;
  }

  queueActionTime(actionTimeMs) {
    if (!Number.isFinite(actionTimeMs) || actionTimeMs <= 0) {
      return;
    }

    this.pendingActionTimeMs = roundTo(this.pendingActionTimeMs + actionTimeMs, 2);
  }

  recordShot() {
    this.stationaryFireActiveMs = this.stationaryBacklashIntervalMs;
  }

  update(deltaMs, input = {}) {
    const hasMovementDistance = Number.isFinite(input.movementDistance);
    const movementDistance = hasMovementDistance
      ? Math.max(0, input.movementDistance)
      : (input.moving ? deltaMs / this.moveMsPerPixel : 0);
    const moving = movementDistance > 0.01;
    const movementScale = input.sprinting ? this.sprintScale : this.walkScale;
    const movementTimeMs = moving ? movementDistance * this.moveMsPerPixel * movementScale : 0;
    const actionPulseMs = this.pendingActionTimeMs;
    this.pendingActionTimeMs = 0;
    this.stationaryFireActiveMs = Math.max(0, this.stationaryFireActiveMs - deltaMs);
    this.lastStationaryBacklashDamage = 0;

    if (moving) {
      this.stationaryMs = 0;
      this.pressure = 0;
      this.stationaryBacklashChargeMs = 0;
    } else {
      this.stationaryMs += deltaMs;
      const overtimeMs = Math.max(0, this.stationaryMs - this.stillnessGraceMs);
      this.pressure = roundTo(clamp(overtimeMs / 1000, 0, this.maxPressure), 2);
      if (overtimeMs > 0 && this.stationaryFireActiveMs > 0) {
        this.stationaryBacklashChargeMs += deltaMs;
        const pulses = Math.floor(this.stationaryBacklashChargeMs / this.stationaryBacklashIntervalMs);
        if (pulses > 0) {
          this.stationaryBacklashChargeMs -= pulses * this.stationaryBacklashIntervalMs;
          this.lastStationaryBacklashDamage = pulses * this.stationaryBacklashDamage;
        }
      }
    }

    this.lastMovementDistance = roundTo(movementDistance, 3);
    this.lastActionPulseMs = roundTo(actionPulseMs, 2);
    this.lastWorldDeltaMs = roundTo(movementTimeMs + actionPulseMs, 2);
    this.lastScale = deltaMs > 0 ? roundTo(this.lastWorldDeltaMs / deltaMs, 3) : 0;
    this.worldTimeMs = roundTo(this.worldTimeMs + this.lastWorldDeltaMs, 2);
    return this.getState();
  }

  getState() {
    const flowing = this.lastWorldDeltaMs > 0;
    return {
      scale: this.lastScale,
      label: flowing ? '时间流动中...' : '时间静止',
      tone: flowing ? 'flowing' : 'frozen',
      pressure: this.pressure,
      worldDeltaMs: this.lastWorldDeltaMs,
      movementDistance: this.lastMovementDistance,
      actionPulseMs: this.lastActionPulseMs,
      stationaryBacklashDamage: this.lastStationaryBacklashDamage,
      worldTimeMs: this.worldTimeMs
    };
  }
}
