import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PNG } from 'pngjs';
import { drawGroundLine, drawGroundSurface } from '../js/game/ground-hazard-art.js';
import { HostileProjectileRenderer } from '../js/game/hostile-projectile-renderer.js';

const atlas = { naturalWidth: 176 };
const line = { x1: 12, y1: 36, x2: 192, y2: 36, width: 10 };

function probe() {
  const calls = [];
  const record = (method) => (...args) => calls.push([method, ...args]);
  const methods = ['save', 'restore', 'setLineDash', 'beginPath', 'moveTo', 'lineTo', 'fill', 'stroke', 'drawImage'];
  const ctx = Object.fromEntries(methods.map(method => [method, record(method)]));
  ctx.createPattern = (tile, mode) => {
    record('createPattern')(tile, mode);
    return { mode };
  };
  ctx.canvas = { ownerDocument: { createElement: () => ({ getContext: () => ({ drawImage: record('crop') }) }) } };
  return { ctx, calls };
}

test('sprout line has deterministic stages and an immediate asset-independent fallback', () => {
  const draw = (image, active, progress, reducedEffects) => {
    const { ctx, calls } = probe();
    assert.equal(drawGroundLine(ctx, line, image, 'sprout_line', active, progress, reducedEffects), true);
    return calls;
  };
  const warning = draw(atlas, false, 0.4, false);
  assert.deepEqual(warning, draw(atlas, false, 0.4, false));
  const seedlings = warning.filter(([method]) => method === 'drawImage');
  const thorns = draw(atlas, true, 0.4, false).filter(([method]) => method === 'drawImage');
  assert.equal(seedlings.length, 8);
  assert.equal(thorns.length, 8);
  assert.equal(seedlings[0][2], 128);
  assert.equal(thorns[0][2], 152);
  const gaps = seedlings.slice(1).map((call, index) => call[6] - seedlings[index][6]);
  assert.ok(new Set(gaps).size > 1);
  assert.ok(warning.filter(([method]) => method === 'setLineDash').every(([, dash]) => dash.length === 0));
  assert.equal(draw(atlas, true, 0.4, true).filter(([method]) => method === 'drawImage').length, 5);
  const fallback = draw(null, false, 0.4, false);
  assert.equal(fallback.filter(([method]) => method === 'drawImage').length, 0);
  assert.equal(fallback.filter(([method]) => method === 'fill').length, 8);
  assert.ok(fallback.some(([method]) => method === 'stroke'));
  assert.equal(drawGroundLine(probe().ctx, line, atlas, 'other_zone', true), false);
});

test('area material fills the supplied compound path and uses cached themed tiles', () => {
  const { ctx, calls } = probe();
  drawGroundSurface(ctx, null, false, 'growth_ring');
  assert.deepEqual(calls, []);
  for (const visualKind of ['growth_ring', 'vent_heat_floor', 'axis_reverse_pull', 'silent_ring_one', 'north_pull']) {
    drawGroundSurface(ctx, atlas, false, visualKind);
  }
  assert.deepEqual(calls.filter(([method]) => method === 'crop').map(call => call[2]), [0, 32, 64, 96]);
  const fills = calls.filter(([method]) => method === 'fill');
  assert.equal(fills.length, 5);
  assert.ok(fills.every(([, rule]) => rule === 'evenodd'));
});

test('a broken memory tide texture leaves the outline, actor layer and other materials intact', () => {
  for (const method of ['getContext', 'createPattern', 'fill']) {
    const { ctx, calls } = probe();
    let depth = 0, failures = 0;
    const fail = () => { failures++; throw new Error('texture unavailable'); };
    ctx.save = () => { depth++; };
    ctx.restore = () => { depth--; };
    ctx.closePath = () => {};
    ctx.canvas.ownerDocument.createElement = () => ({
      getContext(type, options) {
        calls.push(['tile', type, options]);
        if (method === 'getContext') return fail();
        return { drawImage() {} };
      }
    });
    if (method === 'createPattern') ctx.createPattern = fail;
    if (method === 'fill') ctx.fill = rule => { if (rule === 'evenodd') fail(); };
    const renderer = new HostileProjectileRenderer(ctx);
    renderer.groundAtlas = { naturalWidth: 176 };
    const cue = { kind: 'area', visualKind: 'regent_memory_floor', counterKind: 'reposition',
      shapes: [{ type: 'rect', x: 0, y: 301, width: 800, height: 100 }] };
    for (let frame = 0; frame < 2; frame++) {
      assert.equal(renderer.drawTelegraph(cue), true, method);
      assert.equal(depth, 0);
    }
    assert.equal(failures, 1);
    assert.equal(calls.filter(([m]) => m === 'stroke').length, 4);
    assert.deepEqual(calls.find(([m]) => m === 'tile'), ['tile', '2d', { willReadFrequently: true }]);
    const other = probe();
    drawGroundSurface(other.ctx, renderer.groundAtlas, true, 'growth_ring');
    assert.ok(other.calls.some(([m]) => m === 'fill'));
  }
});

test('ground atlas includes four textured materials and taller active thorns', () => {
  const image = PNG.sync.read(readFileSync(new URL('../assets/sprites/ground-hazards.png', import.meta.url)));
  assert.equal(image.width, 176);
  assert.equal(image.height, 32);
  const firstPixel = (left, width) => {
    for (let y = 0; y < image.height; y += 1) {
      for (let x = left; x < left + width; x += 1) {
        if (image.data[(y * image.width + x) * 4 + 3] > 0) return y;
      }
    }
    return image.height;
  };
  for (const x of [0, 32, 64, 96]) assert.ok(firstPixel(x, 32) < 16);
  assert.ok(firstPixel(128, 24) - firstPixel(152, 24) >= 9);
});
