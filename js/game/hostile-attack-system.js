import {
  ATTACK_PRIMITIVE,
  COUNTER_KIND,
  ORIGIN_RULE,
  TARGET_RULE,
  TRIGGER_TYPE,
  THREAT_LIMITS,
  getHostileAttackProfile,
  getPatternTelegraphMs,
  validateHostileAttackVocabulary
} from './hostile-attack-data.js';
import { clamp, normalize } from '../core/math.js';
import { setChapterCastPose, trackQuickHoundCharge } from './hostile-visual-system.js';
import { beamSegments } from './hostile-beam-geometry.js';
import { wallSpawnGeometry, wallCollisionShapes, wallEntryCue } from './hostile-wall-geometry.js';

const ATTACK_PRIMITIVES = new Set(Object.values(ATTACK_PRIMITIVE));
const COUNTER_KINDS = new Set(Object.values(COUNTER_KIND));
const SPATIAL_PRIMITIVES = new Set([
  ATTACK_PRIMITIVE.BEAM,
  ATTACK_PRIMITIVE.ZONE,
  ATTACK_PRIMITIVE.CHARGE,
  ATTACK_PRIMITIVE.ATTACHMENT,
  ATTACK_PRIMITIVE.WALL
]);
const WORLD_WIDTH = 800;
const WORLD_HEIGHT = 600;
const MAX_COLLISION_SHAPES = 8;
const MAX_LIVE_TAGS = 8;
const AUTHORED_TARGET_ENTITY_ID = Symbol('authoredTargetEntityId');
const authoredTargetSelectionByPoint = new WeakMap();
const boundTargetByHostileEntity = new WeakMap();
const castActionTargetsByState = new WeakMap();
const orderedTagProvidersByState = new WeakMap();
// Replay data belongs to one attack-state lifetime. Weak ownership keeps it out of
// serialized state and makes clear/reset state replacement discard old recordings.
const recordedPathByState = new WeakMap();
const releasedRouteTargetsByState = new WeakMap();
const relatedProjectilesByHostileEntity = new WeakMap();
const cadenceSourcesByBroadcast = new WeakMap();
const boundWallByCharge = new WeakMap();
const pushedWallMotion = new WeakMap();
const FOLLOW_WALL_CROSSING_CLEARANCE = 40;
const NEAREST_ALLY_ATTACHMENT_KINDS = new Set(['tether', 'spore', 'broadcast']);

export const MAX_HOSTILE_ATTACK_ENTITIES = 160;

