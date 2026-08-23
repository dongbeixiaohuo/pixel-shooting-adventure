import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { WEAPON_ORDER } from '../js/core/weapon-system.js';
import { AudioFeedback, WebAudioAssetPlayer } from '../js/game/audio-system.js';
import { GameEngine } from '../js/game/game-engine.js';
import { getMusicKeyForScene, MUSIC_TRACKS } from '../js/game/music-data.js';
import {
  SHARED_AUDIO_CUES,
  WEAPON_AUDIO_PROFILES
} from '../js/game/weapon-audio-data.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('every weapon declares a distinct authored audio profile', () => {
  assert.equal(Object.keys(WEAPON_AUDIO_PROFILES).length, WEAPON_ORDER.length);
  for (const weaponId of WEAPON_ORDER) {
    const profile = WEAPON_AUDIO_PROFILES[weaponId];
    assert.ok(profile, `${weaponId} audio profile is missing`);
    assert.ok(profile.baseHz > 0);
    assert.ok(profile.durationMs >= 70);
    assert.ok(profile.cooldownMs >= 30);
  }
});

test('audio manifest contains 45 weapon cues, 24 shared cues, and 6 music tracks', () => {
  const manifest = readManifest();
  const weaponKeys = Object.keys(manifest.cues).filter((key) => key.startsWith('weapon:'));
  const musicKeys = Object.keys(manifest.cues).filter((key) => key.startsWith('music:'));
  const sharedKeys = Object.keys(manifest.cues).filter((key) => !key.startsWith('weapon:') && !key.startsWith('music:'));

  assert.equal(weaponKeys.length, 45);
  assert.equal(sharedKeys.length, 24);
  assert.equal(musicKeys.length, 6);
  assert.equal(Object.keys(manifest.cues).length, 75);
  assert.equal(SHARED_AUDIO_CUES.length, 24);

  for (const weaponId of WEAPON_ORDER) {
    for (const cue of ['shot', 'impact', 'special']) {
      assert.ok(manifest.cues[`weapon:${weaponId}:${cue}`]);
    }
  }

  for (const track of Object.values(MUSIC_TRACKS)) {
    assert.equal(manifest.cues[track.key]?.bus, 'music', track.key);
    assert.equal(manifest.cues[track.key]?.loop, true, track.key);
  }
});

test('all audio files are valid mono 44.1 kHz 16-bit PCM WAV assets', () => {
  const manifest = readManifest();
  for (const entry of Object.values(manifest.cues)) {
    const header = readWavHeader(resolve(ROOT, 'assets/audio', entry.path));
    assert.equal(header.sampleRate, 44100, entry.path);
    assert.equal(header.channels, 1, entry.path);
    assert.equal(header.bitsPerSample, 16, entry.path);
  }
});

test('music tracks are non-silent, distinct, and close cleanly at their loop boundaries', () => {
  const manifest = readManifest();
  const hashes = [];

  for (const track of Object.values(MUSIC_TRACKS)) {
    const entry = manifest.cues[track.key];
    const bytes = readFileSync(resolve(ROOT, 'assets/audio', entry.path));
    const header = readWavHeader(resolve(ROOT, 'assets/audio', entry.path));
    let peak = 0;
    for (let offset = 44; offset < bytes.length; offset += 2) {
      peak = Math.max(peak, Math.abs(bytes.readInt16LE(offset)));
    }

    assert.ok(header.durationSeconds >= 12, `${track.key} is too short to function as background music`);
    assert.ok(peak >= 4096, `${track.key} is effectively silent`);
    assert.ok(Math.abs(bytes.readInt16LE(44)) <= 32, `${track.key} should enter the loop near zero`);
    assert.ok(Math.abs(bytes.readInt16LE(bytes.length - 2)) <= 32, `${track.key} should leave the loop near zero`);
    hashes.push(createHash('sha256').update(bytes).digest('hex'));
  }

  assert.equal(new Set(hashes).size, 6);
});

test('weapon shots route to their authored sample key', () => {
  const played = [];
  const audio = new AudioFeedback({
    assetPlayer: {
      activate: () => true,
      play: (key) => {
        played.push(key);
        return true;
      }
    }
  });
  audio.activate();

  audio.playShot({ id: 'thunder_bow', rarity: 'epic' });

  assert.deepEqual(played, ['weapon:thunder_bow:shot']);
});

