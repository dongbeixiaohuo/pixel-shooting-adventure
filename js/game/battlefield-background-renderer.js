import {
  BATTLEFIELD_BACKGROUND_KITS,
  getBattlefieldBackground,
  getBackgroundAnimation
} from './battlefield-background-data.js';

const SPORE_ANCHORS = Object.freeze([
  [42, 46], [92, 250], [142, 34], [188, 270], [238, 45], [286, 254],
  [344, 64], [360, 214], [72, 190], [320, 154], [166, 78], [254, 224]
]);

export class BattlefieldBackgroundRenderer {
  constructor(imageFactory = createImage) {
    this.images = new Map();
    for (const kit of Object.values(BATTLEFIELD_BACKGROUND_KITS)) {
      for (const scene of kit.stages) {
        this.images.set(scene.asset, imageFactory(scene.asset));
      }
    }
  }

  draw(ctx, state, width, height) {
    const scene = getBattlefieldBackground(state.level);
    if (!scene) return false;

    const image = this.images.get(scene.asset);
    if (image?.complete && image.naturalWidth > 0) {
      ctx.drawImage(image, 0, 0, width, height);
    } else {
      drawLoadingFallback(ctx, width, height, scene.stage);
    }

    const animation = getBackgroundAnimation(scene, state.worldTimeMs, state.boss?.phase);
    drawSapBreath(ctx, scene, animation, width, height);
    drawSpores(ctx, scene, animation, width, height);
    drawEdgeLeaves(ctx, scene, animation, width, height);
    if (scene.stage >= 4) drawCrownInfluence(ctx, scene, animation, width, height);
    if (scene.bossArena) drawBossArenaPulse(ctx, scene, animation, width, height);
    return true;
  }
}

function drawLoadingFallback(ctx, width, height, stage) {
  ctx.fillStyle = '#061319';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#0b211c';
  for (let y = 0; y < height; y += 24) {
    for (let x = (y / 24) % 2 === 0 ? 0 : 24; x < width; x += 48) {
      ctx.fillRect(x, y, 24, 24);
    }
  }
  ctx.fillStyle = stage >= 4 ? '#12231f' : '#102823';
  ctx.fillRect(0, height * 0.42, width, height * 0.16);
}

function drawSapBreath(ctx, scene, animation, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.08 + animation.sapPulse * 0.28;
  ctx.strokeStyle = scene.accent;
  ctx.lineWidth = scene.stage >= 3 ? 3 : 2;
  ctx.shadowBlur = scene.stage >= 3 ? 12 : 4;
  ctx.shadowColor = scene.accent;
  const sway = animation.vineSway * 10;
  const paths = [
    [0, 64, 120 + sway, 34],
    [width, 78, width - 124 - sway, 42],
    [0, height - 66, 126 - sway, height - 34],
    [width, height - 72, width - 120 + sway, height - 38]
  ];
  for (const [x1, y1, x2, y2] of paths) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSpores(ctx, scene, animation, width, height) {
  ctx.save();
  ctx.fillStyle = scene.accent;
  ctx.shadowColor = scene.accent;
  ctx.shadowBlur = scene.stage >= 3 ? 8 : 4;
  for (let index = 0; index < scene.ambientCount; index += 1) {
    const anchor = SPORE_ANCHORS[index];
    const direction = index % 2 === 0 ? 1 : -1;
    const x = (anchor[0] * width / 400) + animation.sporeOffsetX * direction;
    const rawY = anchor[1] * height / 300 - animation.sporeOffsetY * (0.35 + index % 3 * 0.12);
    const y = (rawY + height) % height;
    const size = index % 4 === 0 ? 4 : 2;
    ctx.globalAlpha = 0.18 + (index % 3) * 0.08 + scene.stage * 0.015;
    ctx.fillRect(Math.round(x), Math.round(y), size, size);
  }
  ctx.restore();
}

function drawEdgeLeaves(ctx, scene, animation, width, height) {
  const positions = [44, 126, 224, 338, 452, 566, 694, 764];
  ctx.save();
  ctx.globalAlpha = 0.16 + scene.stage * 0.025;
  ctx.fillStyle = scene.stage >= 4 ? '#ff9a54' : '#65e7a0';
  for (const [index, position] of positions.entries()) {
    const drift = (animation.leafFrame * 5 + index * 19) % 38;
    const x = (position + drift) % width;
    const y = index % 2 === 0 ? 42 + index * 3 : height - 50 - index * 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((index % 3 - 1) * 0.28 + animation.vineSway * 0.08);
    ctx.fillRect(-5, -1, 10, 2);
    ctx.restore();
  }
  ctx.restore();
}

function drawCrownInfluence(ctx, scene, animation, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.12 + animation.sapPulse * 0.18;
  ctx.strokeStyle = scene.stage === 5 ? '#ff6f5c' : '#ff9a54';
  ctx.lineWidth = 4;
  ctx.shadowBlur = 10;
  ctx.shadowColor = ctx.strokeStyle;
  const inward = 52 + animation.vineSway * 6;
  for (const y of [height * 0.28, height * 0.72]) {
    ctx.beginPath();
    ctx.moveTo(width, y);
    ctx.lineTo(width - inward, y + (y < height / 2 ? 18 : -18));
    ctx.stroke();
  }
  ctx.restore();
}

function drawBossArenaPulse(ctx, scene, animation, width, height) {
  const radius = Math.min(width, height) * 0.382;
  ctx.save();
  ctx.globalAlpha = 0.2 + animation.arenaInfluence * 0.32;
  ctx.strokeStyle = scene.accent;
  ctx.lineWidth = 2 + animation.arenaInfluence * 3;
  ctx.shadowBlur = 16;
  ctx.shadowColor = scene.accent;
  ctx.setLineDash([16, 24]);
  ctx.lineDashOffset = -animation.leafFrame * 4;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.globalAlpha = 0.1 + animation.arenaInfluence * 0.24;
  ctx.strokeStyle = '#ff6f5c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, radius + 9 + animation.vineSway * 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function createImage(src) {
  if (!globalThis.Image) return null;
  const image = new Image();
  image.src = src;
  return image;
}
