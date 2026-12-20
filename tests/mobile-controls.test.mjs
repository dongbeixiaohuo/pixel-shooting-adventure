import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { GameEngine } from '../js/game/game-engine.js';
import { InputManager } from '../js/game/input-manager.js';
import { MobileControls, normalizeJoystickVector } from '../js/game/mobile-controls.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

test('one-hand preference defaults off, survives reload, and never bypasses the manual tutorial', () => {
  const { engine, storage } = makeQuickEngine();
  assert.equal(engine.getSnapshot().controls.oneHandEnabled, false);
  assert.equal(typeof engine.setOneHandEnabled, 'function');
  assert.equal(engine.setOneHandEnabled(true), true);
  const restored = makeQuickEngine({ storage }).engine;
  assert.equal(restored.getSnapshot().controls.oneHandEnabled, true);
  restored.start('quick', undefined, { tutorial: true });
  assert.equal(restored.getSnapshot().controls.assistedFireEnabled, false);
  restored.skipTutorial();
  assert.equal(restored.getSnapshot().controls.assistedFireEnabled, true);
  assert.equal(restored.setOneHandEnabled('false'), false);
});

test('a blocked preference save applies for this visit and reports the limitation', () => {
  const { engine } = makeQuickEngine({ storage: { getItem: () => null, setItem() { throw new Error('blocked'); } } });
  assert.equal(typeof engine.setOneHandEnabled, 'function');
  engine.setOneHandEnabled(true);
  assert.equal(engine.getSnapshot().controls.oneHandEnabled, true);
  assert.equal(engine.getSnapshot().controls.settingsSaved, false);
});

test('touch shortcuts show switch and dual wield together after obtaining another weapon', () => {
  const { engine } = makeQuickEngine();
  engine.start('quick', undefined, { tutorial: false });
  assert.deepEqual(engine.getSnapshot().controls.availableCodes, ['Escape', 'Space']);
  engine.start('normal');
  let codes = engine.getSnapshot().controls.availableCodes;
  assert.ok(codes, 'snapshot includes available mobile commands');
  assert.equal(codes.includes('KeyU'), false);
  assert.equal(codes.includes('KeyQ'), false);
  assert.equal(codes.includes('KeyE'), false);
  for (const code of ['KeyR', 'KeyI']) assert.ok(codes.includes(code));
  engine.upgradeDraftCharges = 1;
  engine.unlockedWeapons.push('combat_knife');
  codes = engine.getSnapshot().controls.availableCodes;
  assert.ok(codes.includes('KeyU'));
  assert.ok(codes.includes('KeyQ'));
  assert.ok(codes.includes('KeyE'));
  engine.upgradeDraftCharges = 0;
  engine.gems.ultimate = 20;
  assert.ok(engine.getSnapshot().controls.availableCodes.includes('KeyU'), 'forge materials also expose upgrades');
});

test('one-hand dragging fires only outside the dead zone and keeps manual fire independent', () => {
  const { input, joystick, buttons, state } = makeTouchHarness();
  joystick.emit('pointerdown', pointerEvent(1, 108, 60));
  assert.equal(input.wantsShoot(), false, 'two-hand remains the default');
  joystick.emit('pointerup', pointerEvent(1, 108, 60));
  state.assistedFireEnabled = true;
  joystick.emit('pointerdown', pointerEvent(2, 60, 60));
  assert.equal(input.wantsShoot(), false, 'resting on the stick is not an action');
  joystick.emit('pointermove', pointerEvent(2, 108, 60));
  assert.equal(input.getShootSignal().down, true);
  input.endFrame();
  buttons.get('Space').emit('pointerdown', pointerEvent(3, 0, 0));
  joystick.emit('pointerup', pointerEvent(2, 108, 60));
  assert.equal(input.getShootSignal().down, true, 'lifting the stick does not release a held fire button');
  buttons.get('Space').emit('pointerup', pointerEvent(3, 0, 0));
  assert.equal(input.getShootSignal().down, false);
});

test('lifting assisted fire cancels an unfinished charge and the world freezes without a release shot', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  engine.activeWeaponId = 'thunder_bow';
  const { input, joystick } = makeTouchHarness(engine, { assistedFireEnabled: true });
  joystick.emit('pointerdown', pointerEvent(1, 108, 60));
  engine.update(50);
  input.endFrame();
  assert.equal(engine.attackState.phase, 'charging');
  const worldTime = engine.worldTimeMs;
  const attackOrdinal = engine.attackOrdinal;
  joystick.emit('pointerup', pointerEvent(1, 108, 60));
  engine.update(50);
  assert.equal(engine.attackState.phase, 'idle');
  assert.equal(engine.attackOrdinal, attackOrdinal);
  assert.equal(engine.playerProjectiles.length, 0);
  assert.equal(engine.worldTimeMs, worldTime);
});

