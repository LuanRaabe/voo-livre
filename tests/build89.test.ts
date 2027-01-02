// Build 89: as 7 animações novas do Procedural (bath/sing/poop/dive/
// flare/bank/look) ligadas aos estados reais do jogo.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync, existsSync } from 'fs';
import { playerPose, flightPose, makePose } from '../src/birds/animation';
import { createIdleState, stepIdle } from '../src/birds/idle';
import { BIRD_ANIMATION_DEFS, BirdAnimationDriver } from '../src/debug/birdAnimations';
import { speciesById } from '../src/birds/species';

const src = (path: string) => readProjectSource(path);
const flying = (over: Partial<Parameters<typeof playerPose>[0]> = {}) =>
  playerPose({
    mode: 'flying', flapping: false, bank: 0, flare: 0, crouch: 0,
    burst: 0, burstProgress: 0, startle: 0, squash: 0, legStep: 0,
    peck: 0, flapAmount: 0, ...over,
  });

describe('animações novas das aves (build 89)', () => {
  test('estados do Procedural no fonte, sem referencias/', () => {
    const anim = src('src/birds/proceduralAnimations.ts');
    for (const state of ['bath', 'sing', 'poop', 'poopFly', 'dive',
                         'flare', 'bank', 'look'])
      expect(anim, state).toContain(`'${state}'`);
    expect(existsSync('referencias')).toBe(false);
  });

  test('mergulho: asa fechada, cauda fechada, sem bater', () => {
    const pose = flying({ dive: 1, flapAmount: 0.4 });
    expect(pose.dive).toBe(1);
    expect(pose.fold).toBeGreaterThan(0.9);
    expect(pose.tailSpread).toBeLessThan(0.1);
    expect(pose.flapAmount).toBeLessThan(0.1);
    expect(pose.legs).toBeLessThan(0.05);
    // Freada cancela o mergulho.
    const flare = flying({ dive: 1, flare: 1 });
    expect(flare.dive).toBe(0);
    expect(flare.fold).toBe(0);
  });

  test('freada/flare: empinado, pernas pra frente, cauda levantada', () => {
    const pose = flying({ flare: 1 });
    expect(pose.bodyPitch).toBeGreaterThan(0.75);
    expect(pose.legs).toBe(1);
    expect(pose.tailSpread).toBe(1);
    expect(pose.tailLift).toBeGreaterThan(0.8);
    expect(pose.flapAmount).toBeCloseTo(1.18, 5);
    expect(pose.sweep).toBeLessThan(0); // asas varrem pra frente
  });

  test('cocô em voo e no chão levanta o rabinho', () => {
    const voo = flying({ poop: 1 });
    expect(voo.tailLift).toBe(1);
    expect(voo.tailSpread).toBeGreaterThan(0.9);
    const chao = playerPose({
      mode: 'landed', flapping: false, bank: 0, flare: 0, crouch: 0,
      burst: 0, burstProgress: 0, startle: 0, squash: 0, legStep: 0,
      peck: 0, poop: 1,
    });
    expect(chao.tailLift).toBe(1);
    expect(chao.crouch).toBeGreaterThan(0.5);
  });

  test('curva: bank atravessa a pose (modelo inclina asa e cabeça)', () => {
    expect(flightPose(0.3, 0.8).bank).toBe(0.8);
    expect(flying({ bank: -0.8 }).bank).toBe(-0.8);
    // Build 91: a curva é a do Canvas (bankWave), não mais sm.bank.
    const anims = src('src/birds/proceduralAnimations.ts');
    expect(anims).toContain('bankWave * 0.24'); // asa de dentro baixa
    expect(anims).toContain('headZ = -bankWave * 0.28'); // cabeça contra-inclina
    expect(flying({ bank: 0.8 }).animState).toBe('bank');
  });

  test('idle: canto abre o bico, banho só na água, olhar pula', () => {
    const run = (gesture: string, swimming: boolean) => {
      const st = createIdleState(() => 0.42);
      st.idleTime = 10; st.nextGestureAt = 999;
      st.gesture = gesture as any; st.gestureDur = 3; st.gestureT = 0;
      let maxBeak = 0, maxSing = 0, maxBath = 0;
      const yaws = new Set<string>();
      for (let t = 0; t < 3; t += 1 / 60) {
        const step = stepIdle(st, 1 / 60, {
          active: true, swimming, hasInput: false, canSleep: false,
        });
        maxBeak = Math.max(maxBeak, step.pose.beakOpen ?? 0);
        maxSing = Math.max(maxSing, step.pose.sing ?? 0);
        maxBath = Math.max(maxBath, step.pose.bath ?? 0);
        if (step.pose.headYaw !== undefined)
          yaws.add(step.pose.headYaw.toFixed(2));
      }
      return { maxBeak, maxSing, maxBath, yaws };
    };
    const canto = run('sing', false);
    expect(canto.maxSing).toBeGreaterThan(0.9);
    expect(canto.maxBeak).toBeGreaterThan(0.5);
    expect(run('bath', true).maxBath).toBeGreaterThan(0.9);
    expect(run('look', false).yaws.size).toBeGreaterThanOrEqual(3);
    // Banho nunca sorteia no seco; canto/olhar sorteiam nos dois.
    const dry = createIdleState(() => 0.99);
    const seen = new Set<string>();
    for (let t = 0; t < 300; t += 1 / 30) {
      stepIdle(dry, 1 / 30, {
        active: true, swimming: false, hasInput: false, canSleep: false,
      });
      if (dry.gesture) seen.add(dry.gesture);
    }
    expect(seen.has('bath')).toBe(false);
  });

  test('jogador/parceiro/debug ligados aos estados reais', () => {
    const renderer = src('src/gameplay/gameRenderer.ts');
    const actions = src('src/gameplay/gameActions.ts');
    expect(renderer).toContain('dive: context.diveAmount');
    expect(actions).toContain('context.poopAnimT = 0');
    expect(src('src/gameplay/partner.ts')).toContain('diving');
    const ids = BIRD_ANIMATION_DEFS.map(a => a.id);
    for (const id of ['mergulho', 'curva', 'coco-voo', 'idle-canto',
                      'idle-banho', 'idle-olhar', 'flare-pouso'])
      expect(ids, id).toContain(id);
    // Palco toca as novas em loop com pose finita e gesto visível.
    for (const id of ['mergulho', 'curva', 'coco-voo', 'idle-canto',
                      'idle-banho']) {
      const driver = new BirdAnimationDriver(speciesById('pombo'), id);
      let peak = 0;
      for (let t = 0; t < driver.def.duration * 2; t += 1 / 60) {
        const step = driver.step(1 / 60);
        for (const v of Object.values(step.pose))
          if (typeof v === 'number')
            expect(Number.isFinite(v), id).toBe(true);
        peak = Math.max(peak, step.pose.dive, step.pose.poop,
          step.pose.sing, step.pose.bath, Math.abs(step.pose.bank));
      }
      expect(peak, id).toBeGreaterThan(0.5);
    }
    expect(makePose().dive).toBe(0);
  });
});
