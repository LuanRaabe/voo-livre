// Build 68: assets da história — correio dos pombos (Hunyuan
// limpo + textura assada, pousável), carta/envelope, Dona Cida e
// neto nomeados e balão de fala.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { STORY_POINTS, STORY_SPEECH } from '../src/gameplay/story';
import { CORREIO, correioBoxes } from '../src/gameplay/storyAssets';
import { ASSET_NAMES, ASSET_METRICS } from '../src/assets/glbAssets';
import { DEBUG_MODELS } from '../src/debug/catalog';

const src = (f: string) => readFileSync(f, 'utf8');

describe('assets da história (build 68)', () => {
  test('correio e carta são GLBs do preload, dentro do orçamento', () => {
    expect(ASSET_NAMES).toContain('correio');
    expect(ASSET_NAMES).toContain('carta');
    expect(ASSET_METRICS.correio.tris).toBeLessThanOrEqual(4500);
    expect(ASSET_METRICS.correio.beforeTris).toBe(10000);
    expect(ASSET_METRICS.carta.tris).toBeLessThanOrEqual(1300);
    expect(existsSync('assets/correio.glb')).toBe(true);
    expect(existsSync('assets/carta.glb')).toBe(true);
    // Clone limpo restaura os dois de referencias/.
    expect(existsSync('referencias/correio.glb.gz.b64')).toBe(true);
    expect(existsSync('referencias/carta.glb.gz.b64')).toBe(true);
    expect(existsSync('referencias/correio-hunyuan.glb.gz.b64')).toBe(true);
  });

  test('referências dos próximos GLBs prontas (carta, Cida, neto)', () => {
    expect(existsSync('referencias/carta-referencia.png.b64')).toBe(true);
    expect(existsSync('referencias/dona-cida-referencia.png.b64')).toBe(true);
    expect(existsSync('referencias/neto-referencia.png.b64')).toBe(true);
  });

  test('correio no Parque do Ninho, objetivo na frente, telhado pousável', () => {
    expect(Math.hypot(CORREIO.x - STORY_POINTS.ninho.x,
      CORREIO.z - STORY_POINTS.ninho.z)).toBeLessThan(500); // build 74: borda norte do parque da ilha
    const boxes = correioBoxes();
    expect(boxes.length).toBe(2);
    const body = boxes[0];
    expect(body.surfaceY).toBe(CORREIO.roofY);
    expect(body.minX).toBeLessThan(CORREIO.x);
    expect(body.maxX).toBeGreaterThan(CORREIO.x);
    // Objetivo de pouso encostado na frente do prédio.
    expect(Math.abs(STORY_POINTS.correio.z
      - (CORREIO.z - CORREIO.halfD))).toBeLessThan(8);
    expect(boxes[1].surfaceY).toBe(CORREIO.height);
  });

  test('debug mostra correio e carta no grupo História', () => {
    for (const id of ['correio', 'carta']) {
      const m = DEBUG_MODELS.find(d => d.id === id);
      expect(m, id).toBeDefined();
      expect(m!.group).toBe('História');
      expect(m!.kind).toBe('glb');
    }
  });

  test('balão de fala: falas por personagem e projeção no main', () => {
    expect(STORY_SPEECH.parceiro.name).toBe('Parceiro');
    expect(STORY_SPEECH.donaCida.text).toContain('neto');
    expect(STORY_SPEECH.neto.text).toContain('vó');
    const main = src('src/main.ts');
    expect(main).toContain('speechBubble.show');
    expect(main).toContain('speechBubble.update(camera)');
    expect(main).toContain('storyAssets.attachLegLetter(bird.group)');
    expect(main).toContain('...correioBoxes(collision.terrainAt(CORREIO.x, CORREIO.z))');
    expect(main).toContain('...farolBoxes(collision.terrainAt(FAROL.x, FAROL.z))'); // farol entra na build 75, platô na 79
    const bubble = src('src/ui/speechBubble.ts');
    expect(bubble).toContain('project(camera)');
    expect(src('src/ui/styles.css')).toContain('#speech-bubble');
  });

  test('versão build 68 / v1.30.0', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.37.1'");
    expect(version).toContain('BUILD_NUMBER = 81');
    expect(JSON.parse(src('package.json')).version).toBe('1.37.1');
    expect(src('CHANGELOG.md')).toContain('Build 68');
  });
});
