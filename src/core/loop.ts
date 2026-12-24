// Loop com passo fixo de simulação e delta clampado.
export class Loop {
  private last = 0; private acc = 0; private raf = 0;
  constructor(private step: number, private update: (dt: number) => void, private render: (dt: number) => void) {}
  start() {
    const tick = (t: number) => {
      this.raf = requestAnimationFrame(tick);
      try {
        const dt = Math.min(0.1, this.last ? (t - this.last) / 1000 : this.step);
        this.last = t;
        this.acc += dt;
        let n = 0;
        while (this.acc >= this.step && n < 5) { this.update(this.step); this.acc -= this.step; n++; }
        if (n === 5) this.acc = 0;
        this.render(dt);
      } catch (e) { console.error(e); }
    };
    this.raf = requestAnimationFrame(tick);
  }
  stop() { cancelAnimationFrame(this.raf); }
}
