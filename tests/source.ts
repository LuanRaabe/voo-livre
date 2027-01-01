import { readFileSync } from 'node:fs';

export function readProjectSource(path: string): string {
  const source = readFileSync(path, 'utf8');
  if (path !== 'src/main.ts') return source;
  const runtimeModules = [
    'src/gameplay/gameRuntime.ts',
    'src/gameplay/gameSession.ts',
    'src/gameplay/gameActions.ts',
    'src/gameplay/gameFrame.ts',
    'src/gameplay/gameSimulation.ts',
    'src/gameplay/gameRenderer.ts',
    'src/debug/registerGameProbe.ts',
  ].map(modulePath => readFileSync(modulePath, 'utf8'));
  // Keep feature assertions independent of the runtime context/API prefixes.
  return [source, ...runtimeModules].join('\n').replace(/\b(?:context|api)\./g, '');
}
