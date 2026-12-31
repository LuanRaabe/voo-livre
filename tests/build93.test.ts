// Build 93 (v1.44.2): dragãozinho do HTML novo do Gemini.
// Pedido do Luan: "Agora o dragãozinho" (arquivo novo anexo).
// A asa já vem com as 3 juntas dele; nossa adaptação sai.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import {
  DRAGON_WING_SEGMENTS, DRAGON_SPAN_UNITS,
} from '../src/birds/dragonGeminiModel';
import { birdModelKindForSpecies } from '../src/birds/birdModel';

const src = (f: string) => readFileSync(f, 'utf8');

describe('dragãozinho do Gemini com asa de 3 juntas (build 93)', () => {
  test('asa de 3 juntas no fonte, sem referencias/', () => {
    const model = src('src/birds/dragonGeminiModel.ts');
    expect(model).toContain('0.36');
    expect(model).toContain('0.52');
    expect(existsSync('referencias')).toBe(false);
  });

  test('segmentos e dobra em Z são os dele, sem adaptação', () => {
    expect(DRAGON_WING_SEGMENTS).toEqual([0.36, 0.52, 1.12]);
    // Envergadura total igual à de antes: escala não muda.
    expect(DRAGON_SPAN_UNITS).toBeCloseTo(4.32, 6);
    const model = src('src/birds/dragonGeminiModel.ts');
    // Ângulos da dobra sanfona do applyDragonWing dele.
    expect(model).toContain('lerp(1.28, stroke.shoulderSweep, o)');
    expect(model).toContain('lerp(-2.18, stroke.elbowFlex * 0.45, o)');
    expect(model).toContain('lerp(2.52, 0, o)');
    expect(model).toContain('lerp(-0.20, stroke.shoulderTwist, o)');
    // Adaptação antiga (parte azul dividida) fora.
    expect(model).not.toContain('1.37');
    expect(model).not.toContain('lerp(0, stroke.wristSweep, o)');
    expect(model).not.toContain('stroke.wristFlap * 0.25');
  });

  test('só animações dele; bots no modelo principal', () => {
    expect(birdModelKindForSpecies('dragao')).toBe('dragao-gemini');
    const bots = src('src/birds/bots.ts');
    expect(bots).toContain('createBirdModel(sp');
    expect(bots).not.toContain('lod');
  });

  test('versão build 93', () => {
    expect(src('src/core/version.ts')).toContain("VERSION = '1.45.5'");
    expect(src('src/core/version.ts')).toContain('BUILD_NUMBER = 100');
    expect(JSON.parse(src('package.json')).version).toBe('1.45.5');
  });
});