let nextStandaloneEntityId = 1;
const HOSTILE_SPAWN_RESERVATION = Symbol('hostileSpawnReservation');
const HOSTILE_CAPACITY_DOMAIN = Symbol('hostileCapacityDomain');
const capacityDomainByProjectileView = new WeakMap();
const pendingCapacityByDomain = new WeakMap();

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

  reserve({ castId, cost, fullScreen = false, sourceId } = {}) {
    if (typeof castId !== 'string' || castId.length === 0) return false;
    if (!Number.isInteger(cost) || cost < 1 || cost > 4) return false;
    if (typeof fullScreen !== 'boolean') return false;
    if (this.reservations.has(castId)) return false;
    if (fullScreen && this.fullScreenCastId !== null) return false;
    if (this.fullScreenCastId !== null && cost > 1) {
      const fullScreenReservation = this.reservations.get(this.fullScreenCastId);
      const hasOwner = typeof sourceId === 'string' && sourceId.length > 0;
      if (!hasOwner || fullScreenReservation?.sourceId !== sourceId) return false;
    }

    if (fullScreen) {
      for (const reservation of this.reservations.values()) {
        if (reservation.cost > 1) return false;
      }
    }

    if (this.reserved + cost > this.limit) return false;

    this.reservations.set(castId, Object.freeze({ cost, fullScreen, sourceId }));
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

function createAttackState(cooldownMs = 0) {
  return {
    phase: 'cooldown',
    elapsedMs: 0,
    cooldownMs,
    rotationIndex: 0,
    phaseIndex: 0,
    patternId: null,
    castId: null,
    reservationCost: 0,
    targetSnapshot: null,
    firedActionIndexes: [],
    firstUsePatternIds: [],
    history: [],
    historySampleMs: 0,
    liveTags: [],
    phaseTransitionMs: 0,
    disabledReason: null
  };
}

function getCenter(entity) {
  return {
    x: entity.x + (entity.w ?? entity.width ?? 0) / 2,
    y: entity.y + (entity.h ?? entity.height ?? 0) / 2
  };
}

function finitePoint(point, fallback = { x: 0, y: 0 }) {
  const fallbackX = Number.isFinite(fallback?.x) ? fallback.x : 0;
  const fallbackY = Number.isFinite(fallback?.y) ? fallback.y : 0;
  try {
    return {
      x: Number.isFinite(point?.x) ? point.x : fallbackX,
      y: Number.isFinite(point?.y) ? point.y : fallbackY
    };
  } catch {
    return { x: fallbackX, y: fallbackY };
  }
}

function finiteCenter(entity, fallback = { x: 0, y: 0 }) {
  try {
    return finitePoint(getCenter(entity ?? {}), fallback);
  } catch {
    return finitePoint(fallback);
  }
}

function readEntityId(entity) {
  try {
    const entityId = entity?.id;
    return typeof entityId === 'string' ? entityId : null;
  } catch {
    return null;
  }
}

function targetPointForEntity(entity, fallback) {
  const point = finiteCenter(entity, fallback);
  const entityId = readEntityId(entity);
  if (entity !== null && (typeof entity === 'object' || typeof entity === 'function')) {
    authoredTargetSelectionByPoint.set(point, Object.freeze({ entity, entityId }));
  }
  if (typeof entityId === 'string') {
    Object.defineProperty(point, AUTHORED_TARGET_ENTITY_ID, { value: entityId });
  }
  return point;
}

function copyAuthoredTarget(point) {
  const copy = finitePoint(point);
  let targetEntityId = null;
  try {
    targetEntityId = point?.[AUTHORED_TARGET_ENTITY_ID];
  } catch {
    targetEntityId = null;
  }
  if (typeof targetEntityId === 'string') {
    Object.defineProperty(copy, AUTHORED_TARGET_ENTITY_ID, { value: targetEntityId });
  }
  const selection = authoredTargetSelectionByPoint.get(point);
  if (selection) authoredTargetSelectionByPoint.set(copy, selection);
  return copy;
}

function authoredTargetEntityId(point) {
  try {
    const targetEntityId = point?.[AUTHORED_TARGET_ENTITY_ID];
    return typeof targetEntityId === 'string' ? targetEntityId : null;
  } catch {
    return null;
  }
}

function authoredTargetSelection(point) {
  try {
    return authoredTargetSelectionByPoint.get(point) ?? null;
  } catch {
    return null;
  }
}

function collectionHasReference(collection, reference) {
  if (!Array.isArray(collection) || !reference) return false;
  try {
    for (const candidate of collection) {
      if (candidate === reference) return true;
    }
  } catch {
    return false;
  }
  return false;
}

function bindHostileEntityTarget(entity, target, targetId = null) {
  if (!entity || !target) return;
  boundTargetByHostileEntity.set(entity, {
    target,
    targetId: typeof targetId === 'string' ? targetId : null,
    lost: false
  });
}

function selectorHistory(context) {
  try {
    if (!Array.isArray(context?.state?.history)) return [];
    const points = [];
    const length = Math.min(8, context.state.history.length);
    for (let index = 0; index < length; index += 1) {
      const point = context.state.history[index];
      if (Number.isFinite(point?.x) && Number.isFinite(point?.y)) points.push(point);
    }
    return points;
  } catch {
    return [];
  }
}

function selectorStopHistory(context) {
  try {
    if (!Array.isArray(context?.stopHistory)) return [];
    const points = [];
    const start = Math.max(0, context.stopHistory.length - 3);
    for (let index = start; index < context.stopHistory.length; index += 1) {
      const point = context.stopHistory[index];
      if (Number.isFinite(point?.x) && Number.isFinite(point?.y)) points.push(point);
    }
    return points;
  } catch {
    return [];
  }
}

function selectNearestAlly(sources, source) {
  let selected = source;
  let bestDistance = Infinity;
  const origin = finiteCenter(source);
  if (!Array.isArray(sources)) return selected;
  try {
    for (const candidate of sources) {
      if (candidate === source || !candidate || candidate.health <= 0) continue;
      const point = finiteCenter(candidate, origin);
      const distance = (point.x - origin.x) ** 2 + (point.y - origin.y) ** 2;
      if (!Number.isFinite(distance) || distance >= bestDistance) continue;
      selected = candidate;
      bestDistance = distance;
    }
  } catch {
    return selected;
  }
  return selected;
}

function selectLowestHealthAlly(sources, source) {
  let selected = null;
  let bestRatio = Infinity;
  if (!Array.isArray(sources)) return null;
  try {
    for (const candidate of sources) {
      if (candidate === source
        || !candidate
        || candidate.removed
        || candidate.expired
        || !Number.isFinite(candidate.health)
        || !Number.isFinite(candidate.maxHealth)
        || candidate.health <= 0
        || candidate.maxHealth <= 0
        || candidate.health >= candidate.maxHealth
        || readFiniteEntityCenter(candidate) === null) continue;
      const ratio = candidate.health / candidate.maxHealth;
      if (!Number.isFinite(ratio) || ratio >= bestRatio) continue;
      selected = candidate;
      bestRatio = ratio;
    }
  } catch {
    return selected;
  }
  return selected;
}

function latestLiveWallGap(projectiles, sourceId = null) {
  if (!Array.isArray(projectiles)) return null;
  try {
    for (let index = projectiles.length - 1; index >= 0; index -= 1) {
      try {
        const candidate = projectiles[index];
        if (candidate?.hostileAttack
          && candidate.primitive === ATTACK_PRIMITIVE.WALL
          && (sourceId === null || candidate.sourceId === sourceId)
          && !candidate.removed
          && !candidate.expired) {
          const gapCenter = candidate.gapCenter;
          if (Number.isFinite(gapCenter)) {
            return { direction: candidate.direction, gapCenter };
          }
        }
      } catch {
        // Ignore one poisoned wall candidate and keep searching older live walls.
      }
    }
  } catch {
    return null;
  }
  return null;
}

function wallGapUsesXAxis(direction) {
  return direction === 'up' || direction === 'down';
}

function resolveWallGapCenter(params, targetSnapshot, projectiles, sourceId) {
  const gapUsesXAxis = wallGapUsesXAxis(params.direction);
  const fieldSpan = gapUsesXAxis ? WORLD_WIDTH : WORLD_HEIGHT;
  const gapSize = boundedFinite(params.gapSize, 72, 64, fieldSpan);
  const authoredGapCenter = finiteOr(
    params.gapCenter,
    gapUsesXAxis ? targetSnapshot.x : targetSnapshot.y
  );
  const previousGap = params.invertPreviousGap
    ? latestLiveWallGap(projectiles, sourceId)?.gapCenter
    : null;
  return clamp(
    Number.isFinite(previousGap) ? fieldSpan - previousGap : authoredGapCenter,
    gapSize / 2,
    fieldSpan - gapSize / 2
  );
}

export function resolveAuthoredTarget(rule, context = {}) {
  const player = finiteCenter(context.player);
  const source = finiteCenter(context.source, player);
  const params = isRecord(context.params) ? context.params : {};
  const history = selectorHistory(context);
  const snapshot = finitePoint(context.state?.targetSnapshot, player);
  const worldWidth = boundedFinite(context.world?.width, WORLD_WIDTH, 1, 100000);
  const worldHeight = boundedFinite(context.world?.height, WORLD_HEIGHT, 1, 100000);

  if (rule === TARGET_RULE.SNAPSHOT) return { ...snapshot };
  if (rule === TARGET_RULE.CURRENT) return player;
  if (rule === TARGET_RULE.HISTORY_OLDEST) return { ...(history[0] ?? snapshot) };
  if (rule === TARGET_RULE.HISTORY_RECENT) return { ...(history.at(-1) ?? snapshot) };
  if (rule === TARGET_RULE.PREDICTED) {
    const leadMs = boundedFinite(params.leadMs, 0, 0, 60000);
    let vx = 0;
    let vy = 0;
    try {
      vx = Number.isFinite(context.player?.vx) ? context.player.vx : 0;
      vy = Number.isFinite(context.player?.vy) ? context.player.vy : 0;
    } catch {
      // A poisoned velocity accessor contributes no prediction.
    }
    return {
      x: player.x + clamp(vx * leadMs / 1000, -120, 120),
      y: player.y + clamp(vy * leadMs / 1000, -120, 120)
    };
  }
  if (rule === TARGET_RULE.LANE) {
    const openWall = params.requireOpenWallGap
      ? latestLiveWallGap(context.projectiles)
      : null;
    if (Number.isFinite(openWall?.gapCenter) && wallGapUsesXAxis(openWall.direction)) {
      return {
        x: clamp(openWall.gapCenter, -20, worldWidth + 20),
        y: worldHeight / 2
      };
    }
    const roleLane = { assault: 130, control: 300, support: 470 }[context.source?.ecosystemRole];
    const laneY = Number.isFinite(openWall?.gapCenter) ? openWall.gapCenter
      : Number.isFinite(params.laneY) ? params.laneY
        : roleLane ?? 300;
    return { x: worldWidth / 2, y: clamp(laneY, -20, worldHeight + 20) };
  }
  if (rule === TARGET_RULE.AXIS) {
    return Math.abs(player.x - source.x) >= Math.abs(player.y - source.y)
      ? { x: player.x, y: source.y }
      : { x: source.x, y: player.y };
  }
  if (rule === TARGET_RULE.NEAREST_ALLY) {
    return targetPointForEntity(selectNearestAlly(context.sources, context.source), source);
  }
  if (rule === TARGET_RULE.LOWEST_HEALTH_ALLY) {
    return targetPointForEntity(selectLowestHealthAlly(context.sources, context.source), source);
  }
  if (rule === TARGET_RULE.EDGE_TOP) return { x: player.x, y: -20 };
  if (rule === TARGET_RULE.EDGE_BOTTOM) return { x: player.x, y: worldHeight + 20 };
  if (rule === TARGET_RULE.FIXED) {
    return {
      x: Number.isFinite(params.fixedX) ? params.fixedX : source.x,
      y: Number.isFinite(params.fixedY) ? params.fixedY : source.y
    };
  }
  throw new TypeError(`Unknown authored target rule: ${rule}`);
}

function resolveActionTargets(rule, context) {
  if (rule === TARGET_RULE.LOWEST_HEALTH_ALLY) {
    const ally = selectLowestHealthAlly(context.sources, context.source);
    return ally ? [targetPointForEntity(ally, context.source)] : [];
  }
  if (rule === TARGET_RULE.STOP_HISTORY) {
    const stops = selectorStopHistory(context);
    const snapshot = finitePoint(context.state?.targetSnapshot, finiteCenter(context.player));
    const points = stops.length > 0 ? stops : [snapshot];
    if (Number.isInteger(context.params?.historyIndex)) {
      return [{ ...(points[context.params.historyIndex] ?? points.at(-1)) }];
    }
    return points.map((point) => ({ ...point }));
  }
  if (rule === TARGET_RULE.HISTORY_THREE_STOPS) {
    const history = selectorHistory(context);
    const snapshot = finitePoint(context.state?.targetSnapshot, finiteCenter(context.player));
    const points = (history.length > 0 ? history : [snapshot]).slice(-3);
    if (Number.isInteger(context.params?.historyIndex)) {
      return [{ ...(points[context.params.historyIndex] ?? points.at(-1)) }];
    }
    return points.map((point) => ({ ...point }));
  }
  return [resolveAuthoredTarget(rule, context)];
}

function selectPhaseIndex(profile, source) {
  const phases = Array.isArray(profile.phases) ? profile.phases : Object.values(profile.phases ?? {});
  if (phases.length === 0) return 0;
  const healthRatio = clamp((source.health ?? source.maxHealth ?? 1) / Math.max(1, source.maxHealth ?? 1), 0, 1);
  const index = phases.findIndex((phase) => healthRatio >= (phase.minHealthRatio ?? 0));
  return index === -1 ? phases.length - 1 : index;
}

function selectPattern(profile, source, state) {
  if (source.detached) return profile.patterns[source.detachedPatternId];
  const phases = Array.isArray(profile.phases) ? profile.phases : Object.values(profile.phases ?? {});
  const rotation = phases.length > 0
    ? phases[selectPhaseIndex(profile, source)].rotation
    : profile.rotation;
  const patternId = rotation[state.rotationIndex % rotation.length];
  return profile.patterns[patternId];
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isArraySafely(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasValidRuntimeVocabulary(input) {
  try {
    validateHostileAttackVocabulary(input);
    if (input.params !== undefined) requireAuthoredFiniteTree(input.params);
  } catch {
    return false;
  }
  return true;
}

function isValidProfile(profile) {
  if (!isRecord(profile) || typeof profile.id !== 'string' || profile.id.length === 0) return false;
  if (!Number.isFinite(profile.initialCooldownMs) || profile.initialCooldownMs < 0) return false;
  if (typeof profile.boss !== 'boolean') return false;
  if (!Array.isArray(profile.rotation) || !isRecord(profile.patterns)) return false;
  const phases = Array.isArray(profile.phases) ? profile.phases : Object.values(profile.phases ?? {});
  if (!Array.isArray(profile.phases) && !isRecord(profile.phases)) return false;
  if (phases.some((phase) => !isRecord(phase))) return false;
  const rotations = [profile.rotation, ...phases.map((phase) => phase?.rotation)];
  if (rotations.some((rotation) => !Array.isArray(rotation))) return false;
  if (rotations.flat().some((patternId) => !Object.hasOwn(profile.patterns, patternId))) return false;
  for (const pattern of Object.values(profile.patterns)) {
    if (!isRecord(pattern) || !Array.isArray(pattern.actions)) return false;
    if (!Number.isFinite(pattern.telegraphMs) || pattern.telegraphMs < 0) return false;
    if (!Number.isFinite(pattern.repeatTelegraphScale)
      || pattern.repeatTelegraphScale < 0.75
      || pattern.repeatTelegraphScale > 1) return false;
    if (!Number.isFinite(pattern.recoverMs) || pattern.recoverMs < 0) return false;
    if (!Number.isInteger(pattern.threatCost) || pattern.threatCost < 1 || pattern.threatCost > 4) return false;
    if (typeof pattern.fullScreen !== 'boolean'
      || !hasValidRuntimeVocabulary({ trigger: pattern.trigger })
      || !isRecord(pattern.telegraph)) return false;
    let damageShare = 0;
    for (let index = 0; index < pattern.actions.length; index += 1) {
      if (!Object.hasOwn(pattern.actions, index)) return false;
      const action = pattern.actions[index];
      if (!isRecord(action)) return false;
      if (!ATTACK_PRIMITIVES.has(action.primitive) || !COUNTER_KINDS.has(action.counterKind)) return false;
      if (!Number.isFinite(action.atMs) || action.atMs < 0) return false;
      if (!Number.isFinite(action.damageShare) || action.damageShare < 0 || action.damageShare > 1) return false;
      if (!Number.isInteger(action.maxHits) || action.maxHits < 1 || action.maxHits > 12) return false;
      if (typeof action.visualKind !== 'string' || action.visualKind.trim().length === 0) return false;
      if (!hasValidRuntimeVocabulary(action)) return false;
      damageShare += action.damageShare;
    }
    if (damageShare > 1.000001) return false;
  }
  return rotations.some((rotation) => rotation.length > 0);
}

function normalizeDeltaMs(value) {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function primaryCounter(pattern) {
  return pattern.actions[0]?.counterKind ?? COUNTER_KIND.DODGE;
}

function warningIdentity(action, actionIndex) {
  return { actionIndex, visualKind: action.visualKind };
}

function buildTelegraphs(
  source,
  pattern,
  targetSnapshot,
  chargeMs = pattern.telegraphMs,
  resolvedWallGapCenter = null,
  action = pattern.actions[0] ?? { params: {} },
  actionIndex = 0,
  origin = getCenter(source)
) {
  const authored = pattern.telegraph ?? {};
  const params = action.params ?? {};
  const telegraphKind = authored.kind ?? params.telegraphKind ?? (action.primitive === ATTACK_PRIMITIVE.WALL ? 'wall' : 'line');
  const common = {
    kind: telegraphKind,
    counterKind: action.counterKind ?? primaryCounter(pattern),
    ...warningIdentity(action, actionIndex),
    color: authored.color,
    ageMs: 0,
    chargeMs,
    width: 2,
    x1: origin.x,
    y1: origin.y,
    x2: targetSnapshot.x,
    y2: targetSnapshot.y
  };
  if (telegraphKind === 'circle') {
    return [{ ...common, x: targetSnapshot.x, y: targetSnapshot.y, radius: params.radius ?? 48 }];
  }
  if (telegraphKind === 'cone') {
    const direction = Math.atan2(targetSnapshot.y - origin.y, targetSnapshot.x - origin.x);
    const spread = params.spread ?? Math.PI / 3;
    const length = params.length ?? 900;
    const leftAngle = direction - spread / 2;
    const rightAngle = direction + spread / 2;
    return [{
      ...common,
      leftX: origin.x + Math.cos(leftAngle) * length,
      leftY: origin.y + Math.sin(leftAngle) * length,
      rightX: origin.x + Math.cos(rightAngle) * length,
      rightY: origin.y + Math.sin(rightAngle) * length
    }];
  }
  if (telegraphKind === 'wall') {
    const gapSize = authored.safeGap ?? params.gapSize;
    if (params.direction === 'left' || params.direction === 'right') {
      const gapCenter = Number.isFinite(resolvedWallGapCenter)
        ? resolvedWallGapCenter
        : params.gapCenter ?? targetSnapshot.y;
      return [{
        ...common,
        x1: targetSnapshot.x,
        y1: 0,
        x2: targetSnapshot.x,
        y2: 600,
        gapStartX: targetSnapshot.x,
        gapStartY: gapCenter - gapSize / 2,
        gapEndX: targetSnapshot.x,
        gapEndY: gapCenter + gapSize / 2,
        safeGap: gapSize
      }];
    }
    const gapCenter = Number.isFinite(resolvedWallGapCenter)
      ? resolvedWallGapCenter
      : params.gapCenter ?? targetSnapshot.x;
    return [{
      ...common,
      x1: 0,
      y1: targetSnapshot.y,
      x2: 800,
      y2: targetSnapshot.y,
      gapStartX: gapCenter - gapSize / 2,
      gapStartY: targetSnapshot.y,
      gapEndX: gapCenter + gapSize / 2,
      gapEndY: targetSnapshot.y,
      safeGap: gapSize
    }];
  }
  if (telegraphKind === 'path') {
    return [{ ...common, points: [origin, targetSnapshot] }];
  }
  if (telegraphKind === 'lane') {
    return [{ ...common, x1: 0, y1: targetSnapshot.y, x2: 800, y2: targetSnapshot.y }];
  }
  return [common];
}

function isStagedStopHistoryAction(action) {
  return action?.primitive === ATTACK_PRIMITIVE.AIMED
    && action.params?.targetRule === TARGET_RULE.STOP_HISTORY;
}

function hasStagedStopHistoryTelegraphs(pattern) {
  return pattern.actions.some(isStagedStopHistoryAction) && pattern.actions.every((action) =>
    isStagedStopHistoryAction(action) || (action.primitive === ATTACK_PRIMITIVE.AIMED
      && action.params?.targetRule === TARGET_RULE.SNAPSHOT && action.params?.lockAfterTelegraph === true));
}

function buildStagedStopHistoryTelegraphs(source, pattern, state) {
  const castTargets = castActionTargetsByState.get(state);
  const windupMs = castTargets?.windupMs ?? pattern.telegraphMs;
  const elapsedMs = state.phase === 'release'
    ? windupMs + state.elapsedMs
    : state.elapsedMs;
  const origin = getCenter(source);
  const warnings = [];
  pattern.actions.forEach((action, actionIndex) => {
    if (state.firedActionIndexes.includes(actionIndex)) return;
    if (state.phase === 'telegraph' && state.elapsedMs < action.atMs) return;
    const target = actionTargetResolution(state, actionIndex)?.lockedTargets?.[0]
      ?? state.targetSnapshot;
    if (!Number.isFinite(target?.x) || !Number.isFinite(target?.y)) return;
    warnings.push({
      kind: 'line', counterKind: action.counterKind, color: pattern.telegraph?.color,
      ...warningIdentity(action, actionIndex),
      ageMs: Math.min(windupMs, Math.max(0, elapsedMs - action.atMs)),
      chargeMs: windupMs, width: 2,
      x1: origin.x, y1: origin.y, x2: target.x, y2: target.y,
      targetSnapshot: { x: target.x, y: target.y }
    });
  });
  return warnings;
}

function isGenericTelegraphAction(action) {
  return action && action.primitive !== ATTACK_PRIMITIVE.BEAM && !hasDynamicSpatialPreview(action);
}

function buildGenericTelegraphs(source, pattern, frame, state) {
  const castTargets = castActionTargetsByState.get(state);
  const warnings = [];
  pattern.actions.forEach((action, actionIndex) => {
    if (!isGenericTelegraphAction(action) || state.firedActionIndexes.includes(actionIndex)) return;
    const resolution = actionTargetResolution(state, actionIndex);
    const rawSnapshot = resolution?.rawSnapshot ?? castTargets?.initialRawSnapshot ?? state.targetSnapshot;
    const params = action.params ?? {};
    const context = { source, state: { ...state, targetSnapshot: rawSnapshot }, params,
      player: resolution ? rawSnapshot : frame.player, sources: frame.sources ?? [],
      projectiles: frame.projectiles, world: { width: WORLD_WIDTH, height: WORLD_HEIGHT } };
    if (params.originRule === ORIGIN_RULE.WORLD_BOUNCE
      && !liveRelatedEntities(context).some(entity => entity.bounced || entity.motionPhase === 'return')) return;
    const origins = resolution?.axisGeometry ? [resolution.axisGeometry.origin]
      : Number.isInteger(params.spawnFromSplitChild)
        ? resolveSplitChildOrigins(params.spawnFromSplitChild, context)
        : resolveAuthoredOrigins(params.originRule ?? ORIGIN_RULE.SOURCE, context);
    if (origins.length === 0) return;
    // A compound pattern's wall label must not invent a safe gap for curved bullets.
    const actionPattern = pattern.telegraph?.kind === 'wall' && action.primitive !== ATTACK_PRIMITIVE.WALL
      ? { ...pattern, telegraph: { ...pattern.telegraph, kind: params.telegraphKind ?? 'line' } }
      : pattern;
    warnings.push(...buildTelegraphs(
      source, actionPattern, resolveTelegraphTarget(source, pattern, frame, state, actionIndex),
      castTargets.windupMs + action.atMs, resolution?.wallGapCenter, action, actionIndex, origins[0]
    ));
  });
  return warnings;
}

function buildCastTelegraphs(source, pattern, frame, state) {
  if (hasStagedStopHistoryTelegraphs(pattern)) {
    return buildStagedStopHistoryTelegraphs(source, pattern, state);
  }
  const hasBeam = pattern.actions.some((action) => action.primitive === ATTACK_PRIMITIVE.BEAM);
  const warnings = buildGenericTelegraphs(source, pattern, frame, state);
  if (!hasBeam) return [...warnings, ...buildDynamicSpatialTelegraphs(source, pattern, frame, state)];
  const castTargets = castActionTargetsByState.get(state);
  const chargeMs = getPatternTelegraphMs(pattern, !state.firstUsePatternIds.includes(pattern.id));
  pattern.actions.forEach((action, actionIndex) => {
    if (action.primitive !== ATTACK_PRIMITIVE.BEAM) return;
    const actionTarget = castTargets.actionTargets[actionIndex];
    const rawSnapshot = actionTarget.trackedRawSnapshot ?? castTargets.initialRawSnapshot;
    const params = normalizedPrimitiveParams(action);
    const targets = actionTarget.lockedTargets
      ?? resolveTargetsForAction(source, action, frame, state, rawSnapshot);
    const context = { source, state: { ...state, targetSnapshot: rawSnapshot }, params,
      player: rawSnapshot, sources: frame.sources ?? [], projectiles: frame.projectiles,
      world: { width: WORLD_WIDTH, height: WORLD_HEIGHT } };
    const origins = Number.isInteger(params.spawnFromSplitChild)
      ? resolveSplitChildOrigins(params.spawnFromSplitChild, context)
      : resolveAuthoredOrigins(params.originRule ?? ORIGIN_RULE.SOURCE, context);
    // Refreshed only during windup. Delayed releases keep the last visible geometry,
    // even if the source, player, or selected ally moves before this action fires.
    actionTarget.beamTargets = targets.map(copyAuthoredTarget);
    actionTarget.beamOrigins = origins.map((origin) => ({ ...origin }));
    const target = targets[0] ?? rawSnapshot;
    for (const origin of origins) {
      for (const segment of beamSegments(params, origin, target, context.world)) {
        warnings.push({ kind: 'line', counterKind: action.counterKind,
          ...warningIdentity(action, actionIndex),
          ageMs: 0, chargeMs: chargeMs + action.atMs, width: 2, dangerWidth: params.width,
          x1: segment.x1, y1: segment.y1, x2: segment.x2, y2: segment.y2,
          targetSnapshot: { x: target.x, y: target.y } });
      }
    }
  });
  return [...warnings, ...buildDynamicSpatialTelegraphs(source, pattern, frame, state)]
    .sort((a, b) => (a.actionIndex ?? 0) - (b.actionIndex ?? 0));
}

function hasDynamicSpatialPreview(action) {
  return action.primitive === ATTACK_PRIMITIVE.ZONE
    || action.primitive === ATTACK_PRIMITIVE.CHARGE
    || action.primitive === ATTACK_PRIMITIVE.WALL;
}

function buildDynamicSpatialTelegraphs(source, pattern, frame, state) {
  const castTargets = castActionTargetsByState.get(state);
  const warnings = [];
  pattern.actions.forEach((action, actionIndex) => {
    if (!hasDynamicSpatialPreview(action) || state.firedActionIndexes.includes(actionIndex)) return;
    // The living charge determines the planting point. Show buds there for the
    // full pre-damage pulse, rather than dragging a provisional bed under the hound.
    if (action.visualKind === 'sprout_line') return;
    const params = normalizedPrimitiveParams(action);
    if (state.phase === 'telegraph') refreshAxisCastGeometry(source, state, actionIndex);
    const resolution = actionTargetResolution(state, actionIndex);
    if (action.primitive === ATTACK_PRIMITIVE.WALL) {
      for (let index = 0; index < params.count; index++) {
        const wall = wallSpawnGeometry(params, getCenter(source), resolution.wallGapCenter, index);
        const horizontal = wall.direction === 'left' || wall.direction === 'right';
        const along = (horizontal ? wall.x : wall.y) + wall.thickness / 2;
        const gapStart = wall.gapCenter - wall.gapSize / 2, gapEnd = wall.gapCenter + wall.gapSize / 2;
        warnings.push({ kind: 'wall', counterKind: action.counterKind,
          ...warningIdentity(action, actionIndex), ageMs: 0, width: 2,
          chargeMs: castTargets.windupMs + action.atMs, direction: wall.direction, safeGap: wall.gapSize,
          x1: horizontal ? along : 0, y1: horizontal ? 0 : along,
          x2: horizontal ? along : WORLD_WIDTH, y2: horizontal ? WORLD_HEIGHT : along,
          gapStartX: horizontal ? along : gapStart, gapStartY: horizontal ? gapStart : along,
          gapEndX: horizontal ? along : gapEnd, gapEndY: horizontal ? gapEnd : along,
          shapes: wallCollisionShapes(wall), entryCue: wallEntryCue(wall) });
      }
      return;
    }
    const rawSnapshot = resolution?.rawSnapshot ?? state.targetSnapshot;
    const context = { source, state: { ...state, targetSnapshot: rawSnapshot }, params, frame,
      player: resolution ? rawSnapshot : frame.player, sources: frame.sources ?? [],
      projectiles: frame.projectiles, world: { width: WORLD_WIDTH, height: WORLD_HEIGHT } };
    const defaultRule = params.orderFromHistory || params.spawnAtEachHistoryPoint
      ? TARGET_RULE.HISTORY_THREE_STOPS : TARGET_RULE.SNAPSHOT;
    const rememberedTargets = releasedRouteTargets(params, state);
    const targets = rememberedTargets
      ?? resolution?.lockedTargets
      ?? resolveActionTargets(params.targetRule ?? defaultRule, context);
    const origins = resolution?.axisGeometry ? [resolution.axisGeometry.origin]
      : Number.isInteger(params.spawnFromSplitChild)
      ? resolveSplitChildOrigins(params.spawnFromSplitChild, context)
      : resolveAuthoredOrigins(params.originRule ?? ORIGIN_RULE.SOURCE, context);
    for (const origin of origins) {
      const routedTargets = action.primitive === ATTACK_PRIMITIVE.ZONE
        && [ORIGIN_RULE.CHARGE_END, ORIGIN_RULE.CHARGE_TRAIL, ORIGIN_RULE.CHARGE_TURNS].includes(params.originRule)
        ? [origin] : targets;
      routedTargets.forEach((target, index) => {
        const common = { counterKind: action.counterKind,
          ...warningIdentity(action, actionIndex), ageMs: 0, width: 2,
          targetSnapshot: { x: target.x, y: target.y },
          chargeMs: castTargets.windupMs + action.atMs };
        if (action.primitive === ATTACK_PRIMITIVE.ZONE) {
          const pulseOffsetMs = (params.orderFromHistory ? index + 1 : params.order + 1) * params.pulseMs;
          if (pulseOffsetMs >= params.activeMs || params.pulseActiveMs <= 0) return;
          const zone = { params, zoneShape: params.shape, centerX: target.x, centerY: target.y,
            axisDirection: resolution?.axisGeometry?.direction,
            radius: params.radius, activeMs: params.activeMs, ageMs: pulseOffsetMs, pulseCount: 1 };
          warnings.push({ ...common, kind: 'area', chargeMs: common.chargeMs + pulseOffsetMs,
            shapes: zoneCollisionShapes(zone).slice(0, MAX_COLLISION_SHAPES) });
        } else if (params.followWall) {
          const wall = wallForChargePreview(source, pattern, frame, state, actionIndex);
          if (!wall) return;
          const start = wallFollowingPoint(wall, params.width);
          const { vx, vy } = wallMotion(wall.direction, wall.attachedToSource ? params.speed : wall.speed);
          const extraMs = clamp((frame.timeState?.actionPulseMs ?? 0) * (params.actionPulseScale ?? 0),
            0, params.maxExtraDurationMs ?? 0);
          const seconds = (params.durationMs + extraMs) / 1000;
          warnings.push({ ...common, kind: 'path', dangerWidth: params.width,
            points: [start, { x: start.x + vx * seconds, y: start.y + vy * seconds }] });
        } else {
          warnings.push({ ...common, kind: 'path', dangerWidth: params.width,
            points: chargePreviewPoints(params, context, origin, target) });
        }
      });
    }
  });
  return warnings;
}

function liveCastWall(source, state, projectiles) {
  return projectiles.find(entity => entity?.hostileAttack && entity.primitive === ATTACK_PRIMITIVE.WALL
    && entity.castId === state.castId && entity.sourceId === source.id
    && !entity.removed && !entity.expired && entity.fadeMs === undefined && entity.lifeMs > 0);
}

function wallForChargePreview(source, pattern, frame, state, actionIndex) {
  const existing = liveCastWall(source, state, frame.projectiles);
  if (existing) return existing;
  const wallIndex = pattern.actions.findIndex((action, index) => index < actionIndex
    && action.primitive === ATTACK_PRIMITIVE.WALL);
  if (wallIndex < 0 || state.firedActionIndexes.includes(wallIndex)) return null;
  const action = pattern.actions[wallIndex], params = normalizedPrimitiveParams(action);
  return wallSpawnGeometry(params, getCenter(source), actionTargetResolution(state, wallIndex).wallGapCenter);
}

function wallFollowingPoint(wall, width) {
  const offset = width / 2 + FOLLOW_WALL_CROSSING_CLEARANCE;
  if (wall.direction === 'left') return { x: wall.x + wall.thickness + offset, y: wall.gapCenter };
  if (wall.direction === 'right') return { x: wall.x - offset, y: wall.gapCenter };
  if (wall.direction === 'up') return { x: wall.gapCenter, y: wall.y + wall.thickness + offset };
  return { x: wall.gapCenter, y: wall.y - offset };
}

// Trace the same finite path and remaining straight-line travel as advanceBoundedPath.
// This is geometry only: no preview entities, IDs, tag providers or capacity reservations.
function chargePreviewPoints(params, context, origin, target) {
  const angle = Math.atan2(target.y - origin.y, target.x - origin.x);
  const signal = boundedFinite(context.frame.timeState?.actionPulseMs, 0, 0, 1000000);
  const extraMs = clamp(signal * (params.actionPulseScale ?? 0), 0,
    boundedFinite(params.maxExtraDurationMs, 0, 0, 10000));
  let distance = params.speed * (params.durationMs + extraMs) / 1000;
  const points = [{ ...origin }];
  for (const point of buildBoundedPath(params, context)) {
    const start = points.at(-1);
    const length = Math.hypot(point.x - start.x, point.y - start.y);
    if (length <= Number.EPSILON) continue;
    if (length >= distance) {
      points.push({ x: start.x + (point.x - start.x) * distance / length,
        y: start.y + (point.y - start.y) * distance / length });
      return points;
    }
    points.push({ ...point });
    distance -= length;
  }
  const start = points.at(-1);
  points.push({ x: start.x + Math.cos(angle) * distance, y: start.y + Math.sin(angle) * distance });
  return points;
}

function captureRawPlayerTarget(player, center) {
  let vx = 0;
  let vy = 0;
  try {
    const playerVx = player?.vx;
    if (Number.isFinite(playerVx)) vx = playerVx;
  } catch {
    vx = 0;
  }
  try {
    const playerVy = player?.vy;
    if (Number.isFinite(playerVy)) vy = playerVy;
  } catch {
    vy = 0;
  }
  return Object.freeze({ x: center.x, y: center.y, vx, vy });
}

function resolveTargetsForAction(source, action, frame, state, rawSnapshot, useLivePlayer = false) {
  const params = action.params ?? {};
  const defaultTargetRule = params.orderFromHistory || params.spawnAtEachHistoryPoint
    ? TARGET_RULE.HISTORY_THREE_STOPS
    : TARGET_RULE.SNAPSHOT;
  const actionState = { ...state, targetSnapshot: rawSnapshot };
  return resolveActionTargets(params.targetRule ?? defaultTargetRule, {
    source,
    player: useLivePlayer ? frame.player : rawSnapshot,
    state: actionState,
    params,
    sources: frame.sources ?? [],
    projectiles: frame.projectiles ?? [],
    stopHistory: frame.stopHistory,
    world: { width: WORLD_WIDTH, height: WORLD_HEIGHT }
  }).map(copyAuthoredTarget);
}

function requiresFrozenTargetResolution(action) {
  const params = action.params ?? {};
  return params.targetRule === TARGET_RULE.PREDICTED
    || params.targetRule === TARGET_RULE.AXIS
    || params.targetRule === TARGET_RULE.LOWEST_HEALTH_ALLY
    || params.targetRule === TARGET_RULE.STOP_HISTORY
    || params.historyIndex !== undefined
    || params.leadMs !== undefined
    || params.axisLock === true
    || params.lockAfterTelegraph === true
    || params.requireOpenWallGap === true
    || params.lateralStep !== undefined;
}

function createCastActionTargetState(source, pattern, frame, state, rawSnapshot) {
  const actionTargets = pattern.actions.map((action) => {
    const lockedTargets = requiresFrozenTargetResolution(action)
      ? resolveTargetsForAction(source, action, frame, state, rawSnapshot)
      : null;
    let wallGapCenter = null;
    if (action.primitive === ATTACK_PRIMITIVE.WALL) {
      const wallTarget = lockedTargets?.[0]
        ?? resolveTargetsForAction(source, action, frame, state, rawSnapshot)[0]
        ?? rawSnapshot;
      wallGapCenter = resolveWallGapCenter(
        action.params ?? {},
        wallTarget,
        frame.projectiles,
        source.id
      );
    }
    const origin = getCenter(source);
    const axisTarget = action.params?.targetRule === TARGET_RULE.AXIS ? lockedTargets[0] : null;
    const axisGeometry = axisTarget ? createAxisGeometry(origin, axisTarget) : null;
    return {
      trackedRawSnapshot: action.params?.trackUntilRelease === true ? rawSnapshot : null,
      lockedTargets,
      wallGapCenter,
      beamTargets: null,
      beamOrigins: null,
      axisGeometry
    };
  });
  const castTargets = { initialRawSnapshot: rawSnapshot, actionTargets,
    windupMs: getPatternTelegraphMs(pattern, !state.firstUsePatternIds.includes(pattern.id)) };
  castActionTargetsByState.set(state, castTargets);
  return castTargets;
}

function createAxisGeometry(origin, target) {
  return { origin, target: { ...target }, direction: target.y === origin.y
    ? { x: Math.sign(target.x - origin.x) || 1, y: 0 }
    : { x: 0, y: Math.sign(target.y - origin.y) || 1 } };
}

function refreshAxisCastGeometry(source, state, actionIndex) {
  const targetState = castActionTargetsByState.get(state)?.actionTargets[actionIndex];
  if (!targetState?.axisGeometry) return;
  // Choose the axis at initial warning. During windup it follows the moving
  // caster without rotating toward the player; release freezes the visible lane.
  const origin = getCenter(source), direction = targetState.axisGeometry.direction;
  const locked = targetState.lockedTargets[0];
  const distance = Math.max(1, (locked.x - origin.x) * direction.x + (locked.y - origin.y) * direction.y);
  targetState.axisGeometry = { origin, direction,
    target: { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance } };
}

function refreshTrackedActionTargets(source, pattern, frame, state, rawSnapshot) {
  const castTargets = castActionTargetsByState.get(state);
  if (!castTargets) return;
  pattern.actions.forEach((action, index) => {
    if (action.params?.trackUntilRelease !== true) return;
    const actionTarget = castTargets.actionTargets[index];
    actionTarget.trackedRawSnapshot = rawSnapshot;
    if (requiresFrozenTargetResolution(action) && action.params?.historyIndex === undefined) {
      actionTarget.lockedTargets = resolveTargetsForAction(source, action, frame, state, rawSnapshot);
      if (actionTarget.axisGeometry)
        actionTarget.axisGeometry = createAxisGeometry(getCenter(source), actionTarget.lockedTargets[0]);
    }
  });
}

function actionTargetResolution(state, actionIndex) {
  const castTargets = castActionTargetsByState.get(state);
  const actionTarget = castTargets?.actionTargets[actionIndex];
  if (!actionTarget) return null;
  if (actionTarget.trackedRawSnapshot === null
    && actionTarget.lockedTargets === null
    && actionTarget.wallGapCenter === null
    && actionTarget.beamTargets === null) return null;
  return {
    rawSnapshot: actionTarget.trackedRawSnapshot ?? castTargets.initialRawSnapshot,
    lockedTargets: actionTarget.beamTargets
      ?? (actionTarget.axisGeometry ? [actionTarget.axisGeometry.target] : actionTarget.lockedTargets),
    wallGapCenter: actionTarget.wallGapCenter,
    beamOrigins: actionTarget.beamOrigins,
    axisGeometry: actionTarget.axisGeometry
  };
}

function resolveTelegraphTarget(source, pattern, frame, state, actionIndex = 0) {
  const action = pattern.actions[actionIndex] ?? { params: {} };
  const castTargets = castActionTargetsByState.get(state);
  const resolution = actionTargetResolution(state, actionIndex);
  const rawSnapshot = resolution?.rawSnapshot ?? castTargets?.initialRawSnapshot ?? captureRawPlayerTarget(
    state.targetSnapshot,
    finitePoint(state.targetSnapshot)
  );
  const targets = resolution?.lockedTargets
    ?? resolveTargetsForAction(source, action, frame, state, rawSnapshot, !resolution);
  return copyAuthoredTarget(targets[0] ?? rawSnapshot);
}

function validateTelegraphGeometry(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Non-finite hostile attack telegraph geometry');
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) validateTelegraphGeometry(item);
    return;
  }
  if (isRecord(value)) {
    for (const item of Object.values(value)) validateTelegraphGeometry(item);
  }
}

function sampleHistory(state, player, deltaMs) {
  state.historySampleMs -= deltaMs;
  if (state.historySampleMs > 0) return;
  state.history.push(Object.freeze({ ...getCenter(player ?? { x: 0, y: 0 }) }));
  state.history = state.history.slice(-8);
  state.historySampleMs = 250;
}

function disableAttackState(state, disabledReason) {
  castActionTargetsByState.delete(state);
  orderedTagProvidersByState.delete(state);
  recordedPathByState.delete(state);
  releasedRouteTargetsByState.delete(state);
  state.phase = 'cooldown';
  state.elapsedMs = 0;
  state.cooldownMs = 0;
  state.patternId = null;
  state.castId = null;
  state.reservationCost = 0;
  state.targetSnapshot = null;
  state.firedActionIndexes = [];
  state.liveTags = [];
  state.phaseTransitionMs = 0;
  state.disabledReason = disabledReason;
}

function triggerReady(trigger, source, timeState) {
  if (trigger.type === TRIGGER_TYPE.COOLDOWN) return true;
  if (trigger.type === TRIGGER_TYPE.SOURCE_DEATH) return source.attackSignals?.defeated === true;
  if (trigger.type === TRIGGER_TYPE.HURT) {
    return (source.attackSignals?.lastDamage ?? 0) >= trigger.threshold;
  }
  if (trigger.type === TRIGGER_TYPE.LOW_HEALTH) {
    if (!Number.isFinite(source.health) || !Number.isFinite(source.maxHealth)) return false;
    return source.health / Math.max(1, source.maxHealth) <= trigger.maxHealthRatio;
  }
  if (trigger.type === TRIGGER_TYPE.ACTION_PULSE) {
    return (timeState.actionPulseMs ?? 0) >= trigger.threshold;
  }
  if (trigger.type === TRIGGER_TYPE.SHIELD_ABSORB) {
    return (source.attackSignals?.shieldAbsorbed ?? 0) >= trigger.threshold;
  }
  if (trigger.type === TRIGGER_TYPE.PLAYER_ATTACK) {
    return (timeState.playerAttackCount ?? 0) >= trigger.threshold;
  }
  return false;
}

function requireFiniteParams(params, names, primitive) {
  for (const name of names) {
    if (!Number.isFinite(params[name])) {
      throw new TypeError(`Non-finite ${primitive} hostile attack parameter: ${name}`);
    }
  }
}

function requireBoundedCount(value, name, maximum = MAX_HOSTILE_ATTACK_ENTITIES) {
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw new TypeError(`${name} must be a bounded positive integer`);
  }
}

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function boundedFinite(value, fallback, minimum, maximum) {
  return clamp(finiteOr(value, fallback), minimum, maximum);
}

function boundedInteger(value, fallback, minimum, maximum) {
  return Math.round(boundedFinite(value, fallback, minimum, maximum));
}

function requireAuthoredNumber(params, name, options = {}) {
  if (params[name] === undefined) return;
  const value = params[name];
  const minimum = options.minimum ?? Number.NEGATIVE_INFINITY;
  const maximum = options.maximum ?? Number.POSITIVE_INFINITY;
  if (!Number.isFinite(value)
    || value < minimum
    || value > maximum
    || (options.exclusiveMinimum && value === minimum)
    || (options.integer && !Number.isInteger(value))
    || (options.safeInteger && !Number.isSafeInteger(value))) {
    throw new TypeError(`Invalid authored hostile attack parameter: ${name}`);
  }
}

function requireAuthoredFiniteTree(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Non-finite authored hostile attack parameter');
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) requireAuthoredFiniteTree(item);
    return;
  }
  if (isRecord(value)) {
    for (const item of Object.values(value)) requireAuthoredFiniteTree(item);
  }
}

