import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SHARED_AUDIO_CUES,
  SHARED_AUDIO_PROFILES,
  WEAPON_AUDIO_PROFILES
} from '../js/game/weapon-audio-data.js';
import { MUSIC_TRACK_LIST } from '../js/game/music-data.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const AUDIO_ROOT = join(ROOT, 'assets', 'audio');
const SAMPLE_RATE = 44100;
const manifest = { version: 2, format: { sampleRate: SAMPLE_RATE, channels: 1, bitsPerSample: 16 }, cues: {} };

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

for (const track of MUSIC_TRACK_LIST) {
  await writeCue(track.path, synthesizeMusic(track));
  manifest.cues[track.key] = {
    path: track.path,
    bus: 'music',
    loop: track.loop,
    gain: track.gain,
    bpm: track.bpm,
    title: track.title
  };
}

await writeFile(join(AUDIO_ROOT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({
  weaponCues: 45,
  sharedCues: 24,
  musicTracks: MUSIC_TRACK_LIST.length,
  total: Object.keys(manifest.cues).length
}, null, 2));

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

function synthesizeMusic(track) {
  const beatSeconds = 60 / track.bpm;
  const duration = track.bars * 4 * beatSeconds;
  const samples = new Float32Array(Math.ceil(duration * SAMPLE_RATE));
  const random = seededRandom(hash(track.key));

  for (let bar = 0; bar < track.bars; bar += 1) {
    const chord = track.chords[bar % track.chords.length];
    const barBeat = bar * 4;
    for (const note of chord) addMusicNote(samples, barBeat, 4, note, 'pad', track.style === 'ambient' ? 0.085 : 0.055, beatSeconds);
    addBassLine(samples, barBeat, chord, track.style, beatSeconds);
    addArpeggio(samples, barBeat, chord, track.style, beatSeconds);
    addRhythm(samples, barBeat, track.style, beatSeconds, random);
  }

  const edgeSamples = Math.min(Math.round(SAMPLE_RATE * 0.012), Math.floor(samples.length / 2));
  let peak = 0;
  for (let index = 0; index < samples.length; index += 1) {
    if (index < edgeSamples) samples[index] *= index / edgeSamples;
    if (index >= samples.length - edgeSamples) samples[index] *= (samples.length - index - 1) / edgeSamples;
    samples[index] = Math.tanh(samples[index] * 1.18);
    peak = Math.max(peak, Math.abs(samples[index]));
  }
  const scale = peak > 0 ? Math.min(1, 0.88 / peak) : 1;
  for (let index = 0; index < samples.length; index += 1) samples[index] *= scale;
  return samples;
}

function addBassLine(samples, barBeat, chord, style, beatSeconds) {
  const root = chord[0] - 12;
  const fifth = chord[Math.min(2, chord.length - 1)] - 12;
  const patterns = {
    ambient: [[0, 1.8, root], [2, 1.8, fifth]],
    drive: [[0, 0.72, root], [1, 0.72, root], [2, 0.72, fifth], [3, 0.72, root]],
    broken: [[0, 0.62, root], [0.75, 0.42, fifth], [2, 0.62, root], [2.75, 0.72, fifth]],
    precision: [[0, 0.42, root], [0.5, 0.42, fifth], [1.5, 0.42, root], [2, 0.42, root], [2.5, 0.42, fifth], [3.5, 0.42, root]],
    boss: Array.from({ length: 8 }, (_, index) => [index * 0.5, 0.38, index % 3 === 0 ? fifth : root]),
    lament: [[0, 1.7, root], [2, 1.7, fifth]]
  };
  for (const [offset, length, note] of patterns[style]) {
    addMusicNote(samples, barBeat + offset, length, note, 'bass', style === 'boss' ? 0.18 : 0.14, beatSeconds);
  }
}

function addArpeggio(samples, barBeat, chord, style, beatSeconds) {
  const step = style === 'ambient' || style === 'lament' ? 1 : style === 'precision' || style === 'boss' ? 0.25 : 0.5;
  const gain = style === 'ambient' ? 0.045 : style === 'lament' ? 0.035 : style === 'boss' ? 0.09 : 0.07;
  const pattern = style === 'broken' ? [0, 2, 1, 2, 0, 1, 2, 1] : [0, 1, 2, 1, 0, 2, 1, 2];
  const count = Math.round(4 / step);
  for (let index = 0; index < count; index += 1) {
    const note = chord[pattern[index % pattern.length]] + (style === 'boss' ? 24 : 12);
    addMusicNote(samples, barBeat + index * step, step * 0.72, note, style === 'ambient' ? 'bell' : 'lead', gain, beatSeconds);
  }
}

function addRhythm(samples, barBeat, style, beatSeconds, random) {
  if (style === 'ambient') {
    for (let beat = 0; beat < 4; beat += 1) addTick(samples, (barBeat + beat) * beatSeconds, beat === 0 ? 0.035 : 0.018);
    return;
  }
  if (style === 'lament') {
    addKick(samples, barBeat * beatSeconds, 0.09);
    addTick(samples, (barBeat + 2) * beatSeconds, 0.022);
    return;
  }

  const kickBeats = style === 'boss'
    ? [0, 1.5, 2, 2.75, 3.5]
    : style === 'broken' ? [0, 1.75, 2.5] : [0, 2, 3.5];
  for (const beat of kickBeats) addKick(samples, (barBeat + beat) * beatSeconds, style === 'boss' ? 0.25 : 0.2);
  for (const beat of [1, 3]) addSnare(samples, (barBeat + beat) * beatSeconds, style === 'boss' ? 0.18 : 0.14, random);

  const hatStep = style === 'precision' || style === 'boss' ? 0.25 : 0.5;
  for (let beat = 0; beat < 4; beat += hatStep) {
    addHat(samples, (barBeat + beat) * beatSeconds, beat % 1 === 0 ? 0.055 : 0.032, random);
  }
}

function addMusicNote(samples, startBeat, lengthBeats, midi, instrument, gain, beatSeconds) {
  const start = Math.max(0, Math.round(startBeat * beatSeconds * SAMPLE_RATE));
  const count = Math.min(samples.length - start, Math.round(lengthBeats * beatSeconds * SAMPLE_RATE));
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  const duration = count / SAMPLE_RATE;
  const attack = instrument === 'pad' ? Math.min(0.18, duration * 0.2) : 0.006;
  const release = instrument === 'pad' ? Math.min(0.24, duration * 0.28) : Math.min(0.06, duration * 0.35);

  for (let index = 0; index < count; index += 1) {
    const t = index / SAMPLE_RATE;
    const progress = index / Math.max(1, count - 1);
    const attackEnvelope = Math.min(1, t / Math.max(0.001, attack));
    const releaseEnvelope = Math.min(1, (duration - t) / Math.max(0.001, release));
    let envelope = attackEnvelope * releaseEnvelope;
    if (instrument === 'lead' || instrument === 'bell') envelope *= Math.exp(-progress * (instrument === 'bell' ? 3.8 : 2.1));
    const phase = frequency * t + Math.sin(t * Math.PI * 2 * 5.2) * (instrument === 'pad' ? 0.003 : 0.0008);
    const cycle = phase % 1;
    const sine = Math.sin(phase * Math.PI * 2);
    const triangle = 1 - 4 * Math.abs(cycle - 0.5);
    const pulse = cycle < 0.32 ? 1 : -1;
    const value = instrument === 'pad'
      ? sine * 0.66 + Math.sin(phase * Math.PI * 4.004) * 0.22 + triangle * 0.12
      : instrument === 'bass'
        ? triangle * 0.72 + sine * 0.28
        : instrument === 'bell'
          ? sine * 0.68 + Math.sin(phase * Math.PI * 4.01) * 0.24 + Math.sin(phase * Math.PI * 6.02) * 0.08
          : pulse * 0.54 + sine * 0.46;
    samples[start + index] += value * envelope * gain;
  }
}

function addKick(samples, startSeconds, gain) {
  const start = Math.round(startSeconds * SAMPLE_RATE);
  const count = Math.min(samples.length - start, Math.round(SAMPLE_RATE * 0.22));
  let phase = 0;
  for (let index = 0; index < count; index += 1) {
    const t = index / SAMPLE_RATE;
    const frequency = 46 + 118 * Math.exp(-t * 23);
    phase += frequency / SAMPLE_RATE;
    samples[start + index] += Math.sin(phase * Math.PI * 2) * Math.exp(-t * 16) * gain;
  }
}

function addSnare(samples, startSeconds, gain, random) {
  const start = Math.round(startSeconds * SAMPLE_RATE);
  const count = Math.min(samples.length - start, Math.round(SAMPLE_RATE * 0.16));
  for (let index = 0; index < count; index += 1) {
    const t = index / SAMPLE_RATE;
    const noise = random() * 2 - 1;
    const tone = Math.sin(t * Math.PI * 2 * 176);
    samples[start + index] += (noise * 0.78 + tone * 0.22) * Math.exp(-t * 24) * gain;
  }
}

function addHat(samples, startSeconds, gain, random) {
  const start = Math.round(startSeconds * SAMPLE_RATE);
  const count = Math.min(samples.length - start, Math.round(SAMPLE_RATE * 0.052));
  let previous = 0;
  for (let index = 0; index < count; index += 1) {
    const t = index / SAMPLE_RATE;
    const noise = random() * 2 - 1;
    const high = noise - previous * 0.84;
    previous = noise;
    samples[start + index] += high * Math.exp(-t * 58) * gain;
  }
}

function addTick(samples, startSeconds, gain) {
  const start = Math.round(startSeconds * SAMPLE_RATE);
  const count = Math.min(samples.length - start, Math.round(SAMPLE_RATE * 0.045));
  for (let index = 0; index < count; index += 1) {
    const t = index / SAMPLE_RATE;
    samples[start + index] += Math.sin(t * Math.PI * 2 * 1280) * Math.exp(-t * 75) * gain;
  }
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
