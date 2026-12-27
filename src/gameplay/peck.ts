// Ciscar (build 49): habilidade do pássaro pousado — só na grama
// (célula P: praça/parque/canteiro) ou na terra/areia (célula A).
// Cada ciscada completa tem 25% de achar uma minhoca. Lógica pura
// e testável; a animação usa o peck da pose (birds/animation).
export const WORM_CHANCE = 0.25;
export const PECK_DURATION = 0.95; // s de animação da ciscada
export const PECK_COOLDOWN = 0.35; // s entre ciscadas
export const WORM_SCORE = 10;
export const WORM_HUNGER = 24; // minhoca enche bem

// Grama ou terra: as únicas células onde ciscar faz sentido.
// Calçada (S), asfalto (V/X), praça pavimentada (E), lote (C),
// píer (I) e mar (M) não têm minhoca.
export function canPeckCell(cell: string): boolean {
  return cell === 'P' || cell === 'A';
}

export const rollWorm = (rng: () => number = Math.random) => rng() < WORM_CHANCE;

// Envelope da ciscada: 3 bicadas rápidas dentro da duração,
// 0 no começo/fim (casa com pose.peck 0..1 do modelo).
export function peckPoseAmount(elapsed: number, duration = PECK_DURATION): number {
  if (elapsed <= 0 || elapsed >= duration) return 0;
  const p = elapsed / duration;
  const cycle = (p * 3) % 1;
  const hit = Math.sin(Math.PI * cycle);
  const envelope = Math.min(1, p / 0.12, (1 - p) / 0.18);
  return hit * hit * Math.max(0, envelope);
}
