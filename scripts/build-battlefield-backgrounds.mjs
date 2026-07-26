import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BATTLEFIELD_BACKGROUND_KITS } from '../js/game/battlefield-background-data.js';
import {
  blitNearest,
  drawCircle,
  drawLine,
  drawPixelBorder,
  fillRect,
  setPixel,
  surface,
  writePng
} from './lib/png-surface.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const WIDTH = 400;
const HEIGHT = 300;
const OUTPUT_DIRECTORY = join(ROOT, 'assets', 'backgrounds');
const CONTACT_GAP = 8;
const scenes = [];

await mkdir(OUTPUT_DIRECTORY, { recursive: true });
await mkdir(join(ROOT, 'output'), { recursive: true });

for (const stage of BATTLEFIELD_BACKGROUND_KITS.thorn_court.stages) {
  const scene = buildThornCourtScene(stage.stage);
  scenes.push(scene);
  await writePng(join(ROOT, stage.asset), scene);
}

await writeFile(join(OUTPUT_DIRECTORY, 'manifest.json'), `${JSON.stringify({
  version: 1,
  frameWidth: WIDTH,
  frameHeight: HEIGHT,
  displayScale: 2,
  kits: {
    thorn_court: BATTLEFIELD_BACKGROUND_KITS.thorn_court.stages.map((stage) => ({
      id: stage.id,
      stage: stage.stage,
      asset: stage.asset
    }))
  }
}, null, 2)}\n`, 'utf8');

const contactSheet = buildContactSheet(scenes);
const contactSheetPath = join(ROOT, 'output', 'thorn-court-backgrounds.png');
await writePng(contactSheetPath, contactSheet);

console.log(JSON.stringify({
  kit: 'thorn_court',
  scenes: scenes.length,
  dimensions: `${WIDTH}x${HEIGHT}`,
  contactSheet: contactSheetPath
}, null, 2));

export function buildThornCourtScene(stage) {
  const target = surface(WIDTH, HEIGHT);
  drawForestFloor(target, stage);
  drawCanopy(target, stage);
  drawRootNetwork(target, stage);
  drawHuntingTrail(target, stage);

  if (stage >= 2) drawThornFence(target, stage);
  if (stage >= 3) drawSporeNursery(target, stage);
  if (stage >= 4) drawCrownApproach(target, stage);
  if (stage >= 5) drawBossArena(target);

  drawQuietCombatField(target);
  return target;
}

function drawForestFloor(target, stage) {
  fillRect(target, 0, 0, WIDTH, HEIGHT, '#061319');
  const floorColors = ['#08191a', '#0a1d1b', '#0b211c', '#0d2420'];
  for (let y = 0; y < HEIGHT; y += 12) {
    for (let x = 0; x < WIDTH; x += 12) {
      const noise = hash2d(x / 12, y / 12, stage);
      fillRect(target, x, y, 11, 11, floorColors[noise % floorColors.length]);
      if (noise % 7 === 0) fillRect(target, x + 3, y + 4, 2, 2, '#153329');
      if (noise % 11 === 0) fillRect(target, x + 8, y + 7, 1, 1, '#234337');
    }
  }

  for (let x = 18; x < WIDTH; x += 38) {
    const bend = (hash2d(x, stage, 7) % 9) - 4;
    drawLine(target, x, 0, x + bend, 28, '#102b24', 2);
    drawLine(target, x + 13, HEIGHT, x + 10 - bend, HEIGHT - 24, '#102b24', 2);
  }
}

function drawCanopy(target, stage) {
  const canopy = ['#04100f', '#061712', '#092019', '#0d2b20'];
  for (let index = 0; index < 28; index += 1) {
    const x = hash2d(index, stage, 11) % WIDTH;
    const radius = 8 + hash2d(index, stage, 17) % 15;
    const color = canopy[index % canopy.length];
    fillCircle(target, x, index % 2 === 0 ? 5 : HEIGHT - 6, radius, color);
  }
  for (let index = 0; index < 16; index += 1) {
    const y = 24 + hash2d(index, stage, 23) % (HEIGHT - 48);
    const radius = 7 + hash2d(index, stage, 29) % 12;
    fillCircle(target, index % 2 === 0 ? 3 : WIDTH - 4, y, radius, canopy[(index + 1) % canopy.length]);
  }
}

