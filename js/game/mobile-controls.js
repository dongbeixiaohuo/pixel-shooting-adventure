export class MobileControls {
  constructor(root, input, options = {}) {
    this.root = root;
    this.input = input;
    this.eventTarget = options.eventTarget ?? globalThis.window;
    this.documentTarget = options.documentTarget ?? globalThis.document;
    this.orientationTarget = options.orientationTarget ?? globalThis.screen?.orientation;
    this.getState = options.getState;
    this.onCancel = options.onCancel;
    this.joystick = root?.querySelector?.('[data-mobile-joystick]') ?? null;
    this.knob = root?.querySelector?.('.mobile-stick-knob') ?? null;
    this.buttons = [...(root?.querySelectorAll?.('[data-input-code]') ?? [])];
    this.joystickPointerId = null;
    this.buttonPointers = new Map();
    this.listeners = [];
    this.updateState(this.getState?.() ?? { enabled: true });
    this.attach();
  }

  attach() {
    if (this.joystick) {
      this.listen(this.joystick, 'pointerdown', (event) => {
        if (!this.syncState() || this.joystickPointerId !== null) return;
        event.preventDefault?.();
        this.joystickPointerId = getPointerId(event);
        capturePointer(this.joystick, event.pointerId);
        this.updateJoystick(event);
      });
      this.listen(this.joystick, 'pointermove', (event) => {
        if (!this.syncState() || this.joystickPointerId !== getPointerId(event)) return;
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

    for (const button of this.buttons) {
      const code = button.dataset.inputCode;
      this.listen(button, 'pointerdown', (event) => {
        if (!this.syncState() || button.hidden || button.disabled) return;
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
            const cancel = type !== 'pointerup';
            this.input.setVirtualButton(code, false, { cancel });
            if (cancel && code === 'Space' && !this.input.wantsShoot()) this.onCancel?.();
          }
        });
      }
    }

    this.listen(this.eventTarget, 'blur', () => this.releaseAll());
    this.listen(this.eventTarget, 'orientationchange', () => this.releaseAll());
    this.listen(this.orientationTarget, 'change', () => this.releaseAll());
    this.listen(this.documentTarget, 'visibilitychange', () => {
      if (this.documentTarget?.visibilityState === 'hidden') this.releaseAll();
    });
  }

  updateState(state) {
    const enabled = state.enabled !== false;
    const assistedFireEnabled = state.assistedFireEnabled === true;
    if (!enabled || (this.state && this.state.assistedFireEnabled !== assistedFireEnabled)) this.releaseAll();
    this.state = { enabled, assistedFireEnabled };
    for (const button of this.buttons) {
      const hidden = state.availableCodes ? !state.availableCodes.includes(button.dataset.inputCode) : false;
      if (button.hidden !== hidden) button.hidden = hidden;
      if (button.disabled !== (!enabled || hidden)) button.disabled = !enabled || hidden;
      if (button.dataset.inputCode === 'KeyR') {
        const seconds = Math.ceil((state.skillCooldownMs ?? 0) / 1000);
        setCompactLabel(button, state.skillReady === false ? `${seconds}s` : '技能');
        const label = state.skillReady === false
          ? `技能 ${seconds}s`
          : '技能 就绪';
        if (button.textContent !== label) button.textContent = label;
      }
      if (button.dataset.inputCode === 'KeyE') {
        const active = state.dualWieldActive === true;
        setCompactLabel(button, active ? `${Math.ceil(state.dualWieldMs / 1000)}s` : '双持');
        const label = active ? `双持 ${Math.ceil((state.dualWieldMs ?? 0) / 1000)}s` : '双持';
        if (button.textContent !== label) button.textContent = label;
        const pressed = String(active);
        if (button.getAttribute?.('aria-pressed') !== pressed) button.setAttribute?.('aria-pressed', pressed);
      }
    }
  }

  syncState() {
    if (this.getState) this.updateState(this.getState());
    if (this.documentTarget?.visibilityState === 'hidden') {
      this.releaseAll();
      return false;
    }
    return this.state.enabled;
  }

  updateJoystick(event) {
    const rect = this.joystick.getBoundingClientRect();
    const vector = normalizeJoystickVector(event.clientX, event.clientY, rect);
    // Invert the clockwise quarter turn before applying movement and knob travel.
    const movement = this.documentTarget?.body?.hasAttribute('data-turned')
      ? { x: vector.y, y: -vector.x } : vector;
    this.input.setVirtualMovement(movement.x, movement.y);
    this.input.setAssistedFire(this.state.assistedFireEnabled && (movement.x !== 0 || movement.y !== 0));
    const travel = Math.max(0, Math.min(rect.width, rect.height) / 2 - 28);
    this.knob?.style?.setProperty('--stick-x', `${Math.round(movement.x * travel)}px`);
    this.knob?.style?.setProperty('--stick-y', `${Math.round(movement.y * travel)}px`);
  }

  resetJoystick() {
    this.joystickPointerId = null;
    this.input.setVirtualMovement(0, 0);
    this.input.setAssistedFire(false);
    this.knob?.style?.setProperty('--stick-x', '0px');
    this.knob?.style?.setProperty('--stick-y', '0px');
  }

  releaseAll() {
    const hadGesture = this.joystickPointerId !== null || this.buttonPointers.size > 0;
    this.joystickPointerId = null;
    for (const code of this.buttonPointers.values()) this.input.setVirtualButton(code, false, { cancel: true });
    this.buttonPointers.clear();
    this.input.releaseVirtualControls();
    if (hadGesture && !this.input.wantsShoot()) this.onCancel?.();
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

function setCompactLabel(button, label) {
  if (button.dataset.short !== label) button.dataset.short = label;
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
