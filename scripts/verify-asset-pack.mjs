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
const backgroundPaletteLimit = backgroundManifest.pixelArt?.paletteLimit;
const finalCrown = PNG.sync.read(await readFile(join(ROOT, 'assets/sprites/final-crown-atlas.png')));
assertCount('crown atlas width', finalCrown.width, 1024);
assertCount('crown atlas height', finalCrown.height, 1024);
const crownSolid = [0, 0, 0, 0];
for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) {
  if (finalCrown.data[(y * 1024 + x) * 4 + 3] > 0) crownSolid[(y >= 512 ? 2 : 0) + (x >= 512 ? 1 : 0)]++;
}
if (crownSolid.some(count => count < 1000 || count > 512 * 512 * 0.75)) {
  throw new Error('crown atlas must contain four nonempty sprites with transparent padding');
}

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

if (
  backgroundManifest.version !== 4
  || backgroundManifest.pixelArt?.downsample !== 'area-average'
  || backgroundManifest.pixelArt?.centerTreatment !== 'low-pass-desaturate'
  || backgroundPaletteLimit !== 48
) {
  throw new Error('background manifest does not declare the release pixel-art pipeline');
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
    const colors = new Set();
    for (let index = 0; index < png.data.length; index += 4) {
      if (png.data[index + 3] > 0) opaquePixels += 1;
      colors.add(`${png.data[index]},${png.data[index + 1]},${png.data[index + 2]},${png.data[index + 3]}`);
    }
    if (opaquePixels !== png.width * png.height) {
      throw new Error(`${scene.id}: background does not cover the complete arena`);
    }
    if (colors.size > backgroundPaletteLimit) {
      throw new Error(`${scene.id}: background palette exceeds ${backgroundPaletteLimit} colors`);
    }
    const expectedBlocks = png.width / backgroundManifest.displayScale * png.height / backgroundManifest.displayScale;
    if (countSolidBlocks(png, backgroundManifest.displayScale) !== expectedBlocks) {
      throw new Error(`${scene.id}: background does not preserve its declared pixel grid`);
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
  backgroundPaletteLimit,
  gptBackgroundMasters,
  characterAtlases: CHARACTER_ATLAS_JOBS.length,
  characterFrames,
  finalCrownSprites: crownSolid.length
}, null, 2));

async function readJson(path) {
  return JSON.parse(await readFile(join(ROOT, path), 'utf8'));
}

function assertCount(label, actual, expected) {
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, received ${actual}`);
}

function countSolidBlocks(png, scale) {
  let blocks = 0;
  for (let y = 0; y < png.height; y += scale) {
    for (let x = 0; x < png.width; x += scale) {
      const first = (y * png.width + x) * 4;
      let solid = true;
      for (let offsetY = 0; offsetY < scale && solid; offsetY += 1) {
        for (let offsetX = 0; offsetX < scale && solid; offsetX += 1) {
          const index = ((y + offsetY) * png.width + x + offsetX) * 4;
          for (let channel = 0; channel < 4; channel += 1) {
            if (png.data[index + channel] !== png.data[first + channel]) solid = false;
          }
        }
      }
      if (solid) blocks += 1;
    }
  }
  return blocks;
}
