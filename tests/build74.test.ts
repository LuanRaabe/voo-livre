// Build 72/74 trouxe o pombo construído por peças só pro
// debug, pra comparar com o pombo do Hunyuan. Build 92
// aposentou os dois: o pombo do jogo é o procedural do Procedural
// (build 87/91) e o construído saiu do catálogo, do preload e
// do bundle. O original saiu com referencias/; o pipeline que
// o gerou continua no repo como histórico.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync, existsSync } from 'fs';
import { ASSET_METRICS, ASSET_NAMES } from '../src/assets/glbAssets';
import { DEBUG_MODELS } from '../src/debug/catalog';

const src = (path: string) => readProjectSource(path);

describe('pombo construído aposentado (build 92)', () => {
  test('fora do catálogo, do preload, das métricas e do disco', () => {
    expect(DEBUG_MODELS.find(d => d.id === 'ave-pombo-novo'))
      .toBeUndefined();
    expect(ASSET_NAMES as readonly string[]).not.toContain('pombo-novo');
    expect(ASSET_METRICS['pombo-novo']).toBeUndefined();
    expect(existsSync('assets/pombo-novo.glb')).toBe(false);
    expect(existsSync('src/birds/pigeonModel.ts')).toBe(false);
    expect(existsSync('src/birds/generatedModel.ts')).toBe(false);
  });

  test('pipeline histórico segue, sem referencias/', () => {
    expect(existsSync('referencias')).toBe(false);
    expect(src('tools/assets-pipeline/pombo.py'))
      .toContain('def build_pombo_novo():');
  });

  test('nenhum caminho do jogo/debug pede o modelo antigo', () => {
    for (const f of ['src/main.ts', 'src/debug/modelViewer.ts',
                     'src/debug/catalog.ts', 'src/birds/birdModel.ts',
                     'src/birds/bots.ts']) {
      expect(src(f), f).not.toContain('pombo-novo');
      expect(src(f), f).not.toContain('pomboNovo');
      expect(src(f), f).not.toContain('hunyuan');
    }
  });
});