test('assisted release preserves a manually held charge and its deliberate release shot', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  engine.activeWeaponId = 'thunder_bow';
  const { input, joystick, buttons } = makeTouchHarness(engine, { assistedFireEnabled: true });
  joystick.emit('pointerdown', pointerEvent(1, 108, 60));
  engine.update(50);
  input.endFrame();
  assert.equal(engine.attackState.phase, 'charging', 'the stick starts the original charge');
  buttons.get('Space').emit('pointerdown', pointerEvent(2, 0, 0));
  joystick.emit('pointerup', pointerEvent(1, 108, 60));
  engine.update(50);
  input.endFrame();
  assert.equal(engine.attackState.phase, 'charging');
  buttons.get('Space').emit('pointerup', pointerEvent(2, 0, 0));
  engine.update(50);
  assert.equal(engine.attackState.phase, 'idle');
  assert.ok(engine.attackOrdinal > 0);
});

test('unavailable touch buttons are hidden and cannot inject commands between frames', () => {
  const { input, buttons, controls, state } = makeTouchHarness(null, { availableCodes: ['Space', 'Escape'] });
  assert.equal(buttons.get('KeyQ').hidden, true);
  buttons.get('KeyQ').emit('pointerdown', pointerEvent(1, 0, 0));
  assert.equal(input.consume('KeyQ'), false);
  state.availableCodes.push('KeyQ');
  controls.updateState(state);
  assert.equal(buttons.get('KeyQ').hidden, false);
  buttons.get('KeyQ').emit('pointerdown', pointerEvent(2, 0, 0));
  assert.equal(input.consume('KeyQ'), true);
  state.enabled = false;
  buttons.get('Space').emit('pointerdown', pointerEvent(3, 0, 0));
  assert.equal(input.wantsShoot(), false);
});

test('pause, backgrounding, rotation and mode changes require a fresh touch instead of reviving held gestures', () => {
  for (const cause of ['pause', 'background', 'rotation', 'screen-rotation', 'mode']) {
    const { input, joystick, controls, state, events, documentTarget, orientationTarget } = makeTouchHarness(null, { assistedFireEnabled: true });
    joystick.emit('pointerdown', pointerEvent(1, 108, 60));
    assert.equal(input.wantsShoot(), true, cause);
    if (cause === 'pause') { state.enabled = false; controls.updateState(state); }
    if (cause === 'background') { documentTarget.visibilityState = 'hidden'; documentTarget.emit('visibilitychange'); }
    if (cause === 'rotation') events.emit('orientationchange');
    if (cause === 'screen-rotation') orientationTarget.emit('change');
    if (cause === 'mode') { state.assistedFireEnabled = false; controls.updateState(state); }
    assert.equal(input.wantsShoot(), false, cause);
    assert.deepEqual(input.getMovementVector(), { x: 0, y: 0 }, cause);
    state.enabled = true;
    state.assistedFireEnabled = true;
    documentTarget.visibilityState = 'visible';
    controls.updateState(state);
    joystick.emit('pointermove', pointerEvent(1, 108, 60));
    assert.equal(input.wantsShoot(), false, `${cause} must discard the old pointer`);
    joystick.emit('pointerdown', pointerEvent(2, 108, 60));
    assert.equal(input.wantsShoot(), true, `${cause} accepts a new gesture`);
  }
});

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
  engine.unlockedWeapons.push('combat_knife');

  pressVirtual(engine, 'KeyQ');
  pressVirtual(engine, 'KeyE');
  pressVirtual(engine, 'KeyR');
  pressVirtual(engine, 'KeyU');
  pressVirtual(engine, 'KeyI');
  pressVirtual(engine, 'Escape');

  assert.deepEqual(calls, { switch: 1, skill: 1, upgrade: 1, armory: 1, pause: 1 });
  assert.equal(engine.player.dualWield, true,
    `${engine.activeWeaponId} / ${engine.secondaryWeaponId} / ${engine.unlockedWeapons.join(',')} / ${engine.message}`);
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

test('quick-mode layout reserves a bottom utility region above fire, outside the top tutorial panel', () => {
  // Source-level layout guard, not a substitute for real coarse-pointer hit testing.
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const rule = css.match(/\.game-shell\[data-mode="quick"\] \.mobile-utility-controls\s*\{([^}]+)\}/)?.[1];
  assert.ok(rule, 'quick play needs its own utility placement instead of the old top:96px region');
  assert.match(rule, /top:\s*auto/);
  assert.match(rule, /bottom:\s*calc\(max\(12px, env\(safe-area-inset-bottom\)\) \+ 96px\)/);
});

test('unavailable mobile buttons stay removed from layout and touch labels remain readable', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.match(css, /\.mobile-controls\s+\[hidden\]\s*\{\s*display:\s*none/);
  const button = css.match(/\.mobile-control-button\s*\{([^}]+)\}/)?.[1];
  const utility = css.match(/\.mobile-utility-button\s*\{([^}]+)\}/)?.[1];
  assert.match(button, /font-size:\s*14px/);
  assert.doesNotMatch(utility, /font-size:\s*1[0123]px/);
});

