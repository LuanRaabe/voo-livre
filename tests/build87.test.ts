// Build 87: folha de poses do pombo de referência (pousado
// frente/lado, voo batendo, planeio por cima, asa dobrada,
// ciscando, dormindo) e corpo/asas corrigidos guiado por ela —
// corpo longo em gota, cabeça pequena, colar iridescente,
// asa-remo de corda larga, cauda em leque de verdade (giro das
// penas era invertido) e dobra rente ao flanco própria.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { BUILD_NUMBER, VERSION } from '../src/core/version';
import { ASSET_METRICS } from '../src/assets/assetMetrics';

const src = (f: string) => readFileSync(f, 'utf8');

function parseGlb(name: string) {
  const buf = readFileSync(`assets/${name}.glb`);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
}

describe('poses de referência, corpo e asas (build 87)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(90);
    expect(VERSION).toBe('1.45.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.45.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.42.0] - 2026-12-29');
    expect(changelog).toContain('Build 87 — poses de referência');
    expect(changelog).toContain('| 87 | minor | v1.42.0 |');
  });

  test('folha de poses de referência versionada', () => {
    expect(existsSync('referencias/pombo-referencia-poses.png.b64'))
      .toBe(true);
    const gen = src('tools/assets-pipeline/pombo_procedural.py');
    expect(gen).toContain('pombo-referencia-poses');
    expect(gen).toContain('asa-remo');
  });

  test('corpo longo e estreito, asa-remo, definição mantida', () => {
    for (const name of ['pombo', 'parceiro'] as const) {
      const gltf = parseGlb(name);
      const prim = gltf.meshes[0].primitives[0];
      const pos = gltf.accessors[prim.attributes.POSITION];
      // Corpo esticado pra trás (cauda/base além de -0,85 em z)
      // e asa mais curta que a build 86 (ponta do V ~0,86).
      expect(pos.min[2], name).toBeLessThan(-0.85);
      expect(pos.max[0], name).toBeLessThan(0.95);
      expect(pos.max[0], name).toBeGreaterThan(0.80);
      expect(gltf.extras.build, name).toBe(90); // build 90 regerou
      const m = ASSET_METRICS[name];
      expect(m.tris, name).toBeGreaterThan(9000);
      expect(m.tris, name).toBeLessThanOrEqual(11000);
    }
    expect(ASSET_METRICS.parceiro.tris).toBe(ASSET_METRICS.pombo.tris);
    for (const name of ['pombo-lod', 'parceiro-lod'] as const) {
      expect(ASSET_METRICS[name].tris, name).toBeLessThanOrEqual(1200);
    }
  });

  test('gerador: proporções das poses e cauda sem cruzar', () => {
    const gen = src('tools/assets-pipeline/pombo_procedural.py');
    // Corpo em gota: peito fundo, dorso em rampa.
    expect(gen).toContain('ventral=1.26, dorsal=0.90'); // build 90: barriga baixa
    // Asa-remo: corda larga mantida até perto da ponta.
    expect(gen).toContain('(0.0, 0.82, 0.055)');
    expect(gen).toContain('(0.65, 0.57, 0.034)');
    // Cauda: giro com sinal certo (penas abrem, não cruzam).
    expect(gen).toContain('direction = _rot(DORSAL, -i * step)(tail_dir)');
  });

  test('dobra própria do pombo no rig, genérica intacta', () => {
    const model = src('src/birds/generatedModel.ts');
    expect(model).toContain('cfg.foldInnerU ?? [0.12, -0.50, -0.85]');
    const pigeon = src('src/birds/pigeonModel.ts');
    expect(pigeon).toContain('foldInnerU: [0.06, -0.62, -0.78]'); // build 90
    expect(pigeon).toContain('foldOuterN: [0.92, 0.0, -0.39]'); // build 90
  });
});