test('high-rate shots respect their weapon retrigger cooldown', () => {
  let now = 100;
  const played = [];
  const audio = new AudioFeedback({
    clock: () => now,
    assetPlayer: {
      activate: () => true,
      play: (key) => {
        played.push(key);
        return true;
      }
    }
  });
  audio.activate();

  audio.playShot({ id: 'pulse_rifle' });
  now = 110;
  audio.playShot({ id: 'pulse_rifle' });
  now = 150;
  audio.playShot({ id: 'pulse_rifle' });

  assert.equal(played.length, 2);
});

test('hostile cues encode counter and stage with independent 120ms throttles', () => {
  let now = 1000;
  const audio = new AudioFeedback({
    clock: () => now,
    contextFactory: () => null,
    assetPlayer: { activate: () => false }
  });

  assert.equal(audio.activate(), false);
  assert.equal(audio.playHostileCue('parry', 'telegraph'), false);
  assert.deepEqual(audio.history.at(-1), {
    name: 'hostile:parry:telegraph', frequency: 880, durationSeconds: 0.1
  });
  assert.equal(audio.playHostileCue('parry', 'telegraph'), false);
  assert.equal(audio.history.length, 1, 'throttled calls do not enter history');

  assert.equal(audio.playHostileCue('parry', 'release'), false);
  assert.equal(audio.playHostileCue('dodge', 'telegraph'), false);
  assert.equal(audio.playHostileCue('dodge', 'release'), false);
  assert.equal(audio.playHostileCue('reposition', 'telegraph'), false);
  assert.equal(audio.playHostileCue('reposition', 'release'), false);
  assert.equal(audio.playHostileCue('unknown', 'telegraph'), false);
  assert.equal(audio.playHostileCue('parry', 'warning'), false);
  assert.equal(audio.playHostileCue('parry', 'toString'), false);
  assert.deepEqual(audio.history.map(({ name, frequency, durationSeconds }) => ({ name, frequency, durationSeconds })), [
    { name: 'hostile:parry:telegraph', frequency: 880, durationSeconds: 0.1 },
    { name: 'hostile:parry:release', frequency: 1040, durationSeconds: 0.07 },
    { name: 'hostile:dodge:telegraph', frequency: 150, durationSeconds: 0.1 },
    { name: 'hostile:dodge:release', frequency: 96, durationSeconds: 0.07 },
    { name: 'hostile:reposition:telegraph', frequency: 240, durationSeconds: 0.1 },
    { name: 'hostile:reposition:release', frequency: 190, durationSeconds: 0.07 },
    { name: 'hostile:fallback:fallback', frequency: 260, durationSeconds: 0.1 }
  ]);

  now += 119;
  audio.playHostileCue('parry', 'telegraph');
  assert.equal(audio.history.length, 7);
  now += 1;
  audio.playHostileCue('parry', 'telegraph');
  assert.equal(audio.history.length, 8);
});

test('hostile cue fallback throttling keeps abnormal counter and stage keys bounded', () => {
  let now = 0;
  const audio = new AudioFeedback({
    clock: () => (now += 121),
    contextFactory: () => null,
    assetPlayer: { activate: () => false }
  });

  for (let index = 0; index < 40; index += 1) {
    audio.playHostileCue(`unknown-${index}`, `stage-${index}`);
  }

  assert.equal(audio.lastPlayedAt.size, 1);
  assert.ok(audio.history.every(({ name, frequency }) => (
    name === 'hostile:fallback:fallback' && frequency === 260
  )));
});

test('hostile cue synthesis uses the authored gain and survives non-finite or rewound clocks without spam', () => {
  let now = Number.NaN;
  const gains = [];
  const context = createCueContext(gains);
  const audio = new AudioFeedback({ clock: () => now, assetPlayer: { activate: () => false } });
  audio.context = context;
  audio.enabled = true;

  assert.equal(audio.playHostileCue('dodge', 'telegraph'), true);
  assert.equal(audio.playHostileCue('dodge', 'telegraph'), false);
  assert.equal(audio.history.length, 1);
  assert.equal(gains[0], 0.045);

  now = 1000;
  assert.equal(audio.playHostileCue('dodge', 'release'), true);
  now = 900;
  assert.equal(audio.playHostileCue('dodge', 'release'), false);
  assert.equal(audio.history.length, 2);
  assert.equal(gains[1], 0.045);
});

