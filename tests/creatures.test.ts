// Criaturas jogáveis (builds 56–57): galinha rechonchuda de
// asinhas curtas e dragãozinho quadrúpede de asonas (build
// 57: o dobro de envergadura, ~3,4 m planando),
// na escolha de personagens. Textura pintada nítida por texel
// embutida no GLB (UV por charts + 3 tiles de variante de
// 1024, bordas duras — a da build 55 saiu borrada). Galinha:
// skin própria de 9 ossos e animação por código. Dragão: rig
// do afk.ai tipo `dragon` (99 ossos, clips embutidos) — asa
// fecha atrás das costas no chão e bate no plano horizontal
// (build 56: antes batia na vertical, cruzando o corpo).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { ASSET_NAMES } from '../src/assets/glbAssets';
import { ASSET_METRICS } from '../src/assets/assetMetrics';
import { DEBUG_MODELS } from '../src/debug/catalog';
import { SPECIES } from '../src/birds/species';
import {
  CREATURE_ANIMS, CREATURE_VARIANTS, DRAGAO_BONE_COUNT,
  DRAGAO_CLIPS, GALINHA_BONES, creaturePose, CreatureId,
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

// Posiciona a malha por um clip embutido (mesma conta do
// AnimationMixer): amostra canais, mundo dos nós, skinning.
function poseClip(model: ReturnType<typeof parseGlb>,
                  clipName: string, time: number) {
  const { gltf, accessor } = model;
  const anim = gltf.animations.find((a: any) =>
    a.name === clipName);
  const overrides = new Map<number, any>();
  for (const channel of anim.channels) {
    const sampler = anim.samplers[channel.sampler];
    const times = accessor(sampler.input).flat();
    const values = accessor(sampler.output);
    const duration = times[times.length - 1];
    const tt = duration > 0 ? time % duration : 0;
    let k = times.findIndex((v: number) => v > tt) - 1;
    k = Math.max(0, Math.min(k, times.length - 2));
    const span = times[k + 1] - times[k];
    const f = span === 0 ? 0 : (tt - times[k]) / span;
    const value = channel.target.path === 'rotation'
      ? slerp(values[k], values[k + 1], f)
      : values[k].map((v: number, i: number) =>
          v * (1 - f) + values[k + 1][i] * f);
    if (!overrides.has(channel.target.node))
      overrides.set(channel.target.node, {});
    overrides.get(channel.target.node)[channel.target.path] =
      value;
  }
  const parents = new Map<number, number>();
  gltf.nodes.forEach((node: any, i: number) => {
    for (const child of node.children || []) parents.set(child, i);
  });
  const cache = new Map<number, Mat>();
  const world = (idx: number): Mat => {
    if (cache.has(idx)) return cache.get(idx)!;
    const node = gltf.nodes[idx];
    const over = overrides.get(idx) || {};
    const m = quatMat(over.rotation || node.rotation ||
                      [0, 0, 0, 1]);
    const scale = over.scale || node.scale || [1, 1, 1];
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) m[r * 4 + c] *= scale[c];
    const tr = over.translation || node.translation || [0, 0, 0];
    m[3] = tr[0]; m[7] = tr[1]; m[11] = tr[2];
    const parent = parents.get(idx);
    const out = parent === undefined ? m : mul(world(parent), m);
    cache.set(idx, out);
    return out;
  };
  const ibmRaw = accessor(gltf.skins[0].inverseBindMatrices);
  const skin = gltf.skins[0].joints.map((nodeIdx: number,
                                         j: number) => {
    const ibm: Mat = new Array(16);
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 4; c++)
        ibm[r * 4 + c] = ibmRaw[j][c * 4 + r];
    return mul(world(nodeIdx), ibm);
  });
  return model.pos.map((p, i) => {
    const out = [0, 0, 0];
    const wsum = model.weights[i].reduce((a, b) => a + b, 0) || 1;
    for (let k = 0; k < 4; k++) {
      const m = skin[model.joints[i][k]];
      const w = model.weights[i][k] / wsum;
      for (let r = 0; r < 3; r++)
        out[r] += w * (m[r * 4] * p[0] + m[r * 4 + 1] * p[1] +
                       m[r * 4 + 2] * p[2] + m[r * 4 + 3]);
    }
    return out;
  });
}

const spanOf = (pts: number[][]) =>
  Math.max(...pts.map(p => p[0])) - Math.min(...pts.map(p => p[0]));