function validateSpatialAuthorParams(primitive, params) {
  requireAuthoredFiniteTree(params);
  requireAuthoredNumber(params, 'speed', { minimum: 0 });
  requireAuthoredNumber(params, 'size', { minimum: 0, exclusiveMinimum: true });
  requireAuthoredNumber(params, 'lifeMs', { minimum: 0, exclusiveMinimum: true });

  if (primitive === ATTACK_PRIMITIVE.BEAM) {
    requireAuthoredNumber(params, 'length', { minimum: 0, exclusiveMinimum: true });
    requireAuthoredNumber(params, 'width', { minimum: 0, exclusiveMinimum: true });
    requireAuthoredNumber(params, 'activeMs', { minimum: 0, exclusiveMinimum: true });
    requireAuthoredNumber(params, 'lineCount', {
      minimum: 1, maximum: MAX_HOSTILE_ATTACK_ENTITIES, integer: true
    });
    requireAuthoredNumber(params, 'safeLane', { integer: true });
    if (params.direction !== undefined
      && !['left', 'right', 'up', 'down', 'horizontal', 'vertical'].includes(params.direction)) {
      throw new TypeError('Invalid authored beam direction');
    }
  } else if (primitive === ATTACK_PRIMITIVE.ZONE) {
    for (const name of ['radius', 'width', 'length', 'petalDistance', 'petalRadius', 'safeGap']) {
      requireAuthoredNumber(params, name, { minimum: 0, exclusiveMinimum: true });
    }
    for (const name of ['activeMs', 'pulseMs']) {
      requireAuthoredNumber(params, name, { minimum: 0, exclusiveMinimum: true });
    }
    requireAuthoredNumber(params, 'pulseActiveMs', { minimum: 0 });
    requireAuthoredNumber(params, 'endRadius', { minimum: 0 });
    requireAuthoredNumber(params, 'radiusStep');
    requireAuthoredNumber(params, 'angle');
    requireAuthoredNumber(params, 'gapCenter');
    for (const name of ['petals', 'petalCount']) {
      requireAuthoredNumber(params, name, {
        minimum: 1, maximum: MAX_COLLISION_SHAPES, integer: true
      });
    }
    requireAuthoredNumber(params, 'order', { minimum: 0, safeInteger: true });
    if (params.direction !== undefined
      && !['left', 'right', 'up', 'down', 'horizontal', 'vertical'].includes(params.direction)) {
      throw new TypeError('Invalid authored zone direction');
    }
  } else if (primitive === ATTACK_PRIMITIVE.CHARGE) {
    for (const name of ['durationMs', 'width']) {
      requireAuthoredNumber(params, name, { minimum: 0, exclusiveMinimum: true });
    }
    requireAuthoredNumber(params, 'trailEveryMs', { minimum: 0 });
  } else if (primitive === ATTACK_PRIMITIVE.ATTACHMENT) {
    for (const name of ['activeMs', 'radius']) {
      requireAuthoredNumber(params, name, { minimum: 0, exclusiveMinimum: true });
    }
    requireAuthoredNumber(params, 'health', { minimum: 0 });
    requireAuthoredNumber(params, 'armMs', { minimum: 0 });
  } else if (primitive === ATTACK_PRIMITIVE.WALL) {
    for (const name of ['activeMs', 'thickness']) {
      requireAuthoredNumber(params, name, { minimum: 0, exclusiveMinimum: true });
    }
    requireAuthoredNumber(params, 'count', {
      minimum: 1, maximum: MAX_HOSTILE_ATTACK_ENTITIES, integer: true
    });
    requireAuthoredNumber(params, 'wallCount', {
      minimum: 1, maximum: MAX_HOSTILE_ATTACK_ENTITIES, integer: true
    });
    if (params.direction !== undefined && !['left', 'right', 'up', 'down'].includes(params.direction)) {
      throw new TypeError('Invalid authored wall direction');
    }
    const direction = params.direction ?? 'left';
    const fieldSpan = direction === 'left' || direction === 'right' ? WORLD_HEIGHT : WORLD_WIDTH;
    requireAuthoredNumber(params, 'gapSize', { minimum: 64, maximum: fieldSpan });
    const gapSize = params.gapSize ?? 72;
    requireAuthoredNumber(params, 'gapCenter', {
      minimum: gapSize / 2,
      maximum: fieldSpan - gapSize / 2
    });
  }
}

function normalizedPrimitiveParams(action) {
  const params = action.params ?? {};
  const spatial = SPATIAL_PRIMITIVES.has(action.primitive);
  if (spatial) validateSpatialAuthorParams(action.primitive, params);
  const defaultLifeMs = action.primitive === ATTACK_PRIMITIVE.BEAM ? 420
    : action.primitive === ATTACK_PRIMITIVE.ZONE ? 1200
      : action.primitive === ATTACK_PRIMITIVE.CHARGE ? 520
        : action.primitive === ATTACK_PRIMITIVE.ATTACHMENT ? 2600
          : action.primitive === ATTACK_PRIMITIVE.WALL ? 5200 : 1800;
  const authoredLifeMs = action.primitive === ATTACK_PRIMITIVE.CHARGE
    ? params.durationMs ?? params.lifeMs
    : params.activeMs ?? params.lifeMs;
  const normalized = {
    ...params,
    speed: spatial ? boundedFinite(params.speed, 0, 0, 2000) : params.speed ?? 0,
    lifeMs: spatial
      ? boundedFinite(authoredLifeMs, defaultLifeMs, 1, 10000)
      : params.lifeMs ?? 1800,
    size: spatial ? boundedFinite(params.size, 8, 1, 96) : params.size ?? 8
  };
  requireFiniteParams(normalized, ['speed', 'lifeMs', 'size'], action.primitive);
  if (normalized.speed < 0 || normalized.size <= 0 || normalized.lifeMs <= 0) {
    throw new TypeError(`Invalid ${action.primitive} hostile attack base parameter domain`);
  }

  if (action.primitive === ATTACK_PRIMITIVE.SPREAD) {
    requireBoundedCount(normalized.count, 'spread.count');
    requireFiniteParams(normalized, ['spread'], action.primitive);
    if (normalized.spread < 0) throw new TypeError('spread.spread must be non-negative');
  } else if (action.primitive === ATTACK_PRIMITIVE.RADIAL) {
    requireBoundedCount(normalized.count, 'radial.count');
    normalized.gapRadians ??= 0;
    requireFiniteParams(normalized, ['gapRadians'], action.primitive);
    if (normalized.gapRadians < 0) throw new TypeError('radial.gapRadians must be non-negative');
  } else if (action.primitive === ATTACK_PRIMITIVE.CURVE) {
    requireFiniteParams(normalized, ['angularVelocity'], action.primitive);
  } else if (action.primitive === ATTACK_PRIMITIVE.RETURN) {
    requireFiniteParams(normalized, ['returnAfterMs', 'returnSpeed'], action.primitive);
    if (normalized.returnAfterMs < 0 || normalized.returnSpeed < 0) {
      throw new TypeError('return timing and speed must be non-negative');
    }
  } else if (action.primitive === ATTACK_PRIMITIVE.SPLIT) {
    requireBoundedCount(normalized.childCount, 'split.childCount', MAX_HOSTILE_ATTACK_ENTITIES - 1);
    requireFiniteParams(normalized, ['splitAfterMs', 'childSpeed'], action.primitive);
    if (normalized.splitAfterMs < 0 || normalized.childSpeed < 0) {
      throw new TypeError('split timing and child speed must be non-negative');
    }
  } else if (action.primitive === ATTACK_PRIMITIVE.HOMING) {
    requireFiniteParams(normalized, ['turnRate', 'homingMs'], action.primitive);
    if (normalized.turnRate < 0 || normalized.homingMs < 0) {
      throw new TypeError('homing turn rate and duration must be non-negative');
    }
  } else if (action.primitive === ATTACK_PRIMITIVE.BEAM) {
    normalized.length = boundedFinite(params.length, 900, 1, 2000);
    normalized.width = boundedFinite(params.width, 18, 1, 200);
    normalized.activeMs = normalized.lifeMs;
    normalized.lineCount = params.lineCount === undefined
      ? undefined
      : boundedInteger(params.lineCount, 1, 1, MAX_HOSTILE_ATTACK_ENTITIES);
    normalized.safeLane = boundedInteger(params.safeLane, 0, 0, normalized.lineCount ?? 1);
    normalized.cross = params.cross === true;
  } else if (action.primitive === ATTACK_PRIMITIVE.ZONE) {
    normalized.activeMs = normalized.lifeMs;
    normalized.radius = boundedFinite(params.radius, 48, 1, 1000);
    normalized.pulseMs = boundedFinite(params.pulseMs, normalized.activeMs, 1, normalized.activeMs);
    normalized.pulseActiveMs = boundedFinite(params.pulseActiveMs, normalized.pulseMs, 0, normalized.pulseMs);
    normalized.order = params.order ?? 0;
    normalized.shape = typeof params.shape === 'string' ? params.shape : 'circle';
    normalized.safeGap = boundedFinite(
      params.safeGap,
      normalized.shape === 'sector_complement' ? normalized.radius * Math.PI / 3 : 72,
      Number.EPSILON,
      10000
    );
  } else if (action.primitive === ATTACK_PRIMITIVE.CHARGE) {
    normalized.durationMs = normalized.lifeMs;
    normalized.width = boundedFinite(params.width, 28, 1, 200);
    normalized.trailEveryMs = params.trailEveryMs === 0
      ? 0
      : boundedFinite(params.trailEveryMs, 160, 1, normalized.durationMs);
    normalized.movesSource = true;
  } else if (action.primitive === ATTACK_PRIMITIVE.ATTACHMENT) {
    normalized.activeMs = normalized.lifeMs;
    normalized.health = boundedFinite(params.health, 20, 0, 1000000);
    normalized.armMs = boundedFinite(params.armMs, 0, 0, normalized.activeMs);
    normalized.radius = boundedFinite(params.radius, 44, 1, 1000);
    normalized.attachmentKind = typeof params.attachmentKind === 'string' && params.attachmentKind.length > 0
      ? params.attachmentKind
      : 'mine';
    normalized.tag = typeof params.tag === 'string' ? params.tag.slice(0, 80) : '';
  } else if (action.primitive === ATTACK_PRIMITIVE.WALL) {
    normalized.activeMs = normalized.lifeMs;
    normalized.direction = params.direction ?? 'left';
    normalized.thickness = boundedFinite(params.thickness, 28, 1, 200);
    normalized.gapSize = boundedFinite(params.gapSize, 72, 64, Math.max(WORLD_WIDTH, WORLD_HEIGHT));
    normalized.count = boundedInteger(
      params.count ?? params.wallCount,
      1,
      1,
      MAX_HOSTILE_ATTACK_ENTITIES
    );
    normalized.wallCount = normalized.count;
    normalized.attachedToSource = params.attachedToSource === true;
  }
  return normalized;
}

function estimateActionEntityCount(action, params, targetCount) {
  const originCount = params.originRule === 'charge_trail'
    ? 8
    : params.originRule === 'charge_turns' ? 3 : 1;
  const mirroredCount = params.mirroredPair ? 2 : 1;
  if (action.primitive === ATTACK_PRIMITIVE.SPREAD) {
    return params.count * targetCount * originCount * mirroredCount;
  }
  if (action.primitive === ATTACK_PRIMITIVE.RADIAL) {
    const projectileCount = params.cardinal ? 4 : params.count;
    return projectileCount * targetCount * originCount * mirroredCount;
  }
  if (action.primitive === ATTACK_PRIMITIVE.SPLIT) {
    return (1 + params.childCount) * targetCount * originCount * mirroredCount;
  }
  if (action.primitive === ATTACK_PRIMITIVE.BEAM) {
    return Math.max(1, params.lineCount ?? Number(params.cross ?? false) * 2)
      * targetCount * originCount * mirroredCount;
  }
  if (action.primitive === ATTACK_PRIMITIVE.WALL) {
    return Math.max(1, params.count ?? params.wallCount ?? 1) * originCount * mirroredCount;
  }
  if (action.primitive === ATTACK_PRIMITIVE.ATTACHMENT && params.spawnAtEachHistoryPoint) {
    return targetCount * originCount * mirroredCount;
  }
  return targetCount * originCount * mirroredCount;
}

function directionFromAngle(angle) {
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

function createBaseEntity(context, angle) {
  const { source, profile, pattern, action, actionIndex, state, origin, targetSnapshot, params, allocateEntityId } = context;
  const size = clamp(params.size, 1, 96);
  const speed = clamp(params.speed, 0, 2000);
  const lifeMs = clamp(params.lifeMs, 1, 10000);
  const direction = directionFromAngle(angle);
  return {
    owner: 'enemy',
    hostileAttack: true,
    attackEntityId: `hae-${allocateEntityId()}`,
    sourceId: source.id,
    sourceName: typeof source.name === 'string' ? source.name : profile.name ?? '',
    castId: state.castId,
    profileId: profile.id,
    patternId: pattern.id,
    actionIndex,
    primitive: action.primitive,
    counterKind: action.counterKind,
    visualKind: action.visualKind,
    parryable: action.counterKind === COUNTER_KIND.PARRY,
    consumeOnHit: true,
    collides: true,
    damage: 0,
    damagePerHit: 0,
    remainingHits: action.maxHits,
    plannedEntityCount: 0,
    hitCooldownMs: 0,
    nextPlayerHitMs: 0,
    x: origin.x - size / 2,
    y: origin.y - size / 2,
    width: size,
    height: size,
    vx: direction.x * speed,
    vy: direction.y * speed,
    ageMs: 0,
    lifeMs,
    sourceSnapshot: { ...origin },
    targetSnapshot: { ...targetSnapshot },
    params: { ...(SPATIAL_PRIMITIVES.has(action.primitive) ? params : action.params) },
    trail: [],
    collisionShapes: [],
    threatCost: pattern.threatCost,
    fullScreen: pattern.fullScreen,
    removed: false
  };
}

function aimedAngle(context) {
  return Math.atan2(
    context.targetSnapshot.y - context.origin.y,
    context.targetSnapshot.x - context.origin.x
  );
}

function spawnAimedEntities(context) {
  return [createBaseEntity(context, aimedAngle(context))];
}

function spawnSpreadEntities(context) {
  const baseAngle = aimedAngle(context);
  const denominator = Math.max(1, context.params.count - 1);
  return Array.from({ length: context.params.count }, (_, index) => createBaseEntity(
    context,
    baseAngle + (index - (context.params.count - 1) / 2) * context.params.spread / denominator
  ));
}

function spawnRadialEntities(context) {
  const targetAngle = aimedAngle(context);
  const projectileCount = context.params.cardinal ? 4 : context.params.count;
  const slotCount = projectileCount + (context.params.gapRadians > 0 ? 1 : 0);
  let gapIndex = -1;
  if (context.params.gapRadians > 0) {
    let nearest = Infinity;
    for (let index = 0; index < slotCount; index += 1) {
      const angle = index * Math.PI * 2 / slotCount;
      const difference = Math.abs(Math.atan2(Math.sin(angle - targetAngle), Math.cos(angle - targetAngle)));
      if (difference < nearest) {
        nearest = difference;
        gapIndex = index;
      }
    }
  }
  const entities = [];
  for (let index = 0; index < slotCount; index += 1) {
    if (index === gapIndex) continue;
    entities.push(createBaseEntity(context, index * Math.PI * 2 / slotCount));
  }
  return entities;
}

function spawnCurveEntities(context) {
  return spawnAimedEntities(context).map((entity) => ({
    ...entity,
    angularVelocity: context.params.angularVelocity
  }));
}

function spawnReturnEntities(context) {
  return spawnAimedEntities(context).map((entity) => ({
    ...entity,
    returnAfterMs: context.params.returnAfterMs,
    returnSpeed: context.params.returnSpeed,
    motionPhase: 'outbound'
  }));
}

function spawnSplitEntities(context) {
  return spawnAimedEntities(context).map((entity) => ({
    ...entity,
    splitAfterMs: context.params.splitAfterMs,
    childCount: context.params.childCount,
    childSpeed: context.params.childSpeed,
    splitDone: false,
    reservedChildSlots: context.params.childCount,
    splitChildrenPending: 0
  }));
}

function spawnHomingEntities(context) {
  return spawnAimedEntities(context).map((entity) => ({
    ...entity,
    turnRate: context.params.turnRate,
    homingMs: context.params.homingMs,
    homingStepRemainingMs: 0,
    homingStepAngularVelocity: 0
  }));
}

function isFinitePoint(point) {
  return Number.isFinite(point?.x) && Number.isFinite(point?.y);
}

function readFiniteEntityCenter(entity) {
  try {
    const center = getCenter(entity ?? {});
    return isFinitePoint(center) ? center : null;
  } catch {
    return null;
  }
}

function resolveTarget(context) {
  const targetEntityId = authoredTargetEntityId(context.targetSnapshot) ?? context.params.targetEntityId;
  const sources = context.frame.sources ?? [];
  const attackSource = context.attackSource ?? context.source;
  const attackSourceId = readEntityId(attackSource);
  const isAttackSource = (entity, entityId = null) => entity === attackSource
    || (attackSourceId !== null && entityId !== null && entityId === attackSourceId);
  const selection = authoredTargetSelection(context.targetSnapshot);
  if (selection) {
    const center = readFiniteEntityCenter(selection.entity);
    const selectedId = typeof selection.entityId === 'string' ? selection.entityId : null;
    if (!isAttackSource(selection.entity, selectedId)
      && collectionHasReference(sources, selection.entity)
      && center) {
      return {
        point: copyAuthoredTarget(context.targetSnapshot),
        targetEntityId: selectedId,
        targetEntity: selectedId === null ? null : selection.entity
      };
    }
    return { point: copyAuthoredTarget(context.targetSnapshot), targetEntityId: null, targetEntity: null };
  }

  let matched = null;
  let matchedId = null;
  try {
    if (typeof targetEntityId === 'string') {
      for (const candidate of sources) {
        const candidateId = readEntityId(candidate);
        if (isAttackSource(candidate, candidateId)) continue;
        if (candidateId !== targetEntityId) continue;
        matched = candidate;
        matchedId = candidateId;
        break;
      }
    } else {
      for (const candidate of sources) {
        const candidateId = readEntityId(candidate);
        if (isAttackSource(candidate, candidateId)) continue;
        const center = readFiniteEntityCenter(candidate);
        if (!center
          || Math.abs(center.x - context.targetSnapshot.x) > 1e-6
          || Math.abs(center.y - context.targetSnapshot.y) > 1e-6) continue;
        matched = candidate;
        matchedId = candidateId;
        break;
      }
    }
  } catch {
    matched = null;
    matchedId = null;
  }
  const center = readFiniteEntityCenter(matched);
  return {
    point: isFinitePoint(center) ? center : { ...context.targetSnapshot },
    targetEntityId: isFinitePoint(center) ? matchedId : null,
    targetEntity: isFinitePoint(center) && matchedId !== null ? matched : null
  };
}

function resolveTargetPoint(context) {
  return resolveTarget(context).point;
}

function resolveSpatialTargetPoints(context, useHistory = false) {
  if (Array.isArray(context.routedTargets) && context.routedTargets.length > 0) {
    return context.routedTargets.slice(0, 3).map(copyAuthoredTarget);
  }
  if (useHistory) {
    const history = (context.state.history ?? []).filter(isFinitePoint).slice(-3);
    if (history.length > 0) return history.map((point) => ({ ...point }));
  }
  return [resolveTargetPoint(context)];
}

function configureBeamEntity(entity, context, line, extra = {}) {
  const { targetEntity = null, ...entityFields } = extra;
  entity.lifeMs = context.params.activeMs;
  entity.vx = 0;
  entity.vy = 0;
  entity.consumeOnHit = false;
  entity.hitCooldownMs = context.params.activeMs;
  entity.width = context.params.width;
  entity.height = context.params.width;
  entity.targetSnapshot = { ...line.target };
  entity.lineX1 = line.x1;
  entity.lineY1 = line.y1;
  entity.lineX2 = line.x2;
  entity.lineY2 = line.y2;
  entity.beamWidth = context.params.width;
  entity.sourceDamage = context.source.damage;
  Object.assign(entity, entityFields);
  if (targetEntity) bindHostileEntityTarget(entity, targetEntity, entity.targetEntityId);
  refreshSpatialCollisionShapes(entity);
  return entity;
}

function spawnBeamEntities(context) {
  const resolvedTarget = resolveTarget(context);
  const target = resolvedTarget.point;
  return beamSegments(context.params, context.origin, target,
    { width: WORLD_WIDTH, height: WORLD_HEIGHT }).map(({ angle, x1, y1, x2, y2, ...fields }) => (
    configureBeamEntity(createBaseEntity(context, angle), context, { x1, y1, x2, y2, target }, {
      ...fields, targetEntityId: resolvedTarget.targetEntityId, targetEntity: resolvedTarget.targetEntity
    })
  ));
}

function configureZoneEntity(entity, context, target, index) {
  const pulseOffsetMs = (context.params.orderFromHistory ? index + 1 : context.params.order + 1)
    * context.params.pulseMs;
  entity.x = target.x - context.params.radius;
  entity.y = target.y - context.params.radius;
  entity.width = context.params.radius * 2;
  entity.height = context.params.radius * 2;
  entity.vx = 0;
  entity.vy = 0;
  // Ordered lanes are one replay beat per history point, not accumulating floors.
  entity.lifeMs = context.params.shape === 'ordered_lanes'
    ? Math.min(context.params.activeMs, pulseOffsetMs + context.params.pulseActiveMs)
    : context.params.activeMs;
  entity.consumeOnHit = false;
  entity.hitCooldownMs = context.params.pulseMs;
  entity.zoneShape = context.params.shape;
  if (entity.zoneShape === 'lane') {
    const dx = target.x - context.origin.x, dy = target.y - context.origin.y;
    entity.axisDirection = Object.freeze({ ...(context.axisGeometry?.direction
      ?? (Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx) || 1, y: 0 } : { x: 0, y: Math.sign(dy) || 1 })) });
  }
  entity.centerX = target.x;
  entity.centerY = target.y;
  entity.radius = context.params.radius;
  entity.activeMs = entity.lifeMs;
  entity.pulseMs = context.params.pulseMs;
  entity.pulseActiveMs = context.params.pulseActiveMs;
  entity.pulseOffsetMs = pulseOffsetMs;
  entity.nextPulseMs = pulseOffsetMs;
  entity.pulseCount = 0;
  entity.order = context.params.orderFromHistory ? index : context.params.order;
  entity.beat = context.params.beat;
  entity.targetSnapshot = { ...target };
  refreshSpatialCollisionShapes(entity);
  return entity;
}

function spawnZoneEntities(context) {
  const targets = resolveSpatialTargetPoints(
    context,
    context.params.orderFromHistory || context.params.targetRule === 'history_three_stops'
  );
  return targets.map((target, index) => configureZoneEntity(
    createBaseEntity(context, aimedAngle({ ...context, targetSnapshot: target })),
    context,
    target,
    index
  ));
}

