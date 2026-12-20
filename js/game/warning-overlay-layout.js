import { gameRect } from './landscape-scene.js';

// Page-lifetime presentation cache. Observers only invalidate; combat frames do
// not measure layout again unless the canvas or its covering UI has changed.
export class WarningOverlayLayout {
  constructor(canvas) {
    this.canvas = canvas;
    this.dirty = true;
    this.rects = [];
    const document = canvas.ownerDocument, view = document?.defaultView;
    this.elements = [...(document?.querySelectorAll(
      '.hud, .battle-guidance > *, #messageLine, .mobile-stick, .mobile-control-button') ?? [])];
    this.textElements = new Set(this.elements.filter(element =>
      element.matches?.('#rankedRunStatus, #quickProgress')));
    const invalidate = () => { this.dirty = true; };
    if (view?.ResizeObserver) {
      this.resizeObserver = new view.ResizeObserver(invalidate);
      for (const element of [canvas, canvas.parentElement, ...this.elements].filter(Boolean))
        this.resizeObserver.observe(element);
    }
    const shell = canvas.closest?.('.game-shell') ?? canvas.parentElement;
    if (view?.MutationObserver && shell) {
      this.modeObserver = new view.MutationObserver(invalidate);
      this.modeObserver.observe(shell, { attributes: true,
        attributeFilter: ['data-mode', 'data-menu', 'data-cinematic', 'data-mobile-controls'] });
      // These transparent rows can keep the same box while their painted text changes.
      for (const element of this.textElements) this.modeObserver.observe(element,
        { childList: true, characterData: true, subtree: true });
    }
  }

  read() {
    if (!this.dirty) return this.rects;
    this.dirty = false;
    this.rects = [];
    if (!this.elements.length) return this.rects;
    const turned = this.canvas.ownerDocument?.body?.hasAttribute?.('data-turned');
    const canvas = gameRect(this.canvas.getBoundingClientRect(), turned);
    if (!(canvas.width > 0 && canvas.height > 0)) return this.rects;
    const sx = this.canvas.width / canvas.width, sy = this.canvas.height / canvas.height;
    for (const element of this.elements) {
      let rects;
      if (this.textElements.has(element) && this.canvas.ownerDocument?.createRange) {
        const range = this.canvas.ownerDocument.createRange();
        range.selectNodeContents(element);
        rects = range.getClientRects();
      } else rects = [element.getBoundingClientRect()];
      for (const box of rects) {
        const rect = gameRect(box, turned);
        if (!(rect.width > 0 && rect.height > 0)) continue;
        const x = Math.max(0, (rect.left - canvas.left) * sx);
        const y = Math.max(0, (rect.top - canvas.top) * sy);
        const right = Math.min(this.canvas.width, (rect.left + rect.width - canvas.left) * sx);
        const bottom = Math.min(this.canvas.height, (rect.top + rect.height - canvas.top) * sy);
        if (right > x && bottom > y) this.rects.push({ x, y, width: right - x, height: bottom - y });
      }
    }
    return this.rects;
  }
}
