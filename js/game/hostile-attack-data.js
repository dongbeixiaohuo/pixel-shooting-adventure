import { HOSTILE_ATTACK_PROFILE_PACK } from './hostile-attack-profile-pack.js';

export const ATTACK_PRIMITIVE = Object.freeze({
  AIMED: 'aimed',
  SPREAD: 'spread',
  RADIAL: 'radial',
  CURVE: 'curve',
  RETURN: 'return',
  SPLIT: 'split',
  HOMING: 'homing',
  BEAM: 'beam',
  ZONE: 'zone',
  CHARGE: 'charge',
  ATTACHMENT: 'attachment',
  WALL: 'wall'
});

export const COUNTER_KIND = Object.freeze({
  PARRY: 'parry',
  DODGE: 'dodge',
  REPOSITION: 'reposition'
});

export const TARGET_RULE = Object.freeze({
  SNAPSHOT: 'snapshot',
  CURRENT: 'current',
  HISTORY_OLDEST: 'history_oldest',
  HISTORY_RECENT: 'history_recent',
  HISTORY_THREE_STOPS: 'history_three_stops',
  STOP_HISTORY: 'stop_history',
  PREDICTED: 'predicted',
  LANE: 'lane',
  AXIS: 'axis',
  NEAREST_ALLY: 'nearest_ally',
  LOWEST_HEALTH_ALLY: 'lowest_health_ally',
  EDGE_TOP: 'edge_top',
  EDGE_BOTTOM: 'edge_bottom',
  FIXED: 'fixed'
});

export const ORIGIN_RULE = Object.freeze({
  SOURCE: 'source',
  FIXED: 'fixed',
  CHARGE_END: 'charge_end',
  CHARGE_TRAIL: 'charge_trail',
  CHARGE_TURNS: 'charge_turns',
  HISTORY_RECENT: 'history_recent',
  WORLD_BOUNCE: 'world_bounce',
  EDGE_TOP: 'edge_top',
  EDGE_BOTTOM: 'edge_bottom'
});

export const TRIGGER_TYPE = Object.freeze({
  COOLDOWN: 'cooldown',
  SOURCE_DEATH: 'source_death',
  HURT: 'hurt',
  LOW_HEALTH: 'low_health',
  ACTION_PULSE: 'action_pulse',
  SHIELD_ABSORB: 'shield_absorb',
  PLAYER_ATTACK: 'player_attack'
});

export const ATTACHMENT_KIND = Object.freeze({
  SPORE: 'spore',
  POD: 'pod',
  TETHER: 'tether',
  MINE: 'mine',
  ANCHOR: 'anchor',
  SHIELD: 'shield',
  BROADCAST: 'broadcast'
});

export const THREAT_LIMITS = Object.freeze({
  normal: 16,
  boss: 22
});

export const THREAT_COSTS = Object.freeze({
  light: 1,
  heavy: 2,
  field: 3,
  fullScreen: 4
});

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

export class HostileAttackProfileError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HostileAttackProfileError';
  }
}

// Authored profiles are exhaustively validated in source tests and the dev server.
// Production keeps the same normalized/frozen data without repeating those static checks at startup.
const VALIDATE_AUTHORED_DATA = import.meta.env?.DEV !== false;

const PRIMITIVES = new Set(Object.values(ATTACK_PRIMITIVE));
const COUNTERS = new Set(Object.values(COUNTER_KIND));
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
  'replayRecordedPath', 'reverseRecordedPath', 'safeGap', 'safeLane', 'segments', 'shape', 'size',
  'spawnAtEachHistoryPoint', 'spawnFromSplitChild', 'speed', 'speedBuff', 'splitAfterMs',
  'spread', 'tag', 'targetRule', 'thickness', 'trackUntilRelease', 'trailEveryMs',
  'turnRate', 'wallCount', 'width', 'zigzagOffset',
  // Task 5 compatibility fields remain finite and ID-independent while older fixtures migrate.
  '__proto__', 'angle', 'gapCenter', 'hostId', 'hostRule', 'movesSource', 'petalCount',
  'petalDistance', 'petalRadius', 'pulseActiveMs', 'safeAngle', 'targetEntityId',
  'targetMode', 'telegraphKind'
]);

