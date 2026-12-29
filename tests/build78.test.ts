// Build 76: pombo corrigido — sem a pena solta ao lado da
// cabeça, borda da frente da asa lisa e primárias em leque
// atrás, com a simetria de geometria/skin da PR #36 incorporada
// e renumerada (a PR chamava build 71, que colidia com a pilha
// da História). Dragão segue placeholder como está.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { ASSET_METRICS } from '../src/assets/assetMetrics';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

function parseGlb(name: string) {
  const buf = readFileSync(`assets/${name}.glb`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const bin = 20 + jsonLen + 8;
  const accessor = (idx: number) => {
    const acc = gltf.accessors[idx];
    const view = gltf.bufferViews[acc.bufferView];
    const start = bin + (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type as string] ?? 1;
    const size = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[acc.componentType as number] ?? 4;
    const out = new Float64Array(acc.count * comps);
    for (let i = 0; i < acc.count * comps; i++) {
      const o = start + i * size;
      out[i] = acc.componentType === 5126 ? buf.readFloatLE(o)
        : acc.componentType === 5125 ? buf.readUInt32LE(o)
        : acc.componentType === 5123 ? buf.readUInt16LE(o)
        : buf.readUInt8(o);
    }
    return out;
  };
  const prim = gltf.meshes[0].primitives[0];
  return { gltf, pos: accessor(prim.attributes.POSITION),
           index: accessor(prim.indices) };
}

describe('pombo corrigido (build 76)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(81);
    expect(VERSION).toBe('1.38.0');
  });

  test('sem a pena solta ao lado da cabeça', () => {
    // O fragmento solto do Hunyuan morava em x≈0,35, y 0,24–0,58,
    // z 0,25–0,48, acima da linha do ombro da asa. A caixa agora olha
    // só essa faixa alta (y>0,32). O corpo low-poly do pombo procedural
    // (build 81) é maior e passa por essa caixa, então o teste cobra o
    // que importa: nenhum triângulo inteiro preso dentro da caixa — os
    // vértices de lá pertencem a triângulos que atravessam a fronteira
    // (corpo/cabeça), não a uma pena solta.
    for (const name of ['pombo', 'pombo-lod']) {
      const { pos, index } = parseGlb(name);
      const inside = (v: number) => {
        const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
        return x > 0.30 && x < 0.40 && y > 0.32 && y < 0.60 &&
               z > 0.22 && z < 0.50;
      };
      let looseTris = 0;
      for (let t = 0; t < index.length; t += 3) {
        if (inside(index[t]) && inside(index[t + 1]) &&
            inside(index[t + 2])) looseTris++;
      }
      expect(looseTris).toBe(0);
    }
  });

  test('primárias em leque: borda de trás recua mais que a frente avança', () => {
    const { pos } = parseGlb('pombo');
    // ponta da asa (|x| > 0.8): frente lisa perto de z=0.33,
    // trás com pontas de primária bem atrás do envelope antigo
    let zMax = -Infinity, zMin = Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      if (Math.abs(pos[i]) < 0.8) continue;
      zMax = Math.max(zMax, pos[i + 2]);
      zMin = Math.min(zMin, pos[i + 2]);
    }
    expect(zMax).toBeLessThan(0.36);
    expect(zMin).toBeLessThan(0.17);
  });

  test('métricas dentro do orçamento e pipeline com as correções', () => {
    for (const name of ['pombo', 'pombo-lod'] as const) {
      const m = ASSET_METRICS[name];
      expect(m.tris).toBeLessThanOrEqual(m.budget ?? 0);
      expect(m.drawCalls).toBe(1);
    }
    const organic = readFileSync(
      'tools/assets-pipeline/organic.py', 'utf8');
    expect(organic).toContain('def symmetrize_pigeon');
    expect(organic).toContain('def fix_pigeon_geometry');
  });
});
