// Contrato comum de ciclo de vida para sistemas do jogo (Fase 2).
// Facilita reset centralizado ao trocar de mapa e limpeza de recursos.

export interface GameSystem {
  update?(dt: number, simTime: number): void;
  reset?(): void;
  dispose?(...args: any[]): void;
}
