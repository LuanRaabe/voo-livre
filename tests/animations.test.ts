// Animações por estado (build 5): flare de pouso, decolagem com
// pulo e susto antes da parede. Lógica pura de birds/animation.ts.
import { describe, expect, test } from 'bun:test';
import { newFlight } from '../src/birds/flight';
import {
  flareAmountFor, applyLandingFlare,
  createTakeoffState, startTakeoff, stepTakeoff,
  detectStartleThreat, createStartleState, startleReady,
  triggerStartle, stepStartle, rearmStartle,
  playerPose, touchdownSettle, peckAmount, WallBox,
} from '../src/birds/animation';

const poseBase = {
  mode: 'flying' as const, flapping: true, bank: 0, flare: 0,
  crouch: 0, burst: 0, burstProgress: 0, startle: 0,
  squash: 0, legStep: 0, peck: 0,
};

describe('flare de pouso', () => {
  test('não liga alto, liga perto do chão e cresce ao aproximar', () => {
    expect(flareAmountFor(12, -4)).toBe(0);
    expect(flareAmountFor(6.5, -4)).toBe(0);
    const mid = flareAmountFor(3, -3.2);
    const near = flareAmountFor(1, -2);
    expect(mid).toBeGreaterThan(0.4);
    expect(near).toBeGreaterThan(0.85);
    expect(near).toBeGreaterThan(mid);
  });
  test('descida rápida reforça; subindo (abortando) o flare some', () => {
    expect(flareAmountFor(3, -6)).toBeGreaterThan(flareAmountFor(3, -0.5));
    expect(flareAmountFor(2, 3)).toBeLessThan(flareAmountFor(2, -3) * 0.4);
  });
  test('física do flare: freia mais e amortece a descida', () => {
    const soft = newFlight(0, 2, 0, 0); soft.speed = 16; soft.vy = -8;
    const hard = newFlight(0, 2, 0, 0); hard.speed = 16; hard.vy = -8;
    applyLandingFlare(soft, 1, 0.1);
    applyLandingFlare(hard, 0, 0.1);
    expect(soft.speed).toBeLessThan(hard.speed); // freio aerodinâmico
    expect(soft.y).toBeGreaterThan(hard.y);      // descida segurada
    const slow = newFlight(0, 1, 0, 0); slow.speed = 5.6; slow.vy = -1;
    applyLandingFlare(slow, 1, 0.5);
    expect(slow.speed).toBeGreaterThanOrEqual(5.5); // não para no ar
  });
  test('pose do flare: asas rápidas/amplas, empinado, pernas prontas, rabo aberto', () => {
    const pose = playerPose({ ...poseBase, mode: 'landing', flare: 1 });
    expect(pose.flapRate).toBeCloseTo(1.45, 5); // build 88: flare sem frenesi
    expect(pose.flapAmount).toBeGreaterThan(1.1);
    expect(pose.bodyPitch).toBeGreaterThan(0.5);
    expect(pose.legs).toBe(1);
    expect(pose.tailSpread).toBe(1);
    expect(pose.headLook).toBeGreaterThan(0.4);
  });
  test('batida normal preservada fora do flare', () => {
    const pose = playerPose(poseBase);
    expect(pose.flapAmount).toBe(1);
    expect(pose.flapRate).toBe(1);
  });
  test('toque gera squash e passinhos proporcionais à velocidade', () => {
    const fast = touchdownSettle(0.25, 0.42, 9, 1.0);
    const slow = touchdownSettle(0.25, 0.42, 1.5, 1.0);
    expect(fast.squash).toBeGreaterThan(0.4);
    expect(Math.abs(fast.legStep)).toBeGreaterThan(Math.abs(slow.legStep));
    expect(touchdownSettle(0, 0.42, 9, 1.0).squash).toBe(0);
  });
});

describe('decolagem com pulo', () => {
  test('do chão: agacha antes de pular e gera impulso vertical', () => {
    const st = createTakeoffState();
    startTakeoff(st, true);
    const crouching = stepTakeoff(st, 0.06);
    expect(crouching.justJumped).toBe(false);
    expect(crouching.crouch).toBeGreaterThan(0.3);
    expect(crouching.verticalVelocity).toBe(0);
    const jump = stepTakeoff(st, 0.07);
    expect(jump.justJumped).toBe(true);
    expect(jump.verticalVelocity).toBeGreaterThan(7);
    expect(jump.burst).toBe(1);
    // Integra a rajada inteira: sobe de verdade e devolve o controle.
    let rise = 0, last = jump;
    for (let i = 0; i < 120 && st.phase !== 'idle'; i++) {
      last = stepTakeoff(st, 1 / 60);
      rise += last.verticalVelocity / 60;
    }
    expect(st.phase).toBe('idle');
    expect(rise).toBeGreaterThan(1.1);
    expect(last.controlScale).toBe(1);
  });
  test('resgate em queda: sem agachar, rajada direta com impulso maior', () => {
    const st = createTakeoffState();
    startTakeoff(st, false);
    const first = stepTakeoff(st, 1 / 60);
    expect(first.crouch).toBe(0);
    expect(first.burst).toBeGreaterThan(0.9);
    expect(first.verticalVelocity).toBeGreaterThan(8);
  });
  test('pose da rajada: batida rápida, empinado, pernas recolhendo', () => {
    const pose = playerPose({ ...poseBase, burst: 1, burstProgress: 0.5 });
    expect(pose.flapRate).toBeGreaterThan(1.4); // build 88
    expect(pose.bodyPitch).toBeGreaterThan(0.45);
    expect(pose.legs).toBeLessThan(0.3);
  });
});

