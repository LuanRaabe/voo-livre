// Assets GLB (builds 30-31): todos os modelos migrados pro
// pipeline do carro — GLB real fora do bundle, 1 material com
// atlas de paleta 256², AO em COLOR_0, variantes por coluna do
// atlas, orçamento de triângulos declarado e métricas batendo
// com o arquivo. Build 31: pintura orgânica por face (sem
// interpolar UV entre células do atlas), classes do pedestre
// sem deslocamento e métricas únicas vs renderizadas.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { ASSET_NAMES, dequantizedFloatArray } from '../src/assets/glbAssets';
import { ASSET_METRICS } from '../src/assets/assetMetrics';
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
function glbPrimitives(gltf: any): number {
  return gltf.meshes.reduce(
    (sum: number, mesh: any) => sum + mesh.primitives.length, 0);
}
// Lê um accessor numérico simples (UV uint16 / índice) do binário.
function readAccessor(buf: any, gltf: any, index: number): number[][] {
  const acc = gltf.accessors[index];
  const view = gltf.bufferViews[acc.bufferView];
  const jsonLen = buf.readUInt32LE(12);
  const binStart = 20 + jsonLen + 8;
  const start = binStart + (view.byteOffset || 0) + (acc.byteOffset || 0);
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type as string] || 1;
  const out: number[][] = [];
  for (let i = 0; i < acc.count; i++) {
    const row: number[] = [];
    for (let c = 0; c < comps; c++) {
      const size = acc.componentType === 5126 || acc.componentType === 5125
        ? 4 : acc.componentType === 5121 ? 1 : 2;
      const at = start + (i * comps + c) * size;
      row.push(acc.componentType === 5126 ? buf.readFloatLE(at)
        : acc.componentType === 5125 ? buf.readUInt32LE(at)
        : acc.componentType === 5121 ? buf.readUInt8(at)
        : buf.readUInt16LE(at));
    }
    out.push(row);
  }
  return out;
}