test('hostile cue history retains the existing 200 entry ceiling', () => {
  let now = 0;
  const audio = new AudioFeedback({
    clock: () => (now += 121),
    contextFactory: () => null,
    assetPlayer: { activate: () => false }
  });
  for (let index = 0; index < 205; index += 1) {
    audio.playHostileCue(`counter-${index}`, 'telegraph');
  }
  assert.equal(audio.history.length, 200);
  assert.equal(audio.history[0].name, 'hostile:fallback:fallback');
  assert.equal(audio.lastPlayedAt.size, 1);
});

test('charge thresholds change playback rate and burst followups reduce gain', () => {
  const calls = [];
  const audio = new AudioFeedback({
    enabled: true,
    clock: () => calls.length * 1000,
    assetPlayer: {
      play: (key, options) => {
        calls.push({ key, options });
        return true;
      }
    }
  });
  audio.enabled = true;

  audio.playChargeThreshold('thunder_bow', 0.35);
  audio.playChargeThreshold('thunder_bow', 0.7);
  audio.playChargeThreshold('thunder_bow', 1);
  audio.playBurstLayer('pulse_rifle', 1);

  assert.deepEqual(calls.slice(0, 3).map((entry) => entry.options.playbackRate), [0.82, 1, 1.22]);
  assert.equal(calls[3].options.gain, 0.42);
});

test('music scene routing distinguishes menu, three campaign movements, boss, and defeat', () => {
  assert.equal(getMusicKeyForScene({ state: 'menu' }), 'music:menu');
  assert.equal(getMusicKeyForScene({ state: 'playing', level: 1 }), 'music:battle-verdant');
  assert.equal(getMusicKeyForScene({ state: 'playing', level: 21 }), 'music:battle-abyss');
  assert.equal(getMusicKeyForScene({ state: 'playing', level: 41 }), 'music:battle-null');
  assert.equal(getMusicKeyForScene({ state: 'playing', level: 5, boss: {} }), 'music:boss');
  assert.equal(getMusicKeyForScene({ state: 'gameover', level: 5 }), 'music:defeat');
});

test('audio feedback forwards music selection, pause mix, and persisted enable state', () => {
  const calls = [];
  const audio = new AudioFeedback({
    assetPlayer: {
      activate: () => true,
      setMusic: (key, options) => calls.push({ type: 'track', key, options }),
      setMusicPaused: (paused) => calls.push({ type: 'pause', paused }),
      setMusicEnabled: (enabled) => calls.push({ type: 'enabled', enabled })
    }
  });

  audio.activate();
  audio.setMusic('music:boss', { fadeMs: 900 });
  audio.setMusicPaused(true);
  audio.setMusicEnabled(false);

  assert.deepEqual(calls, [
    { type: 'enabled', enabled: true },
    { type: 'track', key: 'music:boss', options: { fadeMs: 900 } },
    { type: 'pause', paused: true },
    { type: 'enabled', enabled: false }
  ]);
});

test('web audio music voice crossfades tracks without restarting the current loop', () => {
  const sources = [];
  const gains = [];
  const context = {
    currentTime: 10,
    createBufferSource() {
      const source = {
        playbackRate: {},
        connect() {},
        start(time) { this.startedAt = time; },
        stop(time) { this.stoppedAt = time; }
      };
      sources.push(source);
      return source;
    },
    createGain() {
      const events = [];
      const gain = {
        gain: {
          value: 1,
          cancelScheduledValues(time) { events.push(['cancel', time]); },
          setValueAtTime(value, time) { events.push(['set', value, time]); this.value = value; },
          linearRampToValueAtTime(value, time) { events.push(['ramp', value, time]); this.value = value; }
        },
        connect() {},
        events
      };
      gains.push(gain);
      return gain;
    }
  };
  const player = new WebAudioAssetPlayer();
  player.context = context;
  player.master = {};
  player.buses.set('music', {});
  player.manifest = {
    cues: {
      'music:first': { bus: 'music', loop: true, gain: 0.8 },
      'music:second': { bus: 'music', loop: true, gain: 0.9 }
    }
  };
  player.buffers.set('music:first', { id: 'first' });
  player.buffers.set('music:second', { id: 'second' });

  assert.equal(player.setMusic('music:first', { fadeMs: 600 }), true);
  assert.equal(player.setMusic('music:first', { fadeMs: 600 }), true);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].loop, true);

  assert.equal(player.setMusic('music:second', { fadeMs: 800 }), true);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].stoppedAt, 10.83);
  assert.ok(gains[0].events.some((event) => event[0] === 'ramp' && event[1] === 0));
  assert.ok(gains[1].events.some((event) => event[0] === 'ramp' && event[1] === 0.9));

  player.setMusicPaused(true);
  assert.ok(gains[1].events.some((event) => event[0] === 'ramp' && Math.abs(event[1] - 0.252) < 0.0001));
  player.setMusicEnabled(false);
  assert.ok(gains[1].events.some((event) => event[0] === 'ramp' && event[1] === 0));
});