function fail(message) {
  throw new HostileAttackProfileError(message);
}

function isRecord(value) {
  try {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  } catch {
    return false;
  }
}

function withProfileError(label, operation) {
  try {
    return operation();
  } catch (error) {
    if (error instanceof HostileAttackProfileError) throw error;
    fail(`${label} could not be validated`);
  }
}

function deepClone(value, ancestors = new WeakSet()) {
  return withProfileError('hostile attack value', () => deepCloneUnchecked(value, ancestors));
}

function deepCloneUnchecked(value, ancestors) {
  if (value === null || ['string', 'boolean', 'number'].includes(typeof value)) return value;
  if (typeof value !== 'object') fail('hostile attack value contains an unsupported value');
  const isArray = Array.isArray(value);
  const prototype = isArray ? Array.prototype : Object.getPrototypeOf(value);
  if (!isArray && prototype !== null && prototype !== Object.prototype) {
    fail('hostile attack value must contain only plain objects');
  }
  if (ancestors.has(value)) fail('hostile attack value must not contain cycles');
  ancestors.add(value);
  if (isArray) {
    const clone = value.map((item) => deepCloneUnchecked(item, ancestors));
    ancestors.delete(value);
    return clone;
  }
  const clone = Object.create(prototype === null ? null : Object.prototype);
  for (const [key, item] of Object.entries(value)) {
    Object.defineProperty(clone, key, {
      value: deepCloneUnchecked(item, ancestors),
      enumerable: true,
      writable: true,
      configurable: true
    });
  }
  ancestors.delete(value);
  return clone;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function frozenCopy(value) {
  return deepFreeze(deepClone(value));
}

function requireRecord(value, label) {
  if (!isRecord(value)) fail(`${label} must be an object`);
  return value;
}

function requireArray(value, label) {
  if (!Array.isArray(value)) fail(`${label} must be an array`);
  return value;
}

function requireFinite(value, label) {
  if (!Number.isFinite(value)) fail(`${label} must be finite`);
  return value;
}

function requireString(value, label) {
  if (typeof value !== 'string' || value.length === 0) fail(`${label} is required`);
  return value;
}

export function validateHostileAttackVocabulary({ primitive, params, trigger } = {}) {
  if (params !== undefined) {
    requireRecord(params, 'action.params');
    const targetRule = Object.hasOwn(params, 'targetRule') ? params.targetRule : undefined;
    const originRule = Object.hasOwn(params, 'originRule') ? params.originRule : undefined;
    const attachmentKind = Object.hasOwn(params, 'attachmentKind') ? params.attachmentKind : undefined;
    if (targetRule !== undefined && !TARGET_RULES.has(targetRule)) {
      fail(`Unknown target rule: ${targetRule}`);
    }
    if (originRule !== undefined && !ORIGIN_RULES.has(originRule)) {
      fail(`Unknown origin rule: ${originRule}`);
    }
    if (primitive === ATTACK_PRIMITIVE.ATTACHMENT && !ATTACHMENTS.has(attachmentKind)) {
      fail(`Unknown attachment kind: ${attachmentKind}`);
    }
    for (const key of Object.keys(params)) {
      if (!ALLOWED_ACTION_PARAM_KEYS.has(key)) fail(`Unknown action parameter: ${key}`);
    }
  }

  if (trigger !== undefined) {
    requireRecord(trigger, 'pattern.trigger');
    const triggerType = Object.hasOwn(trigger, 'type') ? trigger.type : TRIGGER_TYPE.COOLDOWN;
    if (!TRIGGERS.has(triggerType)) fail(`Unknown trigger: ${triggerType}`);
    if ([
      TRIGGER_TYPE.HURT,
      TRIGGER_TYPE.ACTION_PULSE,
      TRIGGER_TYPE.SHIELD_ABSORB,
      TRIGGER_TYPE.PLAYER_ATTACK
    ].includes(triggerType) && (!Number.isFinite(trigger.threshold) || trigger.threshold < 0)) {
      fail(`Trigger ${triggerType} needs a finite non-negative threshold`);
    }
    if (triggerType === TRIGGER_TYPE.LOW_HEALTH
      && (!Number.isFinite(trigger.maxHealthRatio)
        || trigger.maxHealthRatio < 0
        || trigger.maxHealthRatio > 1)) {
      fail('low_health maxHealthRatio must stay between 0 and 1');
    }
  }
  return true;
}

export function defineAction(input = {}) {
  return withProfileError('action', () => defineActionUnchecked(input));
}

function defineActionUnchecked(input) {
  const atMs = input.atMs === undefined ? 0 : input.atMs;
  const maxHits = input.maxHits === undefined ? 1 : input.maxHits;
  const params = input.params === undefined ? {} : input.params;

  if (VALIDATE_AUTHORED_DATA) {
    requireRecord(input, 'action');
    if (!PRIMITIVES.has(input.primitive)) fail(`unknown attack primitive: ${input.primitive}`);
    if (!COUNTERS.has(input.counterKind)) fail(`unknown counter kind: ${input.counterKind}`);
    requireFinite(atMs, 'action.atMs');
    if (atMs < 0) fail('action.atMs must be non-negative');
    requireFinite(input.damageShare, 'action.damageShare');
    if (input.damageShare < 0 || input.damageShare > 1) fail('action.damageShare must be between 0 and 1');
    if (!Number.isInteger(maxHits) || maxHits < 1 || maxHits > 12) fail('action.maxHits must be an integer from 1 to 12');
    requireString(input.visualKind, 'action.visualKind');
    requireRecord(params, 'action.params');
    validateHostileAttackVocabulary({ primitive: input.primitive, params });
  }

  return frozenCopy({
    atMs,
    primitive: input.primitive,
    counterKind: input.counterKind,
    visualKind: input.visualKind,
    damageShare: input.damageShare,
    maxHits,
    params
  });
}

export function definePattern(input = {}) {
  return withProfileError('pattern', () => definePatternUnchecked(input));
}

function definePatternUnchecked(input) {
  const id = input.id;
  const actionsInput = input.actions === undefined ? [] : input.actions;
  const actions = actionsInput.map(defineAction);
  const telegraphMs = input.telegraphMs;
  const repeatTelegraphScale = input.repeatTelegraphScale === undefined ? 0.75 : input.repeatTelegraphScale;
  const recoverMs = input.recoverMs;
  const threatCost = input.threatCost;
  const fullScreen = input.fullScreen === undefined ? false : input.fullScreen;
  const trigger = input.trigger === undefined ? {} : input.trigger;
  const telegraph = input.telegraph === undefined ? {} : input.telegraph;

  if (VALIDATE_AUTHORED_DATA) {
    requireRecord(input, 'pattern');
    requireString(id, 'pattern.id');
    requireArray(actionsInput, 'pattern.actions');
    for (let index = 0; index < actionsInput.length; index += 1) {
      if (!Object.prototype.hasOwnProperty.call(actionsInput, index)) fail(`pattern.actions[${index}] is required`);
    }
    requireFinite(telegraphMs, 'pattern.telegraphMs');
    const minimumTelegraphMs = actions.some((action) => action.counterKind === COUNTER_KIND.REPOSITION) ? 700 : 550;
    if (telegraphMs < minimumTelegraphMs) fail(`pattern.telegraphMs must be at least ${minimumTelegraphMs}`);
    requireFinite(repeatTelegraphScale, 'pattern.repeatTelegraphScale');
    if (repeatTelegraphScale < 0.75 || repeatTelegraphScale > 1) fail('pattern.repeatTelegraphScale must be between 0.75 and 1');
    requireFinite(recoverMs, 'pattern.recoverMs');
    if (recoverMs < 0) fail('pattern.recoverMs must be non-negative');
    if (!Number.isInteger(threatCost) || threatCost < 1 || threatCost > 4) fail('pattern.threatCost must be an integer from 1 to 4');
    if (typeof fullScreen !== 'boolean') fail('pattern.fullScreen must be boolean');
    requireRecord(trigger, 'pattern.trigger');
    requireRecord(telegraph, 'pattern.telegraph');
    validateHostileAttackVocabulary({ trigger });
    if (actions.reduce((sum, action) => sum + action.damageShare, 0) > 1.000001) {
      fail('pattern action damageShare total must not exceed 1');
    }
    for (const action of actions) {
      if (action.primitive !== ATTACK_PRIMITIVE.WALL) continue;
      const gapSize = action.params.gapSize;
      if (!Number.isFinite(gapSize) || gapSize < 64) fail('wall action gapSize must be at least 64');
      if (telegraph.safeGap !== undefined && (!Number.isFinite(telegraph.safeGap) || telegraph.safeGap < 64)) {
        fail('wall telegraph safeGap must be at least 64');
      }
    }
  }

  return frozenCopy({
    id,
    telegraphMs,
    repeatTelegraphScale,
    recoverMs,
    threatCost,
    fullScreen,
    trigger: { type: TRIGGER_TYPE.COOLDOWN, ...trigger },
    telegraph,
    actions
  });
}

function normalizePhase(phase) {
  if (VALIDATE_AUTHORED_DATA) requireRecord(phase, 'profile phase');
  const normalized = deepClone(phase);
  if (normalized.rotation === undefined) normalized.rotation = [];
  if (VALIDATE_AUTHORED_DATA) requireArray(normalized.rotation, 'phase.rotation');
  normalized.rotation = [...normalized.rotation];
  return frozenCopy(normalized);
}

function normalizePatterns(patternsInput) {
  const patterns = Array.isArray(patternsInput)
    ? patternsInput
    : isRecord(patternsInput) ? Object.values(patternsInput) : null;
  if (VALIDATE_AUTHORED_DATA) requireArray(patterns, 'profile.patterns');
  const normalized = Object.create(null);
  for (const patternInput of patterns) {
    const pattern = definePattern(patternInput);
    if (VALIDATE_AUTHORED_DATA
      && Object.prototype.hasOwnProperty.call(normalized, pattern.id)) fail(`duplicate pattern ID: ${pattern.id}`);
    normalized[pattern.id] = pattern;
  }
  return normalized;
}

function assertPatternReferences(rotation, patterns, label) {
  for (const patternId of rotation) {
    if (typeof patternId !== 'string' || !Object.prototype.hasOwnProperty.call(patterns, patternId)) {
      fail(`${label} references missing pattern: ${patternId}`);
    }
  }
}

export function defineAttackProfile(input = {}) {
  return withProfileError('attack profile', () => defineAttackProfileUnchecked(input));
}

function defineAttackProfileUnchecked(input) {
  const id = input.id;
  const name = input.name;
  const boss = input.boss === undefined ? false : input.boss;
  const initialCooldownMs = input.initialCooldownMs === undefined ? 600 : input.initialCooldownMs;
  const rotation = input.rotation === undefined ? [] : input.rotation;
  const patterns = normalizePatterns(input.patterns);
  const phasesInput = input.phases === undefined ? [] : input.phases;
  const phases = Array.isArray(phasesInput)
    ? phasesInput.map(normalizePhase)
    : isRecord(phasesInput)
      ? Object.fromEntries(Object.entries(phasesInput).map(([key, phase]) => [key, normalizePhase(phase)]))
      : null;

  if (VALIDATE_AUTHORED_DATA) {
    requireRecord(input, 'attack profile');
    requireString(id, 'profile.id');
    requireString(name, 'profile.name');
    requireArray(rotation, 'profile.rotation');
    if (typeof boss !== 'boolean') fail('profile.boss must be boolean');
    if (phases === null) fail('profile.phases must be an array or object');
    requireFinite(initialCooldownMs, 'profile.initialCooldownMs');
    if (initialCooldownMs < 0) fail('profile.initialCooldownMs must be non-negative');
    assertPatternReferences(rotation, patterns, 'profile.rotation');
    const phaseValues = Array.isArray(phases) ? phases : Object.values(phases ?? {});
    for (const phase of phaseValues) assertPatternReferences(phase.rotation, patterns, 'phase.rotation');
    if (boss) {
      for (const pattern of Object.values(patterns)) {
        if (pattern.telegraphMs < 800) fail(`boss pattern ${pattern.id} requires telegraphMs of at least 800`);
      }
    }
  }
  const frozenRotation = [...rotation];

  return frozenCopy({
    id,
    name,
    boss,
    initialCooldownMs,
    rotation: frozenRotation,
    phases,
    patterns
  });
}

function canonicalize(value) {
  if (value === null) return ['null'];
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return ['number', 'NaN'];
    if (value === Infinity) return ['number', 'Infinity'];
    if (value === -Infinity) return ['number', '-Infinity'];
    return ['number', Object.is(value, -0) ? '-0' : value];
  }
  if (typeof value === 'string') return ['string', value];
  if (typeof value === 'boolean') return ['boolean', value];
  if (Array.isArray(value)) return ['array', value.map(canonicalize)];
  if (!isRecord(value)) return [typeof value];
  return ['object', Object.keys(value).sort().map((key) => [key, canonicalize(value[key])])];
}

