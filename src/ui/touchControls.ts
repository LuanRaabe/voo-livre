// Controles touch só com ícones — exatamente 3 botões:
// 1. Decolar/Pousar (principal, muda o ícone conforme estado ar/solo)
// 2. Acelerar (segurar: acelera voo no ar e corre no solo)
// 3. Ações (toque rápido = ação contextual; segurar = menu radial
//    em volta do botão; segurar/passar em cima de uma opção mostra o nome dela)
import type { Input } from '../core/input';
import type { ControlPreset } from './controlPresets';

export type TouchActionId = 'poop' | 'peck' | 'look' | 'sing' | 'bath' | 'sleep';

const SVG = {
  takeoff: '<svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V6"/><path d="M7 11l5-5 5 5"/><path d="M5 19.5h14"/></svg>',
  land: '<svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v12"/><path d="M7 12.5l5 5 5-5"/><path d="M5 20h14"/></svg>',
  accel: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 3L5 14h6l-1 7 9-11h-6l0-7z"/></svg>',
  actions: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="12" cy="5" r="1.7"/><circle cx="18.1" cy="8.5" r="1.7"/><circle cx="18.1" cy="15.5" r="1.7"/><circle cx="12" cy="19" r="1.7"/><circle cx="5.9" cy="15.5" r="1.7"/><circle cx="5.9" cy="8.5" r="1.7"/></svg>',
  poop: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4c1 2 0 3.5-1 4.5 2 0 3.5 1.3 3.5 3 2 .3 3.5 1.8 3.5 3.6 0 2-1.8 3.4-4 3.4H10c-2.2 0-4-1.4-4-3.4 0-1.8 1.5-3.3 3.5-3.6 0-1.7 1.5-3 3.5-3"/></svg>',
  peck: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 19l6-10 6 4-12 6z"/><path d="M12 9l4-4"/><circle cx="18" cy="18" r="1.5" fill="currentColor"/></svg>',
  look: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.7" fill="currentColor"/></svg>',
  sing: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 17.5V7l10-2v10.5"/><circle cx="7" cy="17.5" r="2.5"/><circle cx="17" cy="15.5" r="2.5"/></svg>',
  bath: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.5s5.5 6.2 5.5 9.8a5.5 5.5 0 1 1-11 0c0-3.6 5.5-9.8 5.5-9.8z"/></svg>',
  sleep: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 15.2A7 7 0 0 1 8.8 6.5a7 7 0 1 0 8.7 8.7z"/></svg>',
};

const RADIAL_ITEMS: { id: TouchActionId; label: string; angleDeg: number }[] = [
  { id: 'poop',  label: 'Cocô',            angleDeg: -105 },
  { id: 'peck',  label: 'Ciscar / Bicar',  angleDeg: -145 },
  { id: 'look',  label: 'Olhar ao redor',  angleDeg: -185 },
  { id: 'sing',  label: 'Cantar / Rugir',  angleDeg: -225 },
  { id: 'bath',  label: 'Banho / Sacudir', angleDeg: -65  },
  { id: 'sleep', label: 'Dormir / Acordar', angleDeg: -25 },
];

export class TouchControls {
  el: HTMLElement;
  private visible = false;
  private padConnected = false;
  private peckable = false;
  private airborne = false;
  private landBtn: HTMLElement;
  private radialEl: HTMLElement;
  private radialLabelEl: HTMLElement;
  private actionsBtn: HTMLElement;
  private radialOpen = false;
  private radialItems: { id: TouchActionId; label: string; el: HTMLElement }[] = [];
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
        <div id="actions-wrap">
          <div id="radial-label" aria-hidden="true"></div>
          <div id="radial-hud" aria-hidden="true"></div>
          <button id="btn-actions" type="button" aria-label="Ações (segurar para abrir menu)">${SVG.actions}</button>
        </div>
        <button id="btn-accel" type="button" aria-label="Acelerar ou correr">${SVG.accel}</button>
        <button id="btn-land" type="button" aria-label="Decolar">${SVG.takeoff}</button>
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

