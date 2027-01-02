import type { GameRuntimeContext } from './gameRuntimeContext';
import type { GameRuntimeActions } from './gameActions';
import { createGameRenderer } from './gameRenderer';
import { createGameSimulation } from './gameSimulation';
import { createGameWorldFrame } from './gameWorldFrame';

export function createGameFrame(context: GameRuntimeContext, actions: GameRuntimeActions) {
  const worldFrame = createGameWorldFrame(context);
  return {
    ...createGameSimulation(context, actions),
    ...createGameRenderer(context, actions, dt => worldFrame.update(dt)),
  };
}
