import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

import { BOSS_ECOSYSTEMS } from '../js/game/boss-ecosystem-data.js';
import { CHARACTER_ANIMATION_SPECS } from '../js/game/character-animation-data.js';
import { alphaSignature, countOpaquePixels, rgbaSignature } from '../scripts/lib/character-atlas-tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('campaign bosses ship distinct poses in their original atlas layouts', () => {
  for (const { bossVisualId } of BOSS_ECOSYSTEMS) {
    const spec = CHARACTER_ANIMATION_SPECS[`boss:${bossVisualId}`];
    const atlas = PNG.sync.read(readFileSync(resolve(ROOT, spec.image)));
    const width = bossVisualId === 'rhythm_gatekeeper' ? 96 : 128;
    assert.equal(spec.frameWidth, width, bossVisualId);
    assert.equal(spec.frameHeight, width, bossVisualId);
    assert.equal(atlas.width, spec.columns * width, bossVisualId);
    assert.equal(atlas.height, spec.rows * width, bossVisualId);
    const poses = new Map();

    for (const [name, state] of Object.entries(spec.states)) {
      const silhouettes = new Set();
      const y = state.row * width;
      for (let column = 0; column < spec.columns; column += 1) {
        const x = column * width;
        const key = `${bossVisualId}:${name}:${column}`;
        const painted = countOpaquePixels(atlas, x, y, width, width);
        if (!state.frames.includes(column)) {
          assert.equal(painted, 0, key);
          continue;
        }
        assert.ok(painted > 5, `${key} must have visible artwork`);
        assert.equal(countOpaquePixels(atlas, x, y, width, 1), 0, `${key} top gutter`);
        assert.equal(countOpaquePixels(atlas, x, y + width - 1, width, 1), 0, `${key} bottom gutter`);
        assert.equal(countOpaquePixels(atlas, x, y, 1, width), 0, `${key} left gutter`);
        assert.equal(countOpaquePixels(atlas, x + width - 1, y, 1, width), 0, `${key} right gutter`);
        const signature = rgbaSignature(atlas, x, y, width, width);
        assert.ok(!poses.has(signature), `${key} repeats ${poses.get(signature)}`);
        poses.set(signature, key);
        silhouettes.add(alphaSignature(atlas, x, y, width, width));
      }
      if (name === 'windup' || name === 'attack' || name === 'phase') {
        assert.equal(silhouettes.size, state.frames.length, `${bossVisualId}:${name} shape progression`);
      }
    }
  }
});
