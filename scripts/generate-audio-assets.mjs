import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SHARED_AUDIO_CUES,
  SHARED_AUDIO_PROFILES,
  WEAPON_AUDIO_PROFILES
} from '../js/game/weapon-audio-data.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const AUDIO_ROOT = join(ROOT, 'assets', 'audio');
const SAMPLE_RATE = 44100;
const manifest = { version: 1, format: { sampleRate: SAMPLE_RATE, channels: 1, bitsPerSample: 16 }, cues: {} };

for (const [weaponId, profile] of Object.entries(WEAPON_AUDIO_PROFILES)) {
  for (const cue of ['shot', 'impact', 'special']) {
    const key = `weapon:${weaponId}:${cue}`;
    const relativePath = `weapons/${weaponId}/${cue}.wav`;
    await writeCue(relativePath, synthesize(profile, cue, key));
    manifest.cues[key] = { path: relativePath, bus: cue === 'impact' ? 'impact' : 'weapon', cooldownMs: profile.cooldownMs };
  }
}

for (const key of SHARED_AUDIO_CUES) {
  const profile = SHARED_AUDIO_PROFILES[key];
  const [category, name] = key.split(':');
  const folder = category === 'event' ? 'events' : category;
  const relativePath = `${folder}/${name}.wav`;
  await writeCue(relativePath, synthesize(profile, name, key));
  manifest.cues[key] = { path: relativePath, bus: getBus(category), cooldownMs: profile.cooldownMs };
}

await writeFile(join(AUDIO_ROOT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ weaponCues: 45, sharedCues: 24, total: Object.keys(manifest.cues).length }, null, 2));

function synthesize(profile, cue, seedText) {
  const durationScale = cue === 'impact' ? 0.78 : cue === 'special' ? 1.45 : 1;
  const duration = Math.max(0.07, profile.durationMs * durationScale / 1000);
  const count = Math.ceil(duration * SAMPLE_RATE);
  const samples = new Float32Array(count);
  const random = seededRandom(hash(seedText));
  let phase = 0;

  for (let index = 0; index < count; index += 1) {
    const t = index / SAMPLE_RATE;
    const progress = index / Math.max(1, count - 1);
    const attack = Math.min(1, t / Math.min(0.018, duration * 0.18));
    const decay = Math.pow(1 - progress, profile.type === 'beam' ? 0.55 : 1.8);
    const envelope = attack * decay;
    const cueShift = cue === 'impact' ? -0.18 : cue === 'special' ? 0.22 : 0;
    const frequency = Math.max(28, profile.baseHz * (1 + cueShift) + profile.sweep * progress);
    phase += frequency / SAMPLE_RATE;
    const fundamental = oscillator(profile.wave, phase);
    const harmonic = Math.sin(phase * Math.PI * 4.02) * harmonicGain(profile.type);
    const sub = Math.sin(phase * Math.PI) * (profile.type === 'cannon' || profile.type === 'event' ? 0.34 : 0.08);
    const noise = (random() * 2 - 1) * profile.noise * noiseEnvelope(profile.type, progress);
    const pulse = cue === 'special' ? Math.sin(progress * Math.PI * 10) * 0.12 : 0;
    samples[index] = clamp((fundamental * 0.62 + harmonic + sub + noise + pulse) * envelope * profile.gain, -0.96, 0.96);
  }

  return samples;
}

function oscillator(type, phase) {
  const cycle = phase % 1;
  if (type === 'square') return cycle < 0.5 ? 1 : -1;
  if (type === 'saw') return cycle * 2 - 1;
  if (type === 'triangle') return 1 - 4 * Math.abs(cycle - 0.5);
  return Math.sin(cycle * Math.PI * 2);
}

function harmonicGain(type) {
  return {
    bell: 0.42,
    magic: 0.32,
    rune: 0.30,
    spark: 0.34,
    reveal: 0.28,
    metal: 0.22
  }[type] ?? 0.16;
}

function noiseEnvelope(type, progress) {
  if (type === 'blade' || type === 'heavy-blade' || type === 'scatter') return 1 - progress;
  if (type === 'cannon' || type === 'impact' || type === 'event') return Math.pow(1 - progress, 0.7);
  return 0.55 * (1 - progress);
}

async function writeCue(relativePath, samples) {
  const absolutePath = join(AUDIO_ROOT, relativePath);
  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, writeWav(samples));
}

function writeWav(samples) {
  const dataSize = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  samples.forEach((sample, index) => buffer.writeInt16LE(Math.round(clamp(sample, -1, 1) * 32767), 44 + index * 2));
  return buffer;
}

function getBus(category) {
  if (category === 'combat') return 'impact';
  if (category === 'ui' || category === 'progression') return 'ui';
  return 'event';
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function hash(value) {
  let result = 2166136261;
  for (const char of value) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
  return result >>> 0;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
