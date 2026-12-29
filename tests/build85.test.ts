// Build 85: definição dos polígonos do pombo e do parceiro no
// nível da ilustração de asas abertas por cima — malha densa,
// faceta plana com mosaico de tom, penas com quilha em leque,
// cauda de 11 penas, barras em arco, iridescência em manchas.
// LOD mantido pros bots/distância.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { BUILD_NUMBER, VERSION } from '../src/core/version';
import { ASSET_METRICS } from '../src/assets/assetMetrics';

const src = (f: string) => readFileSync(f, 'utf8');

function parseGlb(name: string) {
  const buf = readFileSync(`assets/${name}.glb`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  return { buf, gltf };
}

describe('definição da ilustração (build 85)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(90);
    expect(VERSION).toBe('1.45.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.45.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.41.0] - 2026-12-29');
    expect(changelog).toContain('Build 85 — definição dos polígonos');
    expect(changelog).toContain('| 85 | minor | v1.40.0 |');
  });

  test('malha densa nos dois, LOD mantido', () => {
    for (const name of ['pombo', 'parceiro'] as const) {
      const m = ASSET_METRICS[name];
      // ~3x os 3.362 tri da build 84, dentro do orçamento novo.
      expect(m.tris, name).toBeGreaterThan(9000);
      expect(m.tris, name).toBeLessThanOrEqual(11000);
      expect(m.budget, name).toBe(11000);
      const { gltf } = parseGlb(name);
      const prim = gltf.meshes[0].primitives[0];
      expect(gltf.accessors[prim.indices].count / 3, name).toBe(m.tris);
      // Normal int8 quantizada segura o tamanho da malha densa.
      const nor = gltf.accessors[prim.attributes.NORMAL];
      expect(nor.componentType, name).toBe(5120);
      expect(nor.normalized, name).toBe(true);
      expect(gltf.extensionsUsed, name).toContain('KHR_mesh_quantization');
      expect(gltf.extras.build, name).toBe(90); // build 90 regerou
    }
    // Mesma malha, outra paleta; LOD como estava (~1,2k tri).
    expect(ASSET_METRICS.parceiro.tris).toBe(ASSET_METRICS.pombo.tris);
    for (const name of ['pombo-lod', 'parceiro-lod'] as const) {
      expect(ASSET_METRICS[name].tris, name).toBeLessThanOrEqual(1200);
      expect(ASSET_METRICS[name].tris, name)
        .toBeLessThan(ASSET_METRICS.pombo.tris / 4);
    }
  });

  test('gerador: faceta, quilha, leque e asa na convenção do rig', () => {
    const gen = src('tools/assets-pipeline/pombo_procedural.py');
    expect(gen).toContain('facet_jitter=0.10');
    expect(gen).toContain('crease_deg=10');
    expect(gen).toContain('n_prim = 3 if lod else 10');
    expect(gen).toContain('n_sec = 2 if lod else 7');
    expect(gen).toContain('n_feathers = 5 if lod else 11');
    expect(gen).toContain('chord_dir = _n([-side * 0.55, 0.83, 0.05])');
    expect(gen).toContain('quilha central');
    // Folha de prova com a vista por cima dos dois.
    const preview = src('tools/assets-pipeline/preview_pombo_procedural.py');
    expect(preview).toContain('def render_dorsal(');
    expect(preview).toContain('planeio por cima');
  });
});
