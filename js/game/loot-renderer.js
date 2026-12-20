import { WEAPON_ORDER } from '../core/weapon-system.js';

const GEM_ROWS = { normal: 0, ultimate: 1, advanced: 2, shield: 3, relic: 4 };
const SETTLE_MS = 360;

export function drawLootPickup(ctx, gem, art, reduced, scale = 1) {
  const weapon = gem.type === 'weapon';
  const phase = gem.rotation ?? 0;
  const centerX = Math.round(gem.x + gem.width / 2);
  const centerY = Math.round(gem.y + gem.height / 2);
  const progress = Math.min(1, (gem.ageMs ?? SETTLE_MS) / SETTLE_MS);
  const hop = 4 * progress * (1 - progress) * (weapon ? 10 : 7);
  const lift = reduced ? 0 : Math.round(hop + Math.sin(phase) * 1.5);
  const size = Math.round((weapon ? 40 : gem.width + 12) * scale);
  const left = centerX - Math.floor(size / 2);
  const top = centerY - Math.floor(size / 2) - 2 - lift;

  // Pin the contact shadow to the pickup's actual footprint while the art settles.
  const floor = Math.round(gem.y + gem.height) - 1;
  const shadowWidth = Math.round(gem.width * (weapon ? 1.1 : 0.82));
  ctx.fillStyle = 'rgba(3, 11, 15, 0.46)';
  ctx.fillRect(centerX - (shadowWidth >> 1), floor, shadowWidth, 2);
  ctx.fillRect(centerX - (shadowWidth >> 1) + 2, floor + 2, shadowWidth - 4, 1);

  const atlas = weapon ? art?.weapons : art?.gems;
  if (atlas?.complete && atlas.naturalWidth > 0) {
    const cell = weapon ? 40 : 32;
    const row = weapon ? Math.max(0, WEAPON_ORDER.indexOf(gem.weaponId)) : GEM_ROWS[gem.type] ?? 0;
    const frame = weapon || reduced ? 0 : Math.floor(phase * 2) % 4;
    ctx.drawImage(atlas, frame * cell, row * cell, cell, cell, left, top, size, size);
    return;
  }

  // Also give cold loads a grounded, legible object before the atlas decodes.
  const cy = centerY - 2 - lift;
  const half = weapon ? 3 : 6;
  ctx.fillStyle = gem.color;
  ctx.fillRect(centerX - half, cy - 5, half * 2, 11);
  ctx.fillRect(centerX - 2, cy - 8, 4, weapon ? 21 : 16);
  ctx.fillStyle = '#dcf5ed';
  ctx.fillRect(centerX - half + 1, cy - 4, 2, 6);
  if (weapon) ctx.fillRect(centerX - 6, cy + 5, 12, 2);
}
