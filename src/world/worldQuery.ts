// Contrato tipado de consulta ao mundo compartilhado pelos sistemas de
// gameplay e ambiente (evita acoplar no Collision inteiro ou usar `as any`).
import type { CellChar } from './cityTypes';

export interface WorldQuery {
  readonly cellSize: number;
  cellAt(x: number, z: number): CellChar;
  terrainAt(x: number, z: number): number;
  surfaceAt(x: number, z: number, refY?: number): number;
}
