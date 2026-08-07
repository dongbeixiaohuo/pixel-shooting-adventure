import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { GameEngine } from '../js/game/game-engine.js';
import { InputManager } from '../js/game/input-manager.js';
import { MobileControls, normalizeJoystickVector } from '../js/game/mobile-controls.js';

test('pointer shooting accepts the canvas and ignores buttons and overlay UI', () => {
  const target = fakeEventTarget();
  const input = new InputManager(target);
  const button = fakeElement({ tagName: 'BUTTON' });
  const canvas = fakeElement({ dataset: { shootSurface: 'true' } });

  target.emit('pointerdown', { pointerId: 1, target: button, clientX: 10, clientY: 20 });
  assert.deepEqual(input.getShootSignal(), { down: false, pressed: false, released: false });

  target.emit('pointerdown', { pointerId: 2, target: canvas, clientX: 30, clientY: 40 });
  assert.deepEqual(input.getShootSignal(), { down: true, pressed: true, released: false });
  input.endFrame();
  target.emit('pointerup', { pointerId: 2, target: canvas });
  assert.deepEqual(input.getShootSignal(), { down: false, pressed: false, released: true });
});

test('virtual movement and fire remain active together for multi-touch play', () => {
  const input = new InputManager(fakeEventTarget());
  input.setVirtualMovement(0.8, -0.6);
  input.setVirtualButton('Space', true);

  assert.deepEqual(input.getMovementVector(), { x: 0.8, y: -0.6 });
  assert.deepEqual(input.getShootSignal(), { down: true, pressed: true, released: false });
  input.endFrame();
  assert.deepEqual(input.getShootSignal(), { down: true, pressed: false, released: false });

  input.setVirtualButton('Space', false);
  assert.deepEqual(input.getShootSignal(), { down: false, pressed: false, released: true });
  assert.deepEqual(input.getMovementVector(), { x: 0.8, y: -0.6 });
});

test('mobile controls map every gameplay command and preserve simultaneous joystick and fire pointers', () => {
  const input = new InputManager(fakeEventTarget());
  const joystick = fakeElement({ rect: { left: 0, top: 0, width: 120, height: 120 } });
  const knob = fakeElement();
  const codes = ['Space', 'KeyQ', 'KeyE', 'KeyR', 'KeyU', 'KeyI', 'Escape'];
  const buttons = codes.map((code) => fakeElement({ dataset: { inputCode: code } }));
  const root = {
    querySelector(selector) {
      if (selector === '[data-mobile-joystick]') return joystick;
      if (selector === '.mobile-stick-knob') return knob;
      return null;
    },
    querySelectorAll(selector) {
      return selector === '[data-input-code]' ? buttons : [];
    }
  };
  const controls = new MobileControls(root, input, {
    eventTarget: fakeEventTarget(),
    documentTarget: fakeEventTarget({ visibilityState: 'visible' })
  });

  joystick.emit('pointerdown', pointerEvent(11, 108, 60));
  buttons[0].emit('pointerdown', pointerEvent(22, 0, 0));
  assert.ok(input.getMovementVector().x > 0.7);
  assert.equal(input.getShootSignal().down, true);

  for (const [index, code] of codes.entries()) {
    if (index > 0) buttons[index].emit('pointerdown', pointerEvent(30 + index, 0, 0));
    assert.equal(input.consume(code), true, `${code} should emit a press edge`);
    buttons[index].emit('pointerup', pointerEvent(index === 0 ? 22 : 30 + index, 0, 0));
  }
  assert.ok(input.getMovementVector().x > 0.7);
  joystick.emit('pointerup', pointerEvent(11, 108, 60));
  assert.deepEqual(input.getMovementVector(), { x: 0, y: 0 });
  controls.destroy();
});

test('joystick normalization applies a dead zone and clamps to a unit circle', () => {
  const rect = { left: 10, top: 20, width: 100, height: 100 };
  assert.deepEqual(normalizeJoystickVector(60, 70, rect), { x: 0, y: 0 });
  assert.deepEqual(normalizeJoystickVector(160, 70, rect), { x: 1, y: 0 });
  const diagonal = normalizeJoystickVector(110, 120, rect);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9);
});

