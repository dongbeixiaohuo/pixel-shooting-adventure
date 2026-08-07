import {
  BATTLEFIELD_BACKGROUND_KITS,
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
    for (const kit of Object.values(BATTLEFIELD_BACKGROUND_KITS)) {
      for (const scene of kit.stages) this.images.set(scene.asset, imageFactory(scene.asset));
    }
  }

  draw(ctx, state, width, height) {
    const scene = getBattlefieldBackground(state.level);
    if (!scene) return false;

    const image = this.images.get(scene.asset);
    if (image?.complete && image.naturalWidth > 0) ctx.drawImage(image, 0, 0, width, height);
    else drawLoadingFallback(ctx, width, height, scene);

    const animation = getBackgroundAnimation(scene, state.worldTimeMs, state.boss?.phase);
    drawEdgePulse(ctx, scene, animation, width, height);
    MOTION_DRAWERS[scene.motion](ctx, scene, animation, width, height);
    if (scene.stage >= 4) drawBossInfluence(ctx, scene, animation, width, height);
    if (scene.bossArena) drawBossArenaPulse(ctx, scene, animation, width, height);
    if (state.runStage === 'hidden_trial') drawHiddenTrialField(ctx, state, width, height);
    return true;
  }
}

function drawHiddenTrialField(ctx, state, width, height) {
  const phase = (state.worldTimeMs ?? 0) / 1000;
  const stage = Math.max(1, state.hiddenTrial?.stage ?? 1);
  const seamX = width / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(26, 5, 38, 0.2)';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#f07cff';
  ctx.shadowColor = '#f07cff';
  ctx.shadowBlur = 10;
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

function drawLoadingFallback(ctx, width, height, scene) {
  const p = scene.palette;
  ctx.fillStyle = p.dark;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = p.base;
  for (let y = 0; y < height; y += 24) {
    for (let x = (y / 24) % 2 === 0 ? 0 : 24; x < width; x += 48) ctx.fillRect(x, y, 24, 24);
  }
  ctx.fillStyle = p.quiet;
  ctx.fillRect(0, height * 0.42, width, height * 0.16);
}

function drawEdgePulse(ctx, scene, animation, width, height) {
  const p = scene.palette;
  const sway = animation.structureShift * (8 + scene.stage);
  ctx.save();
  ctx.globalAlpha = 0.06 + animation.pulse * 0.22;
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = scene.stage >= 3 ? 3 : 2;
  ctx.shadowBlur = scene.stage >= 3 ? 10 : 4;
  ctx.shadowColor = p.accent;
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
  ctx.shadowColor = p.accent;
  ctx.shadowBlur = scene.stage >= 3 ? 8 : 4;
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
  ctx.shadowBlur = 8;
  ctx.shadowColor = p.accent;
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
  ctx.shadowBlur = 8;
  for (let index = 0; index < scene.ambientCount; index += 1) {
    const y = 38 + index * (height - 76) / Math.max(1, scene.ambientCount - 1);
    const x = (animation.scanOffset * 8 + index * 97) % (width + 80) - 40;
    ctx.globalAlpha = 0.12 + (index % 3) * 0.06;
    ctx.strokeStyle = index % 4 === 0 ? p.secondary : p.accent;
    ctx.shadowColor = ctx.strokeStyle;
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
  ctx.shadowBlur = 9;
  ctx.shadowColor = p.accent;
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
  ctx.shadowBlur = 8;
  ctx.shadowColor = p.accent;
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
  ctx.shadowBlur = 8;
  ctx.shadowColor = p.accent;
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
  ctx.shadowBlur = 8;
  for (let index = 0; index < scene.ambientCount; index += 1) {
    const x = (index * 83 + animation.scanOffset * 5) % width;
    const top = index % 2 === 0;
    const travel = (animation.ambientOffsetY * (1 + index % 3)) % (height * 0.34);
    const y = top ? 30 + travel : height - 30 - travel;
    ctx.fillStyle = top ? p.accent : p.secondary;
    ctx.shadowColor = ctx.fillStyle;
    ctx.globalAlpha = 0.14 + (index % 3) * 0.06;
    drawCanvasDiamond(ctx, x, y, index % 4 === 0 ? 5 : 3);
  }
  ctx.restore();
}

function drawGateShift(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  ctx.fillStyle = p.secondary;
  ctx.shadowBlur = 6;
  ctx.shadowColor = p.secondary;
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
  ctx.shadowBlur = 10;
  forEachAmbient(scene, animation, width, height, (x, y, index) => {
    const rise = (y - animation.ambientOffsetY * (1.2 + index % 3 * 0.25) + height) % height;
    ctx.fillStyle = index % 5 === 0 ? p.secondary : index % 3 === 0 ? p.danger : p.accent;
    ctx.shadowColor = ctx.fillStyle;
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
  ctx.shadowBlur = 7;
  for (let index = 0; index < scene.ambientCount; index += 1) {
    const anchor = AMBIENT_ANCHORS[index];
    const x = anchor[0] / 400 * width + animation.ambientOffsetX * (index % 2 ? -1 : 1);
    const y = anchor[1] / 300 * height;
    ctx.fillStyle = index % 3 === 0 ? p.accent : index % 3 === 1 ? p.secondary : p.danger;
    ctx.shadowColor = ctx.fillStyle;
    ctx.globalAlpha = 0.16;
    ctx.fillRect(Math.round(x), Math.round(y), 4 + index % 3 * 3, 3);
  }
  ctx.restore();
}

function drawNullShards(ctx, scene, animation, width, height) {
  const p = scene.palette;
  ctx.save();
  ctx.shadowBlur = 10;
  forEachAmbient(scene, animation, width, height, (x, y, index) => {
    ctx.fillStyle = index % 5 === 0 ? p.danger : index % 2 === 0 ? p.accent : p.secondary;
    ctx.shadowColor = ctx.fillStyle;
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
  ctx.shadowBlur = 10;
  ctx.shadowColor = p.danger;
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
  ctx.shadowBlur = 16;
  ctx.shadowColor = p.secondary;
  ctx.setLineDash([16, 24]);
  ctx.lineDashOffset = -animation.frame * 4;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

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
