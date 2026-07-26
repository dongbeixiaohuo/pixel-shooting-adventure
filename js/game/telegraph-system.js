import { normalize } from '../core/math.js';

export function createAimedTelegraph(source, target, options = {}) {
  const sourceCenter = getEntityCenter(source);
  const targetCenter = getEntityCenter(target);
  const direction = normalize({
    x: targetCenter.x - sourceCenter.x,
    y: targetCenter.y - sourceCenter.y
  });
  const range = options.range ?? 900;

  return {
    type: 'line',
    kind: options.kind ?? 'warning',
    x1: sourceCenter.x,
    y1: sourceCenter.y,
    x2: sourceCenter.x + direction.x * range,
    y2: sourceCenter.y + direction.y * range,
    color: options.color ?? '#ffcd54',
    width: options.width ?? 3,
    ageMs: 0,
    chargeMs: options.chargeMs ?? 520
  };
}

export function createSpreadTelegraphs(source, target, options = {}) {
  const sourceCenter = getEntityCenter(source);
  const targetCenter = getEntityCenter(target);
  const baseAngle = Math.atan2(targetCenter.y - sourceCenter.y, targetCenter.x - sourceCenter.x);
  const count = options.count ?? 5;
  const spread = options.spread ?? Math.PI / 3;
  const range = options.range ?? 900;
  const middle = (count - 1) / 2;

  return Array.from({ length: count }, (_, index) => {
    const ratio = count === 1 ? 0 : (index - middle) / middle;
    const angle = baseAngle + ratio * spread / 2;
    return {
      type: 'line',
      kind: options.kind ?? 'warning',
      x1: sourceCenter.x,
      y1: sourceCenter.y,
      x2: sourceCenter.x + Math.cos(angle) * range,
      y2: sourceCenter.y + Math.sin(angle) * range,
      color: options.color ?? '#ffcd54',
      width: options.width ?? 3,
      ageMs: 0,
      chargeMs: options.chargeMs ?? 720
    };
  });
}

export function createRadialTelegraphs(source, options = {}) {
  const sourceCenter = getEntityCenter(source);
  const count = Math.max(1, options.count ?? 8);
  const range = options.range ?? 900;
  const startAngle = options.startAngle ?? -Math.PI / 2;

  return Array.from({ length: count }, (_, index) => {
    const angle = startAngle + index / count * Math.PI * 2;
    return {
      type: 'line',
      kind: options.kind ?? 'warning',
      x1: sourceCenter.x,
      y1: sourceCenter.y,
      x2: sourceCenter.x + Math.cos(angle) * range,
      y2: sourceCenter.y + Math.sin(angle) * range,
      color: options.color ?? '#ffcd54',
      width: options.width ?? 3,
      ageMs: 0,
      chargeMs: options.chargeMs ?? 520
    };
  });
}

export function advanceTelegraph(entity, deltaMs) {
  if (!entity.telegraph) {
    return false;
  }

  const center = getEntityCenter(entity);
  const dx = entity.telegraph.x2 - entity.telegraph.x1;
  const dy = entity.telegraph.y2 - entity.telegraph.y1;
  entity.telegraph.x1 = center.x;
  entity.telegraph.y1 = center.y;
  entity.telegraph.x2 = center.x + dx;
  entity.telegraph.y2 = center.y + dy;
  entity.telegraph.ageMs += deltaMs;

  return entity.telegraph.ageMs >= entity.telegraph.chargeMs;
}

export function advanceTelegraphGroup(source, telegraphs, deltaMs) {
  if (!Array.isArray(telegraphs) || telegraphs.length === 0) {
    return false;
  }

  const center = getEntityCenter(source);
  for (const telegraph of telegraphs) {
    const dx = telegraph.x2 - telegraph.x1;
    const dy = telegraph.y2 - telegraph.y1;
    telegraph.x1 = center.x;
    telegraph.y1 = center.y;
    telegraph.x2 = center.x + dx;
    telegraph.y2 = center.y + dy;
    telegraph.ageMs += deltaMs;
  }

  return telegraphs.every((telegraph) => telegraph.ageMs >= telegraph.chargeMs);
}

function getEntityCenter(entity) {
  return {
    x: entity.x + entity.width / 2,
    y: entity.y + entity.height / 2
  };
}
