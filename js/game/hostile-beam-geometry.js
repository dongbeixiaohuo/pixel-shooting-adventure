// Pure geometry shared by cast warnings and damaging beam entities.
// Params are normalized by the attack system before entering this function.
export function beamSegments(params, origin, target, world) {
  if (params.lineCount !== undefined) {
    const laneTotal = params.lineCount + 1;
    const safeLane = Math.max(0, Math.min(params.safeLane, laneTotal - 1));
    const vertical = ['left', 'right', 'vertical'].includes(params.direction);
    const lines = [];
    for (let laneIndex = 0; laneIndex < laneTotal; laneIndex += 1) {
      if (laneIndex === safeLane) continue;
      const position = (laneIndex + 0.5) * (vertical ? world.width : world.height) / laneTotal;
      lines.push({
        ...(vertical
          ? { x1: position, y1: 0, x2: position, y2: world.height }
          : { x1: 0, y1: position, x2: world.width, y2: position }),
        angle: 0, laneIndex, laneTotal, safeLane
      });
    }
    return lines;
  }
  if (params.cross) {
    const halfLength = params.length / 2;
    return [0, Math.PI / 2].map((angle, crossIndex) => ({
      x1: target.x - Math.cos(angle) * halfLength,
      y1: target.y - Math.sin(angle) * halfLength,
      x2: target.x + Math.cos(angle) * halfLength,
      y2: target.y + Math.sin(angle) * halfLength,
      angle, crossIndex
    }));
  }
  const angle = Math.atan2(target.y - origin.y, target.x - origin.x);
  return [{ x1: origin.x, y1: origin.y,
    x2: origin.x + Math.cos(angle) * params.length,
    y2: origin.y + Math.sin(angle) * params.length, angle }];
}
