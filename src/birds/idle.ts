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
  | 'look' | 'belly' | 'back' | 'underwing' | 'peck' | 'hop' | 'shake' | 'tailwag'
  // Build 89 (Gemini): canto e banho; look refeito no olhar alerta dele.
  | 'sing' | 'bath';

export const IDLE_START_DELAY = 2.5;   // s sem input até o 1º gesto
export const SLEEP_AFTER = 120;        // 2 minutos parado -> dorme

const GESTURES: { id: IdleGesture; weight: number; dur: [number, number];
                  dryOnly?: boolean; wetOnly?: boolean }[] = [
  { id: 'look', weight: 3.2, dur: [2.3, 3.45] },
  { id: 'sing', weight: 1.8, dur: [2.4, 3.6] },
  // Banho só na água (gaivota nadando): sacode e respinga.
  { id: 'bath', weight: 2.6, dur: [2.2, 3.2], wetOnly: true },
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
  const pool = GESTURES.filter(g => swimming ? !g.dryOnly : !g.wetOnly);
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
      // Olhar alerta do Gemini: corpo parado, cabeça pula entre
      // posições discretas (lado, cima-lado, outro lado, cima, frente)
      // a cada ~1,15 s — a suavização do modelo faz o salto seco.
      const steps: [number, number, number][] = [ // yaw, headUp, tilt
        [0.78, 0.12, -0.14], [0.32, 0.85, -0.18], [-0.78, 0.18, 0.14],
        [-0.24, 1, 0.12], [0, 0.45, 0.08],
      ];
      const idx = Math.min(steps.length - 1,
        Math.floor(p * state.gestureDur / 1.15) % steps.length);
      const [yaw, up, tilt] = steps[idx];
      const k = envelope(p, 0.07);
      return { pose: {
        headYaw: side * yaw * k, headUp: up * k,
        headTilt: side * tilt * k, headReach: 0.04 * k,
      }, turnRate: 0 };
    }
    case 'sing': {
      // Canto do Gemini: peito estufado, cabeça erguida, bico
      // abrindo no trinado; notinhas sobem (modelo desenha).
      const trill = Math.sin(p * state.gestureDur * Math.PI * 2 * 2.9);
      const phrase = 0.5 + 0.5 * Math.sin(p * Math.PI * 2 * 0.72);
      const noteOpen = Math.max(0, trill) * (0.45 + 0.55 * phrase) * env;
      return { pose: {
        sing: env, beakOpen: noteOpen,
        headUp: env * (0.72 + noteOpen * 0.28),
        headYaw: Math.sin(p * Math.PI * 3.1) * 0.18 * env,
        headTilt: Math.sin(p * Math.PI * 4.4) * 0.07 * env,
        headReach: 0.05 * env, fluff: env * (0.35 + phrase * 0.3),
        bodyPitch: -0.06 * env, tailSpread: 0.18 + phrase * 0.08 * env,
        eyeClose: env * 0.18,
      }, turnRate: 0 };
    }
    case 'bath': {
      // Banho do Gemini: sacudida do corpo todo, asas meio abertas
      // batendo rápido e respingando (gotas no modelo).
      const t = p * state.gestureDur;
      const burst = (0.55 + 0.45 * Math.sin(t * 2.4)) * env;
      return { pose: {
        bath: env, shake: Math.sin(t * 29) * burst,
        bodyRoll: Math.sin(t * 29) * 0.24 * burst,
        fluff: 0.55 * burst + 0.2 * env,
        fold: 1 - 0.48 * env, flapAmount: 0.85 * env, flapRate: 2.7,
        tailSpread: 0.55 + Math.sin(t * 22) * 0.22 * env,
        tailLift: 0.3 * env,
        headYaw: Math.sin(t * 18) * 0.18 * env,
        headTilt: Math.sin(t * 30 + 0.4) * 0.28 * burst,
        crouch: 0.3 * env,
      }, turnRate: 0 };
    }
    case 'belly':
      return { pose: {
        headDrop: 0.34 * env, headReach: -0.16 * env,
        headLook: 0.95 * env, headYaw: rub * 0.22, headTilt: rub * 0.3,
        bodyPitch: 0.18 * env,
      }, turnRate: 0 };
    case 'back':
      return { pose: {
        headYaw: side * 2.15 * env, headDrop: 0.1 * env,
        headReach: -0.2 * env, headLook: 0.55 * env + rub * 0.18,
        headTilt: side * 0.5 * env, bodyRoll: side * 0.1 * env,
      }, turnRate: 0 };
    case 'underwing': {
      // Asa levanta, cabeça entra embaixo, fecha e sacode no fim.
      const lift = envelope(p, 0.3);
      const shake = p > 0.82 ? Math.sin(p * Math.PI * 22) * (1 - p) * 2.2 : 0;
      return { pose: {
        wingLiftL: side < 0 ? lift : 0, wingLiftR: side > 0 ? lift : 0,
        headYaw: side * 1.15 * env, headDrop: 0.22 * env,
        headReach: -0.1 * env, headLook: 0.5 * env + rub * 0.15,
        headTilt: side * 0.65 * env, bodyRoll: -side * 0.14 * env,
        shake: clamp(shake, -1, 1) * 0.7,
      }, turnRate: 0 };
    }
    case 'peck': {
      // 2-4 bicadas: picos de peck + passinho de ajuste entre elas.
      const pecks = 3;
      const cycle = (p * pecks) % 1;
      const hit = Math.pow(Math.sin(Math.PI * clamp(cycle, 0, 1)), 1.6);
      return { pose: {
        peck: hit * envelope(p, 0.12), headLook: hit * 0.9,
        legStep: Math.sin(p * Math.PI * pecks) * 0.35 * env,
        bodyPitch: -0.12 * hit,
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
    pose = { ...pose, sleep: s, eyeClose: s, fluff: Math.max(pose.fluff ?? 0, s * 0.85),
      headDrop: (pose.headDrop ?? 0) + s * 0.17, headReach: (pose.headReach ?? 0) - s * 0.2,
      headYaw: (pose.headYaw ?? 0) + s * 0.9 * state.side, headLook: Math.max(pose.headLook ?? 0, s * 0.55) };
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
