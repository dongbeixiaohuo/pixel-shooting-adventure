import { sunPosition } from './quick-synergy.js';

// Draw light behind the hunter and keep the hit area clear in the foreground.
export function drawHunterLight(ctx, state, reduced) {
  const p = state.player, meter = state.quickRun?.breaker;
  const frozen = state.time?.tone === 'frozen';
  const t = state.presentation?.reduceBackgroundMotion || reduced ? 0 : state.worldTimeMs / 180;
  const x = Math.round(p.x + p.width / 2), y = Math.round(p.y + p.height);
  if (meter?.sun) {
    const orb = sunPosition(p, state.worldTimeMs);
    ctx.save();
    ctx.translate(Math.round(orb.x), Math.round(orb.y));
    // Two rows of feathers beat on the world clock, away from the hitbox.
    const beat = Math.round(3 * Math.sin(t * 3));
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const dx = side * (5 + i * 3) - 2, dy = Math.round(i * (beat - 2) * 0.7);
        ctx.fillStyle = '#d43c19';
        ctx.fillRect(dx, dy - 3, 4, 12 - i * 2);
        ctx.fillStyle = '#ffbf47';
        ctx.fillRect(dx, dy - 4, 4, 5 - i);
      }
    }
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#af3026';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.fillStyle = '#ff9b22';
    ctx.fillRect(-5, -5, 10, 10);
    ctx.fillStyle = '#ffffd4';
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#030717ac';
  ctx.beginPath();
  ctx.ellipse(0, 1, 17, 5, 0, 0, 7);
  ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = meter?.armed ? '#ffd16b' : frozen ? '#61d6ff' : '#2ce4ce';
  if (!reduced) {
    for (let r = 6; r > 0; r--) {
      ctx.globalAlpha = 0.022 + (6 - r) * 0.018;
      ctx.beginPath();
      ctx.ellipse(0, -10, 8 + r * 6, 9 + r * 4, 0, 0, 7);
      ctx.fill();
    }
  }
  // Small, bright embers echo the motion of the cloak instead of drawing a route.
  if (!reduced && p.pose !== 'idle') {
    for (let i = 0; i < 9; i++) {
      const u = (t * 0.57 + i * 0.43) % 1;
      ctx.globalAlpha = 0.85 * (1 - u);
      ctx.fillRect(-Math.sign(p.facingX || 1) * Math.round(10 + u * 31), Math.round(-13 + Math.sin(8 * u + i) * 8), 3, 2);
    }
  }
  if (meter?.ready) {
    ctx.globalAlpha = reduced ? 0.45 : 0.94;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      for (let i = 0; i < 3; i++) {
        const end = (meter.armed ? 51 : 34) - i * 5;
        const h = -32 - (meter.armed ? 14 : 2) + i * 13 - Math.cos(t) * 2;
        ctx.fillStyle = meter.armed ? '#ff9131' : '#2a9cbf';
        ctx.beginPath();
        ctx.moveTo(11, -13 + i * 4);
        ctx.lineTo(end, h);
        ctx.lineTo(end - 9, h + 12);
        ctx.lineTo(15, -9 + i * 4);
        ctx.fill();
        ctx.fillStyle = meter.armed ? '#fff0a1' : '#94fff7';
        ctx.beginPath();
        ctx.moveTo(14, -13 + i * 4);
        ctx.lineTo(end, h);
        ctx.lineTo(end - 7, h + 8);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

export function drawTimebreak(ctx, player, meter, reduced) {
  const echo = meter.echo;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (meter.charge) {
    const x = Math.round(player.x + player.width / 2);
    const y = Math.round(player.y + player.height + 9);
    ctx.fillStyle = meter.armed ? '#ffc866' : '#5ae9fc';
    for (let i = 0; i < meter.charge; i++) {
      const dx = x + (i - 2) * 6;
      ctx.fillRect(dx - 2, y - 1, 4, 2);
      ctx.fillRect(dx - 1, y - 2, 2, 4);
    }
  }
  if (echo) {
    const u = 1 - echo.left / 410;
    const energy = Math.min(1, (1 - u) * 1.5) * (reduced ? 0.55 : 1);
    for (const [i, p] of echo.cuts.entries()) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(i % 2 ? 0.7 : -0.72);
      for (let k = 0; k < (reduced ? 1 : 2); k++) {
        ctx.rotate(k * 1.57);
        const length = (36 + 62 * Math.sqrt(u)) * (k ? 0.64 : 1);
        for (let n = 0; n < 3; n++) {
          ctx.fillStyle = ['#2666df', '#00d4f9', '#ffeed0'][n];
          ctx.globalAlpha = energy * [0.45, 0.78, 1][n];
          const h = [16, 7, 3][n] * (1.15 - u);
          ctx.beginPath();
          ctx.moveTo(-length, 8);
          ctx.quadraticCurveTo(4, -8 - h, length, -3);
          ctx.quadraticCurveTo(0, -8 + h, -length, 8);
          ctx.fill();
        }
      }
      if (!reduced) {
        ctx.fillStyle = '#82f5ff';
        ctx.globalAlpha = energy;
        for (let j = 0; j < 10; j++) {
          ctx.rotate(2.4);
          const d = Math.round((22 + j * 7) * Math.sqrt(u));
          ctx.fillRect(d, j, 3 + j % 4, 2);
        }
      }
      ctx.restore();
    }
    ctx.translate(echo.x, echo.y);
    ctx.globalAlpha = energy;
    ctx.strokeStyle = '#ffc467';
    ctx.lineWidth = 3;
    for (let j = 0; j < 3; j++) {
      ctx.rotate(2.094);
      ctx.beginPath();
      ctx.arc(0, 0, 24 + 46 * u, u, u + 1.55);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Each awakened silhouette unfolds on the director's clock. Keep it local to
// the guardian so it can never be mistaken for another lane or damage zone.
export function drawAwakening(ctx, boss, reduced) {
  const index = boss.trial;
  const turn = reduced ? 0 : boss.rotation;
  const swell = Math.sin(Math.PI * (boss.attackState?.phaseTransitionMs ?? 0) / 700);
  const count = [6, 12, 3][index];
  const r = 76 + (reduced ? 0 : 32 * swell + Math.cos(turn * 5) * 5);
  ctx.save();
  ctx.translate(boss.x + boss.width / 2, boss.y + boss.height / 2);
  ctx.rotate(turn * (index === 2 ? -1 : 0.62));
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    ctx.rotate(2 * Math.PI / count);
    const h = index === 1 && i % 2 ? r * 0.8 : r;
    ctx.fillStyle = boss.color;
    ctx.globalAlpha = reduced ? 0.38 : 0.54 + swell * 0.31;
    ctx.beginPath();
    ctx.moveTo(-12, -35);
    if (index === 2) {
      ctx.quadraticCurveTo(50, -r * 1.36, r, 6);
      ctx.quadraticCurveTo(40, -r, 0, -24);
    } else {
      ctx.lineTo(index ? 3 : -21, -h + 18);
      ctx.lineTo(index ? 14 : 0, -h - 8);
      ctx.lineTo(12, -39);
    }
    ctx.fill();
    ctx.fillStyle = '#ffe5b5';
    ctx.fillRect(index ? 9 : -4, -h, 4, 8);
  }
  ctx.restore();
}

// Real time after settlement. No delayed score writes or extra combat frames.
export function drawShatteredCore(ctx, finale) {
  const t = 1 - finale.left / 1100, bloom = Math.sqrt(t);
  ctx.save();
  ctx.translate(finale.x, finale.y);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 32; i++) {
    ctx.rotate(2.4);
    const far = 22 + (70 + i % 8 * 25) * bloom;
    ctx.fillStyle = i % 3 ? finale.color : '#ffcf65';
    ctx.globalAlpha = (1 - t) * 0.86;
    ctx.beginPath();
    ctx.moveTo(far - 35 * (1 - t), 0);
    ctx.lineTo(far, -4);
    ctx.lineTo(far + 9, 0);
    ctx.lineTo(far, 3);
    ctx.fill();
  }
  ctx.rotate(0.74);
  for (let k = 0; k < 4; k++) {
    ctx.rotate(Math.PI / 2);
    ctx.globalAlpha = (1 - t) ** 2;
    ctx.fillStyle = '#fff1cc';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(90 + 250 * bloom, 0);
    ctx.lineTo(0, 14);
    ctx.fill();
  }
  ctx.restore();
}