describe('susto antes do prédio', () => {
  // Prédio à frente (+Z), parede em z=6, telhado a 30 m.
  const wall: WallBox = { minX: -10, maxX: 10, minZ: 6, maxZ: 30, h: 30 };
  const toward = (speed: number, y = 10, heading = 0) => {
    const s = newFlight(0, y, 0, heading);
    s.speed = speed;
    return s;
  };

  test('dispara de frente e rápido, antes do impacto', () => {
    const threat = detectStartleThreat(toward(16), [wall], 'flying');
    expect(threat).not.toBeNull();
    expect(threat!.distance).toBeGreaterThan(1);
    expect(threat!.distance).toBeLessThan(10.5);
    expect(threat!.approachSpeed).toBeCloseTo(16, 5);
    expect(threat!.alignment).toBeCloseTo(1, 5);
  });
  test('não dispara em aproximação lenta (build 15: limiar 9,5 m/s)', () => {
    expect(detectStartleThreat(toward(8), [wall], 'flying')).toBeNull();
    expect(detectStartleThreat(toward(9), [wall], 'flying')).toBeNull();
    // Cruzeiro típico do pombo (16) e até um planeio a 11 disparam:
    // era 11,5 e o Luan não via o susto no aparelho.
    expect(detectStartleThreat(toward(11), [wall], 'flying')).not.toBeNull();
  });
  test('não dispara voando paralelo à fachada', () => {
    // Rumo +X ao longo da fachada (parede em z=6, ele em z=0).
    expect(detectStartleThreat(toward(20, 10, Math.PI / 2), [wall], 'flying')).toBeNull();
    // Diagonal rasa: componente contra a parede pequena demais.
    expect(detectStartleThreat(toward(20, 10, 1.2), [wall], 'flying')).toBeNull();
  });
  test('não dispara pousando, pousado ou caindo', () => {
    for (const mode of ['landing', 'landed', 'falling'])
      expect(detectStartleThreat(toward(16), [wall], mode)).toBeNull();
  });
  test('não dispara se vai limpar o telhado', () => {
    expect(detectStartleThreat(toward(16, 35), [wall], 'flying')).toBeNull(); // acima do telhado
    const climbing = toward(16, 28); climbing.vy = 9; // subindo, limpa antes
    expect(detectStartleThreat(climbing, [wall], 'flying')).toBeNull();
  });
  test('não dispara longe demais da parede', () => {
    const far: WallBox = { ...wall, minZ: 40, maxZ: 64 };
    expect(detectStartleThreat(toward(16), [far], 'flying')).toBeNull();
  });
  test('recuo: freia, empina, voa pra trás sem virar o heading', () => {
    const s = toward(18);
    const threat = detectStartleThreat(s, [wall], 'flying')!;
    const st = createStartleState();
    expect(startleReady(st)).toBe(true);
    triggerStartle(st, threat, s);
    expect(s.heading).toBe(0);                 // rumo intacto
    expect(s.speed).toBeLessThan(18 * 0.5);    // freada forte
    expect(s.pitch).toBeGreaterThan(0.45);     // empinou
    expect(st.recoilZ).toBeLessThan(-13);      // impulso pra trás (-Z)
    expect(startleReady(st)).toBe(false);
    const step = stepStartle(st, 0.1);
    expect(step.factor).toBeGreaterThan(0.5);
    expect(step.controlScale).toBeLessThan(0.6); // controle volta aos poucos
  });
  test('cooldown + só rearma ao se afastar da mesma parede', () => {
    const s = toward(18);
    const st = createStartleState();
    triggerStartle(st, detectStartleThreat(s, [wall], 'flying')!, s);
    for (let i = 0; i < 90; i++) stepStartle(st, 1 / 60); // 1,5 s > cooldown
    rearmStartle(st, [wall], 0, 0);                        // ainda perto da parede
    expect(startleReady(st)).toBe(false);
    rearmStartle(st, [wall], 0, -25);                      // afastou: rearma
    expect(startleReady(st)).toBe(true);
  });
  test('pose do susto: rajada, empinado, cabeça recuando', () => {
    const pose = playerPose({ ...poseBase, startle: 1 });
    expect(pose.flapRate).toBeGreaterThan(1.6); // build 88
    expect(pose.bodyPitch).toBeGreaterThan(0.6);
    expect(pose.headRecoil).toBe(1);
    expect(pose.tailSpread).toBe(1);
  });
});

describe('idle no chão', () => {
  test('ciscada ocasional, não constante', () => {
    expect(peckAmount(0.31)).toBeGreaterThan(0.9); // meio da ciscada
    expect(peckAmount(2.5)).toBe(0);               // resto do ciclo parado
    expect(peckAmount(5.1 + 0.31)).toBeGreaterThan(0.9); // repete no próximo ciclo
  });
});
