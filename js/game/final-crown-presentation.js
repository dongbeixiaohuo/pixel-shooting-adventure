import { CROWN, crownWingPose } from './final-crown-system.js';

let loading;
const voices = new WeakMap();
const frames = [[0, 0, 552, 512], [560, 16, 450, 494], [0, 568, 510, 330], [550, 528, 465, 496]];

export function loadFinalCrownAssets() {
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => { image.onload = image.onerror = null; reject(new Error('Crown asset timeout')); }, 10000);
    image.onload = () => { clearTimeout(timer); resolve({ image, draw: drawFinalCrown, play: playCrownCue, stop: stopCrownAudio }); };
    image.onerror = () => { clearTimeout(timer); reject(new Error('Crown atlas unavailable')); };
    image.src = 'assets/sprites/final-crown-atlas.png';
  }).catch(error => { loading = null; throw error; });
  return loading;
}

function sprite(ctx, image, frame, x, y, width, angle = 0) {
  const [sx, sy, sw, sh] = frames[frame], height = width * sh / sw;
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ctx.drawImage(image, sx, sy, sw, sh, -width / 2, -height / 2, width, height);
  ctx.restore();
}

export function drawFinalCrown(ctx, state, layer) {
  const { system, assets } = state.crown, player = state.player;
  if (!assets?.image || player.hidden) return;
  const reduced = state.presentation?.reduceFlashes === true;
  const time = system.clockMs, x = player.x + player.width / 2, y = player.y + player.height / 2;
  const cannon = state.playerProjectiles.find(p => p.crown && p.beam);
  const charge = system.charge ? Math.min(1, (time - system.charge.startedAt) / CROWN.chargeMs) : cannon ? 1 : 0;
  ctx.save(); ctx.imageSmoothingEnabled = false;
  if (layer === 'wings') {
    const heading = system.aim ?? { x: player.facingX < 0 ? -1 : 1, y: 0 };
    ctx.strokeStyle = '#d9c79f'; ctx.lineWidth = 1; ctx.globalAlpha = reduced ? 0.2 : 0.4;
    ctx.beginPath(); ctx.arc(x, y - 10, 44, time / 1600, time / 1600 + Math.PI * 1.5); ctx.stroke();
    ctx.globalAlpha = 0.95;
    sprite(ctx, assets.image, 1, x, y - 29, 25);
    for (let wing = 0; wing < 6; wing++) {
      const point = crownWingPose(player, wing, time, charge * 0.8);
      const angle = Math.atan2(heading.y, heading.x) + (charge ? (wing - 2.5) * 0.06 : Math.sin(time / 450 + wing) * 0.12);
      sprite(ctx, assets.image, 0, point.x, point.y, 41, angle);
    }
    if (system.charge) {
      ctx.globalAlpha = reduced ? 0.4 : 0.8;
      sprite(ctx, assets.image, 1, x + heading.x * 25, y + heading.y * 25, 14 + charge * 24, -time / 150);
    }
  } else {
    for (const projectile of state.playerProjectiles) {
      if (!projectile.crown) continue;
      if (projectile.beam) {
        const alpha = Math.min(1, projectile.lifeMs / 40);
        ctx.lineCap = 'round';
        // The bright 12px core is the damaging line. The wider aura is transparent decoration.
        for (const [width, color, opacity] of [[26, '#267bbc', reduced ? 0.12 : 0.2], [18, '#29cdff', 0.45], [12, '#d7ffff', 0.94], [3, '#fff9dc', 1]]) {
          ctx.lineWidth = width; ctx.strokeStyle = color; ctx.globalAlpha = alpha * opacity;
          ctx.beginPath(); ctx.moveTo(projectile.startX, projectile.startY); ctx.lineTo(projectile.endX, projectile.endY); ctx.stroke();
        }
        ctx.globalAlpha = alpha;
        sprite(ctx, assets.image, 3, projectile.startX, projectile.startY, reduced ? 38 : 54, projectile.angle);
      } else {
        if (!reduced) for (let i = 1; i < projectile.trail.length; i++) {
          ctx.strokeStyle = i % 2 ? '#b58aff' : '#75edff'; ctx.lineWidth = i * 0.5;
          ctx.globalAlpha = 0.08 + i * 0.08;
          ctx.beginPath(); ctx.moveTo(projectile.trail[i - 1].x, projectile.trail[i - 1].y); ctx.lineTo(projectile.trail[i].x, projectile.trail[i].y); ctx.stroke();
        }
        ctx.globalAlpha = Math.min(1, projectile.lifeMs / 100);
        sprite(ctx, assets.image, 2, projectile.x + 5, projectile.y + 5, 27, projectile.angle);
      }
    }
    for (let i = 0; i < system.shards.length; i++) {
      const shard = system.shards[i];
      if (reduced && i % 3) continue;
      ctx.globalAlpha = shard.lifeMs / shard.maxLifeMs;
      if (shard.burst) sprite(ctx, assets.image, 3, shard.originX, shard.originY,
        (shard.cannon ? 58 : 37) * (0.7 + shard.lifeMs / shard.maxLifeMs * 0.3), shard.angle * 0.1);
      sprite(ctx, assets.image, 2, shard.x, shard.y, shard.cannon ? 10 : 7, shard.angle);
    }
  }
  ctx.restore();
}

export function stopCrownAudio(audio) {
  for (const node of voices.get(audio)?.nodes ?? []) { try { node.stop(); } catch { /* Already ended. */ } }
  voices.get(audio)?.nodes.clear();
}

export function playCrownCue(audio, kind, index = 0) {
  const ctx = audio?.context;
  if (!audio?.enabled || !ctx || ctx.state === 'suspended') return false;
  let state = voices.get(audio);
  if (!state) { state = { nodes: new Set(), lastImpact: -Infinity }; voices.set(audio, state); }
  const now = ctx.currentTime;
  if (kind === 'impact' && now - state.lastImpact < 0.07) return false;
  if (kind === 'impact') state.lastImpact = now;
  const layers = kind === 'cannon' ? [[90, 38, 0.18, 0.13, 'triangle'], [720, 110, 0.13, 0.055, 'sawtooth'], [1680, 480, 0.2, 0.032, 'sine']]
    : kind === 'charge' ? [[240, 1320, 0.12, 0.065, 'sine'], [480, 2640, 0.12, 0.025, 'triangle']]
      : kind === 'impact' ? [[1800, 410, 0.09, 0.038, 'triangle'], [2720, 680, 0.14, 0.023, 'sine']]
        : [[660 + index * 110, 1100 + index * 100, 0.065, 0.028, 'sine'], [1440 + index * 90, 490, 0.1, 0.018, 'triangle']];
  try {
    for (const [from, to, duration, volume, type] of layers) {
      if (state.nodes.size >= 24) break;
      const oscillator = ctx.createOscillator(), gain = ctx.createGain();
      oscillator.type = type; oscillator.frequency.setValueAtTime(from, now);
      oscillator.frequency.exponentialRampToValueAtTime(to, now + duration);
      gain.gain.setValueAtTime(0.001, now); gain.gain.linearRampToValueAtTime(volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      oscillator.connect(gain); gain.connect(ctx.destination);
      state.nodes.add(oscillator);
      oscillator.onended = () => { state.nodes.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(now); oscillator.stop(now + duration + 0.01);
    }
    return true;
  } catch { return false; }
}