describe('GLBs das builds 30-31', () => {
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
      // uniqueTris/uniquePrimitives = arquivo; tris/drawCalls =
      // renderizado. Carro: roda é 1 malha reutilizada 4×.
      expect(m.uniqueTris, name).toBe(glbTris(gltf));
      expect(m.uniquePrimitives, name).toBe(glbPrimitives(gltf));
      expect(m.tris, name).toBe(m.uniqueTris);
      expect(m.drawCalls, name).toBe(m.uniquePrimitives);
      expect(m.tris, name).toBeLessThanOrEqual(m.budget!);
      expect(gltf.extras.tris, name).toBe(m.tris);
    }
  });

  test('sampler sem mipmaps: cor da paleta pura em qualquer distância', () => {
    // Build 33 (paridade debug × jogo): UV pontual no centro da
    // célula + mipmap = média das células vizinhas nas bordas
    // das faces. minFilter tem que ser Linear (9729), nunca
    // LinearMipmapLinear (9987).
    for (const name of ASSET_NAMES) {
      const { gltf } = parseGlb(name);
      expect(gltf.samplers?.length, name).toBeGreaterThan(0);
      for (const s of gltf.samplers)
        // Textura pintada contínua (pedestre builds 39-40;
        // galinha build 55; carta build 68): mip ligado (9987).
        // Resto (correio incluso desde a build 71): ponto de
        // paleta, sem mip.
        expect(s.minFilter, name).toBe(
          name === 'carta' ? 9987 : 9729);
    }
  });

  test('antes/depois: migrados bem mais leves que os originais', () => {
    // Build 92: aves/dragão são procedurais, sem GLB pra medir.
    for (const name of ['barraca', 'palmeira', 'guarda-sol']) {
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

  test('build 35: desquantização antes de assar escala (píer em escada)', () => {
    // Posição Int16 em mm: virar Float32 preserva o valor; assar
    // 0,001 depois dá metros fracionários (2,07), não truncados.
    const pos = dequantizedFloatArray(new Int16Array([2070, -850, 1833]), false);
    expect(pos).toBeInstanceOf(Float32Array);
    expect(pos[0] * 0.001).toBeCloseTo(2.07, 5);
    expect(pos[1] * 0.001).toBeCloseTo(-0.85, 5);
    expect(pos[2] * 0.001).toBeCloseTo(1.833, 5);
    // Normal Int8 normalizado: desquantiza pra faixa -1..1.
    const nor = dequantizedFloatArray(new Int8Array([127, -127, 0]), true);
    expect(nor[0]).toBeCloseTo(1, 5);
    expect(nor[1]).toBeCloseTo(-1, 5);
    // E o caminho de extração usa a conversão antes do bake.
    const src = readFileSync('src/assets/glbAssets.ts', 'utf8');
    expect(src.indexOf('dequantizedFloatArray(attr.array'))
      .toBeLessThan(src.indexOf('geo.applyMatrix4'));
  });

  test('build 36/108: carro é procedural, sem GLB no preload', () => {
    // O carro GLB saiu no zip 47; a frota procedural continua no tráfego.
    expect(ASSET_NAMES as readonly string[]).not.toContain('carro');
    const cars = readFileSync('src/gameplay/cars.ts', 'utf8');
    expect(cars).toContain('createCarFleetModel');
    for (const f of ['src/gameplay/cars.ts', 'src/assets/glbAssets.ts'])
      expect(readFileSync(f, 'utf8'), f).not.toContain('.scale(0.001');
  });

  test('píer e prédio: peças procedurais separadas pro instancing/kit', () => {
    // Zips 49/50: os GLBs saíram; píer e prédio são montados por
    // camadas procedurais no chunkBuilder.
    const props = readFileSync('src/world/proceduralProps.ts', 'utf8');
    expect(props).toContain("case 'pier':");
    expect(props).toContain("nodeName === 'guarda-corpo'");
    expect(props).toContain("key: 'pier-deck'");
    expect(props).toContain("key: 'pier-rail-top'");
    const cb = readFileSync('src/world/chunkBuilder.ts', 'utf8');
    for (const part of ['terreo', 'topo', 'caixa'])
      expect(cb).toContain(`addProcPredio('${part}'`);
    expect(cb).toContain("addProcPredio(level === 2 ? 'andar' : 'andar-lod'");
    expect(cb).toContain("addProcPredio('andar-alto'");
    expect(existsSync('assets/pier.glb')).toBe(false);
    expect(existsSync('assets/predio.glb')).toBe(false);
  });

  test('catálogo debug: modelos novos, sem duplicatas antigas', () => {
    const ids = DEBUG_MODELS.map(m => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const expected of ['ave-pombo', 'ave-corvo', 'ave-gaivota',
      'galinha', 'dragao',
      'barraca', 'palmeira', 'guarda-sol', 'arvore', 'banco', 'poste',
      'predio', 'pier', 'carro', 'pedestre', 'comida-pizza',
      'comida-fritas'])
      expect(ids).toContain(expected);
    for (const gone of ['carro-piloto', 'pedestre-afk', 'ave-afk-pombo'])
      expect(ids).not.toContain(gone);
    expect(ids.some(id => id.includes('afk'))).toBe(false);
    // Fase 5 concluída: preload sem GLBs; o catálogo continua
    // cobrindo os modelos procedurais que herdaram desses assets.
    expect(ASSET_NAMES.length).toBe(0);
    const viewer = readFileSync('src/debug/modelViewer.ts', 'utf8');
    expect(viewer).toContain('PROCEDURAL_GLB_SOURCES');
    for (const name of ['barraca', 'palmeira', 'guarda-sol', 'arvore',
      'banco', 'poste', 'predio', 'pier', 'arbusto', 'lixeira',
      'guarda-corpo', 'olhos', 'correio', 'carta', 'farol'])
      expect(viewer).toContain(`'${name}'`);
  });
});

describe('fonte única procedural (zips 49-52)', () => {
  test('Fase 5 concluída: zero GLBs no preload e em assets/', () => {
    expect(ASSET_NAMES.length).toBe(0);
    for (const name of ['lixeira', 'arbusto', 'peixe', 'fruta',
      'pipoca', 'resto', 'nuvem', 'olhos'])
      expect(ASSET_NAMES as readonly string[], name).not.toContain(name);
    // Nenhum .glb versionado sobrou em assets/.
    expect(existsSync('assets')).toBe(false);
    const props = readFileSync('src/world/proceduralProps.ts', 'utf8');
    for (const name of ['arvore', 'palmeira', 'guarda-sol', 'barraca',
      'poste', 'banco', 'lixeira', 'arbusto', 'pier'])
      expect(props, name).toContain(`case '${name}':`);
    const food = readFileSync('src/gameplay/food.ts', 'utf8');
    expect(food).toContain('function buildProceduralFoodMesh(');
    const env = readFileSync('src/world/environment.ts', 'utf8');
    expect(env).toContain('new THREE.DodecahedronGeometry(1.0, 1)');
  });
  test('catálogo do debug sem modelo procedural (só cocô, efeito)', () => {
    for (const m of DEBUG_MODELS) {
      expect(m.kind as string, m.id).not.toBe('procedural');
      if (m.kind === 'food' || m.id === 'nuvem' || m.id === 'olhos' ||
          m.id === 'lixeira' || m.id === 'arbusto')
        expect(ASSET_METRICS[m.assetId || m.sourceId], m.id)
          .toBeDefined();
    }
  });
});
