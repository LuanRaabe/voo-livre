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
import { PED_CLIPS, PED_CLIP_SPEED, pedestrianClipRate }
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
      // Build 81: pombo procedural usa só cores por vértice (sem atlas,
      // textura, imagem, sampler ou UV).
      const vertexColorOnly = ['pombo', 'pombo-lod', 'parceiro', 'parceiro-lod'].includes(name);
      if (vertexColorOnly) {
        expect(gltf.images, name).toBeUndefined();
        expect(gltf.textures, name).toBeUndefined();
        expect(gltf.samplers, name).toBeUndefined();
        expect(gltf.materials[0].pbrMetallicRoughness.baseColorTexture,
          name).toBeUndefined();
        expect(gltf.materials[0].pbrMetallicRoughness.baseColorFactor,
          name).toEqual([1, 1, 1, 1]);
      } else {
        expect(gltf.images.length, name).toBe(1);
        expect(gltf.images[0].mimeType, name).toBe('image/png');
      }
      for (const mesh of gltf.meshes)
        for (const prim of mesh.primitives) {
          if (vertexColorOnly) {
            expect(prim.attributes.TEXCOORD_0, name).toBeUndefined();
            expect(prim.attributes.COLOR_0, name).toBeDefined();
            expect(gltf.accessors[prim.attributes.COLOR_0].type,
              name).toBe('VEC3');
            expect(gltf.accessors[prim.attributes.COLOR_0].componentType,
              name).toBe(5121);
          } else {
            expect(prim.attributes.TEXCOORD_0, name).toBeDefined();
            expect(prim.attributes.COLOR_0, name).toBeDefined();
          }
          expect(prim.material, name).toBe(0);
        }
      const m = ASSET_METRICS[name];
      expect(m, name).toBeDefined();
      expect(m.bytes, name).toBe(buf.length);
      // uniqueTris/uniquePrimitives = arquivo; tris/drawCalls =
      // renderizado. Carro: roda é 1 malha reutilizada 4×.
      expect(m.uniqueTris, name).toBe(glbTris(gltf));
      expect(m.uniquePrimitives, name).toBe(glbPrimitives(gltf));
      if (name === 'carro') {
        expect(m.tris).toBe(3464);
        expect(m.uniqueTris).toBe(2876);
        expect(m.drawCalls).toBe(5);
        expect(m.uniquePrimitives).toBe(2);
      } else {
        expect(m.tris, name).toBe(m.uniqueTris);
        expect(m.drawCalls, name).toBe(m.uniquePrimitives);
      }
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
      // Build 81: pombo procedural não tem textura nem sampler.
      if (['pombo', 'pombo-lod', 'parceiro', 'parceiro-lod'].includes(name)) {
        expect(gltf.samplers, name).toBeUndefined();
        continue;
      }
      expect(gltf.samplers?.length, name).toBeGreaterThan(0);
      for (const s of gltf.samplers)
        // Textura pintada contínua (pedestre builds 39-40;
        // galinha/dragão build 55; carta build 68): mip ligado
        // (9987). Resto (correio incluso desde a build 71):
        // ponto de paleta, sem mip.
        expect(s.minFilter, name).toBe(
          ['pedestre', 'galinha', 'galinha-lod', 'dragao',
           'dragao-lod', 'carta'].includes(name)
            ? 9987 : 9729);
    }
  });

  test('antes/depois: migrados bem mais leves que os originais', () => {
    // Pombo saiu da lista na build 85: definição da ilustração
    // pediu malha densa (10.126 tri, antes 3.362 na build 84).
    for (const name of ['barraca', 'palmeira', 'guarda-sol', 'carro',
                        'corvo', 'gaivota', 'pedestre']) {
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

  test('pedestre build 40: textura pintada, marcha humana e ossos sem pipa', () => {
    const { buf, gltf } = parseGlb('pedestre');
    // Esqueleto próprio de 19 ossos (o do afk.ai saiu: coluna
    // comprimida empurrava a barriga, pé não plantava).
    expect(gltf.skins[0].joints.length).toBe(19);
    const clipNames = gltf.animations.map((a: any) => a.name);
    expect(clipNames).toEqual(PED_CLIPS.map(c => c.name));
    for (const clip of ['Walk', 'Walk_Female', 'Jog', 'Idle_A'])
      expect(clipNames).toContain(clip);
    expect(gltf.extras.build).toBe(40);
    // Velocidade natural assada no GLB = constante do runtime,
    // e a cadência casa rua × clip (pé em contato sem patinar).
    expect(gltf.extras.naturalSpeed).toEqual(PED_CLIP_SPEED);
    expect(pedestrianClipRate('Walk', PED_CLIP_SPEED.Walk)).toBeCloseTo(1);
    expect(pedestrianClipRate('Jog', PED_CLIP_SPEED.Jog * 1.4))
      .toBeCloseTo(1.4);
    expect(pedestrianClipRate('Idle_A', 2)).toBe(1);
    // Marcha medida no pipeline: sola em contato no chão
    // (sem ponta de pé), tronco ereto.
    const walk = gltf.extras.measures.Walk;
    expect(walk.sole_contact_cm[0]).toBeGreaterThan(-2);
    expect(walk.sole_contact_cm[1]).toBeLessThan(2.5);
    expect(walk.trunk_pitch_deg[1]).toBeLessThan(6);
    // Textura pintada de verdade: 12 tiles 512² em grade 4×3,
    // UV contínuo por parte do corpo (não cor por polígono).
    expect(gltf.extras.variantGrid).toEqual([4, 3]);
    expect(ASSET_METRICS.pedestre.variantGrid).toEqual([4, 3]);
    const prim = gltf.meshes[0].primitives[0];
    const uv = readAccessor(buf, gltf, prim.attributes.TEXCOORD_0)
      .map(([u, v]) => [u / 65535, v / 65535]);
    const distinct = new Set(uv.map(([u, v]) =>
      u.toFixed(4) + ',' + v.toFixed(4)));
    expect(distinct.size).toBeGreaterThan(500);
    // UV nasce dentro do tile 0 (runtime desloca pro da variante)
    for (const [u, v] of uv) {
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(0.26);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(0.35);
    }
    const index = readAccessor(buf, gltf, prim.indices).map(r => r[0]);
    let varying = 0;
    for (let i = 0; i < index.length; i += 3) {
      const a = uv[index[i]], b = uv[index[i + 1]], c = uv[index[i + 2]];
      if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) +
          Math.abs(a[0] - c[0]) + Math.abs(a[1] - c[1]) > 0.002)
        varying++;
    }
    expect(varying / (index.length / 3)).toBeGreaterThan(0.85);
    // Pesos por região: sola só em foot/toe (nada de calf),
    // barriga sem pelvis/coxa, cabeça rígida no osso head.
    const pos = readAccessor(buf, gltf, prim.attributes.POSITION);
    const joints = readAccessor(buf, gltf, prim.attributes.JOINTS_0);
    const weights = readAccessor(buf, gltf, prim.attributes.WEIGHTS_0);
    const jointNames = gltf.skins[0].joints.map(
      (j: number) => gltf.nodes[j].name);
    const weightOf = (i: number, pred: (n: string) => boolean) => {
      let total = 0;
      joints[i].forEach((j, k) => {
        if (pred(jointNames[j])) total += weights[i][k] / 255;
      });
      return total;
    };
    let sole = 0, belly = 0, headVerts = 0;
    pos.forEach((p, i) => {
      if (p[1] < -0.93) {
        sole++;
        expect(weightOf(i, n => n.startsWith('calf')), 'sola calf')
          .toBeLessThan(0.05);
        expect(weightOf(i, n => n.startsWith('foot')
          || n.startsWith('toe')), 'sola foot/toe').toBeGreaterThan(0.9);
      }
      if (p[2] > 0.16 && p[1] > -0.30 && p[1] < 0.05) {
        belly++;
        expect(weightOf(i, n => n === 'pelvis'
          || n.startsWith('thigh')), 'barriga').toBeLessThan(0.05);
      }
      if (p[1] > 0.30) {
        headVerts++;
        expect(weightOf(i, n => n === 'head'), 'cabeça')
          .toBeGreaterThan(0.95);
      }
    });
    expect(sole).toBeGreaterThan(20);
    expect(belly).toBeGreaterThan(10);
    expect(headVerts).toBeGreaterThan(50);
    // Build 40 (a "pipa" do Luan): fronteira limpa braço×tronco.
    // Braço (incl. metade interna do antebraço/mão) sem peso de
    // coluna/pelvis; frente/lateral do tronco sem peso de braço;
    // braço superior sem vazamento do antebraço (era 0,43-0,48
    // nos pesos gaussianos da build 39, agora só a transição
    // estreita do cotovelo).
    let armVerts = 0, frontVerts = 0, upperVerts = 0;
    pos.forEach((p, i) => {
      if (Math.abs(p[0]) > 0.42 && p[1] > -0.65 && p[1] < 0.05) {
        armVerts++;
        expect(weightOf(i, n => n === 'spine' || n === 'pelvis'),
          'braço com peso de coluna').toBeLessThan(0.05);
      }
      if (Math.abs(p[0]) <= 0.34 && p[2] > 0.12
          && p[1] > -0.35 && p[1] < 0.05) {
        frontVerts++;
        expect(weightOf(i, n => n.includes('arm')
          || n.startsWith('hand')), 'tronco com peso de braço')
          .toBeLessThan(0.05);
      }
      if (Math.abs(p[0]) > 0.42 && p[1] > -0.15 && p[1] < 0.12) {
        upperVerts++;
        expect(weightOf(i, n => n.startsWith('forearm')
          || n.startsWith('hand')), 'antebraço vazando no braço')
          .toBeLessThan(0.2);
      }
    });
    expect(armVerts).toBeGreaterThan(50);
    expect(frontVerts).toBeGreaterThan(20);
    expect(upperVerts).toBeGreaterThan(10);
    // Grounding assado: todo clip tem canal de translação da pelvis.
    for (const anim of gltf.animations) {
      const paths = anim.channels.map((c: any) => c.target.path);
      expect(paths, anim.name).toContain('translation');
    }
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

  test('build 36: roda instanciada não assa escala no Int16 (carro sem roda)', () => {
    // A roda do GLB é Int16 em mm (±348): scale(0,001) direto no
    // array inteiro truncava tudo pra 0 e a roda sumia no tráfego.
    const { gltf } = parseGlb('carro');
    const wheelNode = gltf.nodes.find((n: any) => n.name === 'roda-dir-frente');
    const prim = gltf.meshes[wheelNode.mesh].primitives[0];
    const pos = gltf.accessors[prim.attributes.POSITION];
    expect(pos.componentType).toBe(5122); // Int16
    expect(pos.max[1]).toBeGreaterThan(300); // raio em mm, < 1 m
    expect(new Int16Array([pos.max[1]])[0] * 0.001).toBeLessThan(1);
    // O caminho do jogo reusa assetGeometry (desquantiza antes do
    // bake, build 35) e nenhum scale(0,001) sobrou no fonte ativo.
    const cars = readFileSync('src/gameplay/cars.ts', 'utf8');
    expect(cars).toContain("assetGeometry('carro', 0, 'roda-dir-frente')");
    for (const f of ['src/gameplay/cars.ts', 'src/assets/glbAssets.ts'])
      expect(readFileSync(f, 'utf8'), f).not.toContain('.scale(0.001');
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

  test('orgânicos: UV constante por face (sem manchas arco-íris)', () => {
    // Build 30 pintava ave por vértice e o triângulo interpolava
    // UV atravessando o atlas; pedestre deslocava as classes.
    // Build 31: cada face orgânica usa uma célula só.
    // Pedestre saiu daqui na build 38: UV contínuo com
    // gradiente (teste próprio acima), não ponto por face.
    for (const name of ['corvo', 'gaivota',
                        'corvo-lod', 'gaivota-lod']) {
      const { buf, gltf } = parseGlb(name);
      const prim = gltf.meshes[0].primitives[0];
      const uv = readAccessor(buf, gltf, prim.attributes.TEXCOORD_0);
      const index = readAccessor(buf, gltf, prim.indices)
        .map(row => row[0]);
      expect(index.length % 3, name).toBe(0);
      for (let i = 0; i < index.length; i += 3) {
        const a = uv[index[i]], b = uv[index[i + 1]], c = uv[index[i + 2]];
        expect(b, `${name} face ${i / 3}`).toEqual(a);
        expect(c, `${name} face ${i / 3}`).toEqual(a);
      }
    }
  });

  test('asas simétricas: decimação não dilui peso de um lado', () => {
    // Regressão vista pelo Luan: cluster espacial misturava a asa
    // direita com o corpo, ela perdia peso dominante e animava
    // espetada ("asa quebrada") enquanto a esquerda dobrava.
    // Build 31 separa clusters por osso dominante.
    for (const name of ['pombo', 'corvo', 'gaivota',
                        'pombo-lod', 'corvo-lod', 'gaivota-lod']) {
      const { buf, gltf } = parseGlb(name);
      const prim = gltf.meshes[0].primitives[0];
      const pos = readAccessor(buf, gltf, prim.attributes.POSITION);
      const joints = readAccessor(buf, gltf, prim.attributes.JOINTS_0);
      const weights = readAccessor(buf, gltf, prim.attributes.WEIGHTS_0);
      // Deduplica cantos da pintura por face pela posição exata.
      const byPos = new Map<string, { p: number[]; w: number[]; n: number }>();
      pos.forEach((p, i) => {
        const key = p.map(v => v.toFixed(6)).join(',');
        let row = byPos.get(key);
        if (!row) { row = { p, w: new Array(9).fill(0), n: 0 }; byPos.set(key, row); }
        row.n++;
        joints[i].forEach((bone, k) => { row!.w[bone] += weights[i][k] / 255; });
      });
      const verts = [...byPos.values()].map(r => ({
        p: r.p, w: r.w.map(v => v / r.n),
      }));
      const side = (a: number, b: number) => {
        const rows = verts.map(v => ({ ...v, wing: v.w[a] + v.w[b] }));
        const dom = rows.filter(v => v.wing > 0.5);
        return {
          dom: dom.length,
          sum: rows.reduce((s, v) => s + v.wing, 0),
          cx: dom.reduce((s, v) => s + v.p[0], 0) / dom.length,
          cy: dom.reduce((s, v) => s + v.p[1], 0) / dom.length,
        };
      };
      const r = side(2, 3), l = side(4, 5);
      expect(Math.min(r.dom, l.dom) / Math.max(r.dom, l.dom), name)
        .toBeGreaterThan(0.65);
      expect(Math.min(r.sum, l.sum) / Math.max(r.sum, l.sum), name)
        .toBeGreaterThan(0.72);
      expect(Math.abs(Math.abs(r.cx) - Math.abs(l.cx)), name).toBeLessThan(0.11);
      expect(Math.abs(r.cy - l.cy), name).toBeLessThan(0.09);
    }
  });

  test('catálogo debug: modelos novos, sem duplicatas antigas', () => {
    const ids = DEBUG_MODELS.map(m => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const expected of ['ave-pombo', 'ave-corvo', 'ave-gaivota',
      'ave-pombo-lod', 'ave-corvo-lod', 'ave-gaivota-lod',
      'barraca', 'palmeira', 'guarda-sol', 'arvore', 'banco', 'poste',
      'predio', 'pier', 'carro', 'pedestre', 'comida-pizza',
      'comida-fritas'])
      expect(ids).toContain(expected);
    for (const gone of ['carro-piloto', 'pedestre-afk', 'ave-afk-pombo'])
      expect(ids).not.toContain(gone);
    expect(ids.some(id => id.includes('afk'))).toBe(false);
    // Os 18 GLBs são inspecionáveis no debug, um a um.
    const covered = new Set(DEBUG_MODELS.map(m => m.assetId ||
      (m.kind === 'glb' || m.kind === 'car' || m.kind === 'pedestrian'
        ? m.sourceId : null)).filter(Boolean));
    expect([...covered].sort()).toEqual([...ASSET_NAMES].sort());
  });
});

describe('fonte única GLB (build 34)', () => {
  test('últimos procedurais viraram GLB e estão no preload', () => {
    for (const name of ['lixeira', 'arbusto', 'peixe', 'fruta',
      'pipoca', 'resto', 'nuvem', 'olhos'])
      expect(ASSET_NAMES as readonly string[], name).toContain(name);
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
