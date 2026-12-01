import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

import { CHARACTER_ATLAS_JOBS } from '../scripts/character-atlas-config.mjs';
import { WEAPON_ORDER } from '../js/core/weapon-system.js';
import { getBossSpecForLevel, getChapterTheme } from '../js/game/narrative-data.js';
import { BOSS_MINION_DEFINITIONS } from '../js/game/boss-ecosystem-data.js';
import {
  alphaSignature,
  animateBossConcept,
  buildAtlasMetadata,
  countOpaquePixels,
  normalizeAtlas,
  normalizePackedAtlas,
  rgbaSignature
} from '../scripts/lib/character-atlas-tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('every collectible weapon has one complete character atlas build job', () => {
  const playerJobs = CHARACTER_ATLAS_JOBS.filter((job) => job.key.startsWith('player:'));

  assert.deepEqual(playerJobs.map((job) => job.spec.weaponId), WEAPON_ORDER);
  assert.equal(new Set(playerJobs.map((job) => job.output)).size, WEAPON_ORDER.length);
  for (const job of playerJobs) {
    assert.equal(job.source, `assets/source/characters/hunter-${job.spec.weaponId.replaceAll('_', '-')}-source.png`);
    assert.equal('overlayWeaponId' in job, false);
    assert.deepEqual(Object.keys(job.spec.states), [
      'idle', 'move', 'windup', 'attack', 'hurt', 'death'
    ]);
  }
});

test('all eleven boss encounters own one distinct complete atlas build job', () => {
  const levels = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
  const visualIds = levels.map((level) => getBossSpecForLevel(level, getChapterTheme(level)).visualId);
  const bossJobs = CHARACTER_ATLAS_JOBS.filter((job) => job.key.startsWith('boss:'));
  const requiredStates = ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death'];
  const silhouettes = [];

  assert.equal(bossJobs.length, levels.length);
  assert.equal(new Set(bossJobs.map((job) => job.output)).size, levels.length);
  assert.equal(new Set(bossJobs.map((job) => job.metadata)).size, levels.length);

  for (const visualId of visualIds) {
    const job = bossJobs.find((candidate) => candidate.key === `boss:${visualId}`);
    assert.ok(job, `missing atlas job for boss:${visualId}`);
    assert.ok(readFileSync(resolve(ROOT, job.source)).length > 0, `${job.key} source is empty`);
    assert.deepEqual(Object.keys(job.spec.states), requiredStates, `${job.key} state contract`);
    if (visualId !== 'rhythm_gatekeeper') {
      assert.ok(job.conceptAnimation, `${job.key} must use the concept animation pipeline`);
    }

    const png = PNG.sync.read(readFileSync(resolve(ROOT, job.output)));
    const metadata = JSON.parse(readFileSync(resolve(ROOT, job.metadata), 'utf8'));
    const frameKeys = Object.entries(job.spec.states).flatMap(([stateName, state]) => (
      state.frames.map((_, frameIndex) => `${stateName}:${frameIndex}`)
    ));
    assert.deepEqual(Object.keys(metadata.states), requiredStates, `${job.key} metadata states`);
    assert.deepEqual(new Set(Object.keys(metadata.frames)), new Set(frameKeys), `${job.key} frame references`);

    const idle = job.spec.states.idle;
    silhouettes.push(alphaSignature(
      png,
      idle.frames[0] * job.spec.frameWidth,
      idle.row * job.spec.frameHeight,
      job.spec.frameWidth,
      job.spec.frameHeight
    ));
  }

  assert.equal(new Set(silhouettes).size, levels.length);
});

test('normalizer splits cells quantizes colors and preserves distinct frames', () => {
  const source = new PNG({ width: 8, height: 4 });
  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      const index = (y * source.width + x) * 4;
      source.data[index] = x < 4 ? 250 : 10;
      source.data[index + 1] = x < 4 ? 20 : 240;
      source.data[index + 2] = 20;
      source.data[index + 3] = 255;
    }
  }

  const output = normalizeAtlas(source, {
    columns: 2,
    rows: 1,
    frameWidth: 2,
    frameHeight: 2,
    palette: ['#ff0000', '#00ff00'],
    alphaThreshold: 96
  });

  assert.equal(output.width, 4);
  assert.equal(output.height, 2);
  for (let y = 0; y < output.height; y += 1) {
    for (let x = 0; x < output.width; x += 1) {
      const index = (y * output.width + x) * 4;
      assert.deepEqual(
        [...output.data.subarray(index, index + 4)],
        x < 2 ? [255, 0, 0, 255] : [0, 255, 0, 255]
      );
    }
  }
  assert.notEqual(
    rgbaSignature(output, 0, 0, 2, 2),
    rgbaSignature(output, 2, 0, 2, 2)
  );
});

