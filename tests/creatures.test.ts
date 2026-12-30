// Criaturas jogáveis (build 58): galinha rechonchuda de
// asinhas curtas e dragãozinho quadrúpede de asas bem largas,
// REFEITOS do começo a partir dos GLBs base do Hunyuan3D pelo
// método das aves (remesh volumétrico SDF + QEM): superfície
// lisa sem pontas seguindo o base à risca (zero aresta de
// borda, diedro alto só nas quinas legítimas), textura
// pintada nítida por texel embutida no GLB (UV por charts +
// 3 tiles de variante de 1024, bordas duras). Galinha: skin
// própria de 9 ossos. Dragão: rig ORIGINAL de 11 ossos e asa
// em tamanho normal (sem rig AFK de 99 ossos, sem asa
// dobrada) — asa fecha junto ao corpo no chão como as aves e
// bate no plano horizontal, tudo por código.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { ASSET_NAMES } from '../src/assets/glbAssets';
import { ASSET_METRICS } from '../src/assets/assetMetrics';
import { DEBUG_MODELS } from '../src/debug/catalog';
import { SPECIES } from '../src/birds/species';
import {
  CREATURE_ANIMS, CREATURE_BONES, CREATURE_VARIANTS,
  DRAGAO_BONES, GALINHA_BONES, creaturePose, CreatureId,
} from '../src/birds/creatureModel';

type Mat = number[]; // 4x4 row-major
const mul = (a: Mat, b: Mat): Mat => {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++)
      for (let k = 0; k < 4; k++)
        out[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
  return out;
};
const quatMat = (q: number[]): Mat => {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w),
    2 * (x * z + y * w), 0,
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z),
    2 * (y * z - x * w), 0,
    2 * (x * z - y * w), 2 * (y * z + x * w),
    1 - 2 * (x * x + y * y), 0,
    0, 0, 0, 1,
  ];
};
const slerp = (q0: number[], q1in: number[], t: number) => {
  let q1 = q1in;
  let dot = q0.reduce((s, v, i) => s + v * q1[i], 0);
  if (dot < 0) { q1 = q1.map(v => -v); dot = -dot; }
  if (dot > 0.9995) {
    const q = q0.map((v, i) => v + t * (q1[i] - v));
    const n = Math.hypot(...q);
    return q.map(v => v / n);
  }
  const th = Math.acos(Math.min(1, dot));
  return q0.map((v, i) =>
    (Math.sin((1 - t) * th) * v + Math.sin(t * th) * q1[i]) /
    Math.sin(th));
};

function parseGlb(name: string) {
  const buf = readFileSync(`assets/${name}.glb`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binStart = 20 + jsonLen + 8;
  const accessor = (idx: number): number[][] => {
    const acc = gltf.accessors[idx];
    const view = gltf.bufferViews[acc.bufferView];
    const comps = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4,
                     MAT4: 16 } as any)[acc.type];
    const start = binStart + (view.byteOffset || 0) +
      (acc.byteOffset || 0);
    const read = (off: number) => {
      switch (acc.componentType) {
        case 5126: return buf.readFloatLE(off);
        case 5125: return buf.readUInt32LE(off);
        case 5123: return buf.readUInt16LE(off);
        case 5122: return buf.readInt16LE(off) / 32767;
        case 5121: return buf.readUInt8(off);
        case 5120: return buf.readInt8(off) / 127;
        default: throw new Error('componentType ' +
                                  acc.componentType);
      }
    };
    const size = ({ 5126: 4, 5125: 4, 5123: 2, 5122: 2,
                    5121: 1, 5120: 1 } as any)[acc.componentType];
    const out: number[][] = [];
    for (let i = 0; i < acc.count; i++) {
      const row: number[] = [];
      for (let c = 0; c < comps; c++)
        row.push(read(start + (i * comps + c) * size));
      out.push(row);
    }
    return out;
  };
  const prim = gltf.meshes[0].primitives[0];
  const pos = accessor(prim.attributes.POSITION);
  const uv = accessor(prim.attributes.TEXCOORD_0)
    .map(([u, v]) => [u / 65535, v / 65535]);
  const joints = accessor(prim.attributes.JOINTS_0);
  const weights = accessor(prim.attributes.WEIGHTS_0)
    .map(w => w.map(v => v / 255));
  const index = accessor(prim.indices).flat();
  const bbox = [0, 1, 2].map(axis => ({
    min: Math.min(...pos.map(p => p[axis])),
    max: Math.max(...pos.map(p => p[axis])),
  }));
  const imgView = gltf.bufferViews[gltf.images[0].bufferView];
  const imgStart = binStart + (imgView.byteOffset || 0);
  const imageSize = [buf.readUInt32BE(imgStart + 16),
                     buf.readUInt32BE(imgStart + 20)];
  return { buf, gltf, accessor, pos, uv, joints, weights, index,
           bbox, imageSize };
}

