// Build 92 (v1.44.2): só as animações/modelos do Gemini.
// Pedido do Luan: "O bicar se eu não me engano era o nosso
// ciscar, mantenha apenas as animações dele, e remova as que
// não forem dele, incluindo os modelos que não são mais
// usados. Os bots devem usar os modelos principais."
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { DEBUG_MODELS } from '../src/debug/catalog';
import { BIRD_ANIMATION_DEFS } from '../src/debug/birdAnimations';
import { ASSET_NAMES } from '../src/assets/glbAssets';
import { birdModelKindForSpecies } from '../src/birds/birdModel';
import { createIdleState, stepIdle } from '../src/birds/idle';
import { playerPose } from '../src/birds/animation';

const src = (f: string) => readFileSync(f, 'utf8');
const APOSENTADOS = [
  'ave-pombo-hunyuan', 'ave-corvo-hunyuan', 'ave-gaivota-hunyuan',
  'ave-pombo-novo', 'dragao-hunyuan',
  'ave-pombo-lod', 'ave-corvo-lod', 'ave-gaivota-lod',
  'ave-pombo-hunyuan-lod', 'ave-corvo-hunyuan-lod',
  'ave-gaivota-hunyuan-lod', 'galinha-lod', 'dragao-lod',
  'dragao-hunyuan-lod',
];

describe('só animações/modelos do Gemini (build 92)', () => {
  test('modelos aposentados fora do debug, do preload e do fonte', () => {
    const ids = DEBUG_MODELS.map(m => m.id);
    for (const id of APOSENTADOS) expect(ids, id).not.toContain(id);
    for (const name of ['pombo', 'corvo', 'gaivota', 'dragao',
                        'pombo-lod', 'corvo-lod', 'gaivota-lod',
                        'dragao-lod', 'galinha-lod', 'pombo-novo'])
      expect(ASSET_NAMES as readonly string[], name).not.toContain(name);
    expect(existsSync('src/birds/generatedModel.ts')).toBe(false);
    expect(existsSync('src/birds/pigeonModel.ts')).toBe(false);
    // Originais preservados fora do bundle.
    expect(existsSync('referencias/pombo-hunyuan.glb.b64')).toBe(true);
    expect(existsSync('referencias/dragao-hunyuan.glb.b64')).toBe(true);
  });

  test('bots usam os modelos principais, sem LOD', () => {
    const bots = src('src/birds/bots.ts');
    expect(bots).not.toContain('lod');
    expect(bots).toContain('createBirdModel(sp');
    expect(bots).toContain('phaseOffset');
    // Nenhum modelo de personagem tem variante LOD no fonte.
    for (const f of ['src/birds/geminiModel.ts',
                     'src/birds/dragonGeminiModel.ts',
                     'src/birds/creatureModel.ts',
                     'src/birds/birdModel.ts'])
      expect(src(f), f).not.toContain('opts.lod');
    expect(birdModelKindForSpecies('pombo')).toBe('pombo-gemini');
    expect(birdModelKindForSpecies('dragao')).toBe('dragao-gemini');
    expect(birdModelKindForSpecies('galinha')).toBe('galinha');
  });

  test('bicar é o ciscar dele: uma animação só (peck do Canvas)', () => {
    const ids = BIRD_ANIMATION_DEFS.map(a => a.id);
    expect(ids).toContain('bicar');
    expect(ids).not.toContain('idle-ciscar');
    const bicar = BIRD_ANIMATION_DEFS.find(a => a.id === 'bicar')!;
    expect(bicar.name).toContain('ciscar');
    // Botão Ciscar (pose.peck) e gesto idle caem no mesmo peck.
    const landed = {
      mode: 'landed' as const, flapping: false, bank: 0, flare: 0,
      crouch: 0, burst: 0, burstProgress: 0, startle: 0,
      squash: 0, legStep: 0, peck: 1,
    };
    expect(playerPose(landed).animState).toBe('peck');
    const idle = createIdleState(() => 0.5);
    idle.idleTime = 10;
    idle.gesture = 'peck';
    idle.gestureDur = 2;
    idle.gestureT = 1;
    const step = stepIdle(idle, 0.016, {
      active: true, swimming: false, hasInput: false, canSleep: false,
    });
    expect(step.pose.animState).toBe('peck');
    expect(step.pose.peck).toBeGreaterThan(0.5);
  });

  test('versão build 92 / v1.44.2', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.44.2'");
    expect(version).toContain('BUILD_NUMBER = 93');
    expect(JSON.parse(src('package.json')).version).toBe('1.44.2');
    expect(src('CHANGELOG.md')).toContain('Build 92');
  });
});
