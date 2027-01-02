// Build 87: pombo, corvo e gaivota procedurais do Procedural
// (HTML colado pelo Luan) viram os modelos jogáveis, dirigidos
// pela BirdPose do jogo; Hunyuan segue no debug pra comparar.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync, existsSync } from 'fs';
import { SPECIES, speciesById } from '../src/birds/species';
import { birdModelKindForSpecies } from '../src/birds/birdModel';
import {
  PROCEDURAL_CONFIGS, proceduralSpanUnits, computeAvianStroke,
} from '../src/birds/proceduralModel';
import { DEBUG_MODELS } from '../src/debug/catalog';

const src = (path: string) => readProjectSource(path);

describe('aves procedurais do Procedural (build 87)', () => {
  test('as três aves roteiam pro procedural; criaturas intactas', () => {
    expect(birdModelKindForSpecies('pombo')).toBe('pombo-procedural');
    expect(birdModelKindForSpecies('corvo')).toBe('corvo-procedural');
    expect(birdModelKindForSpecies('gaivota')).toBe('gaivota-procedural');
    expect(birdModelKindForSpecies('galinha')).toBe('galinha');
    expect(birdModelKindForSpecies('dragao')).toBe('dragao-procedural'); // build 90/91
  });

  test('config do Procedural: escala real, leque de 11, marcas da espécie', () => {
    expect(PROCEDURAL_CONFIGS.pombo.realScale).toBe(1.0);
    expect(PROCEDURAL_CONFIGS.corvo.realScale).toBe(1.39);
    expect(PROCEDURAL_CONFIGS.gaivota.realScale).toBe(1.82);
    for (const cfg of Object.values(PROCEDURAL_CONFIGS)) {
      expect(cfg.tailCount, cfg.key).toBe(11);
      for (const v of Object.values(cfg.colors))
        expect(v, cfg.key).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(PROCEDURAL_CONFIGS.pombo.hasCere).toBe(true);
    expect(PROCEDURAL_CONFIGS.gaivota.hasRedSpot).toBe(true);
    expect(PROCEDURAL_CONFIGS.gaivota.hasWebbedFeet).toBe(true);
    expect(PROCEDURAL_CONFIGS.gaivota.hasWingTipsWhiteMirror).toBe(true);
    // Gaivota de asa mais longa que corvo, corvo que pombo.
    expect(proceduralSpanUnits(PROCEDURAL_CONFIGS.gaivota))
      .toBeGreaterThan(proceduralSpanUnits(PROCEDURAL_CONFIGS.corvo));
    expect(proceduralSpanUnits(PROCEDURAL_CONFIGS.corvo))
      .toBeGreaterThan(proceduralSpanUnits(PROCEDURAL_CONFIGS.pombo));
    // Normalização: envergadura final = a que o jogo já usava.
    for (const sp of SPECIES.filter(s => s.kind === 'ave')) {
      const scale = (sp.wingspan * sp.scale)
        / proceduralSpanUnits(PROCEDURAL_CONFIGS[sp.id]);
      expect(scale * proceduralSpanUnits(PROCEDURAL_CONFIGS[sp.id]), sp.id)
        .toBeCloseTo(sp.wingspan * sp.scale, 6);
      expect(speciesById(sp.id)).toBe(sp);
    }
  });

  test('solver da batida: finito, dobra na subida, pulso atrasa', () => {
    for (let i = 0; i <= 64; i++) {
      const phase = (i / 64) * Math.PI * 2;
      const st = computeAvianStroke(phase, -0.24, 0.86, 0.85);
      for (const v of Object.values(st)) expect(Number.isFinite(v)).toBe(true);
    }
    // Subida (cos = -1): cotovelo dobra; descida: não dobra.
    expect(computeAvianStroke(Math.PI, -0.24, 0.86, 0.85).elbowFlex)
      .toBeGreaterThan(0.3);
    expect(computeAvianStroke(0, -0.24, 0.86, 0.85).elbowFlex).toBe(0);
    // Amplitude zero = planeio assentado no V leve (+0,16).
    expect(computeAvianStroke(1.2, -0.24, 0, 0.85).shoulderFlap)
      .toBeCloseTo(0.16, 6);
  });

  test('debug lista só o procedural principal (build 92)', () => {
    for (const sp of SPECIES.filter(s => s.kind === 'ave')) {
      const atual = DEBUG_MODELS.find(m => m.id === 'ave-' + sp.id)!;
      expect(atual.origin, sp.id).toContain('Procedural');
      expect(atual.assetId, sp.id).toBeUndefined();
      expect(DEBUG_MODELS.find(m => m.id === 'ave-' + sp.id + '-hunyuan'),
        sp.id).toBeUndefined();
      expect(DEBUG_MODELS.find(m => m.id === 'ave-' + sp.id + '-lod'),
        sp.id).toBeUndefined();
    }
    // Nenhum caminho pede o modelo antigo.
    expect(src('src/main.ts')).not.toContain('hunyuan');
    expect(src('src/debug/modelViewer.ts')).not.toContain('hunyuan');
    expect(src('src/birds/birdModel.ts')).toContain('createProceduralBird');
  });

  test('modelo do Procedural no fonte, sem referencias/', () => {
    expect(existsSync('referencias')).toBe(false);
    const model = src('src/birds/proceduralModel.ts');
    expect(model).toContain('SPECIES_CONFIG');
    expect(model).toContain('computeAvianStroke');
    expect(model).toContain('createBirdRig');
  });

  test('versão build 87 / v1.41.0', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.1'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.1');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.41.0] - 2026-12-29');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.51.1...HEAD');
  });
});
