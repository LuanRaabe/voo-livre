// Build 88: animações do pombo/parceiro refeitas guiadas pelas
// poses de referência — batida com leque abrindo/fechando e
// torção das primárias, planeio em V suave, flare com cauda de
// freio, andar com cabeça segurar-impulsionar, ciscar com golpe
// rápido, dormir recolhido e idle sacádico/coçar.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { BUILD_NUMBER, VERSION } from '../src/core/version';
import {
  wingCycleAngles, pigeonHeadBob, peckAmount, playerPose,
} from '../src/birds/animation';
import { createIdleState, stepIdle, forceSleep } from '../src/birds/idle';
import { PIGEON_CONFIG, PARTNER_CONFIG } from '../src/birds/pigeonModel';
import { GENERATED_CONFIGS } from '../src/birds/generatedModel';

const src = (f: string) => readFileSync(f, 'utf8');
const poseBase = {
  mode: 'flying' as const, flapping: true, bank: 0, flare: 0,
  crouch: 0, burst: 0, burstProgress: 0, startle: 0,
  squash: 0, legStep: 0, peck: 0,
};

describe('animações do pombo (build 88)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(90);
    expect(VERSION).toBe('1.45.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.45.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.43.0] - 2026-12-29');
    expect(changelog).toContain('Build 88 — animações do pombo');
    expect(changelog).toContain('| 88 | minor | v1.43.0 |');
  });

  test('folha de frames-chave versionada e gerador presente', () => {
    expect(existsSync('referencias/preview-animacoes-pombo.png.b64'))
      .toBe(true);
    const gen = src('tools/assets-pipeline/preview_animacoes_pombo.py');
    expect(gen).toContain('wing_cycle');
    expect(gen).toContain('pombo-referencia-poses');
  });

  test('só pombo/parceiro ganham a cinemática nova', () => {
    expect(PIGEON_CONFIG.pigeonAnim).toBe(true);
    expect(PARTNER_CONFIG.pigeonAnim).toBe(true); // herda da config
    expect(GENERATED_CONFIGS.corvo.pigeonAnim).toBeUndefined();
    expect(GENERATED_CONFIGS.gaivota.pigeonAnim).toBeUndefined();
    const model = src('src/birds/generatedModel.ts');
    expect(model).toContain('wingCycleAngles');
    expect(model).toContain('pigeonHeadBob');
  });

  test('batida: leque abre na descida, fecha na subida', () => {
    const down = wingCycleAngles(Math.PI, 1);       // meio da descida
    const up = wingCycleAngles(0, 1);               // meio da subida
    const top = wingCycleAngles(Math.PI / 2, 1);
    const bottom = wingCycleAngles(3 * Math.PI / 2, 1);
    expect(down.fan).toBeGreaterThan(0.9);
    expect(up.fan).toBeLessThan(0.3);
    expect(top.inner).toBeGreaterThan(0.6);         // asas pra cima no topo
    expect(bottom.inner).toBeLessThan(-0.6);        // e pra baixo no fundo
    // Ponta atrasa o ombro (flexão do cotovelo na recuperação).
    expect(Math.abs(up.outer - up.inner)).toBeGreaterThan(0.15);
  });

  test('batida: torção prona na descida, supina na subida; varredura acompanha', () => {
    const down = wingCycleAngles(Math.PI, 1);
    const up = wingCycleAngles(0, 1);
    expect(down.twist).toBeGreaterThan(0.35);   // pronação
    expect(up.twist).toBeLessThan(-0.35);       // supinação
    expect(down.sweep).toBeGreaterThan(0.1);    // varre pra trás empurrando
    expect(up.sweep).toBeLessThan(-0.1);        // pra frente recuperando
  });

  test('planeio: V suave, leque aberto, washout, sem tremida', () => {
    for (const phase of [0, 1.3, 3.1, 5.9]) {
      const g = wingCycleAngles(phase, 0, 0.23);
      expect(g.inner).toBeCloseTo(0.23, 6);
      expect(g.outer).toBeGreaterThan(g.inner); // ponta mais alta (V)
      expect(g.fan).toBeGreaterThan(0.8);
      expect(g.twist).toBeGreaterThan(0);       // washout
    }
    const pose = playerPose({ ...poseBase, flapping: false, flapAmount: 0 });
    expect(pose.wingFan).toBe(1);
    expect(pose.tailSpread).toBe(1);
  });

  test('flare: leque total, cauda de freio, sem frenesi', () => {
    const pose = playerPose({ ...poseBase, mode: 'landing', flare: 1 });
    expect(pose.wingFan).toBe(1);
    expect(pose.tailPitch).toBeLessThan(-0.3);
    expect(pose.tailSpread).toBe(1);
    expect(pose.legs).toBe(1);
    expect(pose.flapRate).toBeCloseTo(1.45, 5);
    // Rajada/susto também saíram do frenesi.
    expect(playerPose({ ...poseBase, burst: 1, burstProgress: 0.2 })
      .flapRate).toBeLessThan(1.7);
    expect(playerPose({ ...poseBase, startle: 1 }).flapRate)
      .toBeLessThan(2);
  });

  test('andar: cabeça segura e impulsiona (não é seno)', () => {
    // Segurada: reach cai devagar na primeira metade do passo…
    const held = [0, 0.2, 0.4].map(u => pigeonHeadBob(u * Math.PI));
    expect(held[0]).toBe(1);
    expect(held[1]).toBeLessThan(held[0]);
    expect(held[2]).toBeLessThan(held[1]);
    // …impulso rápido de volta pra frente…
    expect(pigeonHeadBob(0.8 * Math.PI)).toBe(1);
    expect(pigeonHeadBob(0.69 * Math.PI))
      .toBeGreaterThan(pigeonHeadBob(0.58 * Math.PI) + 0.7);
    // …e segura no novo ponto; ciclo por passo (2 por passada).
    expect(pigeonHeadBob(0.95 * Math.PI)).toBe(1);
    expect(pigeonHeadBob(Math.PI)).toBeCloseTo(pigeonHeadBob(0), 6);
  });

  test('ciscar: golpe rápido, segurada no chão, volta lenta', () => {
    expect(peckAmount(0.62 * 0.35)).toBe(1);        // já bateu no chão
    expect(peckAmount(0.62 * 0.45)).toBe(1);        // segurando
    const rising = peckAmount(0.62 * 0.75);
    expect(rising).toBeGreaterThan(0.2);
    expect(rising).toBeLessThan(0.8);               // voltando devagar
    expect(peckAmount(2.5)).toBe(0);
  });

  test('dormir: cabeça recolhida pra trás e pro lado, afofado', () => {
    const st = createIdleState(() => 0.9);
    forceSleep(st);
    let step = stepIdle(st, 0.1, {
      active: true, swimming: false, hasInput: false, canSleep: true,
    });
    for (let i = 0; i < 40; i++)
      step = stepIdle(st, 0.1, {
        active: true, swimming: false, hasInput: false, canSleep: true,
      });
    expect(step.sleeping).toBe(true);
    expect(step.pose.sleep).toBe(1);
    expect(step.pose.eyeClose).toBe(1);
    expect(Math.abs(step.pose.headYaw ?? 0)).toBeGreaterThan(1.1);
    expect(step.pose.headReach ?? 0).toBeLessThan(-0.2);
    expect(step.pose.headDrop ?? 0).toBeGreaterThan(0.18);
    expect(step.pose.fluff ?? 0).toBeGreaterThan(0.85);
  });

  test('idle olhar é sacádico: gira, segura parado, gira', () => {
    const st = createIdleState(() => 0.42);
    st.idleTime = 10; st.nextGestureAt = 999;
    st.gesture = 'look'; st.gestureDur = 2; st.gestureT = 0; st.side = 1;
    const yawAt = (t: number) => {
      st.gestureT = t;
      return stepIdle(st, 0, {
        active: true, swimming: false, hasInput: false, canSleep: false,
      }).pose.headYaw ?? 0;
    };
    // Segurada: yaw constante entre 15% e 40% do gesto.
    expect(yawAt(0.3)).toBeCloseTo(yawAt(0.8), 6);
    expect(Math.abs(yawAt(0.5))).toBeGreaterThan(1);
    // Outro lado depois da virada rápida, também segurando.
    expect(yawAt(1.2)).toBeCloseTo(yawAt(1.6), 6);
    expect(Math.sign(yawAt(1.4))).toBe(-Math.sign(yawAt(0.5)));
  });
});
