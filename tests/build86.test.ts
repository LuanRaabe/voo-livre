// Build 86: silhueta da asa primeiro (ordem do Luan) — asa
// longa, leque de primárias aberto com dedos na ponta, frente
// lisa, cauda em leque largo; definição da build 85 mantida.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { BUILD_NUMBER, VERSION } from '../src/core/version';
import { ASSET_METRICS } from '../src/assets/assetMetrics';

const src = (f: string) => readFileSync(f, 'utf8');

function parseGlb(name: string) {
  const buf = readFileSync(`assets/${name}.glb`);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
}

describe('silhueta da asa (build 86)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(86);
    expect(VERSION).toBe('1.41.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.41.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.41.0] - 2026-12-29');
    expect(changelog).toContain('Build 86 — silhueta da asa primeiro');
    expect(changelog).toContain('| 86 | minor | v1.41.0 |');
  });

  test('envergadura maior nos dois, definição mantida', () => {
    for (const name of ['pombo', 'parceiro'] as const) {
      const gltf = parseGlb(name);
      const prim = gltf.meshes[0].primitives[0];
      const pos = gltf.accessors[prim.attributes.POSITION];
      // Repouso em V: ponta da asa bem além do ~0,98 da build 85
      // (primárias longas em leque desenham a ponta).
      expect(pos.max[0], name).toBeGreaterThan(1.10);
      expect(pos.min[0], name).toBeLessThan(-1.10);
      expect(gltf.extras.build, name).toBe(86);
      const m = ASSET_METRICS[name];
      expect(m.tris, name).toBeGreaterThan(9000);
      expect(m.tris, name).toBeLessThanOrEqual(11000);
    }
    expect(ASSET_METRICS.parceiro.tris).toBe(ASSET_METRICS.pombo.tris);
    for (const name of ['pombo-lod', 'parceiro-lod'] as const) {
      expect(ASSET_METRICS[name].tris, name).toBeLessThanOrEqual(1200);
    }
  });

  test('gerador: contorno antes do detalhe', () => {
    const gen = src('tools/assets-pipeline/pombo_procedural.py');
    // Painel afinando pra ponta fina e enflechamento maior.
    expect(gen).toContain('(1.26, 0.08, 0.011)');
    expect(gen).toContain('sweep = 0.17 * (length / 1.26) ** 2');
    // Leque de primárias bem aberto, penas longas.
    expect(gen).toContain('angle = 6 + t_i * 52');
    expect(gen).toContain('0.40 + t_i * 0.26, 0.098, 0.016,');
    expect(gen).toContain('silhueta primeiro');
  });
});
