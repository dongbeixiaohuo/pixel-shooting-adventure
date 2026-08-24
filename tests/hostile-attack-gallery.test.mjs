import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';

const galleries = [
  ['docs/assets/hostile-attack-gallery.png', 800, 600, 11, 4],
  ['docs/assets/hostile-attack-gallery-mobile-portrait.png', 390, 844, 4, 11],
  ['docs/assets/hostile-attack-gallery-mobile-landscape.png', 844, 390, 11, 4]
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
