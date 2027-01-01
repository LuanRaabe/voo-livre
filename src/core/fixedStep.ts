// Acumulador de fixed timestep (Fase 3).
// Garante passos consistentes de física independente do FPS (60/120 Hz)
// e evita "espiral da morte" após engasgos longos limitando sub-steps.

export class FixedTimestep {
  private acc = 0;

  constructor(
    readonly step = 1 / 60,
    readonly maxSubSteps = 5,
    readonly resetOnSaturate = true,
  ) {}

  advance(dt: number, fn: (fixedDt: number) => void): number {
    this.acc += Math.min(dt, this.step * this.maxSubSteps);
    let steps = 0;
    while (this.acc >= this.step && steps < this.maxSubSteps) {
      fn(this.step);
      this.acc -= this.step;
      steps++;
    }
    if (this.resetOnSaturate && steps === this.maxSubSteps) {
      this.acc = 0;
    }
    return Math.min(1, this.acc / this.step); // alpha para interpolação
  }

  reset(): void {
    this.acc = 0;
  }
}
