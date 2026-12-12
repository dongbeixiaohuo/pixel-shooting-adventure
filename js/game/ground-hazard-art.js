const TILE = 32;
const STALK = 24;
const MATERIALS = 4;
const patternCache = new WeakMap();

// Fill the existing collision path so the texture leaves ring and sector gaps clear.
export function drawGroundSurface(ctx, atlas, active, visualKind) {
  if (!atlas?.naturalWidth || !ctx.createPattern) return;
  const column = /growth|spore/.test(visualKind) ? 0
    : /flare|corona|fire|debt|ember|heat/.test(visualKind) ? 1
      : /axis|gravity|pull/.test(visualKind) ? 2 : 3;
  let patterns = patternCache.get(atlas);
  if (!patterns) patternCache.set(atlas, patterns = []);
  if (patterns[column] === null) return;
  ctx.save();
  try {
    if (!patterns[column]) {
      const tile = ctx.canvas?.ownerDocument?.createElement('canvas');
      if (!tile) return;
      tile.width = tile.height = TILE;
      // Only the tiny, long-lived pattern source needs a CPU copy. Keep the arena accelerated.
      tile.getContext('2d', { willReadFrequently: true }).drawImage(atlas, column * TILE, 0, TILE, TILE, 0, 0, TILE, TILE);
      patterns[column] = ctx.createPattern(tile, 'repeat');
    }
    if (!patterns[column]) return;
    ctx.fillStyle = patterns[column];
    ctx.globalAlpha = active ? 0.87 : 0.48;
    ctx.fill('evenodd');
  } catch {
    // A lost texture must not interrupt the outline or leak a save into the actor layer.
    patterns[column] = null;
  } finally {
    ctx.restore();
  }
}

export function drawGroundLine(ctx, shape, atlas, visualKind, active, progress = 1, reducedEffects) {
  if (visualKind !== 'sprout_line') return false;
  const { x1, y1, x2, y2, width } = shape;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  const count = Math.min(reducedEffects ? 5 : 13, Math.ceil(length / 24));
  const crackOffset = width / (4 * length);
  ctx.save();
  ctx.globalAlpha = active ? 1 : 0.87;
  ctx.lineCap = 'round';
  ctx.setLineDash?.([]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineWidth = width;
  ctx.strokeStyle = '#463124';
  ctx.stroke();
  ctx.strokeStyle = '#bf8757';
  ctx.lineWidth = 1.5;

  for (let index = 0; index < count; index += 1) {
    const t = (index + 0.25 + 0.5 * (index * 0.618 % 1)) / count;
    const x = x1 + dx * t;
    const y = y1 + dy * t;
    const side = index % 2 ? crackOffset : -crackOffset;
    ctx.beginPath();
    ctx.moveTo(x - dx * 0.22 / count, y - dy * 0.22 / count);
    ctx.lineTo(x - dy * side, y + dx * side);
    ctx.lineTo(x + dx * 0.24 / count, y + dy * 0.24 / count);
    ctx.stroke();
    const growth = (0.82 + 0.3 * progress) * (index % 2 ? 0.85 : 1);
    if (atlas?.naturalWidth && ctx.drawImage) {
      const sourceX = MATERIALS * TILE + (active ? STALK : 0);
      ctx.drawImage(atlas, sourceX, 0, STALK, TILE,
        Math.round(x - 12), Math.round(y - 25 * growth), STALK, Math.round(TILE * growth));
    } else {
      const height = (active ? 17 : 6) * growth;
      ctx.fillStyle = active ? '#aec962' : '#a7e16f';
      ctx.beginPath();
      ctx.moveTo(x - 3, y);
      ctx.lineTo(x - 5, y - height * 0.72);
      ctx.lineTo(x, y - height * 0.48);
      ctx.lineTo(x + 4, y - height);
      ctx.lineTo(x + 3, y);
      ctx.fill();
    }
  }
  ctx.restore();
  return true;
}
