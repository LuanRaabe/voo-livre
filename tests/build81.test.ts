// Build 81: pombo procedural low-poly fofo — geometria por código
// (loft facetado, olhos fechados sorrindo, penas em camadas, cauda
// em leque), cores por vértice COLOR_0, sem textura/imagem/atlas/UV/
// sampler, 1 material PBR branco, até 5.000 triângulos, rig de 9
// ossos nos mesmos pivôs e o MESMO asset no jogo, bots e debug.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { ASSET_METRICS } from '../src/assets/assetMetrics';
import { PIGEON_CONFIG, PIGEON_NEW_CONFIG } from '../src/birds/pigeonModel';
import { DEBUG_MODELS } from '../src/debug/catalog';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (f: string) => readFileSync(f, 'utf8');

function parseGlb(name: string) {
  const buf = readFileSync(`assets/${name}.glb`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binOff = 20 + jsonLen + 8;
  const acc = (idx: number) => {
    const a = gltf.accessors[idx];
    const v = gltf.bufferViews[a.bufferView];
    const start = binOff + (v.byteOffset || 0) + (a.byteOffset || 0);
    const comps = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as Record<string, number>)[a.type as string] || 1;
    const size = ({ 5126: 4, 5125: 4, 5123: 2, 5121: 1 } as Record<number, number>)[a.componentType as number] || 4;
    const out: number[] = [];
    for (let i = 0; i < a.count * comps; i++) {
      const o = start + i * size;
      out.push(a.componentType === 5126 ? buf.readFloatLE(o)
        : a.componentType === 5125 ? buf.readUInt32LE(o)
        : a.componentType === 5123 ? buf.readUInt16LE(o)
        : buf.readUInt8(o));
    }
    return out;
  };
  return { buf, gltf, acc };
}

