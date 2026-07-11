import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { WEAPON_ORDER } from '../js/core/weapon-system.js';
import { AudioFeedback } from '../js/game/audio-system.js';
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

test('audio manifest contains 45 weapon cues and 24 shared cues', () => {
  const manifest = readManifest();
  const weaponKeys = Object.keys(manifest.cues).filter((key) => key.startsWith('weapon:'));
  const sharedKeys = Object.keys(manifest.cues).filter((key) => !key.startsWith('weapon:'));

  assert.equal(weaponKeys.length, 45);
  assert.equal(sharedKeys.length, 24);
  assert.equal(Object.keys(manifest.cues).length, 69);
  assert.equal(SHARED_AUDIO_CUES.length, 24);

  for (const weaponId of WEAPON_ORDER) {
    for (const cue of ['shot', 'impact', 'special']) {
      assert.ok(manifest.cues[`weapon:${weaponId}:${cue}`]);
    }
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
    bitsPerSample: bytes.readUInt16LE(34)
  };
}
