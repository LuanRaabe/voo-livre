// Teclado + touch viram ações abstratas do jogo.
// Eixo de andar no chão: +1 pra frente, -1 ré. Joystick pra CIMA (joyY=-1)
// anda pra frente; não reusar o pitch de voo aqui (lá cima = sobe).
export function walkAxis(joyY: number, forward: boolean, back: boolean) {
  let w = 0 - joyY;
  if (forward) w += 1;
  if (back) w -= 1;
  return Math.max(-1, Math.min(1, w));
}
export class Input {
  keys = new Set<string>();
  joyX = 0; joyY = 0; // joystick virtual (-1..1)
  touchFlap = false; touchDive = false;
  private pressedQueue = new Set<string>();
  constructor() {
    window.addEventListener('keydown', e => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressedQueue.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }
  get turn() {
    let t = this.joyX;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) t -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) t += 1;
    return Math.max(-1, Math.min(1, t));
  }
  get pitch() { // +1 sobe (S), -1 mergulha (W)
    let p = -this.joyY;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) p += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) p -= 1;
    return Math.max(-1, Math.min(1, p));
  }
  get walk() { // +1 anda pra frente (W ou joystick pra cima), -1 ré (S ou pra baixo)
    return walkAxis(this.joyY,
      this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      this.keys.has('KeyS') || this.keys.has('ArrowDown'));
  }
  get flap() { return this.keys.has('Space') || this.touchFlap; }
  get dive() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchDive; }
  pressed(code: string) { const p = this.pressedQueue.has(code); this.pressedQueue.delete(code); return p; }
  clearPressed() { this.pressedQueue.clear(); }
}
