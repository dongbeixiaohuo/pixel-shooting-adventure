import { WEAPON_ORDER } from '../core/weapon-system.js';

const GEM_ROWS = { normal: 0, ultimate: 1, advanced: 2, shield: 3, relic: 4 };
const SETTLE_MS = 360;

export function drawLootPickup(ctx, gem, art, reduced) {
  const weapon = gem.type === 'weapon';
  const phase = gem.rotation ?? 0;
  const centerX = Math.round(gem.x + gem.width / 2);
  const centerY = Math.round(gem.y + gem.height / 2);
  const progress = Math.min(1, (gem.ageMs ?? SETTLE_MS) / SETTLE_MS);
  const hop = 4 * progress * (1 - progress) * (weapon ? 10 : 7);
  const lift = reduced ? 0 : Math.round(hop + Math.sin(phase) * 1.5);
  const size = weapon ? 40 : gem.width + 12;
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
  ctx.fillStyle = '#101b24';
  ctx.beginPath();
  ctx.moveTo(centerX - 8, cy - 2);
  ctx.lineTo(centerX - 3, cy - 9);
  ctx.lineTo(centerX + 7, cy - 7);
  ctx.lineTo(centerX + 8, cy + 1);
  ctx.lineTo(centerX - 1, cy + 9);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = gem.color;
  ctx.beginPath();
  ctx.moveTo(centerX - 6, cy - 2);
  ctx.lineTo(centerX - 2, cy - 7);
  ctx.lineTo(centerX + 5, cy - 5);
  ctx.lineTo(centerX - 1, cy + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#dcf5ed';
  ctx.fillRect(centerX - 3, cy - 5, 4, 2);
  if (weapon) {
    ctx.fillRect(centerX - 8, cy + 4, 9, 2);
    ctx.fillRect(centerX - 7, cy + 7, 3, 4);
  }
}
