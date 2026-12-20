// Convert screen boxes to the game's axes. Only relative positions are used.
export function gameRect(box, turned) {
  if (!turned) return box;
  return { left: box.top, top: -box.left - box.width, width: box.height, height: box.width };
}

// Extend the scenery, never the simulation. The middle slice is also drawn
// into the normal 800 × 600 canvas so captures still include the background.
export class LandscapeScene {
  constructor(arena) {
    const layer = arena.ownerDocument?.getElementById?.('landscapeScene');
    if (!layer || !globalThis.ResizeObserver) return;
    this.layer = layer;
    this.arena = arena;
    this.dirty = true;
    this.resize = new ResizeObserver(() => { this.dirty = true; });
    this.resize.observe(layer);
    this.resize.observe(arena);
  }

  draw(ctx, image, sx, sy, sw, sh, width, height) {
    if (!this.layer) return false;
    const layer = this.layer;
    if (this.dirty) {
      this.dirty = false;
      const turned = layer.ownerDocument.body.hasAttribute('data-turned');
      const frame = gameRect(layer.getBoundingClientRect(), turned);
      this.active = frame.width > 0 && frame.height > 0;
      this.image = null;
      const box = gameRect(this.arena.getBoundingClientRect(), turned);
      // Compensate for downsampling on phones without changing world coordinates.
      this.boost = this.active && box.width && globalThis.matchMedia?.('(any-pointer: coarse)').matches
        ? Math.min(1, Math.max(0, 790 / box.width - 1)) : 0;
      if (!this.active) return false;
      // Bound memory on very wide displays, independent of device pixel ratio.
      layer.width = Math.min(2048, Math.round(frame.width * 2));
      layer.height = Math.round(layer.width * frame.height / frame.width);
      const scale = layer.width / frame.width;
      this.slice = [(box.left - frame.left) * scale, (box.top - frame.top) * scale, box.width * scale, box.height * scale];
    }
    if (!this.active) return false;
    if (this.image !== image || sx !== this.sx || sy !== this.sy) {
      this.image = image;
      this.sx = sx;
      this.sy = sy;
      const g = layer.getContext('2d');
      const w = layer.width, h = layer.height;
      g.imageSmoothingEnabled = false;
      // Only crop decorative artwork, keeping the playable field unobscured.
      const crop = Math.min(sh, Math.max(sh * 0.69, sw * h / w));
      g.drawImage(image, sx, sy + (sh - crop) / 2, sw, crop, 0, 0, w, h);
      const [left, , span] = this.slice;
      const light = g.createLinearGradient(0, 0, w, 0);
      const inset = Math.max(0, Math.min(0.48, left / w));
      light.addColorStop(0, '#010b18a8');
      light.addColorStop(inset, '#02142238');
      light.addColorStop(0.5, '#00192508');
      light.addColorStop(1 - inset, '#02142238');
      light.addColorStop(1, '#010b18a8');
      g.fillStyle = light;
      g.fillRect(0, 0, w, h);
      // Subtle edge beacons identify the real arena boundary next to the thumbs.
      g.fillStyle = '#99fff599';
      for (const x of [left, left + span]) {
        for (const y of [0.18, 0.5, 0.82]) {
          g.fillRect(x - 1, y * h - 5, 2, 10);
        }
      }
    }
    ctx.drawImage(layer, ...this.slice, 0, 0, width, height);
    return true;
  }
}
