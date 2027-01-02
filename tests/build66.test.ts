// Build 66: skills 3/3 — vento nas copas por shader, environment
// leve pros heróis e progresso real de boot.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { WIND_ASSETS } from '../src/assets/glbAssets';

const src = (path: string) => readProjectSource(path);

describe('vento, environment e boot das skills (build 66)', () => {
  test('vento só em árvore/palmeira instanciadas, por altura do vértice', () => {
    expect([...WIND_ASSETS].sort()).toEqual(
      ['arvore', 'arvore-lod', 'palmeira', 'palmeira-lod']);
    const glb = src('src/assets/glbAssets.ts');
    expect(glb).toContain('uniform float uWindTime;');
    expect(glb).toContain('float windK = smoothstep(1.8, 5.5, position.y);');
    expect(glb).toContain("instanceMatrix[3][0] * 0.35");
    expect(glb).toContain("'-wind'");
    expect(src('src/gameplay/gameRenderer.ts')).toContain('context.setWindTime(context.envTime);');
  });

  test('environment PMREM próprio, intensidade baixa', () => {
    const env = src('src/world/environment.ts');
    expect(env).toContain('export function createHeroEnvironment');
    expect(env).toContain('new THREE.PMREMGenerator(renderer)');
    const bootstrap = src('src/gameplay/gameBootstrap.ts');
    expect(bootstrap).toContain('scene.environment = createHeroEnvironment(renderer);');
    expect(bootstrap).toContain('scene.environmentIntensity = 0.3;');
  });

  test('progresso real do preload no menu', () => {
    const glb = src('src/assets/glbAssets.ts');
    expect(glb).toContain('onProgress?: (done: number, total: number) => void');
    expect(glb).toContain('done++; onProgress?.(done, total);');
    expect(src('src/ui/menu.ts')).toContain('id="assets-progress"');
    expect(src('src/main.ts')).toContain('Carregando modelos… ${done}/${total}');
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.0'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('Build 66 — vento nas copas, environment leve e progresso de boot');
    expect(changelog).toContain('| 66 | minor | v1.28.0 |');
  });
});
