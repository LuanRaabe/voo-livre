// Fome e energia: bater asa gasta energia, planar recupera; fome zera a recuperação.
export class Hunger {
  hunger = 82; energy = 100;
  // envelope FÍSICO (build 16): 1 = botão segurado batendo (gasta),
  // 0 = planeio/ciclo visual automático (recupera). Dreno menor
  // que na build 15 porque agora segurar é batida contínua.
  update(dt: number, flapping: boolean | number, drain: number) {
    const env = typeof flapping === 'number'
      ? Math.max(0, Math.min(1, flapping)) : flapping ? 1 : 0;
    this.hunger = Math.max(0, this.hunger - dt * (100 / 260));
    this.energy = Math.max(0, Math.min(100,
      this.energy - drain * env * dt
      + (this.hunger > 4 ? 11 : 2.5) * (1 - env) * dt));
  }
  eat(amount: number) {
    this.hunger = Math.min(100, this.hunger + amount);
    this.energy = Math.min(100, this.energy + 42);
  }
}
