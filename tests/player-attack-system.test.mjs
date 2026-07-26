import test from 'node:test';
import assert from 'node:assert/strict';

import { getWeaponEffectProfile } from '../js/core/weapon-effect-profiles.js';
import { InputManager } from '../js/game/input-manager.js';
import {
  cancelPlayerAttack,
  createPlayerAttackState,
  updatePlayerAttack
} from '../js/game/player-attack-system.js';

test('shoot input exposes press, hold, and release edges', () => {
  const target = fakeTarget();
  const input = new InputManager(target);
  target.emit('keydown', { code: 'Space', target: {}, preventDefault() {} });
  assert.deepEqual(input.getShootSignal(), { down: true, pressed: true, released: false });
  input.endFrame();
  target.emit('keyup', { code: 'Space', target: {} });
  assert.deepEqual(input.getShootSignal(), { down: false, pressed: false, released: true });
  input.endFrame();
  assert.deepEqual(input.getShootSignal(), { down: false, pressed: false, released: false });
});

test('pointer input exposes a release edge only after a primary press', () => {
  const target = fakeTarget();
  const input = new InputManager(target);
  target.emit('pointerup', {});
  assert.equal(input.getShootSignal().released, false);
  target.emit('pointerdown', { target: {} });
  input.endFrame();
  target.emit('pointerup', {});
  assert.deepEqual(input.getShootSignal(), { down: false, pressed: false, released: true });
});

test('thunder bow releases on key up and auto releases 180ms after full charge', () => {
  const profile = getWeaponEffectProfile('thunder_bow');
  let state = createPlayerAttackState();
  ({ state } = updatePlayerAttack(state, signal(profile, 0, { down: true, pressed: true }, true)));
  let result = updatePlayerAttack(state, signal(profile, 450, { down: false, released: true }, true));
  const released = result.commands.find((command) => command.type === 'fire');
  assert.equal(released.release.projectileCount, 3);

  state = createPlayerAttackState();
  ({ state } = updatePlayerAttack(state, signal(profile, 0, { down: true, pressed: true }, true)));
  const autoReleaseAt = profile.charge.maxMs + profile.charge.autoReleaseDelayMs;
  result = updatePlayerAttack(state, signal(profile, autoReleaseAt - 1, { down: true }, true));
  assert.equal(result.commands.some((command) => command.type === 'fire'), false);
  result = updatePlayerAttack(result.state, signal(profile, autoReleaseAt, { down: true }, true));
  const autoReleased = result.commands.find((command) => command.type === 'fire');
  assert.equal(autoReleased.release.chargeRatio, 1);
});

test('a press and release inside one frame emits the minimum charge shot', () => {
  const profile = getWeaponEffectProfile('chrono_cannon');
  const result = updatePlayerAttack(createPlayerAttackState(), signal(profile, 100, {
    down: false,
    pressed: true,
    released: true
  }, true));
  const fire = result.commands.find((command) => command.type === 'fire');
  assert.ok(fire);
  assert.equal(fire.release.chargeRatio, profile.charge.minMs / profile.charge.maxMs);
});

test('pulse rifle queues exactly three releases with one shared attack token and damage budget', () => {
  const profile = getWeaponEffectProfile('pulse_rifle');
  let state = createPlayerAttackState();
  let result = updatePlayerAttack(state, signal(profile, 1000, { down: true, pressed: true }, true));
  state = result.state;
  const commands = [...result.commands];
  for (const nowMs of [1055, 1110]) {
    result = updatePlayerAttack(state, signal(profile, nowMs, { down: true }, false));
    state = result.state;
    commands.push(...result.commands);
  }

  assert.deepEqual(commands.map((entry) => entry.sequenceIndex), [0, 1, 2]);
  assert.equal(new Set(commands.map((entry) => entry.attackToken)).size, 1);
  assert.ok(Math.abs(commands.reduce((sum, entry) => sum + entry.damageScale, 0) - 0.84) < 1e-9);
  assert.deepEqual(commands.map((entry) => entry.startsCycle), [true, false, false]);
  assert.deepEqual(commands.map((entry) => entry.endsCycle), [false, false, true]);
});

test('windup releases after its configured delay and cancellation clears every queue', () => {
  const profile = getWeaponEffectProfile('starfall_staff');
  let result = updatePlayerAttack(createPlayerAttackState(), signal(profile, 0, { down: true, pressed: true }, true));
  let state = result.state;
  assert.equal(result.commands[0].type, 'windup-start');
  assert.equal(updatePlayerAttack(state, signal(profile, 179, { down: false }, false)).commands.length, 0);
  result = updatePlayerAttack(state, signal(profile, 180, { down: false }, false));
  assert.equal(result.commands[0].type, 'fire');
  assert.deepEqual(cancelPlayerAttack(result.state), createPlayerAttackState());
});

function signal(profile, nowMs, shoot, cooldownReady) {
  return {
    profile,
    weaponId: profile.id,
    nowMs,
    cooldownReady,
    shoot: { down: false, pressed: false, released: false, ...shoot }
  };
}

function fakeTarget() {
  const handlers = new Map();
  return {
    addEventListener(type, handler) {
      handlers.set(type, handler);
    },
    emit(type, event) {
      handlers.get(type)?.(event);
    }
  };
}
