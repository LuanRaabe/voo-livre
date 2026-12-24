// Build 8: idle/sono, fold em dois tempos, passo sincronizado,
// nado e câmera orbital. Lógica pura (idle.ts, animation.ts,
// followCamera.ts) sem navegador.
import { describe, expect, test } from 'bun:test';
import {
  createIdleState, stepIdle, forceSleep, IDLE_START_DELAY, SLEEP_AFTER,
} from '../src/birds/idle';
import {
  foldCurves, stepWalkPhase, walkAmountFor, landedPose, playerPose,
} from '../src/birds/animation';
import {
  clampOrbitPitch, clampZoom, decayOrbitYaw,
  ORBIT_PITCH_MIN, ORBIT_PITCH_MAX, ZOOM_MIN, ZOOM_MAX,
} from '../src/camera/followCamera';

// RNG determinístico (mulberry32) pra gestos reproduzíveis.
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ctx = (over: Partial<Parameters<typeof stepIdle>[2]> = {}) => ({
  active: true, swimming: false, hasInput: false, canSleep: true, ...over,
});
function run(state: ReturnType<typeof createIdleState>, seconds: number,
             over: Partial<Parameters<typeof stepIdle>[2]> = {}) {
  let last = stepIdle(state, 0, ctx(over));
  const gestures = new Set<string>();
  for (let t = 0; t < seconds; t += 1 / 30) {
    last = stepIdle(state, 1 / 30, ctx(over));
    if (state.gesture) gestures.add(state.gesture);
    for (const v of Object.values(last.pose))
      expect(Number.isFinite(v as number)).toBe(true);
  }
  return { last, gestures };
}

describe('idle no chão', () => {
  test('sem gesto antes de ~2,5 s; depois gestos variados com pausas', () => {
    const st = createIdleState(seeded(7));
    run(st, IDLE_START_DELAY - 0.2);
    expect(st.gesture).toBeNull();
    const { gestures } = run(st, 90);
    expect(gestures.size).toBeGreaterThanOrEqual(4); // variedade de verdade
  });
  test('gestos só pousado/nadando: voando nunca dispara e zera o relógio', () => {
    const st = createIdleState(seeded(3));
    run(st, 10);
    expect(st.idleTime).toBeGreaterThan(5);
    const { last } = run(st, 5, { active: false });
    expect(st.gesture).toBeNull();
    expect(st.idleTime).toBe(0);
    expect(last.sleeping).toBe(false);
  });
  test('qualquer input interrompe o gesto na hora', () => {
    const st = createIdleState(seeded(11));
    // Avança até estar no meio de um gesto.
    for (let t = 0; t < 30 && !st.gesture; t += 1 / 30) stepIdle(st, 1 / 30, ctx());
    expect(st.gesture).not.toBeNull();
    stepIdle(st, 1 / 60, ctx({ hasInput: true }));
    expect(st.gesture).toBeNull();
    expect(st.idleTime).toBe(0);
  });
  test('nadando: sem ciscar nem pulinho, resto vale', () => {
    const st = createIdleState(seeded(21));
    const { gestures } = run(st, 110, { swimming: true });
    expect(gestures.has('peck')).toBe(false);
    expect(gestures.has('hop')).toBe(false);
    expect(gestures.size).toBeGreaterThanOrEqual(3);
  });
  test('pose do gesto entra na pose pousada (asa levantada, olhar, etc.)', () => {
    const pose = playerPose({
      mode: 'landed', flapping: false, bank: 0, flare: 0, crouch: 0,
      burst: 0, burstProgress: 0, startle: 0, squash: 0, legStep: 0, peck: 0,
      idlePose: { wingLiftR: 1, headYaw: 1.1, headDrop: 0.2 },
    });
    expect(pose.wingLiftR).toBe(1);
    expect(pose.headYaw).toBeCloseTo(1.1, 5);
    expect(pose.fold).toBe(1); // asas fechadas mesmo coçando embaixo
  });
});

describe('sono após 2 minutos', () => {
  test('não dorme antes de 120 s; dorme depois, com olhos fechando', () => {
    const st = createIdleState(seeded(5));
    run(st, SLEEP_AFTER - 2);
    expect(st.sleeping).toBe(false);
    const { last } = run(st, 4);
    expect(st.sleeping).toBe(true);
    expect(last.pose.sleep).toBeGreaterThan(0.8);
    expect(last.pose.eyeClose).toBeGreaterThan(0.8);
    expect(st.gesture).toBeNull();
  });
  test('input acorda com sustinho (hop) e zera o relógio', () => {
    const st = createIdleState(seeded(5));
    forceSleep(st);
    run(st, 3);
    expect(st.sleeping).toBe(true);
    const woke = stepIdle(st, 1 / 60, ctx({ hasInput: true }));
    expect(woke.justWoke).toBe(true);
    expect(st.sleeping).toBe(false);
    expect(st.idleTime).toBe(0);
    const hop = stepIdle(st, 0.15, ctx({ hasInput: true }));
    expect(hop.pose.hop ?? 0).toBeGreaterThan(0.3);
    expect(hop.pose.eyeClose).toBe(0);
  });
  test('fome crítica impede dormir; voando também', () => {
    const hungry = createIdleState(seeded(5));
    forceSleep(hungry);
    run(hungry, 5, { canSleep: false });
    expect(hungry.sleeping).toBe(false);
    const flying = createIdleState(seeded(5));
    forceSleep(flying);
    run(flying, 5, { active: false });
    expect(flying.sleeping).toBe(false);
    expect(flying.idleTime).toBe(0);
  });
});