test('game snapshot enables mobile controls only during unobstructed live play', () => {
  const engine = makeEngine();
  engine.state = 'playing';
  assert.equal(engine.getSnapshot().controls.enabled, true);

  for (const obstruction of ['paused', 'upgradeOpen', 'armoryOpen', 'lootRevealOpen']) {
    engine[obstruction] = true;
    assert.equal(engine.getSnapshot().controls.enabled, false, obstruction);
    engine[obstruction] = false;
  }
  engine.state = 'menu';
  assert.equal(engine.getSnapshot().controls.enabled, false);
});

test('virtual mobile command edges reach every existing game action path', () => {
  const engine = makeEngine();
  engine.state = 'playing';
  const calls = { switch: 0, skill: 0, upgrade: 0, armory: 0, pause: 0 };
  engine.switchWeapon = () => { calls.switch += 1; };
  engine.useWeaponSkill = () => { calls.skill += 1; };
  engine.openUpgrade = () => { calls.upgrade += 1; };
  engine.openArmory = () => { calls.armory += 1; };
  engine.ui.showPause = (visible) => { if (visible) calls.pause += 1; };

  pressVirtual(engine, 'KeyQ');
  pressVirtual(engine, 'KeyE');
  pressVirtual(engine, 'KeyR');
  pressVirtual(engine, 'KeyU');
  pressVirtual(engine, 'KeyI');
  pressVirtual(engine, 'Escape');

  assert.deepEqual(calls, { switch: 1, skill: 1, upgrade: 1, armory: 1, pause: 1 });
  assert.equal(engine.player.dualWield, true);
  assert.equal(engine.paused, true);
});

test('mobile markup and responsive CSS expose seven 48px touch controls in both orientations', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  for (const code of ['Space', 'KeyQ', 'KeyE', 'KeyR', 'KeyU', 'KeyI', 'Escape']) {
    assert.match(html, new RegExp(`data-input-code="${code}"`));
  }
  assert.match(html, /data-mobile-joystick/);
  assert.match(html, /data-shoot-surface="true"/);
  assert.match(css, /\.mobile-control-button[\s\S]*min-width:\s*48px;[\s\S]*min-height:\s*48px;/);
  assert.match(css, /touch-action:\s*none/);
  assert.match(css, /orientation:\s*portrait/);
  assert.match(css, /orientation:\s*landscape/);
});

function makeEngine() {
  globalThis.window ??= fakeEventTarget();
  return new GameEngine({
    width: 800,
    height: 600,
    getContext: () => ({ imageSmoothingEnabled: false })
  }, createUiSpy(), {
    input: new InputManager(fakeEventTarget()),
    storage: createMemoryStorage(),
    audio: { setMusicEnabled() {} }
  });
}

function pressVirtual(engine, code) {
  engine.input.setVirtualButton(code, true);
  engine.handleGlobalInput();
  engine.input.setVirtualButton(code, false);
  engine.input.endFrame();
}

function createUiSpy() {
  return {
    showMenu() {},
    showGameOver() {},
    showPause() {},
    showUpgrade() {},
    showArmory() {},
    showDiagnostics() {},
    showFinale() {},
    updateHud() {},
    updateDiagnostics() {},
    updateUpgradeOptions() {}
  };
}

function createMemoryStorage() {
  const data = new Map();
  return {
    getItem(key) {
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    }
  };
}

function fakeEventTarget(properties = {}) {
  const handlers = new Map();
  return {
    ...properties,
    addEventListener(type, handler) {
      const list = handlers.get(type) ?? [];
      list.push(handler);
      handlers.set(type, list);
    },
    removeEventListener(type, handler) {
      handlers.set(type, (handlers.get(type) ?? []).filter((candidate) => candidate !== handler));
    },
    emit(type, event = {}) {
      for (const handler of handlers.get(type) ?? []) handler(event);
    }
  };
}

function fakeElement(options = {}) {
  const target = fakeEventTarget();
  const styleValues = new Map();
  return Object.assign(target, {
    tagName: options.tagName,
    dataset: options.dataset ?? {},
    style: {
      setProperty(name, value) {
        styleValues.set(name, value);
      },
      removeProperty(name) {
        styleValues.delete(name);
      }
    },
    closest(selector) {
      if (selector === '[data-shoot-surface="true"]' && this.dataset.shootSurface === 'true') return this;
      return null;
    },
    getBoundingClientRect() {
      return options.rect ?? { left: 0, top: 0, width: 100, height: 100 };
    },
    setPointerCapture() {},
    releasePointerCapture() {}
  });
}

function pointerEvent(pointerId, clientX, clientY) {
  return {
    pointerId,
    clientX,
    clientY,
    preventDefault() {}
  };
}