function initializeCharge(entity, context, target) {
  const angle = Math.atan2(target.y - context.origin.y, target.x - context.origin.x);
  const direction = directionFromAngle(angle);
  entity.x = context.origin.x - context.params.width / 2;
  entity.y = context.origin.y - context.params.width / 2;
  entity.width = context.params.width;
  entity.height = context.params.width;
  entity.vx = direction.x * context.params.speed;
  entity.vy = direction.y * context.params.speed;
  entity.chargeOriginX = entity.x;
  entity.chargeOriginY = entity.y;
  entity.lifeMs = context.params.durationMs;
  entity.consumeOnHit = false;
  entity.hitCooldownMs = context.params.durationMs;
  entity.movesSource = context.params.movesSource;
  entity.trailEveryMs = context.params.trailEveryMs;
  entity.trailTag = typeof context.params.tag === 'string' && context.params.tag.length > 0
    ? context.params.tag
    : context.action.visualKind;
  entity.targetSnapshot = { ...target };
  if (context.params.followWall) {
    const wall = liveCastWall(context.attackSource, context.state, context.frame.projectiles);
    if (!wall) throw new TypeError('A wall-following charge needs its live same-cast wall');
    const point = wallFollowingPoint(wall, entity.width);
    entity.x = point.x - entity.width / 2;
    entity.y = point.y - entity.height / 2;
    entity.chargeOriginX = entity.x;
    entity.chargeOriginY = entity.y;
    Object.assign(entity, wallMotion(wall.direction, wall.attachedToSource ? context.params.speed : wall.speed));
    boundWallByCharge.set(entity, { wall, wallAgeAtSpawn: wall.ageMs });
  }
  return entity;
}

function spawnChargeEntities(context) {
  const targets = resolveSpatialTargetPoints(context, context.params.targetRule === 'history_three_stops');
  return targets.map((target) => initializeCharge(
    createBaseEntity(context, aimedAngle({ ...context, targetSnapshot: target })),
    context,
    target
  ));
}

function isLiveHostCandidate(candidate, source, sources) {
  if (!candidate || candidate === source || !collectionHasReference(sources, candidate)) return false;
  try {
    if (candidate.removed || candidate.expired) return false;
    if (!Number.isFinite(candidate.health) || candidate.health <= 0) return false;
  } catch {
    return false;
  }
  return readFiniteEntityCenter(candidate) !== null;
}

function resolveAttachmentHost(context, target) {
  const attackSource = context.attackSource ?? context.source;
  const attackSourceId = readEntityId(attackSource);
  const sources = context.frame.sources ?? [];
  const selection = authoredTargetSelection(target);
  if (selection) {
    const selectedId = typeof selection.entityId === 'string' ? selection.entityId : null;
    if (selectedId !== null
      && (attackSourceId === null || selectedId !== attackSourceId)
      && isLiveHostCandidate(selection.entity, attackSource, sources)) {
      return { id: selectedId, entity: selection.entity };
    }
    return { id: null, entity: null };
  }

  const selectedTargetId = authoredTargetEntityId(target);
  if (selectedTargetId) {
    try {
      for (const candidate of sources) {
        if (!isLiveHostCandidate(candidate, attackSource, sources)) continue;
        const candidateId = readEntityId(candidate);
        if (attackSourceId !== null && candidateId === attackSourceId) continue;
        if (candidateId === selectedTargetId) return { id: candidateId, entity: candidate };
      }
    } catch {
      return { id: null, entity: null };
    }
    return { id: null, entity: null };
  }
  if (NEAREST_ALLY_ATTACHMENT_KINDS.has(context.params.attachmentKind)
    || context.params.hostRule === 'nearest_valid_ally') {
    let nearest = null;
    let nearestId = null;
    let nearestDistance = Infinity;
    try {
      for (const candidate of sources) {
        if (!isLiveHostCandidate(candidate, attackSource, sources)) continue;
        const candidateId = readEntityId(candidate);
        if (candidateId === null || (attackSourceId !== null && candidateId === attackSourceId)) continue;
        const center = readFiniteEntityCenter(candidate);
        const candidateDistance = Math.hypot(center.x - target.x, center.y - target.y);
        if (candidateDistance < nearestDistance) {
          nearest = candidate;
          nearestId = candidateId;
          nearestDistance = candidateDistance;
        }
      }
    } catch {
      return { id: null, entity: null };
    }
    if (nearest) return { id: nearestId, entity: nearest };
    return { id: null, entity: null };
  }
  if (typeof context.params.hostId === 'string') return { id: context.params.hostId, entity: null };
  return { id: attackSourceId, entity: attackSource };
}

function registerLiveTag(state, tag) {
  if (typeof tag !== 'string' || tag.length === 0) return;
  if (!Array.isArray(state.liveTags)) state.liveTags = [];
  if (state.liveTags.includes(tag) || state.liveTags.length >= MAX_LIVE_TAGS) return;
  state.liveTags.push(tag);
}

function spawnAttachmentEntities(context) {
  const targets = resolveSpatialTargetPoints(
    context,
    context.params.spawnAtEachHistoryPoint && context.params.targetRule === 'history_three_stops'
  );
  return targets.map((target) => {
    const entity = createBaseEntity(context, 0);
    const host = resolveAttachmentHost(context, target);
    entity.x = target.x - context.params.radius;
    entity.y = target.y - context.params.radius;
    entity.width = context.params.radius * 2;
    entity.height = context.params.radius * 2;
    entity.vx = 0;
    entity.vy = 0;
    entity.lifeMs = context.params.activeMs;
    entity.consumeOnHit = false;
    entity.collides = false;
    entity.attachmentKind = context.params.attachmentKind;
    entity.remainingHealth = context.params.health;
    entity.armMs = context.params.armMs;
    entity.hostId = host.id;
    if (host.entity && host.id !== null) bindHostileEntityTarget(entity, host.entity, host.id);
    entity.tag = context.params.tag;
    entity.radius = context.params.radius;
    entity.centerX = target.x;
    entity.centerY = target.y;
    entity.targetSnapshot = { ...target };
    entity.sourceDamage = context.source.damage;
    registerLiveTag(context.state, entity.tag);
    refreshSpatialCollisionShapes(entity);
    entity.collides = false;
    return entity;
  });
}

function wallMotion(direction, speed) {
  if (direction === 'right') return { vx: speed, vy: 0 };
  if (direction === 'up') return { vx: 0, vy: -speed };
  if (direction === 'down') return { vx: 0, vy: speed };
  return { vx: -speed, vy: 0 };
}

function positionAttachedWall(entity, sourceCenter) {
  const travel = entity.speed * entity.ageMs / 1000;
  const offset = entity.wallIndex * entity.thickness * 2;
  const sign = entity.direction === 'right' || entity.direction === 'down' ? 1 : -1;
  const position = sign * (travel - offset);
  if (entity.direction === 'left' || entity.direction === 'right') {
    entity.x = sourceCenter.x - entity.thickness / 2 + position;
  } else {
    entity.y = sourceCenter.y - entity.thickness / 2 + position;
  }
}

function spawnWallEntities(context) {
  const horizontalMotion = context.params.direction === 'left' || context.params.direction === 'right';
  const fieldSpan = horizontalMotion ? WORLD_HEIGHT : WORLD_WIDTH;
  const gapSize = clamp(context.params.gapSize, 64, fieldSpan);
  const gapCenter = clamp(
    Number.isFinite(context.wallGapCenter)
      ? context.wallGapCenter
      : resolveWallGapCenter(
          context.params,
          context.targetSnapshot,
          context.frame.projectiles,
          context.attackSource.id
        ),
    gapSize / 2,
    fieldSpan - gapSize / 2
  );
  const velocity = wallMotion(context.params.direction, context.params.speed);
  return Array.from({ length: context.params.count }, (_, index) => {
    const entity = createBaseEntity(context, 0);
    Object.assign(entity, wallSpawnGeometry(context.params, getCenter(context.source), gapCenter, index));
    entity.lifeMs = context.params.activeMs;
    entity.vx = velocity.vx;
    entity.vy = velocity.vy;
    entity.consumeOnHit = false;
    entity.hitCooldownMs = 620;
    entity.fullScreen = true;
    refreshSpatialCollisionShapes(entity);
    return entity;
  });
}

function allocateActionDamage(entities, damageBudget, maxHits, futureChildCount = 0) {
  const plannedEntityCount = entities.length + futureChildCount;
  const damagePerHit = plannedEntityCount > 0
    ? Math.max(0, damageBudget) / (plannedEntityCount * maxHits)
    : 0;
  if (!Number.isFinite(damagePerHit)) throw new TypeError('Non-finite hostile attack damage');
  for (const entity of entities) {
    entity.damage = damagePerHit;
    entity.damagePerHit = damagePerHit;
    entity.remainingHits = maxHits;
    entity.plannedEntityCount = plannedEntityCount;
  }
}

function getHostileCapacityUsage(projectiles) {
  let usage = 0;
  for (const entity of projectiles) {
    if (!entity.hostileAttack) continue;
    if (!entity.removed) usage += 1;
    usage += Math.max(0, entity.splitChildrenPending ?? 0);
    if (entity.primitive === ATTACK_PRIMITIVE.SPLIT && !entity.splitDone && !entity.expired) {
      usage += Math.max(0, entity.reservedChildSlots ?? 0);
    }
  }
  return usage;
}

function getPendingCapacityUsage(projectiles, domain) {
  const reservations = pendingCapacityByDomain.get(domain);
  if (!reservations) return 0;
  const activeEntities = new Set(projectiles);
  const settledReservations = [];
  let usage = 0;
  for (const reservation of reservations) {
    let settled = Array.isArray(reservation.snapshot);
    if (settled) {
      for (const entity of reservation.snapshot) {
        if (!activeEntities.has(entity) && !entity.removed && !entity.expired) {
          settled = false;
          break;
        }
      }
    }
    if (settled) settledReservations.push(reservation);
    else usage += reservation.plannedCount;
  }
  for (const reservation of settledReservations) {
    reservation.status = 'settled';
    reservations.delete(reservation);
  }
  if (reservations.size === 0) pendingCapacityByDomain.delete(domain);
  return usage;
}

function settleHostileCapacity(reservation, status) {
  if (!reservation || reservation.status !== 'pending') return false;
  const reservations = pendingCapacityByDomain.get(reservation.domain);
  reservations?.delete(reservation);
  if (reservations?.size === 0) {
    pendingCapacityByDomain.delete(reservation.domain);
  }
  reservation.status = status;
  return true;
}

function isCapacityDomain(value) {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

function resolveHostileCapacityDomain(frame, projectiles) {
  const explicitDomain = frame.hostileCapacityDomain;
  if (explicitDomain !== undefined) {
    if (!isCapacityDomain(explicitDomain)) {
      throw new TypeError('frame.hostileCapacityDomain must be an object or function');
    }
  }

  const cachedDomain = capacityDomainByProjectileView.get(projectiles);
  if (explicitDomain !== undefined) {
    if (cachedDomain !== undefined && cachedDomain !== explicitDomain) {
      throw new TypeError('Conflicting hostile capacity domain for projectile view');
    }
    let containerDomain;
    try {
      const firstRead = Reflect.get(projectiles, HOSTILE_CAPACITY_DOMAIN);
      const secondRead = Reflect.get(projectiles, HOSTILE_CAPACITY_DOMAIN);
      if (isCapacityDomain(firstRead) && secondRead === firstRead) {
        containerDomain = firstRead;
      }
    } catch {
      // An opaque view can still use an explicit shared domain.
    }
    if (containerDomain !== undefined && containerDomain !== explicitDomain) {
      throw new TypeError('Conflicting hostile capacity domain for projectile container');
    }
    capacityDomainByProjectileView.set(projectiles, explicitDomain);
    return explicitDomain;
  }
  if (cachedDomain !== undefined) return cachedDomain;

  try {
    const existingDomain = Reflect.get(projectiles, HOSTILE_CAPACITY_DOMAIN);
    if (isCapacityDomain(existingDomain)) {
      const confirmedDomain = Reflect.get(projectiles, HOSTILE_CAPACITY_DOMAIN);
      if (confirmedDomain === existingDomain) {
        capacityDomainByProjectileView.set(projectiles, existingDomain);
        return existingDomain;
      }
    } else {
      const domain = Object.freeze({});
      if (Reflect.defineProperty(projectiles, HOSTILE_CAPACITY_DOMAIN, {
        value: domain,
        enumerable: false
      })) {
        const firstReadback = Reflect.get(projectiles, HOSTILE_CAPACITY_DOMAIN);
        const secondReadback = Reflect.get(projectiles, HOSTILE_CAPACITY_DOMAIN);
        if (firstReadback === domain && secondReadback === domain) {
          capacityDomainByProjectileView.set(projectiles, domain);
          return domain;
        }
      }
    }
  } catch {
    // Identity is the safe fallback for non-extensible or non-forwarding views.
  }
  capacityDomainByProjectileView.set(projectiles, projectiles);
  return projectiles;
}

function reserveHostileCapacity(projectiles, domain, frame, plannedCount) {
  let reservations = pendingCapacityByDomain.get(domain);
  if (!reservations) {
    reservations = new Set();
    pendingCapacityByDomain.set(domain, reservations);
  }
  const reservation = {
    domain,
    projectiles,
    plannedCount,
    snapshot: null,
    status: 'pending'
  };
  reservations.add(reservation);
  try {
    const authoredCap = frame.hostileEntityCap;
    const configuredCap = Number.isFinite(authoredCap)
      ? clamp(authoredCap, 0, MAX_HOSTILE_ATTACK_ENTITIES)
      : MAX_HOSTILE_ATTACK_ENTITIES;
    const activeCount = getHostileCapacityUsage(projectiles);
    const pendingCount = getPendingCapacityUsage(projectiles, domain);
    if (activeCount + pendingCount <= configuredCap) return reservation;
  } catch (error) {
    settleHostileCapacity(reservation, 'cancelled');
    throw error;
  }
  settleHostileCapacity(reservation, 'cancelled');
  return null;
}

function getHostileSpawnReservation(entities) {
  return Array.isArray(entities) ? entities[HOSTILE_SPAWN_RESERVATION] : null;
}

export function commitHostileSpawnReservation(entities) {
  const reservation = getHostileSpawnReservation(entities);
  if (!reservation || reservation.status !== 'pending') return false;
  const activeEntities = new Set(reservation.projectiles);
  if (!reservation.snapshot?.every((entity) => activeEntities.has(entity))) return false;
  return settleHostileCapacity(reservation, 'committed');
}

export function cancelHostileSpawnReservation(entities) {
  const reservation = getHostileSpawnReservation(entities);
  if (!reservation || reservation.status !== 'pending') return false;
  let activeEntities;
  try {
    activeEntities = new Set(reservation.projectiles);
  } catch {
    activeEntities = new Set();
    try {
      const length = reservation.projectiles.length;
      for (let index = 0; index < length; index += 1) {
        activeEntities.add(reservation.projectiles[index]);
      }
    } catch {
      activeEntities.clear();
    }
  }
  for (const entity of reservation.snapshot ?? []) {
    if (activeEntities.has(entity)) continue;
    entity.removed = true;
    entity.expired = true;
    entity.expiredReason ??= 'spawn-cancelled';
    entity.collides = false;
    entity.collisionShapes = [];
    releaseUnusedSplitSlots(entity);
  }
  return settleHostileCapacity(reservation, 'cancelled');
}

function sourceAtPoint(source, point) {
  return {
    ...source,
    x: point.x - (source.width ?? source.w ?? 0) / 2,
    y: point.y - (source.height ?? source.h ?? 0) / 2
  };
}

function liveRelatedEntities(context) {
  const related = [];
  for (const entity of context.projectiles) {
    if (!entity?.hostileAttack || entity.removed || entity.expired) continue;
    if (entity.castId === context.state.castId) related.push(entity);
  }
  return related;
}

function boundedPointCopies(points, limit) {
  if (!Array.isArray(points)) return [];
  const copies = [];
  const start = Math.max(0, points.length - limit);
  for (let index = start; index < points.length; index += 1) {
    if (!Object.hasOwn(points, index) || !isFinitePoint(points[index])) return [];
    copies.push({ x: points[index].x, y: points[index].y });
  }
  return copies;
}

function findSplitChild(childIndex, related) {
  const suffix = `-child-${childIndex}`;
  return related.find((entity) => (
    typeof entity.attackEntityId === 'string' && entity.attackEntityId.endsWith(suffix)
  )) ?? null;
}

function hasLiveTag(state, tag, projectiles) {
  if (!Array.isArray(state.liveTags) || !state.liveTags.includes(tag)) return false;
  return projectiles.some((entity) => (
    entity?.hostileAttack
    && entity.castId === state.castId
    && entity.tag === tag
    && !entity.removed
    && !entity.expired
    && entity.lifeMs > 0
    && entity.remainingHealth !== 0
  ));
}

function hasLiveRequiredTag(entity, runtime) {
  let tag;
  try {
    tag = entity.params?.requiresAliveTag;
  } catch {
    return false;
  }
  if (typeof tag !== 'string') return true;
  let projectiles;
  try {
    const explicitProjectiles = runtime.projectiles;
    projectiles = explicitProjectiles === undefined
      ? relatedProjectilesByHostileEntity.get(entity)
      : explicitProjectiles;
  } catch {
    return false;
  }
  if (!Array.isArray(projectiles)) return false;
  try {
    const orderedFromHistory = entity.params?.orderFromHistory === true;
    if (orderedFromHistory && typeof entity.targetEntityId !== 'string') return false;
    const requiredProviderId = orderedFromHistory ? entity.targetEntityId : null;
    return projectiles.some((candidate) => {
      if (candidate === entity) return false;
      const center = getCenter(candidate);
      return candidate?.hostileAttack
        && candidate.primitive === ATTACK_PRIMITIVE.ATTACHMENT
        && candidate.castId === entity.castId
        && candidate.tag === tag
        && (requiredProviderId === null || candidate.attackEntityId === requiredProviderId)
        && !candidate.removed
        && !candidate.expired
        && Number.isFinite(candidate.lifeMs)
        && candidate.lifeMs > 0
        && Number.isFinite(candidate.remainingHealth)
        && candidate.remainingHealth > 0
        && Number.isFinite(center.x)
        && Number.isFinite(center.y);
    });
  } catch {
    return false;
  }
}

function bindOrderedTagProviders(entities, params, context) {
  if (params.orderFromHistory !== true || typeof params.requiresAliveTag !== 'string') return;
  const remembered = orderedTagProvidersByState.get(context.state)?.get(params.requiresAliveTag);
  const providers = Array.isArray(remembered)
    && remembered.every((candidate) => candidate.castId === context.state.castId)
    ? remembered
    : context.projectiles.filter((candidate) => (
      candidate?.hostileAttack
      && candidate.primitive === ATTACK_PRIMITIVE.ATTACHMENT
      && candidate.castId === context.state.castId
      && candidate.tag === params.requiresAliveTag
      && !candidate.removed
      && !candidate.expired
      && candidate.lifeMs > 0
      && candidate.remainingHealth > 0
    ));
  for (const entity of entities) {
    const provider = providers[entity.order];
    if (typeof provider?.attackEntityId === 'string') entity.targetEntityId = provider.attackEntityId;
  }
}

function rememberOrderedTagProviders(entities, params, context) {
  if (entities[0]?.primitive !== ATTACK_PRIMITIVE.ATTACHMENT
    || params.spawnAtEachHistoryPoint !== true
    || typeof params.tag !== 'string') return;
  let providersByTag = orderedTagProvidersByState.get(context.state);
  if (!providersByTag) {
    providersByTag = new Map();
    orderedTagProvidersByState.set(context.state, providersByTag);
  }
  providersByTag.set(params.tag, entities.slice());
}

function clearExpiredSupportBuff(entity, projectiles) {
  const binding = boundTargetByHostileEntity.get(entity);
  const host = binding?.target;
  if (!host || !Number.isFinite(entity.params?.speedBuff) || entity.params.speedBuff <= 0) return;
  let remainingBuff = 0;
  if (Array.isArray(projectiles)) {
    for (const candidate of projectiles) {
      if (candidate === entity || candidate?.expired || candidate?.removed) continue;
      const candidateBinding = boundTargetByHostileEntity.get(candidate);
      if (candidateBinding?.target !== host) continue;
      const speedBuff = candidate.params?.speedBuff;
      if (Number.isFinite(speedBuff) && speedBuff > 0) {
        remainingBuff = Math.max(remainingBuff, clamp(speedBuff, 0, 0.2));
      }
    }
  }
  host.hostileSpeedBuff = remainingBuff;
  host.hostileSpeedBuffMs = remainingBuff > 0 ? 150 : 0;
}

function expireMissingRequiredTag(entity, projectiles) {
  entity.expired = true;
  entity.expiredReason = 'required-alive-tag-missing';
  entity.collides = false;
  entity.collisionShapes = [];
  releaseUnusedSplitSlots(entity);
  clearExpiredSupportBuff(entity, projectiles);
}

function missingRequiredRelatedEntity(params, context) {
  const needsRelated = Number.isInteger(params.spawnFromSplitChild)
    || params.followWall
    || params.requireOpenWallGap;
  if (!needsRelated) return false;
  const related = liveRelatedEntities(context);
  if (Number.isInteger(params.spawnFromSplitChild)) {
    return findSplitChild(params.spawnFromSplitChild, related) === null;
  }
  if (params.followWall) {
    return !related.some((entity) => entity.primitive === ATTACK_PRIMITIVE.WALL);
  }
  if (params.requireOpenWallGap) {
    return !context.projectiles.some((entity) => (
      entity?.hostileAttack
      && entity.primitive === ATTACK_PRIMITIVE.WALL
      && !entity.removed
      && !entity.expired
      && Number.isFinite(entity.gapCenter)
    ));
  }
  return false;
}

function resolveAuthoredOrigins(rule, context) {
  const source = finiteCenter(context.source);
  if (rule === ORIGIN_RULE.SOURCE || rule === ORIGIN_RULE.FIXED) return [source];
  if (rule === ORIGIN_RULE.HISTORY_RECENT) {
    const history = selectorHistory(context);
    return [{ ...(history.at(-1) ?? source) }];
  }
  const snapshot = finitePoint(context.state.targetSnapshot, source);
  if (rule === ORIGIN_RULE.EDGE_TOP) return [{ x: snapshot.x, y: -20 }];
  if (rule === ORIGIN_RULE.EDGE_BOTTOM) return [{ x: snapshot.x, y: WORLD_HEIGHT + 20 }];

  const related = liveRelatedEntities(context);
  if (rule === ORIGIN_RULE.CHARGE_END) {
    const charge = related.find((entity) => entity.primitive === ATTACK_PRIMITIVE.CHARGE);
    return [finiteCenter(charge ?? context.source, source)];
  }
  if (rule === ORIGIN_RULE.CHARGE_TRAIL || rule === ORIGIN_RULE.CHARGE_TURNS) {
    const charge = related.find((entity) => entity.primitive === ATTACK_PRIMITIVE.CHARGE);
    const points = boundedPointCopies(
      rule === ORIGIN_RULE.CHARGE_TURNS && Array.isArray(charge?.path) ? charge.path : charge?.trail,
      rule === ORIGIN_RULE.CHARGE_TURNS ? 3 : 8
    );
    return points.length > 0 ? points : [source];
  }
  if (rule === ORIGIN_RULE.WORLD_BOUNCE) {
    const bounced = related.find((entity) => entity.bounced || entity.motionPhase === 'return');
    return [finiteCenter(bounced ?? context.source, source)];
  }
  throw new TypeError(`Unknown authored origin rule: ${rule}`);
}

function resolveSplitChildOrigins(childIndex, context) {
  const child = findSplitChild(childIndex, liveRelatedEntities(context));
  return child ? [finiteCenter(child, finiteCenter(context.source))] : [];
}

function waitingForSplitChild(params, context) {
  if (!Number.isInteger(params.spawnFromSplitChild)) return false;
  const related = liveRelatedEntities(context);
  if (findSplitChild(params.spawnFromSplitChild, related)) return false;
  return related.some((entity) => (
    entity.primitive === ATTACK_PRIMITIVE.SPLIT && !entity.splitDone
  ));
}

function buildBoundedPath(params, context) {
  let points = [];
  if (params.pathRule === 'recorded_player_segment' || params.recordPath
    || params.reverseRecordedPath || params.replayRecordedPath) {
    const recorded = recordedPathByState.get(context.state);
    const replay = params.reverseRecordedPath === true || params.replayRecordedPath === true;
    points = replay && recorded !== undefined
      ? recorded.map((point) => ({ ...point }))
      : copiedRecordedHistory(context.state.history);
    if (params.reverseRecordedPath === true) points.reverse();
  } else if (Number.isInteger(params.segments) && params.segments > 1) {
    const start = finiteCenter(context.source);
    const end = finitePoint(context.state.targetSnapshot, start);
    const segmentCount = Math.min(8, params.segments);
    const zigzagOffset = Number.isFinite(params.zigzagOffset) ? params.zigzagOffset : 0;
    points = Array.from({ length: segmentCount }, (_, index) => {
      const ratio = (index + 1) / params.segments;
      return {
        x: start.x + (end.x - start.x) * ratio,
        y: start.y + (end.y - start.y) * ratio + (index % 2 === 0 ? -1 : 1) * zigzagOffset
      };
    });
  }
  if (params.mirrorX) {
    points = points.map((point) => ({ x: WORLD_WIDTH - point.x, y: point.y }));
  }
  return points.slice(-8);
}

function copiedRecordedHistory(history) {
  if (!Array.isArray(history) || !Number.isSafeInteger(history.length)) {
    throw new TypeError('Recorded hostile path needs a bounded history array');
  }
  const points = [];
  const start = Math.max(0, history.length - 8);
  for (let index = start; index < history.length; index += 1) {
    if (!Object.hasOwn(history, index) || !isFinitePoint(history[index])) {
      throw new TypeError('Recorded hostile path contains an invalid point');
    }
    points.push({ x: history[index].x, y: history[index].y });
  }
  return points;
}

function rememberRecordedPath(params, context) {
  if (params.recordPath !== true) return;
  recordedPathByState.set(context.state, copiedRecordedHistory(context.state.history));
}

function releasedRouteTargets(params, state) {
  if (params.orderFromHistory !== true || typeof params.requiresAliveTag !== 'string') return null;
  const points = releasedRouteTargetsByState.get(state)?.get(params.requiresAliveTag);
  return Array.isArray(points) ? points.map((point) => ({ ...point })) : null;
}

function rememberReleasedRouteTargets(entities, params, context) {
  if (entities[0]?.primitive !== ATTACK_PRIMITIVE.ATTACHMENT
    || params.spawnAtEachHistoryPoint !== true || typeof params.tag !== 'string') return;
  let routesByTag = releasedRouteTargetsByState.get(context.state);
  if (!routesByTag) {
    routesByTag = new Map();
    releasedRouteTargetsByState.set(context.state, routesByTag);
  }
  routesByTag.set(params.tag, entities.slice(0, 3).map((entity) => finiteCenter(entity)));
}

function expandMirroredPair(entities, params, allocateEntityId) {
  if (!params.mirroredPair) return;
  const mirrors = entities.map((entity) => {
    const mirror = {
      ...entity,
      attackEntityId: `hae-${allocateEntityId()}`,
      angularVelocity: -(entity.angularVelocity ?? 0),
      trail: [],
      collisionShapes: []
    };
    const binding = boundTargetByHostileEntity.get(entity);
    if (binding) bindHostileEntityTarget(mirror, binding.target, binding.targetId);
    return mirror;
  });
  entities.push(...mirrors);
}

function applySharedModifiers(entities, params, context) {
  const path = buildBoundedPath(params, context);
  for (const entity of entities) {
    relatedProjectilesByHostileEntity.set(entity, context.projectiles);
    entity.params = { ...entity.params, ...params };
    if (entity.primitive === ATTACK_PRIMITIVE.ATTACHMENT || params.healPulseMs !== undefined) {
      entity.sourceDamage = context.source.damage;
    }
    entity.targetSnapshot = { ...entity.targetSnapshot };
    if (path.length > 0) {
      entity.path = path.map((point) => ({ ...point }));
      entity.segmentIndex = 0;
      entity.pathCompleted = false;
    }
    if (params.lateralStep !== undefined) {
      if (!Number.isFinite(params.lateralStep)) throw new TypeError('lateralStep must be finite');
      const speed = Math.max(1, Math.hypot(entity.vx, entity.vy));
      entity.x += -entity.vy / speed * params.lateralStep;
      entity.y += entity.vx / speed * params.lateralStep;
    }
    if (entity.primitive === ATTACK_PRIMITIVE.CHARGE && params.actionPulseScale !== undefined) {
      if (!Number.isFinite(params.actionPulseScale) || params.actionPulseScale < 0) {
        throw new TypeError('actionPulseScale must be finite and non-negative');
      }
      const signal = boundedFinite(context.frame.timeState?.actionPulseMs, 0, 0, 1000000);
      const maximum = boundedFinite(params.maxExtraDurationMs, 0, 0, 10000);
      entity.lifeMs += clamp(signal * params.actionPulseScale, 0, maximum);
    }
    if (params.pierce !== undefined) {
      entity.pierceWalls = clamp(Number.isFinite(params.pierce) ? params.pierce : 0, 0, 2);
    }
    if (entity.tag) registerLiveTag(context.state, entity.tag);
  }
}

const ACTION_PARAM_HANDLERS = Object.freeze({
  [ATTACK_PRIMITIVE.AIMED]: spawnAimedEntities,
  [ATTACK_PRIMITIVE.SPREAD]: spawnSpreadEntities,
  [ATTACK_PRIMITIVE.RADIAL]: spawnRadialEntities,
  [ATTACK_PRIMITIVE.CURVE]: spawnCurveEntities,
  [ATTACK_PRIMITIVE.RETURN]: spawnReturnEntities,
  [ATTACK_PRIMITIVE.SPLIT]: spawnSplitEntities,
  [ATTACK_PRIMITIVE.HOMING]: spawnHomingEntities,
  [ATTACK_PRIMITIVE.BEAM]: spawnBeamEntities,
  [ATTACK_PRIMITIVE.ZONE]: spawnZoneEntities,
  [ATTACK_PRIMITIVE.CHARGE]: spawnChargeEntities,
  [ATTACK_PRIMITIVE.ATTACHMENT]: spawnAttachmentEntities,
  [ATTACK_PRIMITIVE.WALL]: spawnWallEntities
});

export function spawnHostileActionEntities(input) {
  const { source, profile, pattern, action, actionIndex, state, frame } = input;
  const projectiles = frame?.projectiles;
  if (!Array.isArray(projectiles)) {
    throw new TypeError('frame.projectiles must be an array');
  }
  const params = normalizedPrimitiveParams(action);
  const origin = getCenter(source);
  const targetResolution = input.targetResolution ?? null;
  const rawSnapshot = targetResolution?.rawSnapshot ?? state.targetSnapshot;
  const targetSnapshot = copyAuthoredTarget(rawSnapshot);
  if (![source.damage, origin.x, origin.y, targetSnapshot.x, targetSnapshot.y].every(Number.isFinite)) {
    throw new TypeError('Non-finite hostile attack entity input');
  }
  const context = {
    source,
    attackSource: source,
    profile,
    pattern,
    action,
    actionIndex,
    state,
    frame,
    params,
    origin,
    targetSnapshot,
    wallGapCenter: targetResolution?.wallGapCenter ?? null,
    allocateEntityId: input.allocateEntityId ?? (() => nextStandaloneEntityId++)
  };
  const handler = ACTION_PARAM_HANDLERS[action.primitive];
  if (!handler) return [];
  const authoredState = targetResolution ? { ...state, targetSnapshot: rawSnapshot } : state;
  const authoredContext = {
    ...context,
    state: authoredState,
    player: targetResolution ? rawSnapshot : frame.player,
    sources: frame.sources ?? [],
    projectiles: frame.projectiles,
    world: { width: WORLD_WIDTH, height: WORLD_HEIGHT }
  };
  if (missingRequiredRelatedEntity(params, authoredContext)) return [];
  if (typeof params.requiresAliveTag === 'string'
    && !hasLiveTag(state, params.requiresAliveTag, projectiles)) return [];
  const defaultTargetRule = params.orderFromHistory || params.spawnAtEachHistoryPoint
    ? TARGET_RULE.HISTORY_THREE_STOPS
    : TARGET_RULE.SNAPSHOT;
  const targetContext = params.axisLock === true || params.lockAfterTelegraph === true
    ? { ...authoredContext, player: copyAuthoredTarget(state.targetSnapshot) }
    : authoredContext;
  let targets = Array.isArray(targetResolution?.lockedTargets)
    ? targetResolution.lockedTargets.map(copyAuthoredTarget)
    : resolveActionTargets(params.targetRule ?? defaultTargetRule, targetContext).map(copyAuthoredTarget);
  targets = releasedRouteTargets(params, state) ?? targets;
  if (params.mirrorX === true && params.replayRecordedPath === true) {
    const replayPath = buildBoundedPath(params, authoredContext);
    targets = replayPath.length > 0
      ? [{ ...replayPath.at(-1) }]
      : targets.map((target) => ({ ...target, x: WORLD_WIDTH - target.x }));
  }
  const origins = targetResolution?.axisGeometry ? [targetResolution.axisGeometry.origin]
    : action.primitive === ATTACK_PRIMITIVE.BEAM && Array.isArray(targetResolution?.beamOrigins)
    ? targetResolution.beamOrigins
    : Number.isInteger(params.spawnFromSplitChild)
      ? resolveSplitChildOrigins(params.spawnFromSplitChild, authoredContext)
      : resolveAuthoredOrigins(params.originRule ?? ORIGIN_RULE.SOURCE, authoredContext);
  if (origins.length === 0 || targets.length === 0) return [];

  const plannedCount = estimateActionEntityCount(action, params, targets.length);
  const domain = resolveHostileCapacityDomain(frame, projectiles);
  const reservation = reserveHostileCapacity(projectiles, domain, frame, plannedCount);
  if (!reservation) return null;

  try {
    const entities = origins.flatMap((authoredOrigin) => {
      const sourceProxy = sourceAtPoint(source, authoredOrigin);
      const routedTargets = action.primitive === ATTACK_PRIMITIVE.ZONE
        && [ORIGIN_RULE.CHARGE_END, ORIGIN_RULE.CHARGE_TRAIL, ORIGIN_RULE.CHARGE_TURNS].includes(params.originRule)
        ? [authoredOrigin]
        : targets;
      const spawnContext = {
        ...context,
        axisGeometry: targetResolution?.axisGeometry,
        source: sourceProxy,
        origin: authoredOrigin,
        targetSnapshot: routedTargets[0] ?? targetSnapshot,
        routedTargets
      };
      if (SPATIAL_PRIMITIVES.has(action.primitive)) return handler(spawnContext);
      return routedTargets.flatMap((target) => handler({ ...spawnContext, targetSnapshot: target }));
    });
    expandMirroredPair(entities, params, context.allocateEntityId);
    rememberOrderedTagProviders(entities, params, authoredContext);
    rememberReleasedRouteTargets(entities, params, authoredContext);
    bindOrderedTagProviders(entities, params, authoredContext);
    applySharedModifiers(entities, params, authoredContext);
    rememberRecordedPath(params, authoredContext);
    const futureChildCount = entities.reduce((sum, entity) => (
      sum + (entity.primitive === ATTACK_PRIMITIVE.SPLIT ? entity.childCount : 0)
    ), 0);
    if (entities.length + futureChildCount > plannedCount) {
      throw new TypeError('Hostile authored multiplicity exceeded its capacity reservation');
    }
    allocateActionDamage(entities, source.damage * action.damageShare, action.maxHits, futureChildCount);
    reservation.snapshot = Object.freeze(entities.slice());
    Object.defineProperty(entities, HOSTILE_SPAWN_RESERVATION, {
      value: reservation,
      enumerable: false
    });
    return entities;
  } catch (error) {
    settleHostileCapacity(reservation, 'cancelled');
    throw error;
  }
}

export function isFiniteHostileEntity(entity) {
  return [entity?.x, entity?.y, entity?.vx, entity?.vy, entity?.lifeMs, entity?.ageMs].every(Number.isFinite);
}

function readCollisionRect(entity) {
  try {
    const x = entity?.x;
    const y = entity?.y;
    const width = entity?.width ?? entity?.w;
    const height = entity?.height ?? entity?.h;
    if (![x, y, width, height, x + width, y + height].every(Number.isFinite)
      || width <= 0
      || height <= 0) {
      return null;
    }
    return { x, y, width, height };
  } catch {
    return null;
  }
}

function collisionRectsIntersect(a, b) {
  return a.x < b.x + b.width
    && a.x + a.width > b.x
    && a.y < b.y + b.height
    && a.y + a.height > b.y;
}

function collisionDistanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(px - x1, py - y1);
  const ratio = clamp(((px - x1) * dx + (py - y1) * dy) / lengthSquared, 0, 1);
  return Math.hypot(px - (x1 + dx * ratio), py - (y1 + dy * ratio));
}

