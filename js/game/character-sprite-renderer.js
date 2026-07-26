import {
  CHARACTER_ANIMATION_SPECS,
  getCharacterAnimationSpec,
  resolveCharacterAnimationFrame
} from './character-animation-data.js';

export class CharacterSpriteRenderer {
  constructor(
    imageFactory = createImage,
    warningSink = (message) => console.warn(message)
  ) {
    this.images = new Map();
    for (const spec of Object.values(CHARACTER_ANIMATION_SPECS)) {
      this.images.set(spec.key, imageFactory(spec.image));
    }
    this.warningSink = warningSink;
    this.warned = new Set();
  }

  draw(ctx, entity, subject) {
    const spec = getCharacterAnimationSpec(subject);
    if (!spec) return false;

    const image = this.images.get(spec.key);
    if (!image || !image.complete) return false;

    if (image.naturalWidth <= 0) {
      if (!this.warned.has(spec.key)) {
        this.warningSink(`Character atlas ${spec.key} failed to load: ${spec.image}`);
        this.warned.add(spec.key);
      }
      return false;
    }

    const frame = resolveCharacterAnimationFrame({
      ...subject,
      state: entity.visual?.state ?? 'idle',
      elapsedMs: entity.visual?.elapsedMs ?? 0
    });
    const anchorX = Math.round(entity.x + entity.width / 2);
    const anchorY = Math.round(entity.y + entity.height);
    const facingX = entity.visual?.facingX ?? entity.facingX ?? 1;
    const scale = Number.isFinite(subject.scale) && subject.scale > 0 ? subject.scale : 1;
    const drawWidth = Math.max(1, Math.round(frame.drawWidth * scale));
    const drawHeight = Math.max(1, Math.round(frame.drawHeight * scale));
    const drawX = -Math.round(frame.anchor.x * scale);
    const drawY = -Math.round(frame.anchor.y * scale);

    ctx.save();
    try {
      ctx.translate(anchorX, anchorY);
      if (facingX < 0) ctx.scale(-1, 1);
      ctx.drawImage(
        image,
        frame.sourceX,
        frame.sourceY,
        frame.sourceWidth,
        frame.sourceHeight,
        drawX,
        drawY,
        drawWidth,
        drawHeight
      );
    } finally {
      ctx.restore();
    }
    return true;
  }
}

function createImage(source) {
  if (typeof globalThis.Image !== 'function') return null;

  const image = new globalThis.Image();
  image.src = source;
  return image;
}
