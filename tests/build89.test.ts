// Build 89: skill threejs-animation aplicada explicitamente nas
// animações do pombo/parceiro — AnimationClip/KeyframeTracks
// amostradas da matemática da build 88, AnimationMixer por
// pássaro, crossfade entre estados, blend por peso, timeScale,
// LoopOnce+clamp no dormir, clips compartilhados e
// renderer.setAnimationLoop no loop principal.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
// @ts-ignore -- three sem @types no projeto (global no runtime)
import * as THREE from 'three';
(globalThis as any).THREE = THREE;
import { BUILD_NUMBER, VERSION } from '../src/core/version';
import { wingCycleAngles, pigeonHeadBob } from '../src/birds/animation';
import {
  pigeonClips, PoseMixer, POSE_CHANNELS, CROSSFADE,
} from '../src/birds/poseClips';
import { PIGEON_CONFIG, PARTNER_CONFIG } from '../src/birds/pigeonModel';
import { GENERATED_CONFIGS } from '../src/birds/generatedModel';

const src = (f: string) => readFileSync(f, 'utf8');
const input = (partial: Partial<Parameters<PoseMixer['update']>[1]> = {}) => ({
  env: 0, flapRate: 1, fold: 0, walkAmount: 0, walkPhase: 0,
  sleep: 0, ...partial,
});
const run = (mixer: PoseMixer, seconds: number,
             partial: Partial<Parameters<PoseMixer['update']>[1]> = {}) => {
  let ch = mixer.channels;
  for (let t = 0; t < seconds; t += 1 / 60)
    ch = mixer.update(1 / 60, input(partial));
  return ch;
};

