export function drawSupplyAltars(ctx, altars, worldTimeMs = 0, reducedEffects = false) {
  if (!altars?.length) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#d8fbff';
  ctx.font = 'bold 15px monospace';
  ctx.fillText('射击一座时骸祭坛 · 选择后继续', 400, 174);
  for (const altar of altars) {
    if (!altar.active) continue;
    const x = altar.x + altar.width / 2;
    const y = altar.y + 44;
    const bob = reducedEffects ? 0 : Math.round(Math.sin(worldTimeMs / 260 + altar.x) * 3);
    ctx.fillStyle = 'rgba(3,10,18,0.72)';
    ctx.fillRect(altar.x - 9, altar.y + 66, altar.width + 18, 25);
    ctx.fillStyle = '#102536';
    ctx.fillRect(altar.x + 8, altar.y + 47, altar.width - 16, 34);
    ctx.strokeStyle = '#07131d';
    ctx.lineWidth = 6;
    ctx.strokeRect(altar.x + 8, altar.y + 47, altar.width - 16, 34);
    ctx.strokeStyle = altar.color;
    ctx.lineWidth = 2;
    ctx.strokeRect(altar.x + 8, altar.y + 47, altar.width - 16, 34);
    ctx.fillStyle = altar.color;
    ctx.globalAlpha = 0.18;
    ctx.fillRect(altar.x + 12, altar.y + 51, altar.width - 24, 26);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.beginPath();
    if (altar.id === 'repair') {
      ctx.moveTo(-7, -21); ctx.lineTo(7, -21); ctx.lineTo(7, -7); ctx.lineTo(21, -7);
      ctx.lineTo(21, 7); ctx.lineTo(7, 7); ctx.lineTo(7, 21); ctx.lineTo(-7, 21);
      ctx.lineTo(-7, 7); ctx.lineTo(-21, 7); ctx.lineTo(-21, -7); ctx.lineTo(-7, -7);
    } else if (altar.id === 'capacitor') {
      ctx.moveTo(-9, -23); ctx.lineTo(11, -23); ctx.lineTo(2, -4); ctx.lineTo(15, -4);
      ctx.lineTo(-10, 24); ctx.lineTo(-3, 5); ctx.lineTo(-16, 5);
    } else {
      ctx.moveTo(0, -24); ctx.lineTo(21, -15); ctx.lineTo(17, 9);
      ctx.lineTo(0, 24); ctx.lineTo(-17, 9); ctx.lineTo(-21, -15);
    }
    ctx.closePath();
    ctx.fillStyle = '#07131d';
    ctx.strokeStyle = '#07131d';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = altar.color;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#f7fbff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = altar.color;
    ctx.font = 'bold 13px monospace';
    ctx.fillText(altar.name, x, altar.y + 111);
    ctx.fillStyle = '#b8cbd6';
    ctx.font = '10px monospace';
    ctx.fillText(altar.detail, x, altar.y + 129);
  }
  ctx.restore();
}
