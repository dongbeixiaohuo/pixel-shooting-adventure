import { clamp } from '../core/math.js';

const WORLD = Object.freeze({ width: 800, height: 600 });

// Pure layout shared by warnings and actual spawns. Params are validated by the director.
export function wallSpawnGeometry(params, sourceCenter, resolvedGap, index = 0, world = WORLD) {
  const horizontal = params.direction === 'left' || params.direction === 'right';
  const span = horizontal ? world.height : world.width;
  const gapSize = clamp(params.gapSize, 64, span);
  const thickness = params.thickness;
  const offset = index * thickness * 2;
  const positive = params.direction === 'right' || params.direction === 'down';
  const along = params.attachedToSource
    ? (horizontal ? sourceCenter.x : sourceCenter.y) - thickness / 2 + (positive ? -offset : offset)
    : positive ? -thickness - offset : (horizontal ? world.width : world.height) + offset;
  return { direction: params.direction, speed: params.speed, thickness, gapSize,
    gapCenter: clamp(resolvedGap, gapSize / 2, span - gapSize / 2),
    attachedToSource: params.attachedToSource, wallIndex: index, ageMs: 0,
    x: horizontal ? along : 0, y: horizontal ? 0 : along,
    width: horizontal ? thickness : world.width, height: horizontal ? world.height : thickness };
}

export function wallCollisionShapes(wall, world = WORLD) {
  const start = wall.gapCenter - wall.gapSize / 2;
  const end = wall.gapCenter + wall.gapSize / 2;
  return wall.direction === 'left' || wall.direction === 'right'
    ? [{ type: 'rect', x: wall.x, y: 0, width: wall.thickness, height: start },
      { type: 'rect', x: wall.x, y: end, width: wall.thickness, height: world.height - end }]
    : [{ type: 'rect', x: 0, y: wall.y, width: start, height: wall.thickness },
      { type: 'rect', x: end, y: wall.y, width: world.width - end, height: wall.thickness }];
}

export function wallEntryCue(wall, world = WORLD) {
  const horizontal = wall.direction === 'left' || wall.direction === 'right';
  const along = horizontal ? wall.x : wall.y;
  const extent = horizontal ? world.width : world.height;
  if (along < extent && along + wall.thickness > 0) return null;
  const inset = 12 + Math.min(wall.wallIndex, 4) * 8;
  const position = along >= extent ? extent - inset : inset;
  const sign = wall.direction === 'left' || wall.direction === 'up' ? -1 : 1;
  const span = horizontal ? world.height : world.width;
  const paths = [wall.gapCenter - wall.gapSize / 2 - 8, wall.gapCenter + wall.gapSize / 2 + 8]
    .filter(cross => cross >= 4 && cross <= span - 4)
    .map(cross => {
      const points = [[position - sign * 5, cross - 4], [position + sign * 5, cross],
        [position - sign * 5, cross + 4]];
      return points.map(([alongAxis, crossAxis]) => horizontal
        ? { x: alongAxis, y: crossAxis } : { x: crossAxis, y: alongAxis });
    });
  return { x: horizontal ? position : wall.gapCenter, y: horizontal ? wall.gapCenter : position,
    direction: wall.direction, stackOffset: Math.min(wall.wallIndex, 4) * 8, paths };
}