describe('pombo procedural low-poly fofo (build 81)', () => {
  test('GLB sem textura, imagem, atlas, sampler ou UV; 1 material PBR branco', () => {
    for (const name of ['pombo', 'pombo-lod']) {
      const { gltf } = parseGlb(name);
      expect(gltf.images, name).toBeUndefined();
      expect(gltf.textures, name).toBeUndefined();
      expect(gltf.samplers, name).toBeUndefined();
      expect(gltf.materials.length, name).toBe(1);
      const mat = gltf.materials[0];
      expect(mat.pbrMetallicRoughness.baseColorTexture, name).toBeUndefined();
      expect(mat.pbrMetallicRoughness.baseColorFactor, name)
        .toEqual([1, 1, 1, 1]);
      const prim = gltf.meshes[0].primitives[0];
      expect(prim.attributes.TEXCOORD_0, name).toBeUndefined();
      expect(prim.attributes.COLOR_0, name).toBeDefined();
      expect(prim.attributes.JOINTS_0, name).toBeDefined();
      expect(prim.attributes.WEIGHTS_0, name).toBeDefined();
      const c = gltf.accessors[prim.attributes.COLOR_0];
      expect(c.type, name).toBe('VEC3');
      expect(c.normalized, name).toBe(true);
    }
  });

  test('limite de 5.000 triângulos, orçamento e LOD menor que a metade', () => {
    for (const name of ['pombo', 'pombo-lod'] as const) {
      const { gltf } = parseGlb(name);
      const prim = gltf.meshes[0].primitives[0];
      const tris = gltf.accessors[prim.indices].count / 3;
      expect(tris, name).toBeLessThanOrEqual(5000);
      expect(ASSET_METRICS[name].tris, name).toBe(tris);
      expect(ASSET_METRICS[name].drawCalls, name).toBe(1);
      expect(ASSET_METRICS[name].budget, name).toBeGreaterThanOrEqual(tris);
      expect(gltf.extras.vertexColors, name).toBe(true);
      expect(gltf.extras.textures, name).toBe(false);
      expect(gltf.extras.images, name).toBe(false);
      expect(gltf.extras.uvs, name).toBe(false);
    }
    expect(ASSET_METRICS['pombo-lod'].tris)
      .toBeLessThan(ASSET_METRICS.pombo.tris / 2);
  });

  test('cores por vértice: muitas cores, olhos fechados escuros, peito rosa/lilás/teal e pernas rosadas', () => {
    const { gltf, acc } = parseGlb('pombo');
    const prim = gltf.meshes[0].primitives[0];
    const colors = acc(prim.attributes.COLOR_0);
    const pos = acc(prim.attributes.POSITION);
    const unique = new Set<string>();
    for (let i = 0; i < colors.length; i += 3)
      unique.add(`${colors[i]},${colors[i + 1]},${colors[i + 2]}`);
    expect(unique.size).toBeGreaterThan(80);
    // rosa/lilás do peito, teal/menta iridescente, claro do cere/barriga,
    // pernas rosadas (R dominante) e arcos escuros dos olhos na cabeça.
    let pink = 0, lilac = 0, teal = 0, leggy = 0, white = 0, darkEye = 0;
    for (let i = 0, v = 0; i < colors.length; i += 3, v++) {
      const [r, g, b] = [colors[i] / 255, colors[i + 1] / 255, colors[i + 2] / 255];
      if (r > 0.3 && b > 0.18 && r > g * 1.25) pink++;
      if (b > 0.4 && r > 0.2 && b > g * 1.25) lilac++;
      if (g > 0.3 && b > 0.3 && g > r * 1.4) teal++;
      if (r > 0.35 && r > g * 2 && r > b * 1.8) leggy++;
      if (r > 0.8 && g > 0.75 && b > 0.65) white++;
      if (r < 0.08 && g < 0.09 && b < 0.12 &&
          pos[v * 3 + 1] > 0.35 && pos[v * 3 + 2] > 0.45) darkEye++;
    }
    expect(pink).toBeGreaterThan(30);
    expect(lilac).toBeGreaterThan(20);
    expect(teal).toBeGreaterThan(10);
    expect(leggy).toBeGreaterThan(20);
    expect(white).toBeGreaterThan(10);
    expect(darkEye).toBeGreaterThan(4);
  });

  test('rig de 9 ossos nos mesmos pivôs e simetria das asas', () => {
    for (const name of ['pombo', 'pombo-lod']) {
      const { gltf } = parseGlb(name);
      expect(gltf.skins.length, name).toBe(1);
      const bones = gltf.skins[0].joints.map(
        (i: number) => gltf.nodes[i].name);
      expect(bones, name).toEqual([
        'body', 'head', 'wingRInner', 'wingROuter', 'wingLInner',
        'wingLOuter', 'tail', 'legR', 'legL',
      ]);
      const head = gltf.nodes.find((n: any) => n.name === 'head');
      expect(head.translation, name).toEqual([0, 0.23, 0.46]);
      const tail = gltf.nodes.find((n: any) => n.name === 'tail');
      expect(tail.translation, name).toEqual([0, -0.52, -0.22]);
    }
    expect(PIGEON_CONFIG.asset).toBe('pombo');
    expect(PIGEON_CONFIG.pivots.wingROuter).toEqual([0.624, 0.427, 0.29]);
  });

  test('mesmo asset no jogo, bots, menu e debug; olhos assados na malha', () => {
    expect(PIGEON_CONFIG.asset).toBe('pombo');
    expect(PIGEON_CONFIG.kind).toBe('pombo-procedural');
    expect(PIGEON_CONFIG.bakedEyes).toBe(true);
    // Sem olhos.glb separado no pombo procedural; o debug usa o mesmo.
    expect(PIGEON_NEW_CONFIG.bakedEyes).toBe(false);
    const ave = DEBUG_MODELS.find(m => m.id === 'ave-pombo')!;
    expect(ave.assetId).toBe('pombo');
    expect(ave.sourceId).toBe('pombo');
    expect(ave.origin).toContain('procedural');
    const lod = DEBUG_MODELS.find(m => m.id === 'ave-pombo-lod')!;
    expect(lod.assetId).toBe('pombo-lod');
    expect(src('src/birds/generatedModel.ts'))
      .toContain('if (!cfg.bakedEyes) cfg.eyes.forEach((e, ei) => {');
    expect(src('src/assets/glbAssets.ts'))
      .toContain("'pombo', 'corvo', 'gaivota', 'pombo-lod', 'corvo-lod', 'gaivota-lod'");
    // main e parceiro usam a fábrica por espécie -> asset 'pombo'.
    expect(src('src/main.ts')).not.toContain('pombo-procedural');
    expect(src('src/gameplay/partner.ts'))
      .toContain("createBirdModel(speciesById('pombo'), { shadow: true })");
  });

  test('pipeline procedural: gerador por código, sem atlas/UV, e cópia versionada', () => {
    const pipe = src('tools/assets-pipeline/pombo_procedural.py');
    expect(pipe).toContain('class ColorGlbWriter');
    expect(pipe).toContain('class ColorPieces');
    expect(pipe).toContain("'COLOR_0': self.add_accessor");
    expect(pipe).toContain('def build_wing(');
    expect(pipe).toContain('def build_closed_eye(');
    expect(pipe).toContain('def build_tail(');
    expect(pipe).toContain('def build_head(');
    expect(pipe).toContain('def build_leg(');
    expect(pipe).not.toContain('from glblib');
    expect(pipe).not.toContain('Atlas(');
    expect(pipe).not.toContain('uvs.append');
    expect(src('tools/assets-pipeline/build_assets.py'))
      .toContain('pombo_procedural.export_glb(');
    expect(existsSync('referencias/pombo.glb.gz.b64')).toBe(true);
    expect(existsSync('referencias/pombo-lod.glb.gz.b64')).toBe(true);
    expect(existsSync('referencias/preview-pombo-procedural.png.b64')).toBe(true);
  });

  test('versão build 81 / v1.38.0', () => {
    expect(BUILD_NUMBER).toBe(81);
    expect(VERSION).toBe('1.38.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.38.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.38.0] - 2026-12-29');
    expect(changelog).toContain('| 81 | minor | v1.38.0 |');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.38.0...HEAD');
  });
});
