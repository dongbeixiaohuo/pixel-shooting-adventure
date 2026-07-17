import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

import { WEAPON_PRESENTATION_ORDER } from '../js/game/weapon-presentation-data.js';
import { CHARACTER_ATLAS_JOBS } from './character-atlas-config.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const playerAtlas = await readJson('assets/sprites/player-weapons.json');
const iconAtlas = await readJson('assets/sprites/weapon-icons.json');
const reveals = (await readdir(join(ROOT, 'assets', 'reveals'))).filter((name) => name.endsWith('.png'));
const audioManifest = await readJson('assets/audio/manifest.json');

assertCount('player frames', Object.keys(playerAtlas.frames).length, 75);
assertCount('weapon icons', Object.keys(iconAtlas.frames).length, 15);
assertCount('weapon reveals', reveals.length, 15);
for (const weaponId of WEAPON_PRESENTATION_ORDER) {
  if (!reveals.includes(`${weaponId}.png`)) throw new Error(`missing reveal: ${weaponId}`);
}
assertCount('audio cues', Object.keys(audioManifest.cues).length, 69);
for (const [key, entry] of Object.entries(audioManifest.cues)) {
  const bytes = await readFile(join(ROOT, 'assets', 'audio', entry.path));
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`invalid WAV: ${key}`);
  }
  if (bytes.readUInt16LE(22) !== 1 || bytes.readUInt32LE(24) !== 44100 || bytes.readUInt16LE(34) !== 16) {
    throw new Error(`invalid WAV format: ${key}`);
  }
}

let characterFrames = 0;
for (const job of CHARACTER_ATLAS_JOBS) {
  const png = PNG.sync.read(await readFile(join(ROOT, job.output)));
  const metadata = await readJson(job.metadata);
  const expectedWidth = job.spec.columns * job.spec.frameWidth;
  const expectedHeight = job.spec.rows * job.spec.frameHeight;
  if (png.width !== expectedWidth || png.height !== expectedHeight) {
    throw new Error(
      `${job.key}: expected ${expectedWidth}x${expectedHeight}, received ${png.width}x${png.height}`
    );
  }
  const expectedStates = Object.keys(job.spec.states);
  if (JSON.stringify(Object.keys(metadata.states)) !== JSON.stringify(expectedStates)) {
    throw new Error(`${job.key}: metadata state order differs from runtime manifest`);
  }
  for (const [frameKey, frame] of Object.entries(metadata.frames)) {
    if (
      frame.x < 0
      || frame.y < 0
      || frame.x + frame.w > png.width
      || frame.y + frame.h > png.height
    ) {
      throw new Error(`${job.key}:${frameKey} exceeds atlas bounds`);
    }
    characterFrames += 1;
  }
}

console.log(JSON.stringify({
  playerFrames: Object.keys(playerAtlas.frames).length,
  icons: Object.keys(iconAtlas.frames).length,
  reveals: reveals.length,
  audioCues: Object.keys(audioManifest.cues).length,
  characterAtlases: CHARACTER_ATLAS_JOBS.length,
  characterFrames
}, null, 2));

async function readJson(path) {
  return JSON.parse(await readFile(join(ROOT, path), 'utf8'));
}

function assertCount(label, actual, expected) {
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, received ${actual}`);
}
