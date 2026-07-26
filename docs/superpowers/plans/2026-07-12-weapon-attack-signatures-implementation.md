# Weapon Attack Signatures Implementation Plan

> **Execution status (2026-07-26): completed and merged into `main`.** All 15 attack signatures are active. A later runtime correction keeps enemies and world rules frozen while player projectiles update and hit on the real-time feedback clock; checkboxes below are historical. Current status is tracked in [`../../implementation-progress.md`](../../implementation-progress.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild all 15 weapons so each attack has a recognizable input rhythm, geometry, travel language, real hit/finisher behavior, layered sound, and a deterministic visual proof sheet while preserving the frozen-world rule and existing progression economy.

**Architecture:** Add one immutable attack-signature registry under `js/core`, one real-time player attack state machine, one bounded transient-effect store, and one hit-trigger state machine. `GameEngine` converts attack commands into projectiles, `combat-system` remains the authority for real damage, and rendering dispatches by `visualType` rather than weapon ID. Charge timing and player projectiles use the real-time feedback clock; enemies, enemy projectiles, encounter rules and world hazards use world time, so standing still does not wake the world while an already-fired player attack remains responsive.

**Tech Stack:** Vanilla JavaScript ES modules, Canvas 2D, Web Audio API, Node.js built-ins (`fs`, `path`, `zlib`), Node test runner, deterministic PNG generation.

---

## Success Gates

1. `WEAPON_ORDER` and the attack-signature registry contain the same 15 IDs, with no `standard` projectile fallback.
2. Thunder Bow and Chrono Cannon support press, release, and full-charge auto-release; charging while stationary leaves `worldTimeMs` unchanged.
3. Every weapon uses a distinct primary `visualType`, and each signature has a real mechanic or real damage event synchronized to its finisher.
4. Lv.1 and Lv.5 expected single-target output stays within the approved budget; charge tap output is at least 78% of its former ideal DPS and full charge is at most 112%.
5. Transient effects cap at 96, trails cap at 10 or 5 for high-rate weapons, and field types cap at three instances each.
6. Enemy telegraphs render above decorative ground effects.
7. A deterministic 1200x540 PNG shows anticipation, travel, and impact frames for all 15 weapons; all 15 cells are nonblank and pairwise distinct.
8. The complete Node suite passes, generated assets verify, balance audit passes, and the game URL returns HTTP 200 without using Browser, Chrome, or Computer Use.

## File Map

- Create `js/core/weapon-effect-profiles.js`: immutable source of truth for attack modes, visuals, timing, budgets, finishers, and screen impact.
- Create `js/game/player-attack-system.js`: pure automatic, burst, windup, and charge state machine driven by real time.
- Create `js/game/weapon-effect-system.js`: bounded, time-domain-aware transient visual effects.
- Create `js/game/weapon-trigger-system.js`: per-target/per-attack hit marks and delayed finisher scheduling.
- Create `js/game/weapon-effect-renderer.js`: Canvas drawing dispatch for projectile and transient effect visual types.
- Create `scripts/lib/png-surface.mjs`: reusable deterministic RGBA surface and PNG encoder extracted from the existing asset generator.
- Create `scripts/render-weapon-signatures.mjs`: deterministic 15-cell attack contact-sheet renderer.
- Create `tests/weapon-effect-profiles.test.mjs`: profile coverage, schema, uniqueness, and damage-budget tests.
- Create `tests/player-attack-system.test.mjs`: release-aware input, burst, windup, charge, auto-release, and cancellation tests.
- Create `tests/weapon-effects.test.mjs`: effect caps/lifetime, trigger mechanics, renderer dispatch, and engine integration tests.
- Create `tests/weapon-signature-render.test.mjs`: nonblank, bounds, palette, and pairwise-difference checks.
- Modify `js/game/input-manager.js:1-108`: retain shoot press and release edges.
- Modify `js/core/weapon-system.js:476-552,589-738`: attach attack profiles and create weapon-specific projectile geometry.
- Modify `js/game/game-engine.js:42-72,99-218,242-374,417-575,634-699,1607-1642`: own attack/effect/trigger state, release attacks, emit effects/audio, cancel overlays, and expose snapshots.
- Modify `js/game/combat-system.js:24-335`: dispatch arc/line/radius collision, suppress duplicate hits, and report weapon-hit events with source/target coordinates.
- Modify `js/game/motion-system.js:4-30,92-108`: sample bounded trails, animate spiral/arc paths, expose return phase, and report expirations.
- Modify `js/game/renderer.js:15-38,231-369`: use the focused effect renderer and place effects in readable layers.
- Modify `js/game/audio-system.js:62-93,144-170`: add charge-threshold and burst-layer playback using the existing 69 WAV files.
- Modify `scripts/generate-visual-assets.mjs:1-4,160-264`: import the shared PNG surface utilities without changing generated sprite output.
- Modify `scripts/balance-audit.mjs`: audit signature damage cycles in addition to base stat curves.
- Modify `tests/core.test.mjs`: replace generic projectile assumptions with signature assertions and add stationary-charge integration coverage.
- Modify `tests/combat-resource.test.mjs`: add arc, line, duplicate-hit, chain-coordinate, and real-finisher damage coverage.
- Modify `tests/motion.test.mjs`: add trail, bottle arc, spiral, return-phase, and expiration coverage.
- Modify `tests/audio-assets.test.mjs`: verify threshold pitch, burst gain, and special-cue routing without adding assets.
- Modify `package.json`: add `assets:signatures`.
- Modify `README.md`: document charge controls, attack-signature asset generation, and verification commands.
- Create `docs/assets/weapon-attack-signatures.png`: committed visual acceptance artifact.

### Task 1: Lock the 15-Weapon Signature Contract and Damage Budgets

**Files:**
- Create: `tests/weapon-effect-profiles.test.mjs`
- Create: `js/core/weapon-effect-profiles.js`
- Modify: `js/core/weapon-system.js:476-552`

- [ ] **Step 1: Write the failing profile coverage and budget tests**

Create `tests/weapon-effect-profiles.test.mjs` with these assertions:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ATTACK_SIGNATURE_ORDER,
  WEAPON_EFFECT_PROFILES,
  estimateChargeDpsRatio,
  getChargeReleasePlan,
  getWeaponEffectProfile
} from '../js/core/weapon-effect-profiles.js';
import { getWeaponStats, WEAPON_ORDER } from '../js/core/weapon-system.js';

test('all collectible weapons have complete and unique attack signatures', () => {
  assert.deepEqual(ATTACK_SIGNATURE_ORDER, WEAPON_ORDER);
  assert.deepEqual(Object.keys(WEAPON_EFFECT_PROFILES), WEAPON_ORDER);
  assert.equal(new Set(Object.values(WEAPON_EFFECT_PROFILES).map((profile) => profile.projectileVisual)).size, 15);

  for (const weaponId of WEAPON_ORDER) {
    const profile = getWeaponEffectProfile(weaponId);
    assert.ok(['automatic', 'burst', 'charge', 'windup'].includes(profile.attackMode));
    assert.notEqual(profile.projectileVisual, 'standard');
    assert.ok(profile.trailVisual.maxSegments >= 0 && profile.trailVisual.maxSegments <= 10);
    assert.ok(profile.impactVisual);
    assert.ok(profile.finisher.type);
    assert.ok(profile.screenImpact.minIntervalMs >= 80);
    assert.ok(profile.screenImpact.intensity <= (profile.highRate ? 2.5 : 12));
  }
});

test('non-charge signatures preserve their former expected damage budget', () => {
  for (const profile of Object.values(WEAPON_EFFECT_PROFILES)) {
    if (profile.attackMode === 'charge') continue;
    const ratio = profile.expectedDamageScale / profile.baselineDamageScale;
    assert.ok(ratio >= 0.92 && ratio <= 1.08, `${profile.id} budget ratio ${ratio}`);
  }
});

test('charge weapons keep tap and full-charge DPS inside the approved bounds', () => {
  for (const weaponId of ['thunder_bow', 'chrono_cannon']) {
    const profile = getWeaponEffectProfile(weaponId);
    for (const level of [1, 5]) {
      const cooldownMs = getWeaponStats(weaponId, level).cooldownMs;
      const tap = estimateChargeDpsRatio(profile, profile.charge.minMs / profile.charge.maxMs, cooldownMs);
      const full = estimateChargeDpsRatio(profile, 1, cooldownMs);
      assert.ok(tap >= 0.78, `${weaponId} Lv.${level} tap ratio ${tap}`);
      assert.ok(full <= 1.12, `${weaponId} Lv.${level} full ratio ${full}`);
    }
    assert.ok(getChargeReleasePlan(profile, 1).projectileCount >= 1);
  }
});