test('normalizer leaves pixels below the alpha threshold transparent', () => {
  const source = new PNG({ width: 2, height: 1 });
  source.data.set([
    255, 0, 0, 95,
    0, 255, 0, 96
  ]);

  const output = normalizeAtlas(source, {
    columns: 2,
    rows: 1,
    frameWidth: 1,
    frameHeight: 1,
    palette: ['#ff0000', '#00ff00'],
    alphaThreshold: 96
  });

  assert.deepEqual([...output.data.subarray(0, 4)], [0, 0, 0, 0]);
  assert.deepEqual([...output.data.subarray(4, 8)], [0, 255, 0, 255]);
  assert.equal(alphaSignature(output, 0, 0, 2, 1), Buffer.from([0, 1]).toString('base64'));
  assert.equal(countOpaquePixels(output, 0, 0, 2, 1), 1);
});

test('normalizer leaves undeclared atlas cells empty', () => {
  const source = new PNG({ width: 4, height: 1 });
  for (let x = 0; x < source.width; x += 1) {
    source.data.set([255, 0, 0, 255], x * 4);
  }

  const output = normalizeAtlas(source, {
    columns: 4,
    rows: 1,
    frameWidth: 2,
    frameHeight: 2,
    frameColumnsByRow: [[0, 1]],
    palette: ['#ff0000'],
    alphaThreshold: 96
  });

  assert.equal(countOpaquePixels(output, 0, 0, 4, 2), 8);
  assert.equal(countOpaquePixels(output, 4, 0, 4, 2), 0);
});

test('packed normalizer detects irregular rows and repacks authored frames', () => {
  const source = new PNG({ width: 24, height: 16 });
  fill(source, 1, 1, 2, 5, [255, 0, 0, 255]);
  fill(source, 10, 1, 2, 5, [255, 0, 0, 255]);
  fill(source, 14, 2, 6, 4, [0, 255, 0, 255]);
  fill(source, 9, 11, 5, 4, [0, 0, 255, 255]);
  const alternateRow = new PNG({ width: 10, height: 8 });
  fill(alternateRow, 3, 2, 4, 5, [255, 255, 0, 255]);

  const output = normalizePackedAtlas(source, {
    columns: 3,
    rows: 2,
    frameWidth: 6,
    frameHeight: 6,
    frameColumnsByRow: [[0, 1], [0]],
    frameRegions: [
      [
        { left: 0, right: 11, top: 0, bottom: 7 },
        { left: 13, right: 21, top: 0, bottom: 7 }
      ],
      [{ left: 2, right: 7, top: 1, bottom: 7 }]
    ],
    palette: ['#ff0000', '#00ff00', '#0000ff', '#ffff00'],
    alphaThreshold: 96,
    framePadding: 1,
    rowSources: { 1: alternateRow }
  });

  assert.ok(countOpaquePixels(output, 0, 0, 6, 6) > 0);
  assert.ok(countOpaquePixels(output, 6, 0, 6, 6) > 0);
  assert.ok(countOpaquePixels(output, 0, 6, 6, 6) > 0);
  assert.equal(countOpaquePixels(output, 12, 0, 6, 12), 0);
  assert.notEqual(
    rgbaSignature(output, 0, 0, 6, 6),
    rgbaSignature(output, 6, 0, 6, 6)
  );
  assert.deepEqual(opaqueColors(output, 6, 0, 6, 6), [[0, 255, 0]]);
  assert.deepEqual(opaqueColors(output, 0, 6, 6, 6), [[255, 255, 0]]);
});