function normalizeCollisionAngle(value) {
  return Math.atan2(Math.sin(value), Math.cos(value));
}

function readCollisionShape(shape) {
  if (!shape || typeof shape !== 'object') return null;
  try {
    if (Object.values(shape).some((value) => typeof value === 'number' && !Number.isFinite(value))) {
      return null;
    }
    if (shape.type === 'rect') {
      const x = shape.x;
      const y = shape.y;
      const width = shape.width ?? shape.w;
      const height = shape.height ?? shape.h;
      if (![x, y, width, height, x + width, y + height].every(Number.isFinite)
        || width < 0
        || height < 0) {
        return null;
      }
      if (width === 0 || height === 0) return { type: 'empty' };
      return { type: 'rect', x, y, width, height };
    }
    if (shape.type === 'line') {
      const { x1, y1, x2, y2, width } = shape;
      const lengthSquared = (x2 - x1) ** 2 + (y2 - y1) ** 2;
      if (![x1, y1, x2, y2, width, lengthSquared].every(Number.isFinite)
        || width <= 0
        || lengthSquared <= 0) {
        return null;
      }
      return { type: 'line', x1, y1, x2, y2, width };
    }

    const { x, y, radius } = shape;
    if (![x, y, radius].every(Number.isFinite) || radius <= 0) return null;
    if (shape.type === 'circle') {
      return { type: 'circle', x, y, radius };
    }
    if (shape.type === 'ring') {
      const { innerRadius } = shape;
      if (!Number.isFinite(innerRadius) || innerRadius < 0 || innerRadius >= radius) return null;
      return { type: 'ring', x, y, radius, innerRadius };
    }
    if (shape.type === 'sector-complement') {
      const { safeAngle, safeRadians } = shape;
      if (!Number.isFinite(safeAngle)
        || !Number.isFinite(safeRadians)
        || safeRadians <= 0
        || safeRadians > Math.PI * 2) {
        return null;
      }
      return { type: 'sector-complement', x, y, radius, safeAngle, safeRadians };
    }
    return null;
  } catch {
    return null;
  }
}

function collisionShapeIntersectsRect(shape, targetRect, targetCenter, targetRadius) {
  if (shape.type === 'empty') return false;
  if (shape.type === 'rect') {
    return collisionRectsIntersect(shape, targetRect);
  }
  if (shape.type === 'line') {
    return collisionDistanceToSegment(
      targetCenter.x,
      targetCenter.y,
      shape.x1,
      shape.y1,
      shape.x2,
      shape.y2
    ) <= shape.width / 2 + targetRadius;
  }

  const distance = Math.hypot(targetCenter.x - shape.x, targetCenter.y - shape.y);
  if (shape.type === 'circle') {
    return distance <= shape.radius + targetRadius;
  }
  if (shape.type === 'ring') {
    return distance + targetRadius >= shape.innerRadius && distance - targetRadius <= shape.radius;
  }
  if (shape.type === 'sector-complement') {
    const angle = Math.atan2(targetCenter.y - shape.y, targetCenter.x - shape.x);
    const outsideSafeSector = Math.abs(normalizeCollisionAngle(angle - shape.safeAngle)) > shape.safeRadians / 2;
    return distance <= shape.radius + targetRadius && outsideSafeSector;
  }
  return false;
}

export function hostileAttackIntersectsRect(entity, target) {
  const targetRect = readCollisionRect(target);
  if (!targetRect) return false;

  let shapes;
  try {
    shapes = entity?.collisionShapes;
  } catch {
    return false;
  }

  if (shapes === undefined || shapes === null) {
    const entityRect = readCollisionRect(entity);
    return entityRect ? collisionRectsIntersect(entityRect, targetRect) : false;
  }
  let shapeCount;
  try {
    if (!Array.isArray(shapes)) return false;
    shapeCount = shapes.length;
  } catch {
    return false;
  }
  if (!Number.isSafeInteger(shapeCount) || shapeCount < 0 || shapeCount > MAX_COLLISION_SHAPES) return false;
  if (shapeCount === 0) {
    const entityRect = readCollisionRect(entity);
    return entityRect ? collisionRectsIntersect(entityRect, targetRect) : false;
  }

  const targetCenter = {
    x: targetRect.x + targetRect.width / 2,
    y: targetRect.y + targetRect.height / 2
  };
  const targetRadius = Math.min(targetRect.width, targetRect.height) / 2;
  const validatedShapes = [];
  try {
    for (let index = 0; index < shapeCount; index += 1) {
      const shape = readCollisionShape(shapes[index]);
      if (!shape) return false;
      validatedShapes.push(shape);
    }
  } catch {
    return false;
  }
  return validatedShapes.some((shape) => (
    collisionShapeIntersectsRect(shape, targetRect, targetCenter, targetRadius)
  ));
}

function releaseUnusedSplitSlots(entity) {
  if (entity?.primitive !== ATTACK_PRIMITIVE.SPLIT) return;
  entity.reservedChildSlots = 0;
  entity.splitChildrenPending = 0;
}

function expireInvalidMotion(entity) {
  entity.x = finiteOr(entity.x, 0);
  entity.y = finiteOr(entity.y, 0);
  entity.vx = finiteOr(entity.vx, 0);
  entity.vy = finiteOr(entity.vy, 0);
  entity.lifeMs = finiteOr(entity.lifeMs, 0);
  entity.ageMs = finiteOr(entity.ageMs, 0);
  entity.expired = true;
  entity.expiredReason = 'invalid-motion';
  entity.collides = false;
  if (Array.isArray(entity.collisionShapes)) entity.collisionShapes = [];
  releaseUnusedSplitSlots(entity);
}

function rotateVelocity(entity, angle) {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const vx = entity.vx * cosine - entity.vy * sine;
  const vy = entity.vx * sine + entity.vy * cosine;
  entity.vx = vx;
  entity.vy = vy;
}

function createSplitChildren(parent) {
  const lifeMs = Math.max(800, parent.lifeMs);
  return Array.from({ length: parent.childCount }, (_, index) => {
    const angle = index * Math.PI * 2 / parent.childCount;
    const direction = directionFromAngle(angle);
    const child = {
      ...parent,
      attackEntityId: `${parent.attackEntityId}-child-${index}`,
      primitive: ATTACK_PRIMITIVE.AIMED,
      x: parent.x,
      y: parent.y,
      vx: direction.x * parent.childSpeed,
      vy: direction.y * parent.childSpeed,
      ageMs: 0,
      lifeMs,
      params: { ...parent.params, speed: parent.childSpeed },
      trail: [],
      collisionShapes: [],
      splitDone: true,
      expired: false,
      collides: true,
      removed: false
    };
    const relatedProjectiles = relatedProjectilesByHostileEntity.get(parent);
    if (relatedProjectiles) relatedProjectilesByHostileEntity.set(child, relatedProjectiles);
    delete child.expiredReason;
    delete child.reservedChildSlots;
    delete child.splitChildrenPending;
    return child;
  });
}

function updateHostileTrail(entity, start, startAgeMs, endAgeMs) {
  const firstSampleAge = Math.floor(startAgeMs / 80) * 80 + 80;
  if (firstSampleAge > endAgeMs) return;
  const sampleCount = Math.floor((endAgeMs - firstSampleAge) / 80) + 1;
  const firstKeptIndex = Math.max(0, sampleCount - 12);
  const samples = [];
  for (let index = firstKeptIndex; index < sampleCount; index += 1) {
    const sampleAge = firstSampleAge + index * 80;
    const progress = (sampleAge - startAgeMs) / Math.max(1, endAgeMs - startAgeMs);
    samples.push({
      x: start.x + (entity.x - start.x) * progress,
      y: start.y + (entity.y - start.y) * progress
    });
  }
  entity.trail = [...entity.trail, ...samples].slice(-12);
}

function updateChargeTrail(entity, startAgeMs, endAgeMs) {
  const cadenceMs = entity.trailEveryMs;
  if (cadenceMs === 0) return;
  const firstSampleAge = Math.floor(startAgeMs / cadenceMs) * cadenceMs + cadenceMs;
  if (firstSampleAge > endAgeMs) return;
  const sampleCount = Math.floor((endAgeMs - firstSampleAge) / cadenceMs) + 1;
  const firstKeptIndex = Math.max(0, sampleCount - 12);
  const samples = [];
  for (let index = firstKeptIndex; index < sampleCount; index += 1) {
    const sampleAge = firstSampleAge + index * cadenceMs;
    samples.push({
      x: entity.chargeOriginX + entity.width / 2 + entity.vx * sampleAge / 1000,
      y: entity.chargeOriginY + entity.height / 2 + entity.vy * sampleAge / 1000,
      tag: entity.trailTag
    });
  }
  entity.trail = [...entity.trail, ...samples].slice(-12);
}

function updateChargePathTrail(entity, startAgeMs, endAgeMs, segments, endpoint) {
  const cadenceMs = entity.trailEveryMs;
  if (cadenceMs === 0) return;
  const firstSampleAge = Math.floor(startAgeMs / cadenceMs) * cadenceMs + cadenceMs;
  if (firstSampleAge > endAgeMs) return;
  const sampleCount = Math.floor((endAgeMs - firstSampleAge) / cadenceMs) + 1;
  const firstKeptIndex = Math.max(0, sampleCount - 12);
  const samples = [];
  for (let index = firstKeptIndex; index < sampleCount; index += 1) {
    const sampleAge = firstSampleAge + index * cadenceMs;
    const sampleOffsetMs = sampleAge - startAgeMs;
    let elapsedMs = 0;
    let point = endpoint;
    for (const segment of segments) {
      if (sampleOffsetMs <= elapsedMs + segment.durationMs) {
        const ratio = segment.durationMs > 0
          ? clamp((sampleOffsetMs - elapsedMs) / segment.durationMs, 0, 1)
          : 1;
        point = {
          x: segment.start.x + (segment.end.x - segment.start.x) * ratio,
          y: segment.start.y + (segment.end.y - segment.start.y) * ratio
        };
        break;
      }
      elapsedMs += segment.durationMs;
    }
    samples.push({ x: point.x, y: point.y, tag: entity.trailTag });
  }
  entity.trail = [...entity.trail, ...samples].slice(-12);
}

function circleShape(x, y, radius) {
  return { type: 'circle', x, y, radius };
}

function rectShape(x, y, width, height) {
  return { type: 'rect', x, y, width, height };
}

