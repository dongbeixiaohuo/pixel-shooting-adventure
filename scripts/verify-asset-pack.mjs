import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { WEAPON_PRESENTATION_ORDER } from '../js/game/weapon-presentation-data.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const playerAtlas = await readJson('assets/sprites/player-weapons.json');
const iconAtlas = await readJson('assets/sprites/weapon-icons.json');
const reveals = (await readdir(join(ROOT, 'assets', 'reveals'))).filter((name) => name.endsWith('.png'));

assertCount('player frames', Object.keys(playerAtlas.frames).length, 75);
assertCount('weapon icons', Object.keys(iconAtlas.frames).length, 15);
assertCount('weapon reveals', reveals.length, 15);
for (const weaponId of WEAPON_PRESENTATION_ORDER) {
  if (!reveals.includes(`${weaponId}.png`)) throw new Error(`missing reveal: ${weaponId}`);
}

console.log(JSON.stringify({
  playerFrames: Object.keys(playerAtlas.frames).length,
  icons: Object.keys(iconAtlas.frames).length,
  reveals: reveals.length
}, null, 2));

async function readJson(path) {
  return JSON.parse(await readFile(join(ROOT, path), 'utf8'));
}

function assertCount(label, actual, expected) {
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, received ${actual}`);
}
