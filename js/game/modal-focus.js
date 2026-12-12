const FOCUSABLE = 'button, [href], input, select, textarea, summary, [tabindex]';

export class ModalFocus {
  constructor(root, fallback, doc = document) {
    this.root = root;
    this.fallback = fallback;
    this.doc = doc;
    this.stack = [];
    this.onKeyDown = (event) => {
      const top = this.stack.at(-1);
      if (!top) return;
      // Holding fire across a transition must not scroll a dialog or activate a focused button.
      if (event.code === 'Space' && (event.target === top.panel || (event.repeat && event.target?.tagName === 'BUTTON')
        || (event.target === top.preferred && performance.now() < top.guardUntil))) {
        event.preventDefault();
        return;
      }
      if (event.key === 'Escape' && top.dismiss) {
        event.preventDefault();
        event.stopPropagation();
        top.dismiss();
        return;
      }
      if (event.key !== 'Tab') return;
      const stops = this.stops(top.panel);
      const index = stops.indexOf(this.doc.activeElement);
      if (index < 0 || (event.shiftKey ? index === 0 : index === stops.length - 1)) {
        event.preventDefault();
        (event.shiftKey ? stops.at(-1) : stops[0])?.focus({ preventScroll: true });
        if (!stops.length) top.panel.focus({ preventScroll: true });
      }
    };
    doc.addEventListener('keydown', this.onKeyDown);
  }

  setVisible(panel, visible, preferred, dismiss, guardMs = 0) {
    if (!panel) return;
    panel.classList.toggle('hidden', !visible);
    const index = this.stack.findIndex((entry) => entry.panel === panel);
    if (visible && index >= 0) return;
    if (!visible && index < 0) return;
    if (visible) {
      this.stack.push({ panel, preferred, dismiss, guardUntil: guardMs && performance.now() + guardMs,
        returnTo: this.doc.activeElement });
      this.syncInert();
      this.focusInside();
      return;
    }
    const wasTop = index === this.stack.length - 1;
    const [closed] = this.stack.splice(index, 1);
    // A menu can replace a paused/loot dialog in the same frame.
    for (const entry of this.stack) {
      if (panel.contains?.(entry.returnTo)) entry.returnTo = closed.returnTo;
    }
    this.syncInert();
    if (!wasTop) return;
    const top = this.stack.at(-1);
    if (canFocus(closed.returnTo) && (!top || top.panel.contains(closed.returnTo))) {
      closed.returnTo.focus({ preventScroll: true });
    } else if (top) this.focusInside();
    else this.fallback?.focus({ preventScroll: true });
  }

  syncInert() {
    const panel = this.stack.at(-1)?.panel;
    for (const child of this.root?.children ?? []) child.inert = Boolean(panel && child !== panel);
  }

  stops(panel) {
    return [...(panel.querySelectorAll?.(FOCUSABLE) ?? [])].filter((node) => canFocus(node) && node.tabIndex !== -1);
  }

  focusInside() {
    const top = this.stack.at(-1);
    if (!top) return;
    const node = canFocus(top.preferred) ? top.preferred : this.stops(top.panel)[0] ?? top.panel;
    node.focus?.({ preventScroll: true });
  }
}

function canFocus(node) {
  return Boolean(node && !node.disabled && !node.hidden && node.isConnected !== false
    && !node.closest?.('.hidden, [hidden], [inert]') && node.getClientRects?.().length !== 0);
}
