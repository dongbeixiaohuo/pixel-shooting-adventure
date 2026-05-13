const IMPACT_FREQUENCIES = {
  slow: 180,
  chain: 720,
  pull: 260,
  blast: 96,
  zone: 520,
  curse: 140
};

export class AudioFeedback {
  constructor(options = {}) {
    this.contextFactory = options.contextFactory ?? createAudioContext;
    this.context = null;
    this.enabled = false;
    this.history = [];
  }

  activate() {
    if (!this.context) {
      this.context = this.contextFactory?.() ?? null;
    }

    if (!this.context) {
      this.enabled = false;
      return false;
    }

    this.enabled = true;
    this.context.resume?.();
    return true;
  }

  playShot(weapon = {}) {
    const rarityLift = {
      epic: 90,
      legendary: 130,
      mythic: 170
    }[weapon.rarity] ?? 0;
    this.playCue('shot', 360 + rarityLift, 0.045, 0.055);
  }

  playImpact(kind = 'blast') {
    this.playCue(`impact:${kind}`, IMPACT_FREQUENCIES[kind] ?? 280, 0.055, 0.07);
  }

  playHighlight() {
    this.playCue('highlight', 880, 0.12, 0.09);
  }

  playCue(name, frequency, durationSeconds, gainValue) {
    this.history.push({ name, frequency, durationSeconds });
    if (!this.enabled || !this.context) {
      return false;
    }

    const now = this.context.currentTime ?? 0;
    const oscillator = this.context.createOscillator?.();
    const gain = this.context.createGain?.();
    if (!oscillator || !gain) {
      return false;
    }

    oscillator.type = name === 'highlight' ? 'triangle' : 'square';
    oscillator.frequency?.setValueAtTime?.(frequency, now);
    gain.gain?.setValueAtTime?.(gainValue, now);
    gain.gain?.exponentialRampToValueAtTime?.(0.0001, now + durationSeconds);
    oscillator.connect?.(gain);
    gain.connect?.(this.context.destination);
    oscillator.start?.(now);
    oscillator.stop?.(now + durationSeconds);
    return true;
  }
}

function createAudioContext() {
  const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  return AudioContextClass ? new AudioContextClass() : null;
}
