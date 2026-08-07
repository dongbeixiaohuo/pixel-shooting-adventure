export class InputManager {
  constructor(target = globalThis.window) {
    this.target = target;
    this.keys = new Set();
    this.virtualKeys = new Set();
    this.pressedThisFrame = new Set();
    this.releasedThisFrame = new Set();
    this.shootPointers = new Set();
    this.mouseDown = false;
    this.pointer = { x: 0, y: 0 };
    this.virtualMovement = { x: 0, y: 0 };
    this.boundHandlers = [];
    this.attach();
  }

  attach() {
    const keydown = (event) => {
      if (isEditableTarget(event.target)) {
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

    const blur = () => this.releaseAll();

    this.target.addEventListener('keydown', keydown);
    this.target.addEventListener('keyup', keyup);
    this.target.addEventListener('pointermove', pointermove);
    this.target.addEventListener('pointerdown', pointerdown);
    this.target.addEventListener('pointerup', pointerup);
    this.target.addEventListener('pointercancel', pointerup);
    this.target.addEventListener('blur', blur);

    this.boundHandlers = [
      ['keydown', keydown],
      ['keyup', keyup],
      ['pointermove', pointermove],
      ['pointerdown', pointerdown],
      ['pointerup', pointerup],
      ['pointercancel', pointerup],
      ['blur', blur]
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

  setVirtualButton(code, down) {
    const wasDown = this.isDown(code);
    if (down) {
      this.virtualKeys.add(code);
    } else {
      this.virtualKeys.delete(code);
    }
    const isDown = this.isDown(code);
    if (!wasDown && isDown) this.pressedThisFrame.add(code);
    if (wasDown && !isDown) this.releasedThisFrame.add(code);
  }

  setVirtualMovement(x, y) {
    const safeX = Number.isFinite(x) ? x : 0;
    const safeY = Number.isFinite(y) ? y : 0;
    const magnitude = Math.hypot(safeX, safeY);
    const scale = magnitude > 1 ? 1 / magnitude : 1;
    this.virtualMovement = { x: safeX * scale, y: safeY * scale };
  }

  releaseVirtualControls() {
    for (const code of [...this.virtualKeys]) this.setVirtualButton(code, false);
    this.setVirtualMovement(0, 0);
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
    return this.isDown('Space') || this.mouseDown;
  }

  getShootSignal() {
    return {
      down: this.wantsShoot(),
      pressed: this.pressedThisFrame.has('Space') || this.pressedThisFrame.has('PointerPrimary'),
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
    'Tab',
    'Escape'
  ].includes(code);
}

function isEditableTarget(target) {
  const tagName = target?.tagName?.toUpperCase?.();
  return target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName);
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
