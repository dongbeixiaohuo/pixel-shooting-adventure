import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

import { CHARACTER_ATLAS_JOBS } from './character-atlas-config.mjs';
import { buildAtlasMetadata, normalizeAtlas } from './lib/character-atlas-tools.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let built = 0;

for (const job of CHARACTER_ATLAS_JOBS) {
  let bytes;
  try {
    bytes = await readFile(resolve(ROOT, job.source));
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`missing character source: ${job.source}`);
    throw error;
  }

  const source = PNG.sync.read(bytes);
  const atlas = normalizeAtlas(source, {
    columns: job.spec.columns,
    rows: job.spec.rows,
    frameWidth: job.spec.frameWidth,
    frameHeight: job.spec.frameHeight,
    palette: job.palette,
    alphaThreshold: job.alphaThreshold
  });
  const outputPath = resolve(ROOT, job.output);
  const metadataPath = resolve(ROOT, job.metadata);
  await mkdir(dirname(outputPath), { recursive: true });
  await mkdir(dirname(metadataPath), { recursive: true });
  await writeFile(outputPath, PNG.sync.write(atlas, { colorType: 6 }));
  await writeFile(
    metadataPath,
    `${JSON.stringify(buildAtlasMetadata(job.spec), null, 2)}\n`,
    'utf8'
  );
  built += 1;
}

console.log(JSON.stringify({ built }, null, 2));
