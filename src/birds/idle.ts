// Idle + sono do pássaro pousado/nadando (build 8): máquina de
// estados pura, sem Three.js. Sem input por ~2,5 s ele sorteia
// gestos com pesos e pausas naturais (olhar pros lados, coçar
// barriga/costas, levantar uma asa e coçar embaixo, ciscar,
// pulinhos, sacudir as penas, abanar o rabo); qualquer input
// interrompe na hora. Após 120 s parado dorme (encolhe, fecha os
// olhos); input acorda com sustinho. birdModel só desenha a pose.
import type { BirdPose } from './animation';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smoothstep = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
// Envelope entra/sai suave do gesto (0 nas pontas, 1 no meio).
const envelope = (p: number, edge = 0.22) =>
  smoothstep(p / edge) * smoothstep((1 - p) / edge);

export type IdleGesture =
  | 'look' | 'belly' | 'back' | 'underwing' | 'peck' | 'hop' | 'shake' | 'tailwag';

export const IDLE_START_DELAY = 2.5;   // s sem input até o 1º gesto
export const SLEEP_AFTER = 120;        // 2 minutos parado -> dorme

const GESTURES: { id: IdleGesture; weight: number; dur: [number, number]; dryOnly?: boolean }[] = [
  { id: 'look', weight: 3.2, dur: [1.6, 2.6] },
  { id: 'belly', weight: 2.0, dur: [1.8, 2.8] },
  { id: 'back', weight: 2.0, dur: [1.8, 2.8] },
  { id: 'underwing', weight: 1.6, dur: [2.4, 3.4] },
  { id: 'peck', weight: 2.4, dur: [1.4, 2.2], dryOnly: true },
  { id: 'hop', weight: 1.1, dur: [0.55, 0.8], dryOnly: true },
  { id: 'shake', weight: 1.0, dur: [0.9, 1.3] },
  { id: 'tailwag', weight: 1.4, dur: [1.2, 2.0] },
];

export interface IdleState {
  idleTime: number;          // s desde o último input/movimento
  gesture: IdleGesture | null;
  gestureT: number;          // s dentro do gesto atual
  gestureDur: number;
  nextGestureAt: number;     // idleTime em que o próximo gesto pode começar
  side: number;              // -1 esquerda, +1 direita (gesto atual)
  sleeping: boolean;
  sleepBlend: number;        // 0 acordado, 1 dormindo (suavizado)
  wakeHop: number;           // envelope do sustinho ao acordar (decai)
  rng: () => number;
}
export function createIdleState(rng: () => number = Math.random): IdleState {
  return {
    idleTime: 0, gesture: null, gestureT: 0, gestureDur: 0,
    nextGestureAt: IDLE_START_DELAY, side: 1,
    sleeping: false, sleepBlend: 0, wakeHop: 0, rng,
  };
}

export interface IdleContext {
  active: boolean;    // pousado ou nadando (nunca voando/caindo)
  swimming: boolean;  // na água: sem ciscar/pulinho
  hasInput: boolean;  // qualquer comando do jogador neste frame
  canSleep: boolean;  // false com fome crítica etc.
}
export interface IdleStep {
  pose: Partial<BirdPose>;
  sleeping: boolean;
  justWoke: boolean;
  turnRate: number;   // rad/s de giro durante o pulinho
}

function pickGesture(state: IdleState, swimming: boolean): IdleGesture {
  const pool = GESTURES.filter(g => !(swimming && g.dryOnly));
  const total = pool.reduce((a, g) => a + g.weight, 0);
  let roll = state.rng() * total;
  for (const g of pool) { roll -= g.weight; if (roll <= 0) return g.id; }
  return pool[pool.length - 1].id;
}

