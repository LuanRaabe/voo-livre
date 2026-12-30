// Build 91: animações das aves são as do Canvas do Gemini de
// verdade (diagnóstico do Luan: "vc está usando as antigas"),
// batida 2,3 Hz, asa direita espelhada, câmera perto e dragão
// de 3 segmentos reaplicados da build 90 que nunca subiu.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  GEMINI_ANIMATIONS, GEMINI_FLAP_FREQ, computeAvianStroke,
  geminiFrame, geminiFlapRate, geminiBlink,
} from '../src/birds/geminiAnimations';
import { GEMINI_CONFIGS } from '../src/birds/geminiModel';
import { playerPose, flightPose } from '../src/birds/animation';
import { createIdleState, stepIdle } from '../src/birds/idle';
import { speciesById } from '../src/birds/species';
import { DRAGON_WING_SEGMENTS } from '../src/birds/dragonGeminiModel';

const src = (p: string) => readFileSync(p, 'utf8');

describe('animações do Gemini de verdade (build 91)', () => {
  test('todos os estados do Canvas existem no módulo e no original', () => {
    const html = src('referencias/aves-gemini-animacoes-original.html');
    for (const state of GEMINI_ANIMATIONS)
      expect(html, state).toContain(`data-state="${state}"`);
    expect(GEMINI_ANIMATIONS.length).toBe(16);
    const dragon = src('referencias/dragao-gemini-original.html');
    expect(dragon).toContain('Dragãozinho');
  });

  test('frames finitos em todo estado/espécie, poses do Canvas', () => {
    for (const key of ['pombo', 'corvo', 'gaivota'] as const) {
      const cfg = GEMINI_CONFIGS[key];
      for (const state of GEMINI_ANIMATIONS) {
        for (const sT of [0, 0.4, 1.1, 2.3]) {
          const f = geminiFrame(cfg, state, sT, sT + 1, {});
          for (const v of [f.targetY, f.refY, f.bodyPitch, f.bodyRoll,
            f.neckRotX, f.headX, f.headY, f.wingOpen, f.tailFan,
            f.stroke.shoulderFlap, f.stroke.elbowFlex])
            expect(Number.isFinite(v), `${key}/${state}`).toBe(true);
        }
      }
    }
    const cfg = GEMINI_CONFIGS.pombo;
    // Mergulho: asa fechada, corpo picando. Freada: empinado.
    expect(geminiFrame(cfg, 'dive', 1, 1, {}).wingOpen).toBeLessThan(0.1);
    expect(geminiFrame(cfg, 'dive', 1, 1, {}).bodyPitch).toBeGreaterThan(0.8);
    expect(geminiFrame(cfg, 'flare', 0.8, 0.8, {}).bodyPitch).toBeLessThan(-0.5);
    // Sono: encolhido, cabeça virada. Canto: bico abre.
    const sleep = geminiFrame(cfg, 'sleep', 1, 1, {});
    expect(sleep.sleeping).toBe(true);
    expect(sleep.headY).toBeCloseTo(0.68, 5);
    let beak = 0;
    for (let t = 0; t < 2; t += 0.05)
      beak = Math.max(beak, geminiFrame(cfg, 'sing', t, t, {}).beakOpen);
    expect(beak).toBeGreaterThan(0.3);
  });

  test('invertDirection: voo inverte a fase, freada/susto não', () => {
    const inv = computeAvianStroke(Math.PI / 2, -0.24, 0.86, 0.85, true);
    const orig = computeAvianStroke(Math.PI / 2, -0.24, 0.86, 0.85, false);
    expect(inv.shoulderFlap).toBeLessThan(0); // fase invertida
    expect(orig.shoulderFlap).toBeGreaterThan(0.9);
    expect(geminiFlapRate('flare')).toBe(1.55);
    expect(geminiFlapRate('startle')).toBe(1.85);
    expect(geminiFlapRate('takeoff')).toBe(1.48);
    expect(geminiBlink(4.2, 0)).toBeGreaterThan(0.5);
    expect(geminiBlink(1, 0)).toBe(0);
  });

  test('frequências dele: pombo 2,3 Hz, corvo 1,8, gaivota 1,5', () => {
    expect(GEMINI_FLAP_FREQ.pigeon).toBe(14.5);
    expect(GEMINI_FLAP_FREQ.crow).toBe(11.2);
    expect(GEMINI_FLAP_FREQ.gull).toBe(9.2);
    expect(speciesById('pombo').flapHz).toBe(2.3);
    expect(speciesById('corvo').flapHz).toBe(1.8);
    expect(speciesById('gaivota').flapHz).toBe(1.5);
    expect(speciesById('dragao').flapHz).toBe(1.4);
  });

  test('jogo só escolhe o estado (pose antiga não dirige a ave)', () => {
    const base = {
      flapping: false, bank: 0, flare: 0, crouch: 0, burst: 0,
      burstProgress: 0, startle: 0, squash: 0, legStep: 0, peck: 0,
    };
    expect(playerPose({ ...base, mode: 'flying', dive: 1 }).animState)
      .toBe('dive');
    expect(playerPose({ ...base, mode: 'flying', flare: 1 }).animState)
      .toBe('flare');
    expect(playerPose({ ...base, mode: 'flying', bank: 0.8 }).animState)
      .toBe('bank');
    expect(playerPose({ ...base, mode: 'flying', poop: 1 }).animState)
      .toBe('poopFly');
    expect(playerPose({ ...base, mode: 'landed' }).animState).toBe('idle');
    expect(playerPose({ ...base, mode: 'landed', crouch: 1 }).animState)
      .toBe('takeoff');
    expect(flightPose(1, 0).animState).toBe('fly');
    // Modelo Gemini não lê campos numéricos antigos nem espelha
    // com scale.x = -1 (asa direita se debatia por isso).
    const model = src('src/birds/geminiModel.ts');
    expect(model).not.toContain('scale.x = -1');
    expect(model).toContain('wingAngle');
    for (const old of ['pose.bodyPitch', 'pose.headYaw', 'pose.fold',
      'pose.tailSpread', 'pose.beakOpen', 'pose.sing', 'pose.bath'])
      expect(model, old).not.toContain(old);
    expect(model).toContain('geminiFrame');
  });

  test('idle só sorteia gestos do Canvas', () => {
    let seed = 7;
    const st = createIdleState(() => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    });
    const seen = new Set<string>();
    for (let t = 0; t < 600; t += 1 / 30) {
      stepIdle(st, 1 / 30, {
        active: true, swimming: true, hasInput: false, canSleep: false,
      });
      if (st.gesture) seen.add(st.gesture);
    }
    for (const g of seen)
      expect(['look', 'sing', 'bath', 'peck']).toContain(g);
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  test('câmera perto (build 90) e dragão de 3 segmentos', () => {
    const cam = src('src/camera/followCamera.ts');
    expect(cam).toContain('2.7');
    expect(cam).toContain('3.9');
    expect(DRAGON_WING_SEGMENTS).toEqual([0.36, 0.52, 1.12]);
    const dragon = src('src/birds/dragonGeminiModel.ts');
    expect(dragon).toContain('elbow');
    expect(dragon).toContain('outerPivot');
    expect(src('src/birds/birdModel.ts')).toContain('createDragonGemini');
    expect(src('src/debug/catalog.ts')).not.toContain('dragao-hunyuan');
  });

  test('versão build 91 / v1.44.2', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.44.2'");
    expect(version).toContain('BUILD_NUMBER = 93');
    expect(JSON.parse(src('package.json')).version).toBe('1.44.2');
    expect(src('CHANGELOG.md')).toContain('Build 91');
  });
});
