import test from 'node:test';
import assert from 'node:assert/strict';

import { CharacterSpriteRenderer } from '../js/game/character-sprite-renderer.js';

test('character images load only for drawn subjects, with repeat frames deduplicated', () => {
  const requests = [];
  const renderer = new CharacterSpriteRenderer((url) => {
    requests.push(url);
    return { complete: false };
  });
  assert.equal(requests.length, 0);
  renderer.measure({ kind: 'player', weaponId: 'basic_knife' });
  assert.equal(requests.length, 0);
  renderer.draw({}, {}, { kind: 'player', weaponId: 'basic_knife' });
  renderer.draw({}, {}, { kind: 'player', weaponId: 'basic_knife' });
  assert.equal(requests.length, 1);
  renderer.draw({}, {}, { kind: 'boss', id: 'rhythm_gatekeeper' });
  assert.equal(requests.length, 2);
});

test('draws an integer-pixel attack frame and mirrors a left-facing player', () => {
  const image = { complete: true, naturalWidth: 288 };
  const renderer = new CharacterSpriteRenderer(() => image);
  const { ctx, calls } = makeContextRecorder();

  const drawn = renderer.draw(ctx, {
    x: 10.4,
    y: 20.4,
    width: 23.2,
    height: 24.2,
    facingX: 1,
    visual: { state: 'attack', elapsedMs: 140, facingX: -1 }
  }, {
    kind: 'player',
    weaponId: 'basic_knife'
  });

  assert.equal(drawn, true);
  assert.deepEqual(findCall(calls, 'translate').args, [22, 45]);
  assert.deepEqual(findCall(calls, 'scale').args, [-1, 1]);

  const drawImage = findCall(calls, 'drawImage');
  assert.deepEqual(drawImage.args.slice(1, 5), [96, 144, 48, 48]);
  assert.equal(drawImage.args.slice(5).every(Number.isInteger), true);
  assert.deepEqual(drawImage.args.slice(5), [-24, -43, 48, 48]);
  assert.equal(calls.filter((call) => call.name === 'save').length, 1);
  assert.equal(calls.filter((call) => call.name === 'restore').length, 1);
});

test('mirrors a left-authored boss only when it faces right', () => {
  const image = { complete: true, naturalWidth: 768 };
  const renderer = new CharacterSpriteRenderer(() => image);
  const subject = { kind: 'boss', id: 'rhythm_gatekeeper' };

  const left = makeContextRecorder();
  assert.equal(renderer.draw(left.ctx, {
    x: 100,
    y: 100,
    width: 64,
    height: 64,
    visual: { state: 'idle', elapsedMs: 0, facingX: -1 }
  }, subject), true);
  assert.equal(left.calls.some((call) => call.name === 'scale'), false);

  const right = makeContextRecorder();
  assert.equal(renderer.draw(right.ctx, {
    x: 100,
    y: 100,
    width: 64,
    height: 64,
    visual: { state: 'idle', elapsedMs: 0, facingX: 1 }
  }, subject), true);
  assert.deepEqual(findCall(right.calls, 'scale').args, [-1, 1]);
});

test('restores canvas state and preserves errors thrown by drawImage', () => {
  const image = { complete: true, naturalWidth: 128 };
  const renderer = new CharacterSpriteRenderer(() => image);
  const { ctx, calls } = makeContextRecorder();
  const entity = { x: 0, y: 0, width: 16, height: 16 };
  const drawError = new Error('draw failed');
  ctx.drawImage = (...args) => {
    calls.push({ name: 'drawImage', args });
    throw drawError;
  };

  assert.throws(
    () => renderer.draw(ctx, entity, { kind: 'enemy', id: 'charger' }),
    (error) => error === drawError
  );
  assert.deepEqual(calls.map((call) => call.name), [
    'save',
    'translate',
    'drawImage',
    'restore'
  ]);
});