// Posiciona a malha por uma pose de código (creaturePose):
// rotações Euler XYZ nos ossos do GLB + skinning pelos pesos,
// a mesma conta do runtime (three).
const rotX = (a: number): Mat => [
  1, 0, 0, 0, 0, Math.cos(a), -Math.sin(a), 0,
  0, Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
const rotY = (a: number): Mat => [
  Math.cos(a), 0, Math.sin(a), 0, 0, 1, 0, 0,
  -Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
const rotZ = (a: number): Mat => [
  Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0, 0,
  0, 0, 1, 0, 0, 0, 0, 1];

function poseBones(model: ReturnType<typeof parseGlb>,
                   id: CreatureId, animId: string, time: number,
                   flapAmount = 1) {
  const { gltf } = model;
  const pose = creaturePose(id, animId, time, flapAmount);
  const parents = new Map<number, number>();
  gltf.nodes.forEach((node: any, i: number) => {
    for (const child of node.children || []) parents.set(child, i);
  });
  const cache = new Map<number, Mat>();
  const world = (idx: number): Mat => {
    if (cache.has(idx)) return cache.get(idx)!;
    const node = gltf.nodes[idx];
    const p = pose.bones[node.name];
    let m: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    if (p) {
      m = mul(rotX(p.rx), mul(rotY(p.ry), rotZ(p.rz)));
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 3; c++) m[r * 4 + c] *= p.scale;
    }
    const tr = node.translation || [0, 0, 0];
    m[3] = tr[0] + (p ? p.dx : 0);
    m[7] = tr[1] + (p ? p.dy : 0);
    m[11] = tr[2] + (p ? p.dz : 0);
    const parent = parents.get(idx);
    const out = parent === undefined ? m : mul(world(parent), m);
    cache.set(idx, out);
    return out;
  };
  const ibmRaw = model.accessor(gltf.skins[0].inverseBindMatrices);
  const skin = gltf.skins[0].joints.map((nodeIdx: number,
                                         j: number) => {
    const ibm: Mat = new Array(16);
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 4; c++)
        ibm[r * 4 + c] = ibmRaw[j][c * 4 + r];
    return mul(world(nodeIdx), ibm);
  });
  return model.pos.map((pt, i) => {
    const out = [0, 0, 0];
    const wsum = model.weights[i].reduce((a, b) => a + b, 0) || 1;
    for (let k = 0; k < 4; k++) {
      const m = skin[model.joints[i][k]];
      const w = model.weights[i][k] / wsum;
      for (let r = 0; r < 3; r++)
        out[r] += w * (m[r * 4] * pt[0] + m[r * 4 + 1] * pt[1] +
                       m[r * 4 + 2] * pt[2] + m[r * 4 + 3]);
    }
    return out;
  });
}

// Métricas de superfície da malha soldada por posição (os
// cantos duplicados por chart não contam como borda).
function surfaceMetrics(model: ReturnType<typeof parseGlb>) {
  const keyOf = (pt: number[]) =>
    pt.map(v => Math.round(v / 1e-5)).join(',');
  const remap = new Map<string, number>();
  const verts: number[][] = [];
  const inv = model.pos.map(pt => {
    const k = keyOf(pt);
    let idx = remap.get(k);
    if (idx === undefined) {
      idx = verts.length;
      remap.set(k, idx);
      verts.push(pt);
    }
    return idx;
  });
  const tris: number[][] = [];
  for (let i = 0; i < model.index.length; i += 3) {
    const t = [inv[model.index[i]], inv[model.index[i + 1]],
               inv[model.index[i + 2]]];
    if (t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0])
      tris.push(t);
  }
  const edgeCount = new Map<string, number>();
  const edgeFaces = new Map<string, number[]>();
  tris.forEach((t, fi) => {
    for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) {
      const k = a < b ? a + ',' + b : b + ',' + a;
      edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
      if (!edgeFaces.has(k)) edgeFaces.set(k, []);
      edgeFaces.get(k)!.push(fi);
    }
  });
  const faceNormal = tris.map(t => {
    const [a, b, c] = [verts[t[0]], verts[t[1]], verts[t[2]]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1],
               u[2] * v[0] - u[0] * v[2],
               u[0] * v[1] - u[1] * v[0]];
    const ln = Math.hypot(...n) || 1;
    return n.map(x => x / ln);
  });
  let boundary = 0, dih60 = 0, dih90 = 0, manifold = 0;
  for (const [k, count] of edgeCount) {
    if (count === 1) boundary++;
    if (count === 2) {
      manifold++;
      const [f0, f1] = edgeFaces.get(k)!;
      const dot = faceNormal[f0].reduce(
        (sum, v, i) => sum + v * faceNormal[f1][i], 0);
      const deg = Math.acos(Math.max(-1, Math.min(1, dot))) *
        180 / Math.PI;
      if (deg > 60) dih60++;
      if (deg > 90) dih90++;
    }
  }
  return { boundary, tris: tris.length,
           dih60Pct: 100 * dih60 / Math.max(1, manifold),
           dih90Pct: 100 * dih90 / Math.max(1, manifold) };
}

