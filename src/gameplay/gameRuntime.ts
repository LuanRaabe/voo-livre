import type { GameRuntimeContext } from './gameRuntimeContext';
import { createGameActions } from './gameActions';
import { createGameFrame } from './gameFrame';
import { createGameSession } from './gameSession';

export function createGameRuntime(context: GameRuntimeContext) {
  const session = createGameSession(context);
  const actions = createGameActions(context);
  const frame = createGameFrame(context, actions);
  return { ...session, ...actions, ...frame };
}
