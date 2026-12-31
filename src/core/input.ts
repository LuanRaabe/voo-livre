// Teclado + touch + controle viram ações abstratas do jogo.
// Eixo de andar no chão: +1 pra frente, -1 ré. Joystick pra CIMA (joyY=-1)
// anda pra frente; não reusar o pitch de voo aqui (lá cima = sobe).
// Build 49: rastreia o último aparelho usado (device) pras dicas
// de controle falarem a língua certa — tecla = teclado, toque na
// tela = touch, controle em uso = gamepad (main avisa via poll).
import type { PadState } from './gamepad';
import { initialInputContext, InputContext } from '../ui/controlHints';
export function walkAxis(joyY: number, forward: boolean, back: boolean) {
  let w = 0 - joyY;
  if (forward) w += 1;
  if (back) w -= 1;
  return Math.max(-1, Math.min(1, w));
}
const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
export class Input {
  keys = new Set<string>();
  joyX = 0; joyY = 0; // joystick esquerdo (-1..1)
  joyRightX = 0; joyRightY = 0; // joystick direito twin-stick (-1..1)
  touchFlap = false;
  touchBoost = false;
  // Estado do controle (build 48), atualizado por poll a cada passo
  // da simulação no main; getters somam com teclado/touch.
  pad: PadState | null = null;
  device: InputContext = initialInputContext(
    typeof window !== 'undefined' &&
      !!window.matchMedia?.('(pointer: coarse)').matches,
    typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0);
  private pressedQueue = new Set<string>();
  constructor() {
    window.addEventListener('keydown', e => {
      this.device = 'keyboard';
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressedQueue.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    // Toque (não mouse) na tela = aparelho touch; mouse não troca
    // a dica pra touch num PC com tela sensível ao toque.
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen')
        this.device = 'touch';
    }, { passive: true });
  }
  get turn() {
    let t = this.joyX + (this.pad?.turn ?? 0);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) t -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) t += 1;
    return clamp1(t);
  }
  get pitch() { // +1 sobe (S), -1 mergulha (W)
    let p = -this.joyY + (this.pad?.pitch ?? 0);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) p += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) p -= 1;
    return clamp1(p);
  }
  get walk() { // +1 anda pra frente (W ou joystick pra cima), -1 ré (S ou pra baixo)
    // Analógico do controle pra cima (pitch +1) anda pra frente,
    // igual ao joystick da tela: joyY equivalente = -pitch.
    const joyY = clamp1(this.joyY - (this.pad?.pitch ?? 0));
    return walkAxis(joyY,
      this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      this.keys.has('KeyS') || this.keys.has('ArrowDown'));
  }
  get flap() { return this.keys.has('Space') || this.touchFlap || (this.pad?.flap ?? false); }
  get dive() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }
  get kbThrottle() {
    let t = 0;
    if (this.keys.has('KeyU')) t += 1; // acelera / bate asas
    if (this.keys.has('KeyJ')) t -= 1; // freia até pairar (0 m/s) e voa de costas
    return t;
  }
  get kbStrafe() {
    let s = 0;
    if (this.keys.has('KeyK')) s += 1; // direita (em pairar)
    if (this.keys.has('KeyH')) s -= 1; // esquerda (em pairar)
    return s;
  }
  get boost() { return this.touchBoost || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyU') || (this.pad?.boost ?? false); }
  pressed(code: string) { const p = this.pressedQueue.has(code); this.pressedQueue.delete(code); return p; }
  clearPressed() { this.pressedQueue.clear(); }
  anyPressed() { const any = this.pressedQueue.size > 0; this.pressedQueue.clear(); return any; }
}
