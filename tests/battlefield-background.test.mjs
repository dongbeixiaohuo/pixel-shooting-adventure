import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { PNG } from 'pngjs';

import {
  BATTLEFIELD_BACKGROUND_KITS,
  getBattlefieldBackground,
  getBackgroundAnimation
} from '../js/game/battlefield-background-data.js';
import {
  BattlefieldBackgroundRenderer,
  SUPPORTED_BACKGROUND_MOTIONS
} from '../js/game/battlefield-background-renderer.js';
import { getBossEcosystemForLevel } from '../js/game/boss-ecosystem-data.js';

const BACKGROUND_PALETTE_LIMIT = 48;

test('all 55 campaign levels resolve eleven distinct five-stage battlefield kits', () => {
  const scenes = Array.from({ length: 55 }, (_, index) => getBattlefieldBackground(index + 1));
  const kits = Object.values(BATTLEFIELD_BACKGROUND_KITS);

  assert.equal(kits.length, 11);
  assert.equal(scenes.every(Boolean), true);
  assert.equal(new Set(scenes.map((scene) => scene.id)).size, 55);
  assert.equal(new Set(scenes.map((scene) => scene.asset)).size, 55);
  assert.equal(new Set(kits.map((kit) => kit.motif)).size, 11);
  assert.equal(new Set(kits.map((kit) => kit.motion)).size, 11);
  assert.deepEqual(
    [...new Set(kits.map((kit) => kit.motion))].sort(),
    [...SUPPORTED_BACKGROUND_MOTIONS].sort()
  );
  for (let level = 1; level <= 55; level += 1) {
    const scene = scenes[level - 1];
    assert.equal(scene.ecosystemId, getBossEcosystemForLevel(level).id, `level ${level}`);
    assert.equal(scene.stage, ((level - 1) % 5) + 1, `level ${level}`);
    assert.equal(scene.bossArena, level % 5 === 0, `level ${level}`);
  }
});

test('background motion is world-time deterministic and only each boss arena reacts to phase', () => {
  for (let ecosystemIndex = 0; ecosystemIndex < 11; ecosystemIndex += 1) {
    const levelStart = ecosystemIndex * 5 + 1;
    const stageFour = getBattlefieldBackground(levelStart + 3);
    const bossStage = getBattlefieldBackground(levelStart + 4);
    const beforeFreeze = getBackgroundAnimation(stageFour, 2400, 1);
    const whileFrozen = getBackgroundAnimation(stageFour, 2400, 3);
    const afterMovement = getBackgroundAnimation(stageFour, 2760, 1);

    assert.deepEqual(whileFrozen, beforeFreeze, stageFour.ecosystemId);
    assert.notDeepEqual(afterMovement, beforeFreeze, stageFour.ecosystemId);
    assert.equal(beforeFreeze.arenaInfluence, 0, stageFour.ecosystemId);

    const bossPhaseOne = getBackgroundAnimation(bossStage, 2400, 1);
    const bossPhaseThree = getBackgroundAnimation(bossStage, 2400, 3);
    assert.ok(bossPhaseThree.arenaInfluence > bossPhaseOne.arenaInfluence, bossStage.ecosystemId);
    assert.equal(bossPhaseOne.ambientOffsetY, bossPhaseThree.ambientOffsetY, bossStage.ecosystemId);
  }
});

test('campaign ships 55 nonblank pairwise-distinct 400x300 pixel scenes', async () => {
  const scenes = Array.from({ length: 55 }, (_, index) => getBattlefieldBackground(index + 1));
  const hashes = [];

  for (const scene of scenes) {
    const bytes = await readFile(new URL(`../${scene.asset}`, import.meta.url));
    const png = PNG.sync.read(bytes);
    const colors = new Set();
    let opaquePixels = 0;

    assert.equal(png.width, 400, scene.id);
    assert.equal(png.height, 300, scene.id);
    for (let index = 0; index < png.data.length; index += 4) {
      if (png.data[index + 3] > 0) opaquePixels += 1;
      colors.add(`${png.data[index]},${png.data[index + 1]},${png.data[index + 2]},${png.data[index + 3]}`);
    }

    assert.equal(opaquePixels, 400 * 300, `${scene.id} should cover the full arena`);
    assert.ok(colors.size >= 12, `${scene.id} needs enough material and landmark colors`);
    assert.ok(colors.size <= BACKGROUND_PALETTE_LIMIT, `${scene.id} should use a deliberate pixel-art palette`);
    assert.equal(countSolidPixelBlocks(png, 2), 200 * 150, `${scene.id} should preserve a strict 2x2 pixel grid`);
    const detail = measureLogicalDetail(png, 2);
    assert.ok(
      detail.center <= detail.edge * 0.92,
      `${scene.id} should keep the combat center quieter than its frame (${detail.center.toFixed(2)} vs ${detail.edge.toFixed(2)})`
    );
    hashes.push(createHash('sha256').update(bytes).digest('hex'));
  }

  assert.equal(new Set(hashes).size, 55);
});

