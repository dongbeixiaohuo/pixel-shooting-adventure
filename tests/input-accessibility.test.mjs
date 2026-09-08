import test from 'node:test';
import assert from 'node:assert/strict';
import { InputManager } from '../js/game/input-manager.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

function mountInput(options) {
  const handlers = new Map();
  const input = new InputManager({
    addEventListener(type, handler) { handlers.set(type, handler); },
    removeEventListener() {}
  }, options);
  const key = (code, tagName = 'CANVAS', closest = () => null) => {
    let prevented = false;
    handlers.get('keydown')({ code, target: { tagName, closest }, preventDefault() { prevented = true; } });
    return prevented;
  };
  return { input, key, handlers };
}

test('Tab is always available for native keyboard focus navigation', () => {
  const { input, key } = mountInput();
  assert.equal(key('Tab'), false);
  assert.equal(input.consume('Tab'), false);
});

test('buttons links and details retain native Space behavior and do not trigger shooting', () => {
  for (const tag of ['BUTTON', 'A', 'SUMMARY']) {
    const { input, key } = mountInput();
    assert.equal(key('Space', tag), false, tag);
    assert.equal(input.wantsShoot(), false, tag);
  }
  const { input, key } = mountInput();
  assert.equal(key('Space', 'SPAN', () => ({ tagName: 'BUTTON' })), false);
  assert.equal(input.wantsShoot(), false);
});

test('the engine can disable gameplay capture in menus while allowing pause shortcuts', () => {
  const { input, key } = mountInput({ canCaptureKey: (code) => code === 'Escape' });
  assert.equal(key('KeyW', 'BODY'), false);
  assert.equal(input.isDown('KeyW'), false);
  assert.equal(key('Escape', 'BODY'), true);
  assert.equal(input.consume('Escape'), true);
});

test('canvas gameplay still captures movement shooting and the non-Tab diagnostic key', () => {
  const { input, key } = mountInput();
  assert.equal(key('KeyW'), true);
  assert.equal(input.isDown('KeyW'), true);
  assert.equal(key('Space'), true);
  assert.equal(input.wantsShoot(), true);
  assert.equal(key('Backquote'), true);
});

test('Escape can resume play even when a pause-menu button has focus', () => {
  const { input, key } = mountInput({ canCaptureKey: (code) => code === 'Escape' });
  assert.equal(key('Escape', 'BUTTON'), true);
  assert.equal(input.consume('Escape'), true);
  assert.equal(key('Escape', 'INPUT'), false);
});

test('moving focus away releases held keyboard movement without cancelling mobile touches', () => {
  const { input, key, handlers } = mountInput({ canCaptureKey: (_code, event) => event?.target?.tagName === 'CANVAS' });
  key('KeyW');
  assert.equal(input.isDown('KeyW'), true, 'precondition: battlefield key is held');
  input.setVirtualButton('Space', true);
  handlers.get('focusin')?.({ target: { tagName: 'BUTTON' } });
  assert.equal(input.isDown('KeyW'), false);
  assert.equal(input.isDown('Space'), true);
});

test('the real engine captures battle keys only from its own battlefield, not page headings', (t) => {
  const previousWindow = globalThis.window;
  const handlers = new Map();
  globalThis.window = { addEventListener: (type, handler) => handlers.set(type, handler), removeEventListener() {} };
  t.after(() => { globalThis.window = previousWindow; });
  const { engine } = makeQuickEngine({ input: undefined });
  engine.start('quick');
  for (const code of ['Space', 'KeyW', 'KeyU', 'KeyI']) {
    handlers.get('keydown')({ code, target: { tagName: 'BODY' }, preventDefault() {} });
    assert.equal(engine.input.isDown(code), false, code);
  }
  handlers.get('keydown')({ code: 'Space', target: engine.canvas, preventDefault() {} });
  assert.equal(engine.input.wantsShoot(), true);
});
