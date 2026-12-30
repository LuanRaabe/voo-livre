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
  clampOrbitPitch, clampZoom, FollowCamera,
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
      if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
  }
  return { last, gestures };
}

describe('idle no chão', () => {
  test('sem gesto antes de ~2,5 s; depois gestos variados com pausas', () => {
    const st = createIdleState(seeded(7));
    run(st, IDLE_START_DELAY - 0.2);
    expect(st.gesture).toBeNull();
    const { gestures } = run(st, 90);
    expect(gestures.size).toBeGreaterThanOrEqual(3); // só gestos do Canvas (build 91)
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
  // THREE mínimo: FollowCamera só usa Vector3 + câmera falsa.
  class V3 {
    constructor(public x = 0, public y = 0, public z = 0) {}
    set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v: V3) { return this.set(v.x, v.y, v.z); }
    lerp(v: V3, t: number) {
      this.x += (v.x - this.x) * t; this.y += (v.y - this.y) * t;
      this.z += (v.z - this.z) * t; return this;
    }
    distanceTo(v: V3) { return Math.hypot(v.x - this.x, v.y - this.y, v.z - this.z); }
  }
  const makeCam = () => {
    (globalThis as any).THREE = { Vector3: V3 };
    const cam = { position: new V3(), fov: 62, lookAt() {}, updateProjectionMatrix() {} };
    return new FollowCamera(cam);
  };
  test('pitch e zoom têm limites sãos', () => {
    expect(clampOrbitPitch(-5)).toBe(ORBIT_PITCH_MIN);
    expect(clampOrbitPitch(5)).toBe(ORBIT_PITCH_MAX);
    expect(clampOrbitPitch(0.3)).toBe(0.3);
    expect(clampZoom(0.01)).toBe(ZOOM_MIN);
    expect(clampZoom(99)).toBe(ZOOM_MAX);
    expect(clampZoom(1)).toBe(1);
  });
  test('ângulo manual persiste voando; só resetOrbit volta pra trás (build 41)', () => {
    const fc = makeCam();
    fc.dragBy(-230, 70); // arrastar: yaw ~1.2, pitch ~0.29
    fc.zoomBy(1.4);
    fc.endDrag();
    const { orbitYaw, orbitPitch, zoom } = fc;
    expect(Math.abs(orbitYaw)).toBeGreaterThan(1);
    expect(orbitPitch).toBeGreaterThan(0.2);
    // 15 s voando, virando (analógico/teclas mudam heading/posição):
    // nenhum auto-retorno pode mexer no offset manual.
    let heading = 0, x = 0, z = 0;
    for (let i = 0; i < 900; i++) {
      heading += 0.9 / 60; x += Math.sin(heading) * 0.3; z += Math.cos(heading) * 0.3;
      fc.update(1 / 60, { x, y: 30, z }, heading, 0.1, 18, false, { now: i / 60 });
    }
    expect(fc.orbitYaw).toBe(orbitYaw);
    expect(fc.orbitPitch).toBe(orbitPitch);
    expect(fc.zoom).toBe(zoom);
    // Toque duplo (resetOrbit) volta pra trás na hora, mesmo voando.
    fc.resetOrbit();
    expect(fc.orbitYaw).toBe(0);
    expect(fc.orbitPitch).toBe(0);
    expect(fc.zoom).toBe(1);
  });
  test('pousado parado não força; ao andar, realinha pras costas (build 42)', () => {
    const fc = makeCam();
    fc.dragBy(-230, 70); // yaw ~1.2, pitch ~0.29
    fc.zoomBy(1.4);
    fc.endDrag();
    const { orbitYaw, orbitPitch, zoom } = fc;
    // 5 s pousado e parado: ângulo arrastado vale, nada puxa.
    for (let i = 0; i < 300; i++)
      fc.update(1 / 60, { x: 0, y: 0.3, z: 0 }, 0, 0, 0, true, { walking: false });
    expect(fc.orbitYaw).toBe(orbitYaw);
    expect(fc.orbitPitch).toBe(orbitPitch);
    // Voltou a andar: converge suave (sem snap no 1º frame) pras
    // costas em ~1 s, pitch padrão de chão, zoom preservado.
    let x = 0;
    fc.update(1 / 60, { x, y: 0.3, z: 0 }, 0, 0, 0, true, { walking: true });
    expect(Math.abs(fc.orbitYaw)).toBeGreaterThan(1); // ainda a caminho
    expect(Math.abs(fc.orbitYaw)).toBeLessThan(Math.abs(orbitYaw));
    for (let i = 0; i < 59; i++) {
      x += 3.4 / 60;
      fc.update(1 / 60, { x, y: 0.3, z: 0 }, 0, 0, 0, true, { walking: true });
    }
    expect(Math.abs(fc.orbitYaw)).toBeLessThan(0.05);
    expect(Math.abs(fc.orbitPitch)).toBeLessThan(0.02);
    expect(fc.zoom).toBe(zoom);
    // Segue andando e virando: continua atrás (yaw ~0).
    let heading = 0;
    for (let i = 0; i < 120; i++) {
      heading += 1.2 / 60;
      fc.update(1 / 60, { x, y: 0.3, z: 0 }, heading, 0, 0, true, { walking: true });
    }
    expect(Math.abs(fc.orbitYaw)).toBeLessThan(0.01);
  });
  test('arrastar no chão vence; soltou andando, realinha (build 42)', () => {
    const fc = makeCam();
    fc.dragBy(300, -60); // yaw ~-1.56 (de frente/lado), pitch ~-0.25
    const { orbitYaw, orbitPitch } = fc;
    // Dedo ainda na tela e andando: o gesto manda, sem briga.
    for (let i = 0; i < 120; i++)
      fc.update(1 / 60, { x: 0, y: 0.3, z: 0 }, 0, 0, 0, true, { walking: true });
    expect(fc.orbitYaw).toBe(orbitYaw);
    expect(fc.orbitPitch).toBe(orbitPitch);
    // Soltou e segue andando: realinha pras costas.
    fc.endDrag();
    for (let i = 0; i < 90; i++)
      fc.update(1 / 60, { x: 0, y: 0.3, z: 0 }, 0, 0, 0, true, { walking: true });
    expect(Math.abs(fc.orbitYaw)).toBeLessThan(0.02);
    expect(Math.abs(fc.orbitPitch)).toBeLessThan(0.01);
  });
  test('realinhamento pega o caminho angular mais curto (build 42)', () => {
    const fc = makeCam();
    fc.orbitYaw = Math.PI * 2 - 0.6; // visualmente -0.6 (quase atrás)
    fc.endDrag();
    fc.update(1 / 60, { x: 0, y: 0.3, z: 0 }, 0, 0, 0, true, { walking: true });
    // Não gira a volta inteira: já está do lado curto, encolhendo.
    expect(fc.orbitYaw).toBeLessThan(0);
    expect(fc.orbitYaw).toBeGreaterThan(-0.6);
  });
  test('walking voando não realinha: voo segue livre (builds 41+42)', () => {
    const fc = makeCam();
    fc.dragBy(-230, 70);
    fc.endDrag();
    const { orbitYaw, orbitPitch } = fc;
    for (let i = 0; i < 600; i++)
      fc.update(1 / 60, { x: 0, y: 30, z: 0 }, i / 60, 0, 18, false, { walking: true });
    expect(fc.orbitYaw).toBe(orbitYaw);
    expect(fc.orbitPitch).toBe(orbitPitch);
  });
});
