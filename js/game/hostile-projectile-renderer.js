import { clamp } from '../core/math.js';

const TWO_PI = Math.PI * 2;
const MAX_TRAIL_POINTS = 12;
const MAX_REDUCED_TRAIL_POINTS = 4;
const MAX_ZONE_SHAPES = 8;
const EDGE_INSET = 10;
const MAX_TELEGRAPH_WIDTH = 4;

export const COUNTER_VISUALS = Object.freeze({
  parry: Object.freeze({
    stroke: '#7ffcff',
    fill: 'transparent',
    lineWidth: 2
  }),
  dodge: Object.freeze({
    stroke: '#ffd0a8',
    fill: '#ff6b45',
    lineWidth: 2
  }),
  reposition: Object.freeze({
    stroke: '#b86cff',
    fill: 'rgba(184,108,255,0.18)',
    lineWidth: 2
  })
});

export const BOSS_SIGNATURES = Object.freeze({
  rhythm_gatekeeper: 'crown',
  forest_guardian: 'tree',
  solar_sniper_array: 'sun',
  helion: 'furnace',
  seventh_anchor: 'anchor',
  mnemosyne: 'wave',
  fallen_star_twins: 'twin',
  atlas_gatekeeper: 'gate',
  vulcan_executor: 'anvil',
  null_vanguard: 'protocol',
  null_regent: 'throne'
});

const FALLBACK_VISUAL = Object.freeze({
  stroke: '#ff6b45',
  fill: '#ff6b45',
  lineWidth: 2
});

export class HostileProjectileRenderer {
  constructor(ctx) {
    this.ctx = ctx;
  }

  drawTelegraph(telegraph, options = {}) {
    return withCanvas(this.ctx, (ctx) => {
      const reducedEffects = options?.reducedEffects === true;
      const counterKind = telegraph?.counterKind;
      const hasCounterVisual = typeof counterKind === 'string'
        && Object.hasOwn(COUNTER_VISUALS, counterKind);
      const visual = resolveCounterVisual(counterKind);
      const ageMs = finiteOr(telegraph?.ageMs, 0);
      const chargeMs = finiteOr(telegraph?.chargeMs, 1);
      const progress = clamp01(ageMs / Math.max(1, chargeMs));
      const authoredWidth = telegraph?.width;
      const baseWidth = Number.isFinite(authoredWidth) && authoredWidth > 0
        ? clamp(authoredWidth, 1, MAX_TELEGRAPH_WIDTH)
        : 2;
      const authoredColor = typeof telegraph?.color === 'string' && telegraph.color.length > 0
        ? telegraph.color
        : null;
      const color = hasCounterVisual ? visual.stroke : (authoredColor ?? visual.stroke);

      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.35 + progress * 0.55;
      ctx.strokeStyle = color;
      ctx.fillStyle = visual.fill;
      ctx.lineWidth = baseWidth + progress * 2;
      ctx.setLineDash?.(telegraph?.counterKind === 'reposition' ? [6, 5] : [14, 8]);

      const kind = telegraph?.kind;
      let drawn = false;
      if (kind === 'circle') {
        drawn = drawCircleTelegraph(ctx, telegraph, progress, reducedEffects);
      } else if (kind === 'cone') {
        drawn = drawConeTelegraph(ctx, telegraph);
      } else if (kind === 'wall') {
        drawn = drawWallTelegraph(ctx, telegraph, options?.warningOcclusions);
      } else if (kind === 'area') {
        drawn = drawAreaTelegraph(ctx, telegraph?.shapes);
      } else if (kind === 'path') {
        drawn = telegraph?.dangerWidth !== undefined
          ? drawChargeTelegraph(ctx, telegraph)
          : drawPointPath(ctx, telegraph?.points);
      } else if (kind === 'line' || kind === 'lane') {
        drawn = telegraph?.dangerWidth !== undefined
          ? drawBeamTelegraph(ctx, telegraph)
          : drawLine(ctx, telegraph?.x1, telegraph?.y1, telegraph?.x2, telegraph?.y2);
      }

      if (drawn && telegraph.visualKind) drawWarningIdentity(ctx, telegraph, visual);
      return drawn;
    });
  }

  drawAttack(entity, options = {}) {
    return withCanvas(this.ctx, (ctx) => {
      if (entity?.hostileAttack !== true) return false;
      const reducedEffects = options?.reducedEffects === true;
      const visual = resolveCounterVisual(entity?.counterKind);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
      ctx.strokeStyle = visual.stroke;
      ctx.fillStyle = visual.fill;
      ctx.lineWidth = 2;

      drawTrail(ctx, entity?.trail, visual, reducedEffects);

      let drawn;
      if (entity?.primitive === 'beam') {
        drawn = drawBeam(ctx, entity, visual);
      } else if (entity?.primitive === 'zone') {
        drawn = drawZone(ctx, entity?.collisionShapes, visual);
      } else if (entity?.primitive === 'wall') {
        drawn = drawWall(ctx, entity, visual);
      } else if (entity?.primitive === 'attachment') {
        drawn = drawAttachment(ctx, entity, visual);
      } else {
        drawn = drawProjectileGlyph(ctx, entity, visual);
      }

      if (drawn) drawBossAccent(ctx, entity, visual);
      return drawn;
    });
  }

