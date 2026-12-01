import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

import { CHARACTER_ATLAS_JOBS } from './character-atlas-config.mjs';
import { renderCampaignBossAtlas } from './lib/campaign-boss-art.mjs';
import { renderCampaignMinionAtlas } from './lib/campaign-minion-art.mjs';
import {
  animateBossConcept,
  buildAtlasMetadata,
  normalizeAtlas,
  normalizePackedAtlas,
  styleEnemyVariantAtlas
} from './lib/character-atlas-tools.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let built = 0;

for (const job of CHARACTER_ATLAS_JOBS) {
  const atlas = job.chapterMinion ? renderCampaignMinionAtlas(job) : await buildFromSource(job);
  const outputPath = resolve(ROOT, job.output);
  const metadataPath = resolve(ROOT, job.metadata);
  await mkdir(dirname(outputPath), { recursive: true });
  await mkdir(dirname(metadataPath), { recursive: true });
  await writeFile(outputPath, PNG.sync.write(atlas, { colorType: 6 }));
  await writeFile(metadataPath, `${JSON.stringify(buildAtlasMetadata(job.spec), null, 2)}\n`, 'utf8');
  built += 1;
}

console.log(JSON.stringify({ built }, null, 2));

async function buildFromSource(job) {
  const source = await readPng(job.source);
  const rowSources = {};
  for (const [row, sourcePath] of Object.entries(job.rowSources)) {
    rowSources[row] = await readPng(sourcePath);
  }
  const atlasOptions = {
    spec: job.spec,
    columns: job.spec.columns,
    rows: job.spec.rows,
    frameWidth: job.spec.frameWidth,
    frameHeight: job.spec.frameHeight,
    frameColumnsByRow: frameColumnsByRow(job.spec),
    frameRegions: job.frameRegions,
    palette: job.palette,
    alphaThreshold: job.alphaThreshold,
    framePadding: job.framePadding,
    rowSources,
    ...(job.conceptAnimation ?? {})
  };
  const atlas = job.variantStyle
    ? styleEnemyVariantAtlas(source, { ...atlasOptions, ...job.variantStyle })
    : job.conceptAnimation
      ? animateBossConcept(source, atlasOptions)
      : (job.packedRows ? normalizePackedAtlas : normalizeAtlas)(source, atlasOptions);
  return job.spec.kind === 'boss' ? renderCampaignBossAtlas(job, atlas) : atlas;
}

function frameColumnsByRow(spec) {
  const rows = Array.from({ length: spec.rows }, () => []);
  for (const state of Object.values(spec.states)) {
    for (const column of state.frames) {
      if (!rows[state.row].includes(column)) rows[state.row].push(column);
    }
  }
  return rows;
}

async function readPng(path) {
  try {
    return PNG.sync.read(await readFile(resolve(ROOT, path)));
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`missing character source: ${path}`);
    throw error;
  }
}
