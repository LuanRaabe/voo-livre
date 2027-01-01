// Utilitários puros de caixa orientada 2D (OBB) e ângulo (Fase 4).
// Compartilhados entre carona no teto de veículos, colisões e testes.

export interface Vec2 {
  x: number;
  z: number;
}

export interface Obb2D {
  x: number;
  z: number;
  heading: number;
  halfW: number;
  halfL: number;
}

/** Normaliza um ângulo em radianos para o intervalo [-PI, PI]. */
export function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Rotaciona um deslocamento 2D no plano XZ pelo ângulo `yaw` (radianos). */
export function rotate2D(dx: number, dz: number, yaw: number): Vec2 {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return {
    x: dx * c + dz * s,
    z: -dx * s + dz * c,
  };
}

/** Converte um deslocamento no mundo (relativo ao centro do OBB) para coordenadas locais. */
export function worldOffsetToLocalOBB(dx: number, dz: number, heading: number): Vec2 {
  return rotate2D(dx, dz, -heading);
}

/** Verifica se o ponto local (lx, lz) está dentro dos limites do OBB com margem opcional. */
export function isLocalInsideOBB(
  lx: number,
  lz: number,
  halfW: number,
  halfL: number,
  margin = 0,
): boolean {
  return Math.abs(lx) <= halfW + margin && Math.abs(lz) <= halfL + margin;
}

/** Verifica se um ponto de mundo (px, pz) está dentro de um OBB com margem opcional. */
export function isPointInsideOBB(px: number, pz: number, obb: Obb2D, margin = 0): boolean {
  const local = worldOffsetToLocalOBB(px - obb.x, pz - obb.z, obb.heading);
  return isLocalInsideOBB(local.x, local.z, obb.halfW, obb.halfL, margin);
}