test('returns false for an unknown subject even when images are ready', () => {
  const renderer = new CharacterSpriteRenderer(
    () => ({ complete: true, naturalWidth: 128 })
  );
  const { ctx, calls } = makeContextRecorder();
  const entity = { x: 0, y: 0, width: 16, height: 16 };

  assert.equal(renderer.draw(ctx, entity, { kind: 'enemy', id: 'missing' }), false);
  assert.deepEqual(calls, []);
});

test('scales authored splitter children while keeping integer destination geometry', () => {
  const renderer = new CharacterSpriteRenderer(
    () => ({ complete: true, naturalWidth: 160 })
  );
  const { ctx, calls } = makeContextRecorder();

  const drawn = renderer.draw(ctx, {
    x: 100,
    y: 120,
    width: 16,
    height: 16,
    visual: { state: 'idle', elapsedMs: 0, facingX: 1 }
  }, {
    kind: 'enemy',
    id: 'splitter',
    scale: 0.62
  });

  assert.equal(drawn, true);
  const drawImage = findCall(calls, 'drawImage');
  assert.deepEqual(drawImage.args.slice(5), [-18, -32, 36, 36]);
  assert.equal(drawImage.args.slice(5).every(Number.isInteger), true);
});

test('measures role-specific visuals independently from entity collision size', () => {
  const renderer = new CharacterSpriteRenderer(() => null);

  assert.deepEqual(renderer.measure({ kind: 'enemy', id: 'speedster' }), {
    drawWidth: 48,
    drawHeight: 48,
    anchorX: 24,
    anchorY: 44
  });
  assert.deepEqual(renderer.measure({ kind: 'enemy', id: 'tank' }), {
    drawWidth: 76,
    drawHeight: 76,
    anchorX: 38,
    anchorY: 68
  });
  assert.deepEqual(renderer.measure({ kind: 'enemy', id: 'splitter', scale: 0.62 }), {
    drawWidth: 36,
    drawHeight: 36,
    anchorX: 18,
    anchorY: 32
  });
  assert.equal(renderer.measure({ kind: 'enemy', id: 'missing' }), null);
});

test('returns false without drawing while a known image is incomplete', () => {
  const renderer = new CharacterSpriteRenderer(
    () => ({ complete: false, naturalWidth: 128 })
  );
  const { ctx, calls } = makeContextRecorder();
  const entity = { x: 0, y: 0, width: 16, height: 16 };

  assert.equal(renderer.draw(ctx, entity, { kind: 'enemy', id: 'charger' }), false);
  assert.deepEqual(calls, []);
});

test('returns false without drawing when a known image is missing', () => {
  const renderer = new CharacterSpriteRenderer(() => null);
  const { ctx, calls } = makeContextRecorder();
  const entity = { x: 0, y: 0, width: 16, height: 16 };

  assert.equal(renderer.draw(ctx, entity, { kind: 'enemy', id: 'charger' }), false);
  assert.deepEqual(calls, []);
});

test('warns once when a completed character image failed to load', () => {
  const warnings = [];
  const renderer = new CharacterSpriteRenderer(
    () => ({ complete: true, naturalWidth: 0 }),
    (message) => warnings.push(message)
  );
  const { ctx, calls } = makeContextRecorder();
  const entity = { x: 0, y: 0, width: 16, height: 16 };
  const subject = { kind: 'enemy', id: 'charger' };

  assert.equal(renderer.draw(ctx, entity, subject), false);
  assert.equal(renderer.draw(ctx, entity, subject), false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /enemy:charger/);
  assert.match(warnings[0], /assets\/sprites\/enemies\/charger\.png/);
  assert.deepEqual(calls, []);
});

function makeContextRecorder() {
  const calls = [];
  const ctx = new Proxy({}, {
    get(target, name) {
      if (!(name in target)) {
        target[name] = (...args) => calls.push({ name, args });
      }
      return target[name];
    }
  });
  return { ctx, calls };
}

function findCall(calls, name) {
  const call = calls.find((candidate) => candidate.name === name);
  assert.ok(call, `expected ${name} to be called`);
  return call;
}