function drawRootNetwork(target, stage) {
  const root = stage >= 4 ? '#24442c' : '#17372b';
  const rootLight = stage >= 3 ? '#2c5940' : '#23503a';
  const roots = [
    [0, 50, 76, 32, 5],
    [0, 248, 86, 270, 5],
    [400, 44, 332, 28, 6],
    [400, 254, 326, 275, 6]
  ];
  for (const [x1, y1, x2, y2, width] of roots) {
    drawLine(target, x1, y1, x2, y2, root, width);
    drawLine(target, x1, y1, x2, y2, rootLight, 2);
  }
  for (let index = 0; index < 7 + stage; index += 1) {
    const side = index % 2;
    const y = 22 + index * 32;
    const reach = 26 + (index * 13 + stage * 7) % 34;
    drawLine(target, side ? WIDTH : 0, y, side ? WIDTH - reach : reach, y + (index % 3 - 1) * 14, root, 3);
  }
}

function drawHuntingTrail(target, stage) {
  const trail = stage >= 4 ? '#112421' : '#102823';
  drawLine(target, -12, 153, 105, 142, trail, 34);
  drawLine(target, 100, 142, 218, 159, trail, 32);
  drawLine(target, 214, 159, 412, 145, trail, 34);
  for (let x = 12; x < WIDTH; x += 28) {
    const y = 148 + Math.round(Math.sin((x + stage * 12) / 42) * 9);
    fillRect(target, x, y, 5, 2, '#1b3930');
  }
  drawCrownMarker(target, 358, 58, stage >= 4 ? '#ffcd54' : '#4c8f62', 1);
}

function drawThornFence(target, stage) {
  const fence = stage >= 4 ? '#4b5e32' : '#2f6846';
  const thorn = stage >= 4 ? '#ff9a54' : '#65e7a0';
  for (const y of [34, 266]) {
    drawLine(target, 42, y, 358, y + (y < 100 ? 4 : -4), fence, 3);
    for (let x = 54; x <= 350; x += 22) {
      const direction = y < 100 ? 1 : -1;
      drawLine(target, x, y, x - 5, y + direction * 8, thorn, 2);
      drawLine(target, x + 4, y, x + 9, y - direction * 7, fence, 2);
    }
  }
  drawThornArch(target, 324, 76, fence, thorn);
}

function drawSporeNursery(target, stage) {
  const vein = stage >= 4 ? '#4f793f' : '#246344';
  const sap = stage >= 4 ? '#ffcd54' : '#31d17f';
  const channels = [
    [22, 18, 104, 48],
    [378, 25, 306, 58],
    [28, 282, 106, 250],
    [374, 278, 300, 246]
  ];
  for (const [x1, y1, x2, y2] of channels) {
    drawLine(target, x1, y1, x2, y2, vein, 4);
    for (let step = 0; step <= 4; step += 1) {
      const t = step / 4;
      fillRect(target, Math.round(x1 + (x2 - x1) * t) - 1, Math.round(y1 + (y2 - y1) * t) - 1, 3, 3, sap);
    }
  }
  const pods = [[54, 66], [344, 75], [66, 232], [334, 224], [202, 25], [196, 274]];
  for (const [x, y] of pods) drawSporePod(target, x, y, sap, stage);
}

function drawCrownApproach(target, stage) {
  const hostileRoot = stage === 5 ? '#7c343a' : '#5a3035';
  const ember = stage === 5 ? '#ff6f5c' : '#b65b4f';
  drawLine(target, WIDTH, 94, 346, 112, hostileRoot, 7);
  drawLine(target, WIDTH, 210, 342, 190, hostileRoot, 7);
  for (let y = 98; y <= 210; y += 22) {
    drawLine(target, WIDTH - 18, y, WIDTH - 30, y - 8, ember, 2);
  }
  drawCrownMarker(target, 365, 150, '#ffcd54', 2);
  fillRect(target, 374, 112, 26, 76, '#08100f');
  drawLine(target, 378, 114, 378, 186, '#6f5e2b', 3);
}

function drawBossArena(target) {
  const centerX = WIDTH / 2;
  const centerY = HEIGHT / 2;
  for (const radius of [112, 116]) drawCircle(target, centerX, centerY, radius, radius === 112 ? '#31573b' : '#7c5e2d');
  for (let index = 0; index < 12; index += 1) {
    const angle = index / 12 * Math.PI * 2;
    const x = centerX + Math.cos(angle) * 115;
    const y = centerY + Math.sin(angle) * 115;
    fillRect(target, Math.round(x) - 2, Math.round(y) - 2, 5, 5, index % 3 === 0 ? '#ffcd54' : '#31d17f');
  }
  for (const [x, y] of [[74, 50], [326, 50], [74, 250], [326, 250]]) {
    drawArenaPylon(target, x, y);
  }
  drawCrownMarker(target, centerX, 39, '#ffcd54', 2);
  drawLine(target, 150, 150, 180, 150, '#274638', 2);
  drawLine(target, 220, 150, 250, 150, '#274638', 2);
}

