// Loop com passo fixo de simulação e delta clampado. O render
// recebe alpha (fração do passo acumulado) pra interpolar entre
// o estado anterior e o atual — sem isso, em telas de 90/120 Hz
// o pássaro anda em trancos de 60 Hz (build 15, anti-judder).
//
// Build 89 (skill threejs-animation): o tick roda via
// renderer.setAnimationLoop, como a skill recomenda sobre o
// requestAnimationFrame manual (é o caminho que o three mantém
// e o que entrega frames pra uma eventual sessão WebXR). O
// acumulador de passo fixo e o clamp de dt (0,1 s — proteção
// pós-aba-oculta equivalente à do THREE.Timer da skill, que não
// existe no core do three r170 deste projeto) seguem iguais.
export class Loop {
  private last = 0; private acc = 0; private raf = 0;
  constructor(private step: number, private update: (dt: number) => void,
              private render: (dt: number, alpha: number) => void,
              private renderer?: any) {}
  start() {
    const tick = (t: number) => {
      if (!this.renderer) this.raf = requestAnimationFrame(tick);
      try {
        const dt = Math.min(0.1, this.last ? (t - this.last) / 1000 : this.step);
        this.last = t;
        this.acc += dt;
        let n = 0;
        while (this.acc >= this.step && n < 5) { this.update(this.step); this.acc -= this.step; n++; }
        if (n === 5) this.acc = 0;
        this.render(dt, Math.min(1, this.acc / this.step));
      } catch (e) { console.error(e); }
    };
    if (this.renderer) this.renderer.setAnimationLoop(tick);
    else this.raf = requestAnimationFrame(tick);
  }
  stop() {
    if (this.renderer) this.renderer.setAnimationLoop(null);
    else cancelAnimationFrame(this.raf);
  }
}