  drawEdgeIndicator(entity, viewport) {
    try {
      const view = readViewport(viewport);
      const rect = readEntityRect(entity);
      if (!view || !rect) return false;
      const centerX = rect.x + rect.width / 2;
      const centerY = rect.y + rect.height / 2;
      if (centerX >= view.x && centerX <= view.x + view.width
        && centerY >= view.y && centerY <= view.y + view.height) {
        return false;
      }

      return withCanvas(this.ctx, (ctx) => {
        const viewCenterX = view.x + view.width / 2;
        const viewCenterY = view.y + view.height / 2;
        const dx = centerX - viewCenterX;
        const dy = centerY - viewCenterY;
        const distance = Math.hypot(dx, dy);
        if (!Number.isFinite(distance) || distance <= 0) return false;
        const unitX = dx / distance;
        const unitY = dy / distance;
        const halfWidth = view.width / 2 - EDGE_INSET;
        const halfHeight = view.height / 2 - EDGE_INSET;
        if (halfWidth <= 0 || halfHeight <= 0) return false;
        const scaleX = Math.abs(unitX) > Number.EPSILON ? halfWidth / Math.abs(unitX) : Infinity;
        const scaleY = Math.abs(unitY) > Number.EPSILON ? halfHeight / Math.abs(unitY) : Infinity;
        const scale = Math.min(scaleX, scaleY);
        const tipX = clamp(viewCenterX + unitX * scale, view.x + EDGE_INSET, view.x + view.width - EDGE_INSET);
        const tipY = clamp(viewCenterY + unitY * scale, view.y + EDGE_INSET, view.y + view.height - EDGE_INSET);
        const baseX = tipX - unitX * 11;
        const baseY = tipY - unitY * 11;
        const sideX = -unitY * 5;
        const sideY = unitX * 5;
        const visual = resolveCounterVisual(entity?.counterKind);

        ctx.shadowBlur = 0;
        ctx.fillStyle = visual.stroke;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(baseX + sideX, baseY + sideY);
        ctx.lineTo(baseX - sideX, baseY - sideY);
        ctx.closePath();
        ctx.fill();
        return true;
      });
    } catch {
      return false;
    }
  }
}

function withCanvas(ctx, draw) {
  let saved = false;
  try {
    if (!ctx || typeof ctx.save !== 'function' || typeof ctx.restore !== 'function') return false;
    ctx.save();
    saved = true;
    return draw(ctx) === true;
  } catch {
    return false;
  } finally {
    if (saved) {
      try {
        ctx.restore();
      } catch {
        // Rendering is fail-closed; a broken context must not abort the game frame.
      }
    }
  }
}

function resolveCounterVisual(counterKind) {
  return typeof counterKind === 'string' && Object.hasOwn(COUNTER_VISUALS, counterKind)
    ? COUNTER_VISUALS[counterKind]
    : FALLBACK_VISUAL;
}

function isHollowVisual(visual) {
  return visual === COUNTER_VISUALS.parry;
}

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function clamp01(value) {
  return clamp(Number.isFinite(value) ? value : 0, 0, 1);
}

function finitePoint(x, y) {
  return Number.isFinite(x) && Number.isFinite(y);
}

function distinctPoints(x1, y1, x2, y2) {
  return finitePoint(x1, y1)
    && finitePoint(x2, y2)
    && Math.hypot(x2 - x1, y2 - y1) > Number.EPSILON;
}

function drawLine(ctx, x1, y1, x2, y2) {
  if (!distinctPoints(x1, y1, x2, y2)) return false;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  return true;
}

function drawBeamTelegraph(ctx, { x1, y1, x2, y2, dangerWidth }) {
  if (!distinctPoints(x1, y1, x2, y2)
    || !Number.isFinite(dangerWidth) || dangerWidth <= 0 || dangerWidth > 200) return false;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const radius = dangerWidth / 2;
  const nx = -Math.sin(angle) * radius;
  const ny = Math.cos(angle) * radius;
  // Match the capsule used by line collision, without an opaque full-width bar.
  ctx.beginPath();
  ctx.moveTo(x1 + nx, y1 + ny);
  ctx.lineTo(x2 + nx, y2 + ny);
  ctx.arc(x2, y2, radius, angle + Math.PI / 2, angle - Math.PI / 2, true);
  ctx.lineTo(x2 - nx, y2 - ny);
  ctx.lineTo(x1 - nx, y1 - ny);
  ctx.arc(x1, y1, radius, angle - Math.PI / 2, angle + Math.PI / 2, true);
  ctx.closePath();
  fillWarning(ctx);
  const color = ctx.strokeStyle;
  const alpha = ctx.globalAlpha;
  const width = ctx.lineWidth;
  ctx.strokeStyle = '#07131d';
  ctx.globalAlpha = Math.max(0.65, alpha);
  ctx.lineWidth = Math.min(4, width + 1);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = Math.min(2, width);
  ctx.stroke();
  return true;
}