test('expanded pause settings are bounded by viewport height and scroll to the remaining actions', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const rule = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].find((match) => match[1].split(',').some((selector) => selector.trim() === '#pauseMenu .panel'))?.[2];
  assert.ok(rule, 'pause panel needs a scrolling region when settings exceed landscape height');
  assert.match(rule, /max-height:\s*calc\(100dvh\s*-\s*48px\)/);
  assert.match(rule, /overflow-y:\s*auto/);
});

test('cancelled touch fire cannot leave a queued press that fires after backgrounding or rotation', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  const { input, buttons, events } = makeTouchHarness(engine);
  buttons.get('Space').emit('pointerdown', pointerEvent(1, 0, 0));
  events.emit('orientationchange');
  engine.update(16);
  assert.equal(engine.attackOrdinal, 0, 'a gesture cancelled before the first frame never fires');
  assert.equal(input.getShootSignal().pressed, false);
});

test('a new run discards the old mobile pointer even when the assisted setting has not changed', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  const { input, joystick, controls } = makeTouchHarness(engine, { assistedFireEnabled: true });
  engine.mobileControls = controls;
  joystick.emit('pointerdown', pointerEvent(1, 108, 60));
  engine.restart();
  joystick.emit('pointermove', pointerEvent(1, 108, 60));
  assert.deepEqual(input.getMovementVector(), { x: 0, y: 0 });
  assert.equal(input.wantsShoot(), false);
});

test('manual keyboard and canvas charges are cancelled by blur, hidden pages and rotation without a release shot', () => {
  for (const source of ['keyboard', 'canvas']) {
    for (const cause of ['blur', 'background', 'rotation', 'screen-rotation']) {
      const events = fakeEventTarget();
      const documentTarget = fakeEventTarget({ visibilityState: 'visible' });
      const orientationTarget = fakeEventTarget();
      const input = new InputManager(events, { documentTarget, orientationTarget });
      const { engine } = makeQuickEngine({ input });
      engine.start('normal');
      engine.activeWeaponId = 'thunder_bow';
      const target = fakeElement({ dataset: { shootSurface: 'true' } });
      if (source === 'keyboard') events.emit('keydown', { code: 'Space', target, preventDefault() {} });
      else events.emit('pointerdown', { ...pointerEvent(1, 100, 100), target });
      engine.update(50);
      input.endFrame();
      assert.equal(engine.attackState.phase, 'charging');
      const worldTime = engine.worldTimeMs;
      if (cause === 'blur') events.emit('blur');
      if (cause === 'rotation') events.emit('orientationchange');
      if (cause === 'screen-rotation') orientationTarget.emit('change');
      if (cause === 'background') {
        documentTarget.visibilityState = 'hidden';
        documentTarget.emit('visibilitychange');
        documentTarget.visibilityState = 'visible';
      }
      engine.update(50);
      assert.equal(engine.attackOrdinal, 0, `${source}/${cause} cannot fire the old charge`);
      assert.equal(engine.attackState.phase, 'idle');
      assert.equal(input.wantsShoot(), false);
      assert.equal(engine.worldTimeMs, worldTime);
      input.destroy();
    }
  }
});

test('cancelled or lost fire-button pointers cancel a charge instead of treating it as a deliberate lift', () => {
  for (const type of ['pointercancel', 'lostpointercapture']) {
    const { engine } = makeQuickEngine();
    engine.start('normal');
    engine.activeWeaponId = 'thunder_bow';
    const { input, buttons } = makeTouchHarness(engine);
    buttons.get('Space').emit('pointerdown', pointerEvent(1, 0, 0));
    engine.update(50);
    input.endFrame();
    assert.equal(engine.attackState.phase, 'charging');
    buttons.get('Space').emit(type, pointerEvent(1, 0, 0));
    engine.update(50);
    assert.equal(engine.attackOrdinal, 0, type);
    assert.equal(engine.attackState.phase, 'idle');
  }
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

function makeTouchHarness(engine = null, initialState = {}) {
  const events = fakeEventTarget();
  const input = engine?.input ?? new InputManager(events);
  const joystick = fakeElement({ rect: { left: 0, top: 0, width: 120, height: 120 } });
  const knob = fakeElement();
  const codes = ['Space', 'Escape', 'KeyQ', 'KeyE', 'KeyR', 'KeyU', 'KeyI'];
  const buttons = new Map(codes.map((code) => [code, fakeElement({ dataset: { inputCode: code } })]));
  const root = {
    querySelector: (selector) => selector === '[data-mobile-joystick]' ? joystick : knob,
    querySelectorAll: () => [...buttons.values()]
  };
  const state = { enabled: true, assistedFireEnabled: false, availableCodes: codes, ...initialState };
  const documentTarget = fakeEventTarget({ visibilityState: 'visible' });
  const orientationTarget = fakeEventTarget();
  const controls = new MobileControls(root, input, {
    eventTarget: events, documentTarget, orientationTarget, getState: () => state,
    onCancel: () => engine?.cancelAttack()
  });
  return { input, joystick, buttons, controls, state, events, documentTarget, orientationTarget };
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
