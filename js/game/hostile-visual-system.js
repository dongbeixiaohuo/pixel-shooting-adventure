import { getCharacterAnimationDuration, QUICK_THORN_HOUND_VISUAL_ID } from './character-animation-data.js';
import { advanceCharacterVisual, createCharacterVisual, setCharacterVisualState } from './character-visual-system.js';

const quickHoundCharges = new WeakMap();

const FALLBACK_DURATIONS = Object.freeze({
  windup: 320,
  attack: 240,
  hurt: 140,
  phase: 600
});

export function createHostileVisual(x, y, facingX = -1) {
  const visual = createCharacterVisual('idle', x, y);
  visual.facingX = facingX < 0 ? -1 : 1;
  return visual;
}

export function setHostileVisualState(entity, state, options = {}) {
  // A contact hit does not use the hound's authored charge pose.
  if (state === 'attack' && entity.visualId === QUICK_THORN_HOUND_VISUAL_ID) return false;
  const subject = getHostileVisualSubject(entity);
  const authoredDuration = getCharacterAnimationDuration(subject, state);
  const durationMs = Number.isFinite(options.durationMs)
    ? Math.max(0, options.durationMs)
    : authoredDuration || FALLBACK_DURATIONS[state] || 0;

  const changed = setCharacterVisualState(entity, state, durationMs, {
    restart: options.restart ?? true,
    force: options.force ?? false,
    replaceLock: options.replaceLock ?? true
  });
  if (Number.isFinite(entity.facingX) && entity.facingX !== 0) {
    entity.visual.facingX = Math.sign(entity.facingX);
  }
  return changed;
}

export function advanceHostileVisual(entity, deltaMs) {
  advanceCharacterVisual(entity, deltaMs);
  if (Number.isFinite(entity.facingX) && entity.facingX !== 0) {
    entity.visual.facingX = Math.sign(entity.facingX);
  }
}

export function trackQuickHoundCharge(entity, charge) {
  if (isHound(entity) && entity.visual) {
    quickHoundCharges.set(entity.visual, charge);
  }
}

export function setChapterCastPose(entity, state, windupMs) {
  if (!entity.visual || !entity.ecosystemId || entity.detached
    || (entity.visualId !== entity.attackProfileId && entity.trial == null)) return;
  if (state === 'windup') entity.visual.windupMs = windupMs;
  else setHostileVisualState(entity, 'attack');
}

// Sample the live cast clock. A cancelled windup disappears immediately;
// hurt, phase and death still have priority over anticipation.
export function getChapterWindupPose(entity, spec) {
  const visual = entity.visual;
  if (entity.attackState?.phase !== 'telegraph' || !visual?.windupMs
    || ['hurt', 'phase', 'death'].includes(visual.state)) return null;
  const { frames, frameMs } = spec.states.windup;
  return { state: 'windup', elapsedMs: entity.attackState.elapsedMs / visual.windupMs * frames.length * frameMs };
}

export function resolveQuickHoundAttackPose(entity, spec) {
  if (!isHound(entity) || ['hurt', 'phase', 'death'].includes(entity.visual?.state)
    || (Number.isFinite(entity.health) && entity.health <= 0)) return null;
  const charge = quickHoundCharges.get(entity.visual);
  if (charge && !charge.expired && !charge.removed && charge.fadeMs === undefined && charge.lifeMs > 0
    && (!charge.castId || charge.castId === entity.attackState?.castId)) {
    return attackPose('attack', charge.ageMs, charge.vx, charge.vy);
  }
  const warning = entity.attackState?.phase === 'telegraph'
    ? entity.attackTelegraphs?.find((entry) => entry.visualKind === 'thorn_leap') : null;
  const start = warning?.points?.[0];
  const end = warning?.points?.[1];
  if (!start || !end) return null;
  const windup = entity.visualId === QUICK_THORN_HOUND_VISUAL_ID
    ? warning.ageMs : getChapterWindupPose(entity, spec)?.elapsedMs;
  return Number.isFinite(windup) ? attackPose('windup', windup, end.x - start.x, end.y - start.y) : null;
}

function isHound(entity) {
  return entity.visualId === QUICK_THORN_HOUND_VISUAL_ID || entity.visualId === 'thorn_hound';
}

function attackPose(state, elapsedMs, travelX, travelY) {
  if (!Number.isFinite(travelX) || !Number.isFinite(travelY)) return { state, elapsedMs };
  const facingX = Math.abs(travelX) > 0.01 ? Math.sign(travelX) : undefined;
  // Tilt up/down without rotating the entire silhouette into an unreadable vertical sprite.
  const tilt = Math.atan2(travelY, Math.abs(travelX)) * 0.4;
  return { state, elapsedMs, facingX, tilt };
}

function getHostileVisualSubject(entity) {
  if (entity?.archetype) {
    return { kind: 'boss', id: entity.visualId ?? entity.archetype };
  }
  return { kind: 'enemy', id: entity?.visualId ?? entity?.type };
}
