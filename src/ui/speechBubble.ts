// Balão de fala da história (build 68): nome + fala curta preso
// a um ponto 3D (cabeça do personagem, parceiro, correio),
// projetado pra tela a cada frame. Some quando o âncora sai da
// tela ou fica atrás da câmera. Não bloqueia toque (pointer-events
// none) e respeita as safe areas pelo clamp nas bordas.
export class SpeechBubble {
  private el: HTMLElement;
  private nameEl: HTMLElement;
  private textEl: HTMLElement;
  private anchor: { x: number; y: number; z: number } | null = null;
  private vec: any = null;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = 'speech-bubble';
    this.el.style.display = 'none';
    this.el.innerHTML =
      '<strong id="speech-bubble-name"></strong>' +
      '<span id="speech-bubble-text"></span>';
    parent.appendChild(this.el);
    this.nameEl = this.el.querySelector('#speech-bubble-name')!;
    this.textEl = this.el.querySelector('#speech-bubble-text')!;
  }

  show(name: string, text: string,
       anchor: { x: number; y: number; z: number }): void {
    if (this.nameEl.textContent !== name) this.nameEl.textContent = name;
    if (this.textEl.textContent !== text) this.textEl.textContent = text;
    this.anchor = anchor;
    this.el.style.display = 'block';
  }

  hide(): void {
    this.anchor = null;
    this.el.style.display = 'none';
  }

  get visible(): boolean { return this.anchor !== null; }

  // Projeta o âncora 3D pra tela. camera é a PerspectiveCamera
  // do jogo; atrás da câmera (z de NDC > 1) esconde.
  update(camera: any): void {
    if (!this.anchor) return;
    if (!this.vec) this.vec = new THREE.Vector3();
    this.vec.set(this.anchor.x, this.anchor.y, this.anchor.z)
      .project(camera);
    if (this.vec.z > 1 || this.vec.z < -1) {
      this.el.style.visibility = 'hidden';
      return;
    }
    const w = window.innerWidth, h = window.innerHeight;
    const x = (this.vec.x * 0.5 + 0.5) * w;
    const y = (-this.vec.y * 0.5 + 0.5) * h;
    const half = Math.min(150, w / 2 - 12);
    const cx = Math.max(half + 8, Math.min(w - half - 8, x));
    const cy = Math.max(86, Math.min(h - 120, y));
    this.el.style.visibility = 'visible';
    this.el.style.left = cx + 'px';
    this.el.style.top = cy + 'px';
  }
}