test('unknown weapon profiles fail loudly instead of falling back', () => {
  assert.throws(() => getWeaponEffectProfile('missing_weapon'), /Unknown weapon effect profile/);
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/weapon-effect-profiles.test.mjs`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `weapon-effect-profiles.js`.

- [ ] **Step 3: Add the complete immutable profile registry**

Create `js/core/weapon-effect-profiles.js`. Use these exact IDs, visuals, timings, caps, and damage allocations:

```js
import { clamp } from './math.js';

export const ATTACK_SIGNATURE_ORDER = Object.freeze([
  'basic_knife', 'combat_knife', 'pierce_lance', 'orbit_blade', 'scatter_fang',
  'pulse_rifle', 'void_repeater', 'thunder_bow', 'chrono_cannon', 'singularity_lotus',
  'starfall_staff', 'prism_beam', 'rune_codex', 'spirit_bell', 'corrosive_hex'
]);

const rows = {
  basic_knife: signature('automatic', 'rune_blade', 'rune_ticks', 8, 'rune_chip',
    { type: 'rune_cross', trigger: 'same_target_hits', count: 3, damageScale: 0.55, radius: 34 },
    { baseDamageScale: 0.84, expectedDamageScale: 0.84 + 0.55 / 3, baselineDamageScale: 1, intensity: 1.6 }),
  combat_knife: signature('automatic', 'prism_crescent', 'mirror_sliver', 6, 'prism_cut',
    { type: 'mirror_slash', trigger: 'same_target_hits', count: 2, delayMs: 90, damageScale: 0.36, lineLength: 92 },
    { baseDamageScale: 0.82, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 2.4 }),
  pierce_lance: signature('windup', 'sun_lance', 'heat_line', 7, 'sun_spark',
    { type: 'sun_endpoint', trigger: 'release', damageScale: 0.18, radius: 30 },
    { windupMs: 70, baseDamageScale: 0.82, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 3.6 }),
  orbit_blade: signature('automatic', 'echo_saw', 'orbit_echo', 10, 'saw_spark',
    { type: 'echo_cut', trigger: 'outbound_and_return', damageScale: 0.08, lineLength: 120 },
    { baseDamageScale: 0.46, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 2.8 }),
  scatter_fang: signature('automatic', 'fang_pellet', 'powder_teeth', 5, 'fang_chip',
    { type: 'bite', trigger: 'same_attack_ratio', ratio: 0.6, damageScale: 0.18, radius: 28 },
    { baseDamageScale: 0.82, expectedDamageScale: 1, baselineDamageScale: 1, highRate: true, intensity: 2.2 }),
  pulse_rifle: signature('burst', 'pulse_bolt', 'pulse_steps', 5, 'pulse_dot',
    { type: 'cross_pulse', trigger: 'same_attack_hits', count: 3, damageScale: 0.16, radius: 26 },
    { burstOffsetsMs: [0, 55, 110], baseDamageScale: 0.28, expectedDamageScale: 1, baselineDamageScale: 1, highRate: true, intensity: 2.1 }),
  void_repeater: signature('automatic', 'void_shard', 'broken_space', 5, 'void_notch',
    { type: 'void_rift', trigger: 'same_target_hits', count: 3, damageScale: 0.09, pulses: 2, durationMs: 520, radius: 72 },
    { baseDamageScale: 0.94, expectedDamageScale: 1, baselineDamageScale: 1, highRate: true, intensity: 2.5 }),
  thunder_bow: signature('charge', 'thunder_arrow', 'electric_thread', 8, 'lightning_hit',
    { type: 'lightning_mark', trigger: 'full_charge_last_chain', damageScale: 0, radius: 38 },
    { charge: { minMs: 120, maxMs: 900, autoReleaseDelayMs: 180, thresholds: [0.35, 0.7, 1], movePenalty: 0.08 }, intensity: 5.4 }),
  chrono_cannon: signature('charge', 'chrono_shell', 'time_blocks', 10, 'chrono_impact',
    { type: 'rewind_echo', trigger: 'charge_at_least', ratio: 0.35, delayMs: 180, damageScale: 0.3, fullDamageScale: 0.5, radius: 42 },
    { charge: { minMs: 120, maxMs: 900, autoReleaseDelayMs: 180, thresholds: [0.35, 0.7, 1], movePenalty: 0.14 }, intensity: 8.5 }),
  singularity_lotus: signature('automatic', 'lotus_petal', 'spiral_dust', 10, 'gravity_tick',
    { type: 'lotus_collapse', trigger: 'field_expire', damageScale: 0.15, radius: 90 },
    { baseDamageScale: 0.5, fieldDamageScale: 0.35, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 7.5 }),
  starfall_staff: signature('windup', 'meteor', 'meteor_sparks', 8, 'meteor_hit',
    { type: 'starburst', trigger: 'last_projectile_hit', damageScale: 0.16, radius: 38 },
    { windupMs: 180, projectileCount: 3, baseDamageScale: 0.28, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 5.5 }),
  prism_beam: signature('windup', 'prism_beam', 'chromatic_edge', 0, 'prism_shard',
    { type: 'prism_afterimage', trigger: 'projectile_expire', damageScale: 0, durationMs: 120 },
    { windupMs: 90, baseDamageScale: 1, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 4.8 }),
  rune_codex: signature('windup', 'rune_zone', 'rune_nodes', 0, 'rune_pulse',
    { type: 'codex_collapse', trigger: 'field_expire', damageScale: 0.8, radius: 58 },
    { windupMs: 120, baseDamageScale: 0.84, expectedDamageScale: 5, baselineDamageScale: 5, intensity: 5.2 }),
  spirit_bell: signature('windup', 'spirit', 'spirit_tail', 6, 'spirit_spark',
    { type: 'spirit_return', trigger: 'summon_expire', damageScale: 0, durationMs: 360 },
    { windupMs: 120, baseDamageScale: 1, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 3.8 }),
  corrosive_hex: signature('automatic', 'hex_bottle', 'toxic_drops', 7, 'corrosive_break',
    { type: 'curse_shatter', trigger: 'curse_expire_or_death', damageScale: 0, durationMs: 260 },
    { baseDamageScale: 1, expectedDamageScale: 1, baselineDamageScale: 1, intensity: 3.2 })
};

export const WEAPON_EFFECT_PROFILES = Object.freeze(Object.fromEntries(
  ATTACK_SIGNATURE_ORDER.map((id) => [id, freezeProfile({ id, ...rows[id] })])
));

export function getWeaponEffectProfile(weaponId) {
  const profile = WEAPON_EFFECT_PROFILES[weaponId];
  if (!profile) throw new Error(`Unknown weapon effect profile: ${weaponId}`);
  return profile;
}

export function getChargeReleasePlan(profile, ratio) {
  const chargeRatio = clamp(ratio, profile.charge.minMs / profile.charge.maxMs, 1);
  if (profile.id === 'thunder_bow') {
    if (chargeRatio < 0.35) return { chargeRatio, projectileCount: 1, projectileDamageScale: 1.1, finisherDamageScale: 0 };
    if (chargeRatio < 0.7) return { chargeRatio, projectileCount: 3, projectileDamageScale: 0.72, finisherDamageScale: 0 };
    return { chargeRatio, projectileCount: 5, projectileDamageScale: 0.55, finisherDamageScale: 0 };
  }
  if (chargeRatio < 0.35) return { chargeRatio, projectileCount: 1, projectileDamageScale: 0.94, finisherDamageScale: 0 };
  if (chargeRatio < 0.7) return { chargeRatio, projectileCount: 1, projectileDamageScale: 1.25, finisherDamageScale: 0.3 };
  return { chargeRatio, projectileCount: 1, projectileDamageScale: 1.75, finisherDamageScale: 0.5 };
}

export function estimateChargeDpsRatio(profile, ratio, cooldownMs) {
  const release = getChargeReleasePlan(profile, ratio);
  const chargeMs = Math.max(profile.charge.minMs, release.chargeRatio * profile.charge.maxMs);
  const totalScale = release.projectileCount * release.projectileDamageScale + release.finisherDamageScale;
  return totalScale * cooldownMs / (cooldownMs + chargeMs);
}

function signature(attackMode, projectileVisual, trailType, maxSegments, impactVisual, finisher, options) {
  return {
    attackMode,
    projectileVisual,
    trailVisual: { type: trailType, maxSegments },
    impactVisual,
    finisher,
    screenImpact: { intensity: options.intensity, minIntervalMs: 80 },
    ...options
  };
}

function freezeProfile(profile) {
  return Object.freeze({
    ...profile,
    trailVisual: Object.freeze({ ...profile.trailVisual }),
    finisher: Object.freeze({ ...profile.finisher }),
    screenImpact: Object.freeze({ ...profile.screenImpact }),
    charge: profile.charge ? Object.freeze({ ...profile.charge, thresholds: Object.freeze([...profile.charge.thresholds]) }) : null,
    burstOffsetsMs: profile.burstOffsetsMs ? Object.freeze([...profile.burstOffsetsMs]) : null
  });
}
```

- [ ] **Step 4: Attach the profile to calculated weapon stats**

Import `getWeaponEffectProfile` in `js/core/weapon-system.js`, then add this field to the `getWeaponStats()` return object:

```js
effectProfile: getWeaponEffectProfile(weapon.id),
```

- [ ] **Step 5: Run the focused and existing core tests and verify GREEN**

Run: `node --test tests/weapon-effect-profiles.test.mjs tests/core.test.mjs`

Expected: PASS with no changed weapon level, evolution, mastery, or pickup assertions.

- [ ] **Step 6: Commit the contract**

```powershell
& 'C:\Program Files\Git\cmd\git.exe' add js/core/weapon-effect-profiles.js js/core/weapon-system.js tests/weapon-effect-profiles.test.mjs
& 'C:\Program Files\Git\cmd\git.exe' commit -m "feat: define 15 weapon attack signatures"
```

### Task 2: Add Release-Aware Input and the Real-Time Attack State Machine

**Files:**
- Create: `tests/player-attack-system.test.mjs`
- Create: `js/game/player-attack-system.js`
- Modify: `js/game/input-manager.js:1-108`

- [ ] **Step 1: Write failing input-edge and attack-state tests**

Create `tests/player-attack-system.test.mjs` with a fake event target and these cases:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import { InputManager } from '../js/game/input-manager.js';
import { createPlayerAttackState, cancelPlayerAttack, updatePlayerAttack } from '../js/game/player-attack-system.js';
import { getWeaponEffectProfile } from '../js/core/weapon-effect-profiles.js';

test('shoot input exposes press, hold, and release edges', () => {
  const target = fakeTarget();
  const input = new InputManager(target);
  target.emit('keydown', { code: 'Space', target: {}, preventDefault() {} });
  assert.deepEqual(input.getShootSignal(), { down: true, pressed: true, released: false });
  input.endFrame();
  target.emit('keyup', { code: 'Space', target: {} });
  assert.deepEqual(input.getShootSignal(), { down: false, pressed: false, released: true });
});

test('thunder bow releases on key up and auto releases 180ms after full charge', () => {
  const profile = getWeaponEffectProfile('thunder_bow');
  let state = createPlayerAttackState();
  ({ state } = updatePlayerAttack(state, signal(profile, 0, { down: true, pressed: true }, true)));
  let result = updatePlayerAttack(state, signal(profile, 450, { down: false, released: true }, true));
  assert.equal(result.commands[0].type, 'fire');
  assert.equal(result.commands[0].release.projectileCount, 3);

  state = createPlayerAttackState();
  ({ state } = updatePlayerAttack(state, signal(profile, 0, { down: true, pressed: true }, true)));
  result = updatePlayerAttack(state, signal(profile, 1080, { down: true }, true));
  assert.equal(result.commands[0].type, 'fire');
  assert.equal(result.commands[0].release.chargeRatio, 1);
});

test('a press and release inside one frame still emits the minimum charge shot', () => {
  const profile = getWeaponEffectProfile('chrono_cannon');
  const result = updatePlayerAttack(createPlayerAttackState(), signal(profile, 100, {
    down: false, pressed: true, released: true
  }, true));
  const fire = result.commands.find((command) => command.type === 'fire');
  assert.ok(fire);
  assert.equal(fire.release.chargeRatio, profile.charge.minMs / profile.charge.maxMs);
});

test('pulse rifle queues exactly three releases with one damage budget', () => {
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
  assert.equal(commands.reduce((sum, entry) => sum + entry.damageScale, 0), 0.84);
});

test('windup releases only after its configured delay and cancellation clears every queue', () => {
  const profile = getWeaponEffectProfile('starfall_staff');
  let state = updatePlayerAttack(createPlayerAttackState(), signal(profile, 0, { down: true, pressed: true }, true)).state;
  assert.equal(updatePlayerAttack(state, signal(profile, 179, { down: true }, false)).commands.length, 0);
  assert.equal(updatePlayerAttack(state, signal(profile, 180, { down: true }, false)).commands[0].type, 'fire');
  assert.deepEqual(cancelPlayerAttack(state), createPlayerAttackState());
});

function signal(profile, nowMs, shoot, cooldownReady) {
  return { profile, weaponId: profile.id, nowMs, cooldownReady, shoot: { pressed: false, released: false, ...shoot } };
}

function fakeTarget() {
  const handlers = new Map();
  return {
    addEventListener(type, handler) { handlers.set(type, handler); },
    emit(type, event) { handlers.get(type)?.(event); }
  };
}
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/player-attack-system.test.mjs`

Expected: FAIL because `getShootSignal()` and `player-attack-system.js` do not exist.

- [ ] **Step 3: Retain release edges in `InputManager`**

Add `releasedThisFrame` in the constructor, record `Space` and `PointerPrimary` release only when previously held, expose one signal, and clear both edge sets:

```js
this.releasedThisFrame = new Set();

const keyup = (event) => {
  if (this.keys.delete(event.code)) this.releasedThisFrame.add(event.code);
};

const pointerup = () => {
  if (this.mouseDown) this.releasedThisFrame.add('PointerPrimary');
  this.mouseDown = false;
};

getShootSignal() {
  return {
    down: this.wantsShoot(),
    pressed: this.pressedThisFrame.has('Space') || this.pressedThisFrame.has('PointerPrimary'),
    released: this.releasedThisFrame.has('Space') || this.releasedThisFrame.has('PointerPrimary')
  };
}

endFrame() {
  this.pressedThisFrame.clear();
  this.releasedThisFrame.clear();
}
```

- [ ] **Step 4: Implement the pure attack state machine**

Create `js/game/player-attack-system.js` with these exports and command shape:

```js
import { clamp } from '../core/math.js';
import { getChargeReleasePlan } from '../core/weapon-effect-profiles.js';

export function createPlayerAttackState() {
  return { phase: 'idle', weaponId: null, attackToken: null, startedAtMs: 0, releaseAtMs: 0, queue: [], thresholdIndex: 0 };
}

export function cancelPlayerAttack() {
  return createPlayerAttackState();
}

export function updatePlayerAttack(current, input) {
  let state = current.weaponId && current.weaponId !== input.weaponId ? createPlayerAttackState() : clone(current);
  state.weaponId = input.weaponId;
  const queuedCommands = drainDueQueue(state, input.nowMs);
  if (queuedCommands.length > 0 || state.queue.length > 0) {
    state.phase = state.queue.length > 0 ? 'releasing' : 'idle';
    return { state, commands: queuedCommands };
  }

  if (input.profile.attackMode === 'automatic') {
    if ((input.shoot.down || input.shoot.pressed) && input.cooldownReady) {
      const attackToken = `${input.weaponId}:${input.nowMs}`;
      return { state, commands: [fireCommand(input, attackToken, 0, input.profile.baseDamageScale ?? 1, true)] };
    }
    return { state, commands: [] };
  }

  if (input.profile.attackMode === 'burst') {
    if ((input.shoot.down || input.shoot.pressed) && input.cooldownReady && state.phase === 'idle') {
      const attackToken = `${input.weaponId}:${input.nowMs}`;
      state.queue = input.profile.burstOffsetsMs.map((offsetMs, sequenceIndex) => ({
        releaseAtMs: input.nowMs + offsetMs,
        sequenceIndex,
        damageScale: input.profile.baseDamageScale,
        release: { projectileCount: 1, chargeRatio: 0 },
        attackToken,
        startsCycle: sequenceIndex === 0,
        endsCycle: sequenceIndex === input.profile.burstOffsetsMs.length - 1
      }));
      const commands = drainDueQueue(state, input.nowMs);
      state.phase = state.queue.length > 0 ? 'releasing' : 'idle';
      return { state, commands };
    }
    return { state, commands: [] };
  }

  if (input.profile.attackMode === 'windup') {
    if (state.phase === 'idle' && (input.shoot.down || input.shoot.pressed) && input.cooldownReady) {
      state.phase = 'windup';
      state.attackToken = `${input.weaponId}:${input.nowMs}`;
      state.startedAtMs = input.nowMs;
      state.releaseAtMs = input.nowMs + input.profile.windupMs;
      return { state, commands: [{ type: 'windup-start', durationMs: input.profile.windupMs, attackToken: state.attackToken }] };
    } else if (state.phase === 'windup' && input.nowMs >= state.releaseAtMs) {
      state.phase = 'idle';
      const command = fireCommand(input, state.attackToken, 0, input.profile.baseDamageScale ?? 1, true);
      state.attackToken = null;
      return { state, commands: [command] };
    }
    return { state, commands: [] };
  }

  const commands = [];
  if (state.phase === 'idle' && (input.shoot.down || input.shoot.pressed) && input.cooldownReady) {
    state.phase = 'charging';
    state.attackToken = `${input.weaponId}:${input.nowMs}`;
    state.startedAtMs = input.nowMs;
    state.thresholdIndex = 0;
    commands.push({ type: 'charge-start', attackToken: state.attackToken });
  }

  if (state.phase === 'charging') {
    const elapsedMs = Math.max(0, input.nowMs - state.startedAtMs);
    const rawRatio = clamp(elapsedMs / input.profile.charge.maxMs, 0, 1);
    while (state.thresholdIndex < input.profile.charge.thresholds.length && rawRatio >= input.profile.charge.thresholds[state.thresholdIndex]) {
      commands.push({ type: 'charge-threshold', threshold: input.profile.charge.thresholds[state.thresholdIndex] });
      state.thresholdIndex += 1;
    }
    const autoRelease = elapsedMs >= input.profile.charge.maxMs + input.profile.charge.autoReleaseDelayMs;
    if (input.shoot.released || autoRelease) {
      state.phase = 'idle';
      const release = getChargeReleasePlan(input.profile, rawRatio);
      commands.push({
        type: 'fire', startsCycle: true, endsCycle: true, attackToken: state.attackToken,
        sequenceIndex: 0, damageScale: release.projectileDamageScale, release
      });
      state.attackToken = null;
    }
  }
  return { state, commands };
}

function fireCommand(input, attackToken, sequenceIndex, damageScale, endsCycle) {
  return {
    type: 'fire', startsCycle: true, endsCycle, attackToken, sequenceIndex, damageScale,
    release: { projectileCount: input.profile.projectileCount ?? 1, chargeRatio: 0 }
  };
}

function drainDueQueue(state, nowMs) {
  const commands = [];
  while (state.queue.length && state.queue[0].releaseAtMs <= nowMs) {
    commands.push({ type: 'fire', ...state.queue.shift() });
  }
  return commands;
}

function clone(state) {
  return { ...state, queue: state.queue.map((entry) => ({ ...entry, release: entry.release ? { ...entry.release } : undefined })) };
}
```

- [ ] **Step 5: Run the attack-state tests and verify GREEN**

Run: `node --test tests/player-attack-system.test.mjs`

Expected: PASS for keyboard edge detection, charge release, full auto-release, three-shot timing, windup, and cancellation.

- [ ] **Step 6: Commit input and state machine changes**

```powershell
& 'C:\Program Files\Git\cmd\git.exe' add js/game/input-manager.js js/game/player-attack-system.js tests/player-attack-system.test.mjs
& 'C:\Program Files\Git\cmd\git.exe' commit -m "feat: add release-aware weapon attack state"
```

### Task 3: Integrate Attack Commands Without Advancing Frozen World Time

**Files:**
- Modify: `tests/core.test.mjs`
- Modify: `js/game/game-engine.js:42-72,99-218,242-374,376-463,566-575,720-740`
- Modify: `js/core/weapon-system.js:589-738`

- [ ] **Step 1: Write failing engine integration tests**

Add tests proving real-time charge and world-time separation:

```js
test('stationary charging advances attack ratio without advancing world time', () => {
  const engine = makeAttackEngine('thunder_bow');
  engine.input.getShootSignal = () => ({ down: true, pressed: true, released: false });
  engine.fireClockMs = 0;
  engine.processAttackInput();
  engine.fireClockMs = 450;
  engine.processAttackInput();
  const timeState = engine.time.update(450, { movementDistance: 0, sprinting: false });

  assert.equal(timeState.worldDeltaMs, 0);
  assert.equal(engine.time.worldTimeMs, 0);
  assert.equal(engine.attackState.phase, 'charging');
  assert.equal(engine.fireClockMs, 450);
});

test('opening an overlay and switching weapons cancel charge and queued bursts', () => {
  const engine = makeAttackEngine('thunder_bow');
  engine.attackState = { phase: 'charging', weaponId: 'thunder_bow', startedAtMs: 0, releaseAtMs: 0, queue: [], thresholdIndex: 1 };
  engine.openUpgrade();
  assert.equal(engine.attackState.phase, 'idle');
  engine.attackState = { ...engine.attackState, phase: 'releasing', queue: [{ releaseAtMs: 99 }] };
  engine.switchWeapon();
  assert.deepEqual(engine.attackState.queue, []);
});

function makeAttackEngine(weaponId) {
  const engine = makeShootingEngine();
  engine.activeWeaponId = weaponId;
  engine.weaponLevels = Object.fromEntries(WEAPON_ORDER.map((id) => [id, 1]));
  engine.weaponEvolutions = {};
  engine.weaponMasteries = {};
  engine.unlockedWeapons = ['basic_knife', weaponId];
  engine.attackState = createPlayerAttackState();
  engine.fireClockMs = 0;
  engine.time = new TimeController();
  engine.state = 'playing';
  engine.paused = false;
  engine.upgradeOpen = false;
  engine.armoryOpen = false;
  engine.input = { getShootSignal: () => ({ down: false, pressed: false, released: false }) };
  engine.ui = { showUpgrade() {}, showArmory() {} };
  engine.refreshUpgradeOptions = () => {};
  engine.setMessage = () => {};
  return engine;
}
```

Add `createPlayerAttackState` to the test imports and reuse the existing `makeShootingEngine()` fixture for projectile/player defaults.

- [ ] **Step 2: Run the focused core test and verify RED**

Run: `node --test --test-name-pattern="stationary charging|opening an overlay" tests/core.test.mjs`

Expected: FAIL because `GameEngine` still calls `tryShoot()` directly and owns no `attackState`.

- [ ] **Step 3: Own and cancel attack state in every interruption path**

Import the attack helpers, initialize `attackState` and `attackOrdinal = 0` in `resetRun()`, and add:

```js
cancelAttack() {
  this.attackState = cancelPlayerAttack(this.attackState);
}
```

Call `cancelAttack()` when pausing, opening upgrade/armory/loot reveal, switching weapons, quitting, restarting/resetting, and entering game over. Closing an overlay does not restore a previous charge.

- [ ] **Step 4: Replace direct shooting with real-time command processing**

At the start of `update(deltaMs)`, keep `fireClockMs += deltaMs`, move the player, then call this method before `TimeController.update()`:

```js
processAttackInput() {
  const stats = this.getActiveWeaponStats();
  const profile = stats.effectProfile;
  const result = updatePlayerAttack(this.attackState, {
    profile,
    weaponId: this.activeWeaponId,
    nowMs: this.fireClockMs,
    cooldownReady: this.fireClockMs - this.lastShotAt >= stats.cooldownMs,
    shoot: this.input.getShootSignal()
  });
  this.attackState = result.state;
  for (const command of result.commands) this.handleAttackCommand(command, stats);
}

getActiveWeaponStats() {
  return getWeaponStats(this.activeWeaponId, this.weaponLevels[this.activeWeaponId], {
    cooldownMultiplier: this.threat.modifiers.playerCooldownMultiplier * (this.progression.shootCooldownMs / 200),
    evolutionRouteId: this.weaponEvolutions[this.activeWeaponId]?.id,
    masteryId: this.weaponMasteries?.[this.activeWeaponId]?.id
  });
}
```

`handleAttackCommand()` sends threshold commands to audio in Task 9, records windup/charge display state, and sends only `fire` commands to `releaseAttack()`.

- [ ] **Step 5: Convert `tryShoot()` into one command-driven release**

Move the old body to `releaseAttack(command, stats)`. Do not perform another cooldown check there. Set `lastShotAt` only when `command.startsCycle`, use the state machine's shared `attackToken` as `attackId`, pass target coordinates and release metadata, and apply upgrades to every result:

```js
if (command.startsCycle) {
  this.lastShotAt = this.fireClockMs;
  this.attackOrdinal += 1;
}
const attackId = command.attackToken;
const targetPoint = target
  ? { x: target.x + target.width / 2, y: target.y + target.height / 2 }
  : { x: origin.x + direction.x * 220, y: origin.y + direction.y * 220 };
const projectiles = createProjectiles({
  weaponId: this.activeWeaponId,
  level: this.weaponLevels[this.activeWeaponId],
  origin,
  direction,
  targetPoint,
  owner: 'player',
  dualWield: this.player.dualWield,
  attackId,
  attackOrdinal: this.attackOrdinal,
  sequenceIndex: command.sequenceIndex,
  damageScale: command.damageScale,
  release: command.release,
  modifiers: {
    cooldownMultiplier: this.threat.modifiers.playerCooldownMultiplier,
    evolutionRouteId: this.weaponEvolutions[this.activeWeaponId]?.id,
    masteryId: this.weaponMasteries?.[this.activeWeaponId]?.id
  }
});
```

Increment `attackOrdinal` only when `command.startsCycle`; this gives Combat Knife a stable alternating swing side while all three Pulse Rifle releases keep the same ordinal. The state machine stores one `attackToken` on all three burst queue entries, so the pulse shots report sequence indices `0`, `1`, and `2` under one ID. Retain a no-argument `tryShoot()` compatibility wrapper for existing focused engine tests: it performs the cooldown check, creates one automatic command with token `${activeWeaponId}:${fireClockMs}`, and delegates to `releaseAttack()`. Production input calls only `processAttackInput()`.

- [ ] **Step 6: Apply only the approved charge movement penalties**

In `movePlayer()`, multiply speed by `1 - profile.charge.movePenalty` only while `attackState.phase === 'charging'`. Expected multipliers are `0.92` for Thunder Bow and `0.86` for Chrono Cannon; all other phases use `1`.

- [ ] **Step 7: Run focused integration and full core tests**

Run: `node --test tests/player-attack-system.test.mjs tests/core.test.mjs`

Expected: PASS, including the existing regression that shooting alone cannot advance world time.

- [ ] **Step 8: Commit engine integration**

```powershell
& 'C:\Program Files\Git\cmd\git.exe' add js/game/game-engine.js js/core/weapon-system.js tests/core.test.mjs
& 'C:\Program Files\Git\cmd\git.exe' commit -m "feat: integrate real-time weapon attack commands"
```

### Task 4: Add a Bounded, Time-Domain-Aware Weapon Effect Store

**Files:**
- Create: `tests/weapon-effects.test.mjs`
- Create: `js/game/weapon-effect-system.js`
- Modify: `js/game/game-engine.js:42-72,172-218,313-374,1607-1642`
- Modify: `js/game/renderer.js:15-38`

- [ ] **Step 1: Write failing cap and lifetime tests**

Start `tests/weapon-effects.test.mjs` with:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import { WeaponEffectSystem } from '../js/game/weapon-effect-system.js';
import { GameEngine } from '../js/game/game-engine.js';

test('weapon effects enforce global and field-specific caps', () => {
  const effects = new WeaponEffectSystem();
  for (let index = 0; index < 110; index += 1) effects.emit({ kind: 'spark', lifeMs: 500 });
  for (let index = 0; index < 5; index += 1) effects.emit({ kind: 'void_rift', lifeMs: 500 });
  assert.equal(effects.items.length, 96);
  assert.equal(effects.items.filter((entry) => entry.kind === 'void_rift').length, 3);
});

test('real-time charge effects animate while world effects stay frozen', () => {
  const effects = new WeaponEffectSystem();
  effects.emit({ kind: 'charge_ring', timeDomain: 'real', lifeMs: 1000 });
  effects.emit({ kind: 'rune_zone', timeDomain: 'world', lifeMs: 1000 });
  effects.update({ realDeltaMs: 100, worldDeltaMs: 0 });
  assert.equal(effects.items.find((entry) => entry.kind === 'charge_ring').lifeMs, 900);
  assert.equal(effects.items.find((entry) => entry.kind === 'rune_zone').lifeMs, 1000);
});

test('target-bound effects follow a living target and expire cleanly', () => {
  const target = { x: 10, y: 20, width: 20, height: 20, health: 10 };
  const effects = new WeaponEffectSystem();
  effects.emit({ kind: 'curse_sigil', target, lifeMs: 200 });
  target.x = 30;
  effects.update({ realDeltaMs: 0, worldDeltaMs: 50 });
  assert.equal(effects.items[0].x, 40);
  target.health = 0;
  effects.update({ realDeltaMs: 0, worldDeltaMs: 1 });
  assert.equal(effects.items.length, 0);
});

test('player projectile insertion caps total and persistent fields', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.playerProjectiles = Array.from({ length: 220 }, (_, index) => ({ id: index }));
  engine.pushPlayerProjectiles([{ id: 'latest' }]);
  assert.equal(engine.playerProjectiles.length, 220);
  assert.equal(engine.playerProjectiles.at(-1).id, 'latest');
  for (let index = 0; index < 5; index += 1) {
    engine.pushPlayerProjectiles([{ id: `rift-${index}`, persistentType: 'void_rift' }]);
  }
  assert.equal(engine.playerProjectiles.filter((entry) => entry.persistentType === 'void_rift').length, 3);
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/weapon-effects.test.mjs`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `weapon-effect-system.js`.

- [ ] **Step 3: Implement exact cap and lifetime rules**

Create `js/game/weapon-effect-system.js`:

```js
const FIELD_CAPS = Object.freeze({ void_rift: 3, corrosive_pool: 3, singularity: 3, rune_zone: 3 });

export class WeaponEffectSystem {
  constructor(maxEffects = 96) {
    this.maxEffects = maxEffects;
    this.items = [];
    this.nextId = 1;
  }

  emit(effect) {
    const cap = FIELD_CAPS[effect.kind];
    if (cap) {
      const sameKind = this.items.filter((entry) => entry.kind === effect.kind);
      while (sameKind.length >= cap) {
        const oldest = sameKind.shift();
        this.items.splice(this.items.indexOf(oldest), 1);
      }
    }
    while (this.items.length >= this.maxEffects) this.items.shift();
    const lifeMs = effect.lifeMs ?? 240;
    const item = {
      id: this.nextId++,
      layer: effect.layer ?? 'combat',
      timeDomain: effect.timeDomain ?? 'world',
      ageMs: 0,
      maxLifeMs: lifeMs,
      ...effect,
      lifeMs
    };
    this.items.push(item);
    return item;
  }

  update({ realDeltaMs, worldDeltaMs }) {
    for (const effect of this.items) {
      const deltaMs = effect.timeDomain === 'real' ? realDeltaMs : worldDeltaMs;
      effect.ageMs += deltaMs;
      effect.lifeMs -= deltaMs;
      if (effect.target?.health > 0) {
        effect.x = effect.target.x + effect.target.width / 2;
        effect.y = effect.target.y;
      } else if (effect.target) {
        effect.lifeMs = 0;
      }
    }
    this.items = this.items.filter((effect) => effect.lifeMs > 0);
  }

  clear() { this.items.length = 0; }
  removeWhere(predicate) { this.items = this.items.filter((effect) => !predicate(effect)); }
  snapshot() { return this.items.map((effect) => ({ ...effect, target: undefined })); }
}
```

- [ ] **Step 4: Integrate effects into update and snapshots**

Instantiate and clear `this.weaponEffects` with each run. After calculating `worldDeltaMs`, call:

```js
this.weaponEffects.update({ realDeltaMs: deltaMs, worldDeltaMs });
```

Call it before the `worldDeltaMs <= 0` return. Add `weaponEffects: this.weaponEffects.snapshot()` to `getSnapshot()`.

Handle attack anticipation commands in `GameEngine`: `charge-start` emits one target-bound, real-time `charge_ring` with the attack token and life `maxMs + autoReleaseDelayMs`; each `charge-threshold` emits a 120ms real-time flash carrying the 0.35/0.7/1 threshold; `windup-start` emits a real-time target/aim marker for its exact duration. On `fire`, call `removeWhere()` for the matching charge token before emitting the release flash. This prevents a released charge ring from lingering.

Centralize projectile insertion in `pushPlayerProjectiles(entries)`: trim the oldest player projectile when the total would exceed 220, and before adding a persistent `void_rift`, `singularity`, `rune_zone`, or `corrosive_pool`, remove the oldest projectile of that persistent type until fewer than three remain. Route normal releases, summon bolts, and finisher projectiles through this helper; no attack path may append directly after this task.

In `Renderer.render()`, add three calls by layer. Fields and every harmless residual (`prism_afterimage`, `spirit_return`, `curse_shatter`, `corrosive_mist`) use `ground` before `drawTelegraphs`; short real-hit confirmations use `combat` after player projectiles; charge/windup effects attached to the player use `player`. Until Task 9, the method may draw a debug ring keyed by `effect.color` but it must not change enemy telegraph ordering.

- [ ] **Step 5: Run tests and verify GREEN**

Run: `node --test tests/weapon-effects.test.mjs tests/core.test.mjs`

Expected: PASS and no effect survives `resetRun()`.

- [ ] **Step 6: Commit the effect store**

```powershell
& 'C:\Program Files\Git\cmd\git.exe' add js/game/weapon-effect-system.js js/game/game-engine.js js/game/renderer.js tests/weapon-effects.test.mjs tests/core.test.mjs
& 'C:\Program Files\Git\cmd\git.exe' commit -m "feat: add bounded weapon effect lifecycle"
```

### Task 5: Add Projectile Geometry, Visual Motion, Trails, and Expiration Hooks

**Files:**
- Modify: `tests/core.test.mjs`
- Modify: `tests/combat-resource.test.mjs`
- Modify: `tests/motion.test.mjs`
- Modify: `js/core/weapon-system.js:589-738`
- Modify: `js/game/combat-system.js:24-157`
- Modify: `js/game/motion-system.js:4-30,92-108`

- [ ] **Step 1: Write failing geometry and motion tests**

Add these focused checks:

```js
test('every weapon projectile carries its declared visual and bounded trail', () => {
  for (const weaponId of WEAPON_ORDER) {
    const projectile = createProjectiles({ weaponId, level: 1, origin: { x: 100, y: 100 }, direction: { x: 1, y: 0 }, targetPoint: { x: 260, y: 100 } })[0];
    assert.equal(projectile.visualType, getWeaponEffectProfile(weaponId).projectileVisual);
    assert.ok(projectile.trailMaxSegments <= (getWeaponEffectProfile(weaponId).highRate ? 5 : 10));
  }
});

test('arc and line projectiles use geometric collision instead of their bounding box', () => {
  const target = { x: 88, y: 88, width: 24, height: 24 };
  assert.equal(projectileIntersectsTarget({ shape: 'arc', centerX: 50, centerY: 100, arcRadius: 58, arcWidth: Math.PI / 2, angle: 0 }, target), true);
  assert.equal(projectileIntersectsTarget({ shape: 'line', startX: 0, startY: 0, endX: 120, endY: 0, lineWidth: 8 }, { x: 50, y: 20, width: 8, height: 8 }), false);
});

test('motion samples bounded trails, bottle height, spiral offset, return phase, and expirations', () => {
  const expired = [];
  const projectile = { x: 0, y: 0, vx: 100, vy: 0, width: 6, height: 6, ageMs: 0, lifeMs: 100, maxLifeMs: 100, pierceLeft: 1, trail: [], trailMaxSegments: 3, arcHeight: 30 };
  updateProjectiles([projectile], 50, { x: 0, y: 0, width: 20, height: 20 }, { onExpire: (entry) => expired.push(entry) });
  assert.ok(projectile.visualOffsetY < 0);
  assert.ok(projectile.trail.length <= 3);
  updateProjectiles([projectile], 60, { x: 0, y: 0, width: 20, height: 20 }, { onExpire: (entry) => expired.push(entry) });
  assert.equal(expired.length, 1);
});
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `node --test --test-name-pattern="declared visual|geometric collision|bounded trails" tests/core.test.mjs tests/combat-resource.test.mjs tests/motion.test.mjs`

Expected: FAIL because projectile visual metadata, geometric collision, and expiration callbacks do not exist.

- [ ] **Step 3: Add common projectile metadata in one helper**

All projectile builders must call a single `withSignature(projectile, stats, options)` helper:

```js
function withSignature(projectile, stats, options) {
  const profile = stats.effectProfile;
  return {
    ...projectile,
    attackId: options.attackId ?? `${stats.id}:preview`,
    sequenceIndex: options.sequenceIndex ?? 0,
    visualType: profile.projectileVisual,
    trailType: profile.trailVisual.type,
    trailMaxSegments: profile.trailVisual.maxSegments,
    trail: [],
    impactVisual: profile.impactVisual,
    finisherType: profile.finisher.type,
    baseAttackDamage: stats.damage,
    maxLifeMs: projectile.lifeMs,
    ageMs: 0
  };
}
```

Apply `options.damageScale ?? profile.baseDamageScale ?? 1` exactly once when calculating `damage`, retaining two decimals with `Math.max(0.25, Number(value.toFixed(2)))`. Do not multiply again in `GameEngine` or `combat-system`.

- [ ] **Step 4: Dispatch player collision by shape**

Export and use `projectileIntersectsTarget()` instead of direct `rectsIntersect()` for player projectiles:

```js
export function projectileIntersectsTarget(projectile, target) {
  if (projectile.shape === 'arc') {
    const center = getCenter(target);
    const dx = center.x - projectile.centerX;
    const dy = center.y - projectile.centerY;
    const radialHit = Math.hypot(dx, dy) <= projectile.arcRadius + Math.max(target.width, target.height) / 2;
    const delta = normalizeAngle(Math.atan2(dy, dx) - projectile.angle);
    return radialHit && Math.abs(delta) <= projectile.arcWidth / 2;
  }
  if (projectile.shape === 'line') {
    const center = getCenter(target);
    return distanceToSegment(center.x, center.y, projectile.startX, projectile.startY, projectile.endX, projectile.endY)
      <= projectile.lineWidth / 2 + Math.max(target.width, target.height) / 2;
  }
  if ((projectile.zoneRadius ?? 0) > 0) return getCenterDistance(projectile, target) <= projectile.zoneRadius;
  return rectsIntersect(projectile, target);
}

function normalizeAngle(value) {
  return Math.atan2(Math.sin(value), Math.cos(value));
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy || 1;
  const ratio = clamp(((px - x1) * dx + (py - y1) * dy) / lengthSquared, 0, 1);
  return Math.hypot(px - (x1 + dx * ratio), py - (y1 + dy * ratio));
}
```

Track hit times on each projectile with a `Map` so beams and stationary shapes cannot damage the same target every frame. `hitIntervalMs: Infinity` means one hit; zones retain their existing pulse timing; returning blades clear the hit map once when `returnPhase` changes to `inbound`.

- [ ] **Step 5: Add bounded visual motion and expiration callbacks**

In `updateProjectiles()`:

1. Push `{ x, y }` only when the newest trail sample is at least 4 pixels away, then trim to `trailMaxSegments`.
2. Set `visualOffsetY = -Math.sin(Math.PI * progress) * arcHeight` for bottles.
3. For spiral petals, offset the base path perpendicular to velocity with `Math.sin(progress * Math.PI * 4 + spiralPhase) * spiralAmplitude * (1 - progress)`.
4. Set `returnPhase = 'inbound'` exactly once when a returning projectile turns.
5. Before removal caused by `lifeMs <= 0`, call `options.onExpire?.(projectile)` exactly once.

- [ ] **Step 6: Run focused tests and verify GREEN**

Run: `node --test tests/core.test.mjs tests/combat-resource.test.mjs tests/motion.test.mjs`

Expected: PASS with old AABB projectile behavior unchanged for projectiles without `shape`.

- [ ] **Step 7: Commit geometry and motion**

```powershell
& 'C:\Program Files\Git\cmd\git.exe' add js/core/weapon-system.js js/game/combat-system.js js/game/motion-system.js tests/core.test.mjs tests/combat-resource.test.mjs tests/motion.test.mjs
& 'C:\Program Files\Git\cmd\git.exe' commit -m "feat: add weapon projectile geometry and motion"
```

### Task 6: Implement the Six Physical and Gun Signatures with Real Finishers

**Files:**
- Create: `js/game/weapon-trigger-system.js`
- Modify: `tests/weapon-effects.test.mjs`
- Modify: `tests/core.test.mjs`
- Modify: `tests/combat-resource.test.mjs`
- Modify: `js/core/weapon-system.js:589-738`
- Modify: `js/game/combat-system.js:24-157`
- Modify: `js/game/game-engine.js:417-575,634-681`

- [ ] **Step 1: Write failing builder and trigger tests**

Cover these exact outputs:

```js
test('physical and gun builders create six distinct attack geometries', () => {
  const make = (weaponId) => createProjectiles({ weaponId, level: 1, origin: { x: 100, y: 100 }, direction: { x: 1, y: 0 }, targetPoint: { x: 240, y: 100 }, attackId: `${weaponId}:1` });
  assert.equal(make('basic_knife')[0].visualType, 'rune_blade');
  assert.equal(make('combat_knife')[0].shape, 'arc');
  assert.deepEqual(make('pierce_lance').map((entry) => entry.shape), ['line', 'radius']);
  assert.equal(make('orbit_blade')[0].returns, true);
  assert.ok(make('scatter_fang').length >= 5);
  assert.equal(make('pulse_rifle')[0].sequenceIndex, 0);
  const swingA = createProjectiles({ weaponId: 'combat_knife', level: 1, origin: { x: 100, y: 100 }, direction: { x: 1, y: 0 }, attackId: 'knife:a', attackOrdinal: 1 })[0];
  const swingB = createProjectiles({ weaponId: 'combat_knife', level: 1, origin: { x: 100, y: 100 }, direction: { x: 1, y: 0 }, attackId: 'knife:b', attackOrdinal: 2 })[0];
  assert.equal(Math.sign(swingA.angleOffset), -Math.sign(swingB.angleOffset));
});

test('rune, mirror, return, bite, and pulse marks emit one real finisher', () => {
  const triggers = new WeaponTriggerSystem();
  const target = { x: 100, y: 100, width: 20, height: 20, health: 100 };
  const hit = (weaponId, attackId, extra = {}) => triggers.recordHit({ target, nowMs: 0, projectile: { weaponId, attackId, baseAttackDamage: 20, ...extra } });
  hit('basic_knife', 'a'); hit('basic_knife', 'b'); hit('basic_knife', 'c');
  assert.equal(triggers.drain(0)[0].kind, 'rune_cross');
  hit('combat_knife', 'd'); hit('combat_knife', 'e');
  assert.equal(triggers.drain(90)[0].kind, 'mirror_slash');
  hit('orbit_blade', 'f', { returnPhase: 'outbound' }); hit('orbit_blade', 'f', { returnPhase: 'inbound' });
  assert.equal(triggers.drain(90)[0].kind, 'echo_cut');
});

test('finisher projectiles deal actual damage through combat resolution', () => {
  const enemy = { x: 90, y: 90, width: 20, height: 20, health: 30, maxHealth: 30 };
  const projectile = createFinisherProjectile({ kind: 'rune_cross', x: 100, y: 100, damage: 11, radius: 34, weaponId: 'basic_knife' });
  resolvePlayerProjectileHits({ projectiles: [projectile], enemies: [enemy], boss: null });
  assert.equal(enemy.health, 19);
});
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `node --test --test-name-pattern="physical and gun|real finisher|actual damage" tests/weapon-effects.test.mjs tests/combat-resource.test.mjs`

Expected: FAIL because weapon builders, `WeaponTriggerSystem`, and `createFinisherProjectile()` are missing.

- [ ] **Step 3: Build each physical signature without weapon-name rendering branches**

Dispatch projectile creation by profile visual type and use these mechanics:

| Weapon | Projectile contract |
|---|---|
| `basic_knife` | One rotating `rune_blade`, normal projectile collision, `damage = base * 0.84`. |
| `combat_knife` | One stationary 110-degree `arc`, radius `48 + projectileSize * 2`, alternating angle offset `+0.18/-0.18`, life 90ms, one hit per target. |
| `pierce_lance` | One 150px `line` at `damage * 0.82` plus one endpoint `radius` pulse at `damage * 0.18`; the endpoint is the visible sun mark and real damage. |
| `orbit_blade` | One saw ring at `damage * 0.46`, `pierceLeft` of at least 2, outbound/inbound hit maps, existing return movement, and `returnPhase`; clear only its per-target hit map when the phase flips. |
| `scatter_fang` | Existing spread count, tooth-shaped pellets, total pellet damage `baseDamage * 0.82` divided across pellet count, shared `attackId`, and `expectedHitCount`. |
| `pulse_rifle` | One bolt per queued command, damage `baseDamage * 0.28`, third bolt `visualScale: 1.35`, shared burst `attackId`. |

Store split-budget projectile damage with two decimals using `Math.max(0.25, Number(value.toFixed(2)))`; otherwise Scatter, Pulse, Void, Lotus, and Starfall exceed budget when small per-projectile values round up. Subtract the fractional value from health, but display `Math.max(1, Math.round(damage))` in floating text. Finishers are calculated from `baseAttackDamage`, not from already scaled projectile damage.

- [ ] **Step 4: Implement per-target and per-attack trigger state**

Create `js/game/weapon-trigger-system.js` with a `WeakMap` for target marks, a `Map` for attack marks, and a due-time queue. Start with this complete physical-family implementation; Task 7 extends the same `recordHit()` switch for void and chrono:

```js
export class WeaponTriggerSystem {
  constructor() {
    this.targetMarks = new WeakMap();
    this.attackMarks = new Map();
    this.queue = [];
  }

  recordHit({ projectile, target, nowMs }) {
    if (projectile.triggered) return [];
    let event = null;
    switch (projectile.weaponId) {
      case 'basic_knife':
        if (this.incrementTarget(target, 'rune') >= 3) {
          this.setTarget(target, 'rune', 0);
          event = this.makeEvent(projectile, target, nowMs, 'rune_cross', 0, 0.55, 34);
        }
        break;
      case 'combat_knife':
        if (this.incrementTarget(target, 'mirror') >= 2) {
          this.setTarget(target, 'mirror', 0);
          event = this.makeEvent(projectile, target, nowMs, 'mirror_slash', 90, 0.36, 0, {
            lineLength: 92, direction: projectile.direction
          });
        }
        break;
      case 'orbit_blade': {
        const key = `orbit:${projectile.attackId}`;
        const phases = this.getTarget(target, key) ?? new Set();
        phases.add(projectile.returnPhase);
        this.setTarget(target, key, phases);
        if (phases.has('outbound') && phases.has('inbound')) {
          this.setTarget(target, key, null);
          event = this.makeEvent(projectile, target, nowMs, 'echo_cut', 0, 0.08, 0, {
            lineLength: 120, direction: projectile.direction
          });
        }
        break;
      }
      case 'scatter_fang': {
        const hits = this.incrementAttackTarget(projectile.attackId, target, nowMs);
        if (hits >= Math.ceil(projectile.expectedHitCount * 0.6)) {
          this.attackMarks.delete(projectile.attackId);
          event = this.makeEvent(projectile, target, nowMs, 'bite', 0, 0.18, 28);
        }
        break;
      }
      case 'pulse_rifle': {
        const hits = this.incrementAttackTarget(projectile.attackId, target, nowMs);
        if (hits >= 3) {
          this.attackMarks.delete(projectile.attackId);
          event = this.makeEvent(projectile, target, nowMs, 'cross_pulse', 0, 0.16, 26);
        }
        break;
      }
    }
    if (event) this.queue.push(event);
    return event ? [event] : [];
  }

  drain(nowMs) {
    for (const [attackId, mark] of this.attackMarks) {
      if (nowMs - mark.createdAtMs > 2000) this.attackMarks.delete(attackId);
    }
    const due = this.queue.filter((event) => event.dueAtMs <= nowMs);
    this.queue = this.queue.filter((event) => event.dueAtMs > nowMs);
    return due.sort((left, right) => left.dueAtMs - right.dueAtMs);
  }

  clear() {
    this.targetMarks = new WeakMap();
    this.attackMarks.clear();
    this.queue.length = 0;
  }

  incrementTarget(target, key) {
    const next = (this.getTarget(target, key) ?? 0) + 1;
    this.setTarget(target, key, next);
    return next;
  }

  getTarget(target, key) {
    return this.targetMarks.get(target)?.get(key);
  }

  setTarget(target, key, value) {
    let marks = this.targetMarks.get(target);
    if (!marks) {
      marks = new Map();
      this.targetMarks.set(target, marks);
    }
    if (value === null) marks.delete(key);
    else marks.set(key, value);
  }

  incrementAttackTarget(attackId, target, nowMs) {
    let mark = this.attackMarks.get(attackId);
    if (!mark) {
      mark = { createdAtMs: nowMs, targets: new WeakMap() };
      this.attackMarks.set(attackId, mark);
    }
    const next = (mark.targets.get(target) ?? 0) + 1;
    mark.targets.set(target, next);
    return next;
  }

  makeEvent(projectile, target, nowMs, kind, delayMs, damageScale, radius, extra = {}) {
    return {
      kind,
      weaponId: projectile.weaponId,
      attackId: projectile.attackId,
      target,
      x: target.x + target.width / 2,
      y: target.y + target.height / 2,
      damage: Math.max(0.25, Number((projectile.baseAttackDamage * damageScale).toFixed(2))),
      radius,
      dueAtMs: nowMs + delayMs,
      ...extra
    };
  }
}
```

The target reference is runtime-only and lets target-only finishers remain precise. Do not copy it into visual snapshots; transient effects receive plain center coordinates.

- [ ] **Step 5: Keep real damage in the existing combat pipeline**

Export `createFinisherProjectile(event)` from `weapon-system.js`. Radius finishers become 70ms stationary zone projectiles with one pulse; line finishers carry `shape: 'line'`; target-only finishers carry a target reference and are ignored for other entities. Mark them `triggered: true` so they cannot generate another finisher.

Have `resolvePlayerProjectileHits()` call `onWeaponHit?.({ projectile, target })` after real direct damage. `GameEngine` records hit events, drains due events after the collision loop, pushes finisher projectiles, emits matching transient effects, and plays `special.wav` once per finisher. Ordinary impact audio and colors must use `effect.projectile.weaponId`, not the currently equipped weapon, because an older projectile can land after a weapon switch.

- [ ] **Step 6: Run focused and regression tests**

Run: `node --test tests/weapon-effects.test.mjs tests/core.test.mjs tests/combat-resource.test.mjs`

Expected: PASS; the six weapons have different geometry, and all finisher health changes are observed through `resolvePlayerProjectileHits()`.

- [ ] **Step 7: Commit the six signatures**

```powershell
& 'C:\Program Files\Git\cmd\git.exe' add js/game/weapon-trigger-system.js js/core/weapon-system.js js/game/combat-system.js js/game/game-engine.js tests/weapon-effects.test.mjs tests/core.test.mjs tests/combat-resource.test.mjs
& 'C:\Program Files\Git\cmd\git.exe' commit -m "feat: rebuild physical and gun attack signatures"
```

### Task 7: Implement Void Rift, Thunder Charge, and Chrono Rewind

**Files:**
- Modify: `tests/player-attack-system.test.mjs`
- Modify: `tests/weapon-effects.test.mjs`
- Modify: `tests/combat-resource.test.mjs`
- Modify: `js/core/weapon-system.js:589-738`
- Modify: `js/game/weapon-trigger-system.js`
- Modify: `js/game/combat-system.js:170-217`
- Modify: `js/game/game-engine.js:313-374,417-575,634-699`

- [ ] **Step 1: Write failing high-tier mechanic tests**

Add tests for:

```js
test('void slow moves from bullets into a two-pulse capped rift', () => {
  const shot = createProjectiles({ weaponId: 'void_repeater', level: 1, origin: { x: 0, y: 0 }, direction: { x: 1, y: 0 }, attackId: 'void:1' })[0];
  assert.equal(shot.slowMs, 0);
  const triggers = new WeaponTriggerSystem();
  const target = { x: 100, y: 100, width: 20, height: 20, health: 100 };
  for (let index = 0; index < 3; index += 1) triggers.recordHit({ target, projectile: shot, nowMs: index * 10 });
  const rift = createFinisherProjectile(triggers.drain(30)[0]);
  assert.equal(rift.zonePulseLimit, 2);
  assert.equal(rift.lifeMs, 520);
  assert.ok(rift.slowMs > 0 && rift.pullRadius > 0);
});

test('chain feedback carries source and target coordinates', () => {
  const effects = [];
  const projectiles = [{
    owner: 'player', weaponId: 'thunder_bow', x: 10, y: 10, width: 6, height: 6,
    damage: 10, pierceLeft: 1, chainJumps: 1, chainRadius: 80
  }];
  const enemies = [
    { x: 8, y: 8, width: 20, height: 20, health: 100, maxHealth: 100 },
    { x: 48, y: 8, width: 20, height: 20, health: 100, maxHealth: 100 }
  ];
  resolvePlayerProjectileHits({ projectiles, enemies, boss: null, onImpactEffect: (effect) => effects.push(effect) });
  const chain = effects.find((effect) => effect.kind === 'chain');
  assert.ok(chain);
  assert.deepEqual(Object.keys(chain).filter((key) => ['sourceX', 'sourceY', 'targetX', 'targetY'].includes(key)).sort(), ['sourceX', 'sourceY', 'targetX', 'targetY']);
});

test('chrono cannon schedules one real rewind echo 180ms after impact', () => {
  const triggers = new WeaponTriggerSystem();
  const target = { x: 100, y: 100, width: 20, height: 20, health: 100 };
  triggers.recordHit({ target, nowMs: 1000, projectile: { weaponId: 'chrono_cannon', attackId: 'chrono:1', baseAttackDamage: 28, chargeRatio: 1, finisherDamageScale: 0.5 } });
  assert.equal(triggers.drain(1179).length, 0);
  assert.equal(triggers.drain(1180)[0].damage, 14);
});
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `node --test --test-name-pattern="void slow|chain feedback|rewind echo" tests/weapon-effects.test.mjs tests/combat-resource.test.mjs`

Expected: FAIL on rift conversion, coordinate fields, and delayed echo.

- [ ] **Step 3: Build charge-dependent projectiles**

Thunder Bow uses `release.projectileCount` of 1/3/5, spread angles of 0, `[-0.08,0,0.08]`, or `[-0.14,-0.07,0,0.07,0.14]`, light homing, and `fullCharge` on all five maximum-charge arrows. Store `releaseIndex`, `releaseCount`, and `isFinalReleaseProjectile` so only the fifth arrow can close the lightning mark; Task 9 draws harmless links between adjacent arrows sharing the same full-charge `attackId`. Chrono Cannon scales visual size from `1` to `1.8`, stores `chargeRatio` and `finisherDamageScale`, and applies the release plan's projectile damage exactly once.

- [ ] **Step 4: Move void status into the rift and extend trigger rules**

Base void shards set `slowMs: 0`. On the third same-target hit, queue one `void_rift` event containing `durationMs: 520`, `zonePulseLimit: 2`, `zoneTickMs: 260`, `slowMs/slowMultiplier` copied from weapon stats, `pullRadius: max(72, stats.pullRadius)`, and `pullStrength: max(12, stats.pullStrength)`.

Add these cases to `WeaponTriggerSystem.recordHit()` before the physical default exit:

```js
case 'void_repeater':
  if (this.incrementTarget(target, 'void') >= 3) {
    this.setTarget(target, 'void', 0);
    event = this.makeEvent(projectile, target, nowMs, 'void_rift', 0, 0.09, 72, {
      durationMs: 520,
      zonePulseLimit: 2,
      zoneTickMs: 260,
      slowMs: projectile.riftSlowMs,
      slowMultiplier: projectile.riftSlowMultiplier,
      pullRadius: Math.max(72, projectile.pullRadius ?? 0),
      pullStrength: Math.max(12, projectile.pullStrength ?? 0)
    });
  }
  break;
case 'chrono_cannon': {
  const key = `chrono:${projectile.attackId}`;
  if ((projectile.chargeRatio ?? 0) >= 0.35 && !this.attackMarks.has(key)) {
    this.attackMarks.set(key, { createdAtMs: nowMs, targets: new WeakMap() });
    event = this.makeEvent(projectile, target, nowMs, 'rewind_echo', 180,
      projectile.finisherDamageScale, projectile.blastRadius);
  }
  break;
}
```

For Chrono Cannon, the attack-level key prevents piercing or splash hits from scheduling duplicate echoes. Trigger-system timestamps use `worldTimeMs`, so the 180ms delayed damage also freezes while the player is stationary.

Extend `applyZoneDamage()` with explicit activation and pulse guards before its existing timing check:

```js
if ((projectile.ageMs ?? 0) < (projectile.activationDelayMs ?? 0)) return bossDefeated;
if ((projectile.zonePulseCount ?? 0) >= (projectile.zonePulseLimit ?? Infinity)) return bossDefeated;
```

After each accepted zone pulse, increment `projectile.zonePulseCount`. Lance endpoints and ordinary finishers use a limit of 1, void rifts use 2, and later magic fields declare their own limits.

- [ ] **Step 5: Make chain arcs spatially truthful**

In `applyChainDamage()`, emit:

```js
onImpactEffect?.({
  kind: 'chain',
  source: chainSource,
  target,
  sourceX: getCenter(chainSource).x,
  sourceY: getCenter(chainSource).y,
  targetX: getCenter(target).x,
  targetY: getCenter(target).y,
  projectile
});
```

Limit visible chain effects to five segments even if future progression increases mechanical jumps. After the chain loop, if `projectile.fullCharge && projectile.isFinalReleaseProjectile && chainSource !== source`, emit one `lightning_mark` at `getCenter(chainSource)` and one weapon special cue, with `damage: 0`.

- [ ] **Step 6: Emit chrono hit-stop and enforce screen-shake throttling**

On first cannon impact emit a 70ms `chrono_hitstop` visual, two shockwave effects, and the delayed `rewind_echo`. Add `lastScreenImpactAt` and reject screen impacts less than 80ms after the previous accepted impact unless the new intensity is at least 10 and the previous effect has ended. Automatic-weapon impacts remain at or below 2.5.

- [ ] **Step 7: Run focused and full combat tests**

Run: `node --test tests/player-attack-system.test.mjs tests/weapon-effects.test.mjs tests/combat-resource.test.mjs tests/core.test.mjs`

Expected: PASS; rift and echo change real health, chain geometry matches actual source/target, and charge release counts are 1/3/5.

- [ ] **Step 8: Commit high-tier signatures**

```powershell
& 'C:\Program Files\Git\cmd\git.exe' add js/core/weapon-system.js js/game/weapon-trigger-system.js js/game/combat-system.js js/game/game-engine.js tests/player-attack-system.test.mjs tests/weapon-effects.test.mjs tests/combat-resource.test.mjs
& 'C:\Program Files\Git\cmd\git.exe' commit -m "feat: add rift charge and rewind weapon mechanics"
```

### Task 8: Implement the Six Magic Signatures and Expiration Finishers

**Files:**
- Modify: `tests/core.test.mjs`
- Modify: `tests/weapon-effects.test.mjs`
- Modify: `tests/combat-resource.test.mjs`
- Modify: `tests/motion.test.mjs`
- Modify: `js/core/weapon-system.js:589-738`
- Modify: `js/game/motion-system.js:4-30`
- Modify: `js/game/combat-system.js:24-335`
- Modify: `js/game/game-engine.js:313-374,465-525,634-681`

- [ ] **Step 1: Write failing magic-family behavior tests**

Assert these contracts:

```js
test('magic builders use petals, descending meteors, beam, rune field, spirits, and bottle arc', () => {
  const make = (weaponId) => createProjectiles({ weaponId, level: 1, origin: { x: 100, y: 300 }, direction: { x: 1, y: 0 }, targetPoint: { x: 400, y: 220 }, attackId: `${weaponId}:1` });
  const lotus = make('singularity_lotus');
  assert.ok(lotus.filter((entry) => entry.visualType === 'lotus_petal').length >= 4);
  assert.ok(lotus.some((entry) => entry.zone && entry.activationDelayMs > 0));
  const meteors = make('starfall_staff');
  assert.equal(meteors.length, 3);
  assert.ok(meteors.every((entry) => entry.y < 0 && entry.vy > 0));
  assert.equal(make('prism_beam')[0].visualType, 'prism_beam');
  assert.equal(make('rune_codex')[0].zonePulseLimit, 5);
  assert.ok(make('spirit_bell').every((entry) => entry.summon));
  assert.ok(make('corrosive_hex')[0].arcHeight > 0);
});

test('lotus and codex expirations create real terminal damage while prism and spirit expirations do not', () => {
  const engine = makeExpirationEngine();
  engine.handlePlayerProjectileExpire({ weaponId: 'singularity_lotus', terminalEvent: { kind: 'lotus_collapse', x: 100, y: 100, damage: 3, radius: 90 } });
  engine.handlePlayerProjectileExpire({ weaponId: 'rune_codex', terminalEvent: { kind: 'codex_collapse', x: 100, y: 100, damage: 6, radius: 58 } });
  engine.handlePlayerProjectileExpire({ weaponId: 'prism_beam', terminalEvent: { kind: 'prism_afterimage', damage: 0 } });
  assert.equal(engine.playerProjectiles.filter((entry) => entry.triggered).length, 2);
  assert.equal(engine.weaponEffects.items.some((entry) => entry.kind === 'prism_afterimage'), true);
});

function makeExpirationEngine() {
  const engine = Object.create(GameEngine.prototype);
  engine.playerProjectiles = [];
  engine.weaponEffects = new WeaponEffectSystem();
  engine.audio = { playWeaponSpecial() {} };
  return engine;
}
```

Place the expiration test in `tests/weapon-effects.test.mjs` and import `GameEngine` plus `WeaponEffectSystem` there.

- [ ] **Step 2: Run focused tests and verify RED**

Run: `node --test --test-name-pattern="magic builders|expirations" tests/core.test.mjs tests/weapon-effects.test.mjs tests/motion.test.mjs`

Expected: FAIL because the six specialized builders and expiration handling are absent.

- [ ] **Step 3: Build each magic attack with exact timing and damage ownership**

| Weapon | Runtime contract |
|---|---|
| `singularity_lotus` | Create `4 + max(0, stats.projectileCount - 1)` spiral petals sharing a 280ms convergence point plus one delayed 900ms field. Split 50% of base attack damage across petals; set two 450ms field pulses that split 35%; expiry collapse owns 15%. The visible radius equals `pullRadius`. |
| `starfall_staff` | After the attack state's 180ms windup, create `3 + max(0, stats.projectileCount - 1)` meteors from staggered negative y positions aimed across the target. Split 84% of attack damage evenly across the actual count, retain level-scaled `homingStrength/homingRange` as descent correction, and let the last hit create a 16% `starburst`. |
| `prism_beam` | The state machine supplies a 90ms aim delay. Create one white-core beam with cyan/magenta edges, `hitIntervalMs = max(24, floor(beamLifeMs / pierce))`, existing length/thickness, and a harmless 120ms expiry afterimage. This preserves the old number of same-target beam ticks instead of silently cutting output. |
| `rune_codex` | Emit page-converge visual, then one zone with five pulses, node index derived from pulse count, tick damage at 84% of old tick damage, and one expiry collapse worth 80% of one old tick. |
| `spirit_bell` | Emit a harmless sound wave, create the level-scaled summon count with `visualType: 'spirit'`, give summoned bolts `visualType: 'spirit_bolt'`, and emit harmless return particles on summon expiry. |
| `corrosive_hex` | Preserve planar collision and current direct/DoT/curse values; add `arcHeight`, ground shadow, corrosive-pool visual, target-bound curse sigil, drip pulses, harmless shatter/mist on expiry or cursed death. |

Fields with `activationDelayMs` do not apply damage, pull, or slow until `ageMs >= activationDelayMs`.

Mark only the last Starfall projectile with `isFinalMeteor: true` and extend `WeaponTriggerSystem.recordHit()` with:

```js
case 'starfall_staff':
  if (projectile.isFinalMeteor) {
    event = this.makeEvent(projectile, target, nowMs, 'starburst', 0, 0.16, 38);
  }
  break;
```

The event enters the same finisher-projectile path as physical finishers, so the starburst is real radial damage rather than a particle-only flourish.

- [ ] **Step 4: Route expiration into explicit terminal events**

Pass `onExpire: (projectile) => this.handlePlayerProjectileExpire(projectile)` to player `updateProjectiles()`. The handler must:

```js
handlePlayerProjectileExpire(projectile) {
  const terminal = projectile.terminalEvent;
  if (!terminal) return;
  if ((terminal.damage ?? 0) > 0) this.playerProjectiles.push(createFinisherProjectile(terminal));
  this.weaponEffects.emit({ ...terminal, lifeMs: terminal.durationMs ?? 260, layer: terminal.layer ?? 'combat' });
  if (terminal.kind !== 'prism_afterimage' && terminal.kind !== 'spirit_return' && terminal.kind !== 'curse_shatter') {
    this.audio?.playWeaponSpecial?.(projectile.weaponId);
  }
}
```

The terminal event stores plain coordinates and numbers, not functions. This keeps projectiles testable and avoids effect objects mutating combat state.

Set `layer: 'ground'` on Prism afterimages, spirit returns, curse shatters, corrosive mist, and all persistent fields. They must be drawn before enemy telegraphs; only real immediate hit/finisher flashes use `combat`.

- [ ] **Step 5: Emit curse lifecycle visuals from real status lifecycle**

On direct hex hit, emit `corrosive_pool` at the impact and a target-bound `curse_sigil` with `lifeMs = projectile.curseMs`. On poison ticks emit at most one `toxic_drip` per 220ms per target. If a cursed target dies, emit `corrosive_mist` with `damage: 0`; if the curse naturally expires, emit `curse_shatter` with `damage: 0`.

- [ ] **Step 6: Run magic and full combat regressions**

Run: `node --test tests/core.test.mjs tests/weapon-effects.test.mjs tests/combat-resource.test.mjs tests/motion.test.mjs`

Expected: PASS; lotus/codex terminal projectiles reduce health, and prism/spirit/hex decorative endings never do.

- [ ] **Step 7: Commit magic signatures**

```powershell
& 'C:\Program Files\Git\cmd\git.exe' add js/core/weapon-system.js js/game/motion-system.js js/game/combat-system.js js/game/game-engine.js tests/core.test.mjs tests/weapon-effects.test.mjs tests/combat-resource.test.mjs tests/motion.test.mjs
& 'C:\Program Files\Git\cmd\git.exe' commit -m "feat: rebuild magic weapon attack signatures"
```

### Task 9: Draw Every Signature and Layer the Existing Audio Assets

**Files:**
- Create: `js/game/weapon-effect-renderer.js`
- Modify: `tests/weapon-effects.test.mjs`
- Modify: `tests/audio-assets.test.mjs`
- Modify: `js/game/renderer.js:15-38,231-369`
- Modify: `js/game/audio-system.js:62-93,144-170`
- Modify: `js/game/game-engine.js:313-374,417-463,634-681`

- [ ] **Step 1: Write failing renderer-dispatch and audio-routing tests**

Add:

```js
test('every declared projectile visual has a dedicated canvas drawer', () => {
  const declared = Object.values(WEAPON_EFFECT_PROFILES).map((entry) => entry.projectileVisual);
  for (const visualType of declared) assert.equal(PROJECTILE_DRAWERS.has(visualType), true, visualType);
  assert.equal(PROJECTILE_DRAWERS.has('spirit_bolt'), true);
});

test('charge thresholds change playback rate and burst followups reduce gain', () => {
  const calls = [];
  const audio = new AudioFeedback({ enabled: true, clock: () => calls.length * 1000, assetPlayer: { play: (key, options) => calls.push({ key, options }) } });
  audio.enabled = true;
  audio.playChargeThreshold('thunder_bow', 0.35);
  audio.playChargeThreshold('thunder_bow', 0.7);
  audio.playChargeThreshold('thunder_bow', 1);
  audio.playBurstLayer('pulse_rifle', 1);
  assert.deepEqual(calls.slice(0, 3).map((entry) => entry.options.playbackRate), [0.82, 1, 1.22]);
  assert.equal(calls[3].options.gain, 0.42);
});
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `node --test --test-name-pattern="dedicated canvas drawer|playback rate" tests/weapon-effects.test.mjs tests/audio-assets.test.mjs`

Expected: FAIL because the renderer registry and audio methods do not exist.

- [ ] **Step 3: Create a focused visual-type renderer**

Export `PROJECTILE_DRAWERS`, `drawWeaponProjectile(ctx, projectile)`, `drawWeaponProjectileLinks(ctx, projectiles)`, and `drawWeaponEffects(ctx, effects, layer)` from `js/game/weapon-effect-renderer.js`. `drawWeaponProjectileLinks()` groups living full-charge Thunder Bow arrows by `attackId`, sorts by `releaseIndex`, and draws thin low-alpha zigzag lines only between adjacent arrows. Register these 15 primary drawers plus the spirit-bolt secondary drawer:

```js
export const PROJECTILE_DRAWERS = new Map([
  ['rune_blade', drawRuneBlade],
  ['prism_crescent', drawPrismCrescent],
  ['sun_lance', drawSunLance],
  ['echo_saw', drawEchoSaw],
  ['fang_pellet', drawFangPellet],
  ['pulse_bolt', drawPulseBolt],
  ['void_shard', drawVoidShard],
  ['thunder_arrow', drawThunderArrow],
  ['chrono_shell', drawChronoShell],
  ['lotus_petal', drawLotusPetal],
  ['meteor', drawMeteor],
  ['prism_beam', drawPrismBeam],
  ['rune_zone', drawRuneZone],
  ['spirit', drawSpirit],
  ['spirit_bolt', drawSpiritBolt],
  ['hex_bottle', drawHexBottle]
]);
```

Use one `withProjectileTransform()` helper and Canvas primitives, with these required silhouettes:

| Visual | Required visible geometry |
|---|---|
| Rune blade | Four-point rotating blade plus center rune. |
| Prism crescent | 110-degree thick arc with white inner edge and mirrored after-edge. |
| Sun lance | Straight orange shaft, white-hot core, triangular endpoint. |
| Echo saw | Ring with eight teeth and explicit outbound/inbound echo offset. |
| Fang pellet | Asymmetric tooth triangle, not a rectangle or ellipse. |
| Pulse bolt | Two-step square pulse; third sequence has a cross tail. |
| Void shard | Broken quadrilateral with an offset violet spatial rim. |
| Thunder arrow | Shaft, arrowhead, and charge-scaled electric fork. |
| Chrono shell | Heavy capsule with three concentric clock marks and block trail. |
| Lotus petal | Teardrop petal rotated along the spiral tangent. |
| Meteor | Diamond core, ember shell, and diagonal spark tail from screen top. |
| Prism beam | White core, cyan upper edge, magenta lower edge, no opaque rectangle wider than collision thickness. |
| Rune zone | True radius outer ring, four independently lit nodes, center glyph. |
| Spirit | Head, two eyes, tapered tail, facing direction; `spirit_bolt` reuses only the tail palette. |
| Hex bottle | Bottle neck/body at `y + visualOffsetY` plus a separate ground ellipse at planar `y`. |

Draw trail samples oldest to newest with alpha from `0.08` to `0.42`, and never draw more than `trailMaxSegments`.

- [ ] **Step 4: Draw all transient effect kinds with danger-readable layers**

`drawWeaponEffects()` dispatches `charge_ring`, `windup_marker`, `rune_cross`, `mirror_slash`, `sun_endpoint`, `echo_cut`, `bite`, `cross_pulse`, `void_rift`, `chain`, `lightning_mark`, `chrono_hitstop`, `rewind_echo`, `singularity`, `lotus_collapse`, `star_marker`, `starburst`, `prism_afterimage`, `codex_pages`, `codex_collapse`, `bell_wave`, `spirit_muzzle`, `spirit_return`, `corrosive_pool`, `curse_sigil`, `toxic_drip`, and `corrosive_mist`.

Ground fields use alpha `<= 0.24`; chromatic beam/chain/mist effects reduce alpha by 25% when all three categories coexist. `Renderer.render()` order must be:

```js
this.drawBackground(state);
this.drawFocusField(state);
drawWeaponEffects(ctx, state.weaponEffects, 'ground');
this.drawTelegraphs(state);
this.drawGems(state.gemsOnMap);
this.drawProjectiles(state.enemyProjectiles);
this.drawEnemies(state.enemies);
if (state.boss) this.drawBoss(state.boss);
drawWeaponProjectileLinks(ctx, state.playerProjectiles);
this.drawProjectiles(state.playerProjectiles);
drawWeaponEffects(ctx, state.weaponEffects, 'combat');
this.drawPlayer(state.player);
drawWeaponEffects(ctx, state.weaponEffects, 'player');
this.drawParticles(state.particles, state.floaters, state.rings);
```

Replace the old generic player-projectile polygon with `drawWeaponProjectile()`. Unknown player visual types must throw in tests and draw a 6px white diagnostic square only in runtime fallback; all 15 shipped profiles are covered by the registry.

Remove the unconditional 14-particle muzzle burst and universal shockwave from `releaseAttack()`. Emit the profile's release geometry instead: blade arcs/runes, gun muzzle steps, bow charge snap, cannon compression release, codex pages, bell wave, and spell markers. Ordinary particle bursts are limited to 2-5 small debris particles at real impacts; this prevents every weapon from sharing the old white flash signature.

- [ ] **Step 5: Layer the existing WAV assets**

Add these methods without changing `assets/audio/manifest.json`:

```js
playChargeThreshold(weaponId, threshold) {
  const playbackRate = threshold >= 1 ? 1.22 : threshold >= 0.7 ? 1 : 0.82;
  return this.playAsset(`weapon:${weaponId}:shot`, 70, { bus: 'weapon', playbackRate, gain: 0.34 });
}

playBurstLayer(weaponId, sequenceIndex) {
  if (sequenceIndex === 0) return this.playShot({ id: weaponId });
  return this.playAsset(`weapon:${weaponId}:shot`, 30, {
    bus: 'weapon',
    playbackRate: sequenceIndex === 1 ? 1.04 : 1.1,
    gain: 0.42
  });
}
```

The existing `WebAudioAssetPlayer.play()` already applies `options.playbackRate` and `options.gain` before routing to the selected bus; retain that behavior and cover it through the fake player call options. `GameEngine` plays charge thresholds at 35/70/100%, the main pulse rifle shot at sequence 0, lighter layers at 1/2, `impact.wav` on ordinary hits, and `special.wav` once per real finisher. Fields sound only on create, key pulse, and collapse.

- [ ] **Step 6: Run visual dispatch and audio tests**

Run: `node --test tests/weapon-effects.test.mjs tests/audio-assets.test.mjs tests/core.test.mjs`

Expected: PASS with the manifest still reporting exactly 45 weapon cues and 24 shared cues.

- [ ] **Step 7: Commit rendering and audio layers**

```powershell
& 'C:\Program Files\Git\cmd\git.exe' add js/game/weapon-effect-renderer.js js/game/renderer.js js/game/audio-system.js js/game/game-engine.js tests/weapon-effects.test.mjs tests/audio-assets.test.mjs
& 'C:\Program Files\Git\cmd\git.exe' commit -m "feat: render and sonify distinct weapon signatures"
```

### Task 10: Generate the Static Proof Sheet and Run the Complete Acceptance Gate

**Files:**
- Create: `scripts/lib/png-surface.mjs`
- Create: `scripts/render-weapon-signatures.mjs`
- Create: `tests/weapon-signature-render.test.mjs`
- Create: `docs/assets/weapon-attack-signatures.png`
- Modify: `scripts/generate-visual-assets.mjs:1-4,160-264`
- Modify: `scripts/balance-audit.mjs`
- Modify: `package.json`
- Modify: `README.md`

- [ ] **Step 1: Write the failing deterministic-render test**

Create `tests/weapon-signature-render.test.mjs`:

```js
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
  assert.ok(cells.every((cell) => cell.bounds.x >= 0 && cell.bounds.y >= 0 && cell.bounds.right <= 240 && cell.bounds.bottom <= 180));
});
```

- [ ] **Step 2: Run the render test and verify RED**

Run: `node --test tests/weapon-signature-render.test.mjs`

Expected: FAIL because the renderer script does not exist.

- [ ] **Step 3: Extract the existing deterministic PNG utilities**

Move the current `surface`, `fillRect`, `drawLine`, `drawCircle`, `drawPixelBorder`, `blitNearest`, `setPixel`, `rgb`, `writePng`, `pngChunk`, and `crc32` implementations unchanged into `scripts/lib/png-surface.mjs`, export them, and import them from `generate-visual-assets.mjs`. Remove the now-unused `deflateSync` import from the generator; retain `writeFile` because `writeJson()` still uses it. Regenerate assets and compare hashes before and after extraction:

```powershell
Get-FileHash assets/sprites/player-weapons.png,assets/sprites/weapon-icons.png -Algorithm SHA256
npm run assets:visual
Get-FileHash assets/sprites/player-weapons.png,assets/sprites/weapon-icons.png -Algorithm SHA256
```

Expected: both SHA256 values are identical across the extraction.

- [ ] **Step 4: Build a 5-by-3, three-stage contact sheet**

`createWeaponSignatureSheet()` creates a 1200x540 RGBA surface: five columns by three rows, each 240x180 cell. Each cell contains a 56px anticipation panel, a 72px travel panel, and a 72px impact panel, rendered from the same profile ID/order and the exact silhouette/effect geometry table in Task 9 using the Node pixel-surface primitives. Labeling may use compact ASCII IDs below the art; the visual metrics exclude the label strip.

`getCellMetrics()` must calculate pixels differing from the shared `#071018` background (`inkPixels`), RGB palette size, tight ink bounds, and FNV-1a hash over each cell's RGBA bytes. The CLI path writes `docs/assets/weapon-attack-signatures.png`:

```js
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const output = resolve(ROOT, 'docs/assets/weapon-attack-signatures.png');
  await mkdir(dirname(output), { recursive: true });
  await writePng(output, createWeaponSignatureSheet());
  console.log(output);
}
```

- [ ] **Step 5: Add the script and signature-aware balance audit**

Add to `package.json`:

```json
"assets:signatures": "node scripts/render-weapon-signatures.mjs"
```

Extend `scripts/balance-audit.mjs` to evaluate both Lv.1 and Lv.5. For ordinary signatures use `expectedDamageScale / baselineDamageScale`; for Rune Codex calculate the level-specific pulse count because duration and tick rate grow:

```js
for (const weaponId of WEAPON_ORDER) {
  const profile = getWeaponEffectProfile(weaponId);
  for (const level of [1, 5]) {
    const stats = getWeaponStats(weaponId, level);
    if (profile.attackMode === 'charge') {
      const tap = estimateChargeDpsRatio(profile, profile.charge.minMs / profile.charge.maxMs, stats.cooldownMs);
      const full = estimateChargeDpsRatio(profile, 1, stats.cooldownMs);
      assert.ok(tap >= 0.78, `${weaponId} Lv.${level} tap ${tap}`);
      assert.ok(full <= 1.12, `${weaponId} Lv.${level} full ${full}`);
      continue;
    }
    const ratio = weaponId === 'rune_codex'
      ? (() => {
          const pulses = Math.ceil(stats.zoneDurationMs / stats.zoneTickMs);
          return (pulses * profile.baseDamageScale + profile.finisher.damageScale) / pulses;
        })()
      : profile.expectedDamageScale / profile.baselineDamageScale;
    assert.ok(ratio >= 0.92 && ratio <= 1.08, `${weaponId} Lv.${level} ratio ${ratio}`);
  }
}
```

Print these ratios in the existing JSON audit output. Scatter, Starfall, and Lotus builders split a fixed attack budget across their actual projectile count, so added level projectiles do not multiply the ratio. The accepted intervals are `[0.92, 1.08]` for non-charge signatures, tap `>= 0.78`, and full `<= 1.12`.

- [ ] **Step 6: Document controls and reproducible verification**

In `README.md`, state:

```markdown
- 雷相弓、逆秒重炮：按住空格或鼠标主键蓄力，松开发射，满蓄力 180ms 后自动释放。
- 其他武器：保持原有按住连射；脉冲步枪内部按三连发节奏释放。
- 静止蓄力只推进攻击蓄力时钟，不推进世界时间。

生成攻击签名验收图：
`npm run assets:signatures`

完整验证：
`npm test && npm run assets:verify && npm run balance`
```

- [ ] **Step 7: Generate and inspect the visual artifact without prohibited browser tools**

Run:

```powershell
npm run assets:signatures
```

Then inspect `D:\OneDrive - 上海蓝盟网络技术有限公司\projects\移动时间\docs\assets\weapon-attack-signatures.png` with `view_image`. Verify that every cell visibly contains three stages, no art crosses cell bounds, blade/gun/heavy/magic/summon families read differently, and enemy-warning red/orange is not used as a dominant player-effect fill.

- [ ] **Step 8: Run the complete automated acceptance gate**

Run:

```powershell
npm run assets:visual
npm run assets:verify
npm run assets:signatures
npm run balance
npm test
```

Expected: visual generation reports 75 player frames, 15 icons, and 15 reveals; asset verification passes all 69 WAV and runtime images; the balance audit reports no out-of-range signature; every Node test passes.

- [ ] **Step 9: Start or reuse the local server and verify HTTP health**

Use no Browser, Chrome, or Computer Use. If port 5174 is free:

```powershell
Start-Process -FilePath 'node' -ArgumentList 'server.mjs' -WorkingDirectory 'D:\OneDrive - 上海蓝盟网络技术有限公司\projects\移动时间' -Environment @{ PORT = '5174' } -WindowStyle Hidden
```

If 5174 is occupied, inspect its owning process and use the already-running project server when its command line points to this workspace. Verify:

```powershell
(Invoke-WebRequest -UseBasicParsing 'http://localhost:5174').StatusCode
```

Expected: `200`.

- [ ] **Step 10: Review the final diff and commit acceptance artifacts**

Confirm `运行游戏.txt` remains untracked and unstaged. Then commit only files from this task:

```powershell
& 'C:\Program Files\Git\cmd\git.exe' status --short
& 'C:\Program Files\Git\cmd\git.exe' diff --check
& 'C:\Program Files\Git\cmd\git.exe' add scripts/lib/png-surface.mjs scripts/render-weapon-signatures.mjs scripts/generate-visual-assets.mjs scripts/balance-audit.mjs tests/weapon-signature-render.test.mjs docs/assets/weapon-attack-signatures.png package.json README.md
& 'C:\Program Files\Git\cmd\git.exe' commit -m "test: add weapon signature visual acceptance gate"
```

## Final Manual Play Checklist

- [ ] Hide the HUD and fire one attack each from a blade, gun, cannon, spell, and summon weapon; identify the family from one cycle.
- [ ] Tap, half-charge, and full-charge Thunder Bow and Chrono Cannon; verify projectile count/size and sound thresholds are obviously different.
- [ ] Stand still while charging; verify enemies, enemy bullets, damage fields, and `worldTimeMs` do not advance.
- [ ] Trigger Rune Cross, Mirror Slash, Bite, Cross Pulse, Void Rift, Chrono Echo, Lotus Collapse, and Codex Collapse; verify each visual coincides with a real health change.
- [ ] Fill the screen with late-game enemies and player effects; verify red/orange telegraphs remain readable and no persistent field exceeds three instances.
- [ ] Let Prism Beam, spirits, and curses expire; verify their afterimages/return/mist are visible but do not cause unadvertised damage.