test('metadata maps authored columns and preserves atlas drawing data', () => {
  const anchor = { x: 4, y: 7 };
  const states = {
    idle: { row: 0, frames: [1, 0], frameMs: 100, loop: true },
    death: { row: 1, frames: [0, 1], frameMs: 120, loop: false }
  };
  const metadata = buildAtlasMetadata({
    image: 'assets/sprites/test-character.png',
    frameWidth: 8,
    frameHeight: 8,
    columns: 2,
    rows: 2,
    drawWidth: 12,
    drawHeight: 10,
    anchor,
    states
  });

  assert.equal(metadata.image, 'test-character.png');
  assert.deepEqual(
    {
      frameWidth: metadata.frameWidth,
      frameHeight: metadata.frameHeight,
      drawWidth: metadata.drawWidth,
      drawHeight: metadata.drawHeight
    },
    { frameWidth: 8, frameHeight: 8, drawWidth: 12, drawHeight: 10 }
  );
  assert.strictEqual(metadata.anchor, anchor);
  assert.strictEqual(metadata.states, states);
  assert.deepEqual(metadata.frames, {
    'idle:0': { x: 8, y: 0, w: 8, h: 8 },
    'idle:1': { x: 0, y: 0, w: 8, h: 8 },
    'death:0': { x: 0, y: 8, w: 8, h: 8 },
    'death:1': { x: 8, y: 8, w: 8, h: 8 }
  });
});

test('authored atlases are nonblank bounded state-distinct and clean outside declared cells', () => {
  for (const job of CHARACTER_ATLAS_JOBS) {
    const png = PNG.sync.read(readFileSync(resolve(ROOT, job.output)));
    const metadata = JSON.parse(readFileSync(resolve(ROOT, job.metadata), 'utf8'));
    const declared = new Set();

    assert.equal(png.width, job.spec.columns * job.spec.frameWidth);
    assert.equal(png.height, job.spec.rows * job.spec.frameHeight);
    for (const [stateName, state] of Object.entries(job.spec.states)) {
      const signatures = state.frames.map((column) => {
        declared.add(`${state.row}:${column}`);
        const x = column * job.spec.frameWidth;
        const y = state.row * job.spec.frameHeight;
        assert.ok(
          countOpaquePixels(png, x, y, job.spec.frameWidth, job.spec.frameHeight) > 0,
          `${job.key}:${stateName} is blank`
        );
        return rgbaSignature(png, x, y, job.spec.frameWidth, job.spec.frameHeight);
      });
      assert.equal(
        new Set(signatures).size,
        signatures.length,
        `${job.key}:${stateName} repeats a frame`
      );
    }
    for (let row = 0; row < job.spec.rows; row += 1) {
      for (let column = 0; column < job.spec.columns; column += 1) {
        if (declared.has(`${row}:${column}`)) continue;
        assert.equal(
          countOpaquePixels(
            png,
            column * job.spec.frameWidth,
            row * job.spec.frameHeight,
            job.spec.frameWidth,
            job.spec.frameHeight
          ),
          0,
          `${job.key}:${row}:${column} contains undeclared pixels`
        );
      }
    }
    assert.deepEqual(metadata.anchor, job.spec.anchor);
  }
});

test('the full enemy roster has distinct silhouettes and boss mass exceeds tank mass', () => {
  const roleJobs = CHARACTER_ATLAS_JOBS.filter((job) => job.key.startsWith('enemy:'));
  const silhouettes = roleJobs.map((job) => {
    const png = PNG.sync.read(readFileSync(resolve(ROOT, job.output)));
    const idle = job.spec.states.idle;
    return alphaSignature(
      png,
      idle.frames[0] * job.spec.frameWidth,
      idle.row * job.spec.frameHeight,
      job.spec.frameWidth,
      job.spec.frameHeight
    );
  });
  assert.equal(roleJobs.length, 11 + BOSS_MINION_DEFINITIONS.length);
  assert.equal(roleJobs.reduce((total, job) => total + Object.values(job.spec.states).reduce(
    (count, state) => count + state.frames.length,
    0
  ), 0), 707);
  assert.equal(new Set(silhouettes).size, roleJobs.length);

  const tankJob = CHARACTER_ATLAS_JOBS.find((job) => job.key === 'enemy:tank');
  const bossJob = CHARACTER_ATLAS_JOBS.find((job) => job.key === 'boss:rhythm_gatekeeper');
  const tank = PNG.sync.read(readFileSync(resolve(ROOT, tankJob.output)));
  const boss = PNG.sync.read(readFileSync(resolve(ROOT, bossJob.output)));
  const tankInk = countOpaquePixels(
    tank,
    0,
    0,
    tankJob.spec.frameWidth,
    tankJob.spec.frameHeight
  );
  const bossInk = countOpaquePixels(
    boss,
    0,
    0,
    bossJob.spec.frameWidth,
    bossJob.spec.frameHeight
  );
  assert.ok(bossInk > tankInk * 1.6);
});