const spanOf = (pts: number[][]) =>
  Math.max(...pts.map(p => p[0])) - Math.min(...pts.map(p => p[0]));

describe('criaturas jogáveis (build 58)', () => {
  test('catálogo: galinha e dragão + LODs, jogáveis', () => {
    for (const id of ['galinha', 'galinha-lod']) {
      const m = DEBUG_MODELS.find(x => x.id === id)!;
      expect(m, id).toBeDefined();
      expect(m.kind, id).toBe('creature');
      // Build 69: principal em Personagens, LOD no grupo final.
      expect(m.group, id).toBe(id.endsWith('-lod') ? 'LODs' : 'Personagens');
      expect(ASSET_NAMES as readonly string[], id)
        .toContain(m.assetId!);
      expect(m.variants.length, id).toBe(3);
    }
    // Build 90/91: dragão jogável é o procedural do Gemini
    // (kind bird, sem GLB); Hunyuan só pra comparar.
    for (const id of ['dragao', 'dragao-lod', 'dragao-hunyuan',
                      'dragao-hunyuan-lod']) {
      const m = DEBUG_MODELS.find(x => x.id === id)!;
      expect(m, id).toBeDefined();
      expect(m.kind, id).toBe('bird');
      expect(m.group, id).toBe(id.endsWith('-lod') ? 'LODs' : 'Personagens');
      if (id.includes('hunyuan'))
        expect(ASSET_NAMES as readonly string[], id).toContain(m.assetId!);
      else expect(m.assetId, id).toBeUndefined();
    }
    expect(SPECIES.map(s => s.id))
      .toEqual(['pombo', 'corvo', 'gaivota', 'galinha', 'dragao']);
    const galinha = DEBUG_MODELS.find(x => x.id === 'galinha')!;
    expect(galinha.animations.map(a => a.id))
      .toEqual(['idle', 'andar', 'bater-asas', 'ciscar']);
    const dragao = DEBUG_MODELS.find(x => x.id === 'dragao')!;
    expect(dragao.animations.map(a => a.id)).toContain('voo-batendo');
    expect(dragao.animations.map(a => a.id)).toContain('parado');
  });

  test('textura contínua no GLB: UV por charts, 3 tiles, mipmaps', () => {
    for (const id of ['galinha', 'dragao'] as CreatureId[]) {
      for (const lod of [false, true]) {
        const name = id + (lod ? '-lod' : '');
        const m = parseGlb(name);
        expect(m.gltf.extras.build, name).toBe(58);
        expect(m.gltf.extras.variantGrid, name).toEqual([3, 1]);
        expect(m.gltf.extras.variantBandRows, name).toBe(0);
        expect(m.gltf.materials[0].name, name)
          .toBe('textura-pintada');
        expect(m.gltf.images[0].name, name)
          .toContain('textura-continua');
        // Tile 1024 (LOD 512): definição de verdade.
        expect(m.imageSize, name)
          .toEqual(lod ? [1536, 512] : [3072, 1024]);
        expect(m.gltf.samplers[0].minFilter, name).toBe(9987);
        const uniqueUv = new Set(m.uv.map(
          ([u, v]) => u.toFixed(4) + ',' + v.toFixed(4)));
        expect(uniqueUv.size, name).toBeGreaterThan(400);
        expect(Math.max(...m.uv.map(([u]) => u)), name)
          .toBeLessThanOrEqual(1 / 3 + 0.001);
        let withArea = 0;
        for (let i = 0; i < m.index.length; i += 3) {
          const [a, b, c] = [m.uv[m.index[i]],
                             m.uv[m.index[i + 1]],
                             m.uv[m.index[i + 2]]];
          const area = Math.abs(
            (b[0] - a[0]) * (c[1] - a[1]) -
            (c[0] - a[0]) * (b[1] - a[1])) / 2;
          if (area > 1e-7) withArea++;
        }
        expect(withArea / (m.index.length / 3), name)
          .toBeGreaterThan(0.9);
        expect(ASSET_METRICS[name].variantGrid, name)
          .toEqual([3, 1]);
        expect(ASSET_METRICS[name].variantBandRows, name).toBe(0);
      }
      // Orçamento da build 58: superfície lisa fiel ao base
      // pede mais triângulos que as aves (~2,8k); LOD leve.
      expect(ASSET_METRICS[id].tris, id).toBeLessThanOrEqual(4500);
      expect(ASSET_METRICS[id + '-lod'].tris, id)
        .toBeLessThan(ASSET_METRICS[id].tris / 2);
      expect(ASSET_METRICS[id + '-lod'].tris, id)
        .toBeLessThanOrEqual(1800);
      expect(CREATURE_VARIANTS[id].length, id).toBe(3);
    }
  });

  test('galinha: skin de 9 ossos e poses por código', () => {
    const { gltf, bbox } = parseGlb('galinha');
    const jointNames = gltf.skins[0].joints.map(
      (j: number) => gltf.nodes[j].name);
    expect(jointNames).toEqual(GALINHA_BONES);
    expect(bbox[1].min).toBeGreaterThan(-0.02);
    expect(bbox[1].max - bbox[1].min).toBeGreaterThan(0.62);
    expect(bbox[1].max - bbox[1].min).toBeLessThan(0.80);
    expect(bbox[0].max - bbox[0].min).toBeLessThan(0.62);
    for (const anim of CREATURE_ANIMS.galinha) {
      for (let i = 0; i <= 240; i++) {
        const pose = creaturePose(
          'galinha', anim.id, i / 240 * anim.duration * 2);
        for (const p of Object.values(pose.bones))
          for (const v of Object.values(p))
            expect(Number.isFinite(v), anim.id).toBe(true);
        expect(pose.y, anim.id).toBeGreaterThan(-0.05);
        expect(pose.y, anim.id).toBeLessThan(0.75);
      }
    }
    const maxOver = (anim: string,
                     pick: (p: ReturnType<typeof creaturePose>) =>
                       number) => {
      let max = -Infinity;
      for (let i = 0; i <= 480; i++)
        max = Math.max(max, pick(creaturePose('galinha', anim, i / 60)));
      return max;
    };
    expect(maxOver('ciscar', p => p.bones.head.rx))
      .toBeGreaterThan(0.7);
    expect(maxOver('bater-asas', p => p.bones.wingRInner.rz))
      .toBeGreaterThan(1.1);
    expect(maxOver('bater-asas', p => p.y)).toBeGreaterThan(0.1);
    const walk = creaturePose('galinha', 'andar', 0.12);
    expect(Math.sign(walk.bones.legR.rx))
      .toBe(-Math.sign(walk.bones.legL.rx));
  });

  test('superfície lisa sem pontas, fiel ao base (SDF)', () => {
    for (const id of ['galinha', 'dragao'] as CreatureId[]) {
      for (const lod of [false, true]) {
        const name = id + (lod ? '-lod' : '');
        const m = parseGlb(name);
        const surf = surfaceMetrics(m);
        // Casca fechada: zero aresta de borda.
        expect(surf.boundary, name).toBe(0);
        // Diedro alto só nas quinas legítimas (crista, bico,
        // chifres, borda da membrana): builds 55-57 tinham
        // 15-20% acima de 60° no modelo principal (aves atuais
        // 14-24%); o SDF derruba pra 6,0% (galinha) e 9,3%
        // (dragão, que tem espinho/chifre de propósito). O LOD
        // de 1,65k tri é mais grosso por desenho.
        expect(surf.dih60Pct, name).toBeLessThan(lod ? 18 : 10);
        expect(surf.dih90Pct, name).toBeLessThan(lod ? 8 : 4);
        expect(m.gltf.extras.surface.boundaryEdges, name).toBe(0);
        expect(m.gltf.extras.route, name).toContain('SDF');
      }
    }
    // Caixa fiel ao base (sem esticar eixo, sem asa dobrada):
    // galinha ~0,78 m de altura; dragão ~1,95 m de envergadura
    // na pose aberta e ~1,05 m de altura do corpo.
    const galinha = parseGlb('galinha');
    expect(galinha.bbox[1].max - galinha.bbox[1].min)
      .toBeGreaterThan(0.72);
    expect(galinha.bbox[1].max - galinha.bbox[1].min)
      .toBeLessThan(0.82);
    const dragao = parseGlb('dragao');
    expect(dragao.bbox[0].max - dragao.bbox[0].min)
      .toBeGreaterThan(1.80);
    expect(dragao.bbox[0].max - dragao.bbox[0].min)
      .toBeLessThan(2.10);
    expect(dragao.bbox[1].min).toBeGreaterThan(-0.02);
  });

  test('dragão: rig original de 11 ossos, sem clips AFK', () => {
    const m = parseGlb('dragao');
    const jointNames = m.gltf.skins[0].joints.map(
      (j: number) => m.gltf.nodes[j].name);
    expect(jointNames).toEqual(DRAGAO_BONES);
    expect(CREATURE_BONES.dragao.length).toBe(11);
    expect(m.gltf.animations ?? []).toEqual([]);
    expect(m.gltf.extras.route).toContain('11 ossos');
    expect(m.gltf.extras.route).not.toContain('afk');
    const lod = parseGlb('dragao-lod');
    expect(lod.gltf.skins[0].joints.map(
      (j: number) => lod.gltf.nodes[j].name)).toEqual(DRAGAO_BONES);
    // poses por código finitas em todas as animações
    for (const anim of CREATURE_ANIMS.dragao)
      for (let i = 0; i <= 240; i++) {
        const pose = creaturePose(
          'dragao', anim.id, i / 240 * anim.duration * 2);
        for (const p of Object.values(pose.bones))
          for (const v of Object.values(p))
            expect(Number.isFinite(v), anim.id).toBe(true);
      }
    const walk = creaturePose('dragao', 'andar', 0.12);
    // marcha quadrúpede: diagonais juntas, pares opostos
    expect(Math.sign(walk.bones.legFR.rx))
      .toBe(Math.sign(walk.bones.legBL.rx));
    expect(Math.sign(walk.bones.legFR.rx))
      .toBe(-Math.sign(walk.bones.legFL.rx));
  });

  test('dragão: asa fecha no chão e bate no plano horizontal', () => {
    const m = parseGlb('dragao');
    const sample = (anim: string, duration: number) => {
      const spans: number[] = [];
      const mins: number[] = [];
      const maxs: number[] = [];
      for (let i = 0; i <= 60; i++) {
        const pts = poseBones(m, 'dragao', anim,
                              duration * i / 60);
        for (const pt of pts)
          for (const v of pt) expect(Number.isFinite(v)).toBe(true);
        spans.push(spanOf(pts));
        mins.push(Math.min(...pts.map(pt => pt[1])));
        maxs.push(Math.max(...pts.map(pt => pt[1])));
      }
      return { spanMin: Math.min(...spans),
               spanMax: Math.max(...spans),
               yMin: Math.min(...mins), yMax: Math.max(...maxs) };
    };
    const idle = sample('idle', 3.2);
    const walk = sample('andar', 2.4);
    const flap = sample('bater-asas', 2.6);
    const glide = sample('planar', 3.6);
    // Asa fechada junto ao corpo no chão (span ~0,95 m, bem
    // menor que os ~1,95 m abertos), sem afundar abaixo da
    // sola e sem espinho pra cima.
    expect(idle.spanMax).toBeLessThan(1.20);
    expect(walk.spanMax).toBeLessThan(1.20);
    expect(idle.yMax).toBeLessThan(0.95);
    expect(walk.yMax).toBeLessThan(0.95);
    expect(idle.yMin).toBeGreaterThan(-0.06);
    expect(walk.yMin).toBeGreaterThan(-0.08);
    // Planeio em tamanho normal (~1,95 m) e batida no plano
    // horizontal: a envergadura nunca fecha cruzando o corpo
    // e a ponta sobe sem virar espinho vertical.
    expect(glide.spanMin).toBeGreaterThan(1.70);
    expect(glide.spanMax).toBeLessThan(2.10);
    expect(flap.spanMax).toBeGreaterThan(1.80);
    expect(flap.spanMin).toBeGreaterThan(1.15);
    expect(flap.yMax).toBeGreaterThan(glide.yMax); // ponta sobe
    expect(flap.yMax).toBeLessThan(1.45);
  });
});
