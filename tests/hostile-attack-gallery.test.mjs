import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { ALL_HOSTILE_SOURCE_IDS, HOSTILE_ATTACK_PROFILES } from '../js/game/hostile-attack-data.js';

const galleries = [
  ['docs/assets/hostile-attack-gallery.png', 800, 600, 11, 4],
  ['docs/assets/hostile-attack-gallery-mobile-portrait.png', 390, 844, 4, 11],
  ['docs/assets/hostile-attack-gallery-mobile-landscape.png', 844, 390, 11, 4]
];
const execFileAsync = promisify(execFile);
const COUNTER_COLORS = { parry: [127, 252, 255], dodge: [255, 107, 69], reposition: [184, 108, 255] };
const CHAPTER_COLORS = [
  [49, 209, 127], [98, 231, 138], [255, 205, 84], [240, 177, 74], [88, 214, 255], [79, 195, 255],
  [174, 184, 255], [167, 176, 255], [255, 101, 77], [255, 75, 62], [241, 255, 248]
];

test('hostile attack galleries contain 44 nonblank pairwise-distinct cells', async () => {
  for (const [path, width, height, columns, rows] of galleries) {
    const png = PNG.sync.read(await readFile(path));
    assert.equal(png.width, width, path);
    assert.equal(png.height, height, path);
    const hashes = cellHashes(png, columns, rows, 44);
    assert.equal(hashes.length, 44);
    assert.equal(new Set(hashes).size, 44, path);
  }
});

test('hostile attack galleries render every authored counter telegraph and primitive inside its cell', async () => {
  for (const [path, width, height, galleryColumns] of galleries) {
    const png = PNG.sync.read(await readFile(path));
    const cellWidth = Math.floor(width / galleryColumns);
    const cellHeight = Math.floor(height / (44 / galleryColumns));
    ALL_HOSTILE_SOURCE_IDS.forEach((id, index) => {
      const profile = HOSTILE_ATTACK_PROFILES[id];
      const x = index % galleryColumns * cellWidth;
      const y = Math.floor(index / galleryColumns) * cellHeight;
      const actions = Object.values(profile.patterns).flatMap((entry) => entry.actions);
      const counters = [...new Set(actions.map((entry) => entry.counterKind))];
      counters.forEach((counter, counterIndex) => {
        assert.ok(hasColor(png, x + 7 + counterIndex * 7, y + 7, 5, 5, COUNTER_COLORS[counter]), `${path}: ${id} counter ${counter}`);
      });
      const borderColor = CHAPTER_COLORS[Math.floor(index / 4)];
      const telegraphKinds = [...new Set(Object.values(profile.patterns).map((entry) => entry.telegraph.kind))];
      telegraphKinds.forEach((kind, kindIndex) => {
        assert.ok(hasColor(png, x + cellWidth * 0.28 - 7, y + 11 + kindIndex * 7, cellWidth * 0.3 + 14, 16, borderColor), `${path}: ${id} telegraph ${kind}`);
      });
      const primitives = [...new Set(actions.map((entry) => entry.primitive))];
      const columns = cellHeight < 80 ? primitives.length : Math.max(1, Math.min(4, primitives.length));
      primitives.forEach((primitive, primitiveIndex) => {
        const gx = x + 9 + primitiveIndex % columns * Math.max(12, (cellWidth - 18) / columns);
        const gy = y + Math.max(36, cellHeight * 0.48) + Math.floor(primitiveIndex / columns) * 17;
        const counter = actions.find((entry) => entry.primitive === primitive).counterKind;
        assert.ok(gy + 11 < y + cellHeight - 9, `${path}: ${id} primitive ${primitive} overlaps fingerprint`);
        assert.ok(hasColor(png, gx, gy, 12, 12, COUNTER_COLORS[counter]), `${path}: ${id} primitive ${primitive}`);
      });
    });
  }
});

test('hostile attack gallery generation is byte-for-byte deterministic', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hostile-attack-gallery-'));
  const script = fileURLToPath(new URL('../scripts/render-hostile-attack-gallery.mjs', import.meta.url));
  try {
    await execFileAsync(process.execPath, [script], { cwd: directory });
    const first = await Promise.all(galleries.map(([path]) => readFile(join(directory, path))));
    await execFileAsync(process.execPath, [script], { cwd: directory });
    const second = await Promise.all(galleries.map(([path]) => readFile(join(directory, path))));
    first.forEach((bytes, index) => assert.deepEqual(second[index], bytes, galleries[index][0]));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

function cellHashes(png, columns, rows, count) {
  const cellWidth = Math.floor(png.width / columns);
  const cellHeight = Math.floor(png.height / rows);
  return Array.from({ length: count }, (_, index) => {
    const x0 = index % columns * cellWidth;
    const y0 = Math.floor(index / columns) * cellHeight;
    const bytes = [];
    let foregroundPixels = 0;
    for (let y = y0 + 4; y < Math.min(png.height, y0 + cellHeight - 4); y += 1) {
      for (let x = x0 + 4; x < Math.min(png.width, x0 + cellWidth - 4); x += 1) {
        const offset = (y * png.width + x) * 4;
        const isSharedBackground = png.data[offset] === 13 && png.data[offset + 1] === 36 && png.data[offset + 2] === 50;
        if (isSharedBackground) bytes.push(0, 0, 0, 0);
        else {
          foregroundPixels += 1;
          bytes.push(png.data[offset], png.data[offset + 1], png.data[offset + 2], png.data[offset + 3]);
        }
      }
    }
    assert.ok(foregroundPixels >= 16, `blank cell ${index}`);
    return createHash('sha256').update(Uint8Array.from(bytes)).digest('hex');
  });
}

function hasColor(png, x, y, width, height, [red, green, blue]) {
  for (let py = Math.max(0, Math.floor(y)); py < Math.min(png.height, Math.ceil(y + height)); py += 1) {
    for (let px = Math.max(0, Math.floor(x)); px < Math.min(png.width, Math.ceil(x + width)); px += 1) {
      const offset = (py * png.width + px) * 4;
      if (png.data[offset] === red && png.data[offset + 1] === green && png.data[offset + 2] === blue) return true;
    }
  }
  return false;
}
