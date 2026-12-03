// Ember Circuit — keyboard and mouse input. One object holds what the game
// needs each frame: steering, throttle, brake, handbrake, and the mouse pointer
// for the clickable menus. Keys are read from the page, never from the network.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, clicked: false, down: false };
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * canvas.width;
      this.mouse.y = ((e.clientY - r.top) / r.height) * canvas.height;
    });
    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * canvas.width;
      this.mouse.y = ((e.clientY - r.top) / r.height) * canvas.height;
      this.mouse.down = true;
      this.mouse.clicked = true;
    });
    window.addEventListener('pointerup', () => {
      this.mouse.down = false;
    });
  }

  down(code) {
    return this.keys.has(code);
  }

  /** True once, on the frame the key went down. */
  wasPressed(code) {
    return this.pressed.has(code);
  }

  get steer() {
    const left = this.down('ArrowLeft') || this.down('KeyA') ? 1 : 0;
    const right = this.down('ArrowRight') || this.down('KeyD') ? 1 : 0;
    return right - left;
  }

  get throttle() {
    return this.down('ArrowUp') || this.down('KeyW') ? 1 : 0;
  }

  get brake() {
    return this.down('ArrowDown') || this.down('KeyS') ? 1 : 0;
  }

  get handbrake() {
    return this.down('Space') ? 1 : 0;
  }

  get anyKey() {
    return this.pressed.size > 0;
  }

  /** Clear the one-frame presses; call at the end of each frame. */
  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
  }
}
