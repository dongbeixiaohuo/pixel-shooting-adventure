export class InputManager {
  constructor(target = globalThis.window, options = {}) {
    this.target = target;
    this.documentTarget = options.documentTarget ?? globalThis.document;
    this.orientationTarget = options.orientationTarget ?? globalThis.screen?.orientation;
    this.canCaptureKey = options.canCaptureKey ?? (() => true);
    this.keys = new Set();
    this.virtualKeys = new Set();
    this.pressedThisFrame = new Set();
    this.releasedThisFrame = new Set();
    this.shootPointers = new Set();
    this.mouseDown = false;
    this.pointer = { x: 0, y: 0 };
    this.virtualMovement = { x: 0, y: 0 };
    this.assistedFireDown = false;
    this.assistedFireCancelled = false;
    this.attackCancelled = false;
    this.boundHandlers = [];
    this.attach();
  }

  attach() {
    const keydown = (event) => {
      const pauseShortcut = event.code === 'Escape' && !isEditableTarget(event.target);
      if (event.code === 'Tab' || (isInteractiveTarget(event.target) && !pauseShortcut) || !this.canCaptureKey(event.code, event)) {
        return;
      }

      const wasDown = this.isDown(event.code);
      this.keys.add(event.code);
      if (!wasDown) {
        this.pressedThisFrame.add(event.code);
      }

      if (isGameKey(event.code)) {
        event.preventDefault();
      }
    };

    const keyup = (event) => {
      const wasDown = this.isDown(event.code);
      this.keys.delete(event.code);
      if (wasDown && !this.isDown(event.code)) {
        this.releasedThisFrame.add(event.code);
      }
    };

    const pointermove = (event) => {
      this.pointer = { x: event.clientX, y: event.clientY };
    };

    const pointerdown = (event) => {
      if (isEditableTarget(event.target) || !isShootPointerTarget(event.target)) {
        return;
      }

      const pointerId = getPointerId(event);
      event.target?.focus?.({ preventScroll: true });
      const wasDown = this.mouseDown;
      this.shootPointers.add(pointerId);
      this.mouseDown = this.shootPointers.size > 0;
      if (!wasDown) this.pressedThisFrame.add('PointerPrimary');
    };

    const pointerup = (event) => {
      const removed = this.shootPointers.delete(getPointerId(event));
      this.mouseDown = this.shootPointers.size > 0;
      if (removed && !this.mouseDown) {
        this.releasedThisFrame.add('PointerPrimary');
      }
    };

    const blur = () => this.cancelAll();
    this.visibilityHandler = () => {
      if (this.documentTarget?.visibilityState === 'hidden') this.cancelAll();
    };
    this.orientationHandler = blur;
    const focusin = (event) => {
      if (this.canCaptureKey('Space', event)) return;
      for (const code of [...this.keys]) {
        this.keys.delete(code);
        if (!this.isDown(code)) this.releasedThisFrame.add(code);
      }
    };

    this.target.addEventListener('keydown', keydown);
    this.target.addEventListener('keyup', keyup);
    this.target.addEventListener('pointermove', pointermove);
    this.target.addEventListener('pointerdown', pointerdown);
    this.target.addEventListener('pointerup', pointerup);
    this.target.addEventListener('pointercancel', pointerup);
    this.target.addEventListener('blur', blur);
    this.target.addEventListener('orientationchange', blur);
    this.documentTarget?.addEventListener?.('visibilitychange', this.visibilityHandler);
    this.orientationTarget?.addEventListener?.('change', this.orientationHandler);
    this.target.addEventListener('focusin', focusin);

    this.boundHandlers = [
      ['keydown', keydown],
      ['keyup', keyup],
      ['pointermove', pointermove],
      ['pointerdown', pointerdown],
      ['pointerup', pointerup],
      ['pointercancel', pointerup],
      ['blur', blur],
      ['orientationchange', blur],
      ['focusin', focusin]
    ];
  }

  consume(code) {
    const pressed = this.pressedThisFrame.has(code);
    this.pressedThisFrame.delete(code);
    return pressed;
  }

  isDown(code) {
    return this.keys.has(code) || this.virtualKeys.has(code);
  }

  isAnyDown(codes) {
    return codes.some((code) => this.isDown(code));
  }

  setVirtualButton(code, down, { cancel = false } = {}) {
    const wasDown = this.isDown(code);
    if (down) {
      this.virtualKeys.add(code);
    } else {
      this.virtualKeys.delete(code);
    }
    const isDown = this.isDown(code);
    if (!wasDown && isDown) this.pressedThisFrame.add(code);
    if (wasDown && !isDown) this.releasedThisFrame.add(code);
    if (cancel && !down && !this.keys.has(code)) {
      this.pressedThisFrame.delete(code);
      this.releasedThisFrame.delete(code);
    }
  }

  setVirtualMovement(x, y) {
    const safeX = Number.isFinite(x) ? x : 0;
    const safeY = Number.isFinite(y) ? y : 0;
    const magnitude = Math.hypot(safeX, safeY);
    const scale = magnitude > 1 ? 1 / magnitude : 1;
    this.virtualMovement = { x: safeX * scale, y: safeY * scale };
  }

  setAssistedFire(down) {
    if (this.assistedFireDown === down) return;
    this.assistedFireDown = down;
    if (down) {
      this.pressedThisFrame.add('AssistedFire');
    } else {
      // A resting thumb cancels the assisted attack; it is not a charge-release command.
      this.pressedThisFrame.delete('AssistedFire');
      this.assistedFireCancelled = true;
    }
  }

  consumeAttackCancellation() {
    if (this.attackCancelled) {
      this.attackCancelled = false;
      this.assistedFireCancelled = false;
      return true;
    }
    if (!this.assistedFireCancelled) return false;
    this.assistedFireCancelled = false;
    const manualAction = this.isDown('Space') || this.mouseDown
      || ['Space', 'PointerPrimary'].some((code) => this.pressedThisFrame.has(code) || this.releasedThisFrame.has(code));
    return !manualAction;
  }

  releaseVirtualControls() {
    for (const code of [...this.virtualKeys]) this.setVirtualButton(code, false);
    this.setVirtualMovement(0, 0);
    this.setAssistedFire(false);
  }

  releaseAll() {
    for (const code of [...this.keys]) {
      this.keys.delete(code);
      if (!this.isDown(code)) this.releasedThisFrame.add(code);
    }
    this.releaseVirtualControls();
    if (this.mouseDown) this.releasedThisFrame.add('PointerPrimary');
    this.shootPointers.clear();
    this.mouseDown = false;
  }

  cancelAll() {
    this.releaseAll();
    this.pressedThisFrame.clear();
    this.releasedThisFrame.clear();
    this.attackCancelled = true;
  }

  getMovementVector() {
    let x = 0;
    let y = 0;

    if (this.isAnyDown(['KeyA', 'ArrowLeft'])) x -= 1;
    if (this.isAnyDown(['KeyD', 'ArrowRight'])) x += 1;
    if (this.isAnyDown(['KeyW', 'ArrowUp'])) y -= 1;
    if (this.isAnyDown(['KeyS', 'ArrowDown'])) y += 1;

    x += this.virtualMovement.x;
    y += this.virtualMovement.y;

    const magnitude = Math.hypot(x, y);
    if (magnitude > 1) {
      x /= magnitude;
      y /= magnitude;
    }

    return { x, y };
  }

  isMoving() {
    const movement = this.getMovementVector();
    return movement.x !== 0 || movement.y !== 0;
  }

  wantsShoot() {
    return this.isDown('Space') || this.mouseDown || this.assistedFireDown;
  }

  getShootSignal() {
    return {
      down: this.wantsShoot(),
      pressed: this.pressedThisFrame.has('Space') || this.pressedThisFrame.has('PointerPrimary') || this.pressedThisFrame.has('AssistedFire'),
      released: this.releasedThisFrame.has('Space') || this.releasedThisFrame.has('PointerPrimary')
    };
  }

  endFrame() {
    this.pressedThisFrame.clear();
    this.releasedThisFrame.clear();
  }

  destroy() {
    for (const [type, handler] of this.boundHandlers) {
      this.target.removeEventListener?.(type, handler);
    }
    this.boundHandlers = [];
    this.documentTarget?.removeEventListener?.('visibilitychange', this.visibilityHandler);
    this.orientationTarget?.removeEventListener?.('change', this.orientationHandler);
    this.releaseAll();
  }
}

function isGameKey(code) {
  return [
    'Space',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'KeyQ',
    'KeyE',
    'KeyR',
    'KeyC',
    'KeyU',
    'KeyI',
    'Backquote',
    'Escape'
  ].includes(code);
}

function isEditableTarget(target) {
  const tagName = target?.tagName?.toUpperCase?.();
  return target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName);
}

function isInteractiveTarget(target) {
  return isEditableTarget(target)
    || ['BUTTON', 'A', 'SUMMARY'].includes(target?.tagName?.toUpperCase?.())
    || Boolean(target?.closest?.('button, a[href], summary, [role="button"], [role="tab"], [role="switch"]'));
}

function isShootPointerTarget(target) {
  if (target?.dataset?.shootSurface === 'true') return true;
  if (typeof target?.closest === 'function') {
    return Boolean(target.closest('[data-shoot-surface="true"]'));
  }
  return true;
}

function getPointerId(event) {
  return event?.pointerId ?? 'primary';
}
