# Hostile Attack Diversity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the shared generic enemy-shot experience with 44 authored, readable attack profiles covering all 33 minions, 11 bosses, and 55 campaign levels.

**Architecture:** Keep attack definitions immutable and data-driven in `hostile-attack-data.js`; execute them through one deterministic director in `hostile-attack-system.js`; and render their counter language through `hostile-projectile-renderer.js`. Existing AI keeps movement/support responsibilities, while motion, combat, audio, renderer, and `GameEngine` receive narrow adapters; every migrated source disables its legacy remote-fire path so attacks never double-fire.

**Tech Stack:** Vanilla JavaScript ES modules, Canvas 2D, Web Audio API fallback cues, Node.js test runner, Vite, Playwright Core mobile audit, deterministic PNG tooling already in the repository.

---

## Success Gates

1. `HOSTILE_ATTACK_PROFILES` contains exactly the 44 IDs in `ALL_HOSTILE_SOURCE_IDS`; every profile is deeply frozen, valid, and has a unique mechanic fingerprint that excludes its ID and display name.
2. The runtime supports all 12 approved primitives: aimed, spread, radial/gap radial, curve, return, split/delay, bounded homing, beam, zone/ordered detonation, charge, destructible attachment/mine/anchor, and moving wall.
3. Bright hollow attacks are parryable; solid heavy attacks, beams, and charges are dodge-only; violet fields and walls demand repositioning. Collision cores match the visible cores.
4. First-use telegraphs obey 550 ms dodge, 700 ms reposition, and 800 ms Boss-new-pattern minimums; repeated telegraphs never shrink below 75% of first-use duration; wall gaps are at least 64 px.
5. One cast can deal at most `source.damage` to the same player. Contact damage remains separate.
6. Normal encounters never reserve more than 16 threat points, Boss encounters never reserve more than 22, and at most one full-screen cast is active. Release is idempotent on hit, parry, expiry, source death, phase change, level reset, and invalid motion.
7. Every five-level chapter teaches three minion mechanics before its Boss combines them. All 55 deterministic simulations finish without NaN, more than 160 hostile entities, unbounded history, stale reservations, or legacy/new double-fire.
8. The 44-cell gallery is pairwise distinct and valid at 800×600, 390×844, and 844×390. Level 5, 25, 40, and 55 browser checks are recorded.
9. `npm test`, `npm run build`, `npm run assets:verify`, `npm run balance`, `npm run qa:mobile`, and `git diff --check` pass with fresh output.

## File Map

- Create `js/game/hostile-attack-data.js`: enums, immutable schema helpers, 44 authored profiles, validation, lookup, and uniqueness fingerprints.
- Create `js/game/hostile-attack-system.js`: deterministic state machine, target snapshots, action spawning, 12 primitive updates, cast damage allocation, threat reservations, and cleanup.
- Create `js/game/hostile-projectile-renderer.js`: telegraphs, projectiles, beams, zones, walls, edge indicators, and reduced-effects rendering.
- Create `tests/hostile-attack-data.test.mjs`: schema, timings, damage, threat, all-ID coverage, and fingerprint validation.
- Create `tests/hostile-attack-system.test.mjs`: director state, primitives, deterministic targeting, cleanup, phase transitions, and failure containment.
- Create `tests/hostile-attack-chapters.test.mjs`: exact identity and teaching-order contract for all 11 chapters.
- Create `tests/hostile-projectile-renderer.test.mjs`: counter-language colors/shapes, hitbox alignment, edge indicators, and high-cost-effect bounds.
- Create `tests/hostile-attack-campaign.test.mjs`: deterministic 55-level simulations and legacy-fire exclusion.
- Create `scripts/render-hostile-attack-gallery.mjs`: deterministic 44-cell desktop/mobile gallery generator.
- Create `scripts/hostile-attack-browser-audit.mjs`: Playwright audit for levels 5, 25, 40, and 55 with runtime/screenshot evidence.
- Create `tests/hostile-attack-gallery.test.mjs`: gallery dimensions, nonblank cells, and pairwise visual fingerprints.
- Create `docs/assets/hostile-attack-gallery.png`: committed desktop visual acceptance artifact.
- Create `docs/assets/hostile-attack-gallery-mobile-portrait.png`: committed 390×844 acceptance artifact.
- Create `docs/assets/hostile-attack-gallery-mobile-landscape.png`: committed 844×390 acceptance artifact.
- Modify `js/game/encounter-system.js:56-116,142-170`: attach stable `attackProfileId` and serializable attack state fields.
- Modify `js/game/enemy-ai-system.js:13-136,160-220,358-385`: retain movement/support but gate all migrated legacy shots and old Boss volleys.
- Modify `js/game/motion-system.js:4-47,156-176`: delegate hostile entities to the hostile motion updater and report every removal reason.
- Modify `js/game/combat-system.js:25-170,175-219,577-626`: report hostile source damage, apply counter contracts, persistent hit cadence, cast budgets, and removal callbacks.
- Modify `js/game/audio-system.js:30-170`: add throttled parry/dodge/reposition telegraph and release cues using existing procedural fallback audio.
- Modify `js/game/renderer.js:10-53,247-321`: delegate hostile telegraphs/entities and draw offscreen attack indicators.
- Modify `js/game/game-engine.js:69-120,445-493,1031-1051,1059-1094,1242-1275`: own/direct/reset the system and connect combat/audio callbacks without profile logic.
- Modify `tests/encounter.test.mjs`: stable attack profile IDs and reset-safe state.
- Modify `tests/enemy-ai.test.mjs`: migrated-vs-legacy gate and retained movement/support behavior.
- Modify `tests/motion.test.mjs`: hostile motion delegation and invalid-number cleanup.
- Modify `tests/combat-resource.test.mjs`: parryability, persistent cadence, shared cast budget, attachments, and defeat hooks.
- Modify `tests/audio-assets.test.mjs`: hostile cue routing and throttling.
- Modify `tests/renderer-performance.test.mjs`: hostile renderer delegation and reduced-effects limits.
- Modify `package.json`: add `assets:hostile-attacks`.
- Modify `README.md`: document the three counter languages and new verification command.
- Modify `docs/implementation-progress.md`: record chapter completion and fresh verification evidence.

## Locked Runtime Contract

All tasks use these exact property names. Do not introduce alternate aliases in later chapters.

```js
// One authored action. damageShare is the action's total cast share; maxHits splits
// that share, so a five-pulse zone with damageShare: 0.5 deals 0.1 * source.damage per pulse.
{
  atMs: 0,
  primitive: 'aimed',
  counterKind: 'parry',
  visualKind: 'leaf_blade',
  damageShare: 0.5,
  maxHits: 1,
  params: { speed: 300, lifeMs: 2400, size: 9, targetRule: 'snapshot' }
}

// Every spawned hostile entity uses the existing enemyProjectiles array.
{
  owner: 'enemy', hostileAttack: true, attackEntityId: 'hae-12', castId: 'cast-7',
  sourceId: 'enemy-4', profileId: 'vine_duelist', patternId: 'cross_cut', actionIndex: 0,
  primitive: 'spread', counterKind: 'parry', visualKind: 'leaf_blade',
  parryable: true, consumeOnHit: true, collides: true,
  damage: 6, remainingHits: 1, hitCooldownMs: 0, nextPlayerHitMs: 0,
  x: 0, y: 0, width: 9, height: 9, vx: 0, vy: 0, ageMs: 0, lifeMs: 2400,
  threatCost: 2, fullScreen: false, trail: [], collisionShapes: []
}
```

The director public API is fixed as follows:

```js
const director = new HostileAttackDirector({ logger, random: () => 0.5 });
director.update({ sources, projectiles, player, deltaMs, worldTimeMs, timeState, onCue });
director.recordSourceHit({ source, damage, absorbedByShield });
director.onSourceDefeated({ source, projectiles, sources });
director.onEntityRemoved(entity);
director.clear({ sources, projectiles, reason: 'level-reset' });
director.reconcile({ sources, projectiles });
director.setBossMode(Boolean(boss));
```

`source_death` casts are the only casts allowed to outlive their source. The director keeps them in a bounded `detachedCasts` map keyed by source ID; they still reserve the ordinary 16/22 budget, and `clear()` empties the map.

`source.attackState` contains only serializable bounded fields:

```js
{
  phase: 'cooldown', elapsedMs: 0, cooldownMs: 0, rotationIndex: 0, phaseIndex: 0,
  patternId: null, castId: null, reservationCost: 0, targetSnapshot: null,
  firedActionIndexes: [], firstUsePatternIds: [], history: [], historySampleMs: 0,
  liveTags: [], phaseTransitionMs: 0, disabledReason: null
}
```

`history` and `liveTags` are capped at 8 entries, `firedActionIndexes` is cleared after each cast, and `firstUsePatternIds` cannot exceed the profile's pattern count.

### Task 1: Lock the Immutable Profile Schema and Validation Rules

**Files:**
- Create: `tests/hostile-attack-data.test.mjs`
- Create: `js/game/hostile-attack-data.js`

- [ ] **Step 1: Write the failing schema and validator tests**

Create `tests/hostile-attack-data.test.mjs` with the following initial tests:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ATTACK_PRIMITIVE,
  COUNTER_KIND,
  HostileAttackProfileError,
  createHostileAttackRegistry,
  defineAction,
  defineAttackProfile,
  definePattern,
  getAttackFingerprint
} from '../js/game/hostile-attack-data.js';

function validProfile(id = 'fixture') {
  return defineAttackProfile({
    id,
    name: '测试攻击',
    boss: false,
    rotation: ['shot'],
    patterns: [definePattern({
      id: 'shot',
      telegraphMs: 550,
      recoverMs: 900,
      threatCost: 1,
      telegraph: { kind: 'line', color: '#7ffcff' },
      actions: [defineAction({
        primitive: ATTACK_PRIMITIVE.AIMED,
        counterKind: COUNTER_KIND.PARRY,
        visualKind: 'fixture_bolt',
        damageShare: 1,
        params: { speed: 300, lifeMs: 1800, size: 8, targetRule: 'snapshot' }
      })]
    })]
  });
}

test('profile helpers return deeply frozen definitions', () => {
  const profile = validProfile();
  assert.ok(Object.isFrozen(profile));
  assert.ok(Object.isFrozen(profile.patterns));
  assert.ok(Object.isFrozen(profile.patterns.shot.actions[0].params));
});

test('registry rejects unsafe timing, wall gaps, damage, threat, and duplicate fingerprints', () => {
  const base = validProfile('one');
  assert.throws(() => createHostileAttackRegistry([{ ...base, id: 'two' }, base]), HostileAttackProfileError);
  assert.throws(() => definePattern({
    id: 'bad', telegraphMs: 699, recoverMs: 100, threatCost: 4,
    telegraph: { kind: 'wall', color: '#b86cff', safeGap: 63 },
    actions: [defineAction({
      primitive: 'wall', counterKind: 'reposition', visualKind: 'bad_wall',
      damageShare: 1.01, params: { gapSize: 63, speed: 80, lifeMs: 2000 }
    })]
  }), HostileAttackProfileError);
});

test('fingerprints ignore identity fields but include timing, primitive, visual, counter, and phase order', () => {
  const first = validProfile('first');
  const second = validProfile('second');
  assert.equal(getAttackFingerprint(first), getAttackFingerprint(second));
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/hostile-attack-data.test.mjs`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `hostile-attack-data.js`.

- [ ] **Step 3: Add the schema helpers and validation implementation**

Create `js/game/hostile-attack-data.js` with these public constants and functions. Keep `PROFILE_DEFINITIONS` immediately above the final registry so chapter tasks append exact definitions there.

```js
export const ATTACK_PRIMITIVE = Object.freeze({
  AIMED: 'aimed', SPREAD: 'spread', RADIAL: 'radial', CURVE: 'curve', RETURN: 'return',
  SPLIT: 'split', HOMING: 'homing', BEAM: 'beam', ZONE: 'zone', CHARGE: 'charge',
  ATTACHMENT: 'attachment', WALL: 'wall'
});
export const COUNTER_KIND = Object.freeze({ PARRY: 'parry', DODGE: 'dodge', REPOSITION: 'reposition' });
export const THREAT_LIMITS = Object.freeze({ normal: 16, boss: 22 });
export const THREAT_COSTS = Object.freeze({ light: 1, heavy: 2, field: 3, fullScreen: 4 });
export const ALL_HOSTILE_SOURCE_IDS = Object.freeze([
  'thorn_hound', 'vine_duelist', 'spore_chanter', 'rhythm_gatekeeper',
  'bark_colossus', 'rebirth_pod', 'sap_caretaker', 'forest_guardian',
  'sunline_acolyte', 'heliostat_wisp', 'flare_bloom', 'solar_sniper_array',
  'cinder_debtor', 'furnace_guard', 'heat_auditor', 'helion',
  'anchor_skater', 'echo_lancer', 'mooring_warden', 'seventh_anchor',
  'memory_fry', 'recall_scribe', 'archive_maw', 'mnemosyne',
  'northstar_raider', 'southstar_dancer', 'binary_shard', 'fallen_star_twins',
  'fault_ram', 'gate_bastion', 'lattice_marksman', 'atlas_gatekeeper',
  'slag_runner', 'entropy_bladder', 'furnace_mender', 'vulcan_executor',
  'protocol_warden', 'protocol_seer', 'protocol_rewriter', 'null_vanguard',
  'null_knight', 'zero_cantor', 'whiteout_mimic', 'null_regent'
]);

const PRIMITIVES = new Set(Object.values(ATTACK_PRIMITIVE));
const COUNTERS = new Set(Object.values(COUNTER_KIND));

export class HostileAttackProfileError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HostileAttackProfileError';
  }
}

export function defineAction(input) {
  const action = {
    atMs: input.atMs ?? 0,
    primitive: input.primitive,
    counterKind: input.counterKind,
    visualKind: input.visualKind,
    damageShare: input.damageShare,
    maxHits: input.maxHits ?? 1,
    params: { ...(input.params ?? {}) }
  };
  if (!PRIMITIVES.has(action.primitive)) throw new HostileAttackProfileError(`Unknown primitive: ${action.primitive}`);
  if (!COUNTERS.has(action.counterKind)) throw new HostileAttackProfileError(`Unknown counter: ${action.counterKind}`);
  if (!Number.isFinite(action.atMs) || action.atMs < 0) throw new HostileAttackProfileError('Action atMs must be finite and non-negative');
  if (!Number.isFinite(action.damageShare) || action.damageShare < 0 || action.damageShare > 1) throw new HostileAttackProfileError('Action damageShare must be between 0 and 1');
  if (!Number.isInteger(action.maxHits) || action.maxHits < 1 || action.maxHits > 12) throw new HostileAttackProfileError('Action maxHits must be an integer from 1 to 12');
  return deepFreeze(action);
}

export function definePattern(input) {
  const pattern = {
    id: input.id,
    telegraphMs: input.telegraphMs,
    repeatTelegraphScale: input.repeatTelegraphScale ?? 0.75,
    recoverMs: input.recoverMs,
    threatCost: input.threatCost,
    fullScreen: input.fullScreen ?? false,
    trigger: deepFreeze({ type: 'cooldown', ...(input.trigger ?? {}) }),
    telegraph: deepFreeze({ ...(input.telegraph ?? {}) }),
    actions: Object.freeze([...(input.actions ?? [])])
  };
  const minimum = pattern.actions.some((action) => action.counterKind === COUNTER_KIND.REPOSITION) ? 700 : 550;
  if (!pattern.id) throw new HostileAttackProfileError('Pattern id is required');
  if (!Number.isFinite(pattern.telegraphMs) || pattern.telegraphMs < minimum) throw new HostileAttackProfileError(`Pattern ${pattern.id} telegraph must be at least ${minimum}ms`);
  if (pattern.repeatTelegraphScale < 0.75 || pattern.repeatTelegraphScale > 1) throw new HostileAttackProfileError('repeatTelegraphScale must stay between 0.75 and 1');
  if (!Number.isFinite(pattern.recoverMs) || pattern.recoverMs < 0) throw new HostileAttackProfileError('recoverMs must be finite and non-negative');
  if (!Number.isInteger(pattern.threatCost) || pattern.threatCost < 1 || pattern.threatCost > 4) throw new HostileAttackProfileError('threatCost must be an integer from 1 to 4');
  if (pattern.actions.reduce((sum, action) => sum + action.damageShare, 0) > 1.000001) throw new HostileAttackProfileError(`Pattern ${pattern.id} exceeds its cast damage budget`);
  if (pattern.actions.some((action) => action.primitive === ATTACK_PRIMITIVE.WALL && action.params.gapSize < 64)) throw new HostileAttackProfileError('Wall gaps must be at least 64px');
  return deepFreeze(pattern);
}

export function getPatternTelegraphMs(pattern, firstUse) {
  if (firstUse) return pattern.telegraphMs;
  const minimum = pattern.actions.some((action) => action.counterKind === COUNTER_KIND.REPOSITION) ? 700 : 550;
  return Math.max(minimum, pattern.telegraphMs * pattern.repeatTelegraphScale);
}

export function defineAttackProfile(input) {
  const patterns = Object.fromEntries((input.patterns ?? []).map((pattern) => [pattern.id, pattern]));
  const profile = {
    id: input.id,
    name: input.name,
    boss: Boolean(input.boss),
    initialCooldownMs: input.initialCooldownMs ?? 600,
    rotation: Object.freeze([...(input.rotation ?? [])]),
    phases: Object.freeze([...(input.phases ?? [])].map((phase) => deepFreeze({ ...phase, rotation: [...phase.rotation] }))),
    patterns: deepFreeze(patterns)
  };
  if (!profile.id || !profile.name) throw new HostileAttackProfileError('Profile id and name are required');
  if (profile.boss && Object.values(patterns).some((pattern) => pattern.telegraphMs < 800)) throw new HostileAttackProfileError(`Boss profile ${profile.id} needs 800ms first-use telegraphs`);
  for (const patternId of [...profile.rotation, ...profile.phases.flatMap((phase) => phase.rotation)]) {
    if (!patterns[patternId]) throw new HostileAttackProfileError(`Profile ${profile.id} references missing pattern ${patternId}`);
  }
  return deepFreeze(profile);
}

export function getAttackFingerprint(profile) {
  return JSON.stringify({
    rotation: profile.rotation,
    phases: profile.phases,
    patterns: Object.values(profile.patterns).map((pattern) => ({
      telegraphMs: pattern.telegraphMs,
      recoverMs: pattern.recoverMs,
      threatCost: pattern.threatCost,
      fullScreen: pattern.fullScreen,
      trigger: pattern.trigger,
      telegraph: pattern.telegraph,
      actions: pattern.actions
    }))
  });
}