function currentZoneRadius(entity) {
  const baseRadius = boundedFinite(entity.radius, 48, 1, 1000);
  const endRadius = boundedFinite(entity.params.endRadius, baseRadius, 0, 1000);
  if (entity.params.endRadius !== undefined) {
    const progress = clamp(entity.ageMs / Math.max(1, entity.activeMs), 0, 1);
    return baseRadius + (endRadius - baseRadius) * progress;
  }
  const radiusStep = boundedFinite(entity.params.radiusStep, 0, -1000, 1000);
  return clamp(baseRadius + Math.max(0, entity.pulseCount - 1) * radiusStep, 0, 1000);
}

function zoneCollisionShapes(entity) {
  const radius = currentZoneRadius(entity);
  const width = boundedFinite(entity.params.width, 12, 1, 200);
  const length = boundedFinite(entity.params.length, 800, 1, 2000);
  const angle = finiteOr(entity.params.angle, 0);
  if (entity.zoneShape === 'lane') {
    const vertical = Math.abs(entity.axisDirection?.y ?? 0) > Math.abs(entity.axisDirection?.x ?? 1);
    const center = vertical ? entity.centerX : entity.centerY;
    const start = clamp(center - radius, 0, vertical ? WORLD_WIDTH : WORLD_HEIGHT);
    const end = clamp(center + radius, 0, vertical ? WORLD_WIDTH : WORLD_HEIGHT);
    return end <= start ? [] : [vertical
      ? rectShape(start, 0, end - start, WORLD_HEIGHT)
      : rectShape(0, start, WORLD_WIDTH, end - start)];
  }
  if (entity.zoneShape === 'ordered_lanes') {
    const top = clamp(entity.centerY - radius, 0, WORLD_HEIGHT);
    const bottom = clamp(entity.centerY + radius, 0, WORLD_HEIGHT);
    return bottom > top ? [rectShape(0, top, WORLD_WIDTH, bottom - top)] : [];
  }
  if (entity.zoneShape === 'ring' || entity.zoneShape === 'shrinking_ring') {
    return [{
      type: 'ring',
      x: entity.centerX,
      y: entity.centerY,
      radius: radius + width / 2,
      innerRadius: Math.max(0, radius - width / 2),
    }];
  }
  if (entity.zoneShape === 'line') {
    const halfLength = length / 2;
    return [{
      type: 'line',
      x1: entity.centerX - Math.cos(angle) * halfLength,
      y1: entity.centerY - Math.sin(angle) * halfLength,
      x2: entity.centerX + Math.cos(angle) * halfLength,
      y2: entity.centerY + Math.sin(angle) * halfLength,
      width
    }];
  }
  if (entity.zoneShape === 'petals') {
    const petalCount = boundedInteger(
      entity.params.petals ?? entity.params.petalCount,
      6,
      1,
      MAX_COLLISION_SHAPES
    );
    const petalDistance = boundedFinite(entity.params.petalDistance, radius, 0, 1000);
    const petalRadius = boundedFinite(entity.params.petalRadius, Math.max(1, radius / 2), 1, 500);
    return Array.from({ length: petalCount }, (_, index) => {
      const petalAngle = angle + index * Math.PI * 2 / petalCount;
      return circleShape(
        entity.centerX + Math.cos(petalAngle) * petalDistance,
        entity.centerY + Math.sin(petalAngle) * petalDistance,
        petalRadius
      );
    });
  }
  if (entity.zoneShape === 'half_field') {
    // Edge targets select a hemisphere. Their offscreen point is not the
    // dividing line, and its player-derived x must not narrow the affected half.
    if (entity.params.targetRule === TARGET_RULE.EDGE_TOP || entity.params.targetRule === TARGET_RULE.EDGE_BOTTOM)
      return [rectShape(0, entity.params.targetRule === TARGET_RULE.EDGE_TOP ? 0 : WORLD_HEIGHT / 2,
        WORLD_WIDTH, WORLD_HEIGHT / 2)];
    const direction = ['left', 'right', 'up', 'down'].includes(entity.params.direction)
      ? entity.params.direction
      : 'left';
    if (direction === 'right') {
      const x = clamp(entity.centerX, 0, WORLD_WIDTH);
      return [rectShape(x, 0, WORLD_WIDTH - x, WORLD_HEIGHT)];
    }
    if (direction === 'up') {
      const y = clamp(entity.centerY, 0, WORLD_HEIGHT);
      return [rectShape(0, 0, WORLD_WIDTH, y)];
    }
    if (direction === 'down') {
      const y = clamp(entity.centerY, 0, WORLD_HEIGHT);
      return [rectShape(0, y, WORLD_WIDTH, WORLD_HEIGHT - y)];
    }
    const x = clamp(entity.centerX, 0, WORLD_WIDTH);
    return [rectShape(0, 0, x, WORLD_HEIGHT)];
  }
  if (entity.zoneShape === 'lane_complement') {
    const verticalGap = ['vertical', 'left', 'right'].includes(entity.params.direction);
    const fieldSpan = verticalGap ? WORLD_WIDTH : WORLD_HEIGHT;
    const gapSize = boundedFinite(entity.params.safeGap, 72, Number.EPSILON, fieldSpan);
    const defaultCenter = verticalGap ? entity.centerX : entity.centerY;
    const gapCenter = clamp(finiteOr(entity.params.gapCenter, defaultCenter), gapSize / 2, fieldSpan - gapSize / 2);
    const gapStart = gapCenter - gapSize / 2;
    const gapEnd = gapCenter + gapSize / 2;
    return verticalGap
      ? [
          rectShape(0, 0, gapStart, WORLD_HEIGHT),
          rectShape(gapEnd, 0, WORLD_WIDTH - gapEnd, WORLD_HEIGHT)
        ]
      : [
          rectShape(0, 0, WORLD_WIDTH, gapStart),
          rectShape(0, gapEnd, WORLD_WIDTH, WORLD_HEIGHT - gapEnd)
        ];
  }
  if (entity.zoneShape === 'sector_complement') {
    const safeRadians = clamp(
      entity.params.safeGap / Math.max(1, radius),
      0,
      Math.PI * 2
    );
    return [{
      type: 'sector-complement',
      x: entity.centerX,
      y: entity.centerY,
      radius,
      safeAngle: angle,
      safeRadians
    }];
  }
  return [circleShape(entity.centerX, entity.centerY, radius)];
}

function refreshZonePulse(entity) {
  entity.attackTelegraph = null;
  if (entity.ageMs < entity.pulseOffsetMs) {
    entity.pulseCount = 0;
    entity.nextPulseMs = entity.pulseOffsetMs;
    entity.collides = false;
    entity.collisionShapes = [];
    refreshZoneWarning(entity, entity.pulseOffsetMs, 1);
    return;
  }
  const elapsedPulseMs = entity.ageMs - entity.pulseOffsetMs;
  const pulseIndex = Math.floor(elapsedPulseMs / entity.pulseMs);
  const pulsePhaseMs = elapsedPulseMs - pulseIndex * entity.pulseMs;
  entity.pulseCount = Math.min(
    Math.ceil(entity.activeMs / entity.pulseMs) + MAX_COLLISION_SHAPES,
    pulseIndex + 1
  );
  const pulseStartMs = entity.pulseOffsetMs + pulseIndex * entity.pulseMs;
  entity.nextPulseMs = pulsePhaseMs === 0 ? pulseStartMs : pulseStartMs + entity.pulseMs;
  const damageExhausted = entity.damageExhausted === true || entity.remainingHits <= 0;
  const pulseActive = entity.pulseActiveMs > 0 && pulsePhaseMs < entity.pulseActiveMs;
  entity.collides = !damageExhausted && pulseActive && entity.ageMs < entity.activeMs;
  entity.collisionShapes = entity.collides ? zoneCollisionShapes(entity).slice(0, MAX_COLLISION_SHAPES) : [];
  if (!entity.collides) refreshZoneWarning(entity, pulseStartMs + entity.pulseMs, entity.pulseCount + 1);
}

function refreshZoneWarning(entity, nextAgeMs, pulseCount) {
  if (entity.expired || entity.removed || entity.fadeMs !== undefined || entity.damageExhausted
    || entity.remainingHits <= 0 || entity.pulseActiveMs <= 0 || nextAgeMs >= entity.activeMs
    || nextAgeMs - entity.ageMs >= entity.lifeMs) return;
  const startAgeMs = Math.max(0, nextAgeMs - entity.pulseMs);
  entity.attackTelegraph = { kind: 'area', counterKind: entity.counterKind,
    ...warningIdentity(entity, entity.actionIndex),
    ageMs: Math.max(0, entity.ageMs - startAgeMs), chargeMs: nextAgeMs - startAgeMs, width: 2,
    shapes: zoneCollisionShapes({ ...entity, ageMs: nextAgeMs, pulseCount }).slice(0, MAX_COLLISION_SHAPES) };
}

function refreshSpatialCollisionShapes(entity) {
  if (!Array.isArray(entity.collisionShapes)) entity.collisionShapes = [];
  if (entity.primitive === ATTACK_PRIMITIVE.BEAM) {
    entity.collisionShapes = [{
      type: 'line',
      x1: entity.lineX1,
      y1: entity.lineY1,
      x2: entity.lineX2,
      y2: entity.lineY2,
      width: entity.beamWidth
    }];
  } else if (entity.primitive === ATTACK_PRIMITIVE.ZONE) {
    refreshZonePulse(entity);
  } else if (entity.primitive === ATTACK_PRIMITIVE.CHARGE) {
    entity.collisionShapes = [rectShape(entity.x, entity.y, entity.width, entity.height)];
  } else if (entity.primitive === ATTACK_PRIMITIVE.ATTACHMENT) {
    entity.collisionShapes = [circleShape(entity.centerX, entity.centerY, entity.radius)];
  } else if (entity.primitive === ATTACK_PRIMITIVE.WALL) {
    entity.collisionShapes = wallCollisionShapes(entity);
  }
  entity.collisionShapes = entity.collisionShapes.slice(0, MAX_COLLISION_SHAPES);
}

function hasFiniteSpatialState(entity) {
  if (!isRecord(entity.params)) return false;
  let fields = [];
  if (entity.primitive === ATTACK_PRIMITIVE.BEAM) {
    fields = ['lineX1', 'lineY1', 'lineX2', 'lineY2', 'beamWidth'];
  } else if (entity.primitive === ATTACK_PRIMITIVE.ZONE) {
    fields = [
      'centerX', 'centerY', 'radius', 'activeMs', 'pulseMs', 'pulseActiveMs',
      'pulseOffsetMs', 'nextPulseMs', 'pulseCount'
    ];
  } else if (entity.primitive === ATTACK_PRIMITIVE.CHARGE) {
    fields = ['width', 'height', 'trailEveryMs', 'chargeOriginX', 'chargeOriginY'];
  } else if (entity.primitive === ATTACK_PRIMITIVE.ATTACHMENT) {
    fields = ['centerX', 'centerY', 'radius', 'remainingHealth', 'armMs'];
  } else if (entity.primitive === ATTACK_PRIMITIVE.WALL) {
    fields = ['speed', 'thickness', 'gapSize', 'gapCenter', 'width', 'height'];
  }
  if (!fields.every((field) => Number.isFinite(entity[field]))) return false;
  if (entity.primitive === ATTACK_PRIMITIVE.BEAM) return entity.beamWidth > 0;
  if (entity.primitive === ATTACK_PRIMITIVE.ZONE) {
    try {
      validateSpatialAuthorParams(entity.primitive, entity.params);
    } catch {
      return false;
    }
    return entity.radius > 0
      && entity.activeMs > 0
      && entity.pulseMs > 0
      && entity.pulseActiveMs >= 0
      && entity.pulseOffsetMs >= 0
      && entity.pulseCount >= 0;
  }
  if (entity.primitive === ATTACK_PRIMITIVE.CHARGE) {
    return entity.width > 0
      && entity.height > 0
      && entity.trailEveryMs >= 0
      && Array.isArray(entity.trail);
  }
  if (entity.primitive === ATTACK_PRIMITIVE.ATTACHMENT) {
    return entity.radius > 0 && entity.armMs >= 0;
  }
  if (entity.primitive === ATTACK_PRIMITIVE.WALL) {
    const fieldSpan = entity.direction === 'left' || entity.direction === 'right'
      ? WORLD_HEIGHT
      : WORLD_WIDTH;
    return ['left', 'right', 'up', 'down'].includes(entity.direction)
      && entity.speed >= 0
      && entity.thickness > 0
      && entity.gapSize >= 64
      && entity.gapSize <= fieldSpan
      && entity.gapCenter >= entity.gapSize / 2
      && entity.gapCenter <= fieldSpan - entity.gapSize / 2
      && entity.width > 0
      && entity.height > 0;
  }
  return true;
}

function findRuntimeSource(sourceId, targets, runtime) {
  if (typeof sourceId !== 'string') return null;
  for (const candidate of targets) {
    if (readEntityId(candidate) === sourceId) return candidate;
  }
  if (Array.isArray(runtime.sources)) {
    for (const candidate of runtime.sources) {
      if (readEntityId(candidate) === sourceId) return candidate;
    }
  }
  return readEntityId(runtime.source) === sourceId ? runtime.source : null;
}

function hasValidCollisionShapes(shapes) {
  return Array.isArray(shapes) && shapes.length <= MAX_COLLISION_SHAPES && shapes.every((shape) => {
    if (!isRecord(shape)) return false;
    for (const value of Object.values(shape)) {
      if (typeof value === 'number' && !Number.isFinite(value)) return false;
    }
    if (shape.type === 'rect') return shape.width >= 0 && shape.height >= 0;
    if (shape.type === 'line') return shape.width > 0;
    if (shape.type === 'circle') return shape.radius >= 0;
    if (shape.type === 'ring') {
      return shape.innerRadius >= 0 && shape.radius >= shape.innerRadius;
    }
    if (shape.type === 'sector-complement') {
      return shape.radius >= 0 && Number.isFinite(shape.safeAngle) && shape.safeRadians >= 0;
    }
    return false;
  });
}

function readChargeSourceGeometry(source) {
  if (!isRecord(source)) return null;
  let descriptors;
  try {
    descriptors = Object.fromEntries(
      ['x', 'y', 'w', 'width', 'h', 'height'].map((name) => (
        [name, Object.getOwnPropertyDescriptor(source, name)]
      ))
    );
  } catch {
    return null;
  }
  for (const descriptor of Object.values(descriptors)) {
    if (descriptor && !Object.hasOwn(descriptor, 'value')) return null;
  }
  const sourceWidth = descriptors.w?.value ?? descriptors.width?.value;
  const sourceHeight = descriptors.h?.value ?? descriptors.height?.value;
  const dimensionValues = [
    descriptors.w?.value,
    descriptors.width?.value,
    descriptors.h?.value,
    descriptors.height?.value
  ].filter((value) => value !== undefined);
  if (!descriptors.x
    || !descriptors.y
    || !descriptors.x.writable
    || !descriptors.y.writable
    || ![descriptors.x.value, descriptors.y.value, sourceWidth, sourceHeight].every(Number.isFinite)
    || sourceWidth <= 0
    || sourceHeight <= 0
    || dimensionValues.some((value) => !Number.isFinite(value) || value <= 0)) {
    return null;
  }
  return { sourceWidth, sourceHeight, xDescriptor: descriptors.x, yDescriptor: descriptors.y };
}

function writeChargeSourcePosition(source, geometry, nextX, nextY) {
  let wroteX = false;
  try {
    wroteX = Reflect.defineProperty(source, 'x', { ...geometry.xDescriptor, value: nextX });
    if (!wroteX) return false;
    if (Reflect.defineProperty(source, 'y', { ...geometry.yDescriptor, value: nextY })) return true;
  } catch {
    // Restore below after either property trap fails.
  }
  if (wroteX) {
    try {
      Reflect.defineProperty(source, 'x', geometry.xDescriptor);
    } catch {
      return false;
    }
  }
  return false;
}

function syncChargeSource(entity, targets, runtime) {
  if (!entity.movesSource) return true;
  const source = findRuntimeSource(entity.sourceId, targets, runtime);
  if (!source) return true;
  const geometry = readChargeSourceGeometry(source);
  if (!geometry) return false;
  const { sourceWidth, sourceHeight } = geometry;
  const nextX = entity.x + entity.width / 2 - sourceWidth / 2;
  const nextY = entity.y + entity.height / 2 - sourceHeight / 2;
  if (!Number.isFinite(nextX) || !Number.isFinite(nextY)) return false;
  return writeChargeSourcePosition(source, geometry, nextX, nextY);
}

function advanceAttachedWall(entity, durationMs, targets, runtime) {
  let push = pushedWallMotion.get(entity);
  if (!push && Array.isArray(runtime.projectiles)) {
    const charge = runtime.projectiles.find(candidate => boundWallByCharge.get(candidate)?.wall === entity
      && !candidate.removed && !candidate.expired && candidate.fadeMs === undefined && candidate.lifeMs > 0);
    if (charge) {
      push = { charge, x: entity.x, y: entity.y, ageMs: entity.ageMs,
        durationMs: charge.lifeMs, speed: Math.hypot(charge.vx, charge.vy) };
      pushedWallMotion.set(entity, push);
    }
  }
  if (push && (!Array.isArray(runtime.projectiles) || !runtime.projectiles.includes(push.charge)
    || push.charge.removed || push.charge.expired || push.charge.fadeMs !== undefined || push.charge.lifeMs <= 0)) {
    push.durationMs = Math.min(push.durationMs, Math.max(0, entity.ageMs - push.ageMs));
  }
  advanceClock(entity, durationMs);
  if (push) {
    const elapsedMs = entity.ageMs - push.ageMs;
    const travel = Math.min(elapsedMs, push.durationMs) * push.speed / 1000
      + Math.max(0, elapsedMs - push.durationMs) * entity.speed / 1000;
    const direction = wallMotion(entity.direction, 1);
    entity.x = push.x + direction.vx * travel;
    entity.y = push.y + direction.vy * travel;
    return;
  }
  const source = findRuntimeSource(entity.sourceId, targets, runtime);
  if (!source) return;
  positionAttachedWall(entity, getCenter(source));
}

function findSourceById(sources, id) {
  if (typeof id !== 'string' || !Array.isArray(sources)) return null;
  try {
    for (const source of sources) {
      if (readEntityId(source) === id) return source;
    }
  } catch {
    return null;
  }
  return null;
}

function findBoundOrIdSource(entity, sources, id) {
  const binding = boundTargetByHostileEntity.get(entity);
  if (binding) {
    if (binding.lost) return null;
    if (!isLiveHostCandidate(binding.target, null, sources)) {
      binding.lost = true;
      return null;
    }
    return binding.target;
  }
  const legacyHost = findSourceById(sources, id);
  return isLiveHostCandidate(legacyHost, null, sources) ? legacyHost : null;
}

function followHost(entity, host) {
  const point = finiteCenter(host, finiteCenter(entity));
  entity.x = point.x - entity.width / 2;
  entity.y = point.y - entity.height / 2;
  entity.centerX = point.x;
  entity.centerY = point.y;
}

function applyBoundedCadence(sources, sequence, ageMs) {
  let values = [1];
  try {
    if (Array.isArray(sequence) && sequence.length > 0 && sequence.length <= 32) values = sequence;
  } catch {
    values = [1];
  }
  const sequenceIndex = Math.floor(Math.max(0, finiteOr(ageMs, 0)) / 550) % values.length;
  let authoredScale = 1;
  try {
    authoredScale = Number.isFinite(values[sequenceIndex]) ? values[sequenceIndex] : 1;
  } catch {
    authoredScale = 1;
  }
  const scale = clamp(authoredScale, 0.72, 1);
  if (!isArraySafely(sources)) return;
  try {
    for (const source of sources) {
      if (!source || !Number.isFinite(source.health) || source.health <= 0) continue;
      const current = Number.isFinite(source.attackCadenceScale) ? source.attackCadenceScale : 1;
      source.attackCadenceScale = Math.min(current, scale);
      source.attackCadenceMs = 150;
    }
  } catch {
    // A malformed source collection disables this support pulse only.
  }
}

function rememberBroadcastCadenceSources(entity, sources) {
  let affectedSources = cadenceSourcesByBroadcast.get(entity);
  if (!(affectedSources instanceof Set)) {
    affectedSources = new Set();
    cadenceSourcesByBroadcast.set(entity, affectedSources);
  }
  if (!Array.isArray(sources)) return;
  try {
    for (const source of sources) {
      if (source !== null && (typeof source === 'object' || typeof source === 'function')) {
        affectedSources.add(source);
      }
    }
  } catch {
    // A hostile source view cannot make broadcast cleanup unsafe.
  }
}

function clearBroadcastCadence(entity, projectiles) {
  const affectedSources = cadenceSourcesByBroadcast.get(entity);
  if (!(affectedSources instanceof Set)) return;
  cadenceSourcesByBroadcast.delete(entity);
  for (const source of affectedSources) {
    try {
      source.attackCadenceScale = 1;
      source.attackCadenceMs = 0;
    } catch {
      // Frozen or hostile sources fail closed without escaping the removal hook.
    }
  }
  if (!isArraySafely(projectiles)) return;
  try {
    for (const candidate of projectiles) {
      try {
        if (candidate === entity
          || candidate?.attachmentKind !== 'broadcast'
          || candidate.removed
          || candidate.expired
          || candidate.lifeMs <= 0
          || candidate.remainingHealth <= 0) continue;
        const candidateSources = cadenceSourcesByBroadcast.get(candidate);
        if (!(candidateSources instanceof Set)) continue;
        for (const source of affectedSources) {
          if (candidateSources.has(source)) {
            applyBoundedCadence([source], candidate.params?.cadenceSequence, candidate.ageMs);
          }
        }
      } catch {
        // One hostile candidate cannot prevent the remaining cadence cleanup.
      }
    }
  } catch {
    // A hostile projectile view leaves affected sources at the safe baseline.
  }
}

function updateTetherEndpointsAndHeal(entity, host, deltaMs) {
  const point = finiteCenter(host, finitePoint(entity.targetSnapshot));
  if (entity.primitive === ATTACK_PRIMITIVE.BEAM) {
    entity.lineX2 = point.x;
    entity.lineY2 = point.y;
    entity.targetSnapshot = { ...point };
  } else {
    followHost(entity, host);
  }
  const pulseMs = boundedFinite(entity.params.healPulseMs, 500, 1, 10000);
  entity.healCooldownMs = finiteOr(entity.healCooldownMs, pulseMs) - deltaMs;
  if (entity.healCooldownMs <= 0) {
    const sourceDamage = boundedFinite(entity.sourceDamage, 0, 0, 1000000);
    const maxHealth = Number.isFinite(host.maxHealth) ? host.maxHealth : host.health;
    if (Number.isFinite(host.health) && Number.isFinite(maxHealth)) {
      host.health = Math.min(maxHealth, host.health + sourceDamage * 0.15);
    }
    entity.healCooldownMs += pulseMs;
  }
  if (Number.isFinite(entity.params.speedBuff) && entity.params.speedBuff > 0) {
    const speedBuff = clamp(entity.params.speedBuff, 0, 0.2);
    host.hostileSpeedBuff = Math.max(
      Number.isFinite(host.hostileSpeedBuff) ? host.hostileSpeedBuff : 0,
      speedBuff
    );
    host.hostileSpeedBuffMs = 150;
  }
}

function updateAttachmentEffect(entity, frame) {
  const host = findBoundOrIdSource(entity, frame.sources, entity.hostId);
  entity.armMs = Math.max(0, entity.armMs - frame.deltaMs);
  if (entity.attachmentKind === 'spore') {
    entity.collides = false;
    if (host) followHost(entity, host);
    else entity.hostLost = true;
  } else if (entity.attachmentKind === 'pod' || entity.attachmentKind === 'mine') {
    entity.armed = entity.armMs === 0;
    entity.collides = entity.armed && entity.damage > 0;
  } else if (entity.attachmentKind === 'tether') {
    entity.collides = false;
    if (!host) entity.expired = true;
    else followHost(entity, host);
  } else if (entity.attachmentKind === 'shield') {
    entity.shieldActive = entity.remainingHealth > 0;
    entity.collides = false;
  } else if (entity.attachmentKind === 'broadcast') {
    entity.collides = false;
    rememberBroadcastCadenceSources(entity, frame.sources);
    applyBoundedCadence(frame.sources, entity.params.cadenceSequence, entity.ageMs);
  } else if (entity.attachmentKind === 'anchor') {
    entity.anchored = true;
    entity.collides = entity.damage > 0;
  } else {
    entity.expired = true;
    entity.expiredReason = 'invalid-attachment-kind';
    entity.collides = false;
  }
}

