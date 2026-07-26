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
    hashes.push(createHash('sha256').update(bytes).digest('hex'));
  }

  assert.equal(new Set(hashes).size, 55);
});

test('all eleven battlefield kits are built from GPT Image master sheets', async () => {
  const manifest = JSON.parse(await readFile(new URL('../assets/backgrounds/manifest.json', import.meta.url), 'utf8'));

  assert.equal(manifest.version, 3);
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

  assert.equal(renderer.draw(ctx, {
    level: 38,
    worldTimeMs: 2400,
    boss: null
  }, 800, 600), true);

  const draw = calls.find((call) => call.name === 'drawImage');
  assert.match(draw.args[0].src, /atlas-gate-stage-3\.png$/);
  assert.deepEqual(draw.args.slice(1), [0, 0, 800, 600]);
  assert.equal(images.length, 55);
  assert.ok(calls.some((call) => call.name === 'fillRect'));
  assert.ok(calls.some((call) => call.name === 'stroke'));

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
