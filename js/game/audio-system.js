const IMPACT_FREQUENCIES = {
  slow: 180,
  chain: 720,
  pull: 260,
  blast: 96,
  zone: 520,
  curse: 140
};

const REVEAL_FREQUENCIES = {
  projectile: 420,
  pierce: 470,
  orbit: 510,
  scatter: 360,
  rifle: 390,
  control: 330,
  chain: 620,
  blast: 190,
  pull: 280,
  magic: 560,
  beam: 690,
  zone: 480,
  summon: 740,
  curse: 250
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

  playReveal(weapon = {}) {
    const rarityLift = {
      uncommon: 20,
      rare: 50,
      epic: 90,
      legendary: 140,
      mythic: 190
    }[weapon.rarity] ?? 0;
    const base = (REVEAL_FREQUENCIES[weapon.weaponClass] ?? 440) + rarityLift;
    this.playCue('reveal:rise', base, 0.16, 0.055);
    this.playCue('reveal:impact', Math.max(90, Math.round(base * 0.5)), 0.2, 0.09);
    this.playCue('reveal:shimmer', Math.round(base * 1.5), 0.28, 0.045);
  }

  playClear(bossClear = false) {
    const base = bossClear ? 220 : 520;
    this.playCue('clear:impact', base, 0.18, bossClear ? 0.11 : 0.07);
    this.playCue('clear:lift', base * 2, 0.22, 0.05);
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

    oscillator.type = name === 'highlight' || name.startsWith('reveal:') || name.startsWith('clear:') ? 'triangle' : 'square';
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
