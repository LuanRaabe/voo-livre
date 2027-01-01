import type { GameRuntimeContext } from '../main';
import type { GameRuntimeActions } from './gameActions';
import { createGameRenderer } from './gameRenderer';
import { createGameSimulation } from './gameSimulation';

export function createGameFrame(context: GameRuntimeContext, actions: GameRuntimeActions) {
  return {
    ...createGameSimulation(context, actions),
    ...createGameRenderer(context, actions),
  };
}
