// Build 76 corrigiu o pombo GLB do Hunyuan (pena solta, asa
// em leque). Build 92 aposentou esse modelo: o pombo do jogo
// é o procedural do Procedural e o GLB saiu do bundle — o
// original saiu com referencias/; o pipeline fica como
// histórico em tools/assets-pipeline/.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { ASSET_METRICS } from '../src/assets/assetMetrics';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

describe('pombo GLB aposentado (build 92)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(110);
    expect(VERSION).toBe('1.51.1');
  });

  test('GLB fora do bundle; pipeline preservado, sem referencias/', () => {
    for (const name of ['pombo', 'pombo-lod']) {
      expect(existsSync(`assets/${name}.glb`), name).toBe(false);
      expect(ASSET_METRICS[name], name).toBeUndefined();
    }
    expect(existsSync('referencias')).toBe(false);
    const organic = readFileSync(
      'tools/assets-pipeline/organic.py', 'utf8');
    expect(organic).toContain('def symmetrize_pigeon');
    expect(organic).toContain('def fix_pigeon_geometry');
  });
});
