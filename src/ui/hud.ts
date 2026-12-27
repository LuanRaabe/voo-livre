// HUD: energia, fome, velocidade/altitude, pontos, toast e debug.
export class Hud {
  el: HTMLElement;
  private energyFill: HTMLElement; private hungerFill: HTMLElement;
  private scoreEl: HTMLElement; private speedEl: HTMLElement; private toastEl: HTMLElement;
  private debugEl: HTMLElement; private toastUntil = 0;
  constructor(parent: HTMLElement, onPause: () => void, onMute: () => boolean) {
    this.el = document.createElement('div');
    this.el.id = 'hud';
    this.el.innerHTML = `
      <div id="hud-top">
        <div class="hud-bars">
          <div class="bar-row"><span>Energia</span><div class="bar"><div id="bar-energy"></div></div></div>
          <div class="bar-row"><span>Fome</span><div class="bar"><div id="bar-hunger"></div></div></div>
        </div>
        <div id="hud-score">0 pts</div>
        <div id="hud-buttons">
          <button id="btn-mute" aria-label="Som">♪</button>
          <button id="btn-pause" aria-label="Pausar">❚❚</button>
        </div>
      </div>
      <div id="hud-bottom">
        <div id="hud-speed">0 km/h · 0 m</div>
        <div id="hud-hint">A/D vira · W/S mergulha/sobe · Espaço bate asa (empuxo no bico) · Shift mergulho · E pouso · F cocô</div>
      </div>
      <div id="toast"></div>
      <div id="debug" style="display:none"></div>`;
    parent.appendChild(this.el);
    this.energyFill = this.el.querySelector('#bar-energy')!;
    this.hungerFill = this.el.querySelector('#bar-hunger')!;
    this.scoreEl = this.el.querySelector('#hud-score')!;
    this.speedEl = this.el.querySelector('#hud-speed')!;
    this.toastEl = this.el.querySelector('#toast')!;
    this.debugEl = this.el.querySelector('#debug')!;
    (this.el.querySelector('#btn-pause') as HTMLElement).addEventListener('click', onPause);
    const muteBtn = this.el.querySelector('#btn-mute') as HTMLElement;
    muteBtn.addEventListener('click', () => { muteBtn.textContent = onMute() ? '♪̶' : '♪'; });
  }
  setVisible(v: boolean) { this.el.style.display = v ? 'block' : 'none'; }
  update(energy: number, hunger: number, score: number, speed: number, alt: number, landed: boolean) {
    this.energyFill.style.width = energy + '%';
    this.energyFill.style.background = energy < 22 ? '#e63946' : '#ffd23f';
    this.hungerFill.style.width = hunger + '%';
    this.hungerFill.style.background = hunger < 22 ? '#e63946' : '#7bc950';
    this.scoreEl.textContent = score + ' pts';
    this.speedEl.textContent = landed ? 'pousado · E ou Espaço pra decolar'
      : `${Math.round(speed * 3.6)} km/h · ${Math.max(0, Math.round(alt))} m`;
  }
  toast(msg: string, t: number) { this.toastEl.textContent = msg; this.toastEl.classList.add('show'); this.toastUntil = t + 2.6; }
  tickToast(t: number) { if (t > this.toastUntil) this.toastEl.classList.remove('show'); }
  debug(text: string | null) {
    this.debugEl.style.display = text ? 'block' : 'none';
    if (text) this.debugEl.textContent = text;
  }
}
