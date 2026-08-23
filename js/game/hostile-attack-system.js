import { ATTACK_PRIMITIVE, COUNTER_KIND, THREAT_LIMITS, getHostileAttackProfile, getPatternTelegraphMs } from './hostile-attack-data.js';
import { clamp, normalize } from '../core/math.js';

const ATTACK_PRIMITIVES = new Set(Object.values(ATTACK_PRIMITIVE));
const COUNTER_KINDS = new Set(Object.values(COUNTER_KIND));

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
    if (typeof castId !== 'string' || castId.length === 0) return false;
    if (!Number.isInteger(cost) || cost < 1 || cost > 4) return false;
    if (typeof fullScreen !== 'boolean') return false;
    if (this.reservations.has(castId)) return false;
    if (fullScreen && this.fullScreenCastId !== null) return false;
    if (this.fullScreenCastId !== null && cost > 1) return false;

    if (fullScreen) {
      for (const reservation of this.reservations.values()) {
        if (reservation.cost > 1) return false;
      }
    }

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
    if (typeof pattern.fullScreen !== 'boolean' || !isRecord(pattern.trigger) || !isRecord(pattern.telegraph)) return false;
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
      if (!isRecord(action.params)) return false;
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

function buildTelegraphs(source, pattern, targetSnapshot, chargeMs = pattern.telegraphMs) {
  const origin = getCenter(source);
  const authored = pattern.telegraph ?? {};
  const action = pattern.actions[0] ?? { params: {} };
  const params = action.params ?? {};
  const telegraphKind = authored.kind ?? params.telegraphKind ?? (action.primitive === ATTACK_PRIMITIVE.WALL ? 'wall' : 'line');
  const common = {
    kind: telegraphKind,
    counterKind: primaryCounter(pattern),
    color: authored.color,
    ageMs: 0,
    chargeMs,
    width: params.width ?? params.size ?? 3,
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
      const gapCenter = params.gapCenter ?? targetSnapshot.y;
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
    const gapCenter = params.gapCenter ?? targetSnapshot.x;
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

function triggerReady(pattern) {
  return pattern.trigger?.type === 'cooldown';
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
    this.majorAttackPauseMs = 0;
    this.tagEvents = new Set();
  }

  setBossMode(value) {
    this.budget.setBossMode(value);
  }

  update(frame = {}) {
    const deltaMs = normalizeDeltaMs(frame.deltaMs);
    this.majorAttackPauseMs = Math.max(0, this.majorAttackPauseMs - deltaMs);
    const sources = Array.isArray(frame.sources) ? frame.sources : [];
    if (!Array.isArray(frame.projectiles)) frame.projectiles = [];
    for (const source of sources) this.safeUpdateSource(source, frame);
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
      state.targetSnapshot = null;
      state.firedActionIndexes = [];
      state.liveTags = [];
      source.attackTelegraphs = [];
      this.majorAttackPauseMs = Math.max(this.majorAttackPauseMs, 700);
      return;
    }
    if (state.phaseTransitionMs > 0) {
      state.phaseTransitionMs = Math.max(0, state.phaseTransitionMs - deltaMs);
      return;
    }
    const pattern = state.phase === 'cooldown'
      ? selectPattern(profile, source, state)
      : profile.patterns[state.patternId];
    if (!pattern) throw new TypeError(`Missing active hostile attack pattern: ${state.patternId}`);

    if (state.phase === 'cooldown') {
      state.cooldownMs = Math.max(0, state.cooldownMs - deltaMs);
      const ready = source.detached
        ? pattern.trigger?.type === 'source_death' && source.attackSignals?.defeated === true
        : triggerReady(pattern);
      if (state.cooldownMs > 0 || !ready) return;
      if (this.majorAttackPauseMs > 0 && pattern.threatCost > 1) return;
      const castId = `cast-${this.nextCastId++}`;
      if (!this.budget.reserve({ castId, cost: pattern.threatCost, fullScreen: pattern.fullScreen })) return;
      state.phase = 'telegraph';
      state.elapsedMs = 0;
      state.patternId = pattern.id;
      state.castId = castId;
      state.reservationCost = pattern.threatCost;
      state.targetSnapshot = Object.freeze({ ...playerCenter });
      state.firedActionIndexes = [];
      state.liveTags = [];
      const attackTelegraphs = buildTelegraphs(source, pattern, state.targetSnapshot);
      validateTelegraphGeometry(attackTelegraphs);
      source.attackTelegraphs = attackTelegraphs;
      frame.onCue?.({ stage: 'telegraph', counterKind: primaryCounter(pattern), profileId: profile.id });
      return;
    }

    state.elapsedMs += deltaMs;
    if (state.phase === 'telegraph') {
      const firstUse = !state.firstUsePatternIds.includes(pattern.id);
      const telegraphMs = getPatternTelegraphMs(pattern, firstUse);
      if (pattern.actions.some((action) => action.params.trackUntilRelease)) {
        const ages = (source.attackTelegraphs ?? []).map((telegraph) => telegraph.ageMs ?? 0);
        state.targetSnapshot = Object.freeze({ ...playerCenter });
        const attackTelegraphs = buildTelegraphs(source, pattern, state.targetSnapshot);
        attackTelegraphs.forEach((telegraph, index) => {
          telegraph.ageMs = ages[index] ?? ages[0] ?? 0;
        });
        validateTelegraphGeometry(attackTelegraphs);
        source.attackTelegraphs = attackTelegraphs;
      }
      for (const telegraph of source.attackTelegraphs ?? []) {
        telegraph.ageMs = Math.min(telegraph.chargeMs, telegraph.ageMs + deltaMs);
      }
      if (state.elapsedMs < telegraphMs) return;
      if (!state.firstUsePatternIds.includes(pattern.id)) {
        state.firstUsePatternIds.push(pattern.id);
        state.firstUsePatternIds = state.firstUsePatternIds.slice(-Object.keys(profile.patterns).length);
      }
      state.phase = 'release';
      state.elapsedMs = 0;
      source.attackTelegraphs = [];
      frame.onCue?.({ stage: 'release', counterKind: primaryCounter(pattern), profileId: profile.id });
    }

    if (state.phase === 'release') {
      for (let index = 0; index < pattern.actions.length; index += 1) {
        if (state.firedActionIndexes.includes(index)) continue;
        const action = pattern.actions[index];
        const tag = action.params.requiresTagEvent;
        const eventKey = typeof tag === 'string'
          ? `${state.castId}:${action.params.requiresAliveTag}:${tag}`
          : null;
        const tagEventReady = eventKey ? this.tagEvents.has(eventKey) : false;
        if (action.atMs > state.elapsedMs && !tagEventReady) continue;
        if (eventKey && !tagEventReady) {
          state.firedActionIndexes.push(index);
          continue;
        }
        const entities = this.spawnHostileActionEntities({ source, profile, pattern, action, actionIndex: index, state, frame });
        if (entities === null) break;
        frame.projectiles.push(...entities);
        state.firedActionIndexes.push(index);
        if (eventKey) this.tagEvents.delete(eventKey);
      }
      if (state.firedActionIndexes.length === pattern.actions.length) {
        state.phase = 'recover';
        state.elapsedMs = 0;
      }
    }

    if (state.phase === 'recover' && state.elapsedMs >= pattern.recoverMs) {
      this.finishCast(source, state, profile, pattern);
    }
  }

  spawnHostileActionEntities({ source, profile, pattern, action, actionIndex, state, frame }) {
    if (action.primitive !== ATTACK_PRIMITIVE.AIMED) return [];
    const cap = Number.isFinite(frame.hostileEntityCap) ? Math.max(0, frame.hostileEntityCap) : Infinity;
    const liveHostileCount = frame.projectiles.filter((entity) => entity.hostileAttack && !entity.removed).length;
    if (liveHostileCount >= cap) return null;

    const origin = getCenter(source);
    const targetSnapshot = Object.freeze({ ...state.targetSnapshot });
    const rawSize = action.params.size ?? 8;
    const rawSpeed = action.params.speed ?? 0;
    const rawLifeMs = action.params.lifeMs ?? 1800;
    if (![source.damage, origin.x, origin.y, targetSnapshot.x, targetSnapshot.y, rawSize, rawSpeed, rawLifeMs]
      .every(Number.isFinite)) {
      throw new TypeError('Non-finite aimed hostile attack entity input');
    }
    const direction = normalize({
      x: targetSnapshot.x - origin.x,
      y: targetSnapshot.y - origin.y
    });
    const size = clamp(rawSize, 1, 96);
    const speed = clamp(rawSpeed, 0, 2000);
    const lifeMs = clamp(rawLifeMs, 1, 10000);
    const plannedEntityCount = 1;
    const damagePerHit = Math.max(0, (source.damage ?? 0) * action.damageShare)
      / (plannedEntityCount * action.maxHits);
    if (!Number.isFinite(damagePerHit)) throw new TypeError('Non-finite aimed hostile attack damage');
    return [{
      owner: 'enemy',
      hostileAttack: true,
      attackEntityId: `hae-${this.nextEntityId++}`,
      sourceId: source.id,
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
      damage: damagePerHit,
      damagePerHit,
      remainingHits: action.maxHits,
      plannedEntityCount,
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
      sourceSnapshot: getCenter(source),
      targetSnapshot,
      params: action.params,
      trail: [],
      collisionShapes: [],
      threatCost: pattern.threatCost,
      fullScreen: pattern.fullScreen,
      removed: false
    }];
  }

  finishCast(source, state, profile, pattern) {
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
    if (source.attackSignals && pattern.trigger?.type === 'source_death') {
      source.attackSignals.defeated = false;
    } else if (source.attackSignals && pattern.trigger?.type === 'hurt') {
      source.attackSignals.lastDamage = 0;
    } else if (source.attackSignals && pattern.trigger?.type === 'shield_absorb') {
      source.attackSignals.shieldAbsorbed = 0;
    }
  }

  clear({ sources = [], projectiles = [], reason } = {}) {
    const attackSources = Array.isArray(sources) ? sources : [];
    for (const source of [...attackSources, ...this.detachedCasts.values()]) {
      const state = source.attackState;
      if (state?.castId) this.budget.release(state.castId);
      source.attackState = createAttackState(0);
      source.attackState.disabledReason = reason === 'invalid-profile' ? 'invalid-profile' : null;
      source.attackTelegraphs = [];
    }
    if (Array.isArray(projectiles)) {
      const remaining = projectiles.filter((entity) => !entity.hostileAttack);
      projectiles.splice(0, projectiles.length, ...remaining);
    }
    this.detachedCasts.clear();
    this.majorAttackPauseMs = 0;
    this.tagEvents.clear();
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
    if (entity?.hostileAttack) entity.removed = true;
  }

  onSourceDefeated({ source, projectiles = [], sources = [] }) {
    const state = source.attackState;
    if (state?.castId) this.budget.release(state.castId);
    if (state) {
      state.castId = null;
      state.patternId = null;
      state.reservationCost = 0;
      state.targetSnapshot = null;
      state.firedActionIndexes = [];
      state.liveTags = [];
    }
    source.attackTelegraphs = [];

    let handled = false;
    for (const entity of projectiles) {
      if (
        entity.hostileAttack
        && entity.attachmentKind === 'spore'
        && entity.hostId === source.id
        && !entity.removed
      ) {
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
      if (entity.hostileAttack && entity.sourceId === source.id) {
        if (entity.castId) this.budget.release(entity.castId);
        entity.expired = true;
        entity.collides = false;
      }
    }

    const profile = this.profileLookup(source);
    const deathPattern = Object.values(profile?.patterns ?? {}).find((pattern) => pattern.trigger?.type === 'source_death');
    if (!deathPattern) return handled;

    const detached = {
      ...source,
      detached: true,
      detachedPatternId: deathPattern.id,
      attackSignals: { ...(source.attackSignals ?? {}), defeated: true },
      attackState: createAttackState(0),
      attackTelegraphs: []
    };
    this.detachedCasts.set(source.id, detached);
    return true;
  }

  reconcile({ sources = [], projectiles = [] } = {}) {
    const attackProjectiles = Array.isArray(projectiles) ? projectiles : [];
    const attackSources = Array.isArray(sources) ? sources : [];
    const liveCastIds = new Set();
    for (const entity of attackProjectiles) {
      if (entity.hostileAttack && !entity.removed && entity.castId) liveCastIds.add(entity.castId);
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
        entity.hostileAttack && !entity.removed && (entity.sourceId === source.id || entity.castId === key)
      ));
      if (!hasLiveEntity) this.detachedCasts.delete(key);
    }
  }
}