function rotatePointAround(point, origin, angle) {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  return {
    x: origin.x + dx * cosine - dy * sine,
    y: origin.y + dx * sine + dy * cosine
  };
}

function updateAuthoredSpatialEffects(entity, frame) {
  if (entity.primitive === ATTACK_PRIMITIVE.ATTACHMENT) updateAttachmentEffect(entity, frame);
  if (entity.primitive === ATTACK_PRIMITIVE.BEAM && Number.isFinite(entity.params.angularVelocity)) {
    const endpoint = rotatePointAround(
      { x: entity.lineX2, y: entity.lineY2 },
      { x: entity.lineX1, y: entity.lineY1 },
      entity.params.angularVelocity * frame.deltaMs / 1000
    );
    entity.lineX2 = endpoint.x;
    entity.lineY2 = endpoint.y;
  }
  if (entity.primitive === ATTACK_PRIMITIVE.BEAM && entity.params.healPulseMs && entity.targetEntityId) {
    const host = findBoundOrIdSource(entity, frame.sources, entity.targetEntityId);
    if (host) updateTetherEndpointsAndHeal(entity, host, frame.deltaMs);
  }
  if (entity.primitive === ATTACK_PRIMITIVE.ZONE
    && entity.params.accelerateOnPlayerAttack
    && (frame.timeState.playerAttackCount ?? 0) > 0) {
    entity.lifeMs = Math.max(0, entity.lifeMs - frame.deltaMs * 0.5);
  }
  if (entity.primitive === ATTACK_PRIMITIVE.CHARGE && entity.params.followWall) {
    const binding = boundWallByCharge.get(entity);
    const wall = binding?.wall;
    if (!wall || !frame.projectiles.includes(wall) || wall.removed || wall.expired
      || wall.fadeMs !== undefined || wall.lifeMs <= 0) {
      entity.expired = true;
      entity.expiredReason = 'required-wall-missing';
      entity.collides = false;
      entity.collisionShapes = [];
      return;
    }
    const point = wallFollowingPoint(wall, entity.width);
    // Walls update first and can outlive the body within the same frame. Sample
    // the body at its own final time, before the wall's remaining normal travel.
    if (entity.lifeMs <= 0) {
      const remainingSeconds = Math.max(0, wall.ageMs - binding.wallAgeAtSpawn - entity.ageMs) / 1000;
      const velocity = wallMotion(wall.direction, wall.speed);
      point.x -= velocity.vx * remainingSeconds;
      point.y -= velocity.vy * remainingSeconds;
    }
    entity.x = point.x - entity.width / 2;
    entity.y = point.y - entity.height / 2;
  }
}

function activeZoneForceMs(entity, startAgeMs, endAgeMs) {
  const activeMs = boundedFinite(entity.activeMs, 1, 1, 10000);
  return Math.max(0,
    clamp(endAgeMs, 0, activeMs) - clamp(startAgeMs, 0, activeMs));
}

function applyBoundedPlayerDisplacement(player, dx, dy) {
  if (dx === 0 && dy === 0) return;
  const rect = readCollisionRect(player);
  if (!rect) return;
  // Forces run after input movement. Bound each displacement here so later
  // collisions, rendering and the next idle frame never see an outside player.
  if (dx !== 0) player.x = clamp(rect.x + dx, 0, Math.max(0, WORLD_WIDTH - rect.width));
  if (dy !== 0) player.y = clamp(rect.y + dy, 0, Math.max(0, WORLD_HEIGHT - rect.height));
}

function applyAuthoredPlayerForces(entity, frame) {
  if (entity.primitive !== ATTACK_PRIMITIVE.ZONE
    || entity.damageExhausted === true
    || entity.remainingHits <= 0) return;
  const collisionShapes = zoneCollisionShapes(entity).slice(0, MAX_COLLISION_SHAPES);
  if (!hostileAttackIntersectsRect({ ...entity, collisionShapes }, frame.player)) return;
  const forceMs = activeZoneForceMs(
    entity,
    frame.startAgeMs,
    frame.startAgeMs + frame.deltaMs
  );
  if (forceMs <= 0) return;
  const forceY = clamp(finiteOr(entity.params.pullY, 0), -90, 90);
  applyBoundedPlayerDisplacement(frame.player, 0, forceY * forceMs / 1000);
  const authoredPull = finiteOr(entity.params.pullOppositeCharge, 0);
  if (authoredPull <= 0) return;
  if (entity.zoneShape === 'lane' && entity.axisDirection) {
    const { x, y } = entity.axisDirection;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const direction = normalize({ x: -x, y: -y });
    const magnitude = clamp(authoredPull, 0, 90);
    applyBoundedPlayerDisplacement(frame.player,
      direction.x * magnitude * forceMs / 1000, direction.y * magnitude * forceMs / 1000);
    return;
  }
  let charge = null;
  try {
    charge = frame.projectiles.find((candidate) => (
      candidate?.hostileAttack
      && candidate.castId === entity.castId
      && candidate.primitive === ATTACK_PRIMITIVE.CHARGE
      && !candidate.removed
      && !candidate.expired
    ));
  } catch {
    return;
  }
  const chargeVx = charge?.vx ?? 0;
  const chargeVy = charge?.vy ?? 0;
  if (!Number.isFinite(chargeVx) || !Number.isFinite(chargeVy)) return;
  const direction = normalize({ x: -chargeVx, y: -chargeVy });
  if (!Number.isFinite(direction.x) || !Number.isFinite(direction.y)) return;
  const magnitude = clamp(authoredPull, 0, 90);
  applyBoundedPlayerDisplacement(frame.player,
    direction.x * magnitude * forceMs / 1000, direction.y * magnitude * forceMs / 1000);
}

function updateSpatialEntity(entity, durationMs, player, targets = [], runtime = {}) {
  if (!hasFiniteSpatialState(entity)) return false;
  if (entity.primitive === ATTACK_PRIMITIVE.ATTACHMENT && entity.remainingHealth <= 0) {
    if (entity.attachmentKind === 'broadcast') clearBroadcastCadence(entity, runtime.projectiles);
    if (entity.attachmentKind === 'shield') entity.shieldActive = false;
    entity.expired = true;
    entity.expiredReason = 'attachment-destroyed';
    entity.collides = false;
    entity.collisionShapes = [];
    return true;
  }

  const startAgeMs = entity.ageMs;
  const startCenter = getCenter(entity);
  const followsWall = entity.primitive === ATTACK_PRIMITIVE.CHARGE && entity.params.followWall;
  const advancedPath = !followsWall && advanceBoundedPath(entity, durationMs);
  if (entity.expired) return true;
  if (followsWall) {
    advanceClock(entity, durationMs);
  } else if (advancedPath && entity.primitive === ATTACK_PRIMITIVE.CHARGE) {
    if (!syncChargeSource(entity, targets, runtime)) return false;
  } else if (!advancedPath && entity.primitive === ATTACK_PRIMITIVE.CHARGE) {
    if (entity.pathCompleted === true && Array.isArray(entity.path)) {
      advanceStraight(entity, durationMs);
      const endCenter = getCenter(entity);
      updateChargePathTrail(entity, startAgeMs, entity.ageMs, [{
        start: startCenter,
        end: endCenter,
        durationMs
      }], endCenter);
    } else {
      advanceClock(entity, durationMs);
      entity.x = entity.chargeOriginX + entity.vx * entity.ageMs / 1000;
      entity.y = entity.chargeOriginY + entity.vy * entity.ageMs / 1000;
      updateChargeTrail(entity, startAgeMs, entity.ageMs);
    }
    if (!syncChargeSource(entity, targets, runtime)) return false;
  } else if (!advancedPath && entity.primitive === ATTACK_PRIMITIVE.WALL) {
    if (entity.attachedToSource) advanceAttachedWall(entity, durationMs, targets, runtime);
    else advanceStraight(entity, durationMs);
  } else if (!advancedPath) {
    advanceClock(entity, durationMs);
  }

  const frame = {
    sources: isArraySafely(runtime.sources) ? runtime.sources : targets,
    projectiles: isArraySafely(runtime.projectiles) ? runtime.projectiles : [],
    player,
    startAgeMs,
    deltaMs: durationMs,
    timeState: isRecord(runtime.timeState) ? runtime.timeState : {}
  };
  updateAuthoredSpatialEffects(entity, frame);
  if (entity.expired) return true;
  if (followsWall) {
    const endCenter = getCenter(entity);
    updateChargePathTrail(entity, startAgeMs, entity.ageMs, [{ start: startCenter, end: endCenter, durationMs }], endCenter);
    if (!syncChargeSource(entity, targets, runtime)) return false;
  }
  applyOneWorldBounce(entity);
  if (entity.expired) return true;
  refreshSpatialCollisionShapes(entity);
  applyAuthoredPlayerForces(entity, frame);
  return isFiniteHostileEntity(entity)
    && hasFiniteSpatialState(entity)
    && hasValidCollisionShapes(entity.collisionShapes);
}

function advanceClock(entity, durationMs) {
  entity.ageMs += durationMs;
  entity.lifeMs = Math.max(0, entity.lifeMs - durationMs);
}

function advanceStraight(entity, durationMs) {
  const seconds = durationMs / 1000;
  entity.x += entity.vx * seconds;
  entity.y += entity.vy * seconds;
  advanceClock(entity, durationMs);
}

function advanceRotating(entity, durationMs, angularVelocity) {
  const seconds = durationMs / 1000;
  if (Math.abs(angularVelocity) < 1e-12) {
    advanceStraight(entity, durationMs);
    return;
  }
  const angle = angularVelocity * seconds;
  const sine = Math.sin(angle);
  const cosine = Math.cos(angle);
  const { vx, vy } = entity;
  entity.x += (vx * sine + vy * (cosine - 1)) / angularVelocity;
  entity.y += (vx * (1 - cosine) + vy * sine) / angularVelocity;
  rotateVelocity(entity, angle);
  advanceClock(entity, durationMs);
}

function advanceCurve(entity, durationMs) {
  advanceRotating(entity, durationMs, entity.angularVelocity);
}

function redirectReturnEntity(entity) {
  const direction = normalize({
    x: entity.sourceSnapshot.x - (entity.x + entity.width / 2),
    y: entity.sourceSnapshot.y - (entity.y + entity.height / 2)
  });
  entity.vx = direction.x * entity.returnSpeed;
  entity.vy = direction.y * entity.returnSpeed;
  entity.motionPhase = 'return';
}

function advanceReturn(entity, durationMs) {
  let remainingMs = durationMs;
  if (entity.motionPhase !== 'return') {
    const untilReturnMs = Math.max(0, entity.returnAfterMs - entity.ageMs);
    const outboundMs = Math.min(remainingMs, untilReturnMs);
    advanceStraight(entity, outboundMs);
    remainingMs -= outboundMs;
    if (outboundMs === untilReturnMs) redirectReturnEntity(entity);
  }
  if (remainingMs > 0) advanceStraight(entity, remainingMs);
}

function getHomingAngularVelocity(entity, durationMs, player) {
  const center = getCenter(entity);
  const playerCenter = getCenter(player ?? { x: center.x, y: center.y });
  const currentAngle = Math.atan2(entity.vy, entity.vx);
  const desiredAngle = Math.atan2(playerCenter.y - center.y, playerCenter.x - center.x);
  const difference = Math.atan2(Math.sin(desiredAngle - currentAngle), Math.cos(desiredAngle - currentAngle));
  const turn = clamp(difference, -entity.turnRate * durationMs / 1000, entity.turnRate * durationMs / 1000);
  return turn / (durationMs / 1000);
}

function advanceHoming(entity, durationMs, player) {
  const activeMs = Math.min(durationMs, entity.homingMs);
  let remainingActiveMs = activeMs;
  while (remainingActiveMs > 0) {
    if (
      !Number.isFinite(entity.homingStepRemainingMs)
      || entity.homingStepRemainingMs <= 0
      || !Number.isFinite(entity.homingStepAngularVelocity)
    ) {
      entity.homingStepRemainingMs = Math.min(10, entity.homingMs);
      entity.homingStepAngularVelocity = getHomingAngularVelocity(
        entity,
        entity.homingStepRemainingMs,
        player
      );
    }
    const stepMs = Math.min(remainingActiveMs, entity.homingStepRemainingMs, entity.homingMs);
    advanceRotating(entity, stepMs, entity.homingStepAngularVelocity);
    remainingActiveMs = Math.max(0, remainingActiveMs - stepMs);
    entity.homingMs = Math.max(0, entity.homingMs - stepMs);
    entity.homingStepRemainingMs = Math.max(0, entity.homingStepRemainingMs - stepMs);
    if (entity.homingStepRemainingMs === 0) entity.homingStepAngularVelocity = 0;
  }
  if (entity.homingMs === 0) {
    entity.homingStepRemainingMs = 0;
    entity.homingStepAngularVelocity = 0;
  }
  const remainingMs = durationMs - activeMs;
  if (remainingMs > 0) advanceStraight(entity, remainingMs);
}

function advanceBoundedPath(entity, durationMs) {
  try {
    if (entity.path === undefined || (Array.isArray(entity.path) && entity.path.length === 0)) return false;
    if (!Array.isArray(entity.path)
      || entity.path.length > 8
      || !Number.isInteger(entity.segmentIndex)
      || entity.segmentIndex < 0) {
      expireInvalidMotion(entity);
      return true;
    }
    if (entity.pathCompleted === true || entity.segmentIndex >= entity.path.length) {
      entity.pathCompleted = true;
      return false;
    }
    const startAgeMs = entity.ageMs;
    const speed = Math.max(1, Math.hypot(entity.vx, entity.vy));
    let remainingMs = durationMs;
    let center = getCenter(entity);
    const segments = [];
    while (remainingMs > 0 && entity.segmentIndex < entity.path.length) {
      const target = entity.path[entity.segmentIndex];
      if (!Object.hasOwn(entity.path, entity.segmentIndex) || !isFinitePoint(target)) {
        expireInvalidMotion(entity);
        return true;
      }
      const dx = target.x - center.x;
      const dy = target.y - center.y;
      const distance = Math.hypot(dx, dy);
      if (distance === 0) {
        entity.segmentIndex += 1;
        continue;
      }
      const segmentStart = { ...center };
      const segmentDurationMs = distance / speed * 1000;
      const travelMs = Math.min(remainingMs, segmentDurationMs);
      if (travelMs === segmentDurationMs) {
        center = { x: target.x, y: target.y };
        entity.segmentIndex += 1;
      } else {
        const ratio = travelMs / segmentDurationMs;
        center.x += dx * ratio;
        center.y += dy * ratio;
      }
      segments.push({ start: segmentStart, end: { ...center }, durationMs: travelMs });
      remainingMs = Math.max(0, remainingMs - travelMs);
    }
    if (entity.segmentIndex >= entity.path.length) {
      entity.pathCompleted = true;
      if (remainingMs > 0) {
        const segmentStart = { ...center };
        center = {
          x: center.x + entity.vx * remainingMs / 1000,
          y: center.y + entity.vy * remainingMs / 1000
        };
        segments.push({ start: segmentStart, end: { ...center }, durationMs: remainingMs });
        remainingMs = 0;
      }
    }
    entity.x = center.x - entity.width / 2;
    entity.y = center.y - entity.height / 2;
    advanceClock(entity, durationMs);
    if (entity.primitive === ATTACK_PRIMITIVE.CHARGE) {
      updateChargePathTrail(entity, startAgeMs, entity.ageMs, segments, center);
    }
    return true;
  } catch {
    expireInvalidMotion(entity);
    return true;
  }
}

function applyOneWorldBounce(entity) {
  try {
    if (entity.params?.bounceAtWorldEdge !== true || entity.bounced) return;
    let bounced = false;
    if (entity.x <= 0 || entity.x + entity.width >= WORLD_WIDTH) {
      entity.vx *= -1;
      entity.x = clamp(entity.x, 0, WORLD_WIDTH - entity.width);
      bounced = true;
    }
    if (entity.y <= 0 || entity.y + entity.height >= WORLD_HEIGHT) {
      entity.vy *= -1;
      entity.y = clamp(entity.y, 0, WORLD_HEIGHT - entity.height);
      bounced = true;
    }
    if (bounced) entity.bounced = true;
  } catch {
    expireInvalidMotion(entity);
  }
}

function advancePrimitive(entity, durationMs, player) {
  const advancedPath = advanceBoundedPath(entity, durationMs);
  if (!advancedPath && entity.primitive === ATTACK_PRIMITIVE.RETURN) {
    advanceReturn(entity, durationMs);
  } else if (!advancedPath && durationMs > 0) {
    if (entity.primitive === ATTACK_PRIMITIVE.CURVE) {
      advanceCurve(entity, durationMs);
    } else if (entity.primitive === ATTACK_PRIMITIVE.HOMING) {
      advanceHoming(entity, durationMs, player);
    } else {
      advanceStraight(entity, durationMs);
    }
  }
  if (!entity.expired) applyOneWorldBounce(entity);
}

function finishLife(entity) {
  entity.expired = true;
  entity.expiredReason = 'life-ended';
  entity.collides = false;
  entity.attackTelegraph = null;
  if (SPATIAL_PRIMITIVES.has(entity.primitive)) entity.collisionShapes = [];
  releaseUnusedSplitSlots(entity);
}

export function updateHostileAttackEntity(entity, deltaMs, player, targets = [], runtime = {}) {
  if (!Array.isArray(targets)) {
    runtime = targets ?? {};
    targets = Array.isArray(runtime.targets) ? runtime.targets : [];
  }
  if (!isRecord(runtime)) runtime = {};
  const elapsedMs = normalizeDeltaMs(deltaMs);
  if (entity.fadeMs !== undefined) {
    if (!Number.isFinite(entity.fadeMs)) {
      expireInvalidMotion(entity);
      return [];
    }
    entity.collides = false;
    entity.fadeMs = Math.max(0, entity.fadeMs - elapsedMs);
    if (entity.fadeMs === 0) {
      entity.expired = true;
      entity.expiredReason ??= 'boss-phase-transition';
    }
    return [];
  }
  if (entity.expired) {
    if (entity.expiredReason !== 'split') releaseUnusedSplitSlots(entity);
    return [];
  }
  if (!isFiniteHostileEntity(entity)) {
    expireInvalidMotion(entity);
    return [];
  }
  if (!hasLiveRequiredTag(entity, runtime)) {
    expireMissingRequiredTag(entity, runtime.projectiles);
    return [];
  }

  const start = { x: entity.x, y: entity.y };
  const startAgeMs = entity.ageMs;
  const startingLifeMs = entity.lifeMs;
  if (startingLifeMs <= 0) {
    finishLife(entity);
    return [];
  }

  if (SPATIAL_PRIMITIVES.has(entity.primitive)) {
    const advanceMs = Math.min(elapsedMs, startingLifeMs);
    if (!updateSpatialEntity(entity, advanceMs, player, targets, runtime)) {
      entity.x = start.x;
      entity.y = start.y;
      expireInvalidMotion(entity);
      return [];
    }
    if (entity.expired) return [];
    if (advanceMs === startingLifeMs) finishLife(entity);
    return [];
  }

  if (entity.primitive === ATTACK_PRIMITIVE.SPLIT && !entity.splitDone) {
    const untilSplitMs = Math.max(0, entity.splitAfterMs - entity.ageMs);
    if (startingLifeMs <= untilSplitMs || elapsedMs < untilSplitMs) {
      const advanceMs = Math.min(elapsedMs, startingLifeMs);
      advancePrimitive(entity, advanceMs, player);
      if (advanceMs === startingLifeMs) finishLife(entity);
      if (isFiniteHostileEntity(entity)) updateHostileTrail(entity, start, startAgeMs, entity.ageMs);
      else expireInvalidMotion(entity);
      return [];
    }

    advancePrimitive(entity, untilSplitMs, player);
    entity.splitDone = true;
    entity.reservedChildSlots = 0;
    entity.splitChildrenPending = entity.childCount;
    entity.expired = true;
    entity.expiredReason = 'split';
    entity.collides = false;
    const children = createSplitChildren(entity);
    const remainingMs = elapsedMs - untilSplitMs;
    if (remainingMs > 0) {
      for (const child of children) updateHostileAttackEntity(child, remainingMs, player);
    }
    if (isFiniteHostileEntity(entity)) updateHostileTrail(entity, start, startAgeMs, entity.ageMs);
    else expireInvalidMotion(entity);
    return children;
  }

  const advanceMs = Math.min(elapsedMs, startingLifeMs);
  advancePrimitive(entity, advanceMs, player);
  if (!isFiniteHostileEntity(entity)) {
    entity.x = start.x;
    entity.y = start.y;
    expireInvalidMotion(entity);
    return [];
  }
  updateHostileTrail(entity, start, startAgeMs, entity.ageMs);
  if (advanceMs === startingLifeMs) finishLife(entity);
  return [];
}

function canonicalEntityId(entityIds) {
  let canonical = null;
  for (const entityId of entityIds) {
    if (typeof entityId !== 'string') continue;
    if (canonical === null || entityId < canonical) canonical = entityId;
  }
  return canonical;
}

