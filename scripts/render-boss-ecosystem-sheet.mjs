import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

import { BOSS_ECOSYSTEMS } from '../js/game/boss-ecosystem-data.js';
import { CHARACTER_ANIMATION_SPECS } from '../js/game/character-animation-data.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CELL = 104;
const GAP = 8;
const HEADER = 12;
const COLUMNS = 6;
const width = GAP + COLUMNS * (CELL + GAP);
const height = GAP + BOSS_ECOSYSTEMS.length * (CELL + HEADER + GAP);
const sheet = new PNG({ width, height });

fill(sheet, [12, 18, 27, 255]);
for (let row = 0; row < BOSS_ECOSYSTEMS.length; row += 1) {
  const ecosystem = BOSS_ECOSYSTEMS[row];
  const rowTop = GAP + row * (CELL + HEADER + GAP);
  fillRect(sheet, GAP, rowTop, width - GAP * 2, HEADER, hexToRgba(ecosystem.accent));

  for (let slot = 0; slot < ecosystem.minions.length; slot += 1) {
    const minion = ecosystem.minions[slot];
    const spec = CHARACTER_ANIMATION_SPECS[`enemy:${minion.id}`];
    const source = PNG.sync.read(await readFile(join(ROOT, spec.image)));
    drawStateFrame(sheet, source, spec, 'idle', 0, slot, rowTop + HEADER);
    drawStateFrame(sheet, source, spec, 'attack', 1, slot + 3, rowTop + HEADER);
  }
}

const outputDirectory = join(ROOT, 'output');
await mkdir(outputDirectory, { recursive: true });
const output = join(outputDirectory, 'boss-ecosystem-minions.png');
await writeFile(output, PNG.sync.write(sheet));
console.log(JSON.stringify({ output, ecosystems: BOSS_ECOSYSTEMS.length, minions: 33 }, null, 2));

function drawStateFrame(target, source, spec, stateName, frameIndex, column, rowTop) {
  const state = spec.states[stateName];
  const frameColumn = state.frames[Math.min(frameIndex, state.frames.length - 1)];
  const sourceLeft = frameColumn * spec.frameWidth;
  const sourceTop = state.row * spec.frameHeight;
  const scale = Math.max(1, Math.floor(Math.min(
    (CELL - 12) / spec.frameWidth,
    (CELL - 12) / spec.frameHeight
  )));
  const drawWidth = spec.frameWidth * scale;
  const drawHeight = spec.frameHeight * scale;
  const left = GAP + column * (CELL + GAP) + Math.floor((CELL - drawWidth) / 2);
  const top = rowTop + Math.floor((CELL - drawHeight) / 2);

  fillRect(target, GAP + column * (CELL + GAP), rowTop, CELL, CELL, [21, 31, 43, 255]);
  for (let y = 0; y < drawHeight; y += 1) {
    for (let x = 0; x < drawWidth; x += 1) {
      const sx = sourceLeft + Math.floor(x / scale);
      const sy = sourceTop + Math.floor(y / scale);
      const sourceIndex = (sy * source.width + sx) * 4;
      if (source.data[sourceIndex + 3] === 0) continue;
      const targetIndex = ((top + y) * target.width + left + x) * 4;
      target.data[targetIndex] = source.data[sourceIndex];
      target.data[targetIndex + 1] = source.data[sourceIndex + 1];
      target.data[targetIndex + 2] = source.data[sourceIndex + 2];
      target.data[targetIndex + 3] = source.data[sourceIndex + 3];
    }
  }
}

function fill(target, color) {
  fillRect(target, 0, 0, target.width, target.height, color);
}

function fillRect(target, left, top, widthValue, heightValue, color) {
  for (let y = top; y < top + heightValue; y += 1) {
    for (let x = left; x < left + widthValue; x += 1) {
      const index = (y * target.width + x) * 4;
      target.data[index] = color[0];
      target.data[index + 1] = color[1];
      target.data[index + 2] = color[2];
      target.data[index + 3] = color[3];
    }
  }
}

function hexToRgba(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255, 255];
}
