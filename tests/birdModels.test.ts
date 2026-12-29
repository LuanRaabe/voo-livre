// Aves (build 30): GLBs decimados dos originais aprovados com
// skin de 9 ossos e animação por código preservada. Aqui a lógica
// pura: configs coerentes com as espécies, pivôs/olhos assados
// simétricos e finitos, piscar/settle das builds anteriores.
import { describe, expect, test } from 'bun:test';
import { speciesById, SPECIES } from '../src/birds/species';
import { blinkAmount, touchdownSettle } from '../src/birds/animation';
import { birdModelKindForSpecies } from '../src/birds/birdModel';
import { PIGEON_CONFIG } from '../src/birds/pigeonModel';
import { CROW_CONFIG, GULL_CONFIG, SKIN_BONES }
  from '../src/birds/generatedModel';
import { ASSET_METRICS } from '../src/assets/assetMetrics';

const CONFIGS = { pombo: PIGEON_CONFIG, corvo: CROW_CONFIG, gaivota: GULL_CONFIG };

describe('aves GLB (build 30)', () => {
  test('cada ave usa o modelo gerado e o asset certo', () => {
    for (const sp of SPECIES.filter(s => s.kind === 'ave')) {
      expect(birdModelKindForSpecies(sp.id), sp.id).not.toBe('');
      const cfg = CONFIGS[sp.id as keyof typeof CONFIGS];
      expect(cfg, sp.id).toBeDefined();
      expect(cfg.asset, sp.id).toBe(sp.id);
      // Build 85: pombo denso no nível da ilustração (orçamento
      // 11.000); corvo/gaivota seguem no teto antigo.
      expect(ASSET_METRICS[sp.id].tris, sp.id)
        .toBeLessThanOrEqual(sp.id === 'pombo' ? 11000 : 3500);
      expect(ASSET_METRICS[sp.id + '-lod'].tris, sp.id)
        .toBeLessThan(ASSET_METRICS[sp.id].tris / 2);
    }
    expect(SKIN_BONES.length).toBe(9);
    // Build 56: criaturas jogáveis roteiam pro adaptador.
    expect(birdModelKindForSpecies('galinha')).toBe('galinha-hunyuan');
    expect(birdModelKindForSpecies('dragao')).toBe('dragao-hunyuan');
  });

  test('pivôs e olhos assados: finitos e simétricos', () => {
    for (const [id, cfg] of Object.entries(CONFIGS)) {
      for (const [part, pivot] of Object.entries(cfg.pivots))
        for (const v of pivot as number[])
          expect(Number.isFinite(v), `${id}/${part}`).toBe(true);
      expect(cfg.eyePlacements.length, id).toBe(2);
      const [a, b] = cfg.eyePlacements;
      // Olhos em lados opostos do eixo da cabeça (x local do osso).
      expect(Math.abs(a[0] - b[0]), id).toBeGreaterThan(0.1);
      for (const eye of cfg.eyePlacements)
        for (const v of eye) expect(Number.isFinite(v), id).toBe(true);
    }
  });

  test('piscar e settle do pouso seguem finitos e limitados', () => {
    for (let i = 0; i <= 100; i++) {
      const t = i / 10;
      const blink = blinkAmount(t, 1);
      expect(blink).toBeGreaterThanOrEqual(0);
      expect(blink).toBeLessThanOrEqual(1);
      const settle = touchdownSettle(0.3, 0.6, 8, t / 10);
      expect(Number.isFinite(settle.squash)).toBe(true);
      expect(Number.isFinite(settle.legStep)).toBe(true);
    }
    expect(speciesById('gaivota').waterLanding).toBe(true);
  });
});
