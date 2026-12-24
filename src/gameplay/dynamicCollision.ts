// Colisão com corpos dinâmicos (pedestre, carro, outro pássaro):
// empurrão horizontal suave e limitado por frame — nunca snap
// vertical, nunca teleporte. Lógica pura, testável sem navegador.
import type { FlightState } from '../birds/flight';

export interface CircleBody { x: number; z: number; r: number; h: number; }
export interface AabbBody { x: number; z: number; halfX: number; halfZ: number; h: number; }
export interface PushResult { hit: boolean; nx: number; nz: number; depth: number; }

const NO_HIT: PushResult = { hit: false, nx: 0, nz: 0, depth: 0 };
const MAX_PUSH_SPEED = 11; // m/s de empurrão máximo

// Cilindro (pedestre / outro pássaro): se o pássaro está abaixo do
// topo do corpo e os círculos se sobrepõem, empurra pra fora na
// horizontal. Na cabeça do pedestre não pousa: empurra igual.
export function resolveCircleBody(
  s: FlightState, body: CircleBody, birdRadius: number, dt: number,
): PushResult {
  if (s.y > body.h + birdRadius) return NO_HIT;
  const dx = s.x - body.x, dz = s.z - body.z;
  const dist = Math.hypot(dx, dz);
  const minDist = body.r + birdRadius;
  if (dist >= minDist) return NO_HIT;
  // Centro exato: empurra contra o rumo do pássaro.
  const nx = dist > 1e-4 ? dx / dist : -Math.sin(s.heading);
  const nz = dist > 1e-4 ? dz / dist : -Math.cos(s.heading);
  const depth = minDist - dist;
  const push = Math.min(depth, MAX_PUSH_SPEED * dt);
  s.x += nx * push;
  s.z += nz * push;
  return { hit: true, nx, nz, depth };
}

// Caixa (carro): empurra pra fora pela borda mais próxima, limitado
// por frame. Acima do teto não empurra (pouso no teto é permitido
// e tratado como superfície no main).
export function resolveAabbBody(
  s: FlightState, body: AabbBody, birdRadius: number, dt: number,
): PushResult {
  if (s.y > body.h + 0.18) return NO_HIT;
  const dx = s.x - body.x, dz = s.z - body.z;
  const overlapX = body.halfX + birdRadius - Math.abs(dx);
  const overlapZ = body.halfZ + birdRadius - Math.abs(dz);
  if (overlapX <= 0 || overlapZ <= 0) return NO_HIT;
  if (overlapX < overlapZ) {
    const nx = dx >= 0 ? 1 : -1;
    s.x += nx * Math.min(overlapX, MAX_PUSH_SPEED * dt);
    return { hit: true, nx, nz: 0, depth: overlapX };
  }
  const nz = dz >= 0 ? 1 : -1;
  s.z += nz * Math.min(overlapZ, MAX_PUSH_SPEED * dt);
  return { hit: true, nx: 0, nz, depth: overlapZ };
}

// Pássaro x pássaro (bot): esfera suave em 3D, empurrão horizontal.
export function resolveBirdBody(
  s: FlightState, other: { x: number; y: number; z: number },
  radius: number, dt: number,
): PushResult {
  const dx = s.x - other.x, dy = s.y - other.y, dz = s.z - other.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist >= radius) return NO_HIT;
  const horiz = Math.hypot(dx, dz);
  const nx = horiz > 1e-4 ? dx / horiz : -Math.sin(s.heading);
  const nz = horiz > 1e-4 ? dz / horiz : -Math.cos(s.heading);
  const depth = radius - dist;
  const push = Math.min(depth, MAX_PUSH_SPEED * dt);
  s.x += nx * push;
  s.z += nz * push;
  return { hit: true, nx, nz, depth };
}
