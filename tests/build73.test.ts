// Build 71: correio dos pombos refeito do mesmo jeito que os
// prédios — geometria construída por peças retas com canto vivo
// (sobrado, telhado, terraço pousável com mureta, pombal, placa
// com envelope, toldo listrado, porta, vitrine, caixas azuis,
// faixa de buraquinhos), atlas de paleta + AO assado, GLB fora
// do bundle e fonte única no jogo/debug. Sai a superfície
// ondulada de massinha do GLB Hunyuan (builds 68/70); o original
// cru segue em referencias/.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { CORREIO, correioBoxes } from '../src/gameplay/storyAssets';
import { ASSET_METRICS } from '../src/assets/glbAssets';
import { DEBUG_MODELS } from '../src/debug/catalog';

const src = (f: string) => readFileSync(f, 'utf8');

function glbJson(path: string) {
  const data = readFileSync(path);
  const len = data.readUInt32LE(12);
  return JSON.parse(data.subarray(20, 20 + len).toString('utf8'));
}

describe('correio construído por peças (build 71)', () => {
  test('pipeline constrói por peças no atlas de paleta, sem Hunyuan', () => {
    const pipe = src('tools/assets-pipeline/historia.py');
    expect(pipe).toContain('def build_correio():');
    expect(pipe).toContain('static_glb(');
    expect(pipe).toContain('Atlas([])');
    // O caminho do Hunyuan (classificar região/assar textura
    // contínua sobre a malha ondulada) saiu do pipeline.
    expect(pipe).not.toContain('def classify_correio');
    expect(pipe).not.toContain('def bake_correio_texture');
    expect(pipe).not.toContain('clean_and_simplify');
    // A carta segue com a textura assada dela.
    expect(pipe).toContain('def build_carta():');
  });

  test('GLB do correio: paleta 256², 1 material, dentro do orçamento', () => {
    const gltf = glbJson('assets/correio.glb');
    expect(gltf.materials.length).toBe(1);
    expect(gltf.images.length).toBe(1);
    expect(gltf.extras.build).toBe(71);
    expect(gltf.extras.origem).toContain('construído por peças');
    // Ponto de paleta: sem mipmaps, igual a prédio/barraca.
    expect(gltf.samplers[0].minFilter).toBe(9729);
    const prim = gltf.meshes[0].primitives[0];
    expect(prim.attributes.TEXCOORD_0).toBeDefined();
    expect(prim.attributes.COLOR_0).toBeDefined();
    expect(ASSET_METRICS.correio.tris).toBeLessThanOrEqual(4500);
    expect(ASSET_METRICS.correio.beforeTris).toBe(10000);
    // Clone limpo restaura o correio novo; o cru do Hunyuan fica.
    expect(existsSync('referencias/correio.glb.gz.b64')).toBe(true);
    expect(existsSync('referencias/correio-hunyuan.glb.gz.b64'))
      .toBe(true);
    expect(existsSync('referencias/preview-correio-construido.png.b64'))
      .toBe(true);
  });

  test('medidas e colisão: terraço pousável e pombal no canto certo', () => {
    const boxes = correioBoxes();
    expect(boxes[0].surfaceY).toBe(CORREIO.roofY);
    expect(CORREIO.roofY).toBe(7.9);
    expect(CORREIO.height).toBe(9.61);
    // Pombal nos fundos à esquerda do GLB (x -3,1..-1,0,
    // z -2,8..-1,1) com rotação de 180°: canto sudeste do mundo.
    const pombal = boxes[1];
    expect(pombal.surfaceY).toBe(CORREIO.height);
    expect(pombal.minX).toBeCloseTo(CORREIO.x + 1.0);
    expect(pombal.maxX).toBeCloseTo(CORREIO.x + 3.1);
    expect(pombal.minZ).toBeCloseTo(CORREIO.z + 1.1);
    expect(pombal.maxZ).toBeCloseTo(CORREIO.z + 2.8);
  });

  test('debug mostra o correio construído no grupo História', () => {
    const m = DEBUG_MODELS.find(d => d.id === 'correio');
    expect(m).toBeDefined();
    expect(m!.group).toBe('História');
    expect(m!.origin).toContain('peças retas');
  });

  test('versão build 71 / v1.30.4', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.39.1'");
    expect(version).toContain('BUILD_NUMBER = 85');
    expect(JSON.parse(src('package.json')).version).toBe('1.39.1');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.32.3] - 2026-12-28');
    expect(changelog).toContain('Build 73');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.39.1...HEAD');
  });
});