test('game engine requests battle, boss, defeat, and menu music and persists the toggle', () => {
  globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
  const storage = createMemoryStorage();
  const calls = [];
  const game = createMusicGame(storage, calls);

  game.activateAudio();
  assert.ok(calls.some((call) => call.type === 'music' && call.key === 'music:menu'));

  game.start('normal', 'Music Test');
  assert.ok(calls.some((call) => call.type === 'music' && call.key === 'music:battle-verdant'));

  game.level = 5;
  game.spawnLevel();
  assert.equal(calls.at(-2).key, 'music:boss');

  game.state = 'gameover';
  assert.equal(game.syncMusic(), 'music:defeat');
  game.quit();
  assert.equal(calls.at(-1).key, 'music:menu');

  game.setMusicEnabled(false);
  const restoredCalls = [];
  const restored = createMusicGame(storage, restoredCalls);
  assert.equal(restored.musicEnabled, false);
  assert.deepEqual(restoredCalls[0], { type: 'enabled', enabled: false });
});

test('menu and pause overlays expose synchronized background music toggles', () => {
  const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
  const uiSource = readFileSync(resolve(ROOT, 'js/game/ui-controller.js'), 'utf8');

  assert.match(html, /id="menuMusicToggle" type="checkbox" checked/);
  assert.match(html, /id="pauseMusicToggle" type="checkbox" checked/);
  assert.match(uiSource, /\['menuMusicToggle', 'pauseMusicToggle'\]/);
  assert.match(uiSource, /actions\.setMusicEnabled/);
});

function readManifest() {
  return JSON.parse(readFileSync(resolve(ROOT, 'assets/audio/manifest.json'), 'utf8'));
}

function readWavHeader(path) {
  const bytes = readFileSync(path);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
  assert.equal(bytes.toString('ascii', 36, 40), 'data');
  return {
    channels: bytes.readUInt16LE(22),
    sampleRate: bytes.readUInt32LE(24),
    bitsPerSample: bytes.readUInt16LE(34),
    durationSeconds: bytes.readUInt32LE(40) / bytes.readUInt32LE(28)
  };
}

function createMemoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value))
  };
}

function createCueContext(gains) {
  return {
    currentTime: 1,
    destination: {},
    createOscillator() {
      return {
        frequency: { setValueAtTime() {} },
        connect() {},
        start() {},
        stop() {}
      };
    },
    createGain() {
      return {
        gain: {
          setValueAtTime(value) { gains.push(value); },
          exponentialRampToValueAtTime() {}
        },
        connect() {}
      };
    }
  };
}

function createMusicGame(storage, calls) {
  return new GameEngine({
    width: 800,
    height: 600,
    getContext: () => ({ imageSmoothingEnabled: false })
  }, {
    showMenu() {},
    showGameOver() {},
    showPause() {},
    showUpgrade() {},
    showArmory() {},
    updateMusicEnabled() {},
    updateStartLeaderboard() {},
    updateUpgradeOptions() {}
  }, {
    storage,
    audio: {
      activate: () => calls.push({ type: 'activate' }),
      setMusicEnabled: (enabled) => calls.push({ type: 'enabled', enabled }),
      setMusicPaused: (paused) => calls.push({ type: 'paused', paused }),
      setMusic: (key, options) => calls.push({ type: 'music', key, options }),
      playBossEnter: () => calls.push({ type: 'boss-enter' })
    }
  });
}
