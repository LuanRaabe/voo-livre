// Build 70: textura do correio refeita no padrão lisinho da
// barraquinha de feira — região chapada classificada pela
// geometria, tile próprio do atlas por região (sem o telhado
// pintando por cima do toldo/placa/caixas), detalhes recortados
// pela região, atlas dilatado e normais com vinco.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';

const src = (f: string) => readFileSync(f, 'utf8');

function glbJson(path: string) {
  const data = readFileSync(path);
  const len = data.readUInt32LE(12);
  return JSON.parse(data.subarray(20, 20 + len).toString('utf8'));
}

describe('textura do correio lisinha (build 70)', () => {
  test('pipeline classifica por região e assa tile por região', () => {
    const pipe = src('tools/assets-pipeline/historia.py');
    expect(pipe).toContain('def classify_correio');
    expect(pipe).toContain('def _smooth_regions');
    expect(pipe).toContain('def bake_correio_texture');
    expect(pipe).toContain('def _sign_detail');
    expect(pipe).toContain('crease_deg=42');
    // A pintura antiga por retângulo de posição saiu.
    expect(pipe).not.toContain('rows = (np.sin((y - 0.16) * 55)');
  });

  test('GLB do correio: textura contínua embutida, 1 material', () => {
    const gltf = glbJson('assets/correio.glb');
    expect(gltf.materials.length).toBe(1);
    expect(gltf.images.length).toBe(1);
    expect(gltf.extras.build).toBe(70);
    const prim = gltf.meshes[0].primitives[0];
    expect(prim.attributes.TEXCOORD_0).toBeDefined();
    expect(prim.attributes.COLOR_0).toBeDefined();
  });

  test('versão build 70 / v1.30.2', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.30.2'");
    expect(version).toContain('BUILD_NUMBER = 70');
    expect(JSON.parse(src('package.json')).version).toBe('1.30.2');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.30.2] - 2026-12-28');
    expect(changelog).toContain('Build 70');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.30.2...HEAD');
  });
});
