import { getCharacterAnimationDuration } from './character-animation-data.js';

const STATE_PRIORITIES = Object.freeze({
  idle: 0,
  move: 10,
  windup: 40,
  attack: 50,
  hurt: 70,
  phase: 80,
  death: 100
});

const getStatePriority = (state) => (
  Object.hasOwn(STATE_PRIORITIES, state) ? STATE_PRIORITIES[state] : 0
);

export function createCharacterVisual(state = 'idle', x = 0, y = 0) {
  return {
    state,
    elapsedMs: 0,
    lockMs: 0,
    facingX: 1,
    lastX: x,
    lastY: y
  };
}

function ensureCharacterVisual(entity) {
  entity.visual ??= createCharacterVisual('idle', entity.x, entity.y);
  return entity.visual;
}

export function setCharacterVisualState(entity, state, durationMs = 0, options = {}) {
  const visual = ensureCharacterVisual(entity);
  const lowerPriority = getStatePriority(state) < getStatePriority(visual.state);

  if (visual.lockMs > 0 && lowerPriority && !options.force) return false;

  if (visual.state !== state || options.restart) visual.elapsedMs = 0;
  visual.state = state;
  visual.lockMs = options.replaceLock ? durationMs : Math.max(visual.lockMs, durationMs);
  return true;
}

export function advanceCharacterVisual(entity, deltaMs) {
  const visual = ensureCharacterVisual(entity);
  if (deltaMs <= 0 || visual.state === 'death') return;

  const dx = entity.x - visual.lastX;
  const dy = entity.y - visual.lastY;
  const moving = Math.hypot(dx, dy) > 0.01;

  visual.elapsedMs += deltaMs;
  visual.lockMs = Math.max(0, visual.lockMs - deltaMs);
  visual.lastX = entity.x;
  visual.lastY = entity.y;

  if (visual.lockMs === 0) {
    if (Math.abs(dx) > 0.01) visual.facingX = Math.sign(dx);
    const baseState = moving ? 'move' : 'idle';
    if (visual.state !== baseState) visual.elapsedMs = 0;
    visual.state = baseState;
  }
}

export function createDeathVisual(entity, subject) {
  const durationMs = getCharacterAnimationDuration(subject, 'death');
  if (durationMs <= 0) return null;

  const visual = createCharacterVisual('death', entity.x, entity.y);
  visual.facingX = entity.visual?.facingX ?? entity.facingX ?? 1;

  return {
    ...subject,
    x: entity.x,
    y: entity.y,
    width: entity.width,
    height: entity.height,
    color: entity.color,
    rotation: entity.rotation ?? 0,
    durationMs,
    visual
  };
}

export function advanceDeathVisuals(visuals, deltaMs) {
  if (deltaMs <= 0) return visuals;

  for (let index = visuals.length - 1; index >= 0; index -= 1) {
    const deathVisual = visuals[index];
    deathVisual.visual.elapsedMs += deltaMs;
    if (deathVisual.visual.elapsedMs >= deathVisual.durationMs) visuals.splice(index, 1);
  }

  return visuals;
}
