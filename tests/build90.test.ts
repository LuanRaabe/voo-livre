// Build 90: contorno de corpo/cabeça do pombo/parceiro
// (feedback do Luan na build 89: "o contorno não está correto,
// ainda falha o corpo e cabeça") — dorso em rampa rasa, peito
// vertical, barriga baixa, cabeça redonda e baixa fundida no
// pescoço grosso, bico curto pra baixo, olhos dentro da
// silhueta, cauda em cunha e dobra rente ao flanco. Provado
// em silhueta chapada lado/frente/cima antes/depois
// (tools/assets-pipeline/preview_silhueta_pombo.py).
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

describe('contorno corpo/cabeça (build 90)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(90);
    expect(VERSION).toBe('1.45.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.45.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.45.0] - 2026-12-29');
    expect(changelog).toContain('Build 90 — contorno de corpo e cabeça');
    expect(changelog).toContain('| 90 | minor | v1.45.0 |');
  });

  test('silhueta chapada antes/depois versionada', () => {
    expect(existsSync('tools/assets-pipeline/preview_silhueta_pombo.py'))
      .toBe(true);
    expect(existsSync('referencias/preview-silhueta-pombo-build90.png.b64'))
      .toBe(true);
  });

  test('proporções novas: comprido, baixo, cabeça dentro do corpo', () => {
    for (const name of ['pombo', 'parceiro'] as const) {
      const gltf = parseGlb(name);
      const prim = gltf.meshes[0].primitives[0];
      const pos = gltf.accessors[prim.attributes.POSITION];
      // Comprimento bico->cauda ~1,90 no repouso (antes
      // ~1,85) e cauda além de -1,0 em z: corpo deitado em
      // rampa com cauda longa, não empinado. Altura pousado
      // 1,37 x comprimento 2,00 na silhueta chapada.
      expect(pos.max[2] - pos.min[2], name).toBeGreaterThan(1.85);
      expect(pos.min[2], name).toBeLessThan(-1.0);
      expect(gltf.extras.build, name).toBe(90);
      const m = ASSET_METRICS[name];
      expect(m.tris, name).toBeGreaterThan(9000);
      expect(m.tris, name).toBeLessThanOrEqual(11000);
    }
    expect(ASSET_METRICS.parceiro.tris).toBe(ASSET_METRICS.pombo.tris);
    for (const name of ['pombo-lod', 'parceiro-lod'] as const) {
      expect(ASSET_METRICS[name].tris, name).toBeLessThanOrEqual(1200);
    }
  });

  test('gerador: rampa rasa, cabeça redonda, olhos recuados', () => {
    const gen = src('tools/assets-pipeline/pombo_procedural.py');
    // Linha central rasa + ventre fundo (barriga baixa).
    expect(gen).toContain('((-0.38, -0.54), 0.07, 0.10)');
    expect(gen).toContain('ventral=1.26, dorsal=0.90');
    // Cabeça redonda e baixa, bico curto pra baixo.
    expect(gen).toContain('center = np.array([0, 0.38, 0.58])');
    expect(gen).toContain('beak((0, 0.36, 0.71), (0, 0.285, 0.865), 0.058');
    // Olhos recuados pra dentro da silhueta.
    expect(gen).toContain('eye_center = np.array([side * 0.145, 0.46, 0.635])');
  });

  test('dobra rente ao flanco, genérica intacta', () => {
    const model = src('src/birds/generatedModel.ts');
    expect(model).toContain('cfg.foldInnerU ?? [0.12, -0.50, -0.85]');
    const pigeon = src('src/birds/pigeonModel.ts');
    expect(pigeon).toContain('foldInnerU: [0.06, -0.62, -0.78]');
    expect(pigeon).toContain('foldOuterU: [0.0, -0.42, -0.91]');
  });
});