function drawPointPath(ctx, points) {
  if (!Array.isArray(points) || points.length < 2) return false;
  const count = Math.min(points.length, 64);
  const first = points[0];
  if (!finitePoint(first?.x, first?.y)) return false;
  const validated = [{ x: first.x, y: first.y }];
  for (let index = 1; index < count; index += 1) {
    const point = points[index];
    if (!finitePoint(point?.x, point?.y)) return false;
    validated.push({ x: point.x, y: point.y });
  }
  if (!validated.some((point, index) => index > 0 && distinctPoints(
    validated[index - 1].x,
    validated[index - 1].y,
    point.x,
    point.y
  ))) return false;

  ctx.beginPath();
  ctx.moveTo(validated[0].x, validated[0].y);
  for (let index = 1; index < validated.length; index += 1) {
    ctx.lineTo(validated[index].x, validated[index].y);
  }
  ctx.stroke();
  return true;
}

function fillWarning(ctx, evenOdd = false) {
  const alpha = ctx.globalAlpha;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.globalAlpha = alpha * 0.14;
  if (evenOdd) ctx.fill('evenodd'); else ctx.fill();
  ctx.globalAlpha = alpha;
}

function strokeWarningOutline(ctx) {
  const color = ctx.strokeStyle;
  const alpha = ctx.globalAlpha;
  const width = ctx.lineWidth;
  ctx.strokeStyle = '#07131d';
  ctx.globalAlpha = Math.max(0.65, alpha);
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.lineWidth = width;
}

function drawAreaTelegraph(ctx, shapes) {
  if (!Array.isArray(shapes) || shapes.length === 0 || shapes.length > MAX_ZONE_SHAPES) return false;
  const validated = shapes.map(readCollisionShape);
  if (validated.some(shape => !shape)) return false;
  for (const shape of validated) {
    if (shape.type === 'line') {
      drawBeamTelegraph(ctx, { ...shape, dangerWidth: shape.width });
      continue;
    }
    ctx.beginPath();
    if (shape.type === 'rect') {
      ctx.moveTo(shape.x, shape.y);
      ctx.lineTo(shape.x + shape.width, shape.y);
      ctx.lineTo(shape.x + shape.width, shape.y + shape.height);
      ctx.lineTo(shape.x, shape.y + shape.height);
      ctx.closePath();
    } else if (shape.type === 'sector-complement') {
      ctx.moveTo(shape.x, shape.y);
      ctx.arc(shape.x, shape.y, shape.radius,
        shape.safeAngle + shape.safeRadians / 2, shape.safeAngle + TWO_PI - shape.safeRadians / 2);
      ctx.closePath();
    } else {
      ctx.arc(shape.x, shape.y, shape.radius, 0, TWO_PI);
      if (shape.type === 'ring' && shape.innerRadius > 0) {
        ctx.moveTo(shape.x + shape.innerRadius, shape.y);
        ctx.arc(shape.x, shape.y, shape.innerRadius, 0, TWO_PI);
      }
    }
    fillWarning(ctx, shape.type === 'ring');
    strokeWarningOutline(ctx);
  }
  return true;
}

function drawChargeTelegraph(ctx, { points, dangerWidth }) {
  if (!Array.isArray(points) || points.length < 2 || points.length > 10
    || !Number.isFinite(dangerWidth) || dangerWidth <= 0 || dangerWidth > 200
    || points.some(point => !finitePoint(point?.x, point?.y))) return false;
  const half = dangerWidth / 2;
  for (let index = 1; index < points.length; index += 1) {
    // Collision uses an axis-aligned square. The swept shape is the convex hull
    // of its corners at both ends, not the rounded corridor used by a beam.
    const corners = [points[index - 1], points[index]].flatMap(point => [
      { x: point.x - half, y: point.y - half }, { x: point.x + half, y: point.y - half },
      { x: point.x + half, y: point.y + half }, { x: point.x - half, y: point.y + half }
    ]).sort((a, b) => a.x - b.x || a.y - b.y);
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const halfHull = (entries) => {
      const hull = [];
      for (const point of entries) {
        while (hull.length >= 2 && cross(hull.at(-2), hull.at(-1), point) <= 0) hull.pop();
        hull.push(point);
      }
      return hull.slice(0, -1);
    };
    const polygon = [...halfHull(corners), ...halfHull(corners.slice().reverse())];
    ctx.beginPath();
    ctx.moveTo(polygon[0].x, polygon[0].y);
    for (const point of polygon.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    fillWarning(ctx);
    strokeWarningOutline(ctx);
  }
  return true;
}

function drawCircleTelegraph(ctx, telegraph, progress, reducedEffects) {
  const { x, y, radius } = telegraph;
  if (!finitePoint(x, y) || !Number.isFinite(radius) || radius <= 0) return false;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TWO_PI);
  fillWarning(ctx);
  ctx.stroke();
  if (!reducedEffects) {
    ctx.beginPath();
    ctx.arc(x, y, radius * (0.72 + progress * 0.28), 0, TWO_PI);
    ctx.stroke();
  }
  return true;
}