export function createHostileAttackRegistry(definitions, options = {}) {
  const ids = new Set();
  const fingerprints = new Set();
  for (const profile of definitions) {
    if (ids.has(profile.id)) throw new HostileAttackProfileError(`Duplicate profile id: ${profile.id}`);
    const fingerprint = getAttackFingerprint(profile);
    if (fingerprints.has(fingerprint)) throw new HostileAttackProfileError(`Duplicate attack fingerprint: ${profile.id}`);
    ids.add(profile.id);
    fingerprints.add(fingerprint);
  }
  if (options.requireAll) {
    const missing = ALL_HOSTILE_SOURCE_IDS.filter((id) => !ids.has(id));
    const extra = [...ids].filter((id) => !ALL_HOSTILE_SOURCE_IDS.includes(id));
    if (missing.length || extra.length) throw new HostileAttackProfileError(`Profile coverage mismatch: missing=${missing.join(',')} extra=${extra.join(',')}`);
  }
  return deepFreeze(Object.fromEntries(definitions.map((profile) => [profile.id, profile])));
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

const PROFILE_DEFINITIONS = [];

export const HOSTILE_ATTACK_PROFILES = createHostileAttackRegistry(PROFILE_DEFINITIONS);

export function getHostileAttackProfile(sourceOrId) {
  const id = typeof sourceOrId === 'string'
    ? sourceOrId
    : sourceOrId?.attackProfileId ?? sourceOrId?.visualId ?? sourceOrId?.type ?? sourceOrId?.archetype;
  return HOSTILE_ATTACK_PROFILES[id] ?? null;
}
```

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `node --test tests/hostile-attack-data.test.mjs`

Expected: PASS (3 tests).

- [ ] **Step 5: Commit the profile contract**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-data.test.mjs
git commit -m "feat: define hostile attack profile contract"
```

### Task 2: Implement Idempotent Threat Reservations

**Files:**
- Create: `tests/hostile-attack-system.test.mjs`
- Create: `js/game/hostile-attack-system.js`

- [ ] **Step 1: Write failing normal/Boss/full-screen/idempotency tests**

Create `tests/hostile-attack-system.test.mjs` with:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { HostileThreatBudget } from '../js/game/hostile-attack-system.js';

test('threat budget enforces normal and boss limits plus one full-screen cast', () => {
  const budget = new HostileThreatBudget();
  assert.equal(budget.reserve({ castId: 'a', cost: 4, fullScreen: true }), true);
  assert.equal(budget.reserve({ castId: 'b', cost: 4, fullScreen: true }), false);
  assert.equal(budget.reserve({ castId: 'heavy', cost: 2 }), false);
  for (let index = 0; index < 12; index += 1) assert.equal(budget.reserve({ castId: `light-${index}`, cost: 1 }), true);
  assert.equal(budget.reserve({ castId: 'overflow', cost: 1 }), false);
  budget.setBossMode(true);
  for (let index = 12; index < 18; index += 1) assert.equal(budget.reserve({ castId: `light-${index}`, cost: 1 }), true);
  assert.equal(budget.reserved, 22);
});

test('a full-screen cast waits for existing heavy casts to finish', () => {
  const budget = new HostileThreatBudget();
  assert.equal(budget.reserve({ castId: 'heavy', cost: 2 }), true);
  assert.equal(budget.reserve({ castId: 'wall', cost: 4, fullScreen: true }), false);
  budget.release('heavy');
  assert.equal(budget.reserve({ castId: 'wall', cost: 4, fullScreen: true }), true);
});

test('reservation release is idempotent and reset clears every token', () => {
  const budget = new HostileThreatBudget();
  budget.reserve({ castId: 'cast', cost: 3 });
  assert.equal(budget.release('cast'), true);
  assert.equal(budget.release('cast'), false);
  assert.equal(budget.reserved, 0);
  budget.reserve({ castId: 'next', cost: 4, fullScreen: true });
  budget.reset();
  assert.equal(budget.reserved, 0);
  assert.equal(budget.fullScreenCastId, null);
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/hostile-attack-system.test.mjs`

Expected: FAIL because `HostileThreatBudget` is not exported.

- [ ] **Step 3: Add the minimal threat budget implementation**

Create `js/game/hostile-attack-system.js` with:

```js
import { ATTACK_PRIMITIVE, COUNTER_KIND, THREAT_LIMITS, getHostileAttackProfile, getPatternTelegraphMs } from './hostile-attack-data.js';
import { clamp, normalize, rectsIntersect } from '../core/math.js';

export class HostileThreatBudget {
  constructor() {
    this.limit = THREAT_LIMITS.normal;
    this.reservations = new Map();
    this.reserved = 0;
    this.fullScreenCastId = null;
  }

  setBossMode(active) {
    this.limit = active ? THREAT_LIMITS.boss : THREAT_LIMITS.normal;
  }

  reserve({ castId, cost, fullScreen = false }) {
    if (!castId || this.reservations.has(castId)) return false;
    if (fullScreen && this.fullScreenCastId) return false;
    if (this.fullScreenCastId && cost > 1) return false;
    if (fullScreen && [...this.reservations.values()].some((reservation) => reservation.cost > 1)) return false;
    if (this.reserved + cost > this.limit) return false;
    this.reservations.set(castId, Object.freeze({ cost, fullScreen }));
    this.reserved += cost;
    if (fullScreen) this.fullScreenCastId = castId;
    return true;
  }

  release(castId) {
    const reservation = this.reservations.get(castId);
    if (!reservation) return false;
    this.reservations.delete(castId);
    this.reserved = Math.max(0, this.reserved - reservation.cost);
    if (this.fullScreenCastId === castId) this.fullScreenCastId = null;
    return true;
  }

  reset() {
    this.reservations.clear();
    this.reserved = 0;
    this.fullScreenCastId = null;
  }
}
```

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `node --test tests/hostile-attack-system.test.mjs`

Expected: PASS (3 tests).

- [ ] **Step 5: Commit the threat budget**

```bash
git add js/game/hostile-attack-system.js tests/hostile-attack-system.test.mjs
git commit -m "feat: enforce hostile threat reservations"
```

### Task 3: Implement the Deterministic Attack Director and Failure Containment

**Files:**
- Modify: `tests/hostile-attack-system.test.mjs`
- Modify: `js/game/hostile-attack-system.js`

- [ ] **Step 1: Add failing state-machine, target-snapshot, phase, and invalid-profile tests**

Append tests that construct a one-pattern fixture, advance 549 ms/1 ms, and assert `cooldown → telegraph → release → recover`; assert the target remains the original center after the player moves; assert a Boss health ratio below 0.66 selects its second phase rotation; and assert an unknown profile sets `source.attackState.disabledReason === 'missing-profile'` while `logger.warn` is called only once.

```js
import { HostileAttackDirector } from '../js/game/hostile-attack-system.js';
import { defineAction, defineAttackProfile, definePattern } from '../js/game/hostile-attack-data.js';

test('director snapshots targets, releases on schedule, and recovers deterministically', () => {
  const fixture = makeFixtureProfile();
  const director = new HostileAttackDirector({ random: () => 0, profileLookup: () => fixture });
  const source = makeSource('fixture');
  const player = { x: 100, y: 200, width: 20, height: 20 };
  const projectiles = [];
  director.update({ sources: [source], projectiles, player, deltaMs: 600, worldTimeMs: 600, timeState: {} });
  assert.equal(source.attackState.phase, 'telegraph');
  const snapshot = { ...source.attackState.targetSnapshot };
  player.x = 500;
  director.update({ sources: [source], projectiles, player, deltaMs: 549, worldTimeMs: 1149, timeState: {} });
  assert.equal(projectiles.length, 0);
  director.update({ sources: [source], projectiles, player, deltaMs: 1, worldTimeMs: 1150, timeState: {} });
  assert.equal(projectiles.length, 1);
  assert.deepEqual(projectiles[0].targetSnapshot, snapshot);
  assert.equal(source.attackState.phase, 'recover');
});

test('boss health phases select the declared rotation without adding a new pattern', () => {
  const fixture = defineAttackProfile({
    ...makeFixtureProfile(),
    id: 'fixture_boss',
    boss: true,
    rotation: ['first'],
    phases: [
      { minHealthRatio: 0.67, rotation: ['first'] },
      { minHealthRatio: 0.34, rotation: ['second'] },
      { minHealthRatio: 0, rotation: ['third'] }
    ],
    patterns: ['first', 'second', 'third'].map((id, index) => definePattern({
      id, telegraphMs: 800 + index * 40, recoverMs: 600, threatCost: 1,
      telegraph: { kind: 'line', color: '#7ffcff' },
      actions: [defineAction({ primitive: 'aimed', counterKind: 'parry', visualKind: `fixture_${id}`, damageShare: 1, params: { speed: 200, lifeMs: 1000, size: 8, targetRule: 'snapshot' } })]
    }))
  });
  const source = makeSource('fixture_boss', { health: 60, maxHealth: 100 });
  const director = new HostileAttackDirector({ profileLookup: () => fixture });
  director.update({ sources: [source], projectiles: [], player: makePlayer(), deltaMs: 600, worldTimeMs: 600, timeState: {} });
  assert.equal(source.attackState.patternId, 'second');
});

test('invalid source profiles disable only that source and log once', () => {
  const warnings = [];
  const director = new HostileAttackDirector({ logger: { warn: (message) => warnings.push(message) } });
  const source = makeSource('missing');
  const frame = { sources: [source], projectiles: [], player: makePlayer(), deltaMs: 1000, worldTimeMs: 1000, timeState: {} };
  director.update(frame);
  director.update(frame);
  assert.equal(source.attackState.disabledReason, 'missing-profile');
  assert.equal(warnings.length, 1);
});

test('malformed runtime profiles are contained without a generic fallback shot', () => {
  const warnings = [];
  const director = new HostileAttackDirector({
    profileLookup: () => ({ id: 'broken', initialCooldownMs: 0, phases: [], rotation: ['absent'], patterns: {} }),
    logger: { warn: (message) => warnings.push(message) }
  });
  const source = makeSource('broken');
  const projectiles = [];
  director.update({ sources: [source], projectiles, player: makePlayer(), deltaMs: 1000, worldTimeMs: 1000, timeState: {} });
  assert.equal(source.attackState.disabledReason, 'invalid-profile');
  assert.deepEqual(projectiles, []);
  assert.equal(warnings.length, 1);
});
```

In the same test file, define exact bounded fixtures instead of depending on encounter randomness:

```js
function makePlayer() { return { x: 100, y: 200, width: 20, height: 20 }; }
function makeSource(attackProfileId, overrides = {}) {
  return { id: `source-${attackProfileId}`, attackProfileId, x: 700, y: 260, width: 40, height: 40, damage: 20, health: 100, maxHealth: 100, ...overrides };
}
function makeFixtureProfile() {
  return defineAttackProfile({
    id: 'fixture', name: '测试直射', boss: false, initialCooldownMs: 600, rotation: ['shot'],
    patterns: [definePattern({
      id: 'shot', telegraphMs: 550, recoverMs: 700, threatCost: 1,
      telegraph: { kind: 'line', color: '#7ffcff' },
      actions: [defineAction({ primitive: 'aimed', counterKind: 'parry', visualKind: 'fixture_bolt', damageShare: 1, params: { speed: 300, lifeMs: 1800, size: 8, targetRule: 'snapshot' } })]
    })]
  });
}
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run: `node --test tests/hostile-attack-system.test.mjs`

Expected: FAIL because `HostileAttackDirector` does not exist.

- [ ] **Step 3: Implement the director with injectable registry lookup**

Add `profileLookup` to the constructor so unit fixtures do not mutate the production registry, then implement the exact public methods from the Locked Runtime Contract. Use monotonic integer IDs (`cast-1`, `hae-1`) rather than `Math.random()`. The state transition core is:

```js
export class HostileAttackDirector {
  constructor(options = {}) {
    this.logger = options.logger ?? console;
    this.random = options.random ?? Math.random;
    this.profileLookup = options.profileLookup ?? getHostileAttackProfile;
    this.budget = new HostileThreatBudget();
    this.nextCastId = 1;
    this.nextEntityId = 1;
    this.loggedProfileErrors = new Set();
    this.detachedCasts = new Map();
    this.majorAttackPauseMs = 0;
    this.tagEvents = new Set();
  }

  setBossMode(active) { this.budget.setBossMode(active); }

  update(frame) {
    this.majorAttackPauseMs = Math.max(0, this.majorAttackPauseMs - frame.deltaMs);
    for (const source of frame.sources) this.safeUpdateSource(source, frame);
    for (const detached of this.detachedCasts.values()) this.safeUpdateSource(detached, frame);
    this.reconcile(frame);
  }

  safeUpdateSource(source, frame) {
    try {
      this.updateSource(source, frame);
    } catch (error) {
      source.attackState ??= createAttackState();
      if (source.attackState.castId) this.budget.release(source.attackState.castId);
      source.attackState.castId = null;
      source.attackState.disabledReason = 'invalid-profile';
      source.attackTelegraphs = [];
      const key = source.attackProfileId ?? source.id;
      if (!this.loggedProfileErrors.has(key)) {
        this.loggedProfileErrors.add(key);
        this.logger.warn?.(`Hostile attack disabled: invalid profile ${key}: ${error.message}`);
      }
      for (const entity of frame.projectiles) if (entity.hostileAttack && entity.sourceId === source.id) { entity.expired = true; entity.collides = false; }
    }
  }

  updateSource(source, frame) {
    source.attackCadenceMs = Math.max(0, (source.attackCadenceMs ?? 0) - frame.deltaMs);
    if (source.attackCadenceMs === 0) source.attackCadenceScale = 1;
    const profile = this.profileLookup(source);
    if (!profile) {
      source.attackState ??= createAttackState();
      source.attackState.disabledReason = 'missing-profile';
      if (!this.loggedProfileErrors.has(source.attackProfileId)) {
        this.loggedProfileErrors.add(source.attackProfileId);
        this.logger.warn?.(`Hostile attack disabled: missing profile ${source.attackProfileId}`);
      }
      return;
    }
    const isNewState = !source.attackState;
    const state = source.attackState ??= createAttackState(profile.initialCooldownMs + (source.attackInitialDelayMs ?? 0));
    sampleHistory(state, frame.player, frame.deltaMs);
    const nextPhaseIndex = selectPhaseIndex(profile, source);
    if (isNewState) state.phaseIndex = nextPhaseIndex;
    if (profile.boss && nextPhaseIndex > state.phaseIndex) {
      if (state.castId) this.budget.release(state.castId);
      for (const entity of frame.projectiles) {
        if (entity.hostileAttack && entity.sourceId === source.id && (entity.fullScreen || entity.threatCost >= 3)) {
          this.budget.release(entity.castId);
          entity.collides = false;
          entity.fadeMs = Math.min(entity.fadeMs ?? 200, 200);
          entity.expiredReason = 'boss-phase-transition';
        }
      }
      state.phaseIndex = nextPhaseIndex;
      state.phase = 'cooldown';
      state.phaseTransitionMs = 700;
      this.majorAttackPauseMs = Math.max(this.majorAttackPauseMs, 700);
      state.cooldownMs = 700;
      state.castId = null;
      state.rotationIndex = 0;
      source.attackTelegraphs = [];
      return;
    }
    if (state.phaseTransitionMs > 0) {
      state.phaseTransitionMs = Math.max(0, state.phaseTransitionMs - frame.deltaMs);
      return;
    }
    const pattern = selectPattern(profile, source, state);
    if (state.phase === 'cooldown') {
      state.cooldownMs -= frame.deltaMs;
      if (state.cooldownMs > 0 || !triggerReady(pattern.trigger, source, frame.timeState, state)) return;
      if (this.majorAttackPauseMs > 0 && pattern.threatCost > 1) return;
      const castId = `cast-${this.nextCastId++}`;
      if (!this.budget.reserve({ castId, cost: pattern.threatCost, fullScreen: pattern.fullScreen })) return;
      state.phase = 'telegraph';
      state.elapsedMs = 0;
      state.patternId = pattern.id;
      state.castId = castId;
      state.reservationCost = pattern.threatCost;
      state.targetSnapshot = getCenter(frame.player);
      state.firedActionIndexes = [];
      source.attackTelegraphs = buildTelegraphs(source, state.targetSnapshot, pattern);
      frame.onCue?.({ stage: 'telegraph', counterKind: primaryCounter(pattern), profileId: profile.id });
      return;
    }
    state.elapsedMs += frame.deltaMs;
    if (state.phase === 'telegraph') {
      const firstUse = !state.firstUsePatternIds.includes(pattern.id);
      const duration = getPatternTelegraphMs(pattern, firstUse);
      if (pattern.actions.some((action) => action.params.trackUntilRelease)) {
        const currentAgeMs = source.attackTelegraphs[0]?.ageMs ?? 0;
        state.targetSnapshot = getCenter(frame.player);
        source.attackTelegraphs = buildTelegraphs(source, state.targetSnapshot, pattern);
        for (const telegraph of source.attackTelegraphs) telegraph.ageMs = Math.min(currentAgeMs, telegraph.chargeMs);
      }
      advanceAttackTelegraphs(source.attackTelegraphs, frame.deltaMs);
      if (state.elapsedMs < duration) return;
      if (firstUse) state.firstUsePatternIds.push(pattern.id);
      state.phase = 'release';
      state.elapsedMs = 0;
      source.attackTelegraphs = [];
      frame.onCue?.({ stage: 'release', counterKind: primaryCounter(pattern), profileId: profile.id });
    }
    if (state.phase === 'release') {
      for (let index = 0; index < pattern.actions.length; index += 1) {
        const action = pattern.actions[index];
        if (state.firedActionIndexes.includes(index)) continue;
        const tagEventKey = action.params.requiresTagEvent
          ? `${state.castId}:${action.params.requiresAliveTag}:${action.params.requiresTagEvent}`
          : null;
        const tagEventReady = tagEventKey ? this.tagEvents.has(tagEventKey) : false;
        if (state.elapsedMs < action.atMs && !tagEventReady) continue;
        if (tagEventKey && !tagEventReady) { state.firedActionIndexes.push(index); continue; }
        const entities = spawnHostileActionEntities({ director: this, source, profile, pattern, action, actionIndex: index, state, frame });
        if (entities === null) break;
        frame.projectiles.push(...entities);
        state.firedActionIndexes.push(index);
        if (tagEventKey) this.tagEvents.delete(tagEventKey);
      }
      if (state.firedActionIndexes.length < pattern.actions.length) return;
      state.phase = 'recover';
      state.elapsedMs = 0;
    } else if (state.phase === 'recover' && state.elapsedMs >= pattern.recoverMs) {
      finishCast(source, state, profile, pattern);
    }
  }

  recordSourceHit({ source, damage, absorbedByShield = false }) {
    source.attackSignals ??= { lastDamage: 0, shieldAbsorbed: 0 };
    source.attackSignals.lastDamage = Math.max(0, damage);
    if (absorbedByShield) source.attackSignals.shieldAbsorbed += Math.max(0, damage);
  }

  onSourceDefeated({ source, projectiles = [], sources = [] }) {
    let handled = false;
    for (const entity of projectiles) {
      if (entity.hostileAttack && entity.attachmentKind === 'spore' && entity.hostId === source.id && !entity.removed) {
        this.tagEvents.add(`${entity.castId}:${entity.tag}:host_lost`);
        for (const ally of sources) {
          if (ally === source || ally.health <= 0) continue;
          if (Math.hypot(getCenter(ally).x - getCenter(source).x, getCenter(ally).y - getCenter(source).y) <= 150) {
            ally.health = Math.min(ally.maxHealth, ally.health + entity.sourceDamage * 0.15);
          }
        }
        handled = true;
      }
      if (entity.hostileAttack && entity.sourceId === source.id) {
        this.budget.release(entity.castId);
        entity.expired = true;
        entity.collides = false;
      }
    }
    if (source.attackState?.castId) this.budget.release(source.attackState.castId);
    const profile = this.profileLookup(source);
    if (!profile || !Object.values(profile.patterns).some((entry) => entry.trigger.type === 'source_death')) return handled;
    const detached = {
      ...source,
      attackSignals: { ...(source.attackSignals ?? {}), defeated: true },
      attackState: createAttackState(0),
      attackTelegraphs: [],
      detached: true
    };
    this.detachedCasts.set(source.id, detached);
    return true;
  }

  onEntityRemoved(entity) {
    if (entity?.hostileAttack) entity.removed = true;
  }

  clear({ sources, projectiles, reason }) {
    for (const source of sources) {
      if (source.attackState?.castId) this.budget.release(source.attackState.castId);
      source.attackState = createAttackState();
      source.attackState.disabledReason = reason === 'invalid-profile' ? reason : null;
      source.attackTelegraphs = [];
    }
    projectiles.splice(0, projectiles.length, ...projectiles.filter((entity) => !entity.hostileAttack));
    this.detachedCasts.clear();
    this.majorAttackPauseMs = 0;
    this.tagEvents.clear();
    this.budget.reset();
  }

  reconcile({ sources, projectiles }) {
    const live = new Set(projectiles.filter((entity) => entity.hostileAttack && !entity.removed).map((entity) => entity.castId));
    for (const source of [...sources, ...this.detachedCasts.values()]) if (source.attackState?.castId) live.add(source.attackState.castId);
    for (const castId of [...this.budget.reservations.keys()]) if (!live.has(castId)) this.budget.release(castId);
    for (const key of this.tagEvents) if (!live.has(key.slice(0, key.indexOf(':')))) this.tagEvents.delete(key);
    for (const [sourceId, source] of this.detachedCasts) {
      const castId = source.attackState?.castId;
      const hasEntity = castId && projectiles.some((entity) => entity.hostileAttack && entity.castId === castId && !entity.removed);
      if (source.attackState?.phase === 'cooldown' && !hasEntity) this.detachedCasts.delete(sourceId);
    }
  }
}
```

Implement the state/phase helpers exactly as follows; Task 9 expands `triggerReady` beyond `cooldown` and adds the remaining authored selectors.

```js
function createAttackState(initialCooldownMs = 0) {
  return {
    phase: 'cooldown', elapsedMs: 0, cooldownMs: initialCooldownMs,
    rotationIndex: 0, phaseIndex: 0, patternId: null, castId: null,
    reservationCost: 0, targetSnapshot: null, firedActionIndexes: [],
    firstUsePatternIds: [], history: [], historySampleMs: 0, liveTags: [],
    phaseTransitionMs: 0, disabledReason: null
  };
}

function getCenter(entity) {
  return { x: entity.x + (entity.width ?? 0) / 2, y: entity.y + (entity.height ?? 0) / 2 };
}

function selectPhaseIndex(profile, source) {
  if (!profile.phases.length) return 0;
  const ratio = source.health / Math.max(1, source.maxHealth);
  const index = profile.phases.findIndex((phase) => ratio >= phase.minHealthRatio);
  return index === -1 ? profile.phases.length - 1 : index;
}

function selectPattern(profile, source, state) {
  const rotation = profile.phases.length
    ? profile.phases[selectPhaseIndex(profile, source)].rotation
    : profile.rotation;
  return profile.patterns[rotation[state.rotationIndex % rotation.length]];
}

function sampleHistory(state, player, deltaMs) {
  state.historySampleMs -= deltaMs;
  if (state.historySampleMs > 0) return;
  state.history.push(getCenter(player));
  state.history = state.history.slice(-8);
  state.historySampleMs = 250;
}

function finishCast(source, state, profile, pattern) {
  state.rotationIndex += 1;
  state.phase = 'cooldown';
  state.elapsedMs = 0;
  state.cooldownMs = profile.initialCooldownMs * clamp(source.attackCadenceScale ?? 1, 0.72, 1);
  state.patternId = null;
  state.castId = null;
  state.reservationCost = 0;
  state.targetSnapshot = null;
  state.firedActionIndexes = [];
  state.liveTags = [];
  if (pattern.trigger.type === 'source_death' && source.attackSignals) source.attackSignals.defeated = false;
  if (pattern.trigger.type === 'hurt' && source.attackSignals) source.attackSignals.lastDamage = 0;
  if (pattern.trigger.type === 'shield_absorb' && source.attackSignals) source.attackSignals.shieldAbsorbed = 0;
  source.attackTelegraphs = [];
}

function primaryCounter(pattern) {
  return pattern.actions[0]?.counterKind ?? 'dodge';
}

function advanceAttackTelegraphs(telegraphs = [], deltaMs) {
  for (const telegraph of telegraphs) telegraph.ageMs = Math.min(telegraph.chargeMs, telegraph.ageMs + deltaMs);
}

function buildTelegraphs(source, target, pattern) {
  const origin = getCenter(source);
  const firstAction = pattern.actions[0];
  const params = firstAction.params;
  const common = {
    kind: pattern.telegraph.kind,
    counterKind: primaryCounter(pattern),
    color: pattern.telegraph.color,
    ageMs: 0,
    chargeMs: pattern.telegraphMs,
    width: params.width ?? params.size ?? 3,
    x1: origin.x,
    y1: origin.y,
    x2: target.x,
    y2: target.y
  };
  if (common.kind === 'circle') return [{ ...common, x: target.x, y: target.y, radius: params.radius ?? 48 }];
  if (common.kind === 'cone') {
    const angle = Math.atan2(target.y - origin.y, target.x - origin.x);
    const spread = params.spread ?? Math.PI / 3;
    return [{ ...common,
      leftX: origin.x + Math.cos(angle - spread / 2) * 900,
      leftY: origin.y + Math.sin(angle - spread / 2) * 900,
      rightX: origin.x + Math.cos(angle + spread / 2) * 900,
      rightY: origin.y + Math.sin(angle + spread / 2) * 900
    }];
  }
  if (common.kind === 'wall') {
    const gapSize = pattern.telegraph.safeGap ?? params.gapSize;
    if (['left', 'right'].includes(params.direction)) {
      const gapCenter = params.gapCenter ?? target.y;
      return [{ ...common, x1: target.x, y1: 0, x2: target.x, y2: 600,
        gapStartX: target.x, gapStartY: gapCenter - gapSize / 2,
        gapEndX: target.x, gapEndY: gapCenter + gapSize / 2, safeGap: gapSize }];
    }
    const gapCenter = params.gapCenter ?? target.x;
    return [{ ...common, x1: 0, y1: target.y, x2: 800, y2: target.y,
      gapStartX: gapCenter - gapSize / 2, gapStartY: target.y,
      gapEndX: gapCenter + gapSize / 2, gapEndY: target.y, safeGap: gapSize }];
  }
  if (common.kind === 'path') return [{ ...common, points: [origin, target] }];
  if (common.kind === 'lane') return [{ ...common, x1: 0, x2: 800, y1: target.y, y2: target.y }];
  return [common];
}
```

- [ ] **Step 4: Run focused tests and verify GREEN**

Run: `node --test tests/hostile-attack-system.test.mjs`

Expected: PASS for budget, deterministic state, snapshot, phase, and error-containment tests.

- [ ] **Step 5: Commit the director**

```bash
git add js/game/hostile-attack-system.js tests/hostile-attack-system.test.mjs
git commit -m "feat: add deterministic hostile attack director"
```

### Task 4: Add the Seven Projectile/Trajectory Primitives

**Files:**
- Modify: `tests/hostile-attack-system.test.mjs`
- Modify: `tests/motion.test.mjs`
- Modify: `js/game/hostile-attack-system.js`
- Modify: `js/game/motion-system.js:4-47,156-176`

- [ ] **Step 1: Add one failing deterministic test per projectile primitive**

Add a table-driven test with exact cases and assertions:

```js
const projectileCases = [
  ['aimed', { speed: 300, lifeMs: 2000, size: 8 }, 1],
  ['spread', { count: 5, spread: Math.PI / 2, speed: 260, lifeMs: 2200, size: 8 }, 5],
  ['radial', { count: 8, gapRadians: 0.8, speed: 230, lifeMs: 2400, size: 8 }, 7],
  ['curve', { speed: 240, angularVelocity: 1.4, lifeMs: 2400, size: 9 }, 1],
  ['return', { speed: 280, returnAfterMs: 500, returnSpeed: 340, lifeMs: 1800, size: 10 }, 1],
  ['split', { speed: 180, splitAfterMs: 450, childCount: 4, childSpeed: 260, lifeMs: 2200, size: 12 }, 1],
  ['homing', { speed: 170, turnRate: 2.2, homingMs: 900, lifeMs: 2400, size: 11 }, 1]
];

import { spawnHostileActionEntities, updateHostileAttackEntity } from '../js/game/hostile-attack-system.js';

function spawnFixtureAction({ primitive, params }) {
  const profile = makeFixtureProfile();
  const source = makeSource('fixture');
  const director = new HostileAttackDirector({ profileLookup: () => profile, random: () => 0 });
  const counterKind = ['zone', 'wall', 'attachment'].includes(primitive) ? 'reposition' : primitive === 'beam' || primitive === 'charge' ? 'dodge' : 'parry';
  const action = defineAction({ primitive, counterKind, visualKind: `fixture_${primitive}`, damageShare: 1, params: { targetRule: 'snapshot', ...params } });
  return spawnHostileActionEntities({
    director,
    source,
    profile,
    pattern: { id: 'fixture_pattern', threatCost: 1, fullScreen: primitive === 'wall' },
    action,
    actionIndex: 0,
    state: { castId: 'fixture-cast', targetSnapshot: { x: 110, y: 210 }, liveTags: [] },
    frame: { player: makePlayer(), sources: [source], projectiles: [], worldTimeMs: 0, timeState: {} }
  });
}

test('seven projectile primitives spawn exact bounded geometry', () => {
  for (const [primitive, params, expectedCount] of projectileCases) {
    const entities = spawnFixtureAction({ primitive, params });
    assert.equal(entities.length, expectedCount, primitive);
    assert.ok(entities.every((entity) => Number.isFinite(entity.vx) && Number.isFinite(entity.vy)));
    assert.ok(entities.every((entity) => entity.trail.length === 0));
  }
});

test('curve, return, split, and homing updates are deterministic and bounded', () => {
  const curve = spawnFixtureAction({ primitive: 'curve', params: projectileCases[3][1] })[0];
  updateHostileAttackEntity(curve, 500, makePlayer(), []);
  assert.ok(Math.abs(curve.vy) > 0);
  const returning = spawnFixtureAction({ primitive: 'return', params: projectileCases[4][1] })[0];
  updateHostileAttackEntity(returning, 500, makePlayer(), []);
  assert.equal(returning.motionPhase, 'return');
  const splitting = spawnFixtureAction({ primitive: 'split', params: projectileCases[5][1] })[0];
  const children = updateHostileAttackEntity(splitting, 450, makePlayer(), []);
  assert.equal(children.length, 4);
  const homing = spawnFixtureAction({ primitive: 'homing', params: projectileCases[6][1] })[0];
  updateHostileAttackEntity(homing, 2000, makePlayer(), []);
  assert.equal(homing.homingMs, 0);
  assert.ok(homing.trail.length <= 12);
});
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `node --test tests/hostile-attack-system.test.mjs tests/motion.test.mjs`

Expected: FAIL because primitive spawning/updating exports are absent.

- [ ] **Step 3: Implement exact geometry and motion dispatch**

Export `spawnHostileActionEntities` and `updateHostileAttackEntity`. Name the seven focused spawn helpers `spawnAimedEntities`, `spawnSpreadEntities`, `spawnRadialEntities`, `spawnCurveEntities`, `spawnReturnEntities`, `spawnSplitEntities`, and `spawnHomingEntities` so Task 9 can dispatch without source-ID branches. Build the action's geometry first, then allocate `actionBudget = source.damage * action.damageShare` across every possible hit slot: `entity.damage = actionBudget / (plannedEntityCount * action.maxHits)`. `plannedEntityCount` is the actual spread/radial count and is `1 + childCount` for split so parent plus children can never duplicate the action budget. Store `damagePerHit` on split parents and copy it to children; parrying/consuming the parent simply forfeits the remaining child budget. Assign `parryable = action.counterKind === 'parry'`, cap trails at 12, and copy only finite scalar params. Implement spreads symmetrically around the target angle; radial gap mode omits the index nearest the target angle; curve rotates velocity by `angularVelocity * deltaSeconds`; return retargets the source snapshot once; split emits children once and marks the parent expired; homing clamps angular change to `turnRate * deltaSeconds` and stops after `homingMs`.

Before spawning an action, estimate its bounded multiplicity and wait without marking the action fired if it would exceed the hard entity cap:

```js
export const MAX_HOSTILE_ATTACK_ENTITIES = 160;
const planned = estimateActionEntityCount(action, state);
const activeCount = frame.projectiles.reduce((count, entity) => count + Number(entity.hostileAttack && !entity.removed), 0);
if (activeCount + planned > MAX_HOSTILE_ATTACK_ENTITIES) return null;

function estimateActionEntityCount(action, state) {
  const params = action.params;
  const targetCount = params.targetRule === 'history_three_stops' ? Math.max(1, Math.min(3, state.history.length)) : 1;
  const originCount = params.originRule === 'charge_trail' ? 8 : params.originRule === 'charge_turns' ? 3 : 1;
  if (action.primitive === 'spread') return Math.max(1, params.count) * targetCount * originCount;
  if (action.primitive === 'radial') return Math.max(1, params.count - Number((params.gapRadians ?? 0) > 0)) * originCount;
  if (action.primitive === 'split') return 1 + Math.max(0, params.childCount ?? 0);
  if (action.primitive === 'beam') return Math.max(1, params.lineCount ?? Number(params.cross) * 2) * originCount;
  if (action.primitive === 'wall') return Math.max(1, params.wallCount ?? 1) * originCount;
  if (action.primitive === 'attachment' && params.spawnAtEachHistoryPoint) return targetCount * originCount;
  return targetCount * originCount * (params.mirroredPair ? 2 : 1);
}

function allocateActionDamage(entities, actionBudget, maxHits, futureChildCount) {
  const plannedEntityCount = Math.max(1, entities.length + futureChildCount);
  const damagePerHit = actionBudget / (plannedEntityCount * maxHits);
  for (const entity of entities) {
    entity.damage = damagePerHit;
    entity.damagePerHit = damagePerHit;
    entity.remainingHits = maxHits;
    entity.plannedEntityCount = plannedEntityCount;
  }
}
```

Use these exact base/spawn/update functions; Task 9 replaces only the primitive `switch` with the closed handler map and adds authored target/modifier routing.

```js
export function spawnHostileActionEntities(input) {
  const { director, source, profile, pattern, action, actionIndex, state, frame } = input;
  const planned = estimateActionEntityCount(action, state);
  const activeCount = frame.projectiles.reduce((count, entity) => count + Number(entity.hostileAttack && !entity.removed), 0);
  if (activeCount + planned > MAX_HOSTILE_ATTACK_ENTITIES) return null;
  const context = { director, source, profile, pattern, actionIndex, state, frame };
  const target = state.targetSnapshot;
  let entities;
  if (action.primitive === 'aimed') entities = spawnAimedEntities({ action, targets: [target], context });
  else if (action.primitive === 'spread') entities = spawnSpreadEntities({ action, targets: [target], context });
  else if (action.primitive === 'radial') entities = spawnRadialEntities({ action, targets: [target], context });
  else if (action.primitive === 'curve') entities = spawnCurveEntities({ action, targets: [target], context });
  else if (action.primitive === 'return') entities = spawnReturnEntities({ action, targets: [target], context });
  else if (action.primitive === 'split') entities = spawnSplitEntities({ action, targets: [target], context });
  else if (action.primitive === 'homing') entities = spawnHomingEntities({ action, targets: [target], context });
  else entities = [];
  allocateActionDamage(entities, source.damage * action.damageShare, action.maxHits, action.params.childCount ?? 0);
  return entities;
}

function createBaseEntity(context, action, overrides = {}) {
  const origin = getCenter(context.source);
  const size = action.params.size ?? action.params.width ?? 10;
  return {
    owner: 'enemy', hostileAttack: true, attackEntityId: `hae-${context.director.nextEntityId++}`,
    castId: context.state.castId, sourceId: context.source.id, profileId: context.profile.id,
    patternId: context.pattern.id, actionIndex: context.actionIndex, primitive: action.primitive,
    counterKind: action.counterKind, visualKind: action.visualKind,
    parryable: action.counterKind === 'parry', consumeOnHit: true, collides: true,
    damage: 0, damagePerHit: 0, remainingHits: action.maxHits, hitCooldownMs: 0, nextPlayerHitMs: 0,
    x: origin.x - size / 2, y: origin.y - size / 2, width: size, height: size,
    vx: 0, vy: 0, ageMs: 0, lifeMs: action.params.lifeMs ?? action.params.activeMs ?? 2400,
    threatCost: context.pattern.threatCost, fullScreen: context.pattern.fullScreen,
    sourceSnapshot: origin, targetSnapshot: { ...context.state.targetSnapshot },
    params: action.params, trail: [], collisionShapes: [], removed: false,
    ...overrides
  };
}

function aimedAngle(source, target) { return Math.atan2(target.y - source.y, target.x - source.x); }
function normalizeAngle(value) { let angle = value; while (angle > Math.PI) angle -= Math.PI * 2; while (angle < -Math.PI) angle += Math.PI * 2; return angle; }
function withVelocity(entity, angle, speed) { entity.vx = Math.cos(angle) * speed; entity.vy = Math.sin(angle) * speed; entity.angle = angle; return entity; }
function spawnAimedEntities({ action, targets, context }) {
  return targets.map((target) => withVelocity(createBaseEntity(context, action), aimedAngle(getCenter(context.source), target), action.params.speed));
}
function spawnSpreadEntities({ action, targets, context }) {
  const count = Math.max(1, action.params.count);
  return targets.flatMap((target) => {
    const base = aimedAngle(getCenter(context.source), target);
    return Array.from({ length: count }, (_, index) => withVelocity(createBaseEntity(context, action), base + (index - (count - 1) / 2) * action.params.spread / Math.max(1, count - 1), action.params.speed));
  });
}
function spawnRadialEntities({ action, targets, context }) {
  const count = Math.max(1, action.params.count);
  const targetAngle = normalizeAngle(aimedAngle(getCenter(context.source), targets[0]) + Math.PI * 2) % (Math.PI * 2);
  const gapIndex = (action.params.gapRadians ?? 0) > 0 ? Math.round(targetAngle / (Math.PI * 2) * count) % count : -1;
  return Array.from({ length: count }, (_, index) => index).filter((index) => index !== gapIndex)
    .map((index) => withVelocity(createBaseEntity(context, action), index / count * Math.PI * 2, action.params.speed));
}
function spawnCurveEntities(args) { return spawnAimedEntities(args).map((entity) => Object.assign(entity, { angularVelocity: args.action.params.angularVelocity })); }
function spawnReturnEntities(args) { return spawnAimedEntities(args).map((entity) => Object.assign(entity, { returnAfterMs: args.action.params.returnAfterMs, returnSpeed: args.action.params.returnSpeed, motionPhase: 'outbound' })); }
function spawnSplitEntities(args) { return spawnAimedEntities(args).map((entity) => Object.assign(entity, { splitAfterMs: args.action.params.splitAfterMs, childCount: args.action.params.childCount, childSpeed: args.action.params.childSpeed, splitDone: false })); }
function spawnHomingEntities(args) { return spawnAimedEntities(args).map((entity) => Object.assign(entity, { turnRate: args.action.params.turnRate, homingMs: args.action.params.homingMs })); }

export function updateHostileAttackEntity(entity, deltaMs, player) {
  if (Number.isFinite(entity.fadeMs)) {
    entity.fadeMs = Math.max(0, entity.fadeMs - deltaMs); entity.collides = false;
    if (entity.fadeMs === 0) { entity.expired = true; entity.expiredReason ??= 'boss-phase-transition'; }
    return [];
  }
  const deltaSeconds = deltaMs / 1000;
  entity.ageMs += deltaMs;
  entity.lifeMs -= deltaMs;
  if (entity.primitive === 'curve') rotateVelocity(entity, entity.angularVelocity * deltaSeconds);
  if (entity.primitive === 'return' && entity.motionPhase === 'outbound' && entity.ageMs >= entity.returnAfterMs) {
    entity.motionPhase = 'return';
    const angle = aimedAngle(getCenter(entity), entity.sourceSnapshot);
    withVelocity(entity, angle, entity.returnSpeed);
  }
  if (entity.primitive === 'homing' && entity.homingMs > 0) {
    entity.homingMs = Math.max(0, entity.homingMs - deltaMs);
    turnToward(entity, getCenter(player), entity.turnRate * deltaSeconds);
  }
  const children = entity.primitive === 'split' && !entity.splitDone && entity.ageMs >= entity.splitAfterMs
    ? splitChildren(entity)
    : [];
  if (children.length) { entity.splitDone = true; entity.expired = true; entity.expiredReason = 'split'; }
  if (!entity.expired) { entity.x += entity.vx * deltaSeconds; entity.y += entity.vy * deltaSeconds; }
  entity.trailSampleMs = (entity.trailSampleMs ?? 0) - deltaMs;
  if (entity.trailSampleMs <= 0) { entity.trail.push(getCenter(entity)); entity.trail = entity.trail.slice(-12); entity.trailSampleMs = 80; }
  if (!isFiniteHostileEntity(entity)) { entity.expired = true; entity.expiredReason = 'invalid-motion'; entity.collides = false; }
  return children;
}

function rotateVelocity(entity, radians) {
  const cosine = Math.cos(radians); const sine = Math.sin(radians); const vx = entity.vx; const vy = entity.vy;
  entity.vx = vx * cosine - vy * sine; entity.vy = vx * sine + vy * cosine;
}
function turnToward(entity, target, maxRadians) {
  const current = Math.atan2(entity.vy, entity.vx); const desired = aimedAngle(getCenter(entity), target);
  const change = clamp(normalizeAngle(desired - current), -maxRadians, maxRadians);
  const speed = Math.hypot(entity.vx, entity.vy); withVelocity(entity, current + change, speed);
}
function splitChildren(entity) {
  return Array.from({ length: entity.childCount }, (_, index) => {
    const angle = index / entity.childCount * Math.PI * 2;
    return withVelocity({ ...entity, attackEntityId: `${entity.attackEntityId}-child-${index}`, primitive: 'aimed', ageMs: 0, lifeMs: Math.max(800, entity.lifeMs), trail: [], splitDone: true, expired: false, removed: false }, angle, entity.childSpeed);
  });
}
export function isFiniteHostileEntity(entity) {
  return [entity.x, entity.y, entity.vx ?? 0, entity.vy ?? 0, entity.lifeMs, entity.ageMs].every(Number.isFinite);
}
```

Add this narrow delegation at the start of `updateProjectiles`:

```js
const spawned = [];
for (let index = projectiles.length - 1; index >= 0; index -= 1) {
  const projectile = projectiles[index];
  if (projectile.hostileAttack) {
    const children = updateHostileAttackEntity(projectile, deltaMs, player, options.targets ?? [], { timeState: options.timeState ?? {}, projectiles });
    spawned.push(...children);
    if (!isFiniteHostileEntity(projectile) || projectile.expired || projectile.lifeMs <= 0) {
      projectiles.splice(index, 1);
      options.onExpire?.(projectile, projectile.expiredReason ?? 'expired');
    }
    continue;
  }
  // Existing projectile update body remains byte-for-byte below this branch.
}
projectiles.push(...spawned);
```

The hostile branch must update position exactly once; do not let it fall through to the existing generic movement block.

At the start of `updateHostileAttackEntity`, handle the phase fade without movement/collision:

```js
if (Number.isFinite(entity.fadeMs)) {
  entity.fadeMs = Math.max(0, entity.fadeMs - deltaMs);
  entity.collides = false;
  if (entity.fadeMs === 0) { entity.expired = true; entity.expiredReason ??= 'boss-phase-transition'; }
  return [];
}
```

- [ ] **Step 4: Run focused tests and verify GREEN**

Run: `node --test tests/hostile-attack-system.test.mjs tests/motion.test.mjs`

Expected: PASS with all seven primitive cases and existing motion tests.

- [ ] **Step 5: Commit projectile primitives**

```bash
git add js/game/hostile-attack-system.js js/game/motion-system.js tests/hostile-attack-system.test.mjs tests/motion.test.mjs
git commit -m "feat: add hostile projectile motion primitives"
```

### Task 5: Add Beam, Zone, Charge, Attachment, and Moving-Wall Primitives

**Files:**
- Modify: `tests/hostile-attack-system.test.mjs`
- Modify: `js/game/hostile-attack-system.js`

- [ ] **Step 1: Write failing lifecycle tests for all five spatial primitives**

Add tests asserting: a beam has a fixed line hitbox for exactly `activeMs`; an ordered zone exposes only its current pulse; a charge follows its frozen path and leaves an optional tagged trail; a destructible attachment tracks a host ID and suppresses actions requiring that tag after destruction; and a wall moves with a 64 px or larger gap while exposing `fullScreen: true`.

```js
const spatialCases = [
  ['beam', { length: 900, width: 18, activeMs: 420, targetRule: 'snapshot' }],
  ['zone', { shape: 'circle', radius: 52, activeMs: 1200, pulseMs: 300, order: 2 }],
  ['charge', { speed: 420, durationMs: 520, width: 28, targetRule: 'snapshot', trailEveryMs: 160 }],
  ['attachment', { attachmentKind: 'mine', health: 20, armMs: 500, activeMs: 2600, radius: 44, tag: 'mine-a' }],
  ['wall', { direction: 'left', speed: 95, thickness: 28, gapSize: 72, activeMs: 5200 }]
];

test('five spatial primitives expose bounded collision contracts', () => {
  for (const [primitive, params] of spatialCases) {
    const entity = spawnFixtureAction({ primitive, params })[0];
    assert.equal(entity.primitive, primitive);
    assert.ok(Number.isFinite(entity.lifeMs));
    if (primitive === 'wall') assert.ok(entity.gapSize >= 64 && entity.fullScreen);
    if (primitive === 'attachment') assert.equal(entity.remainingHealth, 20);
  }
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/hostile-attack-system.test.mjs`

Expected: FAIL on the first unsupported spatial primitive.

- [ ] **Step 3: Implement the five spatial entity contracts**

Extend `spawnHostileActionEntities` and `updateHostileAttackEntity` with these exact behaviors. Name the five focused spawn helpers `spawnBeamEntities`, `spawnZoneEntities`, `spawnChargeEntities`, `spawnAttachmentEntities`, and `spawnWallEntities`:

```js
const SPATIAL_INITIALIZERS = {
  beam: (entity, params, source, target) => Object.assign(entity, {
    x1: getCenter(source).x, y1: getCenter(source).y, x2: target.x, y2: target.y,
    beamWidth: params.width, activeMs: params.activeMs, lifeMs: params.activeMs,
    consumeOnHit: false, hitCooldownMs: params.activeMs,
    collisionShapes: [{ type: 'line', x1: getCenter(source).x, y1: getCenter(source).y, x2: target.x, y2: target.y, width: params.width }]
  }),
  zone: (entity, params, _source, target) => Object.assign(entity, {
    x: target.x - params.radius, y: target.y - params.radius,
    width: params.radius * 2, height: params.radius * 2, zoneShape: params.shape,
    radius: params.radius, pulseMs: params.pulseMs, nextPulseMs: params.pulseMs,
    order: params.order ?? 0, activeMs: params.activeMs, lifeMs: params.activeMs,
    consumeOnHit: false, collides: false, pulseActiveMs: 0, hitCooldownMs: params.pulseMs,
    collisionShapes: [{ type: params.shape === 'ring' ? 'ring' : 'circle', x: target.x, y: target.y, radius: params.radius, innerRadius: params.shape === 'ring' ? Math.max(0, params.radius - 18) : 0 }]
  }),
  charge: (entity, params, source, target) => initializeCharge(entity, params, source, target),
  attachment: (entity, params) => Object.assign(entity, {
    attachmentKind: params.attachmentKind, remainingHealth: params.health ?? 0,
    armMs: params.armMs ?? 0, hostId: params.hostId ?? null, tag: params.tag ?? null,
    radius: params.radius ?? 0, lifeMs: params.activeMs, consumeOnHit: false, collides: false
  }),
  wall: (entity, params) => Object.assign(entity, {
    direction: params.direction, speed: params.speed, thickness: params.thickness,
    gapSize: params.gapSize, gapCenter: params.gapCenter ?? 300,
    lifeMs: params.activeMs, fullScreen: true, consumeOnHit: false,
    hitCooldownMs: 620, collisionShapes: []
  })
};

function spawnBeamEntities({ action, targets, context }) {
  if (action.params.lineCount) {
    const laneTotal = action.params.lineCount + 1;
    const safeLane = clamp(action.params.safeLane ?? Math.floor(laneTotal / 2), 0, laneTotal - 1);
    return Array.from({ length: laneTotal }, (_, index) => index)
      .filter((index) => index !== safeLane)
      .map((index) => {
        const entity = createBaseEntity(context, action);
        const laneY = (index + 1) * 600 / (laneTotal + 1);
        SPATIAL_INITIALIZERS.beam(entity, action.params, context.source, { x: 800, y: laneY });
        entity.x1 = 0; entity.y1 = laneY; entity.x2 = 800; entity.y2 = laneY;
        entity.targetPoint = { x: 800, y: laneY };
        return entity;
      });
  }
  return targets.flatMap((target) => {
    const count = action.params.cross ? 2 : 1;
    return Array.from({ length: count }, (_, index) => {
      const entity = createBaseEntity(context, action);
      const endpoint = rotatePointAround(target, getCenter(context.source), action.params.cross ? index * Math.PI / 2 : 0);
      SPATIAL_INITIALIZERS.beam(entity, action.params, context.source, endpoint);
      entity.targetPoint = endpoint;
      entity.targetEntityId = context.frame.sources?.find((candidate) => candidate !== context.source && pointsMatch(getCenter(candidate), target))?.id ?? null;
      return entity;
    });
  });
}
function spawnZoneEntities({ action, targets, context }) {
  return targets.map((target, index) => {
    const entity = createBaseEntity(context, action);
    SPATIAL_INITIALIZERS.zone(entity, action.params, context.source, target);
    if (action.params.orderFromHistory) entity.nextPulseMs += index * action.params.pulseMs;
    entity.beat = action.params.beat ?? null;
    return entity;
  });
}
function spawnChargeEntities({ action, targets, context }) {
  return targets.map((target) => { const entity = createBaseEntity(context, action); SPATIAL_INITIALIZERS.charge(entity, action.params, context.source, target); return entity; });
}
function spawnAttachmentEntities({ action, targets, context }) {
  return targets.map((target) => {
    const radius = action.params.radius ?? 12;
    const entity = createBaseEntity(context, action, { x: target.x - radius, y: target.y - radius, width: radius * 2, height: radius * 2 });
    SPATIAL_INITIALIZERS.attachment(entity, action.params);
    const host = context.frame.sources?.find((candidate) => candidate !== context.source && pointsMatch(getCenter(candidate), target));
    entity.hostId = host?.id ?? null;
    return entity;
  });
}
function spawnWallEntities({ action, targets, context }) {
  const count = Math.max(1, action.params.wallCount ?? 1);
  return Array.from({ length: count }, (_, index) => {
    const entity = createBaseEntity(context, action);
    SPATIAL_INITIALIZERS.wall(entity, action.params);
    const relatedWalls = context.frame.projectiles.filter((candidate) => candidate.hostileAttack && candidate.sourceId === context.source.id && candidate.primitive === 'wall' && !candidate.removed);
    const priorGap = relatedWalls.at(-1)?.gapCenter;
    const authoredGap = action.params.gapCenter ?? (['left', 'right'].includes(entity.direction) ? targets[0].y : targets[0].x);
    const axisLength = ['left', 'right'].includes(entity.direction) ? 600 : 800;
    entity.gapCenter = action.params.invertPreviousGap && Number.isFinite(priorGap) ? axisLength - priorGap : authoredGap;
    entity.x = entity.direction === 'left' ? 820 + index * 70 : entity.direction === 'right' ? -entity.thickness - index * 70 : 0;
    entity.y = entity.direction === 'down' ? -entity.thickness - index * 70 : entity.direction === 'up' ? 620 + index * 70 : 0;
    if (action.params.attachedToSource) {
      const sourcePoint = getCenter(context.source);
      if (['left', 'right'].includes(entity.direction)) { entity.x = sourcePoint.x; entity.gapCenter = sourcePoint.y; }
      else { entity.y = sourcePoint.y; entity.gapCenter = sourcePoint.x; }
    }
    refreshSpatialCollisionShapes(entity);
    return entity;
  });
}
function initializeCharge(entity, params, source, target) {
  const angle = aimedAngle(getCenter(source), target);
  const origin = getCenter(source);
  entity.width = params.width; entity.height = params.width;
  entity.x = origin.x - params.width / 2; entity.y = origin.y - params.width / 2;
  entity.lifeMs = params.durationMs; entity.consumeOnHit = false; entity.hitCooldownMs = params.durationMs;
  entity.movesSource = true;
  withVelocity(entity, angle, params.speed);
  return entity;
}
function rotatePointAround(point, origin, radians) {
  const dx = point.x - origin.x; const dy = point.y - origin.y; const cosine = Math.cos(radians); const sine = Math.sin(radians);
  return { x: origin.x + dx * cosine - dy * sine, y: origin.y + dx * sine + dy * cosine };
}
function pointsMatch(first, second) { return Math.abs(first.x - second.x) < 0.5 && Math.abs(first.y - second.y) < 0.5; }

// Add these branches before the final `else entities = []` in spawnHostileActionEntities:
else if (action.primitive === 'beam') entities = spawnBeamEntities({ action, targets: [target], context });
else if (action.primitive === 'zone') entities = spawnZoneEntities({ action, targets: [target], context });
else if (action.primitive === 'charge') entities = spawnChargeEntities({ action, targets: [target], context });
else if (action.primitive === 'attachment') entities = spawnAttachmentEntities({ action, targets: [target], context });
else if (action.primitive === 'wall') entities = spawnWallEntities({ action, targets: [target], context });

function refreshSpatialCollisionShapes(entity) {
  if (entity.primitive === 'beam') {
    entity.collisionShapes = [{ type: 'line', x1: entity.x1, y1: entity.y1, x2: entity.x2, y2: entity.y2, width: entity.beamWidth }];
    return;
  }
  if (entity.primitive === 'wall') {
    const gapStart = entity.gapCenter - entity.gapSize / 2;
    const gapEnd = entity.gapCenter + entity.gapSize / 2;
    entity.collisionShapes = ['left', 'right'].includes(entity.direction)
      ? [
          { type: 'rect', x: entity.x, y: 0, width: entity.thickness, height: Math.max(0, gapStart) },
          { type: 'rect', x: entity.x, y: gapEnd, width: entity.thickness, height: Math.max(0, 600 - gapEnd) }
        ]
      : [
          { type: 'rect', x: 0, y: entity.y, width: Math.max(0, gapStart), height: entity.thickness },
          { type: 'rect', x: gapEnd, y: entity.y, width: Math.max(0, 800 - gapEnd), height: entity.thickness }
        ];
    return;
  }
  if (entity.primitive !== 'zone') return;
  const params = entity.params;
  const center = { x: entity.x + entity.width / 2, y: entity.y + entity.height / 2 };
  const progress = clamp(entity.ageMs / Math.max(1, params.activeMs), 0, 1);
  const radius = params.endRadius === undefined ? params.radius + (params.radiusStep ?? 0) * (entity.zonePulseCount ?? 0) : params.radius + (params.endRadius - params.radius) * progress;
  if (params.shape === 'line') entity.collisionShapes = [{ type: 'line', x1: entity.sourceSnapshot.x, y1: entity.sourceSnapshot.y, x2: center.x, y2: center.y, width: params.radius * 2 }];
  else if (params.shape === 'ring' || params.shape === 'shrinking_ring') entity.collisionShapes = [{ type: 'ring', x: center.x, y: center.y, radius, innerRadius: Math.max(0, radius - 18) }];
  else if (params.shape === 'petals') entity.collisionShapes = Array.from({ length: Math.min(8, params.petals) }, (_, index) => { const angle = index / params.petals * Math.PI * 2; return { type: 'circle', x: center.x + Math.cos(angle) * radius * 0.65, y: center.y + Math.sin(angle) * radius * 0.65, radius: radius * 0.28 }; });
  else if (params.shape === 'half_field') entity.collisionShapes = [{ type: 'rect', x: 0, y: center.y < 300 ? 0 : 300, width: 800, height: 300 }];
  else if (params.shape === 'lane_complement') entity.collisionShapes = [{ type: 'rect', x: 0, y: 0, width: 800, height: Math.max(0, center.y - params.safeGap / 2) }, { type: 'rect', x: 0, y: center.y + params.safeGap / 2, width: 800, height: Math.max(0, 600 - center.y - params.safeGap / 2) }];
  else if (params.shape === 'sector_complement') entity.collisionShapes = [{ type: 'sector-complement', x: center.x, y: center.y, radius, safeAngle: entity.safeAngle, safeRadians: params.safeGap / Math.max(1, radius) }];
  else entity.collisionShapes = [{ type: 'circle', x: center.x, y: center.y, radius }];
  entity.collisionShapes = entity.collisionShapes.slice(0, 8);
}

function updateSpatialEntity(entity, deltaMs, sources, player, runtime) {
  const deltaSeconds = deltaMs / 1000;
  if (entity.primitive === 'wall') {
    if (entity.direction === 'left') entity.x -= entity.speed * deltaSeconds;
    else if (entity.direction === 'right') entity.x += entity.speed * deltaSeconds;
    else if (entity.direction === 'down') entity.y += entity.speed * deltaSeconds;
    else entity.y -= entity.speed * deltaSeconds;
  } else if (entity.primitive === 'charge') {
    entity.x += entity.vx * deltaSeconds; entity.y += entity.vy * deltaSeconds;
    const source = sources.find((candidate) => candidate.id === entity.sourceId);
    if (source && entity.movesSource) { source.x = entity.x; source.y = entity.y; }
  } else if (entity.primitive === 'zone') {
    entity.nextPulseMs -= deltaMs;
    entity.pulseActiveMs = Math.max(0, (entity.pulseActiveMs ?? 0) - deltaMs);
    if (entity.nextPulseMs <= 0) {
      entity.zonePulseCount = (entity.zonePulseCount ?? 0) + 1;
      entity.pulseActiveMs = Math.min(120, entity.pulseMs);
      entity.nextPulseMs += entity.pulseMs;
    }
    entity.collides = entity.pulseActiveMs > 0 && !entity.damageExhausted;
  }
  if (entity.primitive === 'charge' && (entity.params.trailEveryMs ?? 0) > 0) {
    entity.trailSampleMs = (entity.trailSampleMs ?? 0) - deltaMs;
    if (entity.trailSampleMs <= 0) { entity.trail.push(getCenter(entity)); entity.trail = entity.trail.slice(-12); entity.trailSampleMs = entity.params.trailEveryMs; }
  }
  refreshSpatialCollisionShapes(entity);
  if (!isFiniteHostileEntity(entity)) { entity.expired = true; entity.expiredReason = 'invalid-motion'; entity.collides = false; }
  return [];
}

// Change the public signature to `updateHostileAttackEntity(entity, deltaMs, player, targets = [], runtime = {})`,
// then add this immediately after age/life updates:
if (['beam', 'zone', 'charge', 'attachment', 'wall'].includes(entity.primitive)) {
  return updateSpatialEntity(entity, deltaMs, targets, player, runtime);
}
```

Call `refreshSpatialCollisionShapes(entity)` after every beam/zone/wall movement. It produces at most 8 bounded per-frame `line/circle/ring/rect` descriptors; a wall becomes two rectangles on either side of its exact `gapCenter/gapSize`. Store spawned tags in `source.attackState.liveTags`; before firing an action with `params.requiresAliveTag`, verify the tagged attachment is still present and not marked removed. Cap live tags at 8 and clear them in `finishCast`; `onEntityRemoved` only marks the entity so the next live check fails immediately. For tether/spore/broadcast attachments, resolve `hostId` from the nearest valid ally once at spawn; never rescan or allocate a sorted list in the frame loop.

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `node --test tests/hostile-attack-system.test.mjs`

Expected: PASS for all 12 primitive contracts and lifecycle bounds.

- [ ] **Step 5: Commit spatial primitives**

```bash
git add js/game/hostile-attack-system.js tests/hostile-attack-system.test.mjs
git commit -m "feat: add hostile spatial attack primitives"
```

### Task 6: Enforce Counter Language and Per-Cast Damage in Combat

**Files:**
- Modify: `tests/combat-resource.test.mjs`
- Modify: `js/game/combat-system.js:25-170,175-219,577-626`
- Modify: `js/game/hostile-attack-system.js`

- [ ] **Step 1: Write failing combat tests**

Add exact tests for: parry removes `counterKind: 'parry'` and calls `onHostileRemoved`; dodge/reposition entities survive parry; a five-hit zone with `damageShare: 0.5` cannot exceed half `source.damage`; `consumeOnHit: false` obeys `nextPlayerHitMs`; and destructible attachments take player-projectile damage before enemies.

```js
test('hostile counter contracts and shared cast damage are enforced', () => {
  const parryable = makeHostile({ counterKind: 'parry', parryable: true, damage: 4 });
  const heavy = makeHostile({ counterKind: 'dodge', parryable: false, damage: 10 });
  const removed = [];
  resolveProjectileParries({ playerProjectiles: [makeBlade()], enemyProjectiles: [parryable, heavy], onHostileRemoved: (entity) => removed.push(entity.castId) });
  assert.deepEqual(removed, [parryable.castId]);
  assert.equal(heavy.removed, undefined);

  const zone = makeHostile({ primitive: 'zone', consumeOnHit: false, damage: 2, remainingHits: 5, hitCooldownMs: 100, nextPlayerHitMs: 0 });
  const player = makeDamageablePlayer();
  const enemyProjectiles = [zone];
  for (let nowMs = 0; nowMs <= 400; nowMs += 100) {
    player.invulnerableMs = 0;
    resolveIncomingDamage({ player, progression: {}, enemies: [], boss: null, enemyProjectiles, movementDistance: 0, nowMs });
  }
  assert.equal(player.startingHealth - player.health, 10);
});

function makeHostile(overrides = {}) {
  return {
    owner: 'enemy', hostileAttack: true, attackEntityId: 'hae-test', castId: 'cast-test',
    sourceId: 'source-test', profileId: 'fixture', patternId: 'fixture', actionIndex: 0,
    primitive: 'aimed', counterKind: 'parry', visualKind: 'fixture_bolt', parryable: true,
    consumeOnHit: true, collides: true, damage: 4, remainingHits: 1,
    x: 10, y: 10, width: 20, height: 20, vx: 0, vy: 0, ageMs: 0, lifeMs: 2000,
    ...overrides
  };
}
function makeBlade() {
  return { x: 10, y: 10, width: 20, height: 20, damage: 10, collides: true, parriesProjectiles: true, parryDamageBonus: 0.25, parryDamageCap: 0.75 };
}
function makeDamageablePlayer() {
  return { x: 10, y: 10, width: 20, height: 20, health: 100, startingHealth: 100, shieldCharges: 0, invulnerableMs: 0 };
}
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/combat-resource.test.mjs`

Expected: FAIL because hostile removal/cadence/attachment hooks do not exist.

- [ ] **Step 3: Add narrow combat hooks**

Make these surgical changes:

```js
// resolveProjectileParries options
const { onParry, onHostileRemoved } = options;
// immediately before/after splice
enemyProjectiles.splice(index, 1);
hostileProjectile.removed = true;
onHostileRemoved?.(hostileProjectile, 'parried');

// resolveIncomingDamage hostile hit gate
if (projectile.hostileAttack && (projectile.damageExhausted || (projectile.consumeOnHit === false && nowMs < (projectile.nextPlayerHitMs ?? 0)))) continue;
const intersects = projectile.hostileAttack
  ? hostileAttackIntersectsRect(projectile, player)
  : rectsIntersect(projectile, player);
if (!intersects) {
  if (isPerfectDodge({ player, projectile, movementDistance })) {
    projectile.perfectDodged = true;
    perfectDodges += 1;
    player.counterWindowMs = Math.max(player.counterWindowMs ?? 0, 900);
    onPerfectDodge?.({ player, projectile, counterWindowMs: player.counterWindowMs });
  }
  continue;
}
const outcome = applyPlayerDamage({ player, progression, amount: projectile.damage });
notifyDamageOutcome(outcome, { player, onDamage, onShielded });
dead ||= outcome.result === 'dead';
if (outcome.result === 'ignored') continue;
if (projectile.hostileAttack) {
  projectile.remainingHits = Math.max(0, (projectile.remainingHits ?? 1) - 1);
  projectile.nextPlayerHitMs = nowMs + (projectile.hitCooldownMs ?? 0);
}
if (projectile.consumeOnHit !== false) {
  enemyProjectiles.splice(i, 1);
  projectile.removed = true;
  if (projectile.hostileAttack) options.onHostileRemoved?.(projectile, 'hit');
} else if (projectile.remainingHits === 0) {
  projectile.damageExhausted = true;
  projectile.collides = false;
}
```

Export this shared collision helper from `hostile-attack-system.js`; both combat tests and the hostile renderer use the same shape descriptors:

```js
export function hostileAttackIntersectsRect(entity, target) {
  if (!entity.collisionShapes?.length) return rectsIntersect(entity, target);
  const center = getCenter(target);
  const targetRadius = Math.min(target.width, target.height) / 2;
  return entity.collisionShapes.some((shape) => {
    if (shape.type === 'rect') return rectsIntersect(shape, target);
    if (shape.type === 'line') return distanceToSegment(center.x, center.y, shape.x1, shape.y1, shape.x2, shape.y2) <= shape.width / 2 + targetRadius;
    const distance = Math.hypot(center.x - shape.x, center.y - shape.y);
    if (shape.type === 'ring') return distance + targetRadius >= shape.innerRadius && distance - targetRadius <= shape.radius;
    if (shape.type === 'sector-complement') {
      const angle = Math.atan2(center.y - shape.y, center.x - shape.x);
      const outsideSafeSector = Math.abs(normalizeAngle(angle - shape.safeAngle)) > shape.safeRadians / 2;
      return distance <= shape.radius + targetRadius && outsideSafeSector;
    }
    return distance <= shape.radius + targetRadius;
  });
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1; const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(px - x1, py - y1);
  const ratio = clamp(((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(px - (x1 + dx * ratio), py - (y1 + dy * ratio));
}
```

Before enemy/boss collision in `resolvePlayerProjectileHits`, test hostile attachments in `options.enemyProjectiles`; subtract projectile damage from `remainingHealth`, call `onHostileAttachmentDamaged`, and remove/deplete the player projectile using its existing pierce rules. Call `onHostileAttachmentDestroyed` exactly once at zero health. Keep ordinary enemy and Boss damage paths unchanged.

- [ ] **Step 4: Run combat plus hostile system tests and verify GREEN**

Run: `node --test tests/combat-resource.test.mjs tests/hostile-attack-system.test.mjs`

Expected: PASS, including existing Boss multiplier and player shield tests.

- [ ] **Step 5: Commit combat contracts**

```bash
git add js/game/combat-system.js js/game/hostile-attack-system.js tests/combat-resource.test.mjs tests/hostile-attack-system.test.mjs
git commit -m "feat: enforce hostile attack counter contracts"
```

### Task 7: Render and Sonify the Three Counter Languages

**Files:**
- Create: `tests/hostile-projectile-renderer.test.mjs`
- Create: `js/game/hostile-projectile-renderer.js`
- Modify: `tests/renderer-performance.test.mjs`
- Modify: `tests/audio-assets.test.mjs`
- Modify: `js/game/renderer.js:10-53,247-321`
- Modify: `js/game/audio-system.js:30-170`

- [ ] **Step 1: Write failing visual/cue dispatch tests**

Create a recording Canvas context and assert that parry attacks use a hollow cyan/section-color core, dodge attacks use a solid orange-red core, reposition attacks use violet grid/boundary strokes, all six telegraph kinds (`line`, `cone`, `circle`, `lane`, `path`, `wall`) draw, offscreen entities produce one edge indicator, and reduced effects never set `shadowBlur` above zero for repeated hostile entities.

```js
import { HostileProjectileRenderer } from '../js/game/hostile-projectile-renderer.js';
import { AudioFeedback } from '../js/game/audio-system.js';

test('counter kinds produce distinct visual contracts', () => {
  const recorder = createContextRecorder();
  const renderer = new HostileProjectileRenderer(recorder.context);
  renderer.drawAttack(makeAttack('parry'), { reducedEffects: false });
  renderer.drawAttack(makeAttack('dodge'), { reducedEffects: false });
  renderer.drawAttack(makeAttack('reposition'), { reducedEffects: false });
  assert.ok(recorder.strokes.some((stroke) => stroke.color === '#7ffcff'));
  assert.ok(recorder.fills.some((fill) => fill.color === '#ff6b45'));
  assert.ok(recorder.strokes.some((stroke) => stroke.color === '#b86cff'));
});

test('hostile audio cues are throttled by counter and stage', () => {
  const audio = new AudioFeedback({ clock: () => 1000, contextFactory: () => null });
  assert.equal(audio.playHostileCue('parry', 'telegraph'), false);
  assert.equal(audio.history.at(-1).frequency, 880);
  const before = audio.history.length;
  audio.playHostileCue('parry', 'telegraph');
  assert.equal(audio.history.length, before);
});

function makeAttack(counterKind) {
  return {
    hostileAttack: true, primitive: counterKind === 'reposition' ? 'zone' : 'aimed',
    counterKind, visualKind: `fixture_${counterKind}`, x: 40, y: 40, width: 16, height: 16,
    radius: 8, ageMs: 100, lifeMs: 1000, trail: []
  };
}

function createContextRecorder() {
  const strokes = [];
  const fills = [];
  const target = { strokeStyle: '#000000', fillStyle: '#000000', lineWidth: 1, shadowBlur: 0, globalAlpha: 1 };
  const context = new Proxy(target, {
    get(object, key) {
      if (key === 'stroke') return () => strokes.push({ color: object.strokeStyle, width: object.lineWidth });
      if (key === 'fill' || key === 'fillRect') return () => fills.push({ color: object.fillStyle });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (key === 'measureText') return () => ({ width: 20 });
      if (key in object) return object[key];
      return () => {};
    },
    set(object, key, value) { object[key] = value; return true; }
  });
  return { context, strokes, fills };
}
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `node --test tests/hostile-projectile-renderer.test.mjs tests/renderer-performance.test.mjs tests/audio-assets.test.mjs`

Expected: FAIL because the renderer class and hostile audio cue are absent.

- [ ] **Step 3: Implement renderer dispatch and audio fallback cues**

Create `HostileProjectileRenderer` with public `drawTelegraph(telegraph, options)`, `drawAttack(entity, options)`, and `drawEdgeIndicator(entity, viewport)` methods. Dispatch `visualKind` to lightweight pixel glyph helpers, but always derive the base contract from:

```js
const COUNTER_VISUALS = Object.freeze({
  parry: Object.freeze({ stroke: '#7ffcff', fill: 'transparent', lineWidth: 2 }),
  dodge: Object.freeze({ stroke: '#ffd0a8', fill: '#ff6b45', lineWidth: 2 }),
  reposition: Object.freeze({ stroke: '#b86cff', fill: 'rgba(184,108,255,0.18)', lineWidth: 2 })
});
const BOSS_SIGNATURES = Object.freeze({
  rhythm_gatekeeper: 'crown', forest_guardian: 'tree', solar_sniper_array: 'sun', helion: 'furnace',
  seventh_anchor: 'anchor', mnemosyne: 'wave', fallen_star_twins: 'twin', atlas_gatekeeper: 'gate',
  vulcan_executor: 'anvil', null_vanguard: 'protocol', null_regent: 'throne'
});

export class HostileProjectileRenderer {
  constructor(context) {
    this.ctx = context;
  }

  drawTelegraph(telegraph, options = {}) {
    const ctx = this.ctx;
    const progress = clamp(telegraph.ageMs / Math.max(1, telegraph.chargeMs), 0, 1);
    ctx.save();
    ctx.globalAlpha = 0.35 + progress * 0.55;
    ctx.strokeStyle = COUNTER_VISUALS[telegraph.counterKind]?.stroke ?? telegraph.color;
    ctx.lineWidth = (telegraph.width ?? 2) + progress * 2;
    ctx.beginPath();
    drawTelegraphPath(ctx, telegraph);
    ctx.stroke();
    if (!options.reducedEffects && telegraph.kind === 'circle') {
      ctx.beginPath();
      ctx.arc(telegraph.x, telegraph.y, Math.max(3, telegraph.radius * progress), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawAttack(entity, options = {}) {
    const style = COUNTER_VISUALS[entity.counterKind] ?? COUNTER_VISUALS.dodge;
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = style.stroke;
    ctx.fillStyle = style.fill;
    ctx.lineWidth = style.lineWidth;
    drawBoundedTrail(ctx, entity.trail, style.stroke, options.reducedEffects ? 4 : 12);
    if (entity.primitive === 'beam') drawBeam(ctx, entity);
    else if (entity.primitive === 'zone') drawZone(ctx, entity);
    else if (entity.primitive === 'wall') drawWallWithGap(ctx, entity);
    else if (entity.primitive === 'attachment') drawAttachment(ctx, entity);
    else drawProjectileGlyph(ctx, entity, getVisualVariant(entity.visualKind));
    if (BOSS_SIGNATURES[entity.profileId]) drawBossSignatureAccent(ctx, entity, BOSS_SIGNATURES[entity.profileId]);
    ctx.restore();
  }

  drawEdgeIndicator(entity, viewport) {
    const center = { x: entity.x + entity.width / 2, y: entity.y + entity.height / 2 };
    if (center.x >= 0 && center.x <= viewport.width && center.y >= 0 && center.y <= viewport.height) return false;
    const x = clamp(center.x, 10, viewport.width - 10);
    const y = clamp(center.y, 10, viewport.height - 10);
    const angle = Math.atan2(center.y - viewport.height / 2, center.x - viewport.width / 2);
    this.ctx.save();
    this.ctx.translate(x, y);
    this.ctx.rotate(angle);
    this.ctx.fillStyle = COUNTER_VISUALS[entity.counterKind]?.stroke ?? '#ff6b45';
    this.ctx.beginPath();
    this.ctx.moveTo(7, 0);
    this.ctx.lineTo(-5, -5);
    this.ctx.lineTo(-5, 5);
    this.ctx.closePath();
    this.ctx.fill();
    this.ctx.restore();
    return true;
  }
}

function drawTelegraphPath(ctx, telegraph) {
  if (telegraph.kind === 'circle') return ctx.arc(telegraph.x, telegraph.y, telegraph.radius, 0, Math.PI * 2);
  if (telegraph.kind === 'cone') {
    ctx.moveTo(telegraph.x1, telegraph.y1); ctx.lineTo(telegraph.leftX, telegraph.leftY);
    ctx.moveTo(telegraph.x1, telegraph.y1); ctx.lineTo(telegraph.rightX, telegraph.rightY); return;
  }
  if (telegraph.kind === 'wall') {
    ctx.moveTo(telegraph.x1, telegraph.y1); ctx.lineTo(telegraph.gapStartX, telegraph.gapStartY);
    ctx.moveTo(telegraph.gapEndX, telegraph.gapEndY); ctx.lineTo(telegraph.x2, telegraph.y2); return;
  }
  ctx.moveTo(telegraph.x1, telegraph.y1);
  for (const point of telegraph.points ?? [{ x: telegraph.x2, y: telegraph.y2 }]) ctx.lineTo(point.x, point.y);
}

function drawBoundedTrail(ctx, trail = [], color, limit) {
  const points = trail.slice(-limit);
  if (points.length < 2) return;
  ctx.strokeStyle = color;
  ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.stroke();
}

function drawBeam(ctx, entity) {
  ctx.lineWidth = entity.beamWidth;
  ctx.beginPath(); ctx.moveTo(entity.x1, entity.y1); ctx.lineTo(entity.x2, entity.y2); ctx.stroke();
}
function drawZone(ctx, entity) {
  for (const shape of entity.collisionShapes) {
    ctx.beginPath();
    if (shape.type === 'rect') ctx.rect(shape.x, shape.y, shape.width, shape.height);
    else if (shape.type === 'line') { ctx.lineWidth = shape.width; ctx.moveTo(shape.x1, shape.y1); ctx.lineTo(shape.x2, shape.y2); }
    else if (shape.type === 'ring') { ctx.lineWidth = Math.max(1, shape.radius - shape.innerRadius); ctx.arc(shape.x, shape.y, (shape.radius + shape.innerRadius) / 2, 0, Math.PI * 2); }
    else if (shape.type === 'sector-complement') { ctx.moveTo(shape.x, shape.y); ctx.arc(shape.x, shape.y, shape.radius, shape.safeAngle + shape.safeRadians / 2, shape.safeAngle + Math.PI * 2 - shape.safeRadians / 2); ctx.closePath(); }
    else ctx.arc(shape.x, shape.y, shape.radius, 0, Math.PI * 2);
    if (shape.type !== 'line' && shape.type !== 'ring') ctx.fill();
    ctx.stroke();
  }
}
function drawWallWithGap(ctx, entity) {
  for (const shape of entity.collisionShapes) ctx.fillRect(shape.x, shape.y, shape.width, shape.height);
}
function drawAttachment(ctx, entity) {
  const cx = entity.x + entity.width / 2; const cy = entity.y + entity.height / 2; const radius = Math.max(5, entity.radius);
  ctx.beginPath(); ctx.moveTo(cx, cy - radius); ctx.lineTo(cx + radius, cy); ctx.lineTo(cx, cy + radius); ctx.lineTo(cx - radius, cy); ctx.closePath();
  if (entity.counterKind !== 'parry') ctx.fill();
  ctx.stroke();
}
function drawProjectileGlyph(ctx, entity, variant) {
  const cx = entity.x + entity.width / 2; const cy = entity.y + entity.height / 2; const radius = Math.max(3, Math.min(entity.width, entity.height) / 2);
  ctx.beginPath();
  if (variant === 0) ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  else if (variant === 1) { ctx.moveTo(cx, cy - radius); ctx.lineTo(cx + radius, cy + radius); ctx.lineTo(cx - radius, cy + radius); ctx.closePath(); }
  else if (variant === 2) { ctx.moveTo(cx, cy - radius); ctx.lineTo(cx + radius, cy); ctx.lineTo(cx, cy + radius); ctx.lineTo(cx - radius, cy); ctx.closePath(); }
  else if (variant === 3) ctx.rect(cx - radius, cy - radius, radius * 2, radius * 2);
  else if (variant === 4) { ctx.rect(cx - radius, cy - radius / 3, radius * 2, radius * 2 / 3); ctx.rect(cx - radius / 3, cy - radius, radius * 2 / 3, radius * 2); }
  else if (variant === 5) { ctx.moveTo(cx - radius, cy - radius); ctx.lineTo(cx, cy); ctx.lineTo(cx - radius, cy + radius); ctx.lineTo(cx + radius, cy); ctx.closePath(); }
  else if (variant === 6) { for (let index = 0; index < 6; index += 1) { const angle = index / 6 * Math.PI * 2; const x = cx + Math.cos(angle) * radius; const y = cy + Math.sin(angle) * radius; if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.closePath(); }
  else { for (let index = 0; index < 8; index += 1) { const angle = index / 8 * Math.PI * 2; const length = index % 2 === 0 ? radius : radius * 0.45; const x = cx + Math.cos(angle) * length; const y = cy + Math.sin(angle) * length; if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.closePath(); }
  if (entity.counterKind !== 'parry') ctx.fill();
  ctx.stroke();
}
function getVisualVariant(visualKind = '') {
  let hash = 0;
  for (const character of visualKind) hash = (hash * 31 + character.codePointAt(0)) >>> 0;
  return hash % 8;
}
function drawBossSignatureAccent(ctx, entity, signature) {
  const x = entity.x + entity.width / 2; const y = entity.y + entity.height / 2; const r = Math.max(4, Math.min(entity.width, entity.height) / 3);
  ctx.beginPath();
  if (signature === 'crown') { ctx.moveTo(x - r, y); ctx.lineTo(x - r / 2, y - r); ctx.lineTo(x, y); ctx.lineTo(x + r / 2, y - r); ctx.lineTo(x + r, y); }
  else if (signature === 'tree') { ctx.moveTo(x, y + r); ctx.lineTo(x, y - r); ctx.moveTo(x, y - r / 2); ctx.lineTo(x - r, y); ctx.moveTo(x, y - r / 2); ctx.lineTo(x + r, y); }
  else if (signature === 'sun') { ctx.arc(x, y, r * 0.55, 0, Math.PI * 2); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); }
  else if (signature === 'furnace') { ctx.rect(x - r, y - r, r * 2, r * 2); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); }
  else if (signature === 'anchor') { ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.arc(x, y + r / 2, r, 0, Math.PI); }
  else if (signature === 'wave') { ctx.moveTo(x - r, y); ctx.quadraticCurveTo(x - r / 2, y - r, x, y); ctx.quadraticCurveTo(x + r / 2, y + r, x + r, y); }
  else if (signature === 'twin') { ctx.rect(x - r, y - r / 2, r * 0.7, r); ctx.rect(x + r * 0.3, y - r / 2, r * 0.7, r); }
  else if (signature === 'gate') { ctx.moveTo(x - r, y - r); ctx.lineTo(x - r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x + r, y + r); }
  else if (signature === 'anvil') { ctx.moveTo(x - r, y - r / 2); ctx.lineTo(x + r, y - r / 2); ctx.moveTo(x, y - r / 2); ctx.lineTo(x, y + r); }
  else if (signature === 'protocol') { ctx.rect(x - r, y - r, r * 0.7, r * 0.7); ctx.rect(x + r * 0.3, y - r, r * 0.7, r * 0.7); ctx.rect(x - r * 0.35, y + r * 0.3, r * 0.7, r * 0.7); }
  else { ctx.moveTo(x - r, y + r); ctx.lineTo(x - r, y - r / 3); ctx.lineTo(x - r / 2, y - r); ctx.lineTo(x, y - r / 3); ctx.lineTo(x + r / 2, y - r); ctx.lineTo(x + r, y - r / 3); ctx.lineTo(x + r, y + r); }
  ctx.stroke();
}
```

Import `clamp` from `../core/math.js`. All eight variants stay inside the same visible/collision rectangle. Cap trail drawing at 12 points; skip particles/shadows when `reducedEffects`; draw wall gaps and beam widths from their collision fields; and use the shown triangles for edge indicators.

In `Renderer`, construct one `HostileProjectileRenderer`, include `enemy.attackTelegraphs`/`boss.attackTelegraphs` in telegraph collection, delegate hostile entities before the generic projectile branch, and call edge indicators after world entities.

Add to `AudioFeedback`:

```js
playHostileCue(counterKind, stage = 'telegraph') {
  const key = `hostile:${counterKind}:${stage}`;
  const frequencies = {
    'parry:telegraph': 880, 'parry:release': 1040,
    'dodge:telegraph': 150, 'dodge:release': 96,
    'reposition:telegraph': 240, 'reposition:release': 190
  };
  const frequency = frequencies[`${counterKind}:${stage}`] ?? 260;
  const now = this.clock();
  const last = this.lastPlayedAt.get(key);
  if (last !== undefined && now - last < 120) return false;
  this.lastPlayedAt.set(key, now);
  return this.playCue(key, frequency, stage === 'telegraph' ? 0.1 : 0.07, 0.045);
}
```

- [ ] **Step 4: Run focused tests and verify GREEN**

Run: `node --test tests/hostile-projectile-renderer.test.mjs tests/renderer-performance.test.mjs tests/audio-assets.test.mjs`

Expected: PASS with no high-cost repeated hostile shadow usage.

- [ ] **Step 5: Commit counter presentation**

```bash
git add js/game/hostile-projectile-renderer.js js/game/renderer.js js/game/audio-system.js tests/hostile-projectile-renderer.test.mjs tests/renderer-performance.test.mjs tests/audio-assets.test.mjs
git commit -m "feat: render hostile counter language"
```

### Task 8: Integrate the Director and Prevent Legacy Double-Fire

**Files:**
- Modify: `tests/encounter.test.mjs`
- Modify: `tests/enemy-ai.test.mjs`
- Modify: `js/game/encounter-system.js:56-116,142-170`
- Modify: `js/game/enemy-ai-system.js:13-136,160-220,358-385`
- Modify: `js/game/game-engine.js:69-120,445-493,1031-1051,1059-1094,1242-1275`

- [ ] **Step 1: Write failing integration and migration-gate tests**

Add assertions that `createEnemy('thorn_hound', ...)` and a level-5 Boss receive stable `attackProfileId` values, all sources receive bounded initial attack state, profiled sources move/heal but never enter legacy `enemy.telegraph`/`familyTelegraphs`/Boss volley code, unprofiled legacy fixtures still work during incremental migration, and a level reset clears hostile entities plus reservations.

```js
test('profiled enemies retain movement but skip every legacy remote-fire branch', () => {
  const enemy = createTestEnemy({ type: 'thorn_hound', attackProfileId: 'thorn_hound', familyAbilityEnabled: true, familyCooldownMs: 0 });
  const before = { x: enemy.x, y: enemy.y };
  const enemyProjectiles = [];
  updateEnemies(makeEnemyFrame(enemy, enemyProjectiles, 2000));
  assert.notDeepEqual({ x: enemy.x, y: enemy.y }, before);
  assert.equal(enemy.telegraph, null);
  assert.deepEqual(enemy.familyTelegraphs, []);
  assert.equal(enemyProjectiles.length, 0);
});
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `node --test tests/encounter.test.mjs tests/enemy-ai.test.mjs`

Expected: FAIL because profile IDs and the legacy gate are absent.

- [ ] **Step 3: Add stable IDs, the legacy gate, and engine wiring**

In encounter creation add:

```js
attackProfileId: base.visualId ?? typeId,
attackInitialDelayMs: index % 6 * 140,
attackState: null,
attackTelegraphs: [],
```

and for Bosses:

```js
attackProfileId: spec.visualId ?? spec.archetype,
attackInitialDelayMs: 0,
attackState: null,
attackTelegraphs: [],
```

In `enemy-ai-system.js`, compute `const usesProfile = Boolean(options.hasHostileAttackProfile?.(enemy));`; guard only the sniper/time-warp/hazard firing sub-blocks and `updateBossEcosystemMinion`, while leaving their movement and support healing intact. In `updateBoss`, run facing/status/pose first, then return before legacy authored branches when `options.hasHostileAttackProfile?.(boss)` is true.

In `GameEngine`, construct the director, set Boss mode, and use this exact world-time order:

```js
updateEnemyBehaviors({ ...enemyOptions, hasHostileAttackProfile: (source) => Boolean(getHostileAttackProfile(source)) });
updateBossBehavior({ ...bossOptions, hasHostileAttackProfile: (source) => Boolean(getHostileAttackProfile(source)) });
this.hostileAttackDirector.setBossMode(Boolean(this.boss));
const hostileSources = this.boss ? [...this.enemies, this.boss] : this.enemies;
this.hostileAttackDirector.update({
  sources: hostileSources,
  projectiles: this.enemyProjectiles,
  player: this.player,
  deltaMs: worldDeltaMs,
  worldTimeMs: this.worldTimeMs,
  timeState: this.getHostileTimeState(),
  onCue: (cue) => this.audio?.playHostileCue?.(cue.counterKind, cue.stage)
});
updateProjectiles(this.enemyProjectiles, worldDeltaMs, this.player, {
  targets: hostileSources,
  timeState: this.getHostileTimeState(),
  onExpire: (entity) => this.hostileAttackDirector.onEntityRemoved(entity)
});
```

Wire combat/death callbacks without removing their existing effects:

```js
// resolveProjectileParries options
onHostileRemoved: (entity) => this.hostileAttackDirector.onEntityRemoved(entity),

// resolvePlayerProjectileHits options
enemyProjectiles: this.enemyProjectiles,
onHostileAttachmentDestroyed: (entity) => this.hostileAttackDirector.onEntityRemoved(entity),
onWeaponHit: ({ projectile, target, damage }) => {
  this.weaponTriggers?.recordHit({ projectile, target, nowMs: this.worldTimeMs });
  this.hostileAttackDirector.recordSourceHit({
    source: target,
    damage,
    absorbedByShield: Boolean(target.shieldActive && damage < projectile.damage)
  });
},

// resolveIncomingDamage options
nowMs: this.worldTimeMs,
onHostileRemoved: (entity) => this.hostileAttackDirector.onEntityRemoved(entity),

// First line of defeatEnemy, before combat-system removes the source from enemies:
this.hostileAttackDirector.onSourceDefeated({ source: enemy, projectiles: this.enemyProjectiles, sources: this.boss ? [...this.enemies, this.boss] : this.enemies });

// In defeatBoss, while the local boss reference is still non-null:
this.hostileAttackDirector.onSourceDefeated({ source: boss, projectiles: this.enemyProjectiles, sources: [...this.enemies, boss] });
```

Call `director.clear(...)` before encounter arrays are replaced in `spawnLevel` and restart. Boss phase cleanup stays inside the director's health-phase transition so it can fade only the outgoing major hazards. Do not expose profiles in snapshots; the existing debug game object may expose the director only for the browser acceptance script.

- [ ] **Step 4: Run integration plus core tests and verify GREEN**

Run: `node --test tests/encounter.test.mjs tests/enemy-ai.test.mjs tests/hostile-attack-system.test.mjs tests/core.test.mjs`

Expected: PASS; legacy fixtures remain green while no production profile has been added yet.

- [ ] **Step 5: Commit the integration seam**

```bash
git add js/game/encounter-system.js js/game/enemy-ai-system.js js/game/game-engine.js tests/encounter.test.mjs tests/enemy-ai.test.mjs tests/core.test.mjs
git commit -m "feat: integrate hostile attack director"
```

### Task 9: Add the Shared Target, Trigger, Attachment, and Effect Vocabulary

**Files:**
- Modify: `tests/hostile-attack-system.test.mjs`
- Modify: `tests/enemy-ai.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `js/game/hostile-attack-system.js`
- Modify: `js/game/enemy-ai-system.js:28-36`

- [ ] **Step 1: Write failing selector/effect tests**

Test every authored rule before chapter data depends on it. Use fixed player history and source arrays; assert selectors return exact centers without sorting or mutating inputs. Test `source_death`, `hurt`, `low_health`, `action_pulse`, `shield_absorb`, and `player_attack` triggers. Test attachment kinds `spore`, `pod`, `tether`, `mine`, `anchor`, `shield`, and `broadcast`, including destruction suppressing a later action with `requiresAliveTag`. In `tests/enemy-ai.test.mjs`, assert a `speedBuff: 0.12` tether makes the hosted ally move exactly 1.12 times its unbuffed distance for 150 ms and returns to baseline afterward; in the director test assert cadence scales never stack below `0.72` and reset to `1` after 150 ms.

```js
import { resolveAuthoredTarget } from '../js/game/hostile-attack-system.js';

const targetCases = [
  ['snapshot', { x: 110, y: 210 }],
  ['current', { x: 510, y: 310 }],
  ['history_oldest', { x: 20, y: 30 }],
  ['history_recent', { x: 80, y: 90 }],
  ['predicted', { x: 570, y: 290 }],
  ['lane', { x: 400, y: 130 }],
  ['axis', { x: 510, y: 280 }],
  ['nearest_ally', { x: 650, y: 280 }],
  ['lowest_health_ally', { x: 620, y: 420 }],
  ['edge_top', { x: 510, y: -20 }],
  ['edge_bottom', { x: 510, y: 620 }]
];

test('authored target rules resolve deterministic bounded points', () => {
  for (const [rule, expected] of targetCases) {
    assert.deepEqual(resolveAuthoredTarget(rule, makeSelectorContext()), expected, rule);
  }
});

function makeSelectorContext() {
  const source = { id: 'source', x: 700, y: 260, width: 40, height: 40, health: 100, maxHealth: 100 };
  return {
    source,
    player: { x: 500, y: 300, width: 20, height: 20, vx: 120, vy: -40 },
    state: { targetSnapshot: { x: 110, y: 210 }, history: [{ x: 20, y: 30 }, { x: 50, y: 60 }, { x: 80, y: 90 }] },
    sources: [
      source,
      { id: 'near', x: 640, y: 270, width: 20, height: 20, health: 90, maxHealth: 100 },
      { id: 'hurt', x: 610, y: 410, width: 20, height: 20, health: 20, maxHealth: 100 }
    ],
    params: { leadMs: 500, laneY: 130, fixedX: 400, fixedY: 300 },
    world: { width: 800, height: 600 }
  };
}
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run: `node --test tests/hostile-attack-system.test.mjs`

Expected: FAIL because the authored selector/effect exports are absent.

- [ ] **Step 3: Implement the finite authored vocabulary**

Add frozen enums `TARGET_RULE`, `TRIGGER_TYPE`, and `ATTACHMENT_KIND` to `hostile-attack-data.js`. Implement each exact case with a `switch`; unknown values throw `HostileAttackProfileError` during profile construction and disable only that source at runtime.

```js
export const TARGET_RULE = Object.freeze({
  SNAPSHOT: 'snapshot', CURRENT: 'current', HISTORY_OLDEST: 'history_oldest',
  HISTORY_RECENT: 'history_recent', HISTORY_THREE_STOPS: 'history_three_stops',
  PREDICTED: 'predicted', LANE: 'lane', AXIS: 'axis', NEAREST_ALLY: 'nearest_ally',
  LOWEST_HEALTH_ALLY: 'lowest_health_ally', EDGE_TOP: 'edge_top',
  EDGE_BOTTOM: 'edge_bottom', FIXED: 'fixed'
});
export const ORIGIN_RULE = Object.freeze({
  SOURCE: 'source', FIXED: 'fixed', CHARGE_END: 'charge_end', CHARGE_TRAIL: 'charge_trail',
  CHARGE_TURNS: 'charge_turns', HISTORY_RECENT: 'history_recent', WORLD_BOUNCE: 'world_bounce',
  EDGE_TOP: 'edge_top', EDGE_BOTTOM: 'edge_bottom'
});
export const TRIGGER_TYPE = Object.freeze({
  COOLDOWN: 'cooldown', SOURCE_DEATH: 'source_death', HURT: 'hurt', LOW_HEALTH: 'low_health',
  ACTION_PULSE: 'action_pulse', SHIELD_ABSORB: 'shield_absorb', PLAYER_ATTACK: 'player_attack'
});
export const ATTACHMENT_KIND = Object.freeze({
  SPORE: 'spore', POD: 'pod', TETHER: 'tether', MINE: 'mine', ANCHOR: 'anchor',
  SHIELD: 'shield', BROADCAST: 'broadcast'
});

const TARGET_RULES = new Set(Object.values(TARGET_RULE));
const ORIGIN_RULES = new Set(Object.values(ORIGIN_RULE));
const TRIGGERS = new Set(Object.values(TRIGGER_TYPE));
const ATTACHMENTS = new Set(Object.values(ATTACHMENT_KIND));
const ALLOWED_ACTION_PARAM_KEYS = new Set([
  'accelerateOnPlayerAttack', 'actionPulseScale', 'activeMs', 'angularVelocity', 'armMs',
  'attachedToSource', 'attachmentKind', 'axisLock', 'beat', 'bounceAtWorldEdge',
  'cadenceSequence', 'cardinal', 'childCount', 'childSpeed', 'count', 'cross', 'direction',
  'durationMs', 'endRadius', 'fixedOpenLane', 'followWall', 'gapRadians', 'gapSize',
  'healPulseMs', 'health', 'historyIndex', 'homingMs', 'invertPreviousGap', 'lateralStep',
  'leadMs', 'length', 'lifeMs', 'lineCount', 'lockAfterTelegraph', 'maxExtraDurationMs',
  'mirroredPair', 'mirrorX', 'order', 'orderFromHistory', 'originRule', 'pathRule', 'petals', 'pierce',
  'pullOppositeCharge', 'pullY', 'pulseMs', 'radius', 'radiusStep', 'recordPath',
  'requireOpenWallGap', 'requiresAliveTag', 'requiresTagEvent', 'returnAfterMs', 'returnSpeed',
  'reverseRecordedPath', 'safeGap', 'safeLane', 'segments', 'shape', 'size',
  'spawnAtEachHistoryPoint', 'spawnFromSplitChild', 'speed', 'speedBuff', 'splitAfterMs',
  'spread', 'tag', 'targetRule', 'thickness', 'trackUntilRelease', 'trailEveryMs',
  'turnRate', 'wallCount', 'width', 'zigzagOffset'
]);

// Add to defineAction before freezing:
if (action.params.targetRule && !TARGET_RULES.has(action.params.targetRule)) throw new HostileAttackProfileError(`Unknown target rule: ${action.params.targetRule}`);
if (action.params.originRule && !ORIGIN_RULES.has(action.params.originRule)) throw new HostileAttackProfileError(`Unknown origin rule: ${action.params.originRule}`);
if (action.primitive === ATTACK_PRIMITIVE.ATTACHMENT && !ATTACHMENTS.has(action.params.attachmentKind)) throw new HostileAttackProfileError(`Unknown attachment kind: ${action.params.attachmentKind}`);
for (const key of Object.keys(action.params)) if (!ALLOWED_ACTION_PARAM_KEYS.has(key)) throw new HostileAttackProfileError(`Unknown action parameter: ${key}`);

// Add to definePattern before freezing:
if (!TRIGGERS.has(pattern.trigger.type)) throw new HostileAttackProfileError(`Unknown trigger: ${pattern.trigger.type}`);
if (['hurt', 'action_pulse', 'shield_absorb', 'player_attack'].includes(pattern.trigger.type)
  && (!Number.isFinite(pattern.trigger.threshold) || pattern.trigger.threshold < 0)) {
  throw new HostileAttackProfileError(`Trigger ${pattern.trigger.type} needs a finite non-negative threshold`);
}
if (pattern.trigger.type === 'low_health'
  && (!Number.isFinite(pattern.trigger.maxHealthRatio) || pattern.trigger.maxHealthRatio < 0 || pattern.trigger.maxHealthRatio > 1)) {
  throw new HostileAttackProfileError('low_health maxHealthRatio must stay between 0 and 1');
}
```

Use this scalar resolver and wrap it with `resolveActionTargets`; `history_three_stops` returns the last three history points from that wrapper.

```js
export function resolveAuthoredTarget(rule, context) {
  const player = getCenter(context.player);
  const source = getCenter(context.source);
  const params = context.params ?? {};
  const history = context.state?.history ?? [];
  if (rule === 'snapshot') return { ...context.state.targetSnapshot };
  if (rule === 'current') return player;
  if (rule === 'history_oldest') return { ...(history[0] ?? context.state.targetSnapshot) };
  if (rule === 'history_recent') return { ...(history.at(-1) ?? context.state.targetSnapshot) };
  if (rule === 'predicted') return {
    x: player.x + clamp((context.player.vx ?? 0) * (params.leadMs ?? 0) / 1000, -120, 120),
    y: player.y + clamp((context.player.vy ?? 0) * (params.leadMs ?? 0) / 1000, -120, 120)
  };
  if (rule === 'lane') {
    const openWall = params.requireOpenWallGap ? context.projectiles?.find((entity) => entity.hostileAttack && entity.primitive === 'wall' && !entity.removed) : null;
    const roleLane = { assault: 130, control: 300, support: 470 }[context.source.ecosystemRole];
    return { x: context.world.width / 2, y: openWall?.gapCenter ?? params.laneY ?? roleLane ?? 300 };
  }
  if (rule === 'axis') return Math.abs(player.x - source.x) >= Math.abs(player.y - source.y)
    ? { x: player.x, y: source.y }
    : { x: source.x, y: player.y };
  if (rule === 'nearest_ally') return getCenter(selectNearestAlly(context.sources, context.source));
  if (rule === 'lowest_health_ally') return getCenter(selectLowestHealthAlly(context.sources, context.source));
  if (rule === 'edge_top') return { x: player.x, y: -20 };
  if (rule === 'edge_bottom') return { x: player.x, y: context.world.height + 20 };
  if (rule === 'fixed') return { x: params.fixedX ?? source.x, y: params.fixedY ?? source.y };
  throw new Error(`Unknown authored target rule: ${rule}`);
}

function resolveActionTargets(rule, context) {
  if (rule === 'history_three_stops') {
    const points = (context.state.history.length ? context.state.history : [context.state.targetSnapshot]).slice(-3);
    if (Number.isInteger(context.params.historyIndex)) return [{ ...(points[context.params.historyIndex] ?? points.at(-1)) }];
    return points.map((point) => ({ ...point }));
  }
  return [resolveAuthoredTarget(rule, context)];
}

function selectNearestAlly(sources, source) {
  let selected = source;
  let bestDistance = Infinity;
  const origin = getCenter(source);
  for (const candidate of sources) {
    if (candidate === source || candidate.health <= 0) continue;
    const point = getCenter(candidate);
    const distance = (point.x - origin.x) ** 2 + (point.y - origin.y) ** 2;
    if (distance < bestDistance) { selected = candidate; bestDistance = distance; }
  }
  return selected;
}

function selectLowestHealthAlly(sources, source) {
  let selected = source;
  let bestRatio = source.health / Math.max(1, source.maxHealth);
  for (const candidate of sources) {
    if (candidate === source || candidate.health <= 0) continue;
    const ratio = candidate.health / Math.max(1, candidate.maxHealth);
    if (ratio < bestRatio) { selected = candidate; bestRatio = ratio; }
  }
  return selected;
}

function triggerReady(trigger, source, timeState, state) {
  if (trigger.type === 'cooldown') return true;
  if (trigger.type === 'source_death') return source.attackSignals?.defeated === true;
  if (trigger.type === 'hurt') return (source.attackSignals?.lastDamage ?? 0) >= trigger.threshold;
  if (trigger.type === 'low_health') return source.health / Math.max(1, source.maxHealth) <= trigger.maxHealthRatio;
  if (trigger.type === 'action_pulse') return (timeState.actionPulseMs ?? 0) >= trigger.threshold;
  if (trigger.type === 'shield_absorb') return (source.attackSignals?.shieldAbsorbed ?? 0) >= trigger.threshold;
  if (trigger.type === 'player_attack') return (timeState.playerAttackCount ?? 0) >= trigger.threshold;
  return false;
}
```

Use single-pass ally selection; prediction is capped at 120 px per axis; lanes are 130/300/470; histories are already capped at 8. `finishCast` clears `defeated` and `shieldAbsorbed`; frame-scoped action/player pulses are read only from the current `timeState`, so detached death casts cannot repeat. Tethers heal at most `source.damage * 0.15` per pulse and never above `maxHealth`; broadcasts set a bounded `attackCadenceScale` in `[0.72, 1]`; gravity/pull fields clamp displacement to 90 px/s. Implement attachment behavior with one finite switch:

```js
function updateAttachmentEffect(entity, frame) {
  const host = entity.hostId ? frame.sources.find((source) => source.id === entity.hostId) : null;
  if (entity.attachmentKind === 'spore') {
    if (host) followHost(entity, host);
    else entity.hostLost = true;
  } else if (entity.attachmentKind === 'pod' || entity.attachmentKind === 'mine') {
    entity.armMs = Math.max(0, entity.armMs - frame.deltaMs);
    entity.armed = entity.armMs === 0;
    entity.collides = entity.armed && entity.damage > 0;
  } else if (entity.attachmentKind === 'tether') {
    if (!host) entity.expired = true;
    else followHost(entity, host);
  } else if (entity.attachmentKind === 'shield') {
    entity.shieldActive = entity.remainingHealth > 0;
    entity.collides = false;
  } else if (entity.attachmentKind === 'broadcast') {
    applyBoundedCadence(frame.sources, entity.params.cadenceSequence, entity.ageMs);
  } else if (entity.attachmentKind === 'anchor') {
    entity.anchored = true;
    entity.collides = entity.damage > 0;
  }
}

function followHost(entity, host) {
  const point = getCenter(host);
  entity.x = point.x - entity.width / 2;
  entity.y = point.y - entity.height / 2;
}

function updateTetherEndpointsAndHeal(entity, host, deltaMs) {
  followHost(entity, host);
  entity.healCooldownMs = (entity.healCooldownMs ?? entity.params.healPulseMs ?? 500) - deltaMs;
  if (entity.healCooldownMs <= 0) {
    host.health = Math.min(host.maxHealth, host.health + entity.sourceDamage * 0.15);
    entity.healCooldownMs += entity.params.healPulseMs ?? 500;
  }
  if (entity.params.speedBuff) {
    host.hostileSpeedBuff = Math.max(host.hostileSpeedBuff ?? 0, clamp(entity.params.speedBuff, 0, 0.2));
    host.hostileSpeedBuffMs = 150;
  }
}

function applyBoundedCadence(sources, sequence, ageMs) {
  const values = Array.isArray(sequence) && sequence.length ? sequence : [1];
  const scale = clamp(values[Math.floor(ageMs / 550) % values.length], 0.72, 1);
  for (const source of sources) {
    if (source.health <= 0) continue;
    source.attackCadenceScale = Math.min(source.attackCadenceScale ?? 1, scale);
    source.attackCadenceMs = 150;
  }
}

function updateAuthoredSpatialEffects(entity, frame) {
  if (entity.primitive === 'attachment') updateAttachmentEffect(entity, frame);
  if (entity.primitive === 'beam' && entity.params.angularVelocity) {
    const endpoint = rotatePointAround({ x: entity.x2, y: entity.y2 }, { x: entity.x1, y: entity.y1 }, entity.params.angularVelocity * frame.deltaMs / 1000);
    entity.x2 = endpoint.x; entity.y2 = endpoint.y;
  }
  if (entity.primitive === 'beam' && entity.params.healPulseMs && entity.targetEntityId) {
    const host = frame.sources.find((source) => source.id === entity.targetEntityId);
    if (host) updateTetherEndpointsAndHeal(entity, host, frame.deltaMs);
  }
  if (entity.primitive === 'zone' && entity.params.accelerateOnPlayerAttack && (frame.timeState.playerAttackCount ?? 0) > 0) {
    entity.lifeMs = Math.max(0, entity.lifeMs - frame.deltaMs * 0.5);
  }
  const forceY = clamp(entity.params.pullY ?? 0, -90, 90);
  if (entity.primitive === 'zone' && forceY !== 0 && entity.collides && hostileAttackIntersectsRect(entity, frame.player)) {
    frame.player.y += forceY * frame.deltaMs / 1000;
  }
  if (entity.primitive === 'zone' && entity.params.pullOppositeCharge && entity.collides && hostileAttackIntersectsRect(entity, frame.player)) {
    const charge = frame.projectiles.find((candidate) => candidate.hostileAttack && candidate.castId === entity.castId && candidate.primitive === 'charge');
    const magnitude = clamp(entity.params.pullOppositeCharge, 0, 90);
    const direction = normalize({ x: -(charge?.vx ?? 0), y: -(charge?.vy ?? 0) });
    frame.player.x += direction.x * magnitude * frame.deltaMs / 1000;
    frame.player.y += direction.y * magnitude * frame.deltaMs / 1000;
  }
  if (entity.primitive === 'charge' && entity.params.followWall) {
    const wall = frame.projectiles.find((candidate) => candidate.hostileAttack && candidate.castId === entity.castId && candidate.primitive === 'wall' && !candidate.removed);
    if (!wall) entity.expired = true;
    else if (['left', 'right'].includes(wall.direction)) { entity.x = wall.x - entity.width / 2; entity.y = wall.gapCenter - entity.height / 2; }
    else { entity.x = wall.gapCenter - entity.width / 2; entity.y = wall.y - entity.height / 2; }
  }
}

// Add before refreshSpatialCollisionShapes(entity) in updateSpatialEntity:
updateAuthoredSpatialEffects(entity, { sources, projectiles: runtime.projectiles ?? [], player, deltaMs, timeState: runtime.timeState ?? {} });
```

The primitive factory/update loop owns every allowed modifier; do not branch on enemy/profile IDs. Apply the exact routing below:

| Parameters | Runtime behavior |
| --- | --- |
| `count`, `spread`, `gapRadians`, `cardinal`, `cross`, `mirroredPair` | Build symmetric angles once at spawn; gap radial omits the target-facing slot; cardinal forces 0/90/180/270 degrees. |
| `lineCount`, `wallCount`, `safeLane`, `fixedOpenLane`, `gapSize`, `invertPreviousGap` | Spawn the declared number of line/wall entities; choose the lane once per cast; invert only the immediately prior stored gap. |
| `segments`, `zigzagOffset`, `pathRule`, `recordPath`, `reverseRecordedPath`, `mirrorX` | Build a path array once, cap it at 8 points, and advance by `segmentIndex`; reverse/mirror copies the bounded array and never mutates history. |
| `returnAfterMs`, `returnSpeed`, `bounceAtWorldEdge`, `angularVelocity`, `turnRate`, `homingMs` | Use the motion handlers from Task 4; each phase transition occurs once and keeps finite velocities. |
| `trailEveryMs`, `radiusStep`, `endRadius`, `petals`, `beat`, `orderFromHistory`, `spawnAtEachHistoryPoint` | Precompute bounded pulse/shape metadata; pulse count is `maxHits`, petals cap at 8, route/history instances cap at 3. |
| `requiresAliveTag`, `spawnFromSplitChild`, `attachedToSource`, `followWall`, `requireOpenWallGap` | Tags, split children, and followed walls resolve within the same `castId`; an open-gap shot may use any live encounter wall; skip when the required entity is absent and never substitute the player position. |
| `actionPulseScale`, `maxExtraDurationMs`, `accelerateOnPlayerAttack`, `trackUntilRelease` | Read the current frame signal only until release; clamp added charge duration to the declared maximum and never reduce the approved telegraph. |
| `healPulseMs`, `speedBuff`, `cadenceSequence`, `pullY`, `pullOppositeCharge` | Apply bounded support/force effects from the attachment/zone update; healing caps at max health, speed/cadence never stack, displacement caps at 90 px/s. |
| `historyIndex`, `leadMs`, `axisLock`, `lockAfterTelegraph`, `lateralStep` | Resolve from the frozen target/history snapshot; no retargeting after release unless the primitive is explicitly bounded homing. |

Use this ID-independent dispatch in `spawnHostileActionEntities`:

```js
const ACTION_PARAM_HANDLERS = Object.freeze({
  aimed: spawnAimedEntities,
  spread: spawnSpreadEntities,
  radial: spawnRadialEntities,
  curve: spawnCurveEntities,
  return: spawnReturnEntities,
  split: spawnSplitEntities,
  homing: spawnHomingEntities,
  beam: spawnBeamEntities,
  zone: spawnZoneEntities,
  charge: spawnChargeEntities,
  attachment: spawnAttachmentEntities,
  wall: spawnWallEntities
});

const authoredContext = {
  ...context,
  player: context.frame.player,
  sources: context.frame.sources ?? [],
  projectiles: context.frame.projectiles,
  params: action.params,
  world: { width: 800, height: 600 }
};
if (missingRequiredRelatedEntity(action.params, authoredContext)) return [];
const targets = resolveActionTargets(action.params.targetRule ?? 'snapshot', authoredContext);
if (action.params.requiresAliveTag && !hasLiveTag(context.state, action.params.requiresAliveTag, context.frame.projectiles)) return [];
const origins = Number.isInteger(action.params.spawnFromSplitChild)
  ? resolveSplitChildOrigins(action.params.spawnFromSplitChild, context)
  : resolveAuthoredOrigins(action.params.originRule ?? 'source', context);
const entities = origins.flatMap((origin) => {
  const sourceProxy = sourceAtPoint(context.source, origin);
  const spawnContext = { ...context, source: sourceProxy };
  const routedTargets = action.primitive === 'zone' && ['charge_trail', 'charge_turns'].includes(action.params.originRule)
    ? [origin]
    : targets;
  return ACTION_PARAM_HANDLERS[action.primitive]({ action, targets: routedTargets, context: spawnContext });
});
expandMirroredPair(entities, action.params, context.director);
applySharedModifiers(entities, action.params, context);
allocateActionDamage(entities, context.source.damage * action.damageShare, action.maxHits, action.params.childCount ?? 0);
return entities;

function hasLiveTag(state, tag, projectiles) {
  if (!state.liveTags.includes(tag)) return false;
  return projectiles.some((entity) => entity.hostileAttack && entity.castId === state.castId && entity.tag === tag && !entity.removed && entity.remainingHealth !== 0);
}

function missingRequiredRelatedEntity(params, context) {
  const live = context.projectiles.filter((entity) => entity.hostileAttack && !entity.removed);
  if (Number.isInteger(params.spawnFromSplitChild)) {
    return !live.some((entity) => entity.castId === context.state.castId && entity.attackEntityId.endsWith(`-child-${params.spawnFromSplitChild}`));
  }
  if (params.followWall) return !live.some((entity) => entity.castId === context.state.castId && entity.primitive === 'wall');
  if (params.requireOpenWallGap) return !live.some((entity) => entity.primitive === 'wall');
  return false;
}

function expandMirroredPair(entities, params, director) {
  if (!params.mirroredPair) return;
  const mirrors = entities.map((entity) => ({
    ...entity,
    attackEntityId: `hae-${director.nextEntityId++}`,
    angularVelocity: -(entity.angularVelocity ?? 0),
    trail: [],
    collisionShapes: []
  }));
  entities.push(...mirrors);
}

function sourceAtPoint(source, point) {
  return {
    ...source,
    x: point.x - (source.width ?? 0) / 2,
    y: point.y - (source.height ?? 0) / 2
  };
}

function applySharedModifiers(entities, params, context) {
  for (let index = 0; index < entities.length; index += 1) {
    const entity = entities[index];
    entity.params = params;
    entity.trail = [];
    entity.sourceDamage = context.source.damage;
    entity.targetSnapshot = { ...context.state.targetSnapshot };
    entity.path = buildBoundedPath(params, context).slice(0, 8);
    entity.segmentIndex = 0;
    if (params.lateralStep) {
      const speed = Math.max(1, Math.hypot(entity.vx, entity.vy));
      entity.x += -entity.vy / speed * params.lateralStep;
      entity.y += entity.vx / speed * params.lateralStep;
    }
    if (entity.primitive === 'charge' && params.actionPulseScale) {
      entity.lifeMs += clamp((context.frame.timeState.actionPulseMs ?? 0) * params.actionPulseScale, 0, params.maxExtraDurationMs ?? 0);
    }
    entity.pierceWalls = clamp(params.pierce ?? 0, 0, 2);
    if (entity.tag) context.state.liveTags = [...new Set([...context.state.liveTags, entity.tag])].slice(-8);
  }
}

function resolveAuthoredOrigins(rule, context) {
  const source = getCenter(context.source);
  if (rule === 'source' || rule === 'fixed') return [source];
  if (rule === 'history_recent') return [{ ...(context.state.history.at(-1) ?? source) }];
  if (rule === 'edge_top') return [{ x: context.state.targetSnapshot.x, y: -20 }];
  if (rule === 'edge_bottom') return [{ x: context.state.targetSnapshot.x, y: 620 }];
  const related = context.frame.projectiles.filter((entity) => entity.hostileAttack && entity.castId === context.state.castId && !entity.removed);
  if (rule === 'charge_end') return [getCenter(related.find((entity) => entity.primitive === 'charge') ?? context.source)];
  if (rule === 'charge_trail' || rule === 'charge_turns') {
    const charge = related.find((entity) => entity.primitive === 'charge');
    return (charge?.trail?.length ? charge.trail : [source]).slice(rule === 'charge_turns' ? -3 : -8).map((point) => ({ ...point }));
  }
  if (rule === 'world_bounce') return [getCenter(related.find((entity) => entity.bounced || entity.motionPhase === 'return') ?? context.source)];
  return [source];
}

function resolveSplitChildOrigins(childIndex, context) {
  const child = context.frame.projectiles.find((entity) => entity.hostileAttack && entity.castId === context.state.castId && !entity.removed && entity.attackEntityId.endsWith(`-child-${childIndex}`));
  return child ? [getCenter(child)] : [];
}

function buildBoundedPath(params, context) {
  let points = [];
  if (params.pathRule === 'recorded_player_segment' || params.recordPath || params.reverseRecordedPath) {
    points = context.state.history.map((point) => ({ ...point }));
  } else if ((params.segments ?? 0) > 1) {
    const start = getCenter(context.source);
    const end = context.state.targetSnapshot;
    points = Array.from({ length: Math.min(8, params.segments) }, (_, index) => {
      const ratio = (index + 1) / params.segments;
      return { x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio + (index % 2 === 0 ? -1 : 1) * (params.zigzagOffset ?? 0) };
    });
  }
  if (params.reverseRecordedPath) points.reverse();
  if (params.mirrorX) points = points.map((point) => ({ x: (context.world?.width ?? 800) - point.x, y: point.y }));
  return points.slice(-8);
}

function advanceBoundedPath(entity, deltaSeconds) {
  if (!entity.path?.length || entity.segmentIndex >= entity.path.length) return false;
  let remaining = Math.max(1, Math.hypot(entity.vx, entity.vy)) * deltaSeconds;
  let center = getCenter(entity);
  while (remaining > 0 && entity.segmentIndex < entity.path.length) {
    const target = entity.path[entity.segmentIndex];
    const delta = { x: target.x - center.x, y: target.y - center.y };
    const distance = Math.hypot(delta.x, delta.y);
    if (distance <= remaining) {
      center = { ...target };
      remaining -= distance;
      entity.segmentIndex += 1;
    } else {
      center.x += delta.x / distance * remaining;
      center.y += delta.y / distance * remaining;
      remaining = 0;
    }
  }
  entity.x = center.x - entity.width / 2;
  entity.y = center.y - entity.height / 2;
  return true;
}

function applyOneWorldBounce(entity) {
  if (!entity.params.bounceAtWorldEdge || entity.bounced) return;
  let bounced = false;
  if (entity.x <= 0 || entity.x + entity.width >= 800) { entity.vx *= -1; entity.x = clamp(entity.x, 0, 800 - entity.width); bounced = true; }
  if (entity.y <= 0 || entity.y + entity.height >= 600) { entity.vy *= -1; entity.y = clamp(entity.y, 0, 600 - entity.height); bounced = true; }
  if (bounced) entity.bounced = true;
}

```

In `updateHostileAttackEntity`, replace its unconditional position increment with the bounded authored path and one-bounce routing; this is the only projectile-motion addition made after Task 4:

```js
if (!entity.expired && !advanceBoundedPath(entity, deltaSeconds)) {
  entity.x += entity.vx * deltaSeconds;
  entity.y += entity.vy * deltaSeconds;
}
applyOneWorldBounce(entity);
```

In `enemy-ai-system.js`, apply the temporary movement multiplier at the single shared speed calculation so support movement remains intact and no firing branch is re-enabled:

```js
enemy.hostileSpeedBuffMs = Math.max(0, (enemy.hostileSpeedBuffMs ?? 0) - deltaMs);
if (enemy.hostileSpeedBuffMs === 0) enemy.hostileSpeedBuff = 0;
const hostileSpeedMultiplier = 1 + clamp(enemy.hostileSpeedBuff ?? 0, 0, 0.2);
const speed = enemy.speed
  * getSlowFactor(enemy, deltaMs)
  * getFamilySpeedMultiplier(enemy, timeState)
  * hostileSpeedMultiplier;
```

The director decrements `attackCadenceMs` once per source at the top of `updateSource`, resets `attackCadenceScale` to `1` when it reaches zero, and multiplies only the next post-cast cooldown by the clamped scale. A `trackUntilRelease` action rebuilds its telegraph from the current player center while preserving telegraph age; it freezes that last center at release.

- [ ] **Step 4: Add compact, readable data helpers**

Immediately before `PROFILE_DEFINITIONS`, add these exact private helpers; all chapter snippets below use them:

```js
const action = (primitive, counterKind, visualKind, damageShare, params, atMs = 0, maxHits = 1) => defineAction({
  atMs, primitive, counterKind, visualKind, damageShare, maxHits, params
});
const pattern = (id, telegraphMs, recoverMs, threatCost, telegraph, actions, options = {}) => definePattern({
  id, telegraphMs, recoverMs, threatCost, telegraph, actions,
  repeatTelegraphScale: options.repeatTelegraphScale,
  fullScreen: options.fullScreen,
  trigger: options.trigger
});
const profile = (id, name, boss, rotation, patterns, phases = []) => defineAttackProfile({
  id, name, boss, rotation, patterns, phases
});
```

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `node --test tests/hostile-attack-data.test.mjs tests/hostile-attack-system.test.mjs`

Expected: PASS for all selectors, triggers, attachments, and prior primitives.

- [ ] **Step 6: Commit the authored vocabulary**

```bash
git add js/game/hostile-attack-data.js js/game/hostile-attack-system.js js/game/enemy-ai-system.js tests/hostile-attack-system.test.mjs tests/enemy-ai.test.mjs
git commit -m "feat: add authored hostile attack vocabulary"
```

### Task 10: Chapter 1 — 藤冠狩庭

**Files:**
- Create: `tests/hostile-attack-chapters.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `tests/enemy-ai.test.mjs`

- [ ] **Step 1: Write failing identity and Boss-phase tests**

Create `tests/hostile-attack-chapters.test.mjs` with reusable assertions, then lock the exact four IDs and attack names:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOSTILE_ATTACK_PROFILES } from '../js/game/hostile-attack-data.js';

function assertChapter(rows) {
  for (const [id, name, rotation, counters] of rows) {
    const profile = HOSTILE_ATTACK_PROFILES[id];
    assert.ok(profile, id);
    assert.equal(profile.name, name);
    assert.deepEqual(profile.rotation, rotation);
    const actualCounters = [...new Set(Object.values(profile.patterns).flatMap((entry) => entry.actions.map((action) => action.counterKind)))];
    assert.deepEqual(new Set(actualCounters), new Set(counters), id);
  }
}

test('chapter 1 teaches charge/leaf/spore before the three-beat boss exam', () => {
  assertChapter([
    ['thorn_hound', '棘跃扑杀', ['leap_sprout'], ['dodge', 'reposition']],
    ['vine_duelist', '藤影剪步', ['cross_cut'], ['parry']],
    ['spore_chanter', '孢囊接力', ['spore_pass'], ['parry', 'reposition']],
    ['rhythm_gatekeeper', '三拍围猎', ['needle_rain', 'vine_cross', 'thorn_wall'], ['parry', 'dodge', 'reposition']]
  ]);
  assert.deepEqual(HOSTILE_ATTACK_PROFILES.rhythm_gatekeeper.phases.map((phase) => phase.rotation.length), [1, 2, 3]);
});
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `node --test tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `thorn_hound` is absent.

- [ ] **Step 3: Add the exact four authored profiles**

Insert before the registry creation:

```js
PROFILE_DEFINITIONS.push(
  profile('thorn_hound', '棘跃扑杀', false, ['leap_sprout'], [
    pattern('leap_sprout', 700, 980, 3, { kind: 'path', color: '#78ef8f' }, [
      action('charge', 'dodge', 'thorn_leap', 0.55, { speed: 420, durationMs: 460, width: 30, targetRule: 'snapshot', trailEveryMs: 0 }),
      action('zone', 'reposition', 'sprout_line', 0.45, { shape: 'line', radius: 22, activeMs: 1200, pulseMs: 400, targetRule: 'snapshot', originRule: 'charge_end' }, 420, 3)
    ])
  ]),
  profile('vine_duelist', '藤影剪步', false, ['cross_cut'], [
    pattern('cross_cut', 560, 760, 2, { kind: 'cone', color: '#7ffcff' }, [
      action('spread', 'parry', 'hollow_leaf_blade', 1, { count: 2, spread: 1.12, speed: 330, lifeMs: 2200, size: 10, targetRule: 'snapshot', lateralStep: 48 })
    ])
  ]),
  profile('spore_chanter', '孢囊接力', false, ['spore_pass'], [
    pattern('spore_pass', 720, 1500, 3, { kind: 'circle', color: '#a8ff70' }, [
      action('attachment', 'parry', 'hollow_spore_seed', 0.25, { attachmentKind: 'spore', health: 12, armMs: 0, activeMs: 4200, radius: 15, targetRule: 'nearest_ally', tag: 'spore_host' }),
      action('radial', 'reposition', 'spore_bloom', 0.75, { count: 6, gapRadians: 0.86, speed: 165, lifeMs: 1800, size: 9, requiresAliveTag: 'spore_host', requiresTagEvent: 'host_lost', targetRule: 'snapshot' }, 4200)
    ])
  ]),
  profile('rhythm_gatekeeper', '三拍围猎', true, ['needle_rain', 'vine_cross', 'thorn_wall'], [
    pattern('needle_rain', 800, 760, 3, { kind: 'cone', color: '#7ffcff' }, [
      action('spread', 'parry', 'crown_needles', 1, { count: 7, spread: 1.25, speed: 315, lifeMs: 2400, size: 8, targetRule: 'snapshot' })
    ]),
    pattern('vine_cross', 840, 900, 3, { kind: 'lane', color: '#ff6b45' }, [
      action('beam', 'dodge', 'cross_vines', 1, { length: 900, width: 18, activeMs: 420, targetRule: 'axis', cross: true })
    ]),
    pattern('thorn_wall', 900, 1150, 4, { kind: 'wall', color: '#b86cff', safeGap: 84 }, [
      action('wall', 'reposition', 'crown_thorn_wall', 1, { direction: 'left', speed: 92, thickness: 30, gapSize: 84, activeMs: 5200, targetRule: 'lane' })
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.67, rotation: ['needle_rain'] },
    { minHealthRatio: 0.34, rotation: ['needle_rain', 'vine_cross'] },
    { minHealthRatio: 0, rotation: ['needle_rain', 'vine_cross', 'thorn_wall'] }
  ])
);
```

- [ ] **Step 4: Prove the migration gate prevents old family/Boss volleys**

Add an enemy-AI test that runs a profiled chapter-1 minion and Boss past both old cooldowns, runs the director, and asserts every emitted entity has `hostileAttack === true` and the expected `profileId`; assert no entity has only `familyMechanic`/`timeRule` metadata.

Also attach a spore to a fixed ally, call `onSourceDefeated` for that ally, advance one director frame, and assert the bloom fires before its 4200 ms timeout and nearby living allies heal no higher than `maxHealth`. Repeat after destroying the spore seed and assert no bloom/heal occurs.

- [ ] **Step 5: Run chapter and integration tests and verify GREEN**

Run: `node --test tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/enemy-ai.test.mjs`

Expected: PASS for four chapter-1 identities, phase sequence, and no double-fire.

- [ ] **Step 6: Commit chapter 1**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-chapters.test.mjs tests/enemy-ai.test.mjs
git commit -m "feat: author thorn court attacks"
```

### Task 11: Chapter 2 — 翠核眷族

**Files:**
- Modify: `tests/hostile-attack-chapters.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `tests/hostile-attack-system.test.mjs`

- [ ] **Step 1: Add the failing chapter contract**

```js
test('chapter 2 teaches rings/pods/tethers before the afterimage boss exam', () => {
  assertChapter([
    ['bark_colossus', '年轮震荡', ['growth_rings'], ['reposition']],
    ['rebirth_pod', '根爆遗蜕', ['death_pod'], ['parry', 'reposition']],
    ['sap_caretaker', '树液牵引', ['sap_tether'], ['dodge']],
    ['forest_guardian', '生命残像', ['present_crown', 'past_crown'], ['parry', 'dodge']]
  ]);
});
```

- [ ] **Step 2: Run focused test and verify RED**

Run: `node --test --test-name-pattern="chapter 2" tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `bark_colossus` is absent.

- [ ] **Step 3: Add the exact four profiles**

```js
PROFILE_DEFINITIONS.push(
  profile('bark_colossus', '年轮震荡', false, ['growth_rings'], [
    pattern('growth_rings', 760, 1350, 3, { kind: 'circle', color: '#b86cff' }, [
      action('zone', 'reposition', 'growth_ring', 1, { shape: 'ring', radius: 46, radiusStep: 54, activeMs: 1350, pulseMs: 450, targetRule: 'current' }, 0, 3)
    ])
  ]),
  profile('rebirth_pod', '根爆遗蜕', false, ['death_pod'], [
    pattern('death_pod', 720, 300, 3, { kind: 'circle', color: '#a8ff70' }, [
      action('attachment', 'parry', 'rebirth_seed', 0.2, { attachmentKind: 'pod', health: 18, armMs: 900, activeMs: 2200, radius: 18, targetRule: 'current', tag: 'rebirth_pod' }),
      action('radial', 'reposition', 'root_cross', 0.8, { count: 4, gapRadians: 0, speed: 0, lifeMs: 700, size: 20, requiresAliveTag: 'rebirth_pod', targetRule: 'current', cardinal: true }, 900)
    ], { trigger: { type: 'source_death' } })
  ]),
  profile('sap_caretaker', '树液牵引', false, ['sap_tether'], [
    pattern('sap_tether', 700, 1200, 3, { kind: 'line', color: '#ff6b45' }, [
      action('attachment', 'dodge', 'sap_tether_node', 0.25, { attachmentKind: 'tether', health: 16, armMs: 0, activeMs: 2600, radius: 13, targetRule: 'lowest_health_ally', tag: 'sap_tether' }),
      action('beam', 'dodge', 'sap_damage_line', 0.75, { width: 14, activeMs: 2200, targetRule: 'lowest_health_ally', healPulseMs: 500, requiresAliveTag: 'sap_tether' })
    ])
  ]),
  profile('forest_guardian', '生命残像', true, ['present_crown', 'past_crown'], [
    pattern('present_crown', 820, 900, 3, { kind: 'cone', color: '#7ffcff' }, [
      action('spread', 'parry', 'present_leaf_crown', 1, { count: 5, spread: 1.05, speed: 300, lifeMs: 2400, size: 9, targetRule: 'snapshot' })
    ]),
    pattern('past_crown', 900, 1180, 4, { kind: 'path', color: '#ff6b45' }, [
      action('spread', 'parry', 'present_leaf_crown', 0.5, { count: 4, spread: 0.9, speed: 310, lifeMs: 2400, size: 9, targetRule: 'snapshot' }),
      action('spread', 'dodge', 'afterimage_crown', 0.5, { count: 4, spread: 0.72, speed: 245, lifeMs: 2700, size: 12, targetRule: 'history_oldest', originRule: 'history_recent' }, 280)
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.5, rotation: ['present_crown'] },
    { minHealthRatio: 0, rotation: ['present_crown', 'past_crown'] }
  ])
);
```

- [ ] **Step 4: Add lifecycle tests for source-death pod and tether endpoint destruction**

Assert `onSourceDefeated` starts `death_pod`, destroying `rebirth_pod` before 900 ms suppresses `root_cross`, and destroying `sap_tether` immediately stops healing and beam collision.

- [ ] **Step 5: Run chapter and lifecycle tests and verify GREEN**

Run: `node --test tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/combat-resource.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit chapter 2**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs
git commit -m "feat: author verdant core attacks"
```

### Task 12: Chapter 3 — 日冕阵列

**Files:**
- Modify: `tests/hostile-attack-chapters.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `tests/hostile-attack-system.test.mjs`

- [ ] **Step 1: Add the failing chapter contract**

```js
test('chapter 3 teaches locked beams/ricochets/petals before the solar-grid boss exam', () => {
  assertChapter([
    ['sunline_acolyte', '日线裁决', ['sunline'], ['dodge']],
    ['heliostat_wisp', '棱镜折返', ['prism_return'], ['parry', 'dodge']],
    ['flare_bloom', '耀斑花开', ['flare_petals'], ['parry', 'reposition']],
    ['solar_sniper_array', '旋转日冕格', ['solar_lines', 'rotating_grid'], ['dodge', 'reposition']]
  ]);
});
```

- [ ] **Step 2: Run focused test and verify RED**

Run: `node --test --test-name-pattern="chapter 3" tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `sunline_acolyte` is absent.

- [ ] **Step 3: Add the exact four profiles**

```js
PROFILE_DEFINITIONS.push(
  profile('sunline_acolyte', '日线裁决', false, ['sunline'], [
    pattern('sunline', 640, 1250, 3, { kind: 'line', color: '#ff6b45' }, [
      action('beam', 'dodge', 'sunline_beam', 1, { length: 980, width: 13, activeMs: 260, targetRule: 'snapshot', lockAfterTelegraph: true })
    ])
  ]),
  profile('heliostat_wisp', '棱镜折返', false, ['prism_return'], [
    pattern('prism_return', 580, 980, 2, { kind: 'path', color: '#7ffcff' }, [
      action('return', 'parry', 'hollow_prism_outbound', 0.45, { speed: 280, returnAfterMs: 620, returnSpeed: 335, lifeMs: 2100, size: 11, targetRule: 'snapshot', bounceAtWorldEdge: true }),
      action('return', 'dodge', 'solid_prism_return', 0.55, { speed: 280, returnAfterMs: 620, returnSpeed: 335, lifeMs: 2100, size: 13, targetRule: 'current', originRule: 'world_bounce' }, 620)
    ])
  ]),
  profile('flare_bloom', '耀斑花开', false, ['flare_petals'], [
    pattern('flare_petals', 720, 1450, 3, { kind: 'circle', color: '#b86cff' }, [
      action('attachment', 'parry', 'hollow_flare_orb', 0.2, { attachmentKind: 'mine', health: 14, armMs: 700, activeMs: 2600, radius: 16, targetRule: 'snapshot', tag: 'flare_core' }),
      action('zone', 'reposition', 'flare_petal_zone', 0.8, { shape: 'petals', radius: 72, activeMs: 1500, pulseMs: 500, petals: 6, requiresAliveTag: 'flare_core', targetRule: 'snapshot' }, 700, 3)
    ])
  ]),
  profile('solar_sniper_array', '旋转日冕格', true, ['solar_lines', 'rotating_grid'], [
    pattern('solar_lines', 820, 900, 3, { kind: 'lane', color: '#ff6b45' }, [
      action('beam', 'dodge', 'solar_lane_beam', 1, { length: 980, width: 12, activeMs: 320, targetRule: 'lane', lineCount: 3, safeLane: 1 })
    ]),
    pattern('rotating_grid', 920, 1280, 4, { kind: 'wall', color: '#b86cff', safeGap: 78 }, [
      action('beam', 'dodge', 'rotating_corona_ray', 0.5, { length: 980, width: 15, activeMs: 1000, targetRule: 'axis', angularVelocity: 0.62 }),
      action('zone', 'reposition', 'corona_safe_sector', 0.5, { shape: 'sector_complement', radius: 520, activeMs: 1000, pulseMs: 500, safeGap: 78, targetRule: 'current' }, 180, 2)
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.52, rotation: ['solar_lines'] },
    { minHealthRatio: 0, rotation: ['solar_lines', 'rotating_grid'] }
  ])
);
```

- [ ] **Step 4: Test target lock and counter transition**

Assert moving the player after a sunline telegraph does not move its beam; assert the prism outbound entity is parryable while the return entity is not; assert destroying the flare core prevents all six petal zones.

- [ ] **Step 5: Run chapter and primitive tests and verify GREEN**

Run: `node --test tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/combat-resource.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit chapter 3**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs
git commit -m "feat: author solar array attacks"
```

### Task 13: Chapter 4 — 热债账庭

**Files:**
- Modify: `tests/hostile-attack-chapters.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `tests/hostile-attack-system.test.mjs`
- Modify: `tests/combat-resource.test.mjs`

- [ ] **Step 1: Add the failing chapter contract**

```js
test('chapter 4 teaches action heat/shield debt/attack rings before Helion clears the debt', () => {
  assertChapter([
    ['cinder_debtor', '催债冲刺', ['debt_charge'], ['dodge', 'reposition']],
    ['furnace_guard', '炉门反冲', ['furnace_recoil'], ['dodge']],
    ['heat_auditor', '热税刻印', ['tax_ring'], ['reposition']],
    ['helion', '热债清算', ['heat_meter', 'furnace_gate', 'debt_clear'], ['dodge', 'reposition']]
  ]);
});
```

- [ ] **Step 2: Run focused test and verify RED**

Run: `node --test --test-name-pattern="chapter 4" tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `cinder_debtor` is absent.

- [ ] **Step 3: Add the exact four profiles**

```js
PROFILE_DEFINITIONS.push(
  profile('cinder_debtor', '催债冲刺', false, ['debt_charge'], [
    pattern('debt_charge', 700, 1050, 3, { kind: 'path', color: '#ff6b45' }, [
      action('charge', 'dodge', 'debt_dash', 0.65, { speed: 390, durationMs: 460, maxExtraDurationMs: 260, actionPulseScale: 0.35, width: 28, targetRule: 'snapshot', trailEveryMs: 120 }),
      action('zone', 'reposition', 'short_fire_track', 0.35, { shape: 'trail', radius: 18, activeMs: 720, pulseMs: 360, targetRule: 'fixed', originRule: 'charge_trail' }, 120, 2)
    ], { trigger: { type: 'action_pulse', threshold: 1 } })
  ]),
  profile('furnace_guard', '炉门反冲', false, ['furnace_recoil'], [
    pattern('furnace_recoil', 620, 1200, 3, { kind: 'cone', color: '#ff6b45' }, [
      action('attachment', 'dodge', 'furnace_shield', 0, { attachmentKind: 'shield', health: 28, armMs: 0, activeMs: 2400, radius: 24, targetRule: 'fixed', tag: 'furnace_shield' }),
      action('spread', 'dodge', 'recoil_flame', 1, { count: 5, spread: 1.35, speed: 225, lifeMs: 1500, size: 15, targetRule: 'snapshot', requiresAliveTag: 'furnace_shield' }, 300)
    ], { trigger: { type: 'shield_absorb', threshold: 10 } })
  ]),
  profile('heat_auditor', '热税刻印', false, ['tax_ring'], [
    pattern('tax_ring', 760, 1450, 3, { kind: 'circle', color: '#b86cff' }, [
      action('zone', 'reposition', 'shrinking_debt_ring', 1, { shape: 'shrinking_ring', radius: 110, endRadius: 34, activeMs: 1200, pulseMs: 400, targetRule: 'snapshot', accelerateOnPlayerAttack: true }, 0, 3)
    ], { trigger: { type: 'player_attack', threshold: 1 } })
  ]),
  profile('helion', '热债清算', true, ['heat_meter', 'furnace_gate', 'debt_clear'], [
    pattern('heat_meter', 800, 760, 2, { kind: 'cone', color: '#ff6b45' }, [
      action('spread', 'dodge', 'heat_receipt', 1, { count: 4, spread: 1.05, speed: 245, lifeMs: 2100, size: 13, targetRule: 'predicted', leadMs: 260 })
    ], { trigger: { type: 'action_pulse', threshold: 1 } }),
    pattern('furnace_gate', 880, 980, 3, { kind: 'lane', color: '#ff6b45' }, [
      action('beam', 'dodge', 'furnace_door', 1, { length: 980, width: 24, activeMs: 460, targetRule: 'lane', lineCount: 2, safeLane: 1 })
    ]),
    pattern('debt_clear', 920, 1300, 4, { kind: 'wall', color: '#b86cff', safeGap: 92 }, [
      action('radial', 'dodge', 'debt_core_ring', 0.55, { count: 12, gapRadians: 0.78, speed: 220, lifeMs: 2600, size: 12, targetRule: 'snapshot' }),
      action('wall', 'reposition', 'cooling_gap_wall', 0.45, { direction: 'left', speed: 76, thickness: 34, gapSize: 92, activeMs: 4800, targetRule: 'lane' }, 220)
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.67, rotation: ['heat_meter'] },
    { minHealthRatio: 0.34, rotation: ['heat_meter', 'furnace_gate'] },
    { minHealthRatio: 0, rotation: ['heat_meter', 'furnace_gate', 'debt_clear'] }
  ])
);
```

- [ ] **Step 4: Test action-pulse, absorbed-shield, and early-ring triggers**

Use exact `timeState` values to assert no cast below the threshold, one cast at the threshold, shield charge increases only through `recordSourceHit({ absorbedByShield: true })`, and a player attack shortens the tax-ring remaining time without shrinking its initial 760 ms telegraph.

- [ ] **Step 5: Run chapter/combat tests and verify GREEN**

Run: `node --test tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/combat-resource.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit chapter 4**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/combat-resource.test.mjs
git commit -m "feat: author heat debt attacks"
```

### Task 14: Chapter 5 — 第七锚群

**Files:**
- Modify: `tests/hostile-attack-chapters.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `tests/hostile-attack-system.test.mjs`

- [ ] **Step 1: Add the failing chapter contract**

```js
test('chapter 5 teaches tracks/double-speed spears/tethers before the seven-anchor replay', () => {
  assertChapter([
    ['anchor_skater', '锚轨横切', ['anchor_track'], ['reposition', 'dodge']],
    ['echo_lancer', '双速锚矛', ['double_spear'], ['parry', 'dodge']],
    ['mooring_warden', '系泊缆索', ['mooring_cable'], ['parry', 'dodge']],
    ['seventh_anchor', '七锚回放', ['seven_lines', 'delayed_replay'], ['parry', 'dodge']]
  ]);
});
```

- [ ] **Step 2: Run focused test and verify RED**

Run: `node --test --test-name-pattern="chapter 5" tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `anchor_skater` is absent.

- [ ] **Step 3: Add the exact four profiles**

```js
PROFILE_DEFINITIONS.push(
  profile('anchor_skater', '锚轨横切', false, ['anchor_track'], [
    pattern('anchor_track', 720, 1100, 3, { kind: 'path', color: '#b86cff' }, [
      action('attachment', 'reposition', 'anchor_rail', 0.25, { attachmentKind: 'anchor', health: 16, armMs: 0, activeMs: 2300, radius: 14, targetRule: 'snapshot', tag: 'anchor_rail' }),
      action('charge', 'dodge', 'rail_skate_out', 0.4, { speed: 430, durationMs: 420, width: 26, targetRule: 'snapshot', requiresAliveTag: 'anchor_rail' }, 280),
      action('return', 'dodge', 'rail_skate_back', 0.35, { speed: 430, returnAfterMs: 420, returnSpeed: 470, lifeMs: 1200, size: 24, targetRule: 'snapshot', requiresAliveTag: 'anchor_rail' }, 700)
    ])
  ]),
  profile('echo_lancer', '双速锚矛', false, ['double_spear'], [
    pattern('double_spear', 570, 980, 2, { kind: 'line', color: '#7ffcff' }, [
      action('aimed', 'parry', 'hollow_fast_anchor_spear', 0.45, { speed: 430, lifeMs: 1900, size: 8, targetRule: 'snapshot' }),
      action('aimed', 'dodge', 'solid_slow_anchor_spear', 0.55, { speed: 210, lifeMs: 3000, size: 15, targetRule: 'snapshot' }, 240)
    ])
  ]),
  profile('mooring_warden', '系泊缆索', false, ['mooring_cable'], [
    pattern('mooring_cable', 720, 1320, 3, { kind: 'circle', color: '#7ffcff' }, [
      action('attachment', 'parry', 'hollow_mooring_anchor', 0.2, { attachmentKind: 'anchor', health: 20, armMs: 0, activeMs: 3000, radius: 15, targetRule: 'fixed', tag: 'mooring_anchor' }),
      action('beam', 'dodge', 'rotating_mooring_cable', 0.8, { width: 12, activeMs: 2400, targetRule: 'nearest_ally', angularVelocity: 0.85, requiresAliveTag: 'mooring_anchor' })
    ])
  ]),
  profile('seventh_anchor', '七锚回放', true, ['seven_lines', 'delayed_replay'], [
    pattern('seven_lines', 820, 920, 3, { kind: 'lane', color: '#7ffcff' }, [
      action('spread', 'parry', 'seven_hollow_marks', 1, { count: 7, spread: 1.48, speed: 345, lifeMs: 2400, size: 8, targetRule: 'snapshot' })
    ]),
    pattern('delayed_replay', 920, 1350, 4, { kind: 'path', color: '#ff6b45' }, [
      action('spread', 'parry', 'anchor_first_echo', 0.4, { count: 7, spread: 1.48, speed: 330, lifeMs: 2400, size: 8, targetRule: 'snapshot' }),
      action('spread', 'dodge', 'anchor_slow_replay', 0.6, { count: 7, spread: 1.48, speed: 180, lifeMs: 3400, size: 14, targetRule: 'snapshot' }, 520)
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.55, rotation: ['seven_lines'] },
    { minHealthRatio: 0, rotation: ['seven_lines', 'delayed_replay'] }
  ])
);
```

- [ ] **Step 4: Test anchor destruction and seven-delay determinism**

Destroy each tagged anchor before its dependent action and assert the charge/cable is suppressed and budget returns. Advance the Boss in fixed 40 ms steps twice and assert identical entity angles, `atMs` order, and cast IDs modulo the director's reset.

- [ ] **Step 5: Run chapter and lifecycle tests and verify GREEN**

Run: `node --test tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/combat-resource.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit chapter 5**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs
git commit -m "feat: author seventh anchor attacks"
```

### Task 15: Chapter 6 — 忆潮鲸群

**Files:**
- Modify: `tests/hostile-attack-chapters.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `tests/hostile-attack-system.test.mjs`

- [ ] **Step 1: Add the failing chapter contract**

```js
test('chapter 6 teaches recorded movement/stops/routes before the reverse-tide boss exam', () => {
  assertChapter([
    ['memory_fry', '迟影追游', ['delayed_swim'], ['dodge']],
    ['recall_scribe', '三刻回忆弹', ['three_stops'], ['parry']],
    ['archive_maw', '路径封存', ['archive_route'], ['reposition']],
    ['mnemosyne', '潮汐回卷', ['record_tide', 'reverse_tide', 'mirror_tide'], ['parry', 'dodge', 'reposition']]
  ]);
});
```

- [ ] **Step 2: Run focused test and verify RED**

Run: `node --test --test-name-pattern="chapter 6" tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `memory_fry` is absent.

- [ ] **Step 3: Add the exact four profiles**

```js
PROFILE_DEFINITIONS.push(
  profile('memory_fry', '迟影追游', false, ['delayed_swim'], [
    pattern('delayed_swim', 620, 1150, 2, { kind: 'path', color: '#ff6b45' }, [
      action('charge', 'dodge', 'memory_route_charge', 1, { speed: 320, durationMs: 760, width: 24, targetRule: 'history_oldest', pathRule: 'recorded_player_segment' })
    ])
  ]),
  profile('recall_scribe', '三刻回忆弹', false, ['three_stops'], [
    pattern('three_stops', 580, 1080, 2, { kind: 'line', color: '#7ffcff' }, [
      action('aimed', 'parry', 'oldest_memory_bolt', 0.34, { speed: 265, lifeMs: 2600, size: 9, targetRule: 'history_three_stops', historyIndex: 0 }),
      action('aimed', 'parry', 'middle_memory_bolt', 0.33, { speed: 285, lifeMs: 2400, size: 9, targetRule: 'history_three_stops', historyIndex: 1 }, 180),
      action('aimed', 'parry', 'recent_memory_bolt', 0.33, { speed: 305, lifeMs: 2200, size: 9, targetRule: 'history_three_stops', historyIndex: 2 }, 360)
    ])
  ]),
  profile('archive_maw', '路径封存', false, ['archive_route'], [
    pattern('archive_route', 740, 1480, 3, { kind: 'path', color: '#b86cff' }, [
      action('attachment', 'reposition', 'memory_route_mines', 0.25, { attachmentKind: 'mine', health: 10, armMs: 450, activeMs: 2800, radius: 14, targetRule: 'history_three_stops', spawnAtEachHistoryPoint: true, tag: 'archive_route' }),
      action('zone', 'reposition', 'ordered_memory_blast', 0.75, { shape: 'circle', radius: 42, activeMs: 1200, pulseMs: 400, orderFromHistory: true, requiresAliveTag: 'archive_route', targetRule: 'history_three_stops' }, 450, 3)
    ])
  ]),
  profile('mnemosyne', '潮汐回卷', true, ['record_tide', 'reverse_tide', 'mirror_tide'], [
    pattern('record_tide', 800, 820, 3, { kind: 'path', color: '#7ffcff' }, [
      action('spread', 'parry', 'recording_wave', 1, { count: 5, spread: 1.12, speed: 235, lifeMs: 2800, size: 9, targetRule: 'history_recent', recordPath: true })
    ]),
    pattern('reverse_tide', 880, 1040, 3, { kind: 'path', color: '#ff6b45' }, [
      action('return', 'dodge', 'reverse_memory_wave', 1, { speed: 220, returnAfterMs: 520, returnSpeed: 310, lifeMs: 2600, size: 13, targetRule: 'history_oldest', reverseRecordedPath: true })
    ]),
    pattern('mirror_tide', 940, 1320, 4, { kind: 'wall', color: '#b86cff', safeGap: 88 }, [
      action('spread', 'parry', 'memory_mirror_wave', 0.45, { count: 6, spread: 1.35, speed: 250, lifeMs: 2800, size: 9, targetRule: 'history_recent', mirrorX: true }),
      action('zone', 'reposition', 'tidal_memory_floor', 0.55, { shape: 'ordered_lanes', radius: 54, activeMs: 1500, pulseMs: 500, targetRule: 'history_three_stops' }, 260, 3)
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.67, rotation: ['record_tide'] },
    { minHealthRatio: 0.34, rotation: ['record_tide', 'reverse_tide'] },
    { minHealthRatio: 0, rotation: ['record_tide', 'reverse_tide', 'mirror_tide'] }
  ])
);
```

- [ ] **Step 4: Test bounded history and reverse replay**

Feed 20 player samples, assert only the last 8 remain, and compare a recorded path with the reverse entity path point-for-point in reverse order. Destroy the middle archive mine and assert only its matching pulse is skipped; the two remaining pulses preserve order.

- [ ] **Step 5: Run chapter/history tests and verify GREEN**

Run: `node --test tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/motion.test.mjs`

Expected: PASS with every history array capped at 8.

- [ ] **Step 6: Commit chapter 6**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/motion.test.mjs
git commit -m "feat: author memory tide attacks"
```

### Task 16: Chapter 7 — 坠星双极

**Files:**
- Modify: `tests/hostile-attack-chapters.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `tests/hostile-attack-system.test.mjs`
- Modify: `tests/motion.test.mjs`

- [ ] **Step 1: Add the failing chapter contract**

```js
test('chapter 7 teaches north pull/south return/polar split before the twin-star exam', () => {
  assertChapter([
    ['northstar_raider', '北极俯冲', ['north_dive'], ['dodge', 'reposition']],
    ['southstar_dancer', '南弧回刃', ['south_arc'], ['parry', 'dodge']],
    ['binary_shard', '极性裂生', ['polar_split'], ['parry', 'dodge']],
    ['fallen_star_twins', '双极交替', ['north_tide', 'south_tide', 'crossing_stars'], ['parry', 'dodge', 'reposition']]
  ]);
});
```

- [ ] **Step 2: Run focused test and verify RED**

Run: `node --test --test-name-pattern="chapter 7" tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `northstar_raider` is absent.

- [ ] **Step 3: Add the exact four profiles**

```js
PROFILE_DEFINITIONS.push(
  profile('northstar_raider', '北极俯冲', false, ['north_dive'], [
    pattern('north_dive', 720, 1080, 3, { kind: 'path', color: '#ff6b45' }, [
      action('charge', 'dodge', 'northstar_dive', 0.7, { speed: 440, durationMs: 480, width: 26, targetRule: 'snapshot', originRule: 'edge_top' }),
      action('zone', 'reposition', 'north_pull', 0.3, { shape: 'circle', radius: 68, activeMs: 900, pulseMs: 300, targetRule: 'snapshot', pullY: -90 }, 360, 3)
    ])
  ]),
  profile('southstar_dancer', '南弧回刃', false, ['south_arc'], [
    pattern('south_arc', 580, 1040, 2, { kind: 'path', color: '#7ffcff' }, [
      action('curve', 'parry', 'hollow_south_arc', 0.45, { speed: 290, angularVelocity: -1.05, lifeMs: 2300, size: 10, targetRule: 'snapshot', originRule: 'edge_bottom' }),
      action('return', 'dodge', 'solid_south_return', 0.55, { speed: 270, returnAfterMs: 620, returnSpeed: 345, lifeMs: 2400, size: 14, targetRule: 'current', originRule: 'edge_bottom' }, 620)
    ])
  ]),
  profile('binary_shard', '极性裂生', false, ['polar_split'], [
    pattern('polar_split', 600, 1160, 2, { kind: 'cone', color: '#7ffcff' }, [
      action('split', 'parry', 'binary_parent', 0.3, { speed: 190, splitAfterMs: 520, childCount: 2, childSpeed: 290, lifeMs: 2400, size: 13, targetRule: 'snapshot' }),
      action('homing', 'dodge', 'north_position_shard', 0.35, { speed: 175, turnRate: 1.8, homingMs: 850, lifeMs: 2300, size: 12, targetRule: 'current', spawnFromSplitChild: 0 }, 520),
      action('curve', 'dodge', 'south_direction_shard', 0.35, { speed: 265, angularVelocity: 0.72, lifeMs: 2200, size: 12, targetRule: 'predicted', leadMs: 180, spawnFromSplitChild: 1 }, 520)
    ], { trigger: { type: 'hurt', threshold: 1 } })
  ]),
  profile('fallen_star_twins', '双极交替', true, ['north_tide', 'south_tide', 'crossing_stars'], [
    pattern('north_tide', 820, 850, 3, { kind: 'lane', color: '#b86cff' }, [
      action('zone', 'reposition', 'north_gravity_tide', 1, { shape: 'half_field', radius: 300, activeMs: 900, pulseMs: 300, targetRule: 'edge_top', pullY: -78 }, 0, 3)
    ]),
    pattern('south_tide', 840, 900, 3, { kind: 'lane', color: '#b86cff' }, [
      action('zone', 'reposition', 'south_gravity_tide', 1, { shape: 'half_field', radius: 300, activeMs: 900, pulseMs: 300, targetRule: 'edge_bottom', pullY: 78 }, 0, 3)
    ]),
    pattern('crossing_stars', 920, 1250, 4, { kind: 'wall', color: '#ff6b45', safeGap: 90 }, [
      action('curve', 'parry', 'hollow_cross_star', 0.45, { speed: 305, angularVelocity: 0.82, lifeMs: 2600, size: 10, targetRule: 'snapshot', mirroredPair: true }),
      action('beam', 'dodge', 'polar_cross_axis', 0.55, { length: 980, width: 16, activeMs: 420, targetRule: 'axis', cross: true }, 300)
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.67, rotation: ['north_tide'] },
    { minHealthRatio: 0.34, rotation: ['north_tide', 'south_tide'] },
    { minHealthRatio: 0, rotation: ['north_tide', 'south_tide', 'crossing_stars'] }
  ])
);
```

- [ ] **Step 4: Test finite gravity and split-child ownership**

Assert one second of north/south pull moves the player by at most 90 px; `binary_shard` stays idle until `recordSourceHit` records at least 1 damage, then split produces exactly two children once, each child retains the parent `castId`, and parrying the parent before 520 ms produces no children and returns the reservation.

- [ ] **Step 5: Run chapter/motion tests and verify GREEN**

Run: `node --test tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/motion.test.mjs tests/combat-resource.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit chapter 7**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/motion.test.mjs
git commit -m "feat: author fallen star attacks"
```

### Task 17: Chapter 8 — 断层门阵

**Files:**
- Modify: `tests/hostile-attack-chapters.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `tests/hostile-attack-system.test.mjs`
- Modify: `tests/hostile-projectile-renderer.test.mjs`

- [ ] **Step 1: Add the failing chapter contract**

```js
test('chapter 8 teaches push walls/gates/gap shots before Atlas moves the whole gate', () => {
  assertChapter([
    ['fault_ram', '推墙冲城', ['ram_wall'], ['dodge', 'reposition']],
    ['gate_bastion', '三轨落闸', ['three_gates'], ['reposition']],
    ['lattice_marksman', '穿隙测距', ['gap_shot'], ['parry']],
    ['atlas_gatekeeper', '移动城门', ['advancing_gate', 'gap_laser', 'return_gate'], ['parry', 'dodge', 'reposition']]
  ]);
});
```

- [ ] **Step 2: Run focused test and verify RED**

Run: `node --test --test-name-pattern="chapter 8" tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `fault_ram` is absent.

- [ ] **Step 3: Add the exact four profiles**

```js
PROFILE_DEFINITIONS.push(
  profile('fault_ram', '推墙冲城', false, ['ram_wall'], [
    pattern('ram_wall', 740, 1250, 4, { kind: 'wall', color: '#b86cff', safeGap: 72 }, [
      action('wall', 'reposition', 'short_fault_wall', 0.35, { direction: 'left', speed: 105, thickness: 30, gapSize: 72, activeMs: 3600, targetRule: 'lane', attachedToSource: true }),
      action('charge', 'dodge', 'fault_ram_body', 0.65, { speed: 350, durationMs: 720, width: 34, targetRule: 'snapshot', followWall: true }, 240)
    ], { fullScreen: true })
  ]),
  profile('gate_bastion', '三轨落闸', false, ['three_gates'], [
    pattern('three_gates', 760, 1460, 4, { kind: 'wall', color: '#b86cff', safeGap: 76 }, [
      action('wall', 'reposition', 'three_lane_gates', 1, { direction: 'down', speed: 88, thickness: 28, gapSize: 76, activeMs: 4200, targetRule: 'lane', wallCount: 3, fixedOpenLane: true })
    ], { fullScreen: true })
  ]),
  profile('lattice_marksman', '穿隙测距', false, ['gap_shot'], [
    pattern('gap_shot', 560, 900, 1, { kind: 'line', color: '#7ffcff' }, [
      action('aimed', 'parry', 'hollow_lattice_piercer', 1, { speed: 410, lifeMs: 2200, size: 8, targetRule: 'lane', requireOpenWallGap: true, pierce: 2 })
    ])
  ]),
  profile('atlas_gatekeeper', '移动城门', true, ['advancing_gate', 'gap_laser', 'return_gate'], [
    pattern('advancing_gate', 900, 1120, 4, { kind: 'wall', color: '#b86cff', safeGap: 86 }, [
      action('wall', 'reposition', 'atlas_advancing_gate', 1, { direction: 'left', speed: 82, thickness: 38, gapSize: 86, activeMs: 5200, targetRule: 'lane' })
    ], { fullScreen: true }),
    pattern('gap_laser', 820, 900, 3, { kind: 'line', color: '#ff6b45' }, [
      action('aimed', 'parry', 'atlas_gap_marker', 0.25, { speed: 360, lifeMs: 1800, size: 8, targetRule: 'lane', requireOpenWallGap: true }),
      action('beam', 'dodge', 'atlas_gap_laser', 0.75, { length: 980, width: 15, activeMs: 360, targetRule: 'lane', requireOpenWallGap: true }, 280)
    ]),
    pattern('return_gate', 940, 1320, 4, { kind: 'wall', color: '#b86cff', safeGap: 92 }, [
      action('wall', 'reposition', 'atlas_return_gate', 1, { direction: 'right', speed: 112, thickness: 34, gapSize: 92, activeMs: 4300, targetRule: 'lane', invertPreviousGap: true })
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.67, rotation: ['advancing_gate'] },
    { minHealthRatio: 0.34, rotation: ['advancing_gate', 'gap_laser'] },
    { minHealthRatio: 0, rotation: ['advancing_gate', 'gap_laser', 'return_gate'] }
  ])
);
```

- [ ] **Step 4: Test wall gaps, collision cores, and full-screen exclusion**

For every chapter-8 wall, assert `gapSize >= 64`, the visible gap equals the collision gap, and a player rectangle centered in the gap is safe while rectangles 1 px beyond each edge collide. Reserve a normal full-screen wall and assert a second full-screen source waits without creating a partial telegraph/entity set.

- [ ] **Step 5: Run chapter/render/system tests and verify GREEN**

Run: `node --test tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/hostile-projectile-renderer.test.mjs tests/combat-resource.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit chapter 8**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/hostile-projectile-renderer.test.mjs
git commit -m "feat: author fault gate attacks"
```

### Task 18: Chapter 9 — 熵炉余烬

**Files:**
- Modify: `tests/hostile-attack-chapters.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `tests/hostile-attack-system.test.mjs`

- [ ] **Step 1: Add the failing chapter contract**

```js
test('chapter 9 teaches entropy dashes/bubble layers/overload links before Vulcan vents', () => {
  assertChapter([
    ['slag_runner', '熵化折冲', ['entropy_zigzag'], ['dodge', 'reposition']],
    ['entropy_bladder', '炉渣破环', ['slag_bubble'], ['parry', 'dodge']],
    ['furnace_mender', '过载转移', ['overload_transfer'], ['parry', 'dodge']],
    ['vulcan_executor', '熵炉泄压', ['slag_spiral', 'pressure_lane', 'overload_mix'], ['parry', 'dodge', 'reposition']]
  ]);
});
```

- [ ] **Step 2: Run focused test and verify RED**

Run: `node --test --test-name-pattern="chapter 9" tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `slag_runner` is absent.

- [ ] **Step 3: Add the exact four profiles**

```js
PROFILE_DEFINITIONS.push(
  profile('slag_runner', '熵化折冲', false, ['entropy_zigzag'], [
    pattern('entropy_zigzag', 700, 1120, 3, { kind: 'path', color: '#ff6b45' }, [
      action('charge', 'dodge', 'slag_zigzag', 0.7, { speed: 380, durationMs: 840, width: 25, targetRule: 'snapshot', segments: 3, zigzagOffset: 82, trailEveryMs: 210 }),
      action('zone', 'reposition', 'slag_turn_ember', 0.3, { shape: 'circle', radius: 24, activeMs: 720, pulseMs: 360, targetRule: 'fixed', originRule: 'charge_turns' }, 210, 2)
    ], { trigger: { type: 'low_health', maxHealthRatio: 0.5 } })
  ]),
  profile('entropy_bladder', '炉渣破环', false, ['slag_bubble'], [
    pattern('slag_bubble', 720, 1320, 3, { kind: 'circle', color: '#7ffcff' }, [
      action('attachment', 'parry', 'hollow_entropy_bubble', 0.15, { attachmentKind: 'mine', health: 18, armMs: 650, activeMs: 2600, radius: 24, targetRule: 'current', tag: 'entropy_bubble' }),
      action('radial', 'parry', 'hollow_slag_ring', 0.45, { count: 10, gapRadians: 0.72, speed: 235, lifeMs: 2300, size: 8, targetRule: 'snapshot', requiresAliveTag: 'entropy_bubble' }, 650),
      action('aimed', 'dodge', 'solid_slag_core', 0.4, { speed: 190, lifeMs: 2800, size: 18, targetRule: 'snapshot', requiresAliveTag: 'entropy_bubble' }, 650)
    ])
  ]),
  profile('furnace_mender', '过载转移', false, ['overload_transfer'], [
    pattern('overload_transfer', 720, 1450, 3, { kind: 'line', color: '#ff6b45' }, [
      action('attachment', 'parry', 'overload_node', 0.2, { attachmentKind: 'tether', health: 18, armMs: 0, activeMs: 2700, radius: 14, targetRule: 'lowest_health_ally', tag: 'overload_link' }),
      action('beam', 'dodge', 'overload_heat_link', 0.8, { width: 15, activeMs: 2400, targetRule: 'lowest_health_ally', healPulseMs: 450, speedBuff: 0.12, requiresAliveTag: 'overload_link' })
    ])
  ]),
  profile('vulcan_executor', '熵炉泄压', true, ['slag_spiral', 'pressure_lane', 'overload_mix'], [
    pattern('slag_spiral', 800, 840, 3, { kind: 'cone', color: '#7ffcff' }, [
      action('radial', 'parry', 'spiral_slag_shards', 1, { count: 12, gapRadians: 0.78, speed: 230, lifeMs: 2800, size: 9, targetRule: 'snapshot', angularVelocity: 0.58 })
    ]),
    pattern('pressure_lane', 880, 1000, 4, { kind: 'wall', color: '#b86cff', safeGap: 96 }, [
      action('beam', 'dodge', 'directed_pressure_vent', 0.65, { length: 980, width: 34, activeMs: 620, targetRule: 'lane', lineCount: 2, safeLane: 1 }),
      action('zone', 'reposition', 'vent_heat_floor', 0.35, { shape: 'lane_complement', radius: 220, activeMs: 900, pulseMs: 450, targetRule: 'lane', safeGap: 96 }, 180, 2)
    ], { fullScreen: true }),
    pattern('overload_mix', 940, 1320, 4, { kind: 'wall', color: '#ff6b45', safeGap: 92 }, [
      action('curve', 'parry', 'overload_spiral_echo', 0.45, { speed: 265, angularVelocity: 0.92, lifeMs: 2700, size: 9, targetRule: 'snapshot', mirroredPair: true }),
      action('beam', 'dodge', 'overload_vent_core', 0.55, { length: 980, width: 24, activeMs: 520, targetRule: 'lane', trackUntilRelease: true }, 320)
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.67, rotation: ['slag_spiral'] },
    { minHealthRatio: 0.34, rotation: ['slag_spiral', 'pressure_lane'] },
    { minHealthRatio: 0, rotation: ['slag_spiral', 'pressure_lane', 'overload_mix'] }
  ])
);
```

- [ ] **Step 4: Test low-health activation and mixed bubble damage budget**

Assert `slag_runner` stays on cooldown above 50% health and activates at exactly 50%; hitting all ten ring shards and the heavy core still totals at most `source.damage * 0.85` after the bubble's 0.15 allocation; cutting the mender link removes healing/speed effects in the same frame.

- [ ] **Step 5: Run chapter/system/combat tests and verify GREEN**

Run: `node --test tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/combat-resource.test.mjs tests/motion.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit chapter 9**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/combat-resource.test.mjs
git commit -m "feat: author entropy furnace attacks"
```

### Task 19: Chapter 10 — 崩解协议军

**Files:**
- Modify: `tests/hostile-attack-chapters.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `tests/hostile-attack-system.test.mjs`

- [ ] **Step 1: Add the failing chapter contract**

```js
test('chapter 10 teaches shield protocols/prediction/broadcasts before the vanguard cycle', () => {
  assertChapter([
    ['protocol_warden', '盾序切换', ['guard_mode', 'advance_mode', 'pulse_mode'], ['parry', 'dodge']],
    ['protocol_seer', '交点预测', ['intersection_scan'], ['dodge', 'reposition']],
    ['protocol_rewriter', '规则广播', ['cadence_broadcast'], ['parry']],
    ['null_vanguard', '三协议崩解', ['aim_protocol', 'gate_protocol', 'echo_protocol'], ['parry', 'dodge', 'reposition']]
  ]);
});
```

- [ ] **Step 2: Run focused test and verify RED**

Run: `node --test --test-name-pattern="chapter 10" tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `protocol_warden` is absent.

- [ ] **Step 3: Add the exact four profiles**

```js
PROFILE_DEFINITIONS.push(
  profile('protocol_warden', '盾序切换', false, ['guard_mode', 'advance_mode', 'pulse_mode'], [
    pattern('guard_mode', 600, 760, 2, { kind: 'cone', color: '#ff6b45' }, [
      action('attachment', 'dodge', 'protocol_front_shield', 0, { attachmentKind: 'shield', health: 22, armMs: 0, activeMs: 1600, radius: 22, targetRule: 'fixed', tag: 'protocol_shield' }),
      action('spread', 'dodge', 'guard_recoil', 1, { count: 3, spread: 0.82, speed: 220, lifeMs: 1900, size: 14, targetRule: 'snapshot', requiresAliveTag: 'protocol_shield' }, 260)
    ]),
    pattern('advance_mode', 620, 820, 2, { kind: 'path', color: '#ff6b45' }, [
      action('charge', 'dodge', 'protocol_advance', 1, { speed: 340, durationMs: 520, width: 30, targetRule: 'snapshot' })
    ]),
    pattern('pulse_mode', 560, 900, 2, { kind: 'circle', color: '#7ffcff' }, [
      action('radial', 'parry', 'hollow_protocol_pulse', 1, { count: 6, gapRadians: 0.82, speed: 280, lifeMs: 2200, size: 9, targetRule: 'snapshot' })
    ])
  ]),
  profile('protocol_seer', '交点预测', false, ['intersection_scan'], [
    pattern('intersection_scan', 720, 1260, 3, { kind: 'path', color: '#b86cff' }, [
      action('zone', 'reposition', 'predicted_intersection', 0.35, { shape: 'circle', radius: 46, activeMs: 820, pulseMs: 410, targetRule: 'predicted', leadMs: 420 }, 0, 2),
      action('beam', 'dodge', 'intersection_scanline', 0.65, { length: 980, width: 14, activeMs: 360, targetRule: 'predicted', leadMs: 420 }, 420)
    ])
  ]),
  profile('protocol_rewriter', '规则广播', false, ['cadence_broadcast'], [
    pattern('cadence_broadcast', 580, 1400, 2, { kind: 'circle', color: '#7ffcff' }, [
      action('attachment', 'parry', 'hollow_protocol_broadcast', 0.2, { attachmentKind: 'broadcast', health: 14, armMs: 0, activeMs: 2200, radius: 16, targetRule: 'current', tag: 'protocol_broadcast', cadenceSequence: [0.72, 1, 0.84] }),
      action('radial', 'parry', 'broadcast_sync_pulse', 0.8, { count: 5, gapRadians: 0.9, speed: 230, lifeMs: 2100, size: 8, targetRule: 'snapshot', requiresAliveTag: 'protocol_broadcast' }, 540)
    ])
  ]),
  profile('null_vanguard', '三协议崩解', true, ['aim_protocol', 'gate_protocol', 'echo_protocol'], [
    pattern('aim_protocol', 800, 760, 3, { kind: 'line', color: '#7ffcff' }, [
      action('spread', 'parry', 'protocol_aim_burst', 1, { count: 3, spread: 0.62, speed: 330, lifeMs: 2300, size: 9, targetRule: 'predicted', leadMs: 220 })
    ]),
    pattern('gate_protocol', 900, 1080, 4, { kind: 'wall', color: '#b86cff', safeGap: 88 }, [
      action('wall', 'reposition', 'protocol_gate_wall', 1, { direction: 'left', speed: 94, thickness: 32, gapSize: 88, activeMs: 4600, targetRule: 'lane' })
    ], { fullScreen: true }),
    pattern('echo_protocol', 880, 1180, 3, { kind: 'path', color: '#ff6b45' }, [
      action('aimed', 'parry', 'protocol_first_echo', 0.4, { speed: 340, lifeMs: 2100, size: 9, targetRule: 'snapshot' }),
      action('return', 'dodge', 'protocol_slow_echo', 0.6, { speed: 205, returnAfterMs: 560, returnSpeed: 320, lifeMs: 2800, size: 14, targetRule: 'history_recent' }, 420)
    ])
  ], [
    { minHealthRatio: 0.67, rotation: ['aim_protocol'] },
    { minHealthRatio: 0.34, rotation: ['aim_protocol', 'gate_protocol'] },
    { minHealthRatio: 0, rotation: ['aim_protocol', 'gate_protocol', 'echo_protocol'] }
  ])
);
```

- [ ] **Step 4: Test fixed protocol order and broadcast bounds**

Advance the warden and vanguard through two complete rotations and assert exact pattern order. Assert broadcast scales are `[0.72, 1, 0.84]`, never stack below 0.72, disappear on attachment destruction, and alter cooldown only—not telegraph minimums or projectile speed.

- [ ] **Step 5: Run chapter/system tests and verify GREEN**

Run: `node --test tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/enemy-ai.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit chapter 10**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs
git commit -m "feat: author collapse protocol attacks"
```

### Task 20: Chapter 11 — 零点王庭

**Files:**
- Modify: `tests/hostile-attack-chapters.test.mjs`
- Modify: `js/game/hostile-attack-data.js`
- Modify: `tests/hostile-attack-system.test.mjs`

- [ ] **Step 1: Add the failing chapter contract**

```js
test('chapter 11 teaches axes/beats/fixed echoes before the final three-system exam', () => {
  assertChapter([
    ['null_knight', '零轴断行', ['axis_break'], ['dodge', 'reposition']],
    ['zero_cantor', '静默节拍', ['silent_beats'], ['reposition']],
    ['whiteout_mimic', '残响拼接', ['thorn_anchor_echo', 'solar_memory_echo'], ['parry', 'dodge', 'reposition']],
    ['null_regent', '王庭终局', ['gravity_gate_final', 'anchor_echo_final', 'memory_tide_final'], ['parry', 'dodge', 'reposition']]
  ]);
});
```

- [ ] **Step 2: Run focused test and verify RED**

Run: `node --test --test-name-pattern="chapter 11" tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `null_knight` is absent.

- [ ] **Step 3: Add the exact four profiles**

```js
PROFILE_DEFINITIONS.push(
  profile('null_knight', '零轴断行', false, ['axis_break'], [
    pattern('axis_break', 720, 1120, 3, { kind: 'lane', color: '#ff6b45' }, [
      action('charge', 'dodge', 'null_axis_cut', 0.7, { speed: 430, durationMs: 500, width: 32, targetRule: 'axis', axisLock: true }),
      action('zone', 'reposition', 'axis_reverse_pull', 0.3, { shape: 'lane', radius: 60, activeMs: 720, pulseMs: 360, targetRule: 'axis', pullOppositeCharge: 82 }, 420, 2)
    ])
  ]),
  profile('zero_cantor', '静默节拍', false, ['silent_beats'], [
    pattern('silent_beats', 760, 1380, 3, { kind: 'circle', color: '#b86cff' }, [
      action('zone', 'reposition', 'silent_ring_one', 0.34, { shape: 'ring', radius: 54, activeMs: 250, pulseMs: 250, targetRule: 'current', beat: 1 }),
      action('zone', 'reposition', 'silent_ring_two', 0.33, { shape: 'ring', radius: 92, activeMs: 250, pulseMs: 250, targetRule: 'current', beat: 2 }, 360),
      action('zone', 'reposition', 'silent_ring_three', 0.33, { shape: 'ring', radius: 132, activeMs: 250, pulseMs: 250, targetRule: 'current', beat: 3 }, 720)
    ])
  ]),
  profile('whiteout_mimic', '残响拼接', false, ['thorn_anchor_echo', 'solar_memory_echo'], [
    pattern('thorn_anchor_echo', 700, 1160, 3, { kind: 'path', color: '#7ffcff' }, [
      action('spread', 'parry', 'mimic_leaf_cross', 0.45, { count: 2, spread: 1.12, speed: 320, lifeMs: 2200, size: 9, targetRule: 'snapshot' }),
      action('return', 'dodge', 'mimic_anchor_replay', 0.55, { speed: 220, returnAfterMs: 480, returnSpeed: 330, lifeMs: 2600, size: 13, targetRule: 'snapshot' }, 300)
    ]),
    pattern('solar_memory_echo', 760, 1280, 4, { kind: 'wall', color: '#b86cff', safeGap: 86 }, [
      action('beam', 'dodge', 'mimic_sunline', 0.5, { length: 980, width: 13, activeMs: 320, targetRule: 'history_recent' }),
      action('zone', 'reposition', 'mimic_memory_lane', 0.5, { shape: 'ordered_lanes', radius: 48, activeMs: 1200, pulseMs: 400, targetRule: 'history_three_stops' }, 260, 3)
    ], { fullScreen: true })
  ]),
  profile('null_regent', '王庭终局', true, ['gravity_gate_final', 'anchor_echo_final', 'memory_tide_final'], [
    pattern('gravity_gate_final', 940, 1200, 4, { kind: 'wall', color: '#b86cff', safeGap: 96 }, [
      action('wall', 'reposition', 'regent_gravity_gate', 0.65, { direction: 'left', speed: 88, thickness: 36, gapSize: 96, activeMs: 4800, targetRule: 'lane' }),
      action('zone', 'reposition', 'regent_gravity_pull', 0.35, { shape: 'half_field', radius: 280, activeMs: 900, pulseMs: 300, targetRule: 'edge_top', pullY: -72 }, 240, 3)
    ], { fullScreen: true }),
    pattern('anchor_echo_final', 900, 1120, 4, { kind: 'path', color: '#ff6b45' }, [
      action('spread', 'parry', 'regent_anchor_first', 0.4, { count: 7, spread: 1.4, speed: 335, lifeMs: 2400, size: 8, targetRule: 'snapshot' }),
      action('spread', 'dodge', 'regent_anchor_echo', 0.6, { count: 7, spread: 1.4, speed: 185, lifeMs: 3400, size: 14, targetRule: 'history_recent' }, 460)
    ], { fullScreen: true }),
    pattern('memory_tide_final', 960, 1380, 4, { kind: 'wall', color: '#b86cff', safeGap: 92 }, [
      action('return', 'dodge', 'regent_reverse_tide', 0.45, { speed: 230, returnAfterMs: 520, returnSpeed: 330, lifeMs: 2800, size: 13, targetRule: 'history_oldest', reverseRecordedPath: true }),
      action('curve', 'parry', 'regent_mirror_crown', 0.25, { speed: 275, angularVelocity: 0.76, lifeMs: 2600, size: 9, targetRule: 'history_recent', mirroredPair: true }, 260),
      action('zone', 'reposition', 'regent_memory_floor', 0.3, { shape: 'ordered_lanes', radius: 50, activeMs: 1200, pulseMs: 400, targetRule: 'history_three_stops' }, 360, 3)
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.67, rotation: ['gravity_gate_final'] },
    { minHealthRatio: 0.34, rotation: ['gravity_gate_final', 'anchor_echo_final'] },
    { minHealthRatio: 0, rotation: ['gravity_gate_final', 'anchor_echo_final', 'memory_tide_final'] }
  ])
);
```

- [ ] **Step 4: Test no new final-Boss rule and safe phase transitions**

Assert every final-Boss primitive/target/effect pair appears in chapters 5–8; assert a phase transition clears/fades prior `fullScreen` entities, releases their reservations once, and leaves a 700 ms `phase_reposition` cooldown before the next major cast. Assert silent beats never alter input state or disable player actions.

- [ ] **Step 5: Run chapter/system/input tests and verify GREEN**

Run: `node --test tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs tests/core.test.mjs tests/mobile-controls.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit chapter 11**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-chapters.test.mjs tests/hostile-attack-system.test.mjs
git commit -m "feat: author null court attacks"
```

### Task 21: Enforce the Final 44-Profile Contract

**Files:**
- Modify: `tests/hostile-attack-data.test.mjs`
- Modify: `tests/enemy-ai.test.mjs`
- Modify: `js/game/hostile-attack-data.js`

- [ ] **Step 1: Add failing full-coverage and invariant tests**

Append this exact final contract:

```js
import {
  ALL_HOSTILE_SOURCE_IDS,
  ATTACK_PRIMITIVE,
  HOSTILE_ATTACK_PROFILES,
  createHostileAttackRegistry,
  getPatternTelegraphMs,
  validateHostileAttackProfiles
} from '../js/game/hostile-attack-data.js';

test('all 44 sources have complete, frozen, unique, fair attack profiles', () => {
  assert.equal(ALL_HOSTILE_SOURCE_IDS.length, 44);
  assert.deepEqual(Object.keys(HOSTILE_ATTACK_PROFILES), ALL_HOSTILE_SOURCE_IDS);
  assert.doesNotThrow(() => createHostileAttackRegistry(Object.values(HOSTILE_ATTACK_PROFILES), { requireAll: true }));
  assert.deepEqual(validateHostileAttackProfiles(), { profileCount: 44, fingerprintCount: 44, primitiveCount: 12 });
  const primitives = new Set();
  const fingerprints = new Set();
  for (const profile of Object.values(HOSTILE_ATTACK_PROFILES)) {
    assert.ok(Object.isFrozen(profile));
    assert.ok(Object.isFrozen(profile.patterns));
    const fingerprint = getAttackFingerprint(profile);
    assert.equal(fingerprints.has(fingerprint), false, profile.id);
    fingerprints.add(fingerprint);
    for (const entry of Object.values(profile.patterns)) {
      const counters = new Set(entry.actions.map((action) => action.counterKind));
      const counterMinimum = counters.has('reposition') ? 700 : 550;
      const firstUseMinimum = profile.boss ? 800 : counterMinimum;
      assert.ok(entry.telegraphMs >= firstUseMinimum, `${profile.id}:${entry.id}`);
      assert.ok(getPatternTelegraphMs(entry, false) >= counterMinimum, `${profile.id}:${entry.id}:repeat`);
      assert.ok(entry.repeatTelegraphScale >= 0.75, `${profile.id}:${entry.id}`);
      assert.ok(entry.actions.reduce((sum, action) => sum + action.damageShare, 0) <= 1.000001);
      assert.ok(entry.threatCost >= 1 && entry.threatCost <= 4);
      for (const action of entry.actions) {
        primitives.add(action.primitive);
        if (action.primitive === 'wall') assert.ok(action.params.gapSize >= 64);
      }
    }
  }
  assert.deepEqual(primitives, new Set(Object.values(ATTACK_PRIMITIVE)));
  assert.equal(fingerprints.size, 44);
});
```

- [ ] **Step 2: Run the final data contract and verify RED**

Run: `node --test tests/hostile-attack-data.test.mjs tests/hostile-attack-chapters.test.mjs`

Expected: FAIL because `validateHostileAttackProfiles` is not exported.

- [ ] **Step 3: Add the explicit production validation summary**

Use the same registry validator for build/tests and production module initialization; do not maintain a second schema:

```js
export const HOSTILE_ATTACK_PROFILES = createHostileAttackRegistry(PROFILE_DEFINITIONS, { requireAll: true });

export function validateHostileAttackProfiles(registry = HOSTILE_ATTACK_PROFILES) {
  createHostileAttackRegistry(Object.values(registry), { requireAll: true });
  const fingerprints = new Set(Object.values(registry).map(getAttackFingerprint));
  const primitives = new Set(Object.values(registry).flatMap((profile) =>
    Object.values(profile.patterns).flatMap((entry) => entry.actions.map((action) => action.primitive))
  ));
  return Object.freeze({ profileCount: Object.keys(registry).length, fingerprintCount: fingerprints.size, primitiveCount: primitives.size });
}
```

- [ ] **Step 4: Remove the production legacy-fire route for all 44 known profiles**

Keep legacy helpers for non-campaign fixtures/hidden trial compatibility, but add this exact coverage test. Do not delete support healing, shield positioning, status effects, or Boss pose animation.

```js
import { buildEncounter } from '../js/game/encounter-system.js';
import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';

test('every campaign source from levels 1 through 55 resolves a production attack profile', () => {
  const sources = Array.from({ length: 55 }, (_, index) => buildEncounter({ level: index + 1, mode: 'normal' }))
    .flatMap((encounter) => encounter.boss ? [...encounter.enemies, encounter.boss] : encounter.enemies);
  assert.ok(sources.length > 44);
  for (const source of sources) assert.equal(getHostileAttackProfile(source)?.id, source.attackProfileId, source.attackProfileId);
});
```

- [ ] **Step 5: Run profile/AI tests and verify GREEN**

Run: `node --test tests/hostile-attack-data.test.mjs tests/hostile-attack-chapters.test.mjs tests/enemy-ai.test.mjs tests/encounter.test.mjs`

Expected: PASS with 44/44 coverage and no campaign fallback.

- [ ] **Step 6: Commit the final contract**

```bash
git add js/game/hostile-attack-data.js tests/hostile-attack-data.test.mjs tests/hostile-attack-chapters.test.mjs tests/enemy-ai.test.mjs
git commit -m "test: enforce all hostile attack profiles"
```

### Task 22: Simulate All 55 Levels and Prove Lifecycle/Performance Bounds

**Files:**
- Create: `tests/hostile-attack-campaign.test.mjs`
- Modify: `tests/renderer-performance.test.mjs`

- [ ] **Step 1: Write the failing deterministic campaign simulation**

Create `tests/hostile-attack-campaign.test.mjs`. Use `test(..., { concurrency: false })`, temporarily replace `Math.random` with a seeded linear-congruential generator inside `try/finally`, and simulate each level twice with 50 ms steps.

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateThreat } from '../js/core/threat-system.js';
import { buildEncounter } from '../js/game/encounter-system.js';
import { updateBoss, updateEnemies } from '../js/game/enemy-ai-system.js';
import { HostileAttackDirector } from '../js/game/hostile-attack-system.js';
import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';
import { updateProjectiles } from '../js/game/motion-system.js';

test('all 55 levels remain deterministic and within hostile runtime bounds', { concurrency: false }, () => {
  const first = simulateCampaign(0x5eed1234);
  const second = simulateCampaign(0x5eed1234);
  assert.deepEqual(first, second);
  assert.equal(first.length, 55);
  assert.ok(first.every((row) => row.maxThreat <= row.threatLimit));
  assert.ok(first.every((row) => row.maxEntities <= 160));
  assert.ok(first.every((row) => row.maxTrail <= 12 && row.maxHistory <= 8));
  assert.ok(first.every((row) => row.invalidNumbers === 0 && row.legacyEntities === 0));
  assert.ok(first.every((row) => row.reservedAfterClear === 0));
});

function simulateCampaign(seed) {
  const restore = Math.random;
  Math.random = seededRandom(seed);
  try {
    return Array.from({ length: 55 }, (_, offset) => simulateLevel(offset + 1));
  } finally {
    Math.random = restore;
  }
}

function simulateLevel(level) {
  const encounter = buildEncounter({ level, mode: 'normal' });
  const player = { x: 160, y: 280, width: 28, height: 28, vx: 70, vy: 0 };
  const projectiles = [];
  const director = new HostileAttackDirector({ random: Math.random, logger: { warn() {} } });
  director.setBossMode(Boolean(encounter.boss));
  let maxThreat = 0;
  let maxTrail = 0;
  let maxHistory = 0;
  let maxEntities = 0;
  let invalidNumbers = 0;
  for (let step = 0; step < 360; step += 1) {
    const deltaMs = 50;
    const worldTimeMs = step * deltaMs;
    player.x = 100 + (step * 7) % 560;
    player.y = 300 + Math.sin(step / 18) * 180;
    const threat = calculateThreat({ level, enemies: encounter.enemies, projectiles, boss: encounter.boss, timePressure: 0 });
    const common = { player, threat, deltaMs, enemyProjectiles: projectiles, timeState: { movementDistance: 3.5, actionPulseMs: step % 17 === 0 ? 50 : 0 } };
    updateEnemies({ enemies: encounter.enemies, ...common, hasHostileAttackProfile: (source) => Boolean(getHostileAttackProfile(source)) });
    updateBoss({ boss: encounter.boss, enemies: encounter.enemies, ...common, worldTimeMs, level, theme: encounter.theme, hasHostileAttackProfile: (source) => Boolean(getHostileAttackProfile(source)) });
    const sources = encounter.boss ? [...encounter.enemies, encounter.boss] : encounter.enemies;
    director.update({ sources, projectiles, player, deltaMs, worldTimeMs, timeState: common.timeState });
    updateProjectiles(projectiles, deltaMs, player, { targets: sources, timeState: common.timeState, onExpire: (entity) => director.onEntityRemoved(entity) });
    director.reconcile({ sources, projectiles });
    maxThreat = Math.max(maxThreat, director.budget.reserved);
    maxTrail = Math.max(maxTrail, ...projectiles.map((entity) => entity.trail?.length ?? 0), 0);
    maxHistory = Math.max(maxHistory, ...sources.map((source) => source.attackState?.history?.length ?? 0), 0);
    maxEntities = Math.max(maxEntities, projectiles.length);
    invalidNumbers += projectiles.filter((entity) => ![entity.x, entity.y, entity.lifeMs].every(Number.isFinite)).length;
    invalidNumbers += sources.filter((source) => ![source.x, source.y, source.health].every(Number.isFinite)).length;
  }
  const sources = encounter.boss ? [...encounter.enemies, encounter.boss] : encounter.enemies;
  const legacyEntities = projectiles.filter((entity) => entity.owner === 'enemy' && !entity.hostileAttack).length;
  director.clear({ sources, projectiles, reason: 'level-reset' });
  return {
    level,
    profileIds: [...new Set(sources.map((source) => source.attackProfileId))].sort(),
    maxThreat,
    threatLimit: encounter.boss ? 22 : 16,
    maxTrail,
    maxHistory,
    maxEntities,
    invalidNumbers,
    legacyEntities,
    reservedAfterClear: director.budget.reserved
  };
}

function seededRandom(initial) {
  let state = initial >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
```

- [ ] **Step 2: Run the campaign simulation and verify RED**

Run: `node --test tests/hostile-attack-campaign.test.mjs`

Expected: FAIL on the first real lifecycle, determinism, or budget defect; retain the failing level in the assertion output.

- [ ] **Step 3: Harden finite-number and bounded-history cleanup paths**

Apply these exact guards; keep the existing caps unchanged:

```js
function expireInvalidHostileEntity(entity) {
  entity.expired = true;
  entity.expiredReason = 'invalid-motion';
  entity.collides = false;
}

// Replace the inline invalid-motion assignment from Task 4 with:
entity.trail = (entity.trail ?? []).slice(-12);
if (!isFiniteHostileEntity(entity)) expireInvalidHostileEntity(entity);

// Retain the Task 3 sampleHistory cap exactly:
state.history = state.history.slice(-8);
```

Every splice path must call `onExpire`/`onHostileRemoved`, and `reconcile` remains the single place that releases an orphaned cast. Do not increase threat, history, trail, or entity limits.

- [ ] **Step 4: Add renderer performance bounds**

Add a 48-hostile-entity crowded render test and assert reduced effects are active, no repeated attack uses `shadowBlur`, each trail draws at most 12 segments, and hostile rendering creates zero gradients in the frame loop.

- [ ] **Step 5: Run campaign/performance/full unit tests and verify GREEN**

Run: `node --test tests/hostile-attack-campaign.test.mjs tests/renderer-performance.test.mjs tests/motion.test.mjs`

Expected: PASS twice with identical 55-row summaries.

- [ ] **Step 6: Commit campaign bounds**

```bash
git add tests/hostile-attack-campaign.test.mjs tests/renderer-performance.test.mjs js/game/hostile-attack-system.js js/game/motion-system.js js/game/hostile-projectile-renderer.js
git commit -m "test: simulate hostile attacks across 55 levels"
```

### Task 23: Generate and Verify the 44-Cell Desktop/Mobile Attack Gallery

**Files:**
- Create: `scripts/render-hostile-attack-gallery.mjs`
- Create: `tests/hostile-attack-gallery.test.mjs`
- Create: `docs/assets/hostile-attack-gallery.png`
- Create: `docs/assets/hostile-attack-gallery-mobile-portrait.png`
- Create: `docs/assets/hostile-attack-gallery-mobile-landscape.png`
- Modify: `package.json`

- [ ] **Step 1: Write the failing gallery test**

Use `pngjs` to assert exact dimensions, 44 nonblank cells, and pairwise-distinct SHA-256 cell hashes after normalizing the shared background.

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';

const galleries = [
  ['docs/assets/hostile-attack-gallery.png', 800, 600, 11, 4],
  ['docs/assets/hostile-attack-gallery-mobile-portrait.png', 390, 844, 4, 11],
  ['docs/assets/hostile-attack-gallery-mobile-landscape.png', 844, 390, 11, 4]
];

test('hostile attack galleries contain 44 nonblank pairwise-distinct cells', async () => {
  for (const [path, width, height, columns, rows] of galleries) {
    const png = PNG.sync.read(await readFile(path));
    assert.equal(png.width, width, path);
    assert.equal(png.height, height, path);
    const hashes = cellHashes(png, columns, rows, 44);
    assert.equal(hashes.length, 44);
    assert.equal(new Set(hashes).size, 44, path);
  }
});

function cellHashes(png, columns, rows, count) {
  const cellWidth = Math.floor(png.width / columns);
  const cellHeight = Math.floor(png.height / rows);
  return Array.from({ length: count }, (_, index) => {
    const x0 = index % columns * cellWidth;
    const y0 = Math.floor(index / columns) * cellHeight;
    const bytes = [];
    let foregroundPixels = 0;
    for (let y = y0 + 4; y < Math.min(png.height, y0 + cellHeight - 4); y += 1) {
      for (let x = x0 + 4; x < Math.min(png.width, x0 + cellWidth - 4); x += 1) {
        const offset = (y * png.width + x) * 4;
        const isSharedBackground = png.data[offset] === 13 && png.data[offset + 1] === 36 && png.data[offset + 2] === 50;
        if (isSharedBackground) bytes.push(0, 0, 0, 0);
        else {
          foregroundPixels += 1;
          bytes.push(png.data[offset], png.data[offset + 1], png.data[offset + 2], png.data[offset + 3]);
        }
      }
    }
    assert.ok(foregroundPixels >= 16, `blank cell ${index}`);
    return createHash('sha256').update(Uint8Array.from(bytes)).digest('hex');
  });
}
```

- [ ] **Step 2: Run the gallery test and verify RED**

Run: `node --test tests/hostile-attack-gallery.test.mjs`

Expected: FAIL with `ENOENT` for the first gallery.

- [ ] **Step 3: Implement deterministic gallery generation**

Create `scripts/render-hostile-attack-gallery.mjs` using `surface`, `fillRect`, `drawLine`, `drawCircle`, `drawPixelBorder`, and `writePng` from `scripts/lib/png-surface.mjs`. Iterate `ALL_HOSTILE_SOURCE_IDS` in registry order. Each cell must draw: chapter-colored border, counter glyph, telegraph shape, every primitive in the profile, phase ticks for Bosses, and a compact pixel ID stripe derived from the profile fingerprint. Use these exact layouts:

```js
import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { ALL_HOSTILE_SOURCE_IDS, HOSTILE_ATTACK_PROFILES, getAttackFingerprint } from '../js/game/hostile-attack-data.js';
import { surface, fillRect, drawLine, drawCircle, drawPixelBorder, writePng } from './lib/png-surface.mjs';

const OUTPUTS = [
  { path: 'docs/assets/hostile-attack-gallery.png', width: 800, height: 600, columns: 11, rows: 4 },
  { path: 'docs/assets/hostile-attack-gallery-mobile-portrait.png', width: 390, height: 844, columns: 4, rows: 11 },
  { path: 'docs/assets/hostile-attack-gallery-mobile-landscape.png', width: 844, height: 390, columns: 11, rows: 4 }
];
const COUNTER_COLORS = { parry: '#7ffcff', dodge: '#ff6b45', reposition: '#b86cff' };
const CHAPTER_COLORS = ['#31d17f', '#62e78a', '#ffcd54', '#f0b14a', '#58d6ff', '#4fc3ff', '#aeb8ff', '#a7b0ff', '#ff654d', '#ff4b3e', '#f1fff8'];
const PRIMITIVE_GLYPHS = {
  aimed: 'line', spread: 'fan', radial: 'ring', curve: 'arc', return: 'boomerang',
  split: 'fork', homing: 'chevron', beam: 'beam', zone: 'grid', charge: 'arrow',
  attachment: 'diamond', wall: 'gate'
};

await mkdir('docs/assets', { recursive: true });
for (const output of OUTPUTS) {
  const target = renderGallery(output);
  await writePng(output.path, target);
  console.log(output.path);
}
console.log(JSON.stringify({ profiles: ALL_HOSTILE_SOURCE_IDS.length, ok: true }));

function renderGallery(output) {
  const target = surface(output.width, output.height);
  fillRect(target, 0, 0, output.width, output.height, '#07131d');
  const cellWidth = Math.floor(output.width / output.columns);
  const cellHeight = Math.floor(output.height / output.rows);
  ALL_HOSTILE_SOURCE_IDS.forEach((id, index) => {
    const x = index % output.columns * cellWidth;
    const y = Math.floor(index / output.columns) * cellHeight;
    drawProfileCell(target, HOSTILE_ATTACK_PROFILES[id], index, x, y, cellWidth, cellHeight);
  });
  return target;
}

function drawProfileCell(target, profile, index, x, y, width, height) {
  const border = CHAPTER_COLORS[Math.floor(index / 4)];
  fillRect(target, x + 2, y + 2, width - 4, height - 4, '#0d2432');
  drawPixelBorder(target, x + 2, y + 2, width - 4, height - 4, border);
  const actions = Object.values(profile.patterns).flatMap((entry) => entry.actions);
  const counters = [...new Set(actions.map((entry) => entry.counterKind))];
  counters.forEach((counter, counterIndex) => fillRect(target, x + 7 + counterIndex * 7, y + 7, 5, 5, COUNTER_COLORS[counter]));
  const telegraphKinds = [...new Set(Object.values(profile.patterns).map((entry) => entry.telegraph.kind))];
  telegraphKinds.forEach((kind, kindIndex) => drawTelegraphGlyph(target, kind, x + width * 0.28, y + 19 + kindIndex * 7, Math.max(10, width * 0.3), border));
  const primitives = [...new Set(actions.map((entry) => entry.primitive))];
  primitives.forEach((primitive, primitiveIndex) => {
    const columns = Math.max(1, Math.min(4, primitives.length));
    const gx = x + 9 + primitiveIndex % columns * Math.max(12, (width - 18) / columns);
    const gy = y + Math.max(36, height * 0.48) + Math.floor(primitiveIndex / columns) * 17;
    drawPrimitiveGlyph(target, PRIMITIVE_GLYPHS[primitive], gx, gy, COUNTER_COLORS[actions.find((entry) => entry.primitive === primitive).counterKind]);
  });
  if (profile.boss) profile.phases.forEach((_phase, phaseIndex) => fillRect(target, x + width - 8, y + 7 + phaseIndex * 6, 3, 4, border));
  drawFingerprintStripe(target, getAttackFingerprint(profile), x + 6, y + height - 9, width - 12);
}

function drawTelegraphGlyph(target, kind, x, y, length, color) {
  if (kind === 'circle') return drawCircle(target, x, y, Math.max(4, Math.floor(length / 5)), color);
  if (kind === 'cone') {
    drawLine(target, x, y, x + length, y - 5, color, 1);
    drawLine(target, x, y, x + length, y + 5, color, 1);
    return;
  }
  if (kind === 'wall') {
    drawLine(target, x, y - 6, x + length * 0.42, y - 6, color, 2);
    drawLine(target, x + length * 0.62, y - 6, x + length, y - 6, color, 2);
    return;
  }
  if (kind === 'lane') {
    drawLine(target, x, y - 3, x + length, y - 3, color, 1);
    drawLine(target, x, y + 3, x + length, y + 3, color, 1);
    return;
  }
  if (kind === 'path') {
    drawLine(target, x, y, x + length * 0.45, y - 5, color, 1);
    drawLine(target, x + length * 0.45, y - 5, x + length, y + 3, color, 1);
    return;
  }
  drawLine(target, x, y, x + length, y, color, 1);
}

function drawPrimitiveGlyph(target, glyph, x, y, color) {
  if (glyph === 'ring') return drawCircle(target, x + 5, y + 5, 5, color);
  if (glyph === 'grid') {
    drawPixelBorder(target, x, y, 11, 11, color);
    drawLine(target, x + 5, y, x + 5, y + 10, color, 1);
    drawLine(target, x, y + 5, x + 10, y + 5, color, 1);
    return;
  }
  if (glyph === 'diamond') {
    drawLine(target, x + 5, y, x + 10, y + 5, color, 1);
    drawLine(target, x + 10, y + 5, x + 5, y + 10, color, 1);
    drawLine(target, x + 5, y + 10, x, y + 5, color, 1);
    drawLine(target, x, y + 5, x + 5, y, color, 1);
    return;
  }
  if (glyph === 'gate') {
    drawLine(target, x, y, x, y + 11, color, 2);
    drawLine(target, x + 10, y, x + 10, y + 11, color, 2);
    drawLine(target, x, y, x + 3, y, color, 2);
    drawLine(target, x + 7, y, x + 10, y, color, 2);
    return;
  }
  if (glyph === 'fan' || glyph === 'fork') {
    drawLine(target, x, y + 5, x + 10, y, color, 1);
    drawLine(target, x, y + 5, x + 10, y + 5, color, 1);
    drawLine(target, x, y + 5, x + 10, y + 10, color, 1);
    return;
  }
  if (glyph === 'arc' || glyph === 'boomerang') {
    drawLine(target, x, y + 9, x + 5, y + 2, color, 1);
    drawLine(target, x + 5, y + 2, x + 10, y + (glyph === 'boomerang' ? 9 : 5), color, 1);
    return;
  }
  if (glyph === 'chevron' || glyph === 'arrow') {
    drawLine(target, x, y + 5, x + 10, y + 5, color, glyph === 'arrow' ? 2 : 1);
    drawLine(target, x + 10, y + 5, x + 6, y + 1, color, 1);
    drawLine(target, x + 10, y + 5, x + 6, y + 9, color, 1);
    return;
  }
  drawLine(target, x, y + 5, x + 11, y + 5, color, glyph === 'beam' ? 3 : 1);
}

function drawFingerprintStripe(target, fingerprint, x, y, width) {
  const bytes = createHash('sha256').update(fingerprint).digest();
  const bitWidth = Math.max(1, Math.floor(width / 32));
  for (let bit = 0; bit < 32; bit += 1) {
    const enabled = (bytes[Math.floor(bit / 8)] >> (bit % 8)) & 1;
    fillRect(target, x + bit * bitWidth, y, bitWidth, 3, enabled ? '#f1fff8' : '#25485d');
  }
}
```

Do not use random numbers. Encode the fingerprint stripe so visually close attacks still have different deterministic cells, while the main glyphs remain derived from actual profile mechanics.

- [ ] **Step 4: Add commands and generate assets**

Add to `package.json`:

```json
"assets:hostile-attacks": "node scripts/render-hostile-attack-gallery.mjs"
```

Run: `npm run assets:hostile-attacks`

Expected: three PNG paths and `{ "profiles": 44, "ok": true }` printed.

- [ ] **Step 5: Run gallery/mobile/performance tests and verify GREEN**

Run: `node --test tests/hostile-attack-gallery.test.mjs tests/hostile-projectile-renderer.test.mjs tests/renderer-performance.test.mjs`

Expected: PASS with 44 unique cells in all three viewports.

- [ ] **Step 6: Commit the gallery**

```bash
git add package.json scripts/render-hostile-attack-gallery.mjs tests/hostile-attack-gallery.test.mjs docs/assets/hostile-attack-gallery.png docs/assets/hostile-attack-gallery-mobile-portrait.png docs/assets/hostile-attack-gallery-mobile-landscape.png
git commit -m "feat: add hostile attack visual gallery"
```

### Task 24: Browser Acceptance, Documentation, and Full Verification

**Files:**
- Create: `scripts/hostile-attack-browser-audit.mjs`
- Modify: `package.json`
- Modify: `README.md`
- Modify: `docs/implementation-progress.md`

- [ ] **Step 1: Write the browser audit**

Create a Playwright Core script that accepts a preview base URL, starts the game through existing UI controls, visits levels 5/25/40/55 by setting `game.level` and calling `game.spawnLevel()`, holds movement for 3 seconds so world time advances, and records screenshots plus runtime JSON. Use exact assertions:

```js
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const LEVELS = [5, 25, 40, 55];
const baseUrl = process.argv[2] ?? 'http://127.0.0.1:4178';
const outputDirectory = resolve(process.argv[3] ?? 'output/hostile-attacks');
await mkdir(outputDirectory, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.message));
const report = [];

try {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.locator('#playerNameInput').fill('敌弹验收');
  await page.locator('#startNormalBtn').click();
  await page.waitForFunction(() => globalThis.pixelShootingAdventure?.state === 'playing');

  for (const level of LEVELS) {
    await page.evaluate((targetLevel) => {
      const game = globalThis.pixelShootingAdventure;
      game.level = targetLevel;
      game.spawnLevel();
      game.player.maxHealth = 100000;
      game.player.health = 100000;
      game.player.shieldCharges = 99;
    }, level);
    await page.keyboard.down('ArrowUp');
    const screenshotPath = resolve(outputDirectory, `level-${level}.png`);
    let result = null;
    let hostilePeak = 0;
    let maxThreatReserved = 0;
    let maxLegacyCount = 0;
    let maxInvalidCount = 0;
    for (let sample = 0; sample < 16; sample += 1) {
      await page.waitForTimeout(200);
      const current = await page.evaluate(() => {
        const game = globalThis.pixelShootingAdventure;
        const sources = game.boss ? [...game.enemies, game.boss] : game.enemies;
        return {
          level: game.level,
          profileIds: [...new Set(sources.map((source) => source.attackProfileId))].sort(),
          hostileCount: game.enemyProjectiles.filter((entity) => entity.hostileAttack).length,
          legacyCount: game.enemyProjectiles.filter((entity) => entity.owner === 'enemy' && !entity.hostileAttack).length,
          threatReserved: game.hostileAttackDirector.budget.reserved,
          threatLimit: game.hostileAttackDirector.budget.limit,
          invalidCount: game.enemyProjectiles.filter((entity) => ![entity.x, entity.y, entity.lifeMs].every(Number.isFinite)).length,
          pageState: game.state
        };
      });
      result = current;
      maxThreatReserved = Math.max(maxThreatReserved, current.threatReserved);
      maxLegacyCount = Math.max(maxLegacyCount, current.legacyCount);
      maxInvalidCount = Math.max(maxInvalidCount, current.invalidCount);
      if (current.hostileCount > hostilePeak) {
        hostilePeak = current.hostileCount;
        await page.screenshot({ path: screenshotPath, fullPage: false });
      }
    }
    await page.keyboard.up('ArrowUp');
    assert.equal(result.pageState, 'playing');
    assert.equal(maxLegacyCount, 0);
    assert.equal(maxInvalidCount, 0);
    assert.ok(hostilePeak > 0);
    assert.ok(maxThreatReserved <= result.threatLimit);
    report.push({ ...result, hostilePeak, maxThreatReserved, maxLegacyCount, maxInvalidCount, screenshotPath });
  }
  assert.deepEqual(report.map((entry) => entry.level), LEVELS);
  assert.deepEqual(pageErrors, []);
  const reportPath = resolve(outputDirectory, 'report.json');
  await writeFile(reportPath, JSON.stringify({ ok: true, pageErrors, report }, null, 2), 'utf8');
  console.log(JSON.stringify({ ok: true, reportPath, levels: LEVELS }));
} finally {
  await context.close();
  await browser.close();
}
```

Write screenshots to ignored `output/hostile-attacks/level-5.png`, `level-25.png`, `level-40.png`, and `level-55.png`; write `report.json` beside them.

- [ ] **Step 2: Add the browser command**

Add to `package.json`:

```json
"qa:hostile-attacks": "node scripts/hostile-attack-browser-audit.mjs"
```

- [ ] **Step 3: Update user-facing and implementation documentation**

Add this concise section to `README.md`:

```markdown
### 敌对攻击反制语言

- 亮青/空心：可由战斗刀等既有弹反能力消除。
- 橙红/实心：重弹、激光与冲锋，只能闪避。
- 紫色/网格：地面区、锚点与移动墙，需要换位或穿过至少 64px 的安全缺口。

44 套敌人攻击覆盖 11 章、55 关。生成验收画廊：`npm run assets:hostile-attacks`；运行重点关卡浏览器验收：先启动 Vite preview，再执行 `npm run qa:hostile-attacks -- http://127.0.0.1:4178`。
```

In `docs/implementation-progress.md`, append this exact implementation record. The final handoff message, rather than this durable design record, carries the fresh numeric test count and command output.

```markdown
## 2026-08-23 — 敌人攻击差异化

| 章节 | 单位覆盖 | 状态 | 自动化证据 |
| --- | ---: | --- | --- |
| 藤冠狩庭 | 4/4 | 已实施 | `hostile-attack-chapters.test.mjs` chapter 1 |
| 翠核眷族 | 4/4 | 已实施 | chapter 2 |
| 日冕阵列 | 4/4 | 已实施 | chapter 3 |
| 热债账庭 | 4/4 | 已实施 | chapter 4 |
| 第七锚群 | 4/4 | 已实施 | chapter 5 |
| 忆潮鲸群 | 4/4 | 已实施 | chapter 6 |
| 坠星双极 | 4/4 | 已实施 | chapter 7 |
| 断层门阵 | 4/4 | 已实施 | chapter 8 |
| 熵炉余烬 | 4/4 | 已实施 | chapter 9 |
| 崩解协议军 | 4/4 | 已实施 | chapter 10 |
| 零点王庭 | 4/4 | 已实施 | chapter 11 |

验收范围：44/44 档案、55 关确定性桌面模拟、三视口攻击画廊、重点关卡 5/25/40/55 浏览器验收，以及 `test/build/assets:verify/balance/qa:mobile`。桌面模拟不代表真实手机性能。
```

- [ ] **Step 4: Run focused source hygiene checks**

Run these exact searches and inspect every match:

```powershell
Select-String -Path js/game/*.js -Pattern "enemyProjectiles\.push|fireBossProjectile|fireFamilyVolley" -Context 1,2
Select-String -Path js/game/hostile-attack-*.js -Pattern "Math\.random|sort\(|slice\(-[0-9]+\)|shadowBlur"
$redFlags = @('T' + 'BD', 'T' + 'ODO', 'implement ' + 'later', 'similar ' + 'to')
Select-String -Path docs/superpowers/plans/2026-08-23-hostile-attack-diversity-implementation-plan.md -Pattern $redFlags
```

Expected: all campaign legacy pushes are behind the profile gate; runtime randomness is only the injected director RNG; every bounded slice matches 8/12 caps; hostile repeated drawing has no blur; placeholder scan returns no matches.

- [ ] **Step 5: Run the complete automated verification suite**

Run in order:

```bash
npm test
npm run build
npm run assets:hostile-attacks
npm run assets:verify
npm run balance
git diff --check
```

Expected: every command exits 0. Record the exact fresh test count rather than copying the previous 387-test baseline.

- [ ] **Step 6: Run browser acceptance against the production build**

Start the already-built app with `npm exec vite -- preview --host 127.0.0.1 --port 4178` in a managed background session, then run:

```bash
npm run qa:mobile -- http://127.0.0.1:4178
npm run qa:hostile-attacks -- http://127.0.0.1:4178
```

Expected: mobile portrait/landscape QA passes; hostile JSON reports levels `[5,25,40,55]`, all with `maxLegacyCount: 0`, `maxInvalidCount: 0`, `hostilePeak > 0`, and `maxThreatReserved` within its limit; four peak-action screenshots are nonblank and page errors are empty. Stop the managed preview session afterward.

- [ ] **Step 7: Review the final diff and commit documentation/audit tooling**

```bash
git status --short
git diff --stat
git diff --check
git add package.json scripts/hostile-attack-browser-audit.mjs README.md docs/implementation-progress.md
git commit -m "docs: verify hostile attack diversity rollout"
```

- [ ] **Step 8: Final branch verification**

Run:

```bash
git status --short --branch
git log --oneline --decorate -8
```

Expected: branch `codex/hostile-attack-diversity`, clean worktree, and the chapter/audit commits visible. Do not merge, push, or deploy until the user explicitly requests that delivery step.

## Implementation Notes

- Keep `const PROFILE_DEFINITIONS = [];` after the private `action/pattern/profile` helpers. Place every chapter's `PROFILE_DEFINITIONS.push(...)` block after that declaration, in chapter order, and keep the exported registry after all 11 blocks.
- Follow strict red–green–refactor for each checkbox group: confirm the intended failure before production code, then run the focused green command before committing.
- Keep changes surgical. The old AI helpers may remain for hidden trials and isolated fixtures; campaign sources must be gated by profile presence.
- Do not add a generic fallback hostile shot. Missing/invalid profiles disable only that source's remote attack and log once.
- Do not change player save data, leaderboard payloads, weapon progression, chapter order, enemy names, or collision boxes unrelated to the new hostile entities.
- If a chapter needs a new runtime concept not listed in Task 9, stop and update the design/plan rather than smuggling an ad hoc branch into `enemy-ai-system.js` or `game-engine.js`.
