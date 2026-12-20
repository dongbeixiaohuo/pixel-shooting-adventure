import {
  getBattlefieldBackground,
  getBackgroundAnimation
} from './battlefield-background-data.js';

const AMBIENT_ANCHORS = Object.freeze([
  [42, 46], [92, 250], [142, 34], [188, 270], [238, 45], [286, 254],
  [344, 64], [360, 214], [72, 190], [320, 154], [166, 78], [254, 224],
  [118, 238], [304, 92], [214, 54], [38, 148]
]);

const MOTION_DRAWERS = Object.freeze({
  pollen_drift: drawPollenDrift,
  life_afterimage: drawLifeAfterimages,
  solar_dust: drawSolarDust,
  heat_shimmer: drawHeatShimmer,
  anchor_echo: drawAnchorEchoes,
  memory_current: drawMemoryCurrent,
  polar_stardust: drawPolarStardust,
  gate_shift: drawGateShift,
  entropy_cinders: drawEntropyCinders,
  protocol_scan: drawProtocolScan,
  null_shards: drawNullShards
});

export const SUPPORTED_BACKGROUND_MOTIONS = Object.freeze(Object.keys(MOTION_DRAWERS));

export class BattlefieldBackgroundRenderer {
  constructor(imageFactory = createImage) {
    this.images = new Map();
    this.imageFactory = imageFactory;
  }

  preload(level) {
    const scene = getBattlefieldBackground(level);
    if (!scene) return null;
    if (!this.images.has(scene.asset)) this.images.set(scene.asset, this.imageFactory(scene.asset));
    return this.images.get(scene.asset);
  }

  isReady(level) {
    const image = this.preload(level);
    return !image || image.complete;
  }

  // The four destinations share one atlas. Decode it on short-run entry only.
  prepare(state) {
    if (state.quickRun && !state.quickRun.challenge) {
      this.realms ??= this.imageFactory('assets/backgrounds/quick-realms.webp');
      if (this.realms && !this.realms.complete) return false;
      if (this.realms?.naturalWidth) return true;
    }
    this.preload(state.nextSceneLevel ?? state.level + 1);
    return this.isReady(state.level);
  }

  draw(ctx, state, width, height, landscape) {
    if (state.quickRun && !state.quickRun.challenge && this.realms?.naturalWidth) {
      const tile = state.quickRun.stage - 1;
      const w = this.realms.naturalWidth / 2, h = this.realms.naturalHeight / 2;
      const x = (tile % 2) * w + 2, y = Math.floor(tile / 2) * h + 2;
      if (!landscape?.draw(ctx, this.realms, x, y, w - 4, h - 4, width, height)) {
        ctx.drawImage(this.realms, x, y, w - 4, h - 4, 0, 0, width, height);
      }
      if (!state.presentation?.reduceBackgroundMotion) {
        drawRealmMotes(ctx, tile, state.worldTimeMs / 1000, width, height);
      }
      return true;
    }
    const scene = getBattlefieldBackground(state.level);
    if (!scene) return false;

    const image = this.preload(state.level);
    this.preload(state.nextSceneLevel ?? state.level + 1);
    if (!image?.complete || image.naturalWidth <= 0) return false;
    if (!landscape?.draw(ctx, image, 0, 0, image.naturalWidth, image.naturalHeight, width, height)) {
      ctx.drawImage(image, 0, 0, width, height);
    }

    const backgroundTime = state.presentation?.reduceBackgroundMotion ? 0 : state.worldTimeMs;
    const animation = getBackgroundAnimation(scene, backgroundTime, state.boss?.phase);
    drawEdgePulse(ctx, scene, animation, width, height);
    MOTION_DRAWERS[scene.motion](ctx, scene, animation, width, height);
    if (scene.stage >= 4) drawBossInfluence(ctx, scene, animation, width, height);
    if (scene.bossArena) drawBossArenaPulse(ctx, scene, animation, width, height);
    if (state.runStage === 'hidden_trial') drawHiddenTrialField(ctx, state, width, height);
    return true;
  }
}

