import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

import { CHARACTER_ATLAS_JOBS } from './character-atlas-config.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SCALE = 2;
const GAP = 16;
const sources = [];

for (const job of CHARACTER_ATLAS_JOBS) {
  sources.push(PNG.sync.read(await readFile(join(ROOT, job.output))));
}

const width = Math.max(...sources.map((source) => source.width * SCALE));
const height = sources.reduce((sum, source) => sum + source.height * SCALE, 0)
  + GAP * (sources.length - 1);
const colorSheet = new PNG({ width, height });
const silhouetteSheet = new PNG({ width, height });
fill(colorSheet, [31, 35, 42, 255]);
fill(silhouetteSheet, [222, 226, 232, 255]);

let offsetY = 0;
for (const source of sources) {
  blitNearest(source, colorSheet, offsetY, false);
  blitNearest(source, silhouetteSheet, offsetY, true);
  offsetY += source.height * SCALE + GAP;
}

const outputDirectory = join(ROOT, 'output');
await mkdir(outputDirectory, { recursive: true });
await writeFile(join(outputDirectory, 'character-visual-slice.png'), PNG.sync.write(colorSheet));
await writeFile(
  join(outputDirectory, 'character-visual-slice-silhouettes.png'),
  PNG.sync.write(silhouetteSheet)
);
console.log(JSON.stringify({ sheets: 2, subjects: sources.length }, null, 2));

function fill(target, color) {
  for (let index = 0; index < target.data.length; index += 4) {
    target.data[index] = color[0];
    target.data[index + 1] = color[1];
    target.data[index + 2] = color[2];
    target.data[index + 3] = color[3];
  }
}

function blitNearest(source, target, offsetY, silhouette) {
  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      const sourceIndex = (y * source.width + x) * 4;
      if (source.data[sourceIndex + 3] === 0) continue;
      const color = silhouette
        ? [0, 0, 0, 255]
        : [
            source.data[sourceIndex],
            source.data[sourceIndex + 1],
            source.data[sourceIndex + 2],
            255
          ];
      for (let scaleY = 0; scaleY < SCALE; scaleY += 1) {
        for (let scaleX = 0; scaleX < SCALE; scaleX += 1) {
          const targetX = x * SCALE + scaleX;
          const targetY = offsetY + y * SCALE + scaleY;
          const targetIndex = (targetY * target.width + targetX) * 4;
          target.data[targetIndex] = color[0];
          target.data[targetIndex + 1] = color[1];
          target.data[targetIndex + 2] = color[2];
          target.data[targetIndex + 3] = color[3];
        }
      }
    }
  }
}
