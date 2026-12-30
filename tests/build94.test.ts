// Build 94 (v1.44.3): Gato dos Telhados do Gemini.
// Pedido do Luan: "Agora o gato" (HTML anexo). Modelo e as 9
// animações são os dele; na História ele substitui o
// dragãozinho placeholder do gato, dormindo na cumeeira do
// galpão do industrial (um olho abrindo no sleep).
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { CAT_ANIMATIONS, CAT_SCALE } from '../src/gameplay/catGeminiModel';
import { GATO } from '../src/gameplay/storyAssets';
import { DEBUG_MODELS } from '../src/debug/catalog';

const src = (f: string) => readFileSync(f, 'utf8');

describe('gato dos telhados do Gemini (build 94)', () => {
  test('HTML dele é a fonte, preservado em referencias/', () => {
    expect(existsSync('referencias/gato-gemini-original.html')).toBe(true);
    const html = src('referencias/gato-gemini-original.html');
    expect(html).toContain('createGato');
    expect(html).toContain(
      "['sleep', 'idle', 'walk', 'run', 'jump', 'stretch', 'look', 'roar', 'startle']");
  });

  test('as 9 animações e os tempos são os dele, sem adaptação', () => {
    expect([...CAT_ANIMATIONS]).toEqual(
      ['sleep', 'idle', 'walk', 'run', 'jump', 'stretch', 'look', 'roar', 'startle']);
    const model = src('src/gameplay/catGeminiModel.ts');
    // Sleep: loaf, Zzz e um olho abrindo (peek 4,4–5,3 de 6,2 s).
    expect(model).toContain('const peek = t % 6.2;');
    expect(model).toContain('eR = (peek > 4.4 && peek < 5.3) ? 0.95 : 0.08;');
    // Frequências dele: walk 4,4, run 11,4, stretch 1,35.
    expect(model).toContain('const p = sT * 4.4;');
    expect(model).toContain('const p = sT * 11.4;');
    expect(model).toContain('Math.sin(sT * 1.35)');
    // Solver FK das patas e cauda de 4 segmentos dele.
    expect(model).toContain('function solveGroundY');
    expect(model).toContain('tailSpecs');
    expect(CAT_SCALE).toBe(0.65);
  });

  test('na História dorme na cumeeira do galpão do industrial', () => {
    // Galpão do POI "Galpões do gato": centro 1118,-2002, h 8,8.
    expect(GATO.centerX).toBe(1118);
    expect(GATO.z).toBe(-2002);
    expect(GATO.roofY).toBeCloseTo(8.98, 6);
    const assets = src('src/gameplay/storyAssets.ts');
    expect(assets).toContain("createCatGemini({ initialAnimation: 'sleep' })");
    expect(assets).toContain("this.gato.setAnimation('startle')");
    expect(assets).toContain("this.gato.setAnimation('stretch')");
    expect(assets).toContain("this.gato.setAnimation('look')");
    // Dragão placeholder não é o gato: nada de dragão na História.
    expect(assets.toLowerCase()).not.toContain('dragao');
    expect(assets.toLowerCase()).not.toContain('dragon');
  });

  test('debug tem o gato no grupo História com as 9 animações', () => {
    const gato = DEBUG_MODELS.find(m => m.id === 'gato')!;
    expect(gato).toBeDefined();
    expect(gato.group).toBe('História');
    expect(gato.kind).toBe('cat');
    expect(gato.animations.map(a => a.id)).toEqual([...CAT_ANIMATIONS]);
    const viewer = src('src/debug/modelViewer.ts');
    expect(viewer).toContain('createCatGemini');
    expect(viewer).toContain('this.cat.setAnimation(id as CatAnim)');
  });

  test('versão build 94', () => {
    expect(src('src/core/version.ts')).toContain("VERSION = '1.44.3'");
    expect(src('src/core/version.ts')).toContain('BUILD_NUMBER = 94');
    expect(JSON.parse(src('package.json')).version).toBe('1.44.3');
  });
});
