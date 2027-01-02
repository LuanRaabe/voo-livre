// Loop com passo fixo de simulação e delta clampado. O render
// recebe alpha (fração do passo acumulado) pra interpolar entre
// o estado anterior e o atual — sem isso, em telas de 90/120 Hz
// o pássaro anda em trancos de 60 Hz (build 15, anti-judder).
import { FixedTimestep } from './fixedStep';

export class Loop {
  private last = 0; private raf = 0;
  private readonly fixedStep: FixedTimestep;
  constructor(private step: number, private update: (dt: number) => void,
              private render: (dt: number, alpha: number) => void) {
    this.fixedStep = new FixedTimestep(step, 5);
  }
  start() {
    const tick = (t: number) => {
      this.raf = requestAnimationFrame(tick);
      try {
        const dt = Math.min(0.1, this.last ? (t - this.last) / 1000 : this.step);
        this.last = t;
        const alpha = this.fixedStep.advance(dt, this.update);
        this.render(dt, alpha);
      } catch (e) { console.error(e); }
    };
    this.raf = requestAnimationFrame(tick);
  }
  stop() { cancelAnimationFrame(this.raf); }
}
