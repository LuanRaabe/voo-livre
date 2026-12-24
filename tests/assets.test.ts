// Assets GLB (build 30): todos os modelos migrados pro pipeline
// do carro — GLB real fora do bundle, 1 material com atlas de
// paleta 256², AO em COLOR_0, variantes por coluna do atlas,
// orçamento de triângulos declarado e métricas batendo com o
// arquivo. Substitui propModels/carPilot/afk tests das builds
// anteriores (dados embutidos removidos).
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { ASSET_NAMES } from '../src/assets/glbAssets';
import { ASSET_METRICS } from '../src/assets/assetMetrics';
import { PED_CLIPS, pedestrianGroundShift, PED_FOOT_DORSIFLEX_DEG }
  from '../src/gameplay/pedestrianModel';
import { DEBUG_MODELS } from '../src/debug/catalog';

function parseGlb(name: string) {
  const buf = readFileSync(`assets/${name}.glb`);
  expect(buf.toString('ascii', 0, 4), name).toBe('glTF');
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  return { buf, gltf };
}
function glbTris(gltf: any): number {
  let tris = 0;
  for (const mesh of gltf.meshes)
    for (const prim of mesh.primitives)
      tris += gltf.accessors[prim.indices].count / 3;
  return tris;
}

describe('GLBs da build 30', () => {
  test('todos os assets existem, 1 material, atlas embutido, AO', () => {
    for (const name of ASSET_NAMES) {
      expect(existsSync(`assets/${name}.glb`), name).toBe(true);
      const { buf, gltf } = parseGlb(name);
      expect(gltf.materials.length, name).toBe(1);
      expect(gltf.images.length, name).toBe(1);
      expect(gltf.images[0].mimeType, name).toBe('image/png');
      for (const mesh of gltf.meshes)
        for (const prim of mesh.primitives) {
          expect(prim.attributes.TEXCOORD_0, name).toBeDefined();
          expect(prim.attributes.COLOR_0, name).toBeDefined();
          expect(prim.material, name).toBe(0);
        }
      const m = ASSET_METRICS[name];
      expect(m, name).toBeDefined();
      expect(m.bytes, name).toBe(buf.length);
      // carro: roda é 1 malha instanciada 4× — métrica conta o
      // renderizado; os demais batem com o arquivo.
      if (name === 'carro') expect(m.tris).toBeGreaterThan(glbTris(gltf));
      else expect(m.tris, name).toBe(glbTris(gltf));
      expect(m.tris, name).toBeLessThanOrEqual(m.budget);
      expect(gltf.extras.tris, name).toBe(m.tris);
    }
  });

  test('antes/depois: migrados bem mais leves que os originais', () => {
    for (const name of ['barraca', 'palmeira', 'guarda-sol', 'carro',
                        'pombo', 'corvo', 'gaivota', 'pedestre']) {
      const m = ASSET_METRICS[name];
      expect(m.beforeTris, name).toBeGreaterThan(9000);
      expect(m.tris, name).toBeLessThan(m.beforeTris! / 3);
    }
    // Nenhum base64 de modelo sobrou no fonte ativo.
    for (const gone of ['src/world/propModelData.ts',
                        'src/birds/pigeonData.ts', 'src/birds/crowData.ts',
                        'src/birds/gullData.ts', 'src/afk/afkData.ts',
                        'src/debug/carPilot.ts', 'assets/carro-piloto.glb'])
      expect(existsSync(gone), gone).toBe(false);
  });

  test('carro oficial: carroceria + 4 rodas nomeadas', () => {
    const { gltf } = parseGlb('carro');
    const names = gltf.nodes.map((n: any) => n.name);
    for (const roda of ['roda-esq-frente', 'roda-dir-frente', 'roda-esq-tras', 'roda-dir-tras'])
      expect(names).toContain(roda);
    expect(ASSET_METRICS.carro.drawCalls).toBe(5);
  });

  test('aves: skin de 9 ossos, LOD menor que o modelo cheio', () => {
    for (const sp of ['pombo', 'corvo', 'gaivota']) {
      const { gltf } = parseGlb(sp);
      expect(gltf.skins.length, sp).toBe(1);
      expect(gltf.skins[0].joints.length, sp).toBe(9);
      const jointNames = gltf.skins[0].joints.map(
        (j: number) => gltf.nodes[j].name);
      for (const bone of ['body', 'head', 'wingRInner', 'wingROuter',
                          'wingLInner', 'wingLOuter', 'tail',
                          'legR', 'legL'])
        expect(jointNames, sp).toContain(bone);
      const prim = gltf.meshes[0].primitives[0];
      expect(prim.attributes.JOINTS_0, sp).toBeDefined();
      expect(prim.attributes.WEIGHTS_0, sp).toBeDefined();
      expect(ASSET_METRICS[sp + '-lod'].tris)
        .toBeLessThan(ASSET_METRICS[sp].tris / 2);
    }
  });

  test('pedestre: rig, 8 clips, grounding e dorsiflexão da build 25', () => {
    const { gltf } = parseGlb('pedestre');
    expect(gltf.skins[0].joints.length).toBe(66);
    const clipNames = gltf.animations.map((a: any) => a.name);
    expect(clipNames).toEqual(PED_CLIPS.map(c => c.name));
    for (const clip of ['Walk', 'Walk_Female', 'Jog', 'Idle_A'])
      expect(clipNames).toContain(clip);
    expect(PED_FOOT_DORSIFLEX_DEG).toBe(-12);
    for (const clip of ['Walk', 'Walk_Female', 'Jog'])
      for (let i = 0; i <= 20; i++) {
        const shift = pedestrianGroundShift(clip, i / 20);
        expect(Number.isFinite(shift), clip).toBe(true);
        expect(Math.abs(shift), clip).toBeLessThan(0.2);
      }
    expect(Math.abs(pedestrianGroundShift('Idle_A', 0.5))).toBeLessThan(0.05);
  });

  test('píer e prédio: nós separados pro instancing/kit', () => {
    const pier = parseGlb('pier').gltf;
    const pierNames = pier.nodes.map((n: any) => n.name);
    expect(pierNames).toContain('deck');
    expect(pierNames).toContain('guarda-corpo');
    const predio = parseGlb('predio').gltf;
    const predioNames = predio.nodes.map((n: any) => n.name);
    for (const part of ['terreo', 'andar', 'topo'])
      expect(predioNames).toContain(part);
  });

  test('catálogo debug: modelos novos, sem duplicatas antigas', () => {
    const ids = DEBUG_MODELS.map(m => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const expected of ['ave-pombo', 'ave-corvo', 'ave-gaivota',
      'barraca', 'palmeira', 'guarda-sol', 'arvore', 'banco', 'poste',
      'predio', 'pier', 'carro', 'pedestre', 'comida-pizza',
      'comida-fritas'])
      expect(ids).toContain(expected);
    for (const gone of ['carro-piloto', 'pedestre-afk', 'ave-afk-pombo'])
      expect(ids).not.toContain(gone);
    expect(ids.some(id => id.includes('afk'))).toBe(false);
  });
});