test('ten behavior body plans remain shape-distinct at actual draw size', () => {
  const roleJobs = CHARACTER_ATLAS_JOBS.filter((job) => (
    job.key.startsWith('enemy:') && job.variantStyle && !job.variantStyle.motif
  ));
  const silhouettes = new Map(roleJobs.map((job) => [job.key, actualDrawSilhouette(job)]));

  assert.equal(roleJobs.length, 10);
  for (let left = 0; left < roleJobs.length; left += 1) {
    for (let right = left + 1; right < roleJobs.length; right += 1) {
      const a = roleJobs[left];
      const b = roleJobs[right];
      const distance = silhouetteDistance(silhouettes.get(a.key), silhouettes.get(b.key));
      assert.ok(
        distance >= 0.24,
        `${a.key} and ${b.key} are too similar in pure silhouette: ${distance.toFixed(3)}`
      );
    }
  }

  const recolorOnly = {
    ...silhouettes.get('enemy:charger'),
    pixels: silhouettes.get('enemy:charger').pixels.slice()
  };
  assert.equal(silhouetteDistance(silhouettes.get('enemy:charger'), recolorOnly), 0);
});

test('chapter minions have distinct contours at gameplay size within each faction and across shared behaviors', () => {
  const roleJobs = CHARACTER_ATLAS_JOBS.filter((job) => (
    job.key.startsWith('enemy:') && job.variantStyle && !job.variantStyle.motif
  ));
  const variantJobs = CHARACTER_ATLAS_JOBS.filter((job) => job.chapterMinion);
  const silhouettes = new Map([...roleJobs, ...variantJobs].map((job) => [
    job.key,
    actualDrawSilhouette(job)
  ]));
  const factions = new Set();

  for (const variant of variantJobs) {
    const base = roleJobs.find((job) => (
      job.spec.id === variant.chapterMinion.baseType
    ));
    const baseSilhouette = silhouettes.get(base.key);
    const variantSilhouette = silhouettes.get(variant.key);
    factions.add(variant.chapterMinion.ecosystemId);
    assert.ok(
      addedCoverage(baseSilhouette, variantSilhouette) >= 0.1,
      `${variant.key} must add at least ten percent contour coverage over ${base.key}`
    );
  }

  for (const base of roleJobs) {
    const family = variantJobs.filter((job) => (
      job.chapterMinion.baseType === base.spec.id
    ));
    assert.ok(family.length >= 2, `${base.key} needs cross-ecosystem comparisons`);
    for (let left = 0; left < family.length; left += 1) {
      for (let right = left + 1; right < family.length; right += 1) {
        const a = family[left];
        const b = family[right];
        const distance = silhouetteDistance(silhouettes.get(a.key), silhouettes.get(b.key));
        assert.ok(
          distance >= 0.16,
          `${a.key} and ${b.key} differ only by minor accessories: ${distance.toFixed(3)}`
        );
      }
    }
  }

  assert.equal(variantJobs.length, 33);
  assert.equal(factions.size, 11);
  for (const faction of factions) {
    const members = variantJobs.filter(job => job.chapterMinion.ecosystemId === faction);
    assert.equal(members.length, 3);
    for (const [index, a] of members.entries()) {
      for (const b of members.slice(index + 1)) {
        assert.ok(silhouetteDistance(silhouettes.get(a.key), silhouettes.get(b.key)) >= 0.24,
          `${faction} must distinguish ${a.key} and ${b.key} by shape`);
      }
    }
  }
});

test('boss concept animator creates seven distinct mechanism-ready state rows', () => {
  const source = new PNG({ width: 12, height: 16 });
  for (let y = 1; y < 15; y += 1) {
    for (let x = 2; x < 10; x += 1) {
      if ((x + y) % 5 === 0) continue;
      const index = (y * source.width + x) * 4;
      source.data[index] = x < 6 ? 38 : 120;
      source.data[index + 1] = 90 + y * 6;
      source.data[index + 2] = 48;
      source.data[index + 3] = 255;
    }
  }
  const states = {
    idle: { row: 0, frames: [0, 1, 2, 3] },
    move: { row: 1, frames: [0, 1, 2, 3] },
    windup: { row: 2, frames: [0, 1, 2] },
    attack: { row: 3, frames: [0, 1, 2, 3, 4, 5] },
    hurt: { row: 4, frames: [0, 1] },
    phase: { row: 5, frames: [0, 1, 2, 3, 4, 5] },
    death: { row: 6, frames: [0, 1, 2, 3, 4, 5, 6, 7] }
  };
  const spec = {
    frameWidth: 32,
    frameHeight: 32,
    columns: 8,
    rows: 7,
    anchor: { x: 16, y: 29 },
    nativeFacingX: -1,
    states
  };

  const atlas = animateBossConcept(source, {
    spec,
    alphaThreshold: 96,
    framePadding: 3,
    palette: ['#061019', '#173b26', '#31d17f', '#7dff9b', '#f1fff8', '#ff6f5c'],
    accent: '#31d17f',
    secondary: '#7dff9b'
  });

  assert.deepEqual([atlas.width, atlas.height], [256, 224]);
  for (const [stateName, state] of Object.entries(states)) {
    const signatures = state.frames.map((column) => {
      const x = column * spec.frameWidth;
      const y = state.row * spec.frameHeight;
      assert.ok(countOpaquePixels(atlas, x, y, spec.frameWidth, spec.frameHeight) > 0);
      return rgbaSignature(atlas, x, y, spec.frameWidth, spec.frameHeight);
    });
    assert.equal(new Set(signatures).size, signatures.length, stateName);
  }
  assert.equal(countOpaquePixels(atlas, 7 * spec.frameWidth, 2 * spec.frameHeight, 32, 32), 0);
});