function drawConeTelegraph(ctx, telegraph) {
  const { x1, y1, leftX, leftY, rightX, rightY } = telegraph;
  if (!finitePoint(x1, y1)
    || !finitePoint(leftX, leftY)
    || !finitePoint(rightX, rightY)
    || Math.abs((leftX - x1) * (rightY - y1) - (leftY - y1) * (rightX - x1)) <= Number.EPSILON) {
    return false;
  }
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(leftX, leftY);
  ctx.lineTo(rightX, rightY);
  ctx.closePath();
  fillWarning(ctx);
  ctx.stroke();
  return true;
}

function visibleWallEntryPaths(cue, occlusions) {
  const paths = cue?.paths ?? [];
  if (!paths.length || !Array.isArray(occlusions) || !occlusions.length
    || !['left', 'right', 'up', 'down'].includes(cue.direction)) return paths;
  const horizontal = cue.direction === 'left' || cue.direction === 'right';
  const positive = cue.direction === 'right' || cue.direction === 'down';
  const blocked = occlusions.slice(0, 16).filter(r => r && [r.x, r.y, r.width, r.height].every(Number.isFinite)
    && r.width > 0 && r.height > 0);
  const margin = 8 + clamp(finiteOr(cue.stackOffset, 0), 0, 32);
  let offset = 0;
  for (let pass = 0; pass <= blocked.length; pass += 1) {
    const placed = paths.map(path => path.map(p => ({ x: p.x + (horizontal ? offset : 0),
      y: p.y + (horizontal ? 0 : offset) })));
    const bounds = placed.map(path => ({ left: Math.min(...path.map(p => p.x)),
      right: Math.max(...path.map(p => p.x)), top: Math.min(...path.map(p => p.y)),
      bottom: Math.max(...path.map(p => p.y)) }));
    const hit = blocked.find(r => bounds.some(b => b.right + 4 > r.x && b.left - 4 < r.x + r.width
      && b.bottom + 4 > r.y && b.top - 4 < r.y + r.height));
    if (!hit) return placed.every(path => path.every(p => p.x >= 3 && p.x <= 797 && p.y >= 3 && p.y <= 597))
      ? placed : [];
    const low = Math.min(...bounds.map(b => horizontal ? b.left : b.top));
    const high = Math.max(...bounds.map(b => horizontal ? b.right : b.bottom));
    offset += positive ? (horizontal ? hit.x + hit.width : hit.y + hit.height) - low + margin
      : (horizontal ? hit.x : hit.y) - high - margin;
  }
  return [];
}

function drawWallTelegraph(ctx, telegraph, warningOcclusions) {
  if (telegraph.shapes !== undefined) {
    const paths = telegraph.entryCue?.paths ?? [];
    if (!Array.isArray(paths) || paths.length > 2 || paths.some(points => !Array.isArray(points)
      || points.length !== 3 || points.some(point => !finitePoint(point?.x, point?.y)))) return false;
    const drawn = drawAreaTelegraph(ctx, telegraph.shapes);
    if (!drawn) return false;
    ctx.setLineDash?.([]);
    for (const points of visibleWallEntryPaths(telegraph.entryCue, warningOcclusions)) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
      strokeWarningOutline(ctx);
    }
    return true;
  }
  const { x1, y1, x2, y2, gapStartX, gapStartY, gapEndX, gapEndY } = telegraph;
  if (!distinctPoints(x1, y1, x2, y2)) return false;
  const hasGap = finitePoint(gapStartX, gapStartY)
    && finitePoint(gapEndX, gapEndY)
    && (distinctPoints(x1, y1, gapStartX, gapStartY)
      || distinctPoints(gapEndX, gapEndY, x2, y2));
  if (!hasGap) return drawLine(ctx, x1, y1, x2, y2);
  ctx.beginPath();
  if (distinctPoints(x1, y1, gapStartX, gapStartY)) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(gapStartX, gapStartY);
  }
  if (distinctPoints(gapEndX, gapEndY, x2, y2)) {
    ctx.moveTo(gapEndX, gapEndY);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
  return true;
}

