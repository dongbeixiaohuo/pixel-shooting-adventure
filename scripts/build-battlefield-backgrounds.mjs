import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PNG } from 'pngjs';

import { BATTLEFIELD_BACKGROUND_LIST } from '../js/game/battlefield-background-data.js';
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
const GPT_ART_WIDTH = 200;
const GPT_ART_HEIGHT = 150;
const GPT_PALETTE_LIMIT = 48;
const OUTPUT_DIRECTORY = join(ROOT, 'assets', 'backgrounds');
const GPT_SOURCE_DIRECTORY = join(ROOT, 'assets', 'source', 'backgrounds', 'gpt');
const CONTACT_SCALE = 0.5;
const CONTACT_GAP = 6;
const scenesByKit = new Map();
const sourceByKit = new Map();

await mkdir(OUTPUT_DIRECTORY, { recursive: true });
await mkdir(join(ROOT, 'output'), { recursive: true });

for (const kit of BATTLEFIELD_BACKGROUND_LIST) {
  const master = await loadGptMaster(kit);
  const scenes = [];
  for (const scene of kit.stages) {
    const target = master ? buildGptBattlefieldScene(master, scene.stage) : buildBattlefieldScene(kit, scene);
    scenes.push(target);
    await writePng(join(ROOT, scene.asset), target);
  }
  scenesByKit.set(kit.ecosystemId, scenes);
  sourceByKit.set(kit.ecosystemId, master ? 'gpt-image-master-sheet' : 'procedural-fallback');
}

await writeFile(join(OUTPUT_DIRECTORY, 'manifest.json'), `${JSON.stringify({
  version: 4,
  frameWidth: WIDTH,
  frameHeight: HEIGHT,
  displayScale: 2,
  pixelArt: {
    logicalWidth: GPT_ART_WIDTH,
    logicalHeight: GPT_ART_HEIGHT,
    paletteLimit: GPT_PALETTE_LIMIT,
    downsample: 'area-average',
    centerTreatment: 'low-pass-desaturate'
  },
  kits: Object.fromEntries(BATTLEFIELD_BACKGROUND_LIST.map((kit) => [
    kit.ecosystemId,
    {
      source: sourceByKit.get(kit.ecosystemId),
      masterAsset: `assets/source/backgrounds/gpt/${kit.assetPrefix}-master.png`,
      scenes: kit.stages.map((scene) => ({ id: scene.id, stage: scene.stage, asset: scene.asset }))
    }
  ]))
}, null, 2)}\n`, 'utf8');

const campaignSheet = buildCampaignContactSheet(scenesByKit);
const campaignSheetPath = join(ROOT, 'output', 'battlefield-backgrounds.png');
await writePng(campaignSheetPath, campaignSheet);

const thornSheet = buildKitContactSheet(scenesByKit.get('thorn_court'));
await writePng(join(ROOT, 'output', 'thorn-court-backgrounds.png'), thornSheet);

console.log(JSON.stringify({
  kits: BATTLEFIELD_BACKGROUND_LIST.length,
  scenes: BATTLEFIELD_BACKGROUND_LIST.length * 5,
  dimensions: `${WIDTH}x${HEIGHT}`,
  gptImageKits: [...sourceByKit.values()].filter((source) => source === 'gpt-image-master-sheet').length,
  contactSheet: campaignSheetPath
}, null, 2));

async function loadGptMaster(kit) {
  const path = join(GPT_SOURCE_DIRECTORY, `${kit.assetPrefix}-master.png`);
  try {
    const png = PNG.sync.read(await readFile(path));
    if (png.width % 3 !== 0 || png.height % 2 !== 0) {
      throw new Error(`${kit.ecosystemId} GPT master must use a 3x2 grid, received ${png.width}x${png.height}`);
    }
    return { width: png.width, height: png.height, pixels: png.data };
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

export function buildGptBattlefieldScene(master, stage) {
  const index = Math.max(0, Math.min(4, Math.floor(stage) - 1));
  const cellWidth = Math.floor(master.width / 3);
  const cellHeight = Math.floor(master.height / 2);
  const column = index % 3;
  const row = Math.floor(index / 3);
  const inset = Math.max(4, Math.round(Math.min(cellWidth, cellHeight) / 85));
  const availableWidth = cellWidth - inset * 2;
  const availableHeight = cellHeight - inset * 2;
  let cropWidth = availableWidth;
  let cropHeight = Math.round(cropWidth * 3 / 4);

  if (cropHeight > availableHeight) {
    cropHeight = availableHeight;
    cropWidth = Math.round(cropHeight * 4 / 3);
  }

  const sourceX = column * cellWidth + inset + Math.floor((availableWidth - cropWidth) / 2);
  const sourceY = row * cellHeight + inset + Math.floor((availableHeight - cropHeight) / 2);
  const reduced = downsampleArea(master, sourceX, sourceY, cropWidth, cropHeight, GPT_ART_WIDTH, GPT_ART_HEIGHT);
  const readable = applyCenterReadability(reduced);
  const pixelArt = quantizeSurface(readable, GPT_PALETTE_LIMIT);
  const target = surface(WIDTH, HEIGHT);
  blitNearest(pixelArt, target, 0, 0, GPT_ART_WIDTH, GPT_ART_HEIGHT, 0, 0, WIDTH, HEIGHT);
  return target;
}

function downsampleArea(source, sx, sy, sw, sh, width, height) {
  const target = surface(width, height);
  const scaleX = sw / width;
  const scaleY = sh / height;

  for (let y = 0; y < height; y += 1) {
    const sourceTop = sy + y * scaleY;
    const sourceBottom = sy + (y + 1) * scaleY;
    const firstY = Math.floor(sourceTop);
    const lastY = Math.ceil(sourceBottom);

    for (let x = 0; x < width; x += 1) {
      const sourceLeft = sx + x * scaleX;
      const sourceRight = sx + (x + 1) * scaleX;
      const firstX = Math.floor(sourceLeft);
      const lastX = Math.ceil(sourceRight);
      const totals = [0, 0, 0, 0];
      let totalWeight = 0;

      for (let sourceY = firstY; sourceY < lastY; sourceY += 1) {
        const overlapY = Math.max(0, Math.min(sourceBottom, sourceY + 1) - Math.max(sourceTop, sourceY));
        for (let sourceX = firstX; sourceX < lastX; sourceX += 1) {
          const overlapX = Math.max(0, Math.min(sourceRight, sourceX + 1) - Math.max(sourceLeft, sourceX));
          const weight = overlapX * overlapY;
          if (weight <= 0) continue;
          const sourceIndex = (sourceY * source.width + sourceX) * 4;
          for (let channel = 0; channel < 4; channel += 1) totals[channel] += source.pixels[sourceIndex + channel] * weight;
          totalWeight += weight;
        }
      }

      const targetIndex = (y * width + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        target.pixels[targetIndex + channel] = Math.round(totals[channel] / totalWeight);
      }
    }
  }

  return target;
}

function applyCenterReadability(source) {
  const blurred = boxBlur(source, 1);
  const target = surface(source.width, source.height);

  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      const index = (y * source.width + x) * 4;
      const normalizedX = (x + 0.5 - source.width / 2) / (source.width * 0.43);
      const normalizedY = (y + 0.5 - source.height / 2) / (source.height * 0.43);
      const distance = Math.sqrt(normalizedX * normalizedX + normalizedY * normalizedY);
      const centerRatio = smoothstep(clamp((1.08 - distance) / 0.46, 0, 1));
      const blurRatio = centerRatio * 0.42;
      const red = mixNumber(source.pixels[index], blurred.pixels[index], blurRatio);
      const green = mixNumber(source.pixels[index + 1], blurred.pixels[index + 1], blurRatio);
      const blue = mixNumber(source.pixels[index + 2], blurred.pixels[index + 2], blurRatio);
      const lightness = red * 0.2126 + green * 0.7152 + blue * 0.0722;
      const saturation = 1 - centerRatio * 0.18;
      const brightness = 1 - centerRatio * 0.06;

      target.pixels[index] = Math.round((lightness + (red - lightness) * saturation) * brightness);
      target.pixels[index + 1] = Math.round((lightness + (green - lightness) * saturation) * brightness);
      target.pixels[index + 2] = Math.round((lightness + (blue - lightness) * saturation) * brightness);
      target.pixels[index + 3] = source.pixels[index + 3];
    }
  }

  return target;
}