// Pose parcial do gesto no progresso p (0..1). Oscilações rápidas
// são as "esfregadinhas" do bico nas penas.
function gesturePose(state: IdleState, p: number): { pose: Partial<BirdPose>; turnRate: number } {
  const env = envelope(p);
  const side = state.side;
  const rub = Math.sin(p * Math.PI * 7) * env; // vai-e-vem do bico
  switch (state.gesture) {
    case 'look': {
      // Build 88: olhar de pombo é sacádico — gira de uma vez,
      // SEGURA parado, gira pro outro lado, segura, volta. Nada
      // de varredura contínua de câmera de segurança.
      const yaw = p < 0.10 ? side * smoothstep(p / 0.10)
        : p < 0.42 ? side
        : p < 0.54 ? side * (1 - 2 * smoothstep((p - 0.42) / 0.12))
        : p < 0.86 ? -side
        : -side * (1 - smoothstep((p - 0.86) / 0.14));
      const tilt = 0.34 * env * Math.sign(yaw || side)
        * (Math.abs(yaw) > 0.85 ? 1 : 0.3);
      return { pose: { headYaw: clamp(yaw, -1, 1) * 1.12, headTilt: tilt }, turnRate: 0 };
    }
    case 'belly':
      return { pose: {
        headDrop: 0.42 * env, headReach: -0.20 * env,
        headLook: 0.95 * env, headYaw: rub * 0.22, headTilt: rub * 0.3,
        bodyPitch: 0.18 * env,
      }, turnRate: 0 };
    case 'back':
      return { pose: {
        headYaw: side * 1.95 * env, headDrop: 0.16 * env,
        headReach: -0.26 * env, headLook: 0.62 * env + rub * 0.2,
        headTilt: side * 0.5 * env, bodyRoll: side * 0.1 * env,
      }, turnRate: 0 };
    case 'underwing': {
      // Asa levanta, cabeça entra embaixo, fecha e sacode no fim.
      const lift = envelope(p, 0.3);
      const shake = p > 0.82 ? Math.sin(p * Math.PI * 22) * (1 - p) * 2.2 : 0;
      return { pose: {
        wingLiftL: side < 0 ? lift : 0, wingLiftR: side > 0 ? lift : 0,
        headYaw: side * 1.35 * env, headDrop: 0.30 * env,
        headReach: -0.16 * env, headLook: 0.58 * env + rub * 0.18,
        headTilt: side * 0.65 * env, bodyRoll: -side * 0.14 * env,
        shake: clamp(shake, -1, 1) * 0.7,
      }, turnRate: 0 };
    }
    case 'peck': {
      // 2-4 bicadas: picos de peck + passinho de ajuste entre elas.
      const pecks = 3;
      const cycle = (p * pecks) % 1;
      // Build 88: golpe rápido, segurada no chão, volta lenta
      // (pose "ciscando": bico no chão, cauda levantada).
      const hit = cycle < 0.32 ? smoothstep(cycle / 0.32)
        : cycle < 0.48 ? 1
        : 1 - smoothstep((cycle - 0.48) / 0.52);
      return { pose: {
        peck: hit * envelope(p, 0.12), headLook: hit * 0.95,
        legStep: Math.sin(p * Math.PI * pecks) * 0.35 * env,
        bodyPitch: -0.24 * hit, tailPitch: 0.42 * hit,
        headReach: 0.10 * hit,
      }, turnRate: 0 };
    }
    case 'hop': {
      const air = Math.sin(Math.PI * p);
      return { pose: {
        hop: air, crouch: Math.max(0, 1 - p * 5) * 0.7 + Math.max(0, (p - 0.85) * 6) * 0.5,
        fold: 1 - air * 0.55, flapAmount: air * 0.55, flapRate: 2.2,
        tailSpread: 0.55 + air * 0.4, legs: 1,
      }, turnRate: side * air * 1.5 };
    }
    case 'shake':
      return { pose: {
        shake: Math.sin(p * Math.PI * 16) * env,
        fluff: env * 0.9, headYaw: Math.sin(p * Math.PI * 16 + 0.6) * 0.3 * env,
        tailWag: Math.sin(p * Math.PI * 12) * env,
      }, turnRate: 0 };
    case 'tailwag':
      return { pose: {
        tailWag: Math.sin(p * Math.PI * 6) * env,
        headYaw: side * 0.35 * env, bodyPitch: 0.1 * env,
      }, turnRate: 0 };
    default:
      return { pose: {}, turnRate: 0 };
  }
}