    // Accelerate button (hold)
    const accelBtn = this.el.querySelector('#btn-accel') as HTMLElement;
    accelBtn.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.input.touchBoost = true;
      accelBtn.classList.add('active');
    });
    const offAccel = () => { this.input.touchBoost = false; accelBtn.classList.remove('active'); };
    accelBtn.addEventListener('pointerup', offAccel);
    accelBtn.addEventListener('pointercancel', offAccel);
    accelBtn.addEventListener('pointerleave', offAccel);

    // Main context-aware Takeoff / Land button
    this.landBtn = this.el.querySelector('#btn-land') as HTMLElement;
    this.landBtn.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.landBtn.classList.add('active');
      this.onLand();
      window.setTimeout(() => this.landBtn.classList.remove('active'), 150);
    });

    // Radial Actions HUD + floating text label
    this.radialEl = this.el.querySelector('#radial-hud') as HTMLElement;
    this.radialLabelEl = this.el.querySelector('#radial-label') as HTMLElement;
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
      this.radialItems.push({ id: item.id, label: item.label, el: b });
    }

    const pickAtPoint = (clientX: number, clientY: number): { id: TouchActionId; label: string } | null => {
      let best: { id: TouchActionId; label: string; d: number } | null = null;
      for (const it of this.radialItems) {
        const r = it.el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const d = Math.hypot(clientX - cx, clientY - cy);
        if (d < 48 && (!best || d < best.d)) best = { id: it.id, label: it.label, d };
      }
      return best ? { id: best.id, label: best.label } : null;
    };

    const setHighlight = (picked: { id: TouchActionId; label: string } | null) => {
      this.selectedId = picked?.id ?? null;
      for (const it of this.radialItems)
        it.el.classList.toggle('hover', it.id === this.selectedId);
      if (picked) {
        this.radialLabelEl.textContent = picked.label;
        this.radialLabelEl.classList.add('show');
      } else {
        this.radialLabelEl.classList.remove('show');
      }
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
        if (this.peckable) this.onPeck();
        else this.onPoop();
      }
    };
    this.actionsBtn.addEventListener('pointerup', endActions);
    this.actionsBtn.addEventListener('pointercancel', endActions);
  }

  setAirborne(v: boolean) {
    if (this.airborne === v) return;
    this.airborne = v;
    this.landBtn.innerHTML = v ? SVG.land : SVG.takeoff;
    this.landBtn.setAttribute('aria-label', v ? 'Pousar' : 'Decolar');
  }
  setVisible(v: boolean) { this.visible = v; this.apply(); if (this.rightStickEl) this.rightStickEl.style.display = (v && this.preset === 'twin-stick') ? 'block' : 'none'; }
  setPeckVisible(v: boolean) { this.peckable = v; }
  private rightStickEl: HTMLElement | null = null;
  private preset: ControlPreset = 'padrao';
  applyPreset(preset: ControlPreset) {
    this.preset = preset;
    const landBtn = document.getElementById('btn-land');
    const accelBtn = document.getElementById('btn-boost');
    const actionsBtn = document.getElementById('btn-actions');
    const resetLandPos = () => {
      if (!landBtn) return;
      landBtn.style.position = '';
      landBtn.style.right = '';
      landBtn.style.bottom = '';
      landBtn.style.zIndex = '';
    };
    if (preset === 'twin-stick') {
      this.ensureRightStick();
      if (this.rightStickEl) this.rightStickEl.style.display = this.visible ? 'block' : 'none';
      if (accelBtn) accelBtn.style.display = 'none';
      if (landBtn) {
        // Pouso/Decolar fica à esquerda do analógico direito, na mesma altura.
        landBtn.style.display = '';
        landBtn.style.position = 'fixed';
        landBtn.style.right = '148px';
        landBtn.style.bottom = '34px';
        landBtn.style.zIndex = '36';
      }
      if (actionsBtn) {
        actionsBtn.style.display = '';
        actionsBtn.style.position = 'fixed';
        actionsBtn.style.right = '18px';
        actionsBtn.style.bottom = '156px';
        actionsBtn.style.zIndex = '40';
      }
    } else if (preset === 'minimalista') {
      if (this.rightStickEl) this.rightStickEl.style.display = 'none';
      this.input.joyRightX = 0; this.input.joyRightY = 0;
      if (landBtn) { landBtn.style.display = 'none'; resetLandPos(); }
      if (accelBtn) accelBtn.style.display = '';
      if (actionsBtn) { actionsBtn.style.display = ''; actionsBtn.style.position = ''; actionsBtn.style.right = ''; actionsBtn.style.bottom = ''; }
    } else {
      if (this.rightStickEl) this.rightStickEl.style.display = 'none';
      this.input.joyRightX = 0; this.input.joyRightY = 0;
      if (landBtn) { landBtn.style.display = ''; resetLandPos(); }
      if (accelBtn) accelBtn.style.display = '';
      if (actionsBtn) { actionsBtn.style.display = ''; actionsBtn.style.position = ''; actionsBtn.style.right = ''; actionsBtn.style.bottom = ''; }
    }
  }
  private ensureRightStick() {
    if (this.rightStickEl) return;
    const el = document.createElement('div');
    el.id = 'joystick-right';
    el.setAttribute('aria-label', 'Analógico direito: acelera, freia/ré e voo lateral');
    el.style.cssText = 'position:fixed;right:20px;bottom:22px;width:116px;height:116px;border-radius:50%;background:rgba(15,23,42,.26);border:2px solid rgba(255,255,255,.45);touch-action:none;z-index:35;display:none;backdrop-filter:blur(4px);';
    const knob = document.createElement('div');
    knob.style.cssText = 'position:absolute;left:36px;top:36px;width:44px;height:44px;border-radius:50%;background:rgba(232,122,46,.92);border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.28);pointer-events:none;';
    el.appendChild(knob);
    let pid: number | null = null;
    const maxR = 36;
    const set = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy);
      if (d > maxR) { dx = dx / d * maxR; dy = dy / d * maxR; }
      this.input.joyRightX = dx / maxR;
      this.input.joyRightY = dy / maxR;
      knob.style.left = (36 + dx) + 'px';
      knob.style.top = (36 + dy) + 'px';
    };
    el.addEventListener('pointerdown', e => { pid = e.pointerId; el.setPointerCapture(e.pointerId); set(e); e.stopPropagation(); });
    el.addEventListener('pointermove', e => { if (pid === e.pointerId) { set(e); e.stopPropagation(); } });
    const end = (e: PointerEvent) => {
      if (pid !== e.pointerId) return;
      pid = null; this.input.joyRightX = 0; this.input.joyRightY = 0;
      knob.style.left = '36px'; knob.style.top = '36px';
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    document.body.appendChild(el);
    this.rightStickEl = el;
  }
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
      this.radialLabelEl.classList.remove('show');
      this.radialOpen = false;
    }
  }
}
