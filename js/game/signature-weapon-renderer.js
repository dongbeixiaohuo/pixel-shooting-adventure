export function drawSignatureWeaponState(ctx, tracks, projectiles, reducedEffects = false) {
  ctx.save();
  ctx.shadowBlur = 0;
  for (let index = 0; index < (tracks?.length ?? 0); index += 1) {
    const track = tracks[index];
    ctx.globalAlpha = 0.45 + index * 0.2;
    ctx.strokeStyle = '#07131d';
    ctx.lineWidth = 6;
    ctx.setLineDash?.([]);
    ctx.beginPath();
    ctx.moveTo(track.x1, track.y1);
    ctx.lineTo(track.x2, track.y2);
    ctx.stroke();
    ctx.strokeStyle = '#9cf7ff';
    ctx.lineWidth = 2;
    ctx.setLineDash?.([10, 6]);
    ctx.stroke();
    ctx.setLineDash?.([]);
    ctx.fillStyle = '#07131d';
    ctx.fillRect(track.x2 - 10, track.y2 - 10, 20, 20);
    ctx.strokeStyle = '#d8fbff';
    ctx.strokeRect(track.x2 - 10, track.y2 - 10, 20, 20);
    ctx.fillStyle = '#f7fbff';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(index + 1), track.x2, track.y2 + 4);
  }
  ctx.setLineDash?.([]);
  for (const projectile of projectiles ?? []) {
    if (projectile.persistentType !== 'singularity' || projectile.removed) continue;
    const x = projectile.x + projectile.width / 2;
    const y = projectile.y + projectile.height / 2;
    const radius = projectile.absorbRadius ?? projectile.zoneRadius ?? 76;
    ctx.globalAlpha = 0.32;
    ctx.strokeStyle = '#07131d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#d69cff';
    ctx.lineWidth = 2;
    ctx.setLineDash?.(reducedEffects ? [8, 8] : [3, 7]);
    ctx.stroke();
    ctx.setLineDash?.([]);
    const stored = projectile.storedShots ?? 0;
    for (let index = 0; index < stored; index += 1) {
      const angle = index / Math.max(1, stored) * Math.PI * 2;
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#f7fbff';
      ctx.fillRect(Math.round(x + Math.cos(angle) * 15) - 2,
        Math.round(y + Math.sin(angle) * 15) - 2, 4, 4);
    }
    if (stored > 0) {
      ctx.fillStyle = '#f3d8ff';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`蓄能 ${stored}`, x, y - radius - 8);
    }
  }
  ctx.restore();
}