describe('criaturas jogáveis (builds 56–57)', () => {
  test('catálogo: galinha e dragão + LODs, jogáveis', () => {
    for (const id of ['galinha', 'galinha-lod', 'dragao',
                      'dragao-lod']) {
      const m = DEBUG_MODELS.find(x => x.id === id)!;
      expect(m, id).toBeDefined();
      expect(m.kind, id).toBe('creature');
      expect(m.group, id).toBe('Personagens');
      expect(ASSET_NAMES as readonly string[], id)
        .toContain(m.assetId!);
      expect(m.variants.length, id).toBe(3);
    }
    expect(SPECIES.map(s => s.id))
      .toEqual(['pombo', 'corvo', 'gaivota', 'galinha', 'dragao']);
    const galinha = DEBUG_MODELS.find(x => x.id === 'galinha')!;
    expect(galinha.animations.map(a => a.id))
      .toEqual(['idle', 'andar', 'bater-asas', 'ciscar']);
    const dragao = DEBUG_MODELS.find(x => x.id === 'dragao')!;
    expect(dragao.animations.map(a => a.id))
      .toEqual(['idle', 'andar', 'bater-asas', 'planar']);
  });

  test('textura contínua no GLB: UV por charts, 3 tiles, mipmaps', () => {
    for (const id of ['galinha', 'dragao'] as CreatureId[]) {
      for (const lod of [false, true]) {
        const name = id + (lod ? '-lod' : '');
        const m = parseGlb(name);
        expect(m.gltf.extras.build, name).toBe(57);
        expect(m.gltf.extras.variantGrid, name).toEqual([3, 1]);
        expect(m.gltf.extras.variantBandRows, name).toBe(0);
        expect(m.gltf.materials[0].name, name)
          .toBe('textura-pintada');
        expect(m.gltf.images[0].name, name)
          .toContain('textura-continua');
        // Tile 1024 (LOD 512): definição de verdade, o dobro
        // da build 55 em cada eixo.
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
      expect(ASSET_METRICS[id].tris, id).toBeLessThanOrEqual(2850);
      expect(ASSET_METRICS[id + '-lod'].tris, id)
        .toBeLessThan(ASSET_METRICS[id].tris / 2);
      expect(ASSET_METRICS[id + '-lod'].tris, id)
        .toBeLessThanOrEqual(1200);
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
          anim.id, i / 240 * anim.duration * 2);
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
        max = Math.max(max, pick(creaturePose(anim, i / 60)));
      return max;
    };
    expect(maxOver('ciscar', p => p.bones.head.rx))
      .toBeGreaterThan(0.7);
    expect(maxOver('bater-asas', p => p.bones.wingRInner.rz))
      .toBeGreaterThan(1.1);
    expect(maxOver('bater-asas', p => p.y)).toBeGreaterThan(0.1);
    const walk = creaturePose('andar', 0.12);
    expect(Math.sign(walk.bones.legR.rx))
      .toBe(-Math.sign(walk.bones.legL.rx));
  });

  test('dragão: rig AFK de 99 ossos com clips embutidos', () => {
    const m = parseGlb('dragao');
    const jointNames = m.gltf.skins[0].joints.map(
      (j: number) => m.gltf.nodes[j].name);
    expect(jointNames.length).toBe(DRAGAO_BONE_COUNT);
    for (const bone of ['shoulder_l', 'wing_1_l', 'wing_5_l',
                        'wing_tip_r', 'front_leg_l', 'back_leg_r',
                        'tail_1', 'head'])
      expect(jointNames, bone).toContain(bone);
    expect(m.gltf.extras.route).toContain('afk.ai');
    const clipNames = m.gltf.animations.map((a: any) => a.name);
    for (const def of Object.values(DRAGAO_CLIPS))
      expect(clipNames, def.clip).toContain(def.clip);
    expect(clipNames).toContain('Take Off');
    expect(clipNames).toContain('Land');
    const lod = parseGlb('dragao-lod');
    expect(lod.gltf.skins[0].joints.length)
      .toBe(DRAGAO_BONE_COUNT);
    expect(lod.gltf.animations.map((a: any) => a.name))
      .toEqual(clipNames);
  });

  test('dragão: asa fecha no chão e bate no plano horizontal', () => {
    const m = parseGlb('dragao');
    const sample = (clip: string, duration: number) => {
      const spans: number[] = [];
      const mins: number[] = [];
      const maxs: number[] = [];
      for (let i = 0; i <= 40; i++) {
        const pts = poseClip(m, clip, duration * i / 40);
        for (const p of pts)
          for (const v of p) expect(Number.isFinite(v)).toBe(true);
        spans.push(spanOf(pts));
        mins.push(Math.min(...pts.map(p => p[1])));
        maxs.push(Math.max(...pts.map(p => p[1])));
      }
      return { spanMin: Math.min(...spans),
               spanMax: Math.max(...spans),
               yMin: Math.min(...mins), yMax: Math.max(...maxs) };
    };
    const idle = sample('Idle', 2);
    const walk = sample('Walk', 1.333);
    const flap = sample('Fly Flap', 0.75);
    const glide = sample('Fly Glide', 2);
    // Build 57: asa dobrada fecha atrás das costas sem
    // esparramar (span Idle ~1,09 m, Walk ~0,96 m — menor
    // que o da asa antiga) e sem afundar abaixo da sola.
    expect(idle.spanMax).toBeLessThan(1.25);
    expect(walk.spanMax).toBeLessThan(1.1);
    expect(idle.yMax).toBeLessThan(0.95);
    expect(walk.yMax).toBeLessThan(1.05);
    // Planeio com o dobro de envergadura (span ~3,4 m contra
    // ~1,8 m da build 56) e batida no plano horizontal: a
    // envergadura nunca fecha cruzando o corpo (span mínimo
    // do flap ~2,65 m) e a ponta sobe alto sem virar espinho
    // (span continua largo no topo da batida).
    expect(glide.spanMin).toBeGreaterThan(3.2);
    expect(flap.spanMax).toBeGreaterThan(3.4);
    expect(flap.spanMin).toBeGreaterThan(2.4);
    expect(flap.yMax).toBeGreaterThan(glide.yMax); // ponta sobe
    expect(flap.yMax).toBeLessThan(1.85);
    for (const s of [idle, walk, glide])
      expect(s.yMin).toBeGreaterThan(-0.12);
    // A ponta da asona varre ~0,22 m abaixo da sola no fundo
    // da batida (no ar é o curso natural; decolando é um
    // instante de clip no chão, como os 0,10 m da asa antiga).
    expect(flap.yMin).toBeGreaterThan(-0.30);
  });
});
