// Build 72: pombo bonitinho regerado construído por peças, do
// mesmo jeito limpo do correio/prédios (build 71) — loft liso,
// atlas de paleta + AO, rig próprio de 9 ossos nos mesmos pivôs
// do pombo atual (animações intactas), cabeça reta e olhos
// simétricos. SÓ no menu de debug pra comparar lado a lado: o
// jogo segue com o pombo do Hunyuan até aprovação do Luan.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { ASSET_METRICS, ASSET_NAMES } from '../src/assets/glbAssets';
import { DEBUG_MODELS } from '../src/debug/catalog';
import {
  PIGEON_CONFIG, PIGEON_NEW_CONFIG,
} from '../src/birds/pigeonModel';

const src = (f: string) => readFileSync(f, 'utf8');

function glbJson(path: string) {
  const data = readFileSync(path);
  const len = data.readUInt32LE(12);
  return JSON.parse(data.subarray(20, 20 + len).toString('utf8'));
}

describe('pombo construído por peças (build 72)', () => {
  test('pipeline constrói por peças no atlas de paleta, sem Hunyuan', () => {
    const pipe = src('tools/assets-pipeline/pombo.py');
    expect(pipe).toContain('def build_pombo_novo():');
    expect(pipe).toContain('Atlas([])');
    expect(pipe).toContain('class Pieces:');
    // Nada de remesh/decimação de malha gerada: forma autoral.
    expect(pipe).not.toContain('clean_and_simplify');
    expect(pipe).not.toContain('cluster_decimate');
    expect(pipe).not.toContain('load_original');
  });

  test('GLB: paleta 256², 1 material, skin de 9 ossos, orçamento', () => {
    const gltf = glbJson('assets/pombo-novo.glb');
    expect(gltf.materials.length).toBe(1);
    expect(gltf.images.length).toBe(1);
    expect(gltf.extras.build).toBe(72);
    expect(gltf.extras.origem).toContain('construído por peças');
    expect(gltf.samplers[0].minFilter).toBe(9729); // ponto de paleta
    const prim = gltf.meshes[0].primitives[0];
    expect(prim.attributes.TEXCOORD_0).toBeDefined();
    expect(prim.attributes.COLOR_0).toBeDefined();
    expect(prim.attributes.JOINTS_0).toBeDefined();
    expect(prim.attributes.WEIGHTS_0).toBeDefined();
    // Rig próprio, mesmos ossos/pivôs do pombo atual.
    const bones = gltf.skins[0].joints.map(
      (i: number) => gltf.nodes[i].name);
    expect(bones).toEqual([
      'body', 'head', 'wingRInner', 'wingROuter', 'wingLInner',
      'wingLOuter', 'tail', 'legR', 'legL',
    ]);
    const head = gltf.nodes.find((n: any) => n.name === 'head');
    expect(head.translation).toEqual([0, 0.23, 0.46]);
    expect(ASSET_METRICS['pombo-novo'].tris).toBeLessThanOrEqual(3500);
    expect(ASSET_METRICS['pombo-novo'].beforeTris).toBe(2824);
    expect(ASSET_NAMES as readonly string[]).toContain('pombo-novo');
    // Clone limpo restaura o novo; folha de prova versionada.
    expect(existsSync('referencias/pombo-novo.glb.gz.b64')).toBe(true);
    expect(existsSync('referencias/preview-pombo-construido.png.b64'))
      .toBe(true);
    // O pombo atual segue intacto (jogo não muda sem aprovação).
    expect(existsSync('referencias/pombo.glb.gz.b64')).toBe(true);
    expect(PIGEON_CONFIG.asset).toBe('pombo');
  });

  test('config nova: cabeça reta, olhos simétricos, mesma animação', () => {
    expect(PIGEON_NEW_CONFIG.asset).toBe('pombo-novo');
    expect(PIGEON_NEW_CONFIG.headStraighten).toBe(0);
    expect(PIGEON_NEW_CONFIG.headBaseX).toBe(0);
    expect(PIGEON_NEW_CONFIG.headRoll).toBe(0);
    const [r, l] = PIGEON_NEW_CONFIG.eyePlacements;
    expect(r[0]).toBeCloseTo(-l[0]);
    expect(r[1]).toBeCloseTo(l[1]); // mesma altura
    expect(r[2]).toBeCloseTo(l[2]);
    // Pivôs/escala/pose de repouso idênticos aos do atual:
    // bater asas, fechar no chão, andar, ciscar e dormir são
    // as animações de sempre, sem ajuste.
    expect(PIGEON_NEW_CONFIG.pivots).toEqual(PIGEON_CONFIG.pivots);
    expect(PIGEON_NEW_CONFIG.meshScale).toBe(PIGEON_CONFIG.meshScale);
    expect(PIGEON_NEW_CONFIG.meshOffset)
      .toEqual(PIGEON_CONFIG.meshOffset);
    expect(PIGEON_NEW_CONFIG.wingRestU).toEqual(PIGEON_CONFIG.wingRestU);
    expect(PIGEON_NEW_CONFIG.legPivotY).toBe(PIGEON_CONFIG.legPivotY);
  });

  test('só no debug: entrada ao lado do pombo, jogo sem o novo', () => {
    const ids = DEBUG_MODELS.map(m => m.id);
    const novo = DEBUG_MODELS.find(d => d.id === 'ave-pombo-novo');
    expect(novo).toBeDefined();
    expect(novo!.group).toBe('Personagens');
    expect(novo!.assetId).toBe('pombo-novo');
    expect(novo!.origin).toContain('peças');
    // Perto do pombo atual, pra comparar lado a lado (build 87:
    // o Hunyuan anterior entra entre os dois).
    expect(ids.indexOf('ave-pombo-novo'))
      .toBe(ids.indexOf('ave-pombo') + 2);
    // Mesmas animações inspecionáveis do pombo.
    const atual = DEBUG_MODELS.find(d => d.id === 'ave-pombo')!;
    expect(novo!.animations.map(a => a.id))
      .toEqual(atual.animations.map(a => a.id));
    // Nenhum caminho do jogo pede o modelo novo: só o viewer,
    // pela opção explícita pomboNovo.
    expect(src('src/main.ts')).not.toContain('pombo-novo');
    expect(src('src/main.ts')).not.toContain('pomboNovo');
    expect(src('src/debug/modelViewer.ts'))
      .toContain("pomboNovo: m.assetId === 'pombo-novo'");
  });

  test('versão build 72 / v1.30.4', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.42.0'");
    expect(version).toContain('BUILD_NUMBER = 89');
    expect(JSON.parse(src('package.json')).version).toBe('1.42.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.32.4] - 2026-12-28');
    expect(changelog).toContain('Build 74');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
  });
});