describe('asas fechadas e postura', () => {
  test('fold em dois tempos: ombro primeiro, cotovelo depois, sem NaN', () => {
    expect(foldCurves(0)).toEqual({ shoulder: 0, elbow: 0 });
    expect(foldCurves(1)).toEqual({ shoulder: 1, elbow: 1 });
    const mid = foldCurves(0.4);
    expect(mid.shoulder).toBeGreaterThan(mid.elbow + 0.3);
    for (let f = -0.5; f <= 1.5; f += 0.05) {
      const c = foldCurves(f);
      expect(Number.isFinite(c.shoulder)).toBe(true);
      expect(Number.isFinite(c.elbow)).toBe(true);
      expect(c.shoulder).toBeGreaterThanOrEqual(0);
      expect(c.shoulder).toBeLessThanOrEqual(1);
    }
  });
  test('pousado: corpo ereto, asas fechadas, pernas fora; nadando horizontal', () => {
    const dry = landedPose();
    expect(dry.fold).toBe(1);
    expect(dry.bodyPitch).toBeGreaterThan(0.45); // peito pra cima
    expect(dry.legs).toBe(1);
    const wet = landedPose(0, true);
    expect(wet.fold).toBe(1);
    expect(wet.swim).toBe(1);
    expect(wet.bodyPitch).toBeLessThan(0.15); // horizontal flutuando
    expect(wet.legs).toBe(0);                 // remada invisível
  });
  test('planeio rápido varre as asas; batendo asa, quase nada', () => {
    const base = {
      mode: 'flying' as const, bank: 0, flare: 0, crouch: 0, burst: 0,
      burstProgress: 0, startle: 0, squash: 0, legStep: 0, peck: 0,
    };
    const glide = playerPose({ ...base, flapping: false, speed: 34 });
    const flap = playerPose({ ...base, flapping: true, speed: 34 });
    const slow = playerPose({ ...base, flapping: false, speed: 14 });
    expect(glide.sweep).toBeGreaterThan(0.3);
    expect(flap.sweep).toBeLessThan(glide.sweep * 0.4);
    expect(slow.sweep).toBe(0);
    expect(flap.flapAmount).toBe(1); // batida aprovada intacta
    expect(flap.flapRate).toBe(1);
  });
});

describe('caminhada sincronizada', () => {
  test('fase avança proporcional à velocidade; ré inverte e é mais lenta', () => {
    const fwd = stepWalkPhase(0, 3.4, 1);
    const slow = stepWalkPhase(0, 1.7, 1);
    const back = stepWalkPhase(0, -1.7, 1);
    expect(fwd).toBeCloseTo(slow * 2, 5);
    expect(back).toBeCloseTo(-slow, 5);
    expect(stepWalkPhase(0, 0, 1)).toBe(0);
  });
  test('walkAmount cresce com a velocidade e satura', () => {
    expect(walkAmountFor(0)).toBe(0);
    expect(walkAmountFor(1.3)).toBeCloseTo(0.5, 5);
    expect(walkAmountFor(3.4)).toBe(1);
    expect(walkAmountFor(-1.7)).toBeGreaterThan(0.5);
  });
  test('pose andando: balanço lateral e rabo acompanham a fase', () => {
    const base = {
      mode: 'landed' as const, flapping: false, bank: 0, flare: 0, crouch: 0,
      burst: 0, burstProgress: 0, startle: 0, squash: 0, legStep: 0, peck: 0,
      groundSpeed: 3.4,
    };
    const a = playerPose({ ...base, walkPhase: Math.PI / 2 });
    const b = playerPose({ ...base, walkPhase: Math.PI * 1.5 });
    expect(a.walkAmount).toBe(1);
    expect(a.bodyRoll).toBeGreaterThan(0.05);
    expect(b.bodyRoll).toBeLessThan(-0.05);
    expect(Math.sign(a.tailWag)).not.toBe(Math.sign(b.tailWag));
    const still = playerPose({ ...base, groundSpeed: 0, walkPhase: 1 });
    expect(still.walkAmount).toBe(0);
    expect(still.bodyRoll).toBe(0);
  });
});

describe('câmera orbital', () => {
  test('pitch e zoom têm limites sãos', () => {
    expect(clampOrbitPitch(-5)).toBe(ORBIT_PITCH_MIN);
    expect(clampOrbitPitch(5)).toBe(ORBIT_PITCH_MAX);
    expect(clampOrbitPitch(0.3)).toBe(0.3);
    expect(clampZoom(0.01)).toBe(ZOOM_MIN);
    expect(clampZoom(99)).toBe(ZOOM_MAX);
    expect(clampZoom(1)).toBe(1);
  });
  test('offset volta pra trás pelo menor caminho e zera', () => {
    let yaw = 2.8;
    for (let i = 0; i < 600; i++) yaw = decayOrbitYaw(yaw, 1 / 60);
    expect(yaw).toBe(0);
    // Perto de π volta pelo lado curto (não gira o mundo todo).
    const near = decayOrbitYaw(Math.PI - 0.1, 0.5, 1.6);
    expect(near).toBeGreaterThan(0);
    expect(near).toBeLessThan(Math.PI - 0.1);
    const neg = decayOrbitYaw(-2.4, 0.5);
    expect(neg).toBeGreaterThan(-2.4);
    expect(neg).toBeLessThan(0);
  });
});
