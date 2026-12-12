// A single localised accent per impact. Keep the centre of a tell unobscured.
const tones = ['#ffa441', '#b28aff', '#55ffd6', '#6adeff'];
const skies = ['#96ffcb', '#74ccff', '#ff9953', '#b197ff'];

function diamond(g, x, y, w, h, c) {
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(x, y - h);
  g.lineTo(x + w, y);
  g.lineTo(x, y + h);
  g.lineTo(x - w, y);
  g.fill();
}

function glow(g, x, y, size, color, alpha) {
  g.fillStyle = color;
  for (let i = 1; i <= 4; i++) {
    g.globalAlpha = alpha * (5 - i) / 13;
    g.beginPath();
    g.arc(x, y, i * size / 4, 0, 7);
    g.fill();
  }
}

export function drawRushSky(g, state, r, reduced) {
  if (reduced) return;
  const stage = state.quickRun.stage;
  const t = state.worldTimeMs / 1000;
  const tint = r.slow ? '#57ccff' : skies[stage - 1];
  g.save();
  g.globalCompositeOperation = 'lighter';
  const energy = Math.max(r.slow / 950, r.surge / 440);
  const p = state.player;
  if (energy) {
    glow(g, p.x + 12, p.y + 12, 136, tint, 0.31 * energy);
    for (let i = 0; i < 4; i++) glow(g, i % 2 * 800, (i >> 1) * 600, 280, tint, 0.48 * energy);
  }
  // Fireflies, droplets, embers and orbital dust share a frozen world clock.
  for (let i = 0; i < 32; i++) {
    const u = (i * 0.413 + t * (0.04 + 0.014 * (i % 4))) % 1;
    const a = u * 6.28 + i;
    let x = (i * 233 + 62 + 32 * Math.sin(a)) % 800, y = 600 * (1 - u);
    if (stage === 2) y = 600 - y;
    if (stage === 4) {
      x = 400 + (i * 8 + 181) * Math.cos(a);
      y = 300 + (i * 6 + 135) * Math.sin(a);
    }
    g.globalAlpha = Math.sin(u * 3.14) * (0.36 + energy * 0.49);
    g.fillStyle = tint;
    g.fillRect(Math.round(x), Math.round(y), 1 + i % 3, stage === 2 ? 6 : 2);
    if (!(i % 5)) diamond(g, x, y, 1, 5, tint);
  }
  g.restore();
}

export function drawRushImpacts(renderer, r, p, reduced) {
  for (const e of r.effects) impact(renderer, e, p, reduced);
}

export function drawCrown(g, y, fraction) {
  g.save();
  g.translate(0, y);
  g.fillStyle = '#4e2333';
  g.fillRect(-13, -10, 26, 13);
  for (const i of [-1, 0, 1]) {
    diamond(g, i * 9, i ? -6 : -9, 6, 9, '#ffb629');
    diamond(g, i * 9, i ? -9 : -12, 3, 5, '#fff79b');
  }
  g.fillStyle = '#ffdc52';
  g.fillRect(-12, 0, 24, 2);
  g.fillStyle = '#ff7f26';
  g.fillRect(-12, 0, Math.ceil(24 * fraction), 2);
  diamond(g, 0, -3, 4, 4, '#ee356c');
  g.restore();
}

function burst(g, u, color, count, reach) {
  g.save();
  g.globalAlpha = (1 - u) ** 0.6;
  for (let i = 0; i < count; i++) {
    g.rotate(2.4);
    const d = 14 + reach * (0.4 + i % 5 * 0.16) * Math.sqrt(u);
    diamond(g, d, 0, 6 + i % 3 * 5, 1 + i % 3, i % 4 ? color : '#fff9da');
  }
  g.restore();
}

// Branches are deterministic so the bolt holds its shape through hit-stop.
function bolt(g, x, y, width, seed) {
  g.beginPath();
  g.moveTo(0, 0);
  for (let i = 1; i <= 10; i++) {
    const d = i === 10 ? 0 : Math.sin(i * 43 + seed) * 0.067;
    const ax = x * i / 10 + y * d, ay = y * i / 10 - x * d;
    g.lineTo(ax, ay);
    if (i === 3 || i === 6) {
      g.lineTo(ax + y * d * 3, ay - x * d * 3 + y * 0.08);
      g.lineTo(ax + y * d * 2, ay - x * d * 2 + y * 0.16);
      g.moveTo(ax, ay);
    }
  }
  for (const [n, c] of [[3, '#673cb076'], [1, '#917aff'], [0.42, '#dffbff']]) {
    g.lineWidth = n * width;
    g.strokeStyle = c;
    g.stroke();
  }
}

