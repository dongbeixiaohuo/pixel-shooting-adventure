import test from 'node:test';
import assert from 'node:assert/strict';

import { createWeaponSignatureSheet, getCellMetrics } from '../scripts/render-weapon-signatures.mjs';

test('attack signature sheet contains 15 nonblank pairwise-distinct cells', () => {
  const sheet = createWeaponSignatureSheet();
  assert.equal(sheet.width, 1200);
  assert.equal(sheet.height, 540);

  const cells = getCellMetrics(sheet);
  assert.equal(cells.length, 15);
  assert.ok(cells.every((cell) => cell.inkPixels > 500));
  assert.ok(cells.every((cell) => cell.uniqueColors >= 6));
  assert.equal(new Set(cells.map((cell) => cell.hash)).size, 15);
  assert.ok(cells.every((cell) => (
    cell.bounds.x >= 0
    && cell.bounds.y >= 0
    && cell.bounds.right <= 240
    && cell.bounds.bottom <= 180
  )));
});
