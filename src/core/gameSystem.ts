// Contrato comum e tipado para atualizar, reiniciar e liberar sistemas.
export interface GameSystem<TContext = void, TResult = void> {
  update(dt: number, context: TContext): TResult;
  reset(): void;
  dispose(): void;
}