function impact(renderer, e, player, reduced) {
  const g = renderer.ctx;
  const u = 1 - e.left / 440;
  const color = tones[e.style];
  g.save();
  g.translate(e.x, e.y);
  g.globalCompositeOperation = 'lighter';
  const alpha = (1 - u) * (reduced ? 0.44 : 0.91);
  if (!reduced) glow(g, 0, 0, 107, color, alpha * 0.38);
  g.globalAlpha = alpha;
  if (e.style === 0) {
    // A golden core punches through a red mantle, then a ring peels away.
    g.save();
    g.scale(1, 0.58 + 0.42 * u);
    for (let i = 0; i < 3; i++) {
      g.strokeStyle = ['#f63a21', '#ff8223', '#ffefa6'][i];
      g.lineWidth = [17, 8, 2][i] * (1 - u);
      g.beginPath();
      g.arc(0, 0, 12 + 133 * Math.sqrt(u) - i * 5, 0, 7);
      g.stroke();
    }
    g.restore();
    if (!reduced) {
      g.rotate(0.54);
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 18; i++) {
        const x = Math.sin(i * 13) * 38, h = (46 + (i * 87) % 108) * (1 - u);
        diamond(g, x, -h, 6 + i % 6, h, i % 3 ? '#ed4f2b' : '#ffad2c');
        diamond(g, x, -h * 0.7, 5, h * 0.72, '#ffce42');
        diamond(g, x, -h * 2.2, 2, 5, '#ffa250');
      }
      diamond(g, 0, -68 * (1 - u), 23, 96 * (1 - u), '#fff3b4');
    }
  } else if (e.style === 2) {
    const x = (e.sx - e.x) * (1 - u), y = (e.sy - e.y) * (1 - u) + e.side * (57 + 46 * Math.sin(u * Math.PI));
    g.save();
    g.translate(x, y);
    g.scale(1.14, 1.14);
    renderer.characterSprites.draw(g, { ...player, x: -12, y: -12, facingX: x > 0 ? -1 : 1, pose: 'shoot' },
      { kind: 'player', id: 'hunter', weaponId: player.weaponId, scale: 1.28, offsetY: 12 });
    g.restore();
    for (const [n, c] of [[16, '#1c7287'], [7, '#2febc4'], [2, '#edffff']]) {
      g.strokeStyle = c;
      g.lineWidth = n;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x * 0.45, y * 1.35, -x * 0.08, -e.side * 30);
      g.stroke();
    }
  } else if (e.style === 1) {
    g.globalAlpha *= (1 - u) ** 2;
    for (const i of (reduced ? [0] : [-1, 0, 1])) bolt(g, i * 103 + e.side * 42, -Math.min(252, e.y - 46), i ? 1.5 : 5, i * 13 + e.side);
  } else {
    bolt(g, e.sx - e.x, e.sy - e.y, 3, 16);
  }
  if (!reduced) burst(g, u, color, e.style === 0 ? 25 : 13, e.style === 0 ? 152 : 84);
  g.restore();
}

export function drawRush(renderer, r, p, reduced, boss) {
  const g = renderer.ctx;
  g.save();
  if (r.treasure) {
    const v = (r.treasure.left / 380) ** 0.5;
    const x = (p.x + 12) * (1 - v) + r.treasure.x * v;
    const y = (p.y + 12) * (1 - v) + r.treasure.y * v - 65 * Math.sin(Math.PI * v);
    if (!reduced) glow(g, x, y, 36, '#ffbe30', 1);
    g.globalAlpha = 1;
    diamond(g, x, y, 12, 19, '#ff913d');
    diamond(g, x, y, 9, 15, '#fff362');
    diamond(g, x, y, 6, 9, '#ffffff');
  }
  if (r.slow && !reduced) {
    g.save();
    g.translate(p.x + 12, p.y + 12);
    g.globalCompositeOperation = 'lighter';
    burst(g, 1 - r.slow / 950, '#6bddff', 22, 132);
    g.restore();
  }
  if (r.title) {
    const y = boss ? 79 : 31;
    g.font = 'bold 19px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.globalAlpha = Math.min(1, r.titleMs / 170);
    g.lineWidth = 5;
    g.strokeStyle = '#080f21';
    g.strokeText?.(r.title, 400, y);
    g.fillStyle = r.surge ? '#fff3bc' : '#ffdf8c';
    g.fillText(r.title, 400, y);
  }
  g.restore();
}