test('every player weapon keeps distinct idle and attack silhouettes', () => {
  const playerJobs = CHARACTER_ATLAS_JOBS.filter((job) => job.key.startsWith('player:'));
  const signaturesFor = (stateName) => playerJobs.map((job) => {
    const png = PNG.sync.read(readFileSync(resolve(ROOT, job.output)));
    const state = job.spec.states[stateName];
    const column = state.frames[Math.min(1, state.frames.length - 1)];
    return alphaSignature(
      png,
      column * job.spec.frameWidth,
      state.row * job.spec.frameHeight,
      job.spec.frameWidth,
      job.spec.frameHeight
    );
  });

  assert.equal(playerJobs.length, WEAPON_ORDER.length);
  assert.equal(new Set(signaturesFor('idle')).size, WEAPON_ORDER.length);
  assert.equal(new Set(signaturesFor('attack')).size, WEAPON_ORDER.length);
});

function actualDrawSilhouette(job) {
  const png = PNG.sync.read(readFileSync(resolve(ROOT, job.output)));
  const { spec } = job;
  const canvasSize = 96;
  const anchorX = Math.round(spec.anchor.x / spec.frameWidth * spec.drawWidth);
  const anchorY = Math.round(spec.anchor.y / spec.frameHeight * spec.drawHeight);
  const originX = Math.floor(canvasSize / 2);
  const originY = 80;
  const pixels = new Uint8Array(canvasSize * canvasSize);
  let ink = 0;

  for (let y = 0; y < spec.drawHeight; y += 1) {
    for (let x = 0; x < spec.drawWidth; x += 1) {
      const sourceX = Math.min(spec.frameWidth - 1, Math.floor(x * spec.frameWidth / spec.drawWidth));
      const sourceY = Math.min(spec.frameHeight - 1, Math.floor(y * spec.frameHeight / spec.drawHeight));
      const sourceIndex = (sourceY * png.width + sourceX) * 4;
      if (png.data[sourceIndex + 3] === 0) continue;
      const targetX = originX - anchorX + x;
      const targetY = originY - anchorY + y;
      if (targetX < 0 || targetX >= canvasSize || targetY < 0 || targetY >= canvasSize) continue;
      pixels[targetY * canvasSize + targetX] = 1;
      ink += 1;
    }
  }

  return { pixels, ink };
}

function silhouetteDistance(left, right) {
  let changed = 0;
  let union = 0;
  for (let index = 0; index < left.pixels.length; index += 1) {
    changed += left.pixels[index] !== right.pixels[index];
    union += left.pixels[index] || right.pixels[index];
  }
  return union === 0 ? 0 : changed / union;
}

function addedCoverage(base, variant) {
  let added = 0;
  for (let index = 0; index < base.pixels.length; index += 1) {
    added += variant.pixels[index] && !base.pixels[index];
  }
  return added / base.ink;
}

function fill(png, x, y, width, height, color) {
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      png.data.set(color, (py * png.width + px) * 4);
    }
  }
}

function opaqueColors(png, x, y, width, height) {
  const colors = new Set();
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      const index = (py * png.width + px) * 4;
      if (png.data[index + 3] === 0) continue;
      colors.add(`${png.data[index]},${png.data[index + 1]},${png.data[index + 2]}`);
    }
  }
  return [...colors].map((color) => color.split(',').map(Number));
}
