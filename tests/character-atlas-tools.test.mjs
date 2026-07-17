import test from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';

import {
  alphaSignature,
  buildAtlasMetadata,
  countOpaquePixels,
  normalizeAtlas,
  rgbaSignature
} from '../scripts/lib/character-atlas-tools.mjs';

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