function boxBlur(source, radius) {
  const target = surface(source.width, source.height);
  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      const totals = [0, 0, 0, 0];
      let count = 0;
      for (let offsetY = -radius; offsetY <= radius; offsetY += 1) {
        const sampleY = clamp(y + offsetY, 0, source.height - 1);
        for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
          const sampleX = clamp(x + offsetX, 0, source.width - 1);
          const sourceIndex = (sampleY * source.width + sampleX) * 4;
          for (let channel = 0; channel < 4; channel += 1) totals[channel] += source.pixels[sourceIndex + channel];
          count += 1;
        }
      }
      const targetIndex = (y * source.width + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) target.pixels[targetIndex + channel] = Math.round(totals[channel] / count);
    }
  }
  return target;
}

function quantizeSurface(source, paletteLimit) {
  const palette = buildMedianCutPalette(source, paletteLimit);
  const target = surface(source.width, source.height);

  for (let index = 0; index < source.pixels.length; index += 4) {
    const nearest = findNearestPaletteColor(
      source.pixels[index],
      source.pixels[index + 1],
      source.pixels[index + 2],
      palette
    );
    target.pixels[index] = nearest[0];
    target.pixels[index + 1] = nearest[1];
    target.pixels[index + 2] = nearest[2];
    target.pixels[index + 3] = source.pixels[index + 3];
  }

  return target;
}

function buildMedianCutPalette(source, paletteLimit) {
  const histogram = new Map();
  for (let index = 0; index < source.pixels.length; index += 4) {
    const red = source.pixels[index];
    const green = source.pixels[index + 1];
    const blue = source.pixels[index + 2];
    const key = (red >> 3) << 10 | (green >> 3) << 5 | (blue >> 3);
    const entry = histogram.get(key) ?? { red: 0, green: 0, blue: 0, count: 0 };
    entry.red += red;
    entry.green += green;
    entry.blue += blue;
    entry.count += 1;
    histogram.set(key, entry);
  }

  const points = [...histogram.values()].map((entry) => ({
    red: entry.red / entry.count,
    green: entry.green / entry.count,
    blue: entry.blue / entry.count,
    count: entry.count
  }));
  const boxes = [points];

  while (boxes.length < paletteLimit) {
    let selectedIndex = -1;
    let selectedScore = -1;
    for (let index = 0; index < boxes.length; index += 1) {
      if (boxes[index].length < 2) continue;
      const bounds = getColorBounds(boxes[index]);
      const population = boxes[index].reduce((sum, point) => sum + point.count, 0);
      const score = Math.max(bounds.redRange, bounds.greenRange, bounds.blueRange) * Math.sqrt(population);
      if (score > selectedScore) {
        selectedIndex = index;
        selectedScore = score;
      }
    }
    if (selectedIndex < 0) break;
    const [left, right] = splitColorBox(boxes[selectedIndex]);
    boxes.splice(selectedIndex, 1, left, right);
  }

  return boxes.map((box) => {
    const total = box.reduce((sum, point) => sum + point.count, 0);
    return [
      Math.round(box.reduce((sum, point) => sum + point.red * point.count, 0) / total),
      Math.round(box.reduce((sum, point) => sum + point.green * point.count, 0) / total),
      Math.round(box.reduce((sum, point) => sum + point.blue * point.count, 0) / total)
    ];
  });
}

function getColorBounds(points) {
  let redMin = 255;
  let redMax = 0;
  let greenMin = 255;
  let greenMax = 0;
  let blueMin = 255;
  let blueMax = 0;
  for (const point of points) {
    redMin = Math.min(redMin, point.red);
    redMax = Math.max(redMax, point.red);
    greenMin = Math.min(greenMin, point.green);
    greenMax = Math.max(greenMax, point.green);
    blueMin = Math.min(blueMin, point.blue);
    blueMax = Math.max(blueMax, point.blue);
  }
  return {
    redRange: redMax - redMin,
    greenRange: greenMax - greenMin,
    blueRange: blueMax - blueMin
  };
}