test('all eleven battlefield kits are built from GPT Image master sheets', async () => {
  const manifest = JSON.parse(await readFile(new URL('../assets/backgrounds/manifest.json', import.meta.url), 'utf8'));

  assert.equal(manifest.version, 4);
  assert.deepEqual(manifest.pixelArt, {
    logicalWidth: 200,
    logicalHeight: 150,
    paletteLimit: BACKGROUND_PALETTE_LIMIT,
    downsample: 'area-average',
    centerTreatment: 'low-pass-desaturate'
  });
  assert.equal(Object.keys(manifest.kits).length, 11);
  for (const [ecosystemId, kit] of Object.entries(manifest.kits)) {
    assert.equal(kit.source, 'gpt-image-master-sheet', ecosystemId);
    assert.match(kit.masterAsset, /assets\/source\/backgrounds\/gpt\/.+-master\.png$/, ecosystemId);
    assert.equal(kit.scenes.length, 5, ecosystemId);
  }
});

test('runtime renderer uses the authored scene and keeps all ambient layers world-time driven', () => {
  const calls = [];
  const images = [];
  const renderer = new BattlefieldBackgroundRenderer((src) => {
    const image = { src, complete: true, naturalWidth: 400 };
    images.push(image);
    return image;
  });
  const ctx = makeContextRecorder(calls);
  assert.equal(images.length, 0, 'constructor should not download the whole campaign');

  assert.equal(renderer.draw(ctx, {
    level: 38,
    worldTimeMs: 2400,
    boss: null
  }, 800, 600), true);

  const draw = calls.find((call) => call.name === 'drawImage');
  assert.match(draw.args[0].src, /atlas-gate-stage-3\.png$/);
  assert.deepEqual(draw.args.slice(1), [0, 0, 800, 600]);
  assert.equal(images.length, 2, 'current scene and its next scene only');
  renderer.draw(ctx, { level: 38, worldTimeMs: 2400 }, 800, 600);
  assert.equal(images.length, 2, 'repeat frames reuse images');
  assert.ok(calls.some((call) => call.name === 'fillRect'));
  assert.ok(calls.some((call) => call.name === 'stroke'));

  calls.length = 0;
  assert.equal(renderer.draw(ctx, {
    level: 55,
    worldTimeMs: 2760,
    boss: null,
    runStage: 'hidden_trial',
    hiddenTrial: { stage: 2 }
  }, 800, 600), true);
  assert.ok(calls.some((call) => call.name === 'strokeRect'
    && call.args[0] === 18
    && call.args[1] === 18
    && call.args[2] === 764
    && call.args[3] === 564));

  for (let level = 3; level <= 53; level += 5) {
    calls.length = 0;
    assert.equal(renderer.draw(ctx, { level, worldTimeMs: 2760, boss: null }, 800, 600), true);
    for (const call of calls) {
      for (const argument of call.args) {
        if (typeof argument === 'number') assert.equal(Number.isFinite(argument), true, `${level}:${call.name}`);
      }
    }
  }
});

function countSolidPixelBlocks(png, scale) {
  let solidBlocks = 0;
  for (let y = 0; y < png.height; y += scale) {
    for (let x = 0; x < png.width; x += scale) {
      const first = (y * png.width + x) * 4;
      let solid = true;
      for (let offsetY = 0; offsetY < scale && solid; offsetY += 1) {
        for (let offsetX = 0; offsetX < scale && solid; offsetX += 1) {
          const index = ((y + offsetY) * png.width + x + offsetX) * 4;
          for (let channel = 0; channel < 4; channel += 1) {
            if (png.data[index + channel] !== png.data[first + channel]) solid = false;
          }
        }
      }
      if (solid) solidBlocks += 1;
    }
  }
  return solidBlocks;
}

function measureLogicalDetail(png, scale) {
  const width = png.width / scale;
  const height = png.height / scale;
  let centerTotal = 0;
  let centerPairs = 0;
  let edgeTotal = 0;
  let edgePairs = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width - 1; x += 1) {
      const current = (y * scale * png.width + x * scale) * 4;
      const next = (y * scale * png.width + (x + 1) * scale) * 4;
      const delta = Math.abs(luminance(png.data, current) - luminance(png.data, next));
      const isCenter = x >= width * 0.2 && x < width * 0.8 && y >= height * 0.2 && y < height * 0.8;
      if (isCenter) {
        centerTotal += delta;
        centerPairs += 1;
      } else {
        edgeTotal += delta;
        edgePairs += 1;
      }
    }
  }

  return {
    center: centerTotal / centerPairs,
    edge: edgeTotal / edgePairs
  };
}

function luminance(bytes, index) {
  return bytes[index] * 0.2126 + bytes[index + 1] * 0.7152 + bytes[index + 2] * 0.0722;
}

function makeContextRecorder(calls) {
  return new Proxy({
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    shadowBlur: 0,
    shadowColor: '',
    lineDashOffset: 0
  }, {
    get(target, name) {
      if (!(name in target)) {
        target[name] = (...args) => calls.push({ name, args });
      }
      return target[name];
    },
    set(target, name, value) {
      target[name] = value;
      return true;
    }
  });
}
