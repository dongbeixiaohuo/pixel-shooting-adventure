import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { WEAPON_ORDER } from '../js/core/weapon-system.js';
import { drawLootPickup } from '../js/game/loot-renderer.js';
import { updateGems } from '../js/game/motion-system.js';
import { createGemDrop, createWeaponGemDrop } from '../js/game/resource-system.js';
import { GEM_META } from '../js/game/world-data.js';

const art = {
  gems: { complete: true, naturalWidth: 128 },
  weapons: { complete: true, naturalWidth: 40 }
};

function spriteRect(drop, reduced = false) {
  let rect;
  const ctx = { fillRect() {}, drawImage(...args) { rect = args; } };
  drawLootPickup(ctx, drop, art, reduced);
  return rect;
}

test('all currency and weapon drops use their own field artwork', () => {
  for (const [row, type] of Object.keys(GEM_META).entries()) {
    const gem = createGemDrop(30, 42, type, () => 0);
    assert.deepEqual(spriteRect(gem).slice(0, 5), [art.gems, 0, row * 32, 32, 32]);
  }
  for (const [row, id] of WEAPON_ORDER.entries()) {
    const weapon = createWeaponGemDrop(30, 42, id);
    assert.deepEqual(spriteRect(weapon).slice(0, 5), [art.weapons, 0, row * 40, 40, 40]);
  }
});

test('drop lift and facet glints follow world time and reduce to a steady sprite in low effects', () => {
  const gem = createGemDrop(250, 250, 'ultimate', () => 0);
  const player = { x: 0, y: 0, width: 20, height: 20 };
  gem.vx = 0;
  const initial = spriteRect(gem);
  updateGems([gem], 180, player);
  const airborne = spriteRect(gem);
  assert.equal(airborne[1], 32);
  assert.ok(airborne[6] < initial[6]);
  updateGems([gem], 0, player);
  assert.deepEqual(spriteRect(gem), airborne);
  assert.deepEqual(spriteRect(gem, true), initial);
  updateGems([gem], 180, player);
  assert.ok(spriteRect(gem)[6] > airborne[6]);
});

test('shipped loot sheets match their generators', () => {
  for (const kind of ['gems', 'weapons']) {
    const script = fileURLToPath(new URL('../scripts/build-loot-' + kind + '.mjs', import.meta.url));
    execFileSync(process.execPath, [script, '--check']);
  }
});