function drawRealmMotes(ctx, tile, t, w, h) {
  ctx.save();
  ctx.fillStyle = ['#d2ff77', '#97e4ff', '#ffb160', '#f0afff'][tile];
  for (let i = 0; i < 38; i++) {
    const p = t * (0.55 + i % 4 / 7) + i * 59;
    const x = Math.round((i * 223) % w + 20 * Math.sin(p * 0.8));
    const y = Math.round(h - ((i * 157 + t * (tile === 2 ? 31 : 9)) % h));
    const alpha = 0.32 + Math.sin(p * 2) * 0.29;
    ctx.globalAlpha = alpha * 0.22;
    ctx.fillRect(x - 2, y - 2, 6, 6);
    ctx.globalAlpha = alpha;
    ctx.fillRect(x, y, tile === 1 ? 5 : 2, tile === 2 ? 4 : 2);
  }
  ctx.restore();
}

function drawHiddenTrialField(ctx, state, width, height) {
  const phase = state.presentation?.reduceBackgroundMotion ? 0 : (state.worldTimeMs ?? 0) / 1000;
  const stage = Math.max(1, state.hiddenTrial?.stage ?? 1);
  const seamX = width / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(26, 5, 38, 0.2)';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#f07cff';
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.34;
  ctx.beginPath();
  ctx.moveTo(seamX, 0);
  ctx.lineTo(seamX, height);
  ctx.stroke();

  for (let index = 0; index < 4 + stage; index += 1) {
    const offset = ((phase * (34 + stage * 5) + index * 88) % (height + 120)) - 60;
    const reach = 78 + index * 12 + stage * 8;
    ctx.globalAlpha = 0.1 + (index % 3) * 0.05;
    ctx.beginPath();
    ctx.moveTo(0, offset);
    ctx.lineTo(reach, offset + 34);
    ctx.moveTo(width, offset);
    ctx.lineTo(width - reach, offset + 34);
    ctx.stroke();
  }

  ctx.globalAlpha = 0.18 + stage * 0.04;
  ctx.strokeStyle = '#f7fbff';
  ctx.strokeRect(12 + stage * 3, 12 + stage * 3, width - 24 - stage * 6, height - 24 - stage * 6);
  ctx.restore();
}