function drawQuietCombatField(target) {
  const quiet = '#10231f';
  const pixels = [[116, 102], [282, 110], [152, 211], [246, 218], [198, 81], [91, 176], [308, 171]];
  for (const [x, y] of pixels) fillRect(target, x, y, 2, 2, quiet);
}

function drawThornArch(target, x, y, root, thorn) {
  drawLine(target, x - 18, y + 26, x - 18, y, root, 4);
  drawLine(target, x + 18, y + 26, x + 18, y, root, 4);
  drawLine(target, x - 18, y, x, y - 13, root, 4);
  drawLine(target, x, y - 13, x + 18, y, root, 4);
  for (const offset of [-13, 0, 13]) drawLine(target, x + offset, y - 7, x + offset - 4, y - 14, thorn, 2);
}

function drawSporePod(target, x, y, color, stage) {
  fillCircle(target, x, y, 7, '#0a1714');
  fillCircle(target, x, y, 5, stage >= 4 ? '#5c4930' : '#174c35');
  fillRect(target, x - 1, y - 4, 3, 3, color);
  fillRect(target, x - 4, y + 1, 3, 3, color);
  fillRect(target, x + 2, y + 1, 3, 3, color);
  drawLine(target, x, y + 6, x, y + 12, '#2b583d', 2);
}

function drawCrownMarker(target, x, y, color, scale) {
  drawLine(target, x - 8 * scale, y + 5 * scale, x - 10 * scale, y - 6 * scale, color, scale);
  drawLine(target, x - 10 * scale, y - 6 * scale, x - 3 * scale, y, color, scale);
  drawLine(target, x - 3 * scale, y, x, y - 10 * scale, color, scale);
  drawLine(target, x, y - 10 * scale, x + 4 * scale, y, color, scale);
  drawLine(target, x + 4 * scale, y, x + 10 * scale, y - 6 * scale, color, scale);
  drawLine(target, x + 10 * scale, y - 6 * scale, x + 8 * scale, y + 5 * scale, color, scale);
  drawLine(target, x - 8 * scale, y + 5 * scale, x + 8 * scale, y + 5 * scale, color, scale);
}

function drawArenaPylon(target, x, y) {
  fillRect(target, x - 8, y - 8, 16, 16, '#091511');
  drawPixelBorder(target, x - 8, y - 8, 16, 16, '#426b48');
  fillRect(target, x - 2, y - 2, 4, 4, '#ffcd54');
  drawLine(target, x, y + 8, x, y + 17, '#345a40', 3);
}

function fillCircle(target, centerX, centerY, radius, color) {
  const value = Number.parseInt(color.slice(1), 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  for (let y = -radius; y <= radius; y += 1) {
    for (let x = -radius; x <= radius; x += 1) {
      if (x * x + y * y <= radius * radius) setPixel(target, centerX + x, centerY + y, red, green, blue, 255);
    }
  }
}

function hash2d(x, y, seed) {
  let value = (Math.floor(x) * 374761393 + Math.floor(y) * 668265263 + seed * 1442695041) >>> 0;
  value = (value ^ (value >>> 13)) * 1274126177;
  return (value ^ (value >>> 16)) >>> 0;
}

function buildContactSheet(stageScenes) {
  const columns = 2;
  const rows = Math.ceil(stageScenes.length / columns);
  const target = surface(
    WIDTH * columns + CONTACT_GAP * (columns + 1),
    HEIGHT * rows + CONTACT_GAP * (rows + 1)
  );
  fillRect(target, 0, 0, target.width, target.height, '#040b0f');
  for (const [index, scene] of stageScenes.entries()) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = CONTACT_GAP + column * (WIDTH + CONTACT_GAP);
    const y = CONTACT_GAP + row * (HEIGHT + CONTACT_GAP);
    blitNearest(scene, target, 0, 0, WIDTH, HEIGHT, x, y, WIDTH, HEIGHT);
    drawPixelBorder(target, x, y, WIDTH, HEIGHT, index === 4 ? '#ffcd54' : '#31d17f');
  }
  return target;
}
