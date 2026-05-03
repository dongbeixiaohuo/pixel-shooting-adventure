const MILESTONE_REWARDS = new Map([
  [5, { normal: 2, ultimate: 0, advanced: 0, shield: 0 }],
  [10, { normal: 5, ultimate: 0, advanced: 0, shield: 0 }],
  [15, { normal: 8, ultimate: 1, advanced: 0, shield: 0 }],
  [20, { normal: 12, ultimate: 2, advanced: 0, shield: 0 }],
  [25, { normal: 18, ultimate: 2, advanced: 1, shield: 0 }],
  [30, { normal: 25, ultimate: 3, advanced: 1, shield: 0 }],
  [50, { normal: 50, ultimate: 5, advanced: 2, shield: 1 }],
  [100, { normal: 100, ultimate: 10, advanced: 5, shield: 2 }]
]);

export class ComboTracker {
  constructor(options = {}) {
    this.windowMs = options.windowMs ?? 3000;
    this.count = 0;
    this.maxCombo = 0;
    this.lastKillAt = 0;
  }

  recordKill(timestamp) {
    if (this.lastKillAt > 0 && timestamp - this.lastKillAt > this.windowMs) {
      this.count = 0;
    }

    this.count += 1;
    this.maxCombo = Math.max(this.maxCombo, this.count);
    this.lastKillAt = timestamp;

    return cloneReward(MILESTONE_REWARDS.get(this.count));
  }

  update(timestamp) {
    if (this.count > 0 && timestamp - this.lastKillAt > this.windowMs) {
      this.count = 0;
    }
  }
}

function cloneReward(reward) {
  return reward ? { ...reward } : null;
}
