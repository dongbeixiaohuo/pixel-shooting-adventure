import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

import { BATTLEFIELD_BACKGROUND_KITS } from '../js/game/battlefield-background-data.js';
import { WEAPON_PRESENTATION_ORDER } from '../js/game/weapon-presentation-data.js';
import { CHARACTER_ATLAS_JOBS } from './character-atlas-config.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const playerAtlas = await readJson('assets/sprites/player-weapons.json');
const iconAtlas = await readJson('assets/sprites/weapon-icons.json');
const reveals = (await readdir(join(ROOT, 'assets', 'reveals'))).filter((name) => name.endsWith('.png'));
const audioManifest = await readJson('assets/audio/manifest.json');
const backgroundManifest = await readJson('assets/backgrounds/manifest.json');

assertCount('player frames', Object.keys(playerAtlas.frames).length, 75);
assertCount('weapon icons', Object.keys(iconAtlas.frames).length, 15);
assertCount('weapon reveals', reveals.length, 15);
for (const weaponId of WEAPON_PRESENTATION_ORDER) {
  if (!reveals.includes(`${weaponId}.png`)) throw new Error(`missing reveal: ${weaponId}`);
}
assertCount('audio cues', Object.keys(audioManifest.cues).length, 75);
const musicEntries = Object.entries(audioManifest.cues).filter(([key]) => key.startsWith('music:'));
assertCount('music tracks', musicEntries.length, 6);
for (const [key, entry] of Object.entries(audioManifest.cues)) {
  const bytes = await readFile(join(ROOT, 'assets', 'audio', entry.path));
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`invalid WAV: ${key}`);
  }
  if (bytes.readUInt16LE(22) !== 1 || bytes.readUInt32LE(24) !== 44100 || bytes.readUInt16LE(34) !== 16) {
    throw new Error(`invalid WAV format: ${key}`);
  }
  if (key.startsWith('music:')) {
    const durationSeconds = bytes.readUInt32LE(40) / bytes.readUInt32LE(28);
    if (entry.bus !== 'music' || entry.loop !== true || durationSeconds < 12) {
      throw new Error(`invalid music track metadata: ${key}`);
    }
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

let backgroundScenes = 0;
let gptBackgroundMasters = 0;
for (const [kitId, kit] of Object.entries(BATTLEFIELD_BACKGROUND_KITS)) {
  const manifestKit = backgroundManifest.kits?.[kitId];
  const manifestStages = Array.isArray(manifestKit) ? manifestKit : manifestKit?.scenes;
  if (!Array.isArray(manifestStages) || manifestStages.length !== kit.stages.length) {
    throw new Error(`${kitId}: background manifest does not match runtime stages`);
  }
  if (!Array.isArray(manifestKit)) {
    if (manifestKit.source !== 'gpt-image-master-sheet') {
      throw new Error(`${kitId}: expected GPT Image background source, received ${manifestKit.source}`);
    }
    const master = PNG.sync.read(await readFile(join(ROOT, manifestKit.masterAsset)));
    if (master.width % 3 !== 0 || master.height % 2 !== 0) {
      throw new Error(`${kitId}: GPT master is not a valid 3x2 sheet`);
    }
    gptBackgroundMasters += 1;
  }
  for (const scene of kit.stages) {
    const manifestScene = manifestStages.find((entry) => entry.id === scene.id);
    if (manifestScene?.asset !== scene.asset) {
      throw new Error(`${scene.id}: background manifest asset differs from runtime data`);
    }
    const png = PNG.sync.read(await readFile(join(ROOT, scene.asset)));
    if (png.width !== backgroundManifest.frameWidth || png.height !== backgroundManifest.frameHeight) {
      throw new Error(`${scene.id}: invalid background dimensions ${png.width}x${png.height}`);
    }
    let opaquePixels = 0;
    for (let index = 3; index < png.data.length; index += 4) {
      if (png.data[index] > 0) opaquePixels += 1;
    }
    if (opaquePixels !== png.width * png.height) {
      throw new Error(`${scene.id}: background does not cover the complete arena`);
    }
    backgroundScenes += 1;
  }
}

console.log(JSON.stringify({
  playerFrames: Object.keys(playerAtlas.frames).length,
  icons: Object.keys(iconAtlas.frames).length,
  reveals: reveals.length,
  audioCues: Object.keys(audioManifest.cues).length,
  musicTracks: musicEntries.length,
  backgroundKits: Object.keys(BATTLEFIELD_BACKGROUND_KITS).length,
  backgroundScenes,
  gptBackgroundMasters,
  characterAtlases: CHARACTER_ATLAS_JOBS.length,
  characterFrames
}, null, 2));

async function readJson(path) {
  return JSON.parse(await readFile(join(ROOT, path), 'utf8'));
}

function assertCount(label, actual, expected) {
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, received ${actual}`);
}
