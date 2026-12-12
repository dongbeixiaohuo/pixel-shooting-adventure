import { WEAPON_AUDIO_PROFILES } from './weapon-audio-data.js';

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
const AUDIO_HISTORY_LIMIT = 200;
const HOSTILE_CUE_COOLDOWN_MS = 120;
const HOSTILE_CUE_FREQUENCIES = Object.freeze({
  parry: Object.freeze({ telegraph: 880, release: 1040 }),
  dodge: Object.freeze({ telegraph: 150, release: 96 }),
  reposition: Object.freeze({ telegraph: 240, release: 190 })
});

export class AudioFeedback {
  constructor(options = {}) {
    this.contextFactory = options.contextFactory ?? createAudioContext;
    this.assetPlayer = options.assetPlayer ?? new WebAudioAssetPlayer({
      contextFactory: this.contextFactory,
      fetchFn: options.fetchFn
    });
    this.clock = options.clock ?? (() => globalThis.performance?.now?.() ?? Date.now());
    this.context = null;
    this.enabled = false;
    this.musicEnabled = options.musicEnabled ?? true;
    this.history = [];
    this.lastPlayedAt = new Map();
  }

  activate() {
    const assetActive = this.assetPlayer?.activate?.() ?? false;
    if (assetActive) {
      this.context = this.assetPlayer.context ?? null;
      this.enabled = true;
      this.assetPlayer?.setMusicEnabled?.(this.musicEnabled);
      return true;
    }

    if (!this.context) this.context = this.contextFactory?.() ?? null;
    if (!this.context) {
      this.enabled = false;
      return false;
    }

    this.enabled = true;
    this.context.resume?.();
    return true;
  }

  setMusic(key, options = {}) {
    if (!key) return false;
    return this.assetPlayer?.setMusic?.(key, options) ?? false;
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    this.assetPlayer?.setMusicEnabled?.(this.musicEnabled);
    return this.musicEnabled;
  }

  setMusicPaused(paused) {
    this.assetPlayer?.setMusicPaused?.(Boolean(paused));
  }

  playShot(weapon = {}) {
    const profile = WEAPON_AUDIO_PROFILES[weapon.id];
    const key = profile ? `weapon:${weapon.id}:shot` : null;
    const status = key ? this.playAsset(key, profile.cooldownMs, { bus: 'weapon' }) : 'missing';
    if (status !== 'missing') return status === 'played';

    const rarityLift = { epic: 90, legendary: 130, mythic: 170 }[weapon.rarity] ?? 0;
    return this.playCue('shot', 360 + rarityLift, 0.045, 0.055);
  }

  playWeaponImpact(weaponId) {
    const accent = { scatter_fang: [130, 0.06, 0.035], pierce_lance: [680, 0.045, 0.025], chrono_cannon: [65, 0.14, 0.045] }[weaponId];
    if (accent) this.playAccent(`strike:${weaponId}`, 100, ...accent);
    const profile = WEAPON_AUDIO_PROFILES[weaponId];
    const status = profile
      ? this.playAsset(`weapon:${weaponId}:impact`, Math.max(45, profile.cooldownMs), { bus: 'impact' })
      : 'missing';
    if (status !== 'missing') return status === 'played';
    return this.playCue('impact:weapon', 260, 0.055, 0.065);
  }

  playWeaponSpecial(weaponId) {
    const profile = WEAPON_AUDIO_PROFILES[weaponId];
    const status = profile
      ? this.playAsset(`weapon:${weaponId}:special`, Math.max(90, profile.cooldownMs), { bus: 'weapon' })
      : 'missing';
    if (status !== 'missing') return status === 'played';
    return this.playCue('special:weapon', 520, 0.12, 0.075);
  }

  playChargeThreshold(weaponId, threshold) {
    const playbackRate = threshold >= 1 ? 1.22 : threshold >= 0.7 ? 1 : 0.82;
    return this.playAsset(`weapon:${weaponId}:shot`, 70, {
      bus: 'weapon',
      playbackRate,
      gain: 0.34
    });
  }

  playBurstLayer(weaponId, sequenceIndex) {
    if (sequenceIndex === 0) {
      return this.playShot({ id: weaponId });
    }
    return this.playAsset(`weapon:${weaponId}:shot`, 30, {
      bus: 'weapon',
      playbackRate: sequenceIndex === 1 ? 1.04 : 1.1,
      gain: 0.42
    });
  }