function splitColorBox(points) {
  const bounds = getColorBounds(points);
  const channel = bounds.greenRange >= bounds.redRange && bounds.greenRange >= bounds.blueRange
    ? 'green'
    : bounds.redRange >= bounds.blueRange ? 'red' : 'blue';
  const sorted = [...points].sort((left, right) => left[channel] - right[channel]);
  const total = sorted.reduce((sum, point) => sum + point.count, 0);
  let population = 0;
  let splitIndex = 1;
  for (; splitIndex < sorted.length; splitIndex += 1) {
    population += sorted[splitIndex - 1].count;
    if (population >= total / 2) break;
  }
  splitIndex = clamp(splitIndex, 1, sorted.length - 1);
  return [sorted.slice(0, splitIndex), sorted.slice(splitIndex)];
}

function findNearestPaletteColor(red, green, blue, palette) {
  let nearest = palette[0];
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const color of palette) {
    const redDelta = red - color[0];
    const greenDelta = green - color[1];
    const blueDelta = blue - color[2];
    const distance = redDelta * redDelta * 0.8 + greenDelta * greenDelta * 1.35 + blueDelta * blueDelta * 0.65;
    if (distance < nearestDistance) {
      nearest = color;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function smoothstep(value) {
  return value * value * (3 - 2 * value);
}

function mixNumber(left, right, ratio) {
  return left + (right - left) * ratio;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function buildBattlefieldScene(kit, scene) {
  const target = surface(WIDTH, HEIGHT);
  drawBaseMaterial(target, kit, scene);
  drawArenaLane(target, kit, scene);
  getArtDrawer(kit.motif)(target, scene);
  drawReadabilityNoise(target, scene);
  return target;
}

function getArtDrawer(motif) {
  return {
    thorn_grove: drawThornGrove,
    heartwood_chamber: drawHeartwoodChamber,
    heliostat_desert: drawHeliostatDesert,
    furnace_ledger: drawFurnaceLedger,
    drowned_anchor_station: drawAnchorStation,
    whalebone_archive: drawWhaleboneArchive,
    split_observatory: drawSplitObservatory,
    fault_gate_fortress: drawFaultGateFortress,
    obsidian_crucible: drawObsidianCrucible,
    broken_command_center: drawCommandCenter,
    prism_void_palace: drawNullPalace
  }[motif];
}

function drawBaseMaterial(target, kit, scene) {
  const p = kit.palette;
  fillRect(target, 0, 0, WIDTH, HEIGHT, p.dark);
  const colors = [
    p.base,
    mix(p.base, p.material, 0.12),
    mix(p.base, p.material, 0.2),
    mix(p.base, p.material, 0.28),
    mix(p.base, p.quiet, 0.35),
    mix(p.base, p.structure, 0.13),
    mix(p.quiet, p.material, 0.16),
    mix(p.base, p.accent, 0.06)
  ];
  const tile = 10 + kit.motionSeed % 4;
  for (let y = 0; y < HEIGHT; y += tile) {
    for (let x = 0; x < WIDTH; x += tile) {
      const noise = hash2d(x / tile, y / tile, kit.motionSeed * 17 + scene.stage);
      fillRect(target, x, y, tile - 1, tile - 1, colors[noise % colors.length]);
      if (noise % 13 === 0) fillRect(target, x + 2, y + 3, 2, 2, mix(p.material, p.accent, 0.2));
    }
  }
  drawMaterialPattern(target, kit, scene);
}

function drawMaterialPattern(target, kit, scene) {
  const p = kit.palette;
  switch (kit.motif) {
    case 'thorn_grove':
      drawOrganicBoundary(target, p, scene.stage);
      break;
    case 'heartwood_chamber':
      for (const radius of [56, 92, 132, 176]) drawCircle(target, 200, 150, radius, mix(p.structure, p.base, 0.55));
      drawOrganicBoundary(target, p, scene.stage + 2);
      break;
    case 'heliostat_desert':
      for (let y = 24; y < HEIGHT; y += 42) drawLine(target, 0, y, WIDTH, y + 10, mix(p.material, p.base, 0.45), 3);
      scatterPixels(target, p.secondary, 34, scene.stage * 19, 2, true);
      break;
    case 'furnace_ledger':
      drawPanelFloor(target, p, 48, 38, scene.stage);
      break;
    case 'drowned_anchor_station':
      for (let x = 18; x < WIDTH; x += 28) drawLine(target, x, 0, x, HEIGHT, mix(p.structure, p.base, 0.62), 2);
      for (let y = 34; y < HEIGHT; y += 58) drawLine(target, 0, y, WIDTH, y, mix(p.material, p.base, 0.55), 2);
      break;
    case 'whalebone_archive':
      for (let y = 20; y < HEIGHT; y += 28) drawWave(target, y, p.structure, 3 + scene.stage);
      scatterPixels(target, p.secondary, 24, scene.stage * 23, 1, true);
      break;
    case 'split_observatory':
      for (let y = 12; y < HEIGHT / 2; y += 26) drawLine(target, 0, y, WIDTH, y + 5, mix(p.base, p.accent, 0.18), 2);
      for (let y = HEIGHT / 2 + 12; y < HEIGHT; y += 26) drawLine(target, 0, y, WIDTH, y - 5, mix(p.base, p.secondary, 0.18), 2);
      scatterPixels(target, p.accent, 42, scene.stage * 29, 1, false);
      scatterPixels(target, p.secondary, 42, scene.stage * 31, 1, false);
      break;
    case 'fault_gate_fortress':
      drawStoneFloor(target, p, scene.stage);
      break;
    case 'obsidian_crucible':
      drawObsidianFloor(target, p, scene.stage);
      break;
    case 'broken_command_center':
      drawPanelFloor(target, p, 56, 44, scene.stage);
      drawCircuitFloor(target, p, scene.stage);
      break;
    case 'prism_void_palace':
      drawMirrorFloor(target, p, scene.stage);
      break;
  }
}

function drawArenaLane(target, kit, scene) {
  const p = kit.palette;
  switch (kit.motif) {
    case 'heartwood_chamber':
    case 'split_observatory':
      fillCircle(target, 200, 150, 54, p.quiet);
      drawCircle(target, 200, 150, 58, mix(p.quiet, p.structure, 0.3));
      break;
    case 'heliostat_desert':
      drawLine(target, -20, 214, 420, 92, p.quiet, 34);
      break;
    case 'furnace_ledger':
    case 'broken_command_center':
      fillRect(target, 42, 118, 316, 64, p.quiet);
      drawPixelBorder(target, 42, 118, 316, 64, mix(p.quiet, p.structure, 0.32));
      break;
    case 'drowned_anchor_station':
    case 'fault_gate_fortress':
      fillRect(target, 0, 128, WIDTH, 44, p.quiet);
      break;
    case 'whalebone_archive':
      drawLine(target, -10, 150, 90, 139, p.quiet, 30);
      drawLine(target, 88, 139, 220, 161, p.quiet, 30);
      drawLine(target, 218, 161, 410, 146, p.quiet, 30);
      break;
    case 'obsidian_crucible':
      drawLine(target, -20, 168, 160, 138, p.quiet, 32);
      drawLine(target, 156, 138, 420, 165, p.quiet, 32);
      break;
    case 'prism_void_palace':
      drawDiamond(target, 200, 150, 108, 72, p.quiet, true);
      break;
    default:
      drawLine(target, -12, 153, 105, 142, p.quiet, 34);
      drawLine(target, 100, 142, 218, 159, p.quiet, 32);
      drawLine(target, 214, 159, 412, 145, p.quiet, 34);
      break;
  }
}

function drawThornGrove(target, scene) {
  const p = scene.palette;
  const stage = scene.stage;
  drawRoots(target, p.structure, mix(p.structure, p.accent, 0.25), 7 + stage);
  drawCrownMarker(target, 358, 58, stage >= 4 ? p.secondary : mix(p.structure, p.accent, 0.4), 1);
  if (stage >= 2) {
    drawThornRail(target, 34, p.structure, p.accent);
    drawThornRail(target, 266, p.structure, p.accent);
    drawArch(target, 324, 76, p.structure, p.accent);
  }
  if (stage >= 3) {
    for (const [x, y] of [[54, 66], [344, 75], [66, 232], [334, 224], [202, 25], [196, 274]]) drawPod(target, x, y, p.accent, p.structure);
  }
  if (stage >= 4) {
    drawLine(target, WIDTH, 94, 346, 112, p.danger, 7);
    drawLine(target, WIDTH, 210, 342, 190, p.danger, 7);
    drawCrownMarker(target, 365, 150, p.secondary, 2);
  }
  if (stage === 5) drawStageRing(target, scene, 112, 12, 'crown');
}

function drawHeartwoodChamber(target, scene) {
  const p = scene.palette;
  const stage = scene.stage;
  for (const x of [36, 364]) {
    drawLine(target, x, 0, x + (x < 200 ? 24 : -24), HEIGHT, p.structure, 8);
    drawLine(target, x, 0, x + (x < 200 ? 24 : -24), HEIGHT, mix(p.structure, p.accent, 0.25), 2);
  }
  drawCrownMarker(target, 200, 32, p.accent, 1);
  if (stage >= 2) {
    for (const x of [84, 316]) {
      drawLine(target, x, 0, x + (x < 200 ? 20 : -20), 92, p.secondary, 5);
      drawLine(target, x, HEIGHT, x + (x < 200 ? 20 : -20), 208, p.secondary, 5);
    }
  }
  if (stage >= 3) {
    for (const [x, y] of [[64, 74], [336, 72], [72, 226], [328, 230], [200, 42], [200, 258]]) drawPod(target, x, y, p.accent, p.secondary);
  }
  if (stage >= 4) {
    for (let y = 48; y <= 252; y += 34) drawLine(target, WIDTH, y, 338, y + (y % 3 - 1) * 11, p.danger, 5);
    drawCrownMarker(target, 360, 150, p.secondary, 2);
  }
  if (stage === 5) {
    drawStageRing(target, scene, 108, 10, 'seed');
    fillCircle(target, 200, 30, 9, p.secondary);
  }
}

function drawHeliostatDesert(target, scene) {
  const p = scene.palette;
  const stage = scene.stage;
  drawSunMarker(target, 354, 48, p.accent, 18);
  drawLine(target, 0, 46, 116, 72, p.structure, 5);
  drawLine(target, WIDTH, 252, 284, 224, p.structure, 5);
  if (stage >= 2) {
    drawMirrorRail(target, 48, p.structure, p.secondary);
    drawMirrorRail(target, 252, p.structure, p.secondary);
  }
  if (stage >= 3) {
    for (const [x, y, angle] of [[72, 72, -1], [328, 74, 1], [82, 226, 1], [318, 224, -1], [198, 34, 1], [204, 268, -1]]) {
      drawMirrorPanel(target, x, y, angle, p.accent, p.secondary);
    }
  }
  if (stage >= 4) {
    for (const y of [72, 116, 184, 228]) drawLine(target, WIDTH, y, 332, y + (y < 150 ? 18 : -18), p.danger, 3);
    drawSunMarker(target, 372, 150, p.accent, 24);
  }
  if (stage === 5) drawStageRing(target, scene, 110, 16, 'mirror');
}

function drawFurnaceLedger(target, scene) {
  const p = scene.palette;
  const stage = scene.stage;
  drawGauge(target, 354, 46, p.accent, p.secondary, stage);
  drawPipe(target, 0, 42, 112, 72, p.structure, p.secondary);
  drawPipe(target, WIDTH, 258, 286, 224, p.structure, p.secondary);
  if (stage >= 2) {
    drawFurnaceChannel(target, 42, p.accent, p.structure);
    drawFurnaceChannel(target, 258, p.accent, p.structure);
  }
  if (stage >= 3) {
    for (const [x, y] of [[72, 76], [328, 76], [72, 224], [328, 224]]) drawVent(target, x, y, p.accent, p.secondary);
    drawGauge(target, 200, 32, p.accent, p.secondary, stage);
  }
  if (stage >= 4) {
    drawChain(target, 26, 32, 84, 94, p.danger);
    drawChain(target, 374, 268, 316, 206, p.danger);
    drawLine(target, WIDTH, 118, 344, 132, p.danger, 8);
  }
  if (stage === 5) drawStageRing(target, scene, 106, 8, 'furnace');
}

function drawAnchorStation(target, scene) {
  const p = scene.palette;
  const stage = scene.stage;
  drawAnchorGlyph(target, 354, 54, p.secondary, 1);
  drawLine(target, 0, 62, 118, 82, p.structure, 5);
  drawLine(target, WIDTH, 238, 286, 216, p.structure, 5);
  if (stage >= 2) {
    drawChain(target, 24, 28, 146, 46, p.secondary);
    drawChain(target, 376, 272, 254, 254, p.secondary);
  }
  if (stage >= 3) {
    for (const [x, y] of [[62, 84], [338, 82], [70, 218], [330, 222]]) {
      drawCircle(target, x, y, 16, p.accent);
      drawCircle(target, x, y, 22, p.structure);
    }
  }
  if (stage >= 4) {
    drawAnchorGlyph(target, 362, 154, p.danger, 2);
    drawLine(target, WIDTH, 112, 338, 132, p.danger, 7);
    drawLine(target, WIDTH, 194, 338, 174, p.danger, 7);
  }
  if (stage === 5) drawStageRing(target, scene, 112, 7, 'anchor');
}

function drawWhaleboneArchive(target, scene) {
  const p = scene.palette;
  const stage = scene.stage;
  drawBoneArch(target, 54, 52, p.structure, p.secondary);
  drawBoneArch(target, 346, 248, p.structure, p.secondary, true);
  if (stage >= 2) {
    for (const y of [42, 78, 222, 258]) drawBoneShelf(target, y, p.structure, p.secondary);
  }
  if (stage >= 3) {
    const path = [[48, 196], [112, 122], [182, 188], [248, 112], [344, 164]];
    for (let index = 0; index < path.length - 1; index += 1) drawLine(target, ...path[index], ...path[index + 1], p.accent, 3);
    for (const [x, y] of path) drawDiamond(target, x, y, 5, 5, p.secondary, true);
  }
  if (stage >= 4) {
    drawWhaleShadow(target, 350, 150, p.danger);
    drawLine(target, WIDTH, 86, 320, 112, p.danger, 5);
    drawLine(target, WIDTH, 214, 320, 188, p.danger, 5);
  }
  if (stage === 5) {
    drawEllipse(target, 200, 150, 118, 92, p.structure, 2);
    drawStageRing(target, scene, 108, 9, 'memory');
  }
}

function drawSplitObservatory(target, scene) {
  const p = scene.palette;
  const stage = scene.stage;
  drawLine(target, 0, 150, WIDTH, 150, p.structure, 3);
  drawCrystal(target, 48, 42, p.accent, p.secondary, 1);
  drawCrystal(target, 352, 258, p.secondary, p.accent, -1);
  if (stage >= 2) {
    for (const x of [86, 200, 314]) {
      drawCrystal(target, x, 34, p.accent, p.secondary, 1);
      drawCrystal(target, WIDTH - x, 266, p.secondary, p.accent, -1);
    }
  }
  if (stage >= 3) {
    drawEllipse(target, 200, 150, 148, 54, p.accent, 2);
    drawEllipse(target, 200, 150, 82, 118, p.secondary, 2);
  }
  if (stage >= 4) {
    drawLine(target, 0, 58, 118, 118, p.danger, 4);
    drawLine(target, WIDTH, 242, 282, 182, p.danger, 4);
    drawLine(target, 0, 242, 118, 182, p.accent, 4);
    drawLine(target, WIDTH, 58, 282, 118, p.secondary, 4);
  }
  if (stage === 5) drawStageRing(target, scene, 112, 2, 'poles');
}

function drawFaultGateFortress(target, scene) {
  const p = scene.palette;
  const stage = scene.stage;
  drawGateMarker(target, 350, 52, p.structure, p.accent);
  drawLine(target, 0, 52, 118, 76, p.structure, 7);
  drawLine(target, WIDTH, 248, 282, 224, p.structure, 7);
  if (stage >= 2) {
    for (const y of [52, 92, 208, 248]) drawGateTrack(target, y, p.structure, p.secondary);
  }
  if (stage >= 3) {
    for (const [x, y] of [[64, 82], [336, 82], [64, 218], [336, 218]]) drawGatePlate(target, x, y, p.material, p.accent);
  }
  if (stage >= 4) {
    fillRect(target, 360, 82, 40, 136, mix(p.dark, p.structure, 0.35));
    drawPixelBorder(target, 360, 82, 40, 136, p.danger);
    drawLine(target, WIDTH, 110, 326, 132, p.danger, 5);
    drawLine(target, WIDTH, 190, 326, 168, p.danger, 5);
  }
  if (stage === 5) drawStageRing(target, scene, 110, 8, 'gate');
}

function drawObsidianCrucible(target, scene) {
  const p = scene.palette;
  const stage = scene.stage;
  drawCrack(target, 0, 62, 116, 84, p.accent, stage + 2);
  drawCrack(target, WIDTH, 238, 286, 216, p.secondary, stage + 2);
  if (stage >= 2) {
    drawSlagChannel(target, 38, p.accent, p.structure);
    drawSlagChannel(target, 262, p.accent, p.structure);
  }
  if (stage >= 3) {
    for (const [x, y] of [[60, 82], [340, 82], [68, 218], [332, 218], [200, 30], [200, 270]]) drawVent(target, x, y, p.accent, p.secondary);
  }
  if (stage >= 4) {
    drawLine(target, WIDTH, 86, 326, 116, p.danger, 9);
    drawLine(target, WIDTH, 214, 326, 184, p.danger, 9);
    drawCrack(target, WIDTH, 150, 302, 150, p.accent, 8);
  }
  if (stage === 5) drawStageRing(target, scene, 106, 10, 'entropy');
}

function drawCommandCenter(target, scene) {
  const p = scene.palette;
  const stage = scene.stage;
  drawProtocolModule(target, 48, 44, p.accent, 0);
  drawProtocolModule(target, 352, 256, p.secondary, 1);
  if (stage >= 2) {
    for (const x of [74, 200, 326]) {
      drawLine(target, x, 0, x, 92, x === 200 ? p.danger : p.secondary, 3);
      drawLine(target, x, HEIGHT, x, 208, x === 200 ? p.danger : p.accent, 3);
    }
  }
  if (stage >= 3) {
    for (const [index, x] of [68, 134, 266, 332].entries()) {
      drawProtocolModule(target, x, index % 2 === 0 ? 72 : 228, index % 3 === 0 ? p.accent : p.secondary, index);
    }
  }
  if (stage >= 4) {
    for (let y = 46; y < 266; y += 34) {
      fillRect(target, 338 + (y % 3) * 4, y, 62, 5, y % 2 ? p.danger : p.secondary);
    }
    drawProtocolModule(target, 366, 150, p.danger, 2);
  }
  if (stage === 5) drawStageRing(target, scene, 108, 3, 'protocol');
}

function drawNullPalace(target, scene) {
  const p = scene.palette;
  const stage = scene.stage;
  drawMirrorPillar(target, 42, 50, p.accent, p.secondary);
  drawMirrorPillar(target, 358, 250, p.accent, p.secondary, true);
  if (stage >= 2) {
    for (const [x, y] of [[84, 54], [316, 54], [84, 246], [316, 246]]) drawMirrorPillar(target, x, y, p.accent, p.secondary, y > 150);
  }
  if (stage >= 3) {
    const fragments = ['#65e7a0', '#ffd45c', '#ff654d', '#58d6ff', '#a58bff', '#b9f27c'];
    for (const [index, color] of fragments.entries()) {
      const x = 52 + index * 58;
      const y = index % 2 === 0 ? 82 : 226;
      drawDiamond(target, x, y, 8, 12, color, true);
    }
  }
  if (stage >= 4) {
    drawCrownMarker(target, 362, 150, p.danger, 2);
    drawLine(target, WIDTH, 92, 324, 120, p.accent, 5);
    drawLine(target, WIDTH, 208, 324, 180, p.danger, 5);
  }
  if (stage === 5) {
    drawStageRing(target, scene, 108, 12, 'null');
    drawDiamond(target, 200, 150, 38, 58, p.dark, false);
    drawDiamond(target, 200, 150, 34, 54, p.accent, false);
  }
}

function drawStageRing(target, scene, radius, nodes, variant) {
  const p = scene.palette;
  drawCircle(target, 200, 150, radius, p.structure);
  drawCircle(target, 200, 150, radius + 4, mix(p.structure, p.secondary, 0.5));
  const count = Math.max(2, nodes);
  for (let index = 0; index < count; index += 1) {
    const angle = index / count * Math.PI * 2;
    const x = Math.round(200 + Math.cos(angle) * (radius + 2));
    const y = Math.round(150 + Math.sin(angle) * (radius + 2));
    const color = index % 3 === 0 ? p.secondary : index % 2 === 0 ? p.accent : p.structure;
    if (variant === 'mirror' || variant === 'null') drawDiamond(target, x, y, 4, 6, color, true);
    else if (variant === 'gate' || variant === 'protocol') fillRect(target, x - 3, y - 2, 7, 5, color);
    else fillCircle(target, x, y, 3, color);
  }
  drawCrownMarker(target, 200, 34, variant === 'null' ? p.accent : p.secondary, 1);
}

function drawOrganicBoundary(target, p, stage) {
  const colors = [p.dark, mix(p.dark, p.base, 0.4), mix(p.base, p.structure, 0.28)];
  for (let index = 0; index < 24; index += 1) {
    const x = hash2d(index, stage, 11) % WIDTH;
    const radius = 7 + hash2d(index, stage, 17) % 14;
    fillCircle(target, x, index % 2 === 0 ? 4 : HEIGHT - 5, radius, colors[index % colors.length]);
  }
}

function drawRoots(target, root, light, count) {
  const roots = [[0, 50, 76, 32], [0, 248, 86, 270], [400, 44, 332, 28], [400, 254, 326, 275]];
  for (const [x1, y1, x2, y2] of roots) {
    drawLine(target, x1, y1, x2, y2, root, 5);
    drawLine(target, x1, y1, x2, y2, light, 2);
  }
  for (let index = 0; index < count; index += 1) {
    const side = index % 2;
    const y = 22 + index * 25;
    drawLine(target, side ? WIDTH : 0, y, side ? WIDTH - 34 - index * 2 : 34 + index * 2, y + (index % 3 - 1) * 12, root, 3);
  }
}

function drawThornRail(target, y, root, thorn) {
  drawLine(target, 42, y, 358, y + (y < 100 ? 4 : -4), root, 3);
  for (let x = 54; x <= 350; x += 22) {
    const direction = y < 100 ? 1 : -1;
    drawLine(target, x, y, x - 5, y + direction * 8, thorn, 2);
  }
}

function drawArch(target, x, y, structure, accent) {
  drawLine(target, x - 18, y + 26, x - 18, y, structure, 4);
  drawLine(target, x + 18, y + 26, x + 18, y, structure, 4);
  drawLine(target, x - 18, y, x, y - 13, structure, 4);
  drawLine(target, x, y - 13, x + 18, y, structure, 4);
  for (const offset of [-13, 0, 13]) drawLine(target, x + offset, y - 7, x + offset - 4, y - 14, accent, 2);
}

function drawPod(target, x, y, accent, structure) {
  fillCircle(target, x, y, 8, mix(structure, '#000000', 0.55));
  fillCircle(target, x, y, 5, structure);
  fillRect(target, x - 1, y - 4, 3, 3, accent);
  fillRect(target, x - 4, y + 1, 3, 3, accent);
  fillRect(target, x + 2, y + 1, 3, 3, accent);
}

function drawSunMarker(target, x, y, color, radius) {
  drawCircle(target, x, y, Math.round(radius * 0.55), color);
  for (let index = 0; index < 8; index += 1) {
    const angle = index / 8 * Math.PI * 2;
    drawLine(target, x + Math.cos(angle) * radius * 0.7, y + Math.sin(angle) * radius * 0.7, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, color, 2);
  }
}

function drawMirrorRail(target, y, structure, accent) {
  drawLine(target, 38, y, 362, y, structure, 3);
  for (let x = 54; x < 360; x += 30) drawLine(target, x - 7, y - 5, x + 7, y + 5, accent, 3);
}

function drawMirrorPanel(target, x, y, angle, frame, glass) {
  drawLine(target, x - 8, y + angle * 6, x + 8, y - angle * 6, frame, 4);
  drawLine(target, x - 6, y + angle * 4, x + 6, y - angle * 4, glass, 2);
  drawLine(target, x, y + 4, x, y + 13, frame, 2);
}

function drawPanelFloor(target, p, cellWidth, cellHeight, seed) {
  for (let y = 12; y < HEIGHT; y += cellHeight) {
    for (let x = 12; x < WIDTH; x += cellWidth) {
      const offset = (Math.floor(y / cellHeight) % 2) * Math.floor(cellWidth / 3);
      drawPixelBorder(target, x + offset, y, cellWidth - 8, cellHeight - 7, mix(p.structure, p.base, 0.58));
      if (hash2d(x, y, seed) % 3 === 0) fillRect(target, x + offset + 5, y + 5, 2, 2, p.secondary);
    }
  }
}

function drawGauge(target, x, y, accent, secondary, stage) {
  fillRect(target, x - 12, y - 7, 24, 14, '#0a0d12');
  drawPixelBorder(target, x - 12, y - 7, 24, 14, secondary);
  fillRect(target, x - 8, y - 2, Math.min(16, 3 + stage * 3), 4, accent);
}

function drawPipe(target, x1, y1, x2, y2, pipe, coolant) {
  drawLine(target, x1, y1, x2, y2, pipe, 8);
  drawLine(target, x1, y1, x2, y2, coolant, 2);
}

function drawFurnaceChannel(target, y, hot, frame) {
  drawLine(target, 36, y, 364, y, frame, 8);
  for (let x = 46; x < 360; x += 24) fillRect(target, x, y - 2, 12, 4, hot);
}

function drawVent(target, x, y, hot, cool) {
  fillRect(target, x - 10, y - 8, 20, 16, '#090d11');
  drawPixelBorder(target, x - 10, y - 8, 20, 16, cool);
  for (let offset = -6; offset <= 6; offset += 4) drawLine(target, x + offset, y - 5, x + offset, y + 5, hot, 2);
}

function drawChain(target, x1, y1, x2, y2, color) {
  const steps = Math.max(2, Math.floor(Math.hypot(x2 - x1, y2 - y1) / 10));
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const x = Math.round(x1 + (x2 - x1) * t);
    const y = Math.round(y1 + (y2 - y1) * t);
    drawCircle(target, x, y, 4, color);
  }
}

function drawAnchorGlyph(target, x, y, color, scale) {
  drawLine(target, x, y - 13 * scale, x, y + 12 * scale, color, 2 * scale);
  drawCircle(target, x, y - 15 * scale, 4 * scale, color);
  drawLine(target, x - 12 * scale, y + 4 * scale, x, y + 14 * scale, color, 2 * scale);
  drawLine(target, x, y + 14 * scale, x + 12 * scale, y + 4 * scale, color, 2 * scale);
  drawLine(target, x - 12 * scale, y + 4 * scale, x - 12 * scale, y - 2 * scale, color, 2 * scale);
  drawLine(target, x + 12 * scale, y + 4 * scale, x + 12 * scale, y - 2 * scale, color, 2 * scale);
}

function drawWave(target, y, color, amplitude) {
  let previousX = 0;
  let previousY = y;
  for (let x = 12; x <= WIDTH; x += 12) {
    const nextY = y + Math.round(Math.sin(x / 28) * amplitude);
    drawLine(target, previousX, previousY, x, nextY, color, 2);
    previousX = x;
    previousY = nextY;
  }
}

function drawBoneArch(target, x, y, bone, glow, flipped = false) {
  const direction = flipped ? -1 : 1;
  drawLine(target, x, y, x + direction * 48, y + direction * 18, bone, 5);
  for (let offset = 8; offset <= 40; offset += 8) drawLine(target, x + direction * offset, y + direction * offset * 0.35, x + direction * offset, y + direction * (offset * 0.35 + 12), glow, 2);
}

function drawBoneShelf(target, y, bone, glow) {
  drawLine(target, 24, y, 138, y, bone, 4);
  drawLine(target, 262, y, 376, y, bone, 4);
  for (const x of [38, 62, 86, 110, 276, 300, 324, 348]) drawLine(target, x, y, x + 5, y + (y < 150 ? 12 : -12), glow, 2);
}

function drawWhaleShadow(target, x, y, color) {
  fillCircle(target, x, y, 28, mix(color, '#000000', 0.55));
  drawLine(target, x - 8, y, x - 58, y - 20, color, 9);
  drawLine(target, x - 8, y, x - 58, y + 20, color, 9);
  drawLine(target, x + 20, y, WIDTH, y - 5, color, 7);
}

function drawCrystal(target, x, y, primary, secondary, direction) {
  drawDiamond(target, x, y, 9, 16, primary, true);
  drawLine(target, x, y + direction * 8, x, y + direction * 22, secondary, 2);
}

function drawStoneFloor(target, p, seed) {
  for (let y = 8; y < HEIGHT; y += 30) {
    const offset = (Math.floor(y / 30) % 2) * 21;
    for (let x = -30 + offset; x < WIDTH; x += 42) {
      drawPixelBorder(target, x, y, 38, 26, mix(p.material, p.base, 0.5));
      if (hash2d(x, y, seed) % 5 === 0) drawLine(target, x + 8, y + 8, x + 18, y + 16, p.structure, 1);
    }
  }
}

function drawGateMarker(target, x, y, structure, accent) {
  fillRect(target, x - 18, y - 14, 7, 28, structure);
  fillRect(target, x + 11, y - 14, 7, 28, structure);
  fillRect(target, x - 18, y - 14, 36, 6, structure);
  fillRect(target, x - 3, y - 8, 6, 22, accent);
}

function drawGateTrack(target, y, structure, accent) {
  drawLine(target, 24, y, 376, y, structure, 3);
  for (let x = 42; x < 372; x += 36) fillRect(target, x, y - 3, 16, 6, accent);
}

function drawGatePlate(target, x, y, material, accent) {
  fillRect(target, x - 15, y - 11, 30, 22, material);
  drawPixelBorder(target, x - 15, y - 11, 30, 22, accent);
  fillRect(target, x - 2, y - 8, 4, 16, accent);
}

function drawObsidianFloor(target, p, seed) {
  for (let index = 0; index < 26; index += 1) {
    const x = hash2d(index, seed, 41) % WIDTH;
    const y = hash2d(index, seed, 43) % HEIGHT;
    const length = 12 + hash2d(index, seed, 47) % 28;
    drawLine(target, x, y, x + length, y + (index % 3 - 1) * 9, mix(p.material, p.accent, 0.24), 2);
  }
}

function drawCrack(target, x1, y1, x2, y2, color, segments) {
  let lastX = x1;
  let lastY = y1;
  for (let index = 1; index <= segments; index += 1) {
    const t = index / segments;
    const x = Math.round(x1 + (x2 - x1) * t);
    const y = Math.round(y1 + (y2 - y1) * t + (index % 2 ? 6 : -6));
    drawLine(target, lastX, lastY, x, y, color, 2);
    lastX = x;
    lastY = y;
  }
}

function drawSlagChannel(target, y, hot, frame) {
  drawLine(target, 24, y, 376, y + 5, frame, 9);
  for (let x = 34; x < 370; x += 20) fillRect(target, x, y - 2 + (x % 3), 11, 4, hot);
}

function drawCircuitFloor(target, p, seed) {
  for (let index = 0; index < 18; index += 1) {
    const x = 18 + hash2d(index, seed, 61) % 364;
    const y = 18 + hash2d(index, seed, 67) % 264;
    const color = index % 3 === 0 ? p.accent : index % 3 === 1 ? p.secondary : p.structure;
    drawLine(target, x, y, x + (index % 2 ? 18 : -18), y, color, 2);
    fillRect(target, x - 2, y - 2, 5, 5, color);
  }
}

function drawProtocolModule(target, x, y, color, mode) {
  fillRect(target, x - 11, y - 8, 22, 16, '#071018');
  drawPixelBorder(target, x - 11, y - 8, 22, 16, color);
  if (mode % 3 === 0) fillRect(target, x - 6, y - 2, 12, 4, color);
  else if (mode % 3 === 1) {
    fillRect(target, x - 6, y - 4, 4, 8, color);
    fillRect(target, x + 2, y - 4, 4, 8, color);
  } else drawDiamond(target, x, y, 5, 5, color, true);
}

function drawMirrorFloor(target, p, seed) {
  for (let y = 12; y < HEIGHT; y += 34) {
    for (let x = 12; x < WIDTH; x += 34) {
      const color = hash2d(x, y, seed) % 3 === 0 ? mix(p.structure, p.secondary, 0.25) : mix(p.material, p.base, 0.45);
      drawDiamond(target, x, y, 14, 10, color, false);
    }
  }
}

function drawMirrorPillar(target, x, y, white, cyan, flipped = false) {
  const direction = flipped ? -1 : 1;
  drawDiamond(target, x, y, 10, 22, white, true);
  drawLine(target, x, y + direction * 10, x, y + direction * 30, cyan, 3);
  drawLine(target, x - 8, y + direction * 28, x + 8, y + direction * 28, white, 2);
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

function drawReadabilityNoise(target, scene) {
  const p = scene.palette;
  const points = [[116, 102], [282, 110], [152, 211], [246, 218], [198, 81], [91, 176], [308, 171]];
  for (const [index, point] of points.entries()) {
    const color = index % 2 ? mix(p.quiet, p.accent, 0.08) : p.quiet;
    fillRect(target, point[0], point[1], 2, 2, color);
  }
}

function scatterPixels(target, color, count, seed, size, edgeOnly) {
  for (let index = 0; index < count; index += 1) {
    let x = hash2d(index, seed, 71) % WIDTH;
    let y = hash2d(index, seed, 73) % HEIGHT;
    if (edgeOnly && x > 70 && x < 330 && y > 60 && y < 240) y = y < 150 ? y % 48 : HEIGHT - (y % 48);
    fillRect(target, x, y, size, size, color);
  }
}

function fillCircle(target, centerX, centerY, radius, color) {
  const [red, green, blue] = rgb(color);
  for (let y = -radius; y <= radius; y += 1) {
    for (let x = -radius; x <= radius; x += 1) {
      if (x * x + y * y <= radius * radius) setPixel(target, centerX + x, centerY + y, red, green, blue, 255);
    }
  }
}

function drawEllipse(target, centerX, centerY, radiusX, radiusY, color, width = 1) {
  let previousX = centerX + radiusX;
  let previousY = centerY;
  for (let step = 1; step <= 96; step += 1) {
    const angle = step / 96 * Math.PI * 2;
    const x = Math.round(centerX + Math.cos(angle) * radiusX);
    const y = Math.round(centerY + Math.sin(angle) * radiusY);
    drawLine(target, previousX, previousY, x, y, color, width);
    previousX = x;
    previousY = y;
  }
}

function drawDiamond(target, centerX, centerY, radiusX, radiusY, color, filled) {
  if (!filled) {
    drawLine(target, centerX, centerY - radiusY, centerX + radiusX, centerY, color, 2);
    drawLine(target, centerX + radiusX, centerY, centerX, centerY + radiusY, color, 2);
    drawLine(target, centerX, centerY + radiusY, centerX - radiusX, centerY, color, 2);
    drawLine(target, centerX - radiusX, centerY, centerX, centerY - radiusY, color, 2);
    return;
  }
  for (let y = -radiusY; y <= radiusY; y += 1) {
    const width = Math.round(radiusX * (1 - Math.abs(y) / Math.max(1, radiusY)));
    fillRect(target, centerX - width, centerY + y, width * 2 + 1, 1, color);
  }
}

function mix(left, right, ratio) {
  const a = rgb(left);
  const b = rgb(right);
  const value = a.map((channel, index) => Math.round(channel + (b[index] - channel) * ratio));
  return `#${value.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

function rgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function hash2d(x, y, seed) {
  let value = (Math.floor(x) * 374761393 + Math.floor(y) * 668265263 + seed * 1442695041) >>> 0;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return (value ^ (value >>> 16)) >>> 0;
}

function buildCampaignContactSheet(allScenes) {
  const thumbWidth = Math.round(WIDTH * CONTACT_SCALE);
  const thumbHeight = Math.round(HEIGHT * CONTACT_SCALE);
  const columns = 5;
  const rows = BATTLEFIELD_BACKGROUND_LIST.length;
  const target = surface(
    thumbWidth * columns + CONTACT_GAP * (columns + 1),
    thumbHeight * rows + CONTACT_GAP * (rows + 1)
  );
  fillRect(target, 0, 0, target.width, target.height, '#03070b');
  for (const [row, kit] of BATTLEFIELD_BACKGROUND_LIST.entries()) {
    const scenes = allScenes.get(kit.ecosystemId);
    for (const [column, scene] of scenes.entries()) {
      const x = CONTACT_GAP + column * (thumbWidth + CONTACT_GAP);
      const y = CONTACT_GAP + row * (thumbHeight + CONTACT_GAP);
      blitNearest(scene, target, 0, 0, WIDTH, HEIGHT, x, y, thumbWidth, thumbHeight);
      drawPixelBorder(target, x, y, thumbWidth, thumbHeight, column === 4 ? kit.palette.secondary : kit.palette.accent);
    }
  }
  return target;
}

function buildKitContactSheet(stageScenes) {
  const columns = 2;
  const rows = Math.ceil(stageScenes.length / columns);
  const target = surface(
    WIDTH * columns + CONTACT_GAP * (columns + 1),
    HEIGHT * rows + CONTACT_GAP * (rows + 1)
  );
  fillRect(target, 0, 0, target.width, target.height, '#03070b');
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
