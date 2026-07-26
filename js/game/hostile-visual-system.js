import { getCharacterAnimationDuration } from './character-animation-data.js';
import { advanceCharacterVisual, createCharacterVisual, setCharacterVisualState } from './character-visual-system.js';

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

function getHostileVisualSubject(entity) {
  if (entity?.archetype) {
    return { kind: 'boss', id: entity.visualId ?? entity.archetype };
  }
  return { kind: 'enemy', id: entity?.visualId ?? entity?.type };
}