  playImpact(kind = 'blast') {
    const status = this.playAsset('combat:enemy-hit', 38, { bus: 'impact' });
    if (status !== 'missing') return status === 'played';
    return this.playCue(`impact:${kind}`, IMPACT_FREQUENCIES[kind] ?? 280, 0.055, 0.07);
  }

  playHostileCue(counterKind, stage = 'telegraph') {
    const counterFrequencies = typeof counterKind === 'string'
      && Object.hasOwn(HOSTILE_CUE_FREQUENCIES, counterKind)
      ? HOSTILE_CUE_FREQUENCIES[counterKind]
      : null;
    const hasAuthoredCue = counterFrequencies
      && typeof stage === 'string'
      && Object.hasOwn(counterFrequencies, stage);
    const key = hasAuthoredCue
      ? `hostile:${counterKind}:${stage}`
      : 'hostile:fallback:fallback';
    let now;
    try {
      now = this.clock();
    } catch {
      now = Number.NaN;
    }
    const lastPlayedAt = this.lastPlayedAt.get(key);
    if (!Number.isFinite(now)) now = lastPlayedAt ?? 0;
    if (lastPlayedAt !== undefined
      && (now < lastPlayedAt || now - lastPlayedAt < HOSTILE_CUE_COOLDOWN_MS)) {
      return false;
    }
    this.lastPlayedAt.set(key, now);

    const frequency = hasAuthoredCue ? counterFrequencies[stage] : 260;
    const durationSeconds = stage === 'telegraph' ? 0.1 : 0.07;
    return this.playCue(key, frequency, durationSeconds, 0.045);
  }

  playHighlight() {
    const status = this.playAsset('combat:critical', 90, { bus: 'impact' });
    if (status !== 'missing') return status === 'played';
    return this.playCue('highlight', 880, 0.12, 0.09);
  }

  playReveal(weapon = {}) {
    this.assetPlayer?.duckMusic?.(0.42, 520);
    const rarity = ['mythic', 'legendary'].includes(weapon.rarity)
      ? 'mythic'
      : ['rare', 'epic'].includes(weapon.rarity) ? 'rare' : 'common';
    const status = this.playAsset(`event:reveal-${rarity}`, 400, { bus: 'event' });
    if (status !== 'missing') return status === 'played';

    const rarityLift = { uncommon: 20, rare: 50, epic: 90, legendary: 140, mythic: 190 }[weapon.rarity] ?? 0;
    const base = (REVEAL_FREQUENCIES[weapon.weaponClass] ?? 440) + rarityLift;
    this.playCue('reveal:rise', base, 0.16, 0.055);
    this.playCue('reveal:impact', Math.max(90, Math.round(base * 0.5)), 0.2, 0.09);
    this.playCue('reveal:shimmer', Math.round(base * 1.5), 0.28, 0.045);
    return true;
  }

  playClear(bossClear = false) {
    this.assetPlayer?.duckMusic?.(bossClear ? 0.25 : 0.5, bossClear ? 760 : 360);
    const status = this.playAsset(bossClear ? 'event:boss-kill' : 'event:clear', 500, { bus: 'event' });
    if (status !== 'missing') return status === 'played';
    const base = bossClear ? 220 : 520;
    this.playCue('clear:impact', base, 0.18, bossClear ? 0.11 : 0.07);
    this.playCue('clear:lift', base * 2, 0.22, 0.05);
    return true;
  }

  playUpgradeReady() { return this.playEvent('progression:draft-ready', 300, 620, 'upgrade:ready'); }
  playUpgrade() { return this.playEvent('progression:upgrade-success', 160, 760, 'upgrade:success'); }
  playForgeReady() { return this.playEvent('progression:forge-ready', 300, 420, 'forge:ready'); }
  playForge() { return this.playEvent('progression:forge', 180, 180, 'forge'); }
  playEvolve() { return this.playEvent('progression:evolve', 500, 920, 'evolve'); }
  playDenied() { return this.playEvent('ui:deny', 180, 170, 'deny'); }
  playShieldHit() { return this.playEvent('combat:shield-hit', 80, 820, 'shield:hit'); }
  playPlayerHit() { return this.playEvent('combat:player-hit', 120, 110, 'player:hit'); }
  playPerfectDodge() { return this.playEvent('combat:perfect-dodge', 220, 980, 'dodge:perfect'); }
  playBossEnter() {
    this.assetPlayer?.duckMusic?.(0.2, 900);
    return this.playEvent('event:boss-enter', 800, 72, 'boss:enter');
  }
  playEnemyKill({ elite = false, countered = false } = {}) {
    if (countered || elite) this.playAccent(countered ? 'kill:counter' : 'kill:elite', 160, countered ? 480 : 90, 0.14, 0.045);
    return this.playEvent('combat:enemy-kill', 45, 180, 'enemy:kill');
  }

