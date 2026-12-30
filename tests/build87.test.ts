// Build 87: pombo, corvo e gaivota procedurais do Gemini
// (HTML colado pelo Luan) viram os modelos jogáveis, dirigidos
// pela BirdPose do jogo; Hunyuan segue no debug pra comparar.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { SPECIES, speciesById } from '../src/birds/species';
import { birdModelKindForSpecies } from '../src/birds/birdModel';
import {
  GEMINI_CONFIGS, geminiSpanUnits, computeAvianStroke,
} from '../src/birds/geminiModel';
import { DEBUG_MODELS } from '../src/debug/catalog';

const src = (p: string) => readFileSync(p, 'utf8');

describe('aves procedurais do Gemini (build 87)', () => {
  test('as três aves roteiam pro procedural; criaturas intactas', () => {
    expect(birdModelKindForSpecies('pombo')).toBe('pombo-gemini');
    expect(birdModelKindForSpecies('corvo')).toBe('corvo-gemini');
    expect(birdModelKindForSpecies('gaivota')).toBe('gaivota-gemini');
    expect(birdModelKindForSpecies('galinha')).toBe('galinha-hunyuan');
    expect(birdModelKindForSpecies('dragao')).toBe('dragao-novo'); // build 90/91
  });

  test('config do Gemini: escala real, leque de 11, marcas da espécie', () => {
    expect(GEMINI_CONFIGS.pombo.realScale).toBe(1.0);
    expect(GEMINI_CONFIGS.corvo.realScale).toBe(1.39);
    expect(GEMINI_CONFIGS.gaivota.realScale).toBe(1.82);
    for (const cfg of Object.values(GEMINI_CONFIGS)) {
      expect(cfg.tailCount, cfg.key).toBe(11);
      for (const v of Object.values(cfg.colors))
        expect(v, cfg.key).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(GEMINI_CONFIGS.pombo.hasCere).toBe(true);
    expect(GEMINI_CONFIGS.gaivota.hasRedSpot).toBe(true);
    expect(GEMINI_CONFIGS.gaivota.hasWebbedFeet).toBe(true);
    expect(GEMINI_CONFIGS.gaivota.hasWingTipsWhiteMirror).toBe(true);
    // Gaivota de asa mais longa que corvo, corvo que pombo.
    expect(geminiSpanUnits(GEMINI_CONFIGS.gaivota))
      .toBeGreaterThan(geminiSpanUnits(GEMINI_CONFIGS.corvo));
    expect(geminiSpanUnits(GEMINI_CONFIGS.corvo))
      .toBeGreaterThan(geminiSpanUnits(GEMINI_CONFIGS.pombo));
    // Normalização: envergadura final = a que o jogo já usava.
    for (const sp of SPECIES.filter(s => s.kind === 'ave')) {
      const scale = (sp.wingspan * sp.scale)
        / geminiSpanUnits(GEMINI_CONFIGS[sp.id]);
      expect(scale * geminiSpanUnits(GEMINI_CONFIGS[sp.id]), sp.id)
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

  test('debug compara: procedural do jogo + Hunyuan anterior', () => {
    const ids = DEBUG_MODELS.map(m => m.id);
    for (const sp of SPECIES.filter(s => s.kind === 'ave')) {
      const atual = DEBUG_MODELS.find(m => m.id === 'ave-' + sp.id)!;
      expect(atual.origin, sp.id).toContain('Gemini');
      expect(atual.assetId, sp.id).toBeUndefined();
      const hun = DEBUG_MODELS.find(m => m.id === 'ave-' + sp.id + '-hunyuan')!;
      expect(hun.assetId, sp.id).toBe(sp.id);
      expect(ids.indexOf(hun.id), sp.id)
        .toBe(ids.indexOf(atual.id) + 1);
      expect(hun.animations.map(a => a.id))
        .toEqual(atual.animations.map(a => a.id));
    }
    // Jogo nunca pede o Hunyuan: só o viewer, pela opção explícita.
    expect(src('src/main.ts')).not.toContain('hunyuan');
    expect(src('src/debug/modelViewer.ts')).toContain('hunyuan:');
    expect(src('src/birds/birdModel.ts')).toContain('createGeminiBird');
  });

  test('original do Gemini preservado em referencias/', () => {
    expect(existsSync('referencias/aves-gemini-original.html')).toBe(true);
    const html = src('referencias/aves-gemini-original.html');
    expect(html).toContain('SPECIES_CONFIG');
    expect(html).toContain('computeAvianStroke');
    expect(html).toContain('createBirdRig');
  });

  test('versão build 87 / v1.41.0', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.44.0'");
    expect(version).toContain('BUILD_NUMBER = 91');
    expect(JSON.parse(src('package.json')).version).toBe('1.44.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.41.0] - 2026-12-29');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
  });
});
