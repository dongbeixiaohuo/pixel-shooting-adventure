import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { PNG } from 'pngjs';

import {
  getBattlefieldBackground,
  getBackgroundAnimation
} from '../js/game/battlefield-background-data.js';
import { BattlefieldBackgroundRenderer } from '../js/game/battlefield-background-renderer.js';

test('levels 1-5 resolve five progressive Thorn Court scenes and later levels keep the fallback', () => {
  const scenes = Array.from({ length: 5 }, (_, index) => getBattlefieldBackground(index + 1));

  assert.deepEqual(scenes.map((scene) => scene.ecosystemId), Array(5).fill('thorn_court'));
  assert.deepEqual(scenes.map((scene) => scene.stage), [1, 2, 3, 4, 5]);
  assert.equal(new Set(scenes.map((scene) => scene.id)).size, 5);
  assert.equal(new Set(scenes.map((scene) => scene.asset)).size, 5);
  assert.equal(scenes[4].bossArena, true);
  assert.equal(scenes.slice(0, 4).every((scene) => scene.bossArena === false), true);
  assert.equal(getBattlefieldBackground(6), null);
});

test('background motion is determined by world time and only the boss arena reacts to boss phase', () => {
  const stageFour = getBattlefieldBackground(4);
  const bossStage = getBattlefieldBackground(5);
  const beforeFreeze = getBackgroundAnimation(stageFour, 2400, 1);
  const whileFrozen = getBackgroundAnimation(stageFour, 2400, 3);
  const afterMovement = getBackgroundAnimation(stageFour, 2760, 1);

  assert.deepEqual(whileFrozen, beforeFreeze);
  assert.notDeepEqual(afterMovement, beforeFreeze);
  assert.equal(beforeFreeze.arenaInfluence, 0);

  const bossPhaseOne = getBackgroundAnimation(bossStage, 2400, 1);
  const bossPhaseThree = getBackgroundAnimation(bossStage, 2400, 3);
  assert.ok(bossPhaseThree.arenaInfluence > bossPhaseOne.arenaInfluence);
  assert.equal(bossPhaseOne.sporeOffsetY, bossPhaseThree.sporeOffsetY);
});

test('Thorn Court ships five nonblank pairwise-distinct 400x300 pixel scenes', async () => {
  const scenes = Array.from({ length: 5 }, (_, index) => getBattlefieldBackground(index + 1));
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

  assert.equal(new Set(hashes).size, 5);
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
    level: 3,
    worldTimeMs: 2400,
    boss: null
  }, 800, 600), true);

  const draw = calls.find((call) => call.name === 'drawImage');
  assert.match(draw.args[0].src, /thorn-court-stage-3\.png$/);
  assert.deepEqual(draw.args.slice(1), [0, 0, 800, 600]);
  assert.equal(images.length, 5);
  assert.ok(calls.some((call) => call.name === 'fillRect'));
  assert.ok(calls.some((call) => call.name === 'stroke'));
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