  playCounterRelease() {
    return this.playAccent('counter:release', 220, 960, 0.12, 0.045);
  }

  playTimebreak() {
    this.assetPlayer?.duckMusic?.(0.3, 380);
    this.playAccent('rift:bass', 180, 92, 0.24, 0.075);
    this.playAccent('rift:glass', 180, 1470, 0.17, 0.025);
    this.playCounterRelease();
  }

  playTimeTransition(tone) {
    if (tone !== 'frozen' && tone !== 'flowing') return false;
    return this.playAccent('time:transition', 180, tone === 'frozen' ? 620 : 260, 0.09, 0.04);
  }

  playAccent(name, cooldownMs, frequency, duration, gain) {
    const now = this.clock();
    const previous = this.lastPlayedAt.get(name);
    if (previous !== undefined && now - previous < cooldownMs) return false;
    this.lastPlayedAt.set(name, now);
    return this.playCue(name, frequency, duration, gain);
  }

  playEvent(key, cooldownMs, fallbackFrequency, fallbackName) {
    const status = this.playAsset(key, cooldownMs, { bus: key.startsWith('event:') ? 'event' : key.startsWith('combat:') ? 'impact' : 'ui' });
    if (status !== 'missing') return status === 'played';
    return this.playCue(fallbackName, fallbackFrequency, 0.12, 0.065);
  }

  playAsset(key, cooldownMs, options = {}) {
    const now = this.clock();
    const lastPlayedAt = this.lastPlayedAt.get(key);
    if (lastPlayedAt !== undefined && now - lastPlayedAt < cooldownMs) return 'throttled';
    this.lastPlayedAt.set(key, now);
    if (!this.enabled || !this.assetPlayer?.play?.(key, options)) return 'missing';
    return 'played';
  }