function drawTrail(ctx, trail, visual, reducedEffects) {
  if (!Array.isArray(trail) || trail.length < 2) return;
  const maximum = reducedEffects ? MAX_REDUCED_TRAIL_POINTS : MAX_TRAIL_POINTS;
  const start = Math.max(0, trail.length - maximum);
  const points = [];
  for (let index = start; index < trail.length; index += 1) {
    const point = trail[index];
    if (!finitePoint(point?.x, point?.y)) return;
    points.push({ x: point.x, y: point.y });
  }
  if (points.length < 2) return;
  ctx.save();
  try {
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#07131d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < points.length; index += 1) ctx.lineTo(points[index].x, points[index].y);
    ctx.stroke();
    ctx.strokeStyle = visual.stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}

function drawBeam(ctx, entity, visual) {
  const x1 = finiteOr(entity?.x1, entity?.lineX1);
  const y1 = finiteOr(entity?.y1, entity?.lineY1);
  const x2 = finiteOr(entity?.x2, entity?.lineX2);
  const y2 = finiteOr(entity?.y2, entity?.lineY2);
  const width = entity?.beamWidth;
  if (!distinctPoints(x1, y1, x2, y2) || !Number.isFinite(width) || width <= 0) return false;
  drawHazardLine(ctx, { x1, y1, x2, y2, width }, visual);
  drawAxisIdentity(ctx, x1, y1, x2, y2, width, visual);
  return true;
}

function drawZone(ctx, shapes, visual) {
  if (!Array.isArray(shapes) || shapes.length === 0) return false;
  const count = Math.min(shapes.length, MAX_ZONE_SHAPES);
  const validated = [];
  for (let index = 0; index < count; index += 1) {
    const shape = readCollisionShape(shapes[index]);
    if (!shape) return false;
    validated.push(shape);
  }
  let drawn = false;
  for (const shape of validated) drawn = drawCollisionShape(ctx, shape, visual) || drawn;
  return drawn;
}

function readCollisionShape(shape) {
  if (!shape || typeof shape !== 'object') return null;
  if (shape.type === 'rect') {
    const value = { type: 'rect', x: shape.x, y: shape.y, width: shape.width, height: shape.height };
    return finiteRect(value) ? value : null;
  }
  if (shape.type === 'line') {
    const value = {
      type: 'line', x1: shape.x1, y1: shape.y1, x2: shape.x2, y2: shape.y2, width: shape.width
    };
    return distinctPoints(value.x1, value.y1, value.x2, value.y2)
      && Number.isFinite(value.width)
      && value.width > 0
      ? value
      : null;
  }
  if (shape.type === 'circle') {
    const value = { type: 'circle', x: shape.x, y: shape.y, radius: shape.radius };
    return finitePoint(value.x, value.y) && Number.isFinite(value.radius) && value.radius >= 0
      ? value
      : null;
  }
  if (shape.type === 'ring') {
    const value = {
      type: 'ring', x: shape.x, y: shape.y, radius: shape.radius, innerRadius: shape.innerRadius
    };
    return finitePoint(value.x, value.y)
      && Number.isFinite(value.radius)
      && Number.isFinite(value.innerRadius)
      && value.innerRadius >= 0
      && value.radius > value.innerRadius
      ? value
      : null;
  }
  if (shape.type === 'sector-complement') {
    const value = {
      type: 'sector-complement',
      x: shape.x,
      y: shape.y,
      radius: shape.radius,
      safeAngle: shape.safeAngle,
      safeRadians: shape.safeRadians
    };
    return finitePoint(value.x, value.y)
      && Number.isFinite(value.radius)
      && value.radius >= 0
      && Number.isFinite(value.safeAngle)
      && Number.isFinite(value.safeRadians)
      && value.safeRadians >= 0
      && value.safeRadians <= TWO_PI
      ? value
      : null;
  }
  return null;
}

function drawCollisionShape(ctx, shape, visual) {
  if (!shape || typeof shape !== 'object') return false;
  if (shape.type === 'rect') {
    if (!finiteRect(shape)) return false;
    drawDangerRect(ctx, shape, visual);
    return true;
  }
  if (shape.type === 'line') {
    if (!Number.isFinite(shape.width) || shape.width <= 0) return false;
    return drawHazardLine(ctx, shape, visual);
  }
  ctx.beginPath();
  let evenOdd = false;
  if (shape.type === 'circle') {
    if (!finitePoint(shape.x, shape.y) || !Number.isFinite(shape.radius) || shape.radius < 0) return false;
    ctx.arc(shape.x, shape.y, shape.radius, 0, TWO_PI);
  } else if (shape.type === 'ring') {
    if (!finitePoint(shape.x, shape.y)
      || !Number.isFinite(shape.radius) || !Number.isFinite(shape.innerRadius)
      || shape.innerRadius < 0 || shape.radius <= shape.innerRadius) return false;
    ctx.arc(shape.x, shape.y, shape.radius, 0, TWO_PI);
    ctx.arc(shape.x, shape.y, shape.innerRadius, TWO_PI, 0, true);
    evenOdd = true;
  } else if (shape.type === 'sector-complement') {
    if (!finitePoint(shape.x, shape.y) || !Number.isFinite(shape.radius) || shape.radius < 0
      || !Number.isFinite(shape.safeAngle) || !Number.isFinite(shape.safeRadians)
      || shape.safeRadians < 0 || shape.safeRadians > TWO_PI) return false;
    ctx.moveTo(shape.x, shape.y);
    ctx.arc(shape.x, shape.y, shape.radius, shape.safeAngle + shape.safeRadians / 2,
      shape.safeAngle + TWO_PI - shape.safeRadians / 2);
    ctx.closePath();
  } else return false;
  ctx.fillStyle = isHollowVisual(visual) ? visual.stroke : visual.fill;
  ctx.globalAlpha = 0.24;
  if (evenOdd) ctx.fill('evenodd'); else ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#07131d';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = visual.stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
  return true;
}

function drawDangerRect(ctx, rect, visual) {
  ctx.fillStyle = isHollowVisual(visual) ? visual.stroke : visual.fill;
  ctx.globalAlpha = 0.24;
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#07131d';
  ctx.lineWidth = 4;
  ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
  ctx.strokeStyle = visual.stroke;
  ctx.lineWidth = 2;
  ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
}

function drawHazardLine(ctx, shape, visual) {
  const dx = shape.x2 - shape.x1;
  const dy = shape.y2 - shape.y1;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length <= 0) return false;

  ctx.strokeStyle = isHollowVisual(visual) ? visual.stroke : visual.fill;
  ctx.lineWidth = shape.width;
  ctx.globalAlpha = 0.22;
  drawLine(ctx, shape.x1, shape.y1, shape.x2, shape.y2);

  const offsetX = -dy / length * shape.width / 2;
  const offsetY = dx / length * shape.width / 2;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.moveTo(shape.x1 + offsetX, shape.y1 + offsetY);
  ctx.lineTo(shape.x2 + offsetX, shape.y2 + offsetY);
  ctx.moveTo(shape.x1 - offsetX, shape.y1 - offsetY);
  ctx.lineTo(shape.x2 - offsetX, shape.y2 - offsetY);
  ctx.strokeStyle = '#07131d';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = visual.stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.globalAlpha = 1;
  return true;
}