function drawEdgePulse(ctx, scene, animation, width, height) {
  const p = scene.palette;
  const sway = animation.structureShift * (8 + scene.stage);
  ctx.save();
  ctx.globalAlpha = 0.06 + animation.pulse * 0.22;
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = scene.stage >= 3 ? 3 : 2;
  for (const [x1, y1, x2, y2] of [
    [0, 64, 120 + sway, 34],
    [width, 78, width - 124 - sway, 42],
    [0, height - 66, 126 - sway, height - 34],
    [width, height - 72, width - 120 + sway, height - 38]
  ]) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPollenDrift(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  ctx.fillStyle = p.accent;
  forEachAmbient(scene, animation, width, height, (x, y, index) => {
    const size = index % 4 === 0 ? 4 : 2;
    ctx.globalAlpha = 0.18 + (index % 3) * 0.08;
    ctx.fillRect(x, y, size, size);
    if (index % 3 === 0) {
      ctx.save();
      ctx.translate(x + 3, y + 2);
      ctx.rotate(animation.structureShift * 0.18 + index * 0.22);
      ctx.fillRect(-5, -1, 10, 2);
      ctx.restore();
    }
  });
  ctx.restore();
}

function drawLifeAfterimages(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  ctx.strokeStyle = p.accent;
  ctx.fillStyle = p.secondary;
  forEachAmbient(scene, animation, width, height, (x, y, index) => {
    const radius = 5 + ((animation.frame + index) % 4) * 3;
    ctx.globalAlpha = 0.08 + scene.stage * 0.018;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    if (index % 3 === 0) ctx.fillRect(x - 2, y - 2, 4, 4);
  }, 0.45);
  ctx.restore();
}

function drawSolarDust(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  ctx.lineWidth = 2;
  for (let index = 0; index < scene.ambientCount; index += 1) {
    const y = 38 + index * (height - 76) / Math.max(1, scene.ambientCount - 1);
    const x = (animation.scanOffset * 8 + index * 97) % (width + 80) - 40;
    ctx.globalAlpha = 0.12 + (index % 3) * 0.06;
    ctx.strokeStyle = index % 4 === 0 ? p.secondary : p.accent;
    ctx.beginPath();
    ctx.moveTo(x - 16, y + 6);
    ctx.lineTo(x + 18, y - 6);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHeatShimmer(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  ctx.strokeStyle = p.accent;
  ctx.fillStyle = p.secondary;
  forEachAmbient(scene, animation, width, height, (x, y, index) => {
    const rise = (y - animation.ambientOffsetY * (1 + index % 2) + height) % height;
    ctx.globalAlpha = 0.12 + (index % 4) * 0.04;
    ctx.beginPath();
    ctx.moveTo(x, rise + 8);
    ctx.lineTo(x + animation.structureShift * 5, rise - 6);
    ctx.stroke();
    if (index % 4 === 0) ctx.fillRect(x - 1, rise - 9, 3, 3);
  }, 0.7);
  ctx.restore();
}

function drawAnchorEchoes(ctx, scene, animation, width, height) {
  const p = scene.palette;
  const anchors = [[92, 88], [width - 92, 92], [104, height - 92], [width - 104, height - 88]];
  ctx.save();
  ctx.strokeStyle = p.accent;
  ctx.fillStyle = p.secondary;
  for (const [index, anchor] of anchors.entries()) {
    const radius = 13 + ((animation.frame + index * 2) % 8) * 3;
    ctx.globalAlpha = 0.07 + scene.stage * 0.02;
    ctx.beginPath();
    ctx.arc(anchor[0], anchor[1], radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.24;
    ctx.fillRect(anchor[0] - 2, anchor[1] - 2, 4, 4);
  }
  ctx.restore();
}

function drawMemoryCurrent(ctx, scene, animation, width, height) {
  const p = scene.palette;
  const points = [[38, 196], [112, 122], [182, 188], [248, 112], [344, 164]];
  ctx.save();
  ctx.strokeStyle = p.accent;
  ctx.fillStyle = p.secondary;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.08 + scene.stage * 0.025;
  ctx.beginPath();
  for (const [index, point] of points.entries()) {
    const x = point[0] + animation.ambientOffsetX * (index % 2 ? -1 : 1);
    const y = point[1] + animation.structureShift * 8;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  for (const [index, point] of points.entries()) {
    const x = point[0] + animation.ambientOffsetX * (index % 2 ? -1 : 1);
    const y = point[1] + animation.structureShift * 8;
    drawCanvasDiamond(ctx, x, y, 4 + index % 2);
  }
  ctx.restore();
}

function drawPolarStardust(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  for (let index = 0; index < scene.ambientCount; index += 1) {
    const x = (index * 83 + animation.scanOffset * 5) % width;
    const top = index % 2 === 0;
    const travel = (animation.ambientOffsetY * (1 + index % 3)) % (height * 0.34);
    const y = top ? 30 + travel : height - 30 - travel;
    ctx.fillStyle = top ? p.accent : p.secondary;
    ctx.globalAlpha = 0.14 + (index % 3) * 0.06;
    drawCanvasDiamond(ctx, x, y, index % 4 === 0 ? 5 : 3);
  }
  ctx.restore();
}

function drawGateShift(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  ctx.fillStyle = p.secondary;
  for (let lane = 0; lane < 4; lane += 1) {
    const y = lane < 2 ? 48 + lane * 42 : height - 48 - (lane - 2) * 42;
    const direction = lane % 2 === 0 ? 1 : -1;
    const offset = direction * animation.scanOffset * 4;
    for (let index = -1; index < 9; index += 1) {
      const x = ((index * 96 + offset) % (width + 96) + width + 96) % (width + 96) - 48;
      ctx.globalAlpha = 0.1 + scene.stage * 0.018;
      ctx.fillRect(x, y, 34, 5);
    }
  }
  ctx.restore();
}

function drawEntropyCinders(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  forEachAmbient(scene, animation, width, height, (x, y, index) => {
    const rise = (y - animation.ambientOffsetY * (1.2 + index % 3 * 0.25) + height) % height;
    ctx.fillStyle = index % 5 === 0 ? p.secondary : index % 3 === 0 ? p.danger : p.accent;
    ctx.globalAlpha = 0.16 + (index % 3) * 0.06;
    ctx.fillRect(x, rise, index % 4 === 0 ? 4 : 2, index % 4 === 0 ? 4 : 3);
  }, 0.8);
  ctx.restore();
}

function drawProtocolScan(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  ctx.globalAlpha = 0.1 + animation.pulse * 0.16;
  ctx.fillStyle = p.secondary;
  const scanY = animation.scanOffset / 96 * height;
  ctx.fillRect(0, scanY, width, 2);
  for (let index = 0; index < scene.ambientCount; index += 1) {
    const anchor = AMBIENT_ANCHORS[index];
    const x = anchor[0] / 400 * width + animation.ambientOffsetX * (index % 2 ? -1 : 1);
    const y = anchor[1] / 300 * height;
    ctx.fillStyle = index % 3 === 0 ? p.accent : index % 3 === 1 ? p.secondary : p.danger;
    ctx.globalAlpha = 0.16;
    ctx.fillRect(Math.round(x), Math.round(y), 4 + index % 3 * 3, 3);
  }
  ctx.restore();
}

function drawNullShards(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  forEachAmbient(scene, animation, width, height, (x, y, index) => {
    ctx.fillStyle = index % 5 === 0 ? p.danger : index % 2 === 0 ? p.accent : p.secondary;
    ctx.globalAlpha = 0.12 + (index % 4) * 0.05;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(animation.structureShift * 0.28 + index * 0.4);
    drawCanvasDiamond(ctx, 0, 0, index % 4 === 0 ? 7 : 4);
    ctx.restore();
  }, 0.55);
  ctx.restore();
}

function drawBossInfluence(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  ctx.globalAlpha = 0.1 + animation.pulse * 0.22;
  ctx.strokeStyle = p.danger;
  ctx.lineWidth = 4;
  const inward = 52 + animation.structureShift * 7;
  for (const y of [height * 0.28, height * 0.72]) {
    ctx.beginPath();
    ctx.moveTo(width, y);
    ctx.lineTo(width - inward, y + (y < height / 2 ? 18 : -18));
    ctx.stroke();
  }
  ctx.restore();
}

function drawBossArenaPulse(ctx, scene, animation, width, height) {
  const p = scene.palette;
  const radius = Math.min(width, height) * 0.382;
  ctx.save();
  ctx.globalAlpha = 0.18 + animation.arenaInfluence * 0.34;
  ctx.strokeStyle = p.secondary;
  ctx.lineWidth = 2 + animation.arenaInfluence * 3;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.08 + animation.arenaInfluence * 0.24;
  ctx.strokeStyle = p.danger;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, radius + 9 + animation.structureShift * 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function forEachAmbient(scene, animation, width, height, callback, verticalSpeed = 0.5) {
  for (let index = 0; index < scene.ambientCount; index += 1) {
    const anchor = AMBIENT_ANCHORS[index];
    const direction = index % 2 === 0 ? 1 : -1;
    const x = anchor[0] * width / 400 + animation.ambientOffsetX * direction;
    const rawY = anchor[1] * height / 300 - animation.ambientOffsetY * (verticalSpeed + index % 3 * 0.1);
    const y = (rawY + height) % height;
    callback(Math.round(x), Math.round(y), index);
  }
}

function drawCanvasDiamond(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.moveTo(x, y - radius);
  ctx.lineTo(x + radius, y);
  ctx.lineTo(x, y + radius);
  ctx.lineTo(x - radius, y);
  ctx.closePath();
  ctx.fill();
}

function createImage(src) {
  if (!globalThis.Image) return null;
  const image = new Image();
  image.src = src;
  return image;
}
