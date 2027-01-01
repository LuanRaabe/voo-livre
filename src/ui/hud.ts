// HUD: energia, fome (só Modo Livre), velocidade/altitude,
// pontos, toast e debug. O mudo mora no menu de pausa (build 67).
// Build 49: a dica de controles troca conforme o aparelho em uso
// (controlHints) — o main chama setHint quando contexto/situação muda.
export class Hud {
  el: HTMLElement;
  private energyFill: HTMLElement; private hungerFill: HTMLElement;
  private hungerRow: HTMLElement;
  private scoreEl: HTMLElement; private speedEl: HTMLElement; private toastEl: HTMLElement;
  private comboEl: HTMLElement;
  private pinEl: HTMLElement; private pinArrowEl: HTMLElement; private pinTextEl: HTMLElement;
  private debugEl: HTMLElement; private toastUntil = 0;
  private hintEl: HTMLElement; private landedLabel = 'Pousado';
  constructor(parent: HTMLElement, onPause: () => void, onPinCycle?: () => void) {
    this.el = document.createElement('div');
    this.el.id = 'hud';
    this.el.innerHTML = `
      <div id="hud-top">
        <div class="hud-bars">
          <div class="bar-row"><span>Energia</span><div class="bar"><div id="bar-energy"></div></div></div>
          <div class="bar-row" id="row-hunger"><span>Fome</span><div class="bar"><div id="bar-hunger"></div></div></div>
        </div>
        <div id="hud-score">0 pts</div>
      </div>
      <div id="hud-buttons">
        <button id="btn-pause" aria-label="Pausar"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.4"/><rect x="14" y="5" width="4" height="14" rx="1.4"/></svg></button>
      </div>
      <div id="hud-bottom">
        <div id="hud-speed">0 km/h · 0 m</div>
        <div id="hud-hint"></div>
      </div>
      <div id="hud-combo"></div>
      <button id="hud-pin" type="button" aria-label="Trocar o alfinete do HUD"><span id="hud-pin-arrow"><svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path d="M12 2L20.5 21L12 16.2L3.5 21Z" fill="currentColor" stroke="rgba(0,0,0,.45)" stroke-width="1.2" stroke-linejoin="round"/></svg></span><span id="hud-pin-text"></span></button>
      <div id="toast"></div>
      <div id="debug" style="display:none"></div>`;
    parent.appendChild(this.el);
    this.energyFill = this.el.querySelector('#bar-energy')!;
    this.hungerFill = this.el.querySelector('#bar-hunger')!;
    this.scoreEl = this.el.querySelector('#hud-score')!;
    this.speedEl = this.el.querySelector('#hud-speed')!;
    this.toastEl = this.el.querySelector('#toast')!;
    this.comboEl = this.el.querySelector('#hud-combo')!;
    this.pinEl = this.el.querySelector('#hud-pin')!;
    this.pinArrowEl = this.el.querySelector('#hud-pin-arrow')!;
    this.pinTextEl = this.el.querySelector('#hud-pin-text')!;
    this.debugEl = this.el.querySelector('#debug')!;
    this.hintEl = this.el.querySelector('#hud-hint')!;
    (this.el.querySelector('#btn-pause') as HTMLElement).addEventListener('click', onPause);
    if (onPinCycle) this.pinEl.addEventListener('click', onPinCycle);
    this.hungerRow = this.el.querySelector('#row-hunger')!;
  }
  setVisible(v: boolean) { this.el.style.display = v ? 'block' : 'none'; }
  // Build 67: sem mecânica de fome no Modo História — a barra some.
  setHungerVisible(v: boolean) { this.hungerRow.style.display = v ? 'flex' : 'none'; }
  // Modo História: sem mostrador de velocidade/altura nem placar de pontos.
  setStatsVisible(v: boolean) {
    const d = v ? '' : 'none';
    this.scoreEl.style.display = d;
    this.speedEl.style.display = d;
  }
  setHint(text: string, landedLabel: string) {
    if (this.hintEl.textContent !== text) this.hintEl.textContent = text;
    this.landedLabel = landedLabel;
  }
  update(energy: number, hunger: number, score: number, speed: number, alt: number, landed: boolean) {
    this.energyFill.style.width = energy + '%';
    this.energyFill.style.background = energy < 22 ? '#e63946' : '#ffd23f';
    this.hungerFill.style.width = hunger + '%';
    this.hungerFill.style.background = hunger < 22 ? '#e63946' : '#7bc950';
    this.scoreEl.textContent = score + ' pts';
    this.speedEl.textContent = landed ? this.landedLabel
      : `${Math.round(speed * 3.6)} km/h · ${Math.max(0, Math.round(alt))} m`;
  }
  // Build 62: aviso do combo de acertos (some quando o label é null).
  setCombo(text: string | null) {
    this.comboEl.textContent = text ?? '';
    this.comboEl.classList.toggle('show', !!text);
  }
  // Build 80: distância e seta do alfinete ativo (some quando null).
  setPin(text: string | null, arrowDeg = 0) {
    this.pinEl.classList.toggle('show', !!text);
    if (text) this.pinTextEl.textContent = text;
    this.pinArrowEl.style.transform = `rotate(${arrowDeg}deg)`;
  }
  toast(msg: string, t: number) { this.toastEl.textContent = msg; this.toastEl.classList.add('show'); this.toastUntil = t + 2.6; }
  tickToast(t: number) { if (t > this.toastUntil) this.toastEl.classList.remove('show'); }
  debug(text: string | null) {
    this.debugEl.style.display = text ? 'block' : 'none';
    if (text) this.debugEl.textContent = text;
  }
}