export function stepIdle(state: IdleState, dt: number, ctx: IdleContext): IdleStep {
  let justWoke = false;
  // Interrupção imediata: input, sair do chão/água ou susto.
  if (!ctx.active || ctx.hasInput) {
    if (state.sleeping && ctx.hasInput) { justWoke = true; state.wakeHop = 1; }
    state.sleeping = false;
    state.idleTime = 0;
    state.gesture = null;
    state.gestureT = 0;
    state.nextGestureAt = IDLE_START_DELAY;
  } else {
    state.idleTime += dt;
    if (!state.sleeping && ctx.canSleep && state.idleTime >= SLEEP_AFTER) {
      state.sleeping = true;
      state.gesture = null;
    }
    if (!state.sleeping) {
      if (state.gesture) {
        state.gestureT += dt;
        if (state.gestureT >= state.gestureDur) {
          state.gesture = null;
          state.gestureT = 0;
          // Pausa natural entre gestos (1,2-3,6 s).
          state.nextGestureAt = state.idleTime + 1.2 + state.rng() * 2.4;
        }
      } else if (state.idleTime >= state.nextGestureAt) {
        state.gesture = pickGesture(state, ctx.swimming);
        const def = GESTURES.find(g => g.id === state.gesture)!;
        state.gestureDur = def.dur[0] + state.rng() * (def.dur[1] - def.dur[0]);
        state.gestureT = 0;
        state.side = state.rng() < 0.5 ? -1 : 1;
      }
    }
  }
  // Blend do sono entra/sai em ~1,2 s; sustinho de acordar decai.
  const target = state.sleeping ? 1 : 0;
  state.sleepBlend += clamp(target - state.sleepBlend, -dt / 0.55, dt / 1.2);
  state.wakeHop = Math.max(0, state.wakeHop - dt / 0.42);

  let pose: Partial<BirdPose> = {};
  let turnRate = 0;
  if (state.gesture && !state.sleeping) {
    const p = clamp(state.gestureT / state.gestureDur, 0, 1);
    ({ pose, turnRate } = gesturePose(state, p));
  }
  if (state.sleepBlend > 0.001) {
    const s = state.sleepBlend;
    // Build 88 (pose "dormindo"): cabeça recolhida pra trás e pro
    // lado, enterrada no ombro/asa, corpo afofado e baixo.
    pose = { ...pose, sleep: s, eyeClose: s, fluff: Math.max(pose.fluff ?? 0, s * 0.95),
      headDrop: (pose.headDrop ?? 0) + s * 0.22, headReach: (pose.headReach ?? 0) - s * 0.24,
      headYaw: (pose.headYaw ?? 0) + s * 1.25 * state.side,
      headTilt: (pose.headTilt ?? 0) + s * 0.45 * state.side,
      bodyPitch: (pose.bodyPitch ?? 0) + s * 0.14,
      tailPitch: (pose.tailPitch ?? 0) - s * 0.18,
      headLook: Math.max(pose.headLook ?? 0, s * 0.8) };
  }
  if (state.wakeHop > 0) {
    const air = Math.sin(Math.PI * (1 - state.wakeHop));
    pose = { ...pose, hop: Math.max(pose.hop ?? 0, air * 0.8),
      fold: Math.min(pose.fold ?? 1, 1 - air * 0.5), flapAmount: Math.max(pose.flapAmount ?? 0, air * 0.6),
      flapRate: 2.3, eyeClose: 0 };
  }
  return { pose, sleeping: state.sleeping, justWoke, turnRate };
}

// Força o sono (teste/probe): pula o relógio de idle pra 120 s.
export function forceSleep(state: IdleState) {
  state.idleTime = SLEEP_AFTER;
  state.gesture = null;
}
