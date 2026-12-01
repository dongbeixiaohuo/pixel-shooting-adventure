import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PNG } from 'pngjs';

import { ATTACK_SIGNATURE_ORDER } from '../js/core/weapon-effect-profiles.js';
import { WEAPON_ORDER } from '../js/core/weapon-system.js';
import { drawWeaponEffects } from '../js/game/weapon-effect-renderer.js';

const CELL = 64;
const ART = [['flight', 4], ['contact', 8]];
const run = promisify(execFile);

test('weapon atlases have one row per attack signature and distinct frames with transparent edges', async () => {
  assert.equal(ATTACK_SIGNATURE_ORDER.length, 15);
  assert.deepEqual(WEAPON_ORDER, ATTACK_SIGNATURE_ORDER);

  for (const [kind, columns] of ART) {
    const url = new URL('../assets/sprites/weapon-' + kind + '.png', import.meta.url);
    const atlas = PNG.sync.read(await readFile(url));
    assert.equal(atlas.width, CELL * columns, kind);
    assert.equal(atlas.height, CELL * ATTACK_SIGNATURE_ORDER.length, kind);
    const frames = new Set();

    for (const [row, weaponId] of ATTACK_SIGNATURE_ORDER.entries()) {
      for (let column = 0; column < columns; column += 1) {
        const name = [kind, weaponId, 'frame ' + column].join(' ');
        const frame = createHash('sha256');
        let ink = 0;
        let hasEdgeInk = false;

        for (let y = 0; y < CELL; y += 1) {
          const start = ((row * CELL + y) * atlas.width + column * CELL) * 4;
          const line = atlas.data.subarray(start, start + CELL * 4);
          frame.update(line);
          for (let x = 0; x < CELL; x += 1) {
            if (!line[x * 4 + 3]) continue;
            ink += 1;
            if (x === 0 || x === CELL - 1 || y === 0 || y === CELL - 1) hasEdgeInk = true;
          }
        }

        assert.ok(ink > 0, name + ' should be visible');
        assert.equal(hasEdgeInk, false, name + ' should fit inside its cell');
        const hash = frame.digest('hex');
        assert.equal(frames.has(hash), false, name + ' should have unique pixels');
        frames.add(hash);
      }
    }
  }
});

test('weapon release and hit renderers select the authored row and four-frame sequence', () => {
  const contact = { complete: true, naturalWidth: CELL * 8 };
  const calls = [];
  const ctx = {
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    drawImage(image, ...rect) { calls.push([image, ...rect.slice(0, 4)]); }
  };

  for (const [row, weaponId] of ATTACK_SIGNATURE_ORDER.entries()) {
    for (const [kind, offset] of [['release_signature', 0], ['weapon_hit', 4]]) {
      for (const [frame, lifeMs] of [100, 70, 40, 10].entries()) {
        drawWeaponEffects(ctx, [{ kind, weaponId, x: 0, y: 0, lifeMs, maxLifeMs: 100 }],
          'combat', { art: { contact } });
        assert.deepEqual(calls.pop(), [contact, (offset + frame) * CELL, row * CELL, CELL, CELL],
          [weaponId, kind, frame].join(' '));
        assert.equal(calls.length, 0, 'each effect draws one contact frame');
      }
    }
  }
});

test('the shipped weapon atlases match their offline generators', async () => {
  await Promise.all(ART.map(([kind]) => {
    const script = fileURLToPath(new URL('../scripts/build-weapon-' + kind + '-art.mjs', import.meta.url));
    return run(process.execPath, [script, '--check']);
  }));
});
