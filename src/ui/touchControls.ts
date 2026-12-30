// Controles touch só com ícones (sem texto):
// - Analógico esquerdo: virar + subir/mergulhar (ar) ou andar (solo)
// - Bater asas (grande, segurar): voar / decolar
// - Acelerar (segurar): acelera voo no ar e corre no solo
// - Pousar/Decolar: alterna pouso e decolagem
// - Ações (toque rápido = ação contextual; segurar = menu radial
//   em volta do botão com cocô, ciscar/bicar, olhar, cantar/rugir,
//   banho/sacudir e dormir)
import type { Input } from '../core/input';

export type TouchActionId = 'poop' | 'peck' | 'look' | 'sing' | 'bath' | 'sleep';

const SVG = {
  flap: '<svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17c2-7 8-12 16-12-2 5-5 8-9 9l-2 4-5-1z"/><path d="M9 14l4-3"/></svg>',
  accel: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 3L5 14h6l-1 7 9-11h-6l0-7z"/></svg>',
  land: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7.5 11.5L12 16l4.5-4.5"/><path d="M5 19.5h14"/></svg>',
  actions: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="12" cy="5" r="1.7"/><circle cx="18.1" cy="8.5" r="1.7"/><circle cx="18.1" cy="15.5" r="1.7"/><circle cx="12" cy="19" r="1.7"/><circle cx="5.9" cy="15.5" r="1.7"/><circle cx="5.9" cy="8.5" r="1.7"/></svg>',
  poop: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4c1 2 0 3.5-1 4.5 2 0 3.5 1.3 3.5 3 2 .3 3.5 1.8 3.5 3.6 0 2-1.8 3.4-4 3.4H10c-2.2 0-4-1.4-4-3.4 0-1.8 1.5-3.3 3.5-3.6 0-1.7 1.5-3 3.5-3"/></svg>',
  peck: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 19l6-10 6 4-12 6z"/><path d="M12 9l4-4"/><circle cx="18" cy="18" r="1.5" fill="currentColor"/></svg>',
  look: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.7" fill="currentColor"/></svg>',
  sing: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 17.5V7l10-2v10.5"/><circle cx="7" cy="17.5" r="2.5"/><circle cx="17" cy="15.5" r="2.5"/></svg>',
  bath: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.5s5.5 6.2 5.5 9.8a5.5 5.5 0 1 1-11 0c0-3.6 5.5-9.8 5.5-9.8z"/></svg>',
  sleep: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 15.2A7 7 0 0 1 8.8 6.5a7 7 0 1 0 8.7 8.7z"/></svg>',
};

const RADIAL_ITEMS: { id: TouchActionId; label: string; angleDeg: number }[] = [
  { id: 'poop',  label: 'Cocô',          angleDeg: -105 },
  { id: 'peck',  label: 'Ciscar/Bicar',  angleDeg: -145 },
  { id: 'look',  label: 'Olhar',         angleDeg: -185 },
  { id: 'sing',  label: 'Cantar/Rugir',  angleDeg: -225 },
  { id: 'bath',  label: 'Banho/Sacudir', angleDeg: -65  },
  { id: 'sleep', label: 'Dormir',        angleDeg: -25  },
];

export class TouchControls {
  el: HTMLElement;
  private visible = false;
  private padConnected = false;
  private peckable = false;
  private radialEl: HTMLElement;
  private actionsBtn: HTMLElement;
  private radialOpen = false;
  private radialItems: { id: TouchActionId; el: HTMLElement }[] = [];
  private selectedId: TouchActionId | null = null;
  private holdTimer: number | null = null;
  private activePointerId: number | null = null;

