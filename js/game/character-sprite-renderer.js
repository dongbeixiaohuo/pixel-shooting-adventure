import {
  getCharacterAnimationSpec,
  QUICK_THORN_HOUND_VISUAL_ID,
  resolveCharacterAnimationFrame
} from './character-animation-data.js';
import { getChapterWindupPose, resolveQuickHoundAttackPose } from './hostile-visual-system.js';

export class CharacterSpriteRenderer {
  constructor(
    imageFactory = createImage,
    warningSink = (message) => console.warn(message)
  ) {
    this.images = new Map();
    this.imageFactory = imageFactory;
    this.warningSink = warningSink;
    this.warned = new Set();
  }

  measure(subject) {
    const spec = getCharacterAnimationSpec(subject);
    if (!spec) return null;

    return resolveDrawMetrics({
      sourceWidth: spec.frameWidth,
      sourceHeight: spec.frameHeight,
      drawWidth: spec.drawWidth,
      drawHeight: spec.drawHeight,
      anchor: spec.anchor
    }, subject.scale);
  }

  load(spec) {
    if (!this.images.has(spec.key)) this.images.set(spec.key, this.imageFactory(spec.image));
    return this.images.get(spec.key);
  }

  isReady(subject) {
    const spec = getCharacterAnimationSpec(subject);
    const image = spec ? this.load(spec) : null;
    return !spec || !image || image.complete;
  }

  draw(ctx, entity, subject) {
    const spec = getCharacterAnimationSpec(subject);
    if (!spec) return false;

    const image = this.load(spec);
    if (!image || !image.complete) return false;

    if (image.naturalWidth <= 0) {
      if (!this.warned.has(spec.key)) {
        this.warningSink(`Character atlas ${spec.key} failed to load: ${spec.image}`);
        this.warned.add(spec.key);
      }
      return false;
    }

    const actionPose = spec.id === QUICK_THORN_HOUND_VISUAL_ID || spec.id === 'thorn_hound'
      ? resolveQuickHoundAttackPose(entity, spec) : getChapterWindupPose(entity, spec);
    const pose = actionPose ?? entity.visual;
    const frame = resolveCharacterAnimationFrame({
      ...subject,
      state: pose?.state ?? 'idle',
      elapsedMs: pose?.elapsedMs ?? 0
    });
    const anchorX = Math.round(entity.x + entity.width / 2);
    const anchorY = Math.round(entity.y + entity.height + (subject.offsetY ?? 0));
    const facingX = pose?.facingX ?? entity.visual?.facingX ?? entity.facingX ?? 1;
    const nativeFacingX = spec.nativeFacingX ?? 1;
    const metrics = resolveDrawMetrics(frame, subject.scale);

    ctx.save();
    try {
      ctx.translate(anchorX, anchorY);
      if (Math.sign(facingX) !== nativeFacingX) ctx.scale(-1, 1);
      if (pose?.tilt) ctx.rotate(pose.tilt * nativeFacingX);
      ctx.drawImage(
        image,
        frame.sourceX,
        frame.sourceY,
        frame.sourceWidth,
        frame.sourceHeight,
        -metrics.anchorX,
        -metrics.anchorY,
        metrics.drawWidth,
        metrics.drawHeight
      );
    } finally {
      ctx.restore();
    }
    return true;
  }
}

function resolveDrawMetrics(frame, requestedScale) {
  const scale = Number.isFinite(requestedScale) && requestedScale > 0 ? requestedScale : 1;
  const drawWidth = Math.max(1, Math.round(frame.drawWidth * scale));
  const drawHeight = Math.max(1, Math.round(frame.drawHeight * scale));

  return {
    drawWidth,
    drawHeight,
    anchorX: Math.round((frame.anchor.x / frame.sourceWidth) * drawWidth),
    anchorY: Math.round((frame.anchor.y / frame.sourceHeight) * drawHeight)
  };
}

function createImage(source) {
  if (typeof globalThis.Image !== 'function') return null;

  const image = new globalThis.Image();
  image.src = source;
  return image;
}
