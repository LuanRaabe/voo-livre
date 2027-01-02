// Build 68: assets da história — correio dos pombos (Hunyuan
// limpo + textura assada, pousável), carta/envelope, Dona Cida e
// neto nomeados e balão de fala.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync, existsSync } from 'fs';
import { STORY_POINTS, STORY_SPEECH } from '../src/gameplay/story';
import { CORREIO, correioBoxes } from '../src/gameplay/storyAssets';
import { ASSET_NAMES, ASSET_METRICS } from '../src/assets/glbAssets';
import { DEBUG_MODELS } from '../src/debug/catalog';

const src = (path: string) => readProjectSource(path);

describe('assets da história (build 68)', () => {
  test('correio e carta são procedurais (zips 49/51), sem GLB no preload', () => {
    expect(ASSET_NAMES as readonly string[]).not.toContain('correio');
    expect(ASSET_NAMES as readonly string[]).not.toContain('carta');
    // Métricas históricas do GLB continuam registradas no orçamento.
    expect(ASSET_METRICS.correio.tris).toBeLessThanOrEqual(4500);
    expect(ASSET_METRICS.correio.beforeTris).toBe(10000);
    expect(ASSET_METRICS.carta.tris).toBeLessThanOrEqual(1300);
    expect(existsSync('assets/correio.glb')).toBe(false);
    expect(existsSync('assets/carta.glb')).toBe(false);
    const world = src('src/gameplay/storyAssets.ts');
    expect(world).toContain('createCorreioProcedural()');
    expect(world).toContain('createCartaProcedural()');
    const models = src('src/gameplay/storyModels.ts');
    expect(models).toContain('export function createCorreioProcedural(');
    expect(models).toContain('export function createFarolProcedural(');
    expect(models).toContain('export function createCartaProcedural(');
    // Arquivos base antigos de referencias/ saíram do repo.
    expect(existsSync('referencias')).toBe(false);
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
    const simulation = src('src/gameplay/gameSimulation.ts');
    const worldFrame = src('src/gameplay/gameWorldFrame.ts');
    const session = src('src/gameplay/gameSession.ts');
    expect(simulation).toContain('context.speechBubble.show');
    expect(worldFrame).toContain('context.speechBubble.update(context.camera)');
    expect(session).toContain('context.storyAssets.attachLegLetter(context.bird.group)');
    expect(session).toContain('...context.correioBoxes(context.collision.terrainAt(context.CORREIO.x, context.CORREIO.z))');
    expect(session).toContain('...context.farolBoxes(context.collision.terrainAt(context.FAROL.x, context.FAROL.z))'); // farol entra na build 75, platô na 79
    const bubble = src('src/ui/speechBubble.ts');
    expect(bubble).toContain('project(camera)');
    expect(src('src/ui/styles.css')).toContain('#speech-bubble');
  });

  test('versão build 68 / v1.30.0', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.0'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    expect(src('CHANGELOG.md')).toContain('Build 68');
  });
});
