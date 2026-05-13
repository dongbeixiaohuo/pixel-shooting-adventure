export class InputManager {
  constructor(target = globalThis.window) {
    this.target = target;
    this.keys = new Set();
    this.pressedThisFrame = new Set();
    this.mouseDown = false;
    this.pointer = { x: 0, y: 0 };
    this.boundHandlers = [];
    this.attach();
  }

  attach() {
    const keydown = (event) => {
      if (isEditableTarget(event.target)) {
        return;
      }

      if (!this.keys.has(event.code)) {
        this.pressedThisFrame.add(event.code);
      }
      this.keys.add(event.code);

      if (isGameKey(event.code)) {
        event.preventDefault();
      }
    };

    const keyup = (event) => {
      this.keys.delete(event.code);
    };

    const pointermove = (event) => {
      this.pointer = { x: event.clientX, y: event.clientY };
    };

    const pointerdown = (event) => {
      if (isEditableTarget(event.target)) {
        return;
      }

      this.mouseDown = true;
      this.pressedThisFrame.add('PointerPrimary');
    };

    const pointerup = () => {
      this.mouseDown = false;
    };

    this.target.addEventListener('keydown', keydown);
    this.target.addEventListener('keyup', keyup);
    this.target.addEventListener('pointermove', pointermove);
    this.target.addEventListener('pointerdown', pointerdown);
    this.target.addEventListener('pointerup', pointerup);

    this.boundHandlers = [
      ['keydown', keydown],
      ['keyup', keyup],
      ['pointermove', pointermove],
      ['pointerdown', pointerdown],
      ['pointerup', pointerup]
    ];
  }

  consume(code) {
    const pressed = this.pressedThisFrame.has(code);
    this.pressedThisFrame.delete(code);
    return pressed;
  }

  isDown(code) {
    return this.keys.has(code);
  }

  isAnyDown(codes) {
    return codes.some((code) => this.keys.has(code));
  }

  getMovementVector() {
    let x = 0;
    let y = 0;

    if (this.isAnyDown(['KeyA', 'ArrowLeft'])) x -= 1;
    if (this.isAnyDown(['KeyD', 'ArrowRight'])) x += 1;
    if (this.isAnyDown(['KeyW', 'ArrowUp'])) y -= 1;
    if (this.isAnyDown(['KeyS', 'ArrowDown'])) y += 1;

    if (x !== 0 && y !== 0) {
      const diagonal = Math.SQRT1_2;
      x *= diagonal;
      y *= diagonal;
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

  endFrame() {
    this.pressedThisFrame.clear();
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