function drawWall(ctx, entity, visual) {
  const shapes = entity?.collisionShapes;
  if (!Array.isArray(shapes)) return false;
  const rects = [];
  for (let index = 0; index < Math.min(shapes.length, 2); index += 1) {
    if (shapes[index]?.type !== 'rect' || !finiteRect(shapes[index])) return false;
    rects.push(shapes[index]);
  }
  if (rects.length !== 2) return false;
  for (const rect of rects) drawDangerRect(ctx, rect, visual);
  return true;
}

const ATTACHMENT_PROFILES = {
  spore: 'forest_guardian',
  pod: 'mnemosyne',
  tether: 'fallen_star_twins',
  mine: 'helion',
  anchor: 'seventh_anchor',
  shield: 'atlas_gatekeeper',
  broadcast: 'null_vanguard'
};

function drawAttachment(ctx, entity, visual) {
  const authoredCenterX = entity?.centerX;
  const authoredCenterY = entity?.centerY;
  const hasAuthoredCenter = authoredCenterX !== undefined || authoredCenterY !== undefined;
  const rect = hasAuthoredCenter ? null : readEntityRect(entity);
  const centerX = hasAuthoredCenter ? authoredCenterX : rect?.x + rect?.width / 2;
  const centerY = hasAuthoredCenter ? authoredCenterY : rect?.y + rect?.height / 2;
  const authoredRadius = entity?.radius;
  const radius = authoredRadius === undefined && rect
    ? Math.min(rect.width, rect.height) / 2
    : authoredRadius;
  if (!finitePoint(centerX, centerY) || !Number.isFinite(radius) || radius <= 0) return false;
  const r = Math.max(0, radius - 1.5);
  const kind = entity.attachmentKind;
  ctx.beginPath();
  ctx.arc(centerX, centerY, r, 0, TWO_PI);
  strokeLayered(ctx, visual, true);
  if (kind !== 'shield' || entity.shieldActive !== false) {
    const signatureRadius = (entity.armed || entity.armMs === 0) && (kind === 'pod' || kind === 'mine') ? r * 0.6 : r;
    drawBossAccent(ctx, { profileId: ATTACHMENT_PROFILES[kind] ?? ATTACHMENT_PROFILES.shield,
      x: centerX - signatureRadius, y: centerY - signatureRadius,
      width: signatureRadius * 2, height: signatureRadius * 2 }, visual);
  }
  return true;
}

const GLYPH_SHAPES = {
  aimed: [[1, 0], [-0.8, -0.7], [-0.4, 0], [-0.8, 0.7]],
  spread: [[1, 0], [-0.7, -0.9], [-0.3, 0], [-0.7, 0.9]],
  radial: [[0, -1], [0.8, -0.5], [0.8, 0.5], [0, 1], [-0.8, 0.5], [-0.8, -0.5]],
  curve: [[1, -0.6], [0, -1], [-0.9, -0.4], [0.2, 1]],
  return: [[1, 0], [-0.2, -0.7], [-1, 0], [-0.2, 0.7]],
  split: [[1, -0.4], [0.1, -0.9], [-0.9, -0.6], [-0.9, 0.6], [0.1, 0.9]],
  homing: [[1, 0], [-0.8, -0.3], [-0.4, 0], [-0.8, 0.3]],
  charge: [[1, -0.5], [1, 0.5], [-0.8, 0.8], [-0.8, -0.8]]
};