  constructor(
    parent: HTMLElement,
    private input: Input,
    private onPoop: () => void,
    private onLand: () => void,
    private onPeck: () => void = () => {},
    private onAction: (id: TouchActionId) => void = () => {},
  ) {
    this.el = document.createElement('div');
    this.el.id = 'touch-controls';
    this.el.innerHTML = `
      <div id="joystick" aria-label="Analógico"><div id="joy-knob"></div></div>
      <div id="touch-buttons">
        <button id="btn-land" type="button" aria-label="Pousar ou decolar">${SVG.land}</button>
        <button id="btn-accel" type="button" aria-label="Acelerar ou correr">${SVG.accel}</button>
        <div id="actions-wrap">
          <div id="radial-hud" aria-hidden="true"></div>
          <button id="btn-actions" type="button" aria-label="Ações (segurar para abrir menu)">${SVG.actions}</button>
        </div>
        <button id="btn-flap" type="button" aria-label="Bater asas">${SVG.flap}</button>
      </div>`;
    parent.appendChild(this.el);

    // Joystick
    const joy = this.el.querySelector('#joystick') as HTMLElement;
    const knob = this.el.querySelector('#joy-knob') as HTMLElement;
    let joyId: number | null = null;
    const setKnob = (dx: number, dy: number) => {
      knob.style.transform = `translate(calc(-50% + ${dx * 34}px), calc(-50% + ${dy * 34}px))`;
      this.input.joyX = dx; this.input.joyY = dy;
    };
    const move = (e: PointerEvent) => {
      const r = joy.getBoundingClientRect();
      let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      setKnob(dx, dy);
    };
    joy.addEventListener('pointerdown', e => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); move(e); });
    joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) move(e); });
    const endJoy = (e: PointerEvent) => { if (e.pointerId === joyId) { joyId = null; setKnob(0, 0); } };
    joy.addEventListener('pointerup', endJoy);
    joy.addEventListener('pointercancel', endJoy);

    // Hold helper
    const hold = (id: string, set: (v: boolean) => void) => {
      const b = this.el.querySelector(id) as HTMLElement;
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        set(true);
        b.classList.add('active');
      });
      const off = () => { set(false); b.classList.remove('active'); };
      b.addEventListener('pointerup', off);
      b.addEventListener('pointercancel', off);
      b.addEventListener('pointerleave', off);
    };
    hold('#btn-flap', v => this.input.touchFlap = v);
    hold('#btn-accel', v => this.input.touchBoost = v);

    // Land toggle
    const landBtn = this.el.querySelector('#btn-land') as HTMLElement;
    landBtn.addEventListener('pointerdown', e => {
      e.preventDefault();
      landBtn.classList.add('active');
      this.onLand();
      window.setTimeout(() => landBtn.classList.remove('active'), 140);
    });

    // Radial Actions HUD
    this.radialEl = this.el.querySelector('#radial-hud') as HTMLElement;
    this.actionsBtn = this.el.querySelector('#btn-actions') as HTMLElement;
    const radius = 84;
    for (const item of RADIAL_ITEMS) {
      const rad = item.angleDeg * Math.PI / 180;
      const dx = Math.round(Math.cos(rad) * radius);
      const dy = Math.round(Math.sin(rad) * radius);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'radial-item';
      b.dataset.action = item.id;
      b.setAttribute('aria-label', item.label);
      b.innerHTML = SVG[item.id];
      b.style.setProperty('--rx', `${dx}px`);
      b.style.setProperty('--ry', `${dy}px`);
      this.radialEl.appendChild(b);
      this.radialItems.push({ id: item.id, el: b });
    }

    const pickAtPoint = (clientX: number, clientY: number): TouchActionId | null => {
      let best: { id: TouchActionId; d: number } | null = null;
      for (const it of this.radialItems) {
        const r = it.el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const d = Math.hypot(clientX - cx, clientY - cy);
        if (d < 46 && (!best || d < best.d)) best = { id: it.id, d };
      }
      return best?.id ?? null;
    };

    const setHighlight = (id: TouchActionId | null) => {
      this.selectedId = id;
      for (const it of this.radialItems)
        it.el.classList.toggle('hover', it.id === id);
    };

    const openRadial = () => {
      this.radialOpen = true;
      this.radialEl.classList.add('open');
      this.radialEl.setAttribute('aria-hidden', 'false');
      this.actionsBtn.classList.add('active');
    };

    const closeRadial = () => {
      if (this.holdTimer !== null) {
        window.clearTimeout(this.holdTimer);
        this.holdTimer = null;
      }
      this.radialOpen = false;
      this.radialEl.classList.remove('open');
      this.radialEl.setAttribute('aria-hidden', 'true');
      this.actionsBtn.classList.remove('active');
      setHighlight(null);
    };

    const fireAction = (id: TouchActionId) => {
      if (id === 'poop') this.onPoop();
      else if (id === 'peck') this.onPeck();
      else this.onAction(id);
    };

    this.actionsBtn.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.activePointerId = e.pointerId;
      try { this.actionsBtn.setPointerCapture(e.pointerId); } catch {}
      this.holdTimer = window.setTimeout(() => {
        this.holdTimer = null;
        openRadial();
      }, 150);
    });

    this.actionsBtn.addEventListener('pointermove', e => {
      if (e.pointerId !== this.activePointerId) return;
      if (!this.radialOpen) {
        const r = this.actionsBtn.getBoundingClientRect();
        if (Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) > 22) {
          if (this.holdTimer !== null) { window.clearTimeout(this.holdTimer); this.holdTimer = null; }
          openRadial();
        }
      }
      if (this.radialOpen) setHighlight(pickAtPoint(e.clientX, e.clientY));
    });

    const endActions = (e: PointerEvent) => {
      if (e.pointerId !== this.activePointerId) return;
      this.activePointerId = null;
      const wasOpen = this.radialOpen;
      const picked = this.selectedId;
      closeRadial();
      if (wasOpen) {
        if (picked) fireAction(picked);
      } else {
        // Toque rápido: cisca se estiver na grama/terra, senão cocô.
        if (this.peckable) this.onPeck();
        else this.onPoop();
      }
    };
    this.actionsBtn.addEventListener('pointerup', endActions);
    this.actionsBtn.addEventListener('pointercancel', endActions);
  }

  setVisible(v: boolean) { this.visible = v; this.apply(); }
  setPeckVisible(v: boolean) { this.peckable = v; }
  setGamepadConnected(v: boolean) { this.padConnected = v; this.apply(); }
  private apply() {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 860;
    const show = this.visible && isTouch && !this.padConnected;
    this.el.style.display = show ? 'block' : 'none';
    if (!show) {
      this.input.touchFlap = false;
      this.input.touchBoost = false;
      this.input.joyX = 0;
      this.input.joyY = 0;
      this.radialEl.classList.remove('open');
      this.radialOpen = false;
    }
  }
}
