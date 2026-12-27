// Celular (build 48): layout pensado pra paisagem (widescreen) —
// polegares nos cantos inferiores, centro livre pra câmera
// (arrastar/pinça). Analógico esquerdo vira + pitch; botão grande
// BATER ASAS no canto inferior direito, Cocô menor ao lado e Pouso
// acima dele. Em retrato o mesmo arranjo funciona (só mais
// apertado); o jogo sugere girar. Sem botão de mergulho: bico pra
// baixo no analógico já acelera muito (física nova). Com controle
// conectado os botões somem; desconectou, voltam.
import type { Input } from '../core/input';
export class TouchControls {
  el: HTMLElement;
  private visible = false;
  private padConnected = false;
  constructor(parent: HTMLElement, private input: Input, private onPoop: () => void, private onLand: () => void,
              private onPeck: () => void = () => {}) {
    this.el = document.createElement('div');
    this.el.id = 'touch-controls';
    this.el.innerHTML = `
      <div id="joystick" aria-label="Analógico: virar e subir ou mergulhar"><div id="joy-knob"></div></div>
      <div id="touch-buttons">
        <button id="btn-land" aria-label="Pousar ou decolar">Pouso</button>
        <button id="btn-poop" aria-label="Cocô">Cocô</button>
        <button id="btn-flap" aria-label="Bater asas (segurar)">Bater asas</button>
      </div>
      <button id="btn-peck" aria-label="Ciscar na grama ou na terra">Ciscar</button>`;
    parent.appendChild(this.el);
    const joy = this.el.querySelector('#joystick') as HTMLElement;
    const knob = this.el.querySelector('#joy-knob') as HTMLElement;
    let joyId: number | null = null;
    const setKnob = (dx: number, dy: number) => {
      knob.style.transform = `translate(calc(-50% + ${dx * 34}px), calc(-50% + ${dy * 34}px))`;
      this.input.joyX = dx; this.input.joyY = dy;
    };
    joy.addEventListener('pointerdown', e => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); move(e); });
    joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) move(e); });
    const end = (e: PointerEvent) => { if (e.pointerId === joyId) { joyId = null; setKnob(0, 0); } };
    joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end);
    const move = (e: PointerEvent) => {
      const r = joy.getBoundingClientRect();
      let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      setKnob(dx, dy);
    };
    const hold = (id: string, set: (v: boolean) => void) => {
      const b = this.el.querySelector(id) as HTMLElement;
      b.addEventListener('pointerdown', e => { e.preventDefault(); set(true); b.classList.add('active'); });
      const off = () => { set(false); b.classList.remove('active'); };
      b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
    };
    hold('#btn-flap', v => this.input.touchFlap = v);
    (this.el.querySelector('#btn-poop') as HTMLElement).addEventListener('pointerdown', e => { e.preventDefault(); this.onPoop(); });
    (this.el.querySelector('#btn-land') as HTMLElement).addEventListener('pointerdown', e => { e.preventDefault(); this.onLand(); });
    (this.el.querySelector('#btn-peck') as HTMLElement).addEventListener('pointerdown', e => { e.preventDefault(); this.onPeck(); });
  }
  setVisible(v: boolean) { this.visible = v; this.apply(); }
  // Ciscar só aparece pousado na grama/terra (build 49).
  setPeckVisible(v: boolean) {
    const b = this.el.querySelector('#btn-peck') as HTMLElement;
    const show = v ? 'block' : 'none';
    if (b.style.display !== show) b.style.display = show;
  }
  setGamepadConnected(v: boolean) { this.padConnected = v; this.apply(); }
  private apply() {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 860;
    const show = this.visible && isTouch && !this.padConnected;
    this.el.style.display = show ? 'block' : 'none';
    if (!show) { // some no meio do toque: não deixa asa/joystick presos
      this.input.touchFlap = false; this.input.joyX = 0; this.input.joyY = 0;
    }
  }
}