  playCue(name, frequency, durationSeconds, gainValue) {
    this.history.push({ name, frequency, durationSeconds });
    if (this.history.length > AUDIO_HISTORY_LIMIT) {
      this.history.splice(0, this.history.length - AUDIO_HISTORY_LIMIT);
    }
    if (!this.enabled || !this.context) return false;

    const now = this.context.currentTime ?? 0;
    const oscillator = this.context.createOscillator?.();
    const gain = this.context.createGain?.();
    if (!oscillator || !gain) return false;

    oscillator.type = name === 'highlight' || /^(reveal:|clear:|strike:|counter:|kill:)/.test(name) ? 'triangle' : 'square';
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

export class WebAudioAssetPlayer {
  constructor(options = {}) {
    this.contextFactory = options.contextFactory ?? createAudioContext;
    this.fetchFn = options.fetchFn ?? globalThis.fetch?.bind(globalThis);
    this.context = null;
    this.manifest = null;
    this.buffers = new Map();
    this.buses = new Map();
    this.activeVoices = [];
    this.loadPromise = null;
    this.clock = options.clock ?? (() => Date.now());
    this.manifestRetryAt = 0;
    this.cueLoads = new Map();
    this.cueRetryAt = new Map();
    this.cueQueue = [];
    this.activeLoads = 0;
    this.desiredMusic = null;
    this.musicVoice = null;
    this.musicEnabled = true;
    this.musicPaused = false;
  }

  activate() {
    if (!this.context) this.context = this.contextFactory?.() ?? null;
    if (!this.context) return false;
    this.context.resume?.();
    this.createMixGraph();
    this.ensureManifest().then((loaded) => { if (loaded) this.syncMusic(); });
    return true;
  }

  ensureManifest() {
    if (this.manifest) return Promise.resolve(true);
    if (this.loadPromise) return this.loadPromise;
    if (this.clock() < this.manifestRetryAt) return Promise.resolve(false);
    this.loadPromise = this.load().catch(() => false).then((loaded) => {
      if (!loaded) this.manifestRetryAt = this.clock() + 5000;
      return loaded;
    }).finally(() => { this.loadPromise = null; });
    return this.loadPromise;
  }

  async load() {
    if (!this.fetchFn || !this.context?.decodeAudioData) return false;
    const manifest = await this.fetchResource('assets/audio/manifest.json', 'json');
    if (!manifest?.cues || typeof manifest.cues !== 'object') return false;
    this.manifest = manifest;
    return true;
  }

  async fetchResource(url, format, controller = new AbortController()) {
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await this.fetchFn(url, { signal: controller.signal });
      if (!response.ok) throw new Error('Audio asset unavailable');
      return await response[format]();
    } finally { clearTimeout(timer); }
  }

  ensureCue(key) {
    if (this.buffers.has(key)) return Promise.resolve(true);
    if (this.cueLoads.has(key)) return this.cueLoads.get(key).promise;
    if (!this.context || !this.isCueNeeded(key) || this.clock() < (this.cueRetryAt.get(key) ?? 0)) return Promise.resolve(false);
    const task = { key, controller: new AbortController(), cancelled: false, resolve: null };
    task.promise = (async () => {
      if (!await this.ensureManifest()) return false;
      const entry = this.manifest.cues[key];
      if (!entry?.path || task.cancelled || !this.isCueNeeded(key)) return false;
      return new Promise((resolve) => {
        Object.assign(task, { entry, resolve });
        this.cueQueue.push(task);
        this.pumpCueQueue();
      });
    })().finally(() => {
      if (this.cueLoads.get(key) === task) this.cueLoads.delete(key);
    });
    this.cueLoads.set(key, task);
    return task.promise;
  }

  isCueNeeded(key) {
    return typeof key !== 'string' || !key.startsWith('music:')
      || (this.musicEnabled && this.desiredMusic?.key === key);
  }

  discardObsoleteMusicLoads() {
    for (const [key, task] of this.cueLoads) {
      if (this.isCueNeeded(key)) continue;
      task.cancelled = true;
      task.controller.abort();
      task.resolve?.(false);
      this.cueLoads.delete(key);
    }
    this.cueQueue = this.cueQueue.filter((task) => !task.cancelled);
  }

  pumpCueQueue() {
    while (this.activeLoads < 3 && this.cueQueue.length > 0) {
      const task = this.cueQueue.shift();
      const { key, entry, resolve } = task;
      if (task.cancelled || !this.isCueNeeded(key)) { resolve(false); continue; }
      this.activeLoads += 1;
      this.fetchResource(`assets/audio/${entry.path}`, 'arrayBuffer', task.controller)
        .then((bytes) => task.cancelled ? null : this.context.decodeAudioData(bytes))
        .then((buffer) => {
          // Native decoding cannot be interrupted; discard a late result, and
          // keep the slot occupied until it really finishes (still at most 3).
          if (task.cancelled || !buffer) { resolve(false); return; }
          this.buffers.set(key, buffer);
          this.cueRetryAt.delete(key);
          if (this.desiredMusic?.key === key) this.syncMusic();
          resolve(true);
        }).catch(() => {
          if (!task.cancelled) this.cueRetryAt.set(key, this.clock() + 5000);
          resolve(false);
        }).finally(() => {
          this.activeLoads -= 1;
          this.pumpCueQueue();
        });
    }
  }

  play(key, options = {}) {
    const buffer = this.buffers.get(key);
    const entry = this.manifest?.cues?.[key];
    if (!buffer) {
      // Never replay a stale hit after downloading: synthesize this one, cache the next.
      this.ensureCue(key);
      return false;
    }
    if (!entry || !this.context?.createBufferSource) return false;

    while (this.activeVoices.length >= 8) this.activeVoices.shift()?.stop?.();
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = options.playbackRate ?? (1 + (Math.random() - 0.5) * 0.05);
    gain.gain.value = options.gain ?? 1;
    source.connect(gain);
    gain.connect(this.buses.get(options.bus ?? entry.bus) ?? this.master);
    source.onended = () => {
      this.activeVoices = this.activeVoices.filter((voice) => voice !== source);
    };
    this.activeVoices.push(source);
    source.start();
    return true;
  }

  setMusic(key, options = {}) {
    this.desiredMusic = key ? { key, options } : null;
    this.discardObsoleteMusicLoads();
    if (!this.context) return false;
    if (!key) {
      this.fadeOutMusic(options.fadeMs ?? 350);
      return true;
    }
    return this.syncMusic();
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    this.discardObsoleteMusicLoads();
    if (this.musicEnabled) this.syncMusic();
    this.applyMusicLevel(220);
  }

  setMusicPaused(paused) {
    this.musicPaused = Boolean(paused);
    this.applyMusicLevel(180);
  }

  duckMusic(ratio = 0.45, durationMs = 320) {
    const voice = this.musicVoice;
    if (!voice?.gain?.gain || !this.context) return false;
    const now = this.context.currentTime ?? 0;
    const parameter = voice.gain.gain;
    const target = this.getMusicTargetGain(voice.entry);
    const ducked = target * clamp(Number(ratio) || 0, 0, 1);
    parameter.cancelScheduledValues?.(now);
    parameter.setValueAtTime?.(Number.isFinite(parameter.value) ? parameter.value : target, now);
    parameter.linearRampToValueAtTime?.(ducked, now + 0.045);
    parameter.linearRampToValueAtTime?.(target, now + Math.max(0.08, durationMs / 1000));
    return true;
  }

  syncMusic() {
    const request = this.desiredMusic;
    if (!this.musicEnabled || !request || !this.context?.createBufferSource || !this.context?.createGain) return false;
    const buffer = this.buffers.get(request.key);
    const entry = this.manifest?.cues?.[request.key];
    if (!buffer || !entry) {
      this.ensureCue(request.key);
      return false;
    }

    if (this.musicVoice?.key === request.key) {
      this.applyMusicLevel(request.options.fadeMs ?? 240);
      return true;
    }

    const now = this.context.currentTime ?? 0;
    const fadeSeconds = Math.max(0.04, (request.options.fadeMs ?? 650) / 1000);
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.loop = entry.loop !== false;
    source.playbackRate.value = 1;
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(this.buses.get('music') ?? this.master);

    const previous = this.musicVoice;
    const voice = { key: request.key, source, gain, entry };
    this.musicVoice = voice;
    source.onended = () => {
      if (this.musicVoice === voice) this.musicVoice = null;
    };
    source.start(now);
    this.rampMusicGain(gain, this.getMusicTargetGain(entry), fadeSeconds);

    if (previous) {
      this.rampMusicGain(previous.gain, 0, fadeSeconds);
      try {
        previous.source.stop(now + fadeSeconds + 0.03);
      } catch {
        // A voice that already ended needs no further cleanup.
      }
    }
    return true;
  }

  applyMusicLevel(fadeMs = 180) {
    if (!this.musicVoice) return false;
    this.rampMusicGain(
      this.musicVoice.gain,
      this.getMusicTargetGain(this.musicVoice.entry),
      Math.max(0.04, fadeMs / 1000)
    );
    return true;
  }

  fadeOutMusic(fadeMs) {
    const voice = this.musicVoice;
    if (!voice || !this.context) return false;
    const fadeSeconds = Math.max(0.04, fadeMs / 1000);
    this.rampMusicGain(voice.gain, 0, fadeSeconds);
    try {
      voice.source.stop((this.context.currentTime ?? 0) + fadeSeconds + 0.03);
    } catch {
      // A voice that already ended needs no further cleanup.
    }
    this.musicVoice = null;
    return true;
  }

  getMusicTargetGain(entry) {
    if (!this.musicEnabled) return 0;
    const base = Number.isFinite(entry?.gain) ? entry.gain : 1;
    return base * (this.musicPaused ? 0.28 : 1);
  }

  rampMusicGain(gainNode, target, durationSeconds) {
    const parameter = gainNode?.gain;
    if (!parameter || !this.context) return;
    const now = this.context.currentTime ?? 0;
    const current = Number.isFinite(parameter.value) ? parameter.value : target;
    parameter.cancelScheduledValues?.(now);
    if (parameter.setValueAtTime && parameter.linearRampToValueAtTime) {
      parameter.setValueAtTime(current, now);
      parameter.linearRampToValueAtTime(target, now + durationSeconds);
    } else {
      parameter.value = target;
    }
  }

  createMixGraph() {
    if (this.master || !this.context?.createGain) return;
    this.master = this.context.createGain();
    this.master.gain.value = 0.82;
    const compressor = this.context.createDynamicsCompressor?.();
    if (compressor) {
      compressor.threshold.value = -18;
      compressor.knee.value = 12;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;
      this.master.connect(compressor);
      compressor.connect(this.context.destination);
    } else {
      this.master.connect(this.context.destination);
    }

    for (const [name, level] of Object.entries({ weapon: 0.78, impact: 0.72, ui: 0.64, event: 0.82, music: 0.34 })) {
      const bus = this.context.createGain();
      bus.gain.value = level;
      bus.connect(this.master);
      this.buses.set(name, bus);
    }
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function createAudioContext() {
  const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  return AudioContextClass ? new AudioContextClass() : null;
}
