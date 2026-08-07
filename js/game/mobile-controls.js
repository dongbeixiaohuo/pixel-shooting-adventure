export class MobileControls {
  constructor(root, input, options = {}) {
    this.root = root;
    this.input = input;
    this.eventTarget = options.eventTarget ?? globalThis.window;
    this.documentTarget = options.documentTarget ?? globalThis.document;
    this.joystick = root?.querySelector?.('[data-mobile-joystick]') ?? null;
    this.knob = root?.querySelector?.('.mobile-stick-knob') ?? null;
    this.joystickPointerId = null;
    this.buttonPointers = new Map();
    this.listeners = [];
    this.attach();
  }

  attach() {
    if (this.joystick) {
      this.listen(this.joystick, 'pointerdown', (event) => {
        if (this.joystickPointerId !== null) return;
        event.preventDefault?.();
        this.joystickPointerId = getPointerId(event);
        capturePointer(this.joystick, event.pointerId);
        this.updateJoystick(event);
      });
      this.listen(this.joystick, 'pointermove', (event) => {
        if (this.joystickPointerId !== getPointerId(event)) return;
        event.preventDefault?.();
        this.updateJoystick(event);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        this.listen(this.joystick, type, (event) => {
          if (this.joystickPointerId !== getPointerId(event)) return;
          event.preventDefault?.();
          this.resetJoystick();
        });
      }
    }

    for (const button of this.root?.querySelectorAll?.('[data-input-code]') ?? []) {
      const code = button.dataset.inputCode;
      this.listen(button, 'pointerdown', (event) => {
        event.preventDefault?.();
        const pointerId = getPointerId(event);
        if (this.buttonPointers.has(pointerId)) return;
        this.buttonPointers.set(pointerId, code);
        capturePointer(button, event.pointerId);
        this.input.setVirtualButton(code, true);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        this.listen(button, type, (event) => {
          const pointerId = getPointerId(event);
          if (this.buttonPointers.get(pointerId) !== code) return;
          event.preventDefault?.();
          this.buttonPointers.delete(pointerId);
          if (![...this.buttonPointers.values()].includes(code)) {
            this.input.setVirtualButton(code, false);
          }
        });
      }
    }

    this.listen(this.eventTarget, 'blur', () => this.releaseAll());
    this.listen(this.documentTarget, 'visibilitychange', () => {
      if (this.documentTarget?.visibilityState === 'hidden') this.releaseAll();
    });
  }

  updateJoystick(event) {
    const rect = this.joystick.getBoundingClientRect();
    const movement = normalizeJoystickVector(event.clientX, event.clientY, rect);
    this.input.setVirtualMovement(movement.x, movement.y);
    const travel = Math.max(0, Math.min(rect.width, rect.height) / 2 - 28);
    this.knob?.style?.setProperty('--stick-x', `${Math.round(movement.x * travel)}px`);
    this.knob?.style?.setProperty('--stick-y', `${Math.round(movement.y * travel)}px`);
  }

  resetJoystick() {
    this.joystickPointerId = null;
    this.input.setVirtualMovement(0, 0);
    this.knob?.style?.setProperty('--stick-x', '0px');
    this.knob?.style?.setProperty('--stick-y', '0px');
  }

  releaseAll() {
    this.joystickPointerId = null;
    this.buttonPointers.clear();
    this.input.releaseVirtualControls();
    this.knob?.style?.setProperty('--stick-x', '0px');
    this.knob?.style?.setProperty('--stick-y', '0px');
  }

  listen(target, type, handler) {
    target?.addEventListener?.(type, handler, { passive: false });
    this.listeners.push([target, type, handler]);
  }

  destroy() {
    this.releaseAll();
    for (const [target, type, handler] of this.listeners) {
      target?.removeEventListener?.(type, handler);
    }
    this.listeners = [];
  }
}

export function normalizeJoystickVector(clientX, clientY, rect, deadZone = 0.12) {
  const radius = Math.max(1, Math.min(rect.width, rect.height) / 2);
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const rawX = (clientX - centerX) / radius;
  const rawY = (clientY - centerY) / radius;
  const magnitude = Math.hypot(rawX, rawY);
  if (!Number.isFinite(magnitude) || magnitude <= deadZone) return { x: 0, y: 0 };
  const scaledMagnitude = Math.min(1, (magnitude - deadZone) / (1 - deadZone));
  return {
    x: rawX / magnitude * scaledMagnitude,
    y: rawY / magnitude * scaledMagnitude
  };
}

function getPointerId(event) {
  return event?.pointerId ?? 'primary';
}

function capturePointer(element, pointerId) {
  if (!Number.isFinite(pointerId) || !element?.setPointerCapture) return;
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Synthetic events and already-cancelled touches have no capturable pointer.
  }
}
