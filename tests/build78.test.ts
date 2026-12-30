// Build 76 corrigiu o pombo GLB do Hunyuan (pena solta, asa
// em leque). Build 92 aposentou esse modelo: o pombo do jogo
// é o procedural do Gemini e o GLB saiu do bundle — o
// original e o pipeline ficam como histórico em referencias/
// e tools/assets-pipeline/.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { ASSET_METRICS } from '../src/assets/assetMetrics';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

describe('pombo GLB aposentado (build 92)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(94);
    expect(VERSION).toBe('1.44.3');
  });

  test('GLB fora do bundle; original e pipeline preservados', () => {
    for (const name of ['pombo', 'pombo-lod']) {
      expect(existsSync(`assets/${name}.glb`), name).toBe(false);
      expect(ASSET_METRICS[name], name).toBeUndefined();
    }
    expect(existsSync('referencias/pombo-hunyuan.glb.b64')).toBe(true);
    const organic = readFileSync(
      'tools/assets-pipeline/organic.py', 'utf8');
    expect(organic).toContain('def symmetrize_pigeon');
    expect(organic).toContain('def fix_pigeon_geometry');
  });
});
