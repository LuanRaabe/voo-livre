// Build 64: skills 1/3 — performance/materiais do relatório 3D.
// FrontSide nos sólidos, Lambert nos props instanciados, sombra
// só onde lê, chão do anel externo 256², textura do pedestre
// menor na GPU.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { FRONTSIDE_ASSETS, LAMBERT_ASSETS } from '../src/assets/glbAssets';

const src = (f: string) => readFileSync(f, 'utf8');

describe('performance e materiais das skills (build 64)', () => {
  test('sólidos fechados FrontSide; asa/copa/lona seguem doubleSided', () => {
    for (const n of ['predio', 'predio-lod', 'carro', 'banco', 'poste',
                     'lixeira', 'pier', 'pizza', 'nuvem'])
      expect(FRONTSIDE_ASSETS.has(n)).toBe(true);
    for (const n of ['pombo', 'corvo', 'gaivota', 'galinha', 'dragao',
                     'arvore', 'palmeira', 'barraca', 'guarda-sol',
                     'pedestre'])
      expect(FRONTSIDE_ASSETS.has(n)).toBe(false);
    expect(src('src/assets/glbAssets.ts'))
      .toContain('if (FRONTSIDE_ASSETS.has(name)) mat.side = THREE.FrontSide;');
  });

  test('props instanciados Lambert; heróis seguem Standard', () => {
    for (const n of ['predio', 'predio-lod', 'arvore', 'palmeira',
                     'barraca', 'banco', 'poste', 'lixeira', 'arbusto',
                     'pier', 'nuvem'])
      expect(LAMBERT_ASSETS.has(n)).toBe(true);
    for (const n of ['carro', 'pedestre', 'pombo', 'pizza'])
      expect(LAMBERT_ASSETS.has(n)).toBe(false);
    const glb = src('src/assets/glbAssets.ts');
    expect(glb).toContain('new THREE.MeshLambertMaterial({');
    expect(glb).toContain('vertexColors: !!base.vertexColors');
    expect(glb).toContain("'voo-variant-' + (LAMBERT_ASSETS.has(name) ? 'lambert-' : '')");
  });

  test('sombra só onde lê: banco/lixeira/arbusto/comida não projetam', () => {
    const cb = src('src/world/chunkBuilder.ts');
    expect(cb).toContain("addAsset('arbusto', bushes, false);");
    expect(cb).not.toContain("addAsset('lixeira', byKind('lixeira').map(p => ({\n        x: p.x * CS, y: 0, z: p.z * CS, sx: 1, sy: 1, sz: 1,\n      })), propShadow);");
    expect(src('src/gameplay/food.ts'))
      .toContain('mesh.traverse((o: any) => { if (o.isMesh) o.castShadow = false; });');
  });

  test('chão do anel externo em 256² e textura do pedestre pela metade', () => {
    expect(src('src/world/chunkBuilder.ts'))
      .toContain('const S = level === 0 ? 8 : 16;');
    const glb = src('src/assets/glbAssets.ts');
    expect(glb).toContain("name === 'pedestre' && mat.map.image");
    expect(glb).toContain('c.width = Math.max(1, img.width >> 1);');
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.0'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('Build 64 — performance e materiais das skills');
    expect(changelog).toContain('| 64 | patch | v1.27.1 |');
  });
});
