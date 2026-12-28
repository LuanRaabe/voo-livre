// Trilha de voo (build 69): caminho recente do pássaro desenhado no
// mapa completo. Amostra a posição a cada passo mínimo (para não encher
// o mapa de pontos parados), guarda só os últimos pontos e recomeça se
// houver um salto grande (teleporte ou troca de cidade).
import type { MapPin } from './minimap';

export const TRAIL_MAX_POINTS = 320;
export const TRAIL_MIN_STEP = 6;
export const TRAIL_RESET_JUMP = 500;

export interface FlightTrail {
  points: MapPin[];
}

export function createFlightTrail(): FlightTrail {
  return { points: [] };
}

export function resetFlightTrail(trail: FlightTrail): void {
  trail.points = [];
}

// Devolve true quando adicionou (ou recomeçou) um ponto.
export function pushFlightTrail(
  trail: FlightTrail, x: number, z: number,
  minStep = TRAIL_MIN_STEP, maxPoints = TRAIL_MAX_POINTS, resetJump = TRAIL_RESET_JUMP,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const last = trail.points[trail.points.length - 1];
  if (last) {
    const d = Math.hypot(x - last.x, z - last.z);
    if (d < minStep) return false;
    if (d > resetJump) {
      trail.points = [{ x, z }];
      return true;
    }
  }
  trail.points.push({ x, z });
  if (trail.points.length > maxPoints) trail.points.splice(0, trail.points.length - maxPoints);
  return true;
}