function drawProjectileGlyph(ctx, entity, visual) {
  const rect = readEntityRect(entity);
  if (!rect) return false;
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  const lineWidth = Math.max(1, Math.min(2, Math.min(rect.width, rect.height) / 4));
  const radius = Math.max(0, (Math.min(rect.width, rect.height) - lineWidth - 1) / 2);
  const speed = Math.hypot(entity?.vx, entity?.vy);
  const moving = speed > 0 && speed < Infinity;
  const reverse = entity.motionPhase === 'return' ? -1 : 1;
  const ux = (moving ? entity.vx / speed : 1) * reverse;
  const uy = (moving ? entity.vy / speed : 0) * reverse;
  const primitive = entity.primitive;
  traceGlyph(ctx, primitive === 'homing' && entity.homingMs === 0
    ? GLYPH_SHAPES.aimed : (GLYPH_SHAPES[primitive] ?? GLYPH_SHAPES.aimed), centerX, centerY, radius, ux, uy);
  ctx.lineWidth = lineWidth;
  strokeLayered(ctx, visual, true);

  if (primitive === 'split' || (entity.ageMs ?? 90) < 90) {
    ctx.beginPath();
    if (primitive === 'split') {
      const progress = entity.splitAfterMs > 0
        ? clamp01((entity.ageMs ?? 0) / entity.splitAfterMs) : 0;
      glyphLine(ctx, centerX, centerY, radius, ux, uy,
        0.1, -0.1 - progress * 0.5, 0.1, 0.1 + progress * 0.5);
    }
    if ((entity.ageMs ?? 90) < 90) glyphLine(ctx, centerX, centerY, radius, ux, uy, -0.2, -0.25, 0, -0.25);
    ctx.strokeStyle = visual.stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  if (visual === COUNTER_VISUALS.reposition) drawRepositionGrid(ctx, rect, lineWidth + 1);
  return true;
}

function drawRepositionGrid(ctx, rect, lineWidth) {
  const inset = lineWidth / 2;
  const left = rect.x + inset;
  const right = rect.x + rect.width - inset;
  const top = rect.y + inset;
  const bottom = rect.y + rect.height - inset;
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  ctx.beginPath();
  ctx.moveTo(left, centerY);
  ctx.lineTo(right, centerY);
  ctx.moveTo(centerX, top);
  ctx.lineTo(centerX, bottom);
  ctx.stroke();
}

function traceGlyph(ctx, shape, centerX, centerY, radius, ux, uy) {
  ctx.beginPath();
  for (let index = 0; index < shape.length; index += 1) {
    const [x, y] = shape[index];
    const px = centerX + ux * x * radius - uy * y * radius;
    const py = centerY + uy * x * radius + ux * y * radius;
    if (index === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function glyphLine(ctx, centerX, centerY, radius, ux, uy, x1, y1, x2, y2) {
  ctx.moveTo(centerX + ux * x1 * radius - uy * y1 * radius,
    centerY + uy * x1 * radius + ux * y1 * radius);
  ctx.lineTo(centerX + ux * x2 * radius - uy * y2 * radius,
    centerY + uy * x2 * radius + ux * y2 * radius);
}

function strokeLayered(ctx, visual, fill = false) {
  ctx.fillStyle = visual.fill;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#07131d';
  ctx.lineWidth += 1;
  if (fill && !isHollowVisual(visual)) ctx.fill();
  ctx.stroke();
  ctx.lineWidth -= 1;
  ctx.strokeStyle = visual.stroke;
  ctx.stroke();
}

function drawWarningIdentity(ctx, telegraph, visual) {
  const kind = telegraph.kind;
  ctx.setLineDash?.([]);
  ctx.lineWidth = 2;
  if (kind === 'line' || kind === 'lane') {
    drawAxisIdentity(ctx, telegraph.x1, telegraph.y1, telegraph.x2, telegraph.y2,
      telegraph.dangerWidth, visual);
  } else if (kind === 'path') {
    const first = telegraph.points[0], second = telegraph.points[1];
    drawAxisIdentity(ctx, first.x, first.y, second.x, second.y, telegraph.dangerWidth, visual);
  }
}

function drawAxisIdentity(ctx, x1, y1, x2, y2, dangerWidth, visual) {
  if (!distinctPoints(x1, y1, x2, y2)) return;
  const dx = x2 - x1, dy = y2 - y1, length = Math.hypot(dx, dy);
  const ux = dx / length, uy = dy / length;
  traceGlyph(ctx, GLYPH_SHAPES.aimed, x1 + dx * 0.42, y1 + dy * 0.42,
    clamp((dangerWidth ?? 20) / 4, 3, 7), ux, uy);
  strokeLayered(ctx, visual);
}

function drawBossAccent(ctx, entity, visual) {
  const profileId = [entity?.profileId, entity?.bossId, entity?.archetype, entity?.sourceId]
    .find((value) => typeof value === 'string' && Object.hasOwn(BOSS_SIGNATURES, value));
  const signature = BOSS_SIGNATURES[profileId];
  if (!signature) return;
  const rect = readEntityRect(entity);
  if (!rect) return;
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  const radius = Math.max(0, Math.min(rect.width, rect.height) / 2 - 1);

  ctx.save();
  try {
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.76;
    ctx.strokeStyle = visual.stroke;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (signature === 'crown') {
      ctx.moveTo(centerX - radius, centerY);
      ctx.lineTo(centerX - radius / 2, centerY - radius);
      ctx.lineTo(centerX, centerY);
      ctx.lineTo(centerX + radius / 2, centerY - radius);
      ctx.lineTo(centerX + radius, centerY);
    } else if (signature === 'tree') {
      ctx.moveTo(centerX, centerY + radius);
      ctx.lineTo(centerX, centerY - radius);
      ctx.moveTo(centerX, centerY - radius / 2);
      ctx.lineTo(centerX - radius, centerY);
      ctx.moveTo(centerX, centerY - radius / 2);
      ctx.lineTo(centerX + radius, centerY);
    } else if (signature === 'sun') {
      ctx.arc(centerX, centerY, radius * 0.55, 0, TWO_PI);
      ctx.moveTo(centerX - radius, centerY);
      ctx.lineTo(centerX + radius, centerY);
      ctx.moveTo(centerX, centerY - radius);
      ctx.lineTo(centerX, centerY + radius);
    } else if (signature === 'furnace') {
      ctx.rect(centerX - radius, centerY - radius, radius * 2, radius * 2);
      ctx.moveTo(centerX - radius, centerY);
      ctx.lineTo(centerX + radius, centerY);
    } else if (signature === 'anchor') {
      ctx.moveTo(centerX, centerY - radius);
      ctx.lineTo(centerX, centerY + radius);
      ctx.moveTo(centerX - radius, centerY);
      ctx.lineTo(centerX + radius, centerY);
      ctx.arc(centerX, centerY + radius / 2, radius / 2, 0, Math.PI);
    } else if (signature === 'wave') {
      ctx.moveTo(centerX - radius, centerY);
      ctx.quadraticCurveTo(centerX - radius / 2, centerY - radius, centerX, centerY);
      ctx.quadraticCurveTo(centerX + radius / 2, centerY + radius, centerX + radius, centerY);
    } else if (signature === 'twin') {
      ctx.rect(centerX - radius, centerY - radius / 2, radius * 0.7, radius);
      ctx.rect(centerX + radius * 0.3, centerY - radius / 2, radius * 0.7, radius);
    } else if (signature === 'gate') {
      ctx.moveTo(centerX - radius, centerY - radius);
      ctx.lineTo(centerX - radius, centerY + radius);
      ctx.moveTo(centerX + radius, centerY - radius);
      ctx.lineTo(centerX + radius, centerY + radius);
    } else if (signature === 'anvil') {
      ctx.moveTo(centerX - radius, centerY - radius / 2);
      ctx.lineTo(centerX + radius, centerY - radius / 2);
      ctx.moveTo(centerX, centerY - radius / 2);
      ctx.lineTo(centerX, centerY + radius);
    } else if (signature === 'protocol') {
      ctx.rect(centerX - radius, centerY - radius, radius * 0.7, radius * 0.7);
      ctx.rect(centerX + radius * 0.3, centerY - radius, radius * 0.7, radius * 0.7);
      ctx.rect(centerX - radius * 0.35, centerY + radius * 0.3, radius * 0.7, radius * 0.7);
    } else {
      ctx.moveTo(centerX - radius, centerY + radius);
      ctx.lineTo(centerX - radius, centerY - radius / 3);
      ctx.lineTo(centerX - radius / 2, centerY - radius);
      ctx.lineTo(centerX, centerY - radius / 3);
      ctx.lineTo(centerX + radius / 2, centerY - radius);
      ctx.lineTo(centerX + radius, centerY - radius / 3);
      ctx.lineTo(centerX + radius, centerY + radius);
    }
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}

function finiteRect(value) {
  return finitePoint(value?.x, value?.y)
    && Number.isFinite(value?.width)
    && Number.isFinite(value?.height)
    && value.width >= 0
    && value.height >= 0;
}

function readEntityRect(entity) {
  const value = {
    x: entity?.x,
    y: entity?.y,
    width: entity?.width,
    height: entity?.height
  };
  return finiteRect(value) && value.width > 0 && value.height > 0 ? value : null;
}

function readViewport(viewport) {
  const authoredX = viewport?.x;
  const authoredY = viewport?.y;
  const value = {
    x: authoredX === undefined ? 0 : authoredX,
    y: authoredY === undefined ? 0 : authoredY,
    width: viewport?.width,
    height: viewport?.height
  };
  return finiteRect(value) && value.width > EDGE_INSET * 2 && value.height > EDGE_INSET * 2
    ? value
    : null;
}
