import test from 'node:test';
import assert from 'node:assert/strict';
import { drawWeaponProjectile } from '../js/game/weapon-effect-renderer.js';

function render(projectile, options) {
  const calls = [];
  const ctx = new Proxy({}, {
    get(target, key) {
      if (!(key in target)) target[key] = (...args) => calls.push([key, ...args]);
      return target[key];
    },
    set(target, key, value) { calls.push([key, value]); target[key] = value; return true; }
  });
  assert.equal(drawWeaponProjectile(ctx, projectile, options), true);
  return calls;
}

test('starting blade responds to the real recall state and uses a single sprite in reduced effects', () => {
  const blade = { weaponId: 'basic_knife', visualType: 'rune_blade', x: 0, y: 0,
    width: 8, height: 8, vx: 1, vy: 0, ageMs: 130, color: '#5ee7ff',
    trailMaxSegments: 3, trail: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }] };
  const outbound = render(blade, {});
  const returning = render({ ...blade, recalling: true }, {});
  assert.ok(outbound.some(([key, value]) => key === 'fillStyle' && value === '#d5c7a4'));
  assert.ok(returning.some(([key, value]) => key === 'strokeStyle' && value === '#73f6eb'));
  assert.notDeepEqual(outbound, returning);
  const flight = { complete: true, naturalWidth: 256 };
  const reduced = render(blade, { reducedEffects: true, art: { flight } });
  const sprite = reduced.find(([key]) => key === 'drawImage');
  assert.deepEqual(sprite.slice(1, 6), [flight, 0, 0, 64, 64]);
  assert.ok(!reduced.some(([key, value]) => key === 'fillStyle' && value === '#d5c7a4'));
});