export function getAttackFingerprint(profile) {
  const patterns = Object.fromEntries(
    Object.keys(profile.patterns).sort().map((id) => {
      const pattern = profile.patterns[id];
      return [id, {
        telegraphMs: pattern.telegraphMs,
        repeatTelegraphScale: pattern.repeatTelegraphScale,
        recoverMs: pattern.recoverMs,
        threatCost: pattern.threatCost,
        fullScreen: pattern.fullScreen,
        trigger: pattern.trigger,
        telegraph: pattern.telegraph,
        actions: pattern.actions
      }];
    })
  );
  return JSON.stringify(canonicalize({
    rotation: profile.rotation,
    phases: profile.phases,
    patterns
  }));
}

export function getPatternTelegraphMs(pattern, firstUse) {
  if (firstUse) return pattern.telegraphMs;
  const minimum = pattern.actions.some((action) => action.counterKind === COUNTER_KIND.REPOSITION) ? 700 : 550;
  return Math.max(minimum, pattern.telegraphMs * pattern.repeatTelegraphScale);
}

export function createHostileAttackRegistry(definitions, options = {}) {
  return withProfileError('hostile attack registry', () => createHostileAttackRegistryUnchecked(definitions, options));
}

function createHostileAttackRegistryUnchecked(definitions, options) {
  const sourceDefinitions = Array.isArray(definitions)
    ? definitions
    : isRecord(definitions) ? Object.values(definitions) : null;
  if (VALIDATE_AUTHORED_DATA) requireArray(sourceDefinitions, 'hostile attack definitions');
  const registry = Object.create(null);
  const fingerprints = VALIDATE_AUTHORED_DATA ? new Map() : null;
  for (const definition of sourceDefinitions) {
    const profile = defineAttackProfile(definition);
    if (VALIDATE_AUTHORED_DATA) {
      if (Object.prototype.hasOwnProperty.call(registry, profile.id)) fail(`duplicate profile ID: ${profile.id}`);
      const fingerprint = getAttackFingerprint(profile);
      if (fingerprints.has(fingerprint)) fail(`duplicate attack fingerprint: ${profile.id}`);
      fingerprints.set(fingerprint, profile.id);
    }
    registry[profile.id] = profile;
  }
  if (VALIDATE_AUTHORED_DATA && options.requireAll) {
    const expected = new Set(ALL_HOSTILE_SOURCE_IDS);
    const actual = new Set(Object.keys(registry));
    const missing = ALL_HOSTILE_SOURCE_IDS.filter((id) => !actual.has(id));
    const extra = Object.keys(registry).filter((id) => !expected.has(id));
    if (missing.length || extra.length) {
      fail(`hostile attack source IDs mismatch (missing: ${missing.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'})`);
    }
  }
  return deepFreeze(registry);
}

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

