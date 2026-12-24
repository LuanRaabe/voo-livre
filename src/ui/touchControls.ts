// Celular: joystick virtual + botões (paisagem é o ideal, retrato funciona).
import type { Input } from '../core/input';
export class TouchControls {
  el: HTMLElement;
  constructor(parent: HTMLElement, private input: Input, private onPoop: () => void, private onLand: () => void) {
    this.el = document.createElement('div');
    this.el.id = 'touch-controls';
    this.el.innerHTML = `
      <div id="joystick"><div id="joy-knob"></div></div>
      <div id="touch-buttons">
        <button id="btn-dive" aria-label="Mergulho">▼</button>
        <button id="btn-poop" aria-label="Cocô">Cocô</button>
        <button id="btn-land" aria-label="Pousar ou decolar">Pouso</button>
        <button id="btn-flap" aria-label="Bater asas">Asa</button>
      </div>`;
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
    hold('#btn-dive', v => this.input.touchDive = v);
    (this.el.querySelector('#btn-poop') as HTMLElement).addEventListener('pointerdown', e => { e.preventDefault(); this.onPoop(); });
    (this.el.querySelector('#btn-land') as HTMLElement).addEventListener('pointerdown', e => { e.preventDefault(); this.onLand(); });
  }
  setVisible(v: boolean) {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 860;
    this.el.style.display = v && isTouch ? 'block' : 'none';
  }
}
