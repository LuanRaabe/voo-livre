// Fome e energia: bater asa gasta energia, planar recupera; fome zera a recuperação.
export class Hunger {
  hunger = 82; energy = 100;
  update(dt: number, flapping: boolean, drain: number) {
    this.hunger = Math.max(0, this.hunger - dt * (100 / 260));
    if (flapping) this.energy = Math.max(0, this.energy - drain * dt);
    else this.energy = Math.min(100, this.energy + (this.hunger > 4 ? 11 : 2.5) * dt);
  }
  eat(amount: number) {
    this.hunger = Math.min(100, this.hunger + amount);
    this.energy = Math.min(100, this.energy + 42);
  }
}