function createDetachedAttackSource(source, sourceId, deathPatternId) {
  const overriddenKeys = [
    'id', 'detached', 'detachedPatternId', 'attackSignals', 'attackState', 'attackTelegraphs'
  ];
  let descriptors = {};
  let prototype = Object.prototype;
  try {
    descriptors = Object.getOwnPropertyDescriptors(source);
    prototype = Object.getPrototypeOf(source) ?? Object.prototype;
  } catch {
    descriptors = {};
  }
  for (const key of overriddenKeys) delete descriptors[key];

  let attackSignals = {};
  try {
    if (isRecord(source.attackSignals)) attackSignals = { ...source.attackSignals };
  } catch {
    attackSignals = {};
  }

  let detached;
  try {
    detached = Object.create(prototype, descriptors);
  } catch {
    detached = {};
  }
  const dataProperty = (value) => ({
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
  Object.defineProperties(detached, {
    id: dataProperty(sourceId),
    detached: dataProperty(true),
    detachedPatternId: dataProperty(deathPatternId),
    attackSignals: dataProperty({ ...attackSignals, defeated: true }),
    attackState: dataProperty(createAttackState(0)),
    attackTelegraphs: dataProperty([])
  });
  return detached;
}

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
    this.waitingFullScreenBoss = null;
    this.yieldAfterBossFullScreen = false;
    this.majorAttackPauseMs = 0;
    this.tagEvents = new Set();
    this.playerStopHistory = [];
    this.playerWasMoving = false;
  }

  observePlayerStop({ player, movementDistance, active = false } = {}) {
    if (active !== true) {
      this.playerWasMoving = false;
      return;
    }
    if (Number.isFinite(movementDistance) && movementDistance > 0) {
      this.playerWasMoving = true;
      return;
    }
    if (!this.playerWasMoving) return;
    const point = getCenter(player ?? { x: 0, y: 0 });
    this.playerWasMoving = false;
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    this.playerStopHistory.push(Object.freeze({ x: point.x, y: point.y }));
    if (this.playerStopHistory.length > 3) this.playerStopHistory.shift();
  }

  setBossMode(value) {
    this.budget.setBossMode(value);
  }

  update(frame = {}) {
    const deltaMs = normalizeDeltaMs(frame.deltaMs);
    this.majorAttackPauseMs = Math.max(0, this.majorAttackPauseMs - deltaMs);
    const sources = Array.isArray(frame.sources) ? frame.sources : [];
    frame.stopHistory = this.playerStopHistory;
    if (!Array.isArray(frame.projectiles)) frame.projectiles = [];
    // Give a ready boss a chance before adds refill the budget. Existing casts
    // still finish normally; a waiting full-screen cast only holds new starts.
    this.waitingFullScreenBoss = null;
    const bosses = [], others = [];
    for (const source of sources) {
      try { (this.profileLookup(source)?.boss ? bosses : others).push(source); }
      catch { others.push(source); } // safeUpdateSource owns invalid-profile handling.
    }
    // When that boss field finishes, offer adds one start opportunity before
    // the next boss request. Otherwise a chain of full-screen casts silences adds.
    const yieldToAdds = this.yieldAfterBossFullScreen && this.budget.fullScreenCastId === null;
    if (yieldToAdds) this.yieldAfterBossFullScreen = false;
    for (const group of yieldToAdds ? [others, bosses] : [bosses, others]) {
      for (const source of group) this.safeUpdateSource(source, frame);
    }
    for (const source of this.detachedCasts.values()) this.safeUpdateSource(source, frame);
    this.reconcile(frame);
  }

  safeUpdateSource(source, frame) {
    try {
      this.updateSource(source, frame);
    } catch (error) {
      const state = source.attackState ??= createAttackState(0);
      if (state.castId) this.budget.release(state.castId);
      disableAttackState(state, 'invalid-profile');
      source.attackTelegraphs = [];
      for (const entity of frame.projectiles ?? []) {
        if (entity.hostileAttack && entity.sourceId === source.id) {
          entity.expired = true;
          entity.collides = false;
        }
      }
      const key = source.attackProfileId ?? source.id;
      if (!this.loggedProfileErrors.has(key)) {
        this.loggedProfileErrors.add(key);
        this.logger.warn?.('Invalid hostile attack profile', { sourceId: source.id, attackProfileId: source.attackProfileId, error });
      }
    }
  }

  updateSource(source, frame) {
    const deltaMs = normalizeDeltaMs(frame.deltaMs);
    source.attackCadenceMs = Math.max(0, (source.attackCadenceMs ?? 0) - deltaMs);
    if (source.attackCadenceMs === 0) source.attackCadenceScale = 1;
    const profile = this.profileLookup(source);
    if (!profile) {
      const state = source.attackState ??= createAttackState(0);
      if (state.castId) this.budget.release(state.castId);
      disableAttackState(state, 'missing-profile');
      source.attackTelegraphs = [];
      const key = source.attackProfileId ?? source.id;
      if (!this.loggedProfileErrors.has(key)) {
        this.loggedProfileErrors.add(key);
        this.logger.warn?.('Missing hostile attack profile', { sourceId: source.id, attackProfileId: source.attackProfileId });
      }
      return;
    }
    if (!isValidProfile(profile)) throw new TypeError(`Invalid hostile attack profile: ${profile.id ?? 'unknown'}`);
    const sourceCenter = getCenter(source);
    const playerCenter = getCenter(frame.player ?? { x: 0, y: 0 });
    if (![sourceCenter.x, sourceCenter.y, playerCenter.x, playerCenter.y].every(Number.isFinite)) {
      throw new TypeError('Non-finite hostile attack telegraph geometry');
    }
    const isNewState = !source.attackState;
    const state = source.attackState ??= createAttackState(
      profile.initialCooldownMs + (source.attackInitialDelayMs ?? 0)
    );
    state.disabledReason = null;
    sampleHistory(state, playerCenter, deltaMs);
    const phaseIndex = selectPhaseIndex(profile, source);
    if (isNewState) {
      state.phaseIndex = phaseIndex;
    } else if (profile.boss && phaseIndex > state.phaseIndex) {
      if (state.castId) this.budget.release(state.castId);
      for (const entity of frame.projectiles ?? []) {
        if (!entity.hostileAttack || entity.sourceId !== source.id) continue;
        if (!entity.fullScreen && (entity.threatCost ?? 0) < 3) continue;
        if (entity.castId) this.budget.release(entity.castId);
        entity.fadeMs = Math.min(entity.fadeMs ?? 200, 200);
        entity.expiredReason = 'boss-phase-transition';
        entity.collides = false;
      }
      state.phase = 'cooldown';
      state.elapsedMs = 0;
      state.cooldownMs = 700;
      state.phaseIndex = phaseIndex;
      state.phaseTransitionMs = 700;
      state.rotationIndex = 0;
      state.patternId = null;
      state.castId = null;
      state.reservationCost = 0;
      castActionTargetsByState.delete(state);
      orderedTagProvidersByState.delete(state);
      recordedPathByState.delete(state);
      releasedRouteTargetsByState.delete(state);
      state.targetSnapshot = null;
      state.firedActionIndexes = [];
      state.liveTags = [];
      source.attackTelegraphs = [];
      this.majorAttackPauseMs = Math.max(this.majorAttackPauseMs, 700);
      return;
    }
    if (state.phaseTransitionMs > 0) {
      const repositionMs = Math.min(state.phaseTransitionMs, deltaMs);
      state.phaseTransitionMs = Math.max(0, state.phaseTransitionMs - repositionMs);
      state.cooldownMs = Math.max(0, state.cooldownMs - repositionMs);
      if (state.phaseTransitionMs > 0) return;
    }
    const pattern = state.phase === 'cooldown'
      ? selectPattern(profile, source, state)
      : profile.patterns[state.patternId];
    if (!pattern) throw new TypeError(`Missing active hostile attack pattern: ${state.patternId}`);

    if (state.phase === 'cooldown') {
      state.cooldownMs = Math.max(0, state.cooldownMs - deltaMs);
      const ready = pattern.trigger?.type === TRIGGER_TYPE.SOURCE_DEATH && !source.detached
        ? false
        : pattern.trigger?.type === TRIGGER_TYPE.LOW_HEALTH && state.firstUsePatternIds.includes(pattern.id)
          ? false
          : triggerReady(pattern.trigger, source, frame.timeState ?? {});
      if (state.cooldownMs > 0 || !ready) return;
      if (this.majorAttackPauseMs > 0 && pattern.threatCost > 1) return;
      const waitingBoss = this.waitingFullScreenBoss;
      if (waitingBoss && waitingBoss.source !== source
        && (pattern.threatCost > 1
          || this.budget.reserved + pattern.threatCost + waitingBoss.cost > this.budget.limit)) return;
      const castId = `cast-${this.nextCastId++}`;
      if (!this.budget.reserve({ castId, sourceId: source.id, cost: pattern.threatCost, fullScreen: pattern.fullScreen })) {
        if (profile.boss && pattern.fullScreen) {
          this.waitingFullScreenBoss ??= { source, cost: pattern.threatCost };
        }
        return;
      }
      if (profile.boss && pattern.fullScreen) this.yieldAfterBossFullScreen = true;
      state.phase = 'telegraph';
      state.elapsedMs = 0;
      state.patternId = pattern.id;
      state.castId = castId;
      state.reservationCost = pattern.threatCost;
      const rawSnapshot = captureRawPlayerTarget(frame.player, playerCenter);
      state.targetSnapshot = Object.freeze({ ...playerCenter });
      state.firedActionIndexes = [];
      state.liveTags = [];
      const castTargets = createCastActionTargetState(source, pattern, frame, state, rawSnapshot);
      const attackTelegraphs = buildCastTelegraphs(source, pattern, frame, state);
      validateTelegraphGeometry(attackTelegraphs);
      source.attackTelegraphs = attackTelegraphs;
      setChapterCastPose(source, 'windup', castTargets.windupMs);
      frame.onCue?.({ stage: 'telegraph', counterKind: primaryCounter(pattern), profileId: profile.id });
      return;
    }

    state.elapsedMs += deltaMs;
    const stagedStopHistoryTelegraphs = hasStagedStopHistoryTelegraphs(pattern);
    if (state.phase === 'release' && !stagedStopHistoryTelegraphs) {
      for (const telegraph of source.attackTelegraphs ?? []) {
        telegraph.ageMs = Math.min(telegraph.chargeMs, telegraph.ageMs + deltaMs);
      }
    }
    if (state.phase === 'telegraph') {
      const firstUse = !state.firstUsePatternIds.includes(pattern.id);
      const telegraphMs = getPatternTelegraphMs(pattern, firstUse);
      if (pattern.actions.some((action) => action.params.trackUntilRelease)) {
        const rawSnapshot = captureRawPlayerTarget(frame.player, playerCenter);
        refreshTrackedActionTargets(source, pattern, frame, state, rawSnapshot);
        if (pattern.actions[0]?.params.trackUntilRelease === true) {
          state.targetSnapshot = Object.freeze({ ...playerCenter });
        }
      }
      if (pattern.actions.some((action) => action.params.trackUntilRelease)
        || stagedStopHistoryTelegraphs
        || pattern.actions.some((action) => action.primitive === ATTACK_PRIMITIVE.BEAM || hasDynamicSpatialPreview(action))) {
        const ages = new Map((source.attackTelegraphs ?? []).map(telegraph => [telegraph.actionIndex, telegraph.ageMs ?? 0]));
        const attackTelegraphs = buildCastTelegraphs(source, pattern, frame, state);
        if (!stagedStopHistoryTelegraphs) {
          attackTelegraphs.forEach(telegraph => { telegraph.ageMs = ages.get(telegraph.actionIndex) ?? 0; });
        }
        validateTelegraphGeometry(attackTelegraphs);
        source.attackTelegraphs = attackTelegraphs;
      }
      if (!stagedStopHistoryTelegraphs) {
        for (const telegraph of source.attackTelegraphs ?? []) {
          telegraph.ageMs = Math.min(telegraph.chargeMs, telegraph.ageMs + deltaMs);
        }
      }
      if (state.elapsedMs < telegraphMs) return;
      if (!state.firstUsePatternIds.includes(pattern.id)) {
        state.firstUsePatternIds.push(pattern.id);
        state.firstUsePatternIds = state.firstUsePatternIds.slice(-Object.keys(profile.patterns).length);
      }
      state.phase = 'release';
      state.elapsedMs = 0;
      source.attackTelegraphs = source.attackTelegraphs.filter((telegraph) => Number.isInteger(telegraph.actionIndex));
      frame.onCue?.({ stage: 'release', counterKind: primaryCounter(pattern), profileId: profile.id });
    }

    if (state.phase === 'release') {
      if (stagedStopHistoryTelegraphs) {
        source.attackTelegraphs = buildCastTelegraphs(source, pattern, frame, state);
      }
      // Delayed floors/charges/walls follow their authored release-time origin/target.
      // Beams keep their separately frozen final-windup geometry.
      if (pattern.actions.some(hasDynamicSpatialPreview)) {
        const areaWarnings = buildDynamicSpatialTelegraphs(source, pattern, frame, state);
        const ageMs = castActionTargetsByState.get(state).windupMs + state.elapsedMs;
        for (const warning of areaWarnings) warning.ageMs = Math.min(warning.chargeMs, ageMs);
        validateTelegraphGeometry(areaWarnings);
        source.attackTelegraphs = [
          ...source.attackTelegraphs.filter(warning => !Number.isInteger(warning.actionIndex)
            || !hasDynamicSpatialPreview(pattern.actions[warning.actionIndex])),
          ...areaWarnings
        ];
      }
      if (!stagedStopHistoryTelegraphs && pattern.actions.some(isGenericTelegraphAction)) {
        const ages = new Map((source.attackTelegraphs ?? []).map(warning => [warning.actionIndex, warning.ageMs ?? 0]));
        const genericWarnings = buildGenericTelegraphs(source, pattern, frame, state);
        for (const warning of genericWarnings) warning.ageMs = ages.get(warning.actionIndex) ?? 0;
        source.attackTelegraphs = [
          ...source.attackTelegraphs.filter(warning => !isGenericTelegraphAction(pattern.actions[warning.actionIndex])),
          ...genericWarnings
        ];
      }
      for (let index = 0; index < pattern.actions.length; index += 1) {
        if (state.firedActionIndexes.includes(index)) continue;
        const action = pattern.actions[index];
        const tag = action.params.requiresTagEvent;
        const eventKey = typeof tag === 'string'
          ? `${state.castId}:${action.params.requiresAliveTag}:${tag}`
          : null;
        const tagEventReady = eventKey ? this.tagEvents.has(eventKey) : false;
        if (action.atMs > state.elapsedMs && !tagEventReady) continue;
        const requiredLiveTag = action.params.requiresAliveTag;
        const hasLiveTag = typeof requiredLiveTag !== 'string' || (
          state.liveTags.includes(requiredLiveTag)
          && frame.projectiles.some((entity) => (
            entity.hostileAttack
            && entity.primitive === ATTACK_PRIMITIVE.ATTACHMENT
            && entity.castId === state.castId
            && entity.tag === requiredLiveTag
            && !entity.removed
            && !entity.expired
            && entity.lifeMs > 0
            && entity.remainingHealth > 0
          ))
        );
        if (!hasLiveTag) {
          state.firedActionIndexes.push(index);
          if (eventKey) this.tagEvents.delete(eventKey);
          continue;
        }
        if (eventKey && !tagEventReady) {
          state.firedActionIndexes.push(index);
          continue;
        }
        if (waitingForSplitChild(action.params, { state, projectiles: frame.projectiles })) continue;
        const entities = spawnHostileActionEntities({
          source,
          profile,
          pattern,
          action,
          actionIndex: index,
          state,
          frame,
          targetResolution: actionTargetResolution(state, index),
          allocateEntityId: () => this.nextEntityId++
        });
        if (entities === null) break;
        const spawnReservation = getHostileSpawnReservation(entities);
        if (entities.length === 0 && !spawnReservation) {
          state.firedActionIndexes.push(index);
          if (eventKey) this.tagEvents.delete(eventKey);
          continue;
        }
        const projectiles = spawnReservation?.projectiles ?? frame.projectiles;
        try {
          projectiles.push(...entities);
          if (!commitHostileSpawnReservation(entities)) {
            throw new Error('Incomplete hostile spawn commit');
          }
        } catch (error) {
          cancelHostileSpawnReservation(entities);
          throw error;
        }
        if (action.primitive === ATTACK_PRIMITIVE.CHARGE && entities.length > 0) {
          trackQuickHoundCharge(source, entities[0]);
        }
        if (entities.length) setChapterCastPose(source, 'attack');
        state.firedActionIndexes.push(index);
        if (eventKey) this.tagEvents.delete(eventKey);
      }
      source.attackTelegraphs = source.attackTelegraphs.filter((telegraph) => (
        !state.firedActionIndexes.includes(telegraph.actionIndex)
      ));
      if (state.firedActionIndexes.length === pattern.actions.length) {
        state.phase = 'recover';
        state.elapsedMs = 0;
      }
    }

    if (state.phase === 'recover' && state.elapsedMs >= pattern.recoverMs) {
      this.finishCast(source, state, profile, pattern);
    }
  }

  finishCast(source, state, profile, pattern) {
    castActionTargetsByState.delete(state);
    orderedTagProvidersByState.delete(state);
    // Archive route centers are scoped to this cast. Unlike a tide recording,
    // they must not survive into the next windup for the same source.
    releasedRouteTargetsByState.delete(state);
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
    source.attackTelegraphs = [];
    if (source.attackSignals) {
      source.attackSignals.defeated = false;
      source.attackSignals.shieldAbsorbed = 0;
      if (pattern.trigger?.type === TRIGGER_TYPE.HURT) source.attackSignals.lastDamage = 0;
    }
  }

  clear({ sources = [], projectiles = [], reason } = {}) {
    const attackSources = Array.isArray(sources) ? sources : [];
    for (const source of [...attackSources, ...this.detachedCasts.values()]) {
      const state = source.attackState;
      if (state?.castId) this.budget.release(state.castId);
      if (state) {
        recordedPathByState.delete(state);
        releasedRouteTargetsByState.delete(state);
      }
      source.attackState = createAttackState(0);
      source.attackState.disabledReason = reason === 'invalid-profile' ? 'invalid-profile' : null;
      source.attackTelegraphs = [];
    }
    if (Array.isArray(projectiles)) {
      for (const entity of projectiles) {
        if (entity.hostileAttack) this.onEntityRemoved(entity);
      }
      const remaining = projectiles.filter((entity) => !entity.hostileAttack);
      projectiles.splice(0, projectiles.length, ...remaining);
    }
    this.detachedCasts.clear();
    this.waitingFullScreenBoss = null;
    this.yieldAfterBossFullScreen = false;
    this.majorAttackPauseMs = 0;
    this.tagEvents.clear();
    this.playerStopHistory = [];
    this.playerWasMoving = false;
    this.loggedProfileErrors.clear();
    this.budget.reset();
  }

  recordSourceHit({ source, damage, absorbedByShield = false }) {
    const signals = source.attackSignals ??= {};
    signals.lastDamage = Math.max(0, damage);
    if (absorbedByShield) {
      signals.shieldAbsorbed = (signals.shieldAbsorbed ?? 0) + signals.lastDamage;
    }
  }

  onEntityRemoved(entity) {
    if (entity?.hostileAttack) {
      entity.removed = true;
      if (entity.expiredReason !== 'split') releaseUnusedSplitSlots(entity);
      const projectiles = relatedProjectilesByHostileEntity.get(entity);
      if (!Array.isArray(projectiles)) return;
      if (entity.attachmentKind === 'broadcast') clearBroadcastCadence(entity, projectiles);
      let castId;
      let tag;
      try {
        castId = entity.castId;
        tag = entity.tag;
      } catch {
        return;
      }
      if (typeof tag !== 'string') return;
      try {
        const pendingTags = [{ castId, tag, projectiles }];
        const visitedTagsByCast = new Map();
        for (let index = 0; index < pendingTags.length; index += 1) {
          const pending = pendingTags[index];
          let visitedTags = visitedTagsByCast.get(pending.castId);
          if (!visitedTags) {
            visitedTags = new Set();
            visitedTagsByCast.set(pending.castId, visitedTags);
          }
          if (visitedTags.has(pending.tag)) continue;
          visitedTags.add(pending.tag);

          for (const candidate of pending.projectiles) {
            if (candidate === entity
              || !candidate?.hostileAttack
              || candidate.castId !== pending.castId
              || candidate.removed
              || candidate.expired
              || candidate.params?.requiresAliveTag !== pending.tag) continue;
            if (!hasLiveRequiredTag(candidate, { projectiles: pending.projectiles })) {
              expireMissingRequiredTag(candidate, pending.projectiles);
              const candidateProjectiles = relatedProjectilesByHostileEntity.get(candidate);
              if (typeof candidate.tag === 'string' && Array.isArray(candidateProjectiles)) {
                pendingTags.push({
                  castId: candidate.castId,
                  tag: candidate.tag,
                  projectiles: candidateProjectiles
                });
              }
            }
          }
        }
      } catch {
        return;
      }
    }
  }

  onSourceDefeated({ source, projectiles = [], sources = [] }) {
    const state = source.attackState;
    if (state?.castId) this.budget.release(state.castId);
    if (state) {
      castActionTargetsByState.delete(state);
      orderedTagProvidersByState.delete(state);
      recordedPathByState.delete(state);
      releasedRouteTargetsByState.delete(state);
      state.castId = null;
      state.patternId = null;
      state.reservationCost = 0;
      state.targetSnapshot = null;
      state.firedActionIndexes = [];
      state.liveTags = [];
    }
    source.attackTelegraphs = [];

    let handled = false;
    let defeatedSourceId = null;
    let defeatedSourceIdKnown = false;
    const getDefeatedSourceId = () => {
      if (!defeatedSourceIdKnown) {
        defeatedSourceId = readEntityId(source);
        defeatedSourceIdKnown = true;
      }
      return defeatedSourceId;
    };
    const exactBoundSourceIds = new Set();
    let needsLegacySourceId = false;
    for (const entity of projectiles) {
      const binding = boundTargetByHostileEntity.get(entity);
      const liveSpore = entity.hostileAttack
        && entity.attachmentKind === 'spore'
        && !entity.removed
        && !entity.expired;
      if (!liveSpore) continue;
      if (binding?.target === source && typeof binding.targetId === 'string') {
        exactBoundSourceIds.add(binding.targetId);
      }
      if (!binding) needsLegacySourceId = true;
    }
    const defeatedSourceIds = new Set(exactBoundSourceIds);
    if (needsLegacySourceId || (defeatedSourceIds.size === 0 && projectiles.length > 0)) {
      const sourceId = getDefeatedSourceId();
      if (sourceId !== null) defeatedSourceIds.add(sourceId);
    }
    for (const entity of projectiles) {
      const binding = boundTargetByHostileEntity.get(entity);
      let hostedByDefeatedSource = false;
      if (entity.hostileAttack
        && entity.attachmentKind === 'spore'
        && !entity.removed
        && !entity.expired) {
        if (binding) {
          hostedByDefeatedSource = binding.target === source;
        } else {
          const sourceId = getDefeatedSourceId();
          hostedByDefeatedSource = sourceId !== null && entity.hostId === sourceId;
        }
      }
      if (hostedByDefeatedSource) {
        this.tagEvents.add(`${entity.castId}:${entity.tag}:host_lost`);
        const healing = Math.max(0, (entity.sourceDamage ?? 0) * 0.15);
        const sourceCenter = getCenter(source);
        for (const ally of sources) {
          if (ally === source || (ally.health ?? 0) <= 0) continue;
          const allyCenter = getCenter(ally);
          if (Math.hypot(allyCenter.x - sourceCenter.x, allyCenter.y - sourceCenter.y) > 150) continue;
          ally.health = Math.min(ally.maxHealth ?? ally.health, ally.health + healing);
        }
        handled = true;
      }
      if (entity.hostileAttack && defeatedSourceIds.has(entity.sourceId)) {
        if (entity.castId) this.budget.release(entity.castId);
        entity.expired = true;
        entity.collides = false;
      }
    }

    const profile = this.profileLookup(source);
    const deathPattern = Object.values(profile?.patterns ?? {}).find((pattern) => pattern.trigger?.type === 'source_death');
    if (!deathPattern) return handled;

    const sourceId = canonicalEntityId(exactBoundSourceIds) ?? getDefeatedSourceId();
    if (sourceId === null) return handled;
    const detached = createDetachedAttackSource(source, sourceId, deathPattern.id);
    this.detachedCasts.set(sourceId, detached);
    return true;
  }

  reconcile({ sources = [], projectiles = [] } = {}) {
    const attackProjectiles = Array.isArray(projectiles) ? projectiles : [];
    const attackSources = Array.isArray(sources) ? sources : [];
    const liveCastIds = new Set();
    for (const entity of attackProjectiles) {
      if (entity.hostileAttack && !entity.removed && !entity.expired && entity.castId) liveCastIds.add(entity.castId);
    }
    for (const source of [...attackSources, ...this.detachedCasts.values()]) {
      const castId = source.attackState?.castId;
      if (castId) liveCastIds.add(castId);
    }
    for (const castId of [...this.budget.reservations.keys()]) {
      if (!liveCastIds.has(castId)) this.budget.release(castId);
    }
    for (const eventKey of [...this.tagEvents]) {
      const castId = String(eventKey).split(':', 1)[0];
      if (!liveCastIds.has(castId)) this.tagEvents.delete(eventKey);
    }
    for (const [key, source] of this.detachedCasts) {
      if (source.attackState?.phase !== 'cooldown') continue;
      const hasLiveEntity = attackProjectiles.some((entity) => (
        entity.hostileAttack
        && !entity.removed
        && !entity.expired
        && (entity.sourceId === source.id || entity.castId === key)
      ));
      if (!hasLiveEntity) this.detachedCasts.delete(key);
    }
  }
}