describe('skill threejs-animation no pombo (build 89)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(89);
    expect(VERSION).toBe('1.44.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.44.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.44.0] - 2026-12-29');
    expect(changelog).toContain('Build 89 — animações do pombo/parceiro pela skill');
    expect(changelog).toContain('| 89 | minor | v1.44.0 |');
  });

  test('folha de frames-chave com crossfades versionada', () => {
    expect(existsSync('referencias/preview-animacoes-pombo-build89.png.b64'))
      .toBe(true);
    const gen = src('tools/assets-pipeline/preview_animacoes_pombo_build89.py');
    expect(gen).toContain('crossfade');
    expect(gen).toContain('wing_cycle');
  });

  test('clips: válidos, todos os canais, costura do loop fechada', () => {
    const clips = pigeonClips();
    expect(Object.keys(clips).sort()).toEqual(
      ['batida', 'caminhada', 'dormir', 'planeio', 'pousado']);
    for (const clip of Object.values(clips)) {
      expect(clip.validate()).toBe(true);
      expect(clip.tracks.length).toBe(POSE_CHANNELS.length);
      for (const track of clip.tracks) {
        const values = track.values;
        expect(track.times.length).toBe(values.length);
        // Ciclos fecham o loop sem salto; o one-shot dormir
        // termina no valor que o clamp segura (sleepAmt = 1).
        if (clip.name !== 'dormir')
          expect(values[values.length - 1]).toBeCloseTo(values[0], 6);
      }
    }
    // Skill: o mesmo clip alimenta vários mixers (compartilhado).
    expect(pigeonClips()).toBe(clips);
  });

  test('clip batida amostrado da matemática da build 88', () => {
    const batida = pigeonClips().batida;
    const track = (name: string) =>
      batida.tracks.find((t: any) => t.name === '.' + name);
    // 24 chaves + fechamento; chave i = fase i/24 * 2π.
    for (const i of [0, 6, 12, 18]) {
      const cycle = wingCycleAngles(i / 24 * Math.PI * 2, 1, 0.23);
      expect(track('inner').values[i]).toBeCloseTo(cycle.inner, 6);
      expect(track('fan').values[i]).toBeCloseTo(cycle.fan, 6);
      expect(track('twist').values[i]).toBeCloseTo(cycle.twist, 6);
    }
    // Leque abre na descida (fase π) e fecha na subida (fase 0).
    expect(track('fan').values[12]).toBeGreaterThan(0.9);
    expect(track('fan').values[0]).toBeLessThan(0.3);
  });

  test('crossfade batida<->planeio com histerese e pesos somando ~1', () => {
    const mixer = new PoseMixer(5.4, 0.3);
    expect(mixer.state).toBe('planeio');
    run(mixer, 0.1, { env: 1 });
    expect(mixer.state).toBe('batida');
    // Meio do crossfade: os dois pesos coexistem e somam ~1.
    run(mixer, CROSSFADE.flapGlide / 2, { env: 1 });
    const wBatida = mixer.weightOf('batida');
    const wPlaneio = mixer.weightOf('planeio');
    expect(wBatida).toBeGreaterThan(0.2);
    expect(wPlaneio).toBeGreaterThan(0.05);
    expect(wBatida + wPlaneio).toBeCloseTo(1, 1);
    run(mixer, 0.5, { env: 1 });
    expect(mixer.weightOf('batida')).toBeCloseTo(1, 2);
    // Histerese: envelope no meio não troca de estado.
    run(mixer, 0.3, { env: 0.42 });
    expect(mixer.state).toBe('batida');
    run(mixer, 0.1, { env: 0 });
    expect(mixer.state).toBe('planeio');
    const ch = run(mixer, 0.6, { env: 0 });
    expect(ch.inner).toBeCloseTo(0.23, 1); // V de planeio
    expect(ch.fan).toBeCloseTo(0.85, 1);   // leque aberto
  });

  test('blend por peso: envelope parcial amortece a batida', () => {
    const full = new PoseMixer(5.4, 0);
    const partial = new PoseMixer(5.4, 0);
    run(full, 0.5, { env: 1 });
    run(partial, 0.5, { env: 1 }); // entra no estado batida
    let maxFull = 0, maxPartial = 0;
    for (let t = 0; t < 1; t += 1 / 60) {
      maxFull = Math.max(maxFull,
        Math.abs(full.update(1 / 60, input({ env: 1 })).inner - 0.23));
      // env 0,45 mantém o estado batida (histerese) com peso menor.
      maxPartial = Math.max(maxPartial,
        Math.abs(partial.update(1 / 60, input({ env: 0.45 })).inner - 0.23));
    }
    expect(maxPartial).toBeLessThan(maxFull * 0.75);
    expect(maxPartial).toBeGreaterThan(0.05); // não colapsa
  });

  test('timeScale: flapRate acelera o ciclo sem trocar de clip', () => {
    const peaks = (flapRate: number) => {
      const mixer = new PoseMixer(5.4, 0);
      let prev = 0, count = 0;
      for (let t = 0; t < 2; t += 1 / 60) {
        const inner = mixer.update(1 / 60,
          input({ env: 1, flapRate })).inner;
        if (prev <= 0.23 && inner > 0.23 && t > 0.4) count++;
        prev = inner;
      }
      return count;
    };
    const normal = peaks(1);
    const flare = peaks(1.45);
    expect(normal).toBeGreaterThanOrEqual(7);   // ~5,4 Hz × 1,6 s
    expect(flare).toBeGreaterThan(normal + 2);  // flare bate mais rápido
  });

  test('chão: pousado -> caminhada sincronizada -> pousado', () => {
    const mixer = new PoseMixer(5.4, 0.1);
    run(mixer, 0.5, { fold: 1 });
    expect(mixer.state).toBe('pousado');
    // Anda: fase avança 2π a cada ~0,85 m a 2,2 m/s.
    let phase = 0;
    const rate = (2.2 / 0.85) * Math.PI * 2;
    let ch = mixer.channels;
    for (let t = 0; t < 1.2; t += 1 / 60) {
      phase += rate / 60;
      ch = mixer.update(1 / 60,
        input({ fold: 1, walkAmount: 0.85, walkPhase: phase }));
    }
    expect(mixer.state).toBe('caminhada');
    // Cabeça do clip casada com a fase do passo (segurar-impulsionar).
    expect(ch.headBob).toBeCloseTo(pigeonHeadBob(phase), 1);
    run(mixer, 0.5, { fold: 1, walkAmount: 0, walkPhase: phase });
    expect(mixer.state).toBe('pousado');
  });

  test('dormir: LoopOnce+clamp segura, acordar rebobina (reset)', () => {
    const mixer = new PoseMixer(5.4, 0.2);
    run(mixer, 0.5, { fold: 1 });
    const ch = run(mixer, 2.2, { fold: 1, sleep: 1 });
    expect(mixer.state).toBe('dormir');
    expect(ch.sleepAmt).toBeGreaterThan(0.95);
    // Clamp: continua recolhido sem rebobinar sozinho.
    const later = run(mixer, 1, { fold: 1, sleep: 1 });
    expect(later.sleepAmt).toBeGreaterThan(0.95);
    // Acorda: crossfade de saída derruba o recolhimento.
    const woke = run(mixer, 0.8, { fold: 1, sleep: 0 });
    expect(mixer.state).toBe('pousado');
    expect(woke.sleepAmt).toBeLessThan(0.1);
    // Dorme de novo: reset() rebobina o one-shot e recolhe outra vez.
    const again = run(mixer, 2.2, { fold: 1, sleep: 1 });
    expect(mixer.state).toBe('dormir');
    expect(again.sleepAmt).toBeGreaterThan(0.95);
  });

  test('só pombo/parceiro usam o mixer; loop usa setAnimationLoop', () => {
    expect(PIGEON_CONFIG.pigeonAnim).toBe(true);
    expect(PARTNER_CONFIG.pigeonAnim).toBe(true);
    expect(GENERATED_CONFIGS.corvo.pigeonAnim).toBeUndefined();
    expect(GENERATED_CONFIGS.gaivota.pigeonAnim).toBeUndefined();
    const model = src('src/birds/generatedModel.ts');
    expect(model).toContain('new PoseMixer');
    expect(model).toContain('poseMixer.update');
    const clips = src('src/birds/poseClips.ts');
    expect(clips).toContain('AnimationMixer');
    expect(clips).toContain('crossFadeTo');
    expect(clips).toContain('LoopOnce');
    expect(clips).toContain('clampWhenFinished');
    expect(clips).toContain('threejs-animation');
    expect(src('src/core/loop.ts')).toContain('setAnimationLoop');
    expect(src('src/main.ts')).toContain(
      'new Loop(CONFIG.fixedStep, update, render, renderer)');
  });
});