const PROFILE_DEFINITIONS = [];
let HIDDEN_TRIAL_DEFINITION;
if (import.meta.env?.DEV !== false) {
PROFILE_DEFINITIONS.push(
  profile('thorn_hound', '棘跃扑杀', false, ['leap_sprout'], [
    pattern('leap_sprout', 700, 980, 3, { kind: 'path', color: '#78ef8f' }, [
      action('charge', 'dodge', 'thorn_leap', 0.55, { speed: 420, durationMs: 460, width: 30, targetRule: 'snapshot', trailEveryMs: 0 }),
      action('zone', 'reposition', 'sprout_line', 0.45, { shape: 'line', radius: 22, length: 180, width: 10, activeMs: 1200, pulseMs: 400, targetRule: 'snapshot', originRule: 'charge_end' }, 420, 3)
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
PROFILE_DEFINITIONS.push(
  profile('memory_fry', '迟影追游', false, ['delayed_swim'], [
    pattern('delayed_swim', 620, 1150, 2, { kind: 'path', color: '#ff6b45' }, [
      action('charge', 'dodge', 'memory_route_charge', 1, { speed: 320, durationMs: 760, width: 24, targetRule: 'history_oldest', pathRule: 'recorded_player_segment' })
    ])
  ]),
  profile('recall_scribe', '三刻回忆弹', false, ['three_stops'], [
    pattern('three_stops', 580, 1080, 2, { kind: 'line', color: '#7ffcff' }, [
      action('aimed', 'parry', 'oldest_memory_bolt', 0.34, { speed: 265, lifeMs: 2600, size: 9, targetRule: 'stop_history', historyIndex: 0 }),
      action('aimed', 'parry', 'middle_memory_bolt', 0.33, { speed: 285, lifeMs: 2400, size: 9, targetRule: 'stop_history', historyIndex: 1 }, 180),
      action('aimed', 'parry', 'recent_memory_bolt', 0.33, { speed: 305, lifeMs: 2200, size: 9, targetRule: 'stop_history', historyIndex: 2 }, 360)
    ])
  ]),
  profile('archive_maw', '路径封存', false, ['archive_route'], [
    pattern('archive_route', 740, 1480, 3, { kind: 'path', color: '#b86cff' }, [
      action('attachment', 'reposition', 'memory_route_mines', 0.25, { attachmentKind: 'mine', health: 10, armMs: 450, activeMs: 2800, radius: 14, targetRule: 'history_three_stops', spawnAtEachHistoryPoint: true, tag: 'archive_route' }),
      action('zone', 'reposition', 'ordered_memory_blast', 0.75, { shape: 'circle', radius: 42, activeMs: 1600, pulseMs: 400, orderFromHistory: true, requiresAliveTag: 'archive_route', targetRule: 'history_three_stops' }, 450, 3)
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
      action('spread', 'parry', 'memory_mirror_wave', 0.45, { count: 6, spread: 1.35, speed: 250, lifeMs: 2800, size: 9, targetRule: 'history_recent', mirrorX: true, replayRecordedPath: true }),
      action('zone', 'reposition', 'tidal_memory_floor', 0.55, { shape: 'ordered_lanes', radius: 54, activeMs: 2000, pulseMs: 500, orderFromHistory: true, targetRule: 'history_three_stops' }, 260, 3)
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.67, rotation: ['record_tide'] },
    { minHealthRatio: 0.34, rotation: ['record_tide', 'reverse_tide'] },
    { minHealthRatio: 0, rotation: ['record_tide', 'reverse_tide', 'mirror_tide'] }
  ])
);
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
PROFILE_DEFINITIONS.push(
  profile('null_knight', '零轴断行', false, ['axis_break'], [
    pattern('axis_break', 720, 1120, 3, { kind: 'lane', color: '#ff6b45' }, [
      action('charge', 'dodge', 'null_axis_cut', 0.7, { speed: 430, durationMs: 500, width: 32, targetRule: 'axis', axisLock: true }),
      action('zone', 'reposition', 'axis_reverse_pull', 0.3, { shape: 'lane', radius: 60, activeMs: 720, pulseMs: 360, targetRule: 'axis', pullOppositeCharge: 82 }, 420, 2)
    ])
  ]),
  profile('zero_cantor', '静默节拍', false, ['silent_beats'], [
    pattern('silent_beats', 760, 1380, 3, { kind: 'circle', color: '#b86cff' }, [
      action('zone', 'reposition', 'silent_ring_one', 0.34, { shape: 'ring', radius: 54, activeMs: 500, pulseMs: 250, targetRule: 'current', beat: 1 }),
      action('zone', 'reposition', 'silent_ring_two', 0.33, { shape: 'ring', radius: 92, activeMs: 500, pulseMs: 250, targetRule: 'current', beat: 2 }, 360),
      action('zone', 'reposition', 'silent_ring_three', 0.33, { shape: 'ring', radius: 132, activeMs: 500, pulseMs: 250, targetRule: 'current', beat: 3 }, 720)
    ])
  ]),
  profile('whiteout_mimic', '残响拼接', false, ['thorn_anchor_echo', 'solar_memory_echo'], [
    pattern('thorn_anchor_echo', 700, 1160, 3, { kind: 'path', color: '#7ffcff' }, [
      action('spread', 'parry', 'mimic_leaf_cross', 0.45, { count: 2, spread: 1.12, speed: 320, lifeMs: 2200, size: 9, targetRule: 'snapshot' }),
      action('return', 'dodge', 'mimic_anchor_replay', 0.55, { speed: 220, returnAfterMs: 480, returnSpeed: 330, lifeMs: 2600, size: 13, targetRule: 'snapshot' }, 300)
    ]),
    pattern('solar_memory_echo', 760, 1280, 4, { kind: 'wall', color: '#b86cff', safeGap: 86 }, [
      action('beam', 'dodge', 'mimic_sunline', 0.5, { length: 980, width: 13, activeMs: 320, targetRule: 'history_recent' }),
      action('zone', 'reposition', 'mimic_memory_lane', 0.5, { shape: 'ordered_lanes', radius: 48, activeMs: 1600, pulseMs: 400, orderFromHistory: true, targetRule: 'history_three_stops' }, 260, 3)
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
      action('zone', 'reposition', 'regent_memory_floor', 0.3, { shape: 'ordered_lanes', radius: 50, activeMs: 1600, pulseMs: 400, orderFromHistory: true, targetRule: 'history_three_stops' }, 360, 3)
    ], { fullScreen: true })
  ], [
    { minHealthRatio: 0.67, rotation: ['gravity_gate_final'] },
    { minHealthRatio: 0.34, rotation: ['gravity_gate_final', 'anchor_echo_final'] },
    { minHealthRatio: 0, rotation: ['gravity_gate_final', 'anchor_echo_final', 'memory_tide_final'] }
  ])
);
// The hidden trial reuses the seven-anchor artwork, not its ordinary chapter moves.
// Keep this encounter-only variant separate from the 44-source campaign catalogue.
HIDDEN_TRIAL_DEFINITION = profile('rift_trial_anchor', '镜中回声', true, ['rift_echo', 'rift_crossfire'], [
  pattern('rift_echo', 820, 1040, 3, { kind: 'line', color: '#f07cff' }, [
    action('aimed', 'parry', 'rift_old_memory', 0.3, { speed: 285, lifeMs: 2600, size: 9, targetRule: 'stop_history', historyIndex: 0 }),
    action('aimed', 'parry', 'rift_recent_memory', 0.3, { speed: 285, lifeMs: 2600, size: 9, targetRule: 'stop_history', historyIndex: 2 }),
    action('aimed', 'dodge', 'rift_present', 0.4, { speed: 340, lifeMs: 2400, size: 11, targetRule: 'snapshot', lockAfterTelegraph: true })
  ]),
  pattern('rift_crossfire', 900, 1180, 4, { kind: 'radial', color: '#e2b5ff' }, [
    action('radial', 'parry', 'rift_open_ring', 1, { count: 12, gapRadians: 0.9, speed: 265, lifeMs: 2600, size: 9, targetRule: 'snapshot' })
  ], { fullScreen: true })
], [
  { minHealthRatio: 0.55, rotation: ['rift_echo'] },
  { minHealthRatio: 0, rotation: ['rift_echo', 'rift_crossfire'] }
]);
}

export function expandAuthoredAttackData({ profiles, hidden, quick }) {
  const expandProfile = (row) => ({
    id: row[0], name: row[1], boss: row[2], initialCooldownMs: row[3],
    rotation: row[4], phases: row[5],
    patterns: Object.assign(Object.create(null), Object.fromEntries(row[6].map((pattern) => [pattern[0], {
      id: pattern[0], telegraphMs: pattern[1], repeatTelegraphScale: pattern[2],
      recoverMs: pattern[3], threatCost: pattern[4], fullScreen: pattern[5],
      trigger: pattern[6], telegraph: pattern[7],
      actions: pattern[8].map((action) => ({
        atMs: action[0], primitive: action[1], counterKind: action[2],
        visualKind: action[3], damageShare: action[4], maxHits: action[5], params: action[6]
      }))
    }])))
  });
  return { profiles: profiles.map(expandProfile), hidden: expandProfile(hidden),
    quick: quick?.map(expandProfile) };
}

export function createPackedAttackRegistry(profiles) {
  return deepFreeze(Object.assign(Object.create(null),
    Object.fromEntries(profiles.map((profile) => [profile.id, profile]))));
}

async function decodeAuthoredAttackData() {
  const bytes = Uint8Array.from(atob(HOSTILE_ATTACK_PROFILE_PACK), (character) => character.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return JSON.parse(await new Response(stream).text());
}

// Keep readable authoring tables in source/dev; ship their verified normalized Deflate pack.
const RUNTIME_ATTACK_DATA = import.meta.env?.DEV === false
  ? expandAuthoredAttackData(await decodeAuthoredAttackData())
  : { profiles: PROFILE_DEFINITIONS, hidden: HIDDEN_TRIAL_DEFINITION };

export const AUTHORED_ATTACK_DATA = RUNTIME_ATTACK_DATA;
export const HOSTILE_ATTACK_PROFILES = import.meta.env?.DEV === false
  ? createPackedAttackRegistry(RUNTIME_ATTACK_DATA.profiles)
  : createHostileAttackRegistry(RUNTIME_ATTACK_DATA.profiles, { requireAll: true });
export const HIDDEN_TRIAL_ATTACK_PROFILE = import.meta.env?.DEV === false
  ? deepFreeze(RUNTIME_ATTACK_DATA.hidden)
  : defineAttackProfile(RUNTIME_ATTACK_DATA.hidden);

export function validateHostileAttackProfiles(registry = HOSTILE_ATTACK_PROFILES) {
  return withProfileError('hostile attack registry', () => {
    createHostileAttackRegistry(Object.values(registry), { requireAll: true });
    const fingerprints = new Set(Object.values(registry).map(getAttackFingerprint));
    const primitives = new Set(Object.values(registry).flatMap((profile) =>
      Object.values(profile.patterns).flatMap((entry) => entry.actions.map((action) => action.primitive))
    ));
    return Object.freeze({ profileCount: Object.keys(registry).length, fingerprintCount: fingerprints.size, primitiveCount: primitives.size });
  });
}

export function getHostileAttackProfile(sourceOrId) {
  if (typeof sourceOrId === 'string') {
    if (sourceOrId === HIDDEN_TRIAL_ATTACK_PROFILE.id) return HIDDEN_TRIAL_ATTACK_PROFILE;
    return Object.prototype.hasOwnProperty.call(HOSTILE_ATTACK_PROFILES, sourceOrId)
      ? HOSTILE_ATTACK_PROFILES[sourceOrId]
      : null;
  }
  if (!isRecord(sourceOrId)) return null;
  let candidate;
  for (const key of ['attackProfileId', 'visualId', 'type', 'archetype']) {
    const value = sourceOrId[key];
    if (value !== null && value !== undefined) {
      candidate = value;
      break;
    }
  }
  return typeof candidate === 'string' ? getHostileAttackProfile(candidate) : null;
}
