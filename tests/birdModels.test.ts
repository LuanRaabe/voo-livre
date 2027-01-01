// Modelos dos personagens (build 92): só os principais —
// pombo/corvo/gaivota e dragão procedurais do Procedural, galinha
// pelo adaptador de criaturas. Os GLBs do Hunyuan das aves/
// dragão, o pombo construído e os LODs de personagem saíram
// do jogo, do debug e do bundle (originais em referencias/).
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'fs';
import { speciesById, SPECIES } from '../src/birds/species';
import { blinkAmount, touchdownSettle } from '../src/birds/animation';
import { birdModelKindForSpecies } from '../src/birds/birdModel';
import { ASSET_NAMES } from '../src/assets/glbAssets';
import { ASSET_METRICS } from '../src/assets/assetMetrics';

describe('modelos principais (build 92)', () => {
  test('cada espécie roteia pro modelo principal', () => {
    expect(birdModelKindForSpecies('pombo')).toBe('pombo-procedural');
    expect(birdModelKindForSpecies('corvo')).toBe('corvo-procedural');
    expect(birdModelKindForSpecies('gaivota')).toBe('gaivota-procedural');
    expect(birdModelKindForSpecies('galinha')).toBe('galinha');
    expect(birdModelKindForSpecies('dragao')).toBe('dragao-procedural');
    for (const sp of SPECIES)
      expect(birdModelKindForSpecies(sp.id), sp.id).not.toBe('');
  });

  test('assets aposentados fora do preload e das métricas', () => {
    for (const name of ['pombo', 'corvo', 'gaivota', 'pombo-lod',
                        'corvo-lod', 'gaivota-lod', 'dragao',
                        'dragao-lod', 'galinha-lod', 'pombo-novo']) {
      expect(ASSET_NAMES as readonly string[], name).not.toContain(name);
      expect(ASSET_METRICS[name], name).toBeUndefined();
      expect(existsSync(`assets/${name}.glb`), name).toBe(false);
    }
    // Zip 47: galinha procedural também saiu do preload; zip 51
    // tornou os olhos procedurais também (zero GLBs).
    expect(ASSET_NAMES as readonly string[]).not.toContain('galinha');
    expect(existsSync('assets/galinha.glb')).toBe(false);
    expect(ASSET_NAMES as readonly string[]).not.toContain('olhos');
    expect(existsSync('assets/olhos.glb')).toBe(false);
    const cm = readFileSync('src/birds/creatureModel.ts', 'utf8');
    expect(cm).toContain('new THREE.SphereGeometry(1, 10, 8)');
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
