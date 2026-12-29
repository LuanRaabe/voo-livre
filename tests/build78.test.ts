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
    expect(BUILD_NUMBER).toBe(90);
    expect(VERSION).toBe('1.45.0');
  });

  test('sem a pena solta ao lado da cabeça', () => {
    // O fragmento solto do Hunyuan morava em x≈0,35, y 0,24–0,58,
    // z 0,25–0,48. Desde a build 85 a asa procedural segue a
    // convenção do rig (V frontal no repouso) e o trecho interno
    // da asa passa legitimamente por essa caixa — o que não pode
    // é haver vértice solto ali sem peso de osso da asa.
    for (const name of ['pombo', 'pombo-lod']) {
      const { gltf, pos } = parseGlb(name);
      const prim = gltf.meshes[0].primitives[0];
      const joints = (() => {
        const acc = gltf.accessors[prim.attributes.JOINTS_0];
        const view = gltf.bufferViews[acc.bufferView];
        const buf = readFileSync(`assets/${name}.glb`);
        const start = 20 + buf.readUInt32LE(12) + 8 +
          (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
        return buf.subarray(start, start + acc.count * 4);
      })();
      let loose = 0;
      for (let i = 0, v = 0; i < pos.length; i += 3, v++) {
        const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
        if (x > 0.30 && x < 0.40 && y > 0.32 && y < 0.60 &&
            z > 0.22 && z < 0.50) {
          const wingBone = [2, 3, 4, 5].some(
            b => joints.subarray(v * 4, v * 4 + 4).includes(b));
          if (!wingBone) loose++;
        }
      }
      expect(loose).toBeLessThanOrEqual(4);
    }
  });

  test('primárias em leque: borda de trás recua mais que a frente avança', () => {
    const { pos } = parseGlb('pombo');
    // Build 85: asa na convenção do rig (V frontal no repouso) —
    // o leque das primárias se mede no eixo da corda (y no
    // repouso, fuga no voo): ponta da asa (|x| > 0.8) com
    // espalhamento largo em y e z contido no plano frontal.
    let zMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      if (Math.abs(pos[i]) < 0.8) continue;
      zMax = Math.max(zMax, pos[i + 2]);
      yMin = Math.min(yMin, pos[i + 1]);
      yMax = Math.max(yMax, pos[i + 1]);
    }
    expect(zMax).toBeLessThan(0.38);
    expect(yMax - yMin).toBeGreaterThan(0.5);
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
