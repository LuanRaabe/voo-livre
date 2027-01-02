import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';

const source = (path: string) => readProjectSource(path);

describe('runtime architecture', () => {
  const runtimeModules = [
    'src/gameplay/gameRuntime.ts',
    'src/gameplay/gameBootstrap.ts',
    'src/gameplay/gameProgression.ts',
    'src/gameplay/gameSession.ts',
    'src/gameplay/gameActions.ts',
    'src/gameplay/gameInput.ts',
    'src/gameplay/gameFrame.ts',
    'src/gameplay/gameSimulation.ts',
    'src/gameplay/gameWorldFrame.ts',
    'src/gameplay/gameStoryController.ts',
    'src/gameplay/gameRenderer.ts',
    'src/debug/registerGameProbe.ts',
    'src/debug/gameDebugController.ts',
    'src/debug/debugLaunchOptions.ts',
    'src/ui/controlSettingsPanel.ts',
    'src/ui/gameMenuController.ts',
    'src/ui/gameMapController.ts',
    'src/ui/gamePauseController.ts',
  ];

  test('runtime modules use independent contracts, never main.ts', () => {
    for (const path of runtimeModules) {
      const code = source(path);
      expect(code, path).not.toMatch(/from\s+['"][^'"]*\/main['"]/);
    }

    for (const path of [
      'src/gameplay/gameSession.ts',
      'src/gameplay/gameActions.ts',
      'src/gameplay/gameSimulation.ts',
      'src/gameplay/gameRenderer.ts',
      'src/debug/registerGameProbe.ts',
    ]) {
      expect(source(path), path).toContain('gameRuntimeContext');
    }
  });

  test('simulation input and world updates are separate frame stages', () => {
    const simulation = source('src/gameplay/gameSimulation.ts');
    const input = source('src/gameplay/gameInput.ts');
    const frame = source('src/gameplay/gameFrame.ts');
    const worldFrame = source('src/gameplay/gameWorldFrame.ts');
    const renderer = source('src/gameplay/gameRenderer.ts');

    expect(simulation).toContain('gameInput.prepare(dt)');
    expect(input).toContain('prepare(dt: number)');
    expect(frame).toContain('createGameWorldFrame(context)');
    expect(frame).toContain('worldFrame.update(dt)');
    expect(renderer).toContain('updateWorld(dt)');
    expect(renderer).not.toContain('context.missions.update');
    expect(worldFrame).toContain('context.missions.update');
  });

  test('main.ts is a composition root for the extracted runtime', () => {
    const main = source('src/main.ts');

    expect(main).toContain("import { createGameRuntime } from './gameplay/gameRuntime'");
    expect(main).toContain('createGameBootstrap()');
    expect(main).toContain('const runtimeContext = createGameRuntimeContext();');
    expect(main).toContain('gameRuntime = createGameRuntime(runtimeContext);');
    expect(main).toContain('registerGameProbe(runtimeContext, gameRuntime);');
    expect(main).toContain('const storyController = createGameStoryController({');
    expect(main).toContain('runDebugLaunchOptions({');
    expect(main).toContain('const menuController = createGameMenuController({');
    expect(main).toContain("$('btn-skip-intro').addEventListener('click', () => gameRuntime.finishIntro());");
    expect(main).toContain('new Loop(CONFIG.fixedStep, gameRuntime.update, gameRuntime.render).start();');
  });
});
