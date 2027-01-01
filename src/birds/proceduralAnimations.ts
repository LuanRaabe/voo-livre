// Animações das aves do Procedural (build 91): port fiel do
// updateBird() do Canvas que o Luan mandou
// (referencias/aves-procedural-animacoes-original.html), estado por
// estado — idle, walk, peck, takeoff, fly, land, sleep, bath,
// sing, poop, poopFly, dive, flare, startle, bank, look — com
// as poses, os tempos e as frequências dele.
//
// Diagnóstico do Luan (30/12): "vc não pegou as animações dele,
// vc está usando as antigas". Era verdade: a build 87 trouxe a
// GEOMETRIA do Procedural, mas quem dirigia era a BirdPose antiga
// do jogo (animation.ts), e a build 89 só mapeou as 7 novas por
// cima dela. Aqui é o contrário: quem manda na ave é este
// módulo; o jogo só diz EM QUE estado ela está (voando, pousada,
// freando, mergulhando...) e com que intensidade, e a pose que
// sai é a do Canvas, sem reaproveitar campo nenhum da pose
// antiga. A única adaptação é o referencial vertical: no Canvas
// a ave sobe até cruiseH=2,0 na tela; no jogo a altitude é da
// física, então o frame devolve targetY e refY (a trajetória
// sem heave/agachamento) e o modelo aplica só a diferença.
//
// Frequências: o flapFreq do Canvas é rad/s — pombo 14,5 rad/s
// = 2,31 Hz, corvo 11,2 = 1,78 Hz, gaivota 9,2 = 1,46 Hz. Era
// a batida "mosquito" da build 89: o jogo usava flapHz 5,4 no
// pombo. species.ts agora declara esses Hz.
import type { ProceduralAnimState } from './animation';

export const PROCEDURAL_ANIMATIONS: ProceduralAnimState[] = [
  'idle', 'walk', 'peck', 'takeoff', 'fly', 'land', 'sleep',
  'bath', 'sing', 'poop', 'poopFly', 'dive', 'flare', 'startle',
  'bank', 'look',
];

// flapFreq do SPECIES_CONFIG do Canvas (rad/s) e offset de fase
// por espécie (phaseOffset do createBirdRig).
export const PROCEDURAL_FLAP_FREQ: Record<string, number> = {
  pigeon: 14.5, crow: 11.2, gull: 9.2,
};
export const PROCEDURAL_PHASE_OFFSET: Record<string, number> = {
  pigeon: 0, crow: 1.4, gull: 2.7,
};
// Frequência do passo no walk (rad/s) e do ciclo bater/planar
// do fly (duração + início do planeio), por espécie.
const WALK_FREQ: Record<string, number> = { pigeon: 7.6, crow: 6.2, gull: 5.2 };
const FLY_CYCLE: Record<string, { dur: number; glideStart: number }> = {
  pigeon: { dur: 3.2, glideStart: 0.58 },
  crow: { dur: 4.2, glideStart: 0.48 },
  gull: { dur: 5.4, glideStart: 0.34 },
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

// Solver biomecânico da batida, idêntico ao do Canvas — inclusive
// o invertDirection: voo/decolagem/pouso/curva invertem a fase,
// freada e susto mantêm o sentido original. A build 87 tinha
// portado sem a inversão, o que mudava a dobra em Z de fase.
export interface WingStroke {
  shoulderFlap: number; shoulderSweep: number; shoulderTwist: number;
  elbowFlex: number; wristFlap: number; wristSweep: number;
  wristTwist: number; bodyHeave: number;
}
export function computeAvianStroke(
  phase: number, strokeTilt: number, amp: number, flexAmt: number,
  invertDirection = true,
): WingStroke {
  const p = invertDirection ? -phase : phase;
  const s = Math.sin(p);
  const c = Math.cos(p);
  const lagPhase = p - 0.62;
  const sLag = Math.sin(lagPhase);
  const cLag = Math.cos(lagPhase);
  const upstrokeMask = Math.max(0, Math.min(1, -c));
  return {
    shoulderFlap: s * amp + 0.16,
    shoulderSweep: -c * (0.28 + Math.abs(strokeTilt) * 0.22) + strokeTilt * s * 0.45,
    shoulderTwist: c * 0.26,
    elbowFlex: upstrokeMask * flexAmt * 0.48,
    wristFlap: (sLag - s) * amp * 0.42 - upstrokeMask * flexAmt * 0.22,
    wristSweep: upstrokeMask * flexAmt * 0.34,
    wristTwist: cLag * 0.36,
    bodyHeave: -s * 0.045 * amp,
  };
}
export const zeroStroke = (): WingStroke => ({
  shoulderFlap: 0, shoulderSweep: 0, shoulderTwist: 0, elbowFlex: 0,
  wristFlap: 0, wristSweep: 0, wristTwist: 0, bodyHeave: 0,
});

// Definições das partículas (gotas do banho, penas do susto,
// notinhas do canto, Zzz do sono) — as mesmas do Canvas; o
// modelo cria as malhas a partir daqui e o frame posiciona.
export const DROPLET_DEFS = Array.from({ length: 14 }, (_, i) => ({
  angle: (i / 14) * Math.PI * 2 + (i % 3) * 0.25,
  phase: (i * 0.23) % 1,
  speed: 0.85 + (i % 4) * 0.22,
  height: 0.34 + (i % 3) * 0.14,
}));
export const FEATHER_DEFS = Array.from({ length: 18 }, (_, i) => ({
  angle: (i / 18) * Math.PI * 2 + (i % 3) * 0.2,
  elev: ((i % 5) - 1.4) * 0.28,
  speed: 0.95 + (i % 4) * 0.24,
  spinX: (i % 2 === 0 ? 1 : -1) * (3.2 + (i % 3) * 1.1),
  spinY: (i % 3 === 0 ? 1 : -1) * (2.6 + (i % 4) * 0.9),
  delay: (i % 6) * 0.025,
  scale: 0.85 + (i % 3) * 0.22,
}));
export const NOTE_DEFS = [
  { glyph: '♪', color: '#f59e0b', phase: 0.0, side: -0.22, size: 0.24 },
  { glyph: '♫', color: '#ec4899', phase: 0.34, side: 0.20, size: 0.27 },
  { glyph: '♪', color: '#6366f1', phase: 0.67, side: 0.02, size: 0.22 },
];
export const ZZZ_DEFS = [
  { glyph: 'z', color: '#6366f1', phase: 0.0, size: 0.16, xOff: 0.14 },
  { glyph: 'Z', color: '#4f46e5', phase: 0.33, size: 0.21, xOff: 0.22 },
  { glyph: 'Z', color: '#4338ca', phase: 0.66, size: 0.26, xOff: 0.30 },
];

export interface ParticlePose {
  x: number; y: number; z: number;
  rx: number; ry: number; rz: number;
  scale: number; opacity: number; visible: boolean;
}
const hiddenParticle = (): ParticlePose => ({
  x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 0.01, opacity: 0,
  visible: false,
});

// Pose completa de um instante, nos termos do Canvas.
export interface ProceduralFrame {
  state: ProceduralAnimState;
  targetY: number;  // altura do bodyPivot no referencial do Canvas
  refY: number;     // trajetória sem heave/crouch (ver cabeçalho)
  bodyPitch: number; bodyRoll: number; bodyYaw: number;
  wingOpen: number;
  stroke: WingStroke;
  wingBankTilt: number;
  tailFan: number; tailPitch: number;
  neckRotX: number; neckZ: number; neckY: number;
  headX: number; headY: number; headZ: number;
  beakOpen: number;
  torsoScaleX: number; torsoScaleY: number; torsoScaleZ: number;
  legScale: number;
  lHip: number; lKnee: number; lAnkle: number;
  rHip: number; rKnee: number; rAnkle: number;
  sleeping: boolean;
  droplets: ParticlePose[];
  feathers: ParticlePose[];
  notes: ParticlePose[];
  zzz: ParticlePose[];
  poopDrop: ParticlePose & { sx: number; sy: number; sz: number };
}

export interface ProceduralSpeciesAnim {
  key: string;       // 'pigeon' | 'crow' | 'gull'
  flapAmp: number;
  legLen: number;
  neckHeight: number;
}

// O jogo pode sobrepor o que é dele sem mudar a pose: o progresso
// de uma transição que a física comanda (decolagem/freada/susto),
// o planeio quando o botão manda bater (regra da build 16: botão
// segurado bate sempre — glideBlend 0), a onda da curva vinda do
// banking real e as fases contínuas de batida/passo (pra não
// saltar ao trocar de estado; a frequência continua a do Canvas).
export interface ProceduralAnimOpts {
  progress?: number;    // u 0..1 de takeoff/land/flare/startle/poop
  glideBlend?: number;  // fly: 0 batendo, 1 planando
  bankWave?: number;    // bank/fly: -1..1 vindo do banking do jogo
  flapPhase?: number;   // fase contínua da batida (rad)
  walkPhase?: number;   // fase contínua do passo (rad)
  phaseOffset?: number; // dessincroniza bots (padrão: o da espécie)
}

// updateBird() do Canvas, transcrito. stateTime = tempo no
// estado, globalTime = relógio da ave (os dois avançam juntos,
// como bird.stateTime/bird.globalTime no original).
export function proceduralFrame(
  cfg: ProceduralSpeciesAnim, state: ProceduralAnimState,
  stateTime: number, globalTime: number,
  opts: ProceduralAnimOpts = {},
): ProceduralFrame {
  const s = state;
  const st = stateTime;
  const gt = globalTime;
  const off = opts.phaseOffset ?? PROCEDURAL_PHASE_OFFSET[cfg.key] ?? 0;
  const flapFreq = PROCEDURAL_FLAP_FREQ[cfg.key] ?? 14.5;
  const sY = 0.335 + cfg.legLen; // standingY
  const cruiseH = 2.0;

  let targetY = sY;
  let refY = sY;
  let targetBodyPitch = -0.05;
  let targetBodyRoll = 0;
  let targetBodyYaw = 0;
  let targetWingOpen = 0;
  let wingStroke = zeroStroke();
  let tailFan = 0.05, tailPitch = -0.18;
  let neckRotX = 0, neckZ = 0, neckY = 0;
  let headX = 0, headY = 0, headZ = 0;
  let beakOpen = 0;
  let torsoScaleX = 1.0, torsoScaleY = 1.0, torsoScaleZ = 1.0;
  let legScale = 1.0;
  let lHip = 0, lKnee = 0, lAnkle = 0, rHip = 0, rKnee = 0, rAnkle = 0;
  let wingBankTilt = 0;

  const droplets = DROPLET_DEFS.map(hiddenParticle);
  const feathers = FEATHER_DEFS.map(hiddenParticle);
  const notes = NOTE_DEFS.map(hiddenParticle);
  const zzz = ZZZ_DEFS.map(hiddenParticle);
  const poopDrop = { ...hiddenParticle(), sx: 0.85, sy: 1.35, sz: 0.85 };
  const sleeping = s === 'sleep';

  if (s === 'idle') {
    const t = gt + off;
    targetY = sY + Math.sin(t * 2.1) * 0.012;
    targetBodyPitch = -0.05 + Math.sin(t * 2.1) * 0.016;
    tailFan = 0.06;
    tailPitch = -0.16 + Math.sin(t * 2.1 - 0.4) * 0.02;
    headY = Math.sin(t * 0.85) * 0.34;
    headZ = Math.sin(t * 0.55) * 0.07;
    headX = Math.sin(t * 1.3) * 0.05;

  } else if (s === 'walk') {
    const phase = opts.walkPhase ?? st * (WALK_FREQ[cfg.key] ?? 7.6) + off;
    const stepL = Math.sin(phase), stepR = Math.sin(phase + Math.PI);
    const liftL = Math.max(0, Math.cos(phase));
    const liftR = Math.max(0, Math.cos(phase + Math.PI));
    targetY = sY + Math.abs(Math.sin(phase)) * 0.025;
    targetBodyPitch = -0.04 + Math.sin(phase * 2) * 0.04;
    targetBodyRoll = Math.sin(phase) * 0.065;
    targetBodyYaw = Math.sin(phase) * 0.04;
    const bob = Math.sin(phase * 2 - 0.4);
    const bobAmp = cfg.key === 'pigeon' ? 0.24 : 0.11;
    neckRotX = Math.max(0, bob) * bobAmp - 0.03;
    neckZ = Math.max(0, bob) * 0.025;
    headX = -bob * (bobAmp * 0.58) + 0.02;
    tailFan = 0.10;
    tailPitch = -0.16 + Math.sin(phase * 2 + 0.5) * 0.04;
    lHip = -stepL * 0.46 - liftL * 0.24; lKnee = liftL * 0.68; lAnkle = -lHip - lKnee;
    rHip = -stepR * 0.46 - liftR * 0.24; rKnee = liftR * 0.68; rAnkle = -rHip - rKnee;

  } else if (s === 'peck') {
    const tap = Math.sin(st * 7.2 + off);
    const peckPulse = Math.max(0, tap);
    const dip = Math.max(0, Math.sin(st * 3.0 + off)) * 0.12 + 0.88;
    targetY = sY - 0.018;
    targetBodyPitch = 0.19 + peckPulse * 0.035;
    neckRotX = 0.72 + peckPulse * 0.34 * dip;
    neckZ = 0.055;
    neckY = -0.065 - peckPulse * 0.04;
    headX = 0.30 + peckPulse * 0.26 * dip;
    headY = Math.sin(st * 1.4 + off) * 0.12;
    tailFan = 0.12;
    lHip = -0.19; lKnee = 0.08; lAnkle = 0.11;
    rHip = -0.19; rKnee = 0.08; rAnkle = 0.11;

  } else if (s === 'takeoff') {
    const duration = 1.65;
    const u = clamp(opts.progress ?? st / duration, 0, 1);
    if (u < 0.24) {
      const c = easeInOutSine(u / 0.24);
      targetY = lerp(sY, sY - 0.16, c);
      refY = sY;
      targetBodyPitch = lerp(-0.05, -0.34, c);
      targetWingOpen = lerp(0, 0.85, c);
      wingStroke.shoulderFlap = lerp(0, 0.78, c);
      wingStroke.shoulderSweep = -0.22 * c;
      wingStroke.shoulderTwist = 0.15 * c;
      tailFan = lerp(0.08, 0.92, c);
      tailPitch = lerp(-0.16, 0.32, c);
      lHip = -0.45 * c; lKnee = 0.85 * c; lAnkle = -0.4 * c;
      rHip = lHip; rKnee = lKnee; rAnkle = lAnkle;
    } else {
      const climb = easeOutCubic((u - 0.24) / 0.76);
      const flapPhase = opts.flapPhase
        ?? (st - 0.24 * duration) * (flapFreq * 1.48) + off;
      wingStroke = computeAvianStroke(flapPhase, -0.82, cfg.flapAmp * 1.08, 0.95);
      refY = lerp(sY - 0.16, cruiseH, climb);
      targetY = refY + wingStroke.bodyHeave * 1.4;
      targetBodyPitch = lerp(-0.48, 0.08, climb);
      targetWingOpen = 1.0;
      tailFan = lerp(1.0, 0.72, climb);
      tailPitch = lerp(0.30, 0.04, climb);
      const tuck = clamp(climb * 1.35, 0, 1);
      lHip = lerp(-0.1, 1.52, tuck); lKnee = lerp(0.2, 0.10, tuck); lAnkle = lerp(0, 1.08, tuck);
      rHip = lHip; rKnee = lKnee; rAnkle = lAnkle;
      neckRotX = 0.82 * climb;
      neckZ = lerp(0.05, 0.16, climb);
      neckY = -wingStroke.bodyHeave * 0.8 - 0.08 * climb;
      headX = -targetBodyPitch - neckRotX * 0.94;
    }

  } else if (s === 'fly') {
    // Mistura natural de bater asas e planar (ritmo por espécie);
    // com glideBlend do jogo, quem manda é o botão/envelope.
    const cycle = FLY_CYCLE[cfg.key] ?? FLY_CYCLE.pigeon;
    const u = ((st + off * 0.45) % cycle.dur) / cycle.dur;
    const trans = 0.08;
    let glideBlend = 0;
    if (u >= cycle.glideStart && u < cycle.glideStart + trans) {
      glideBlend = easeInOutSine((u - cycle.glideStart) / trans);
    } else if (u >= cycle.glideStart + trans && u < 1 - trans) {
      glideBlend = 1;
    } else if (u >= 1 - trans) {
      glideBlend = 1 - easeInOutSine((u - (1 - trans)) / trans);
    }
    if (opts.glideBlend !== undefined) glideBlend = clamp(opts.glideBlend, 0, 1);

    const flapPhase = opts.flapPhase ?? st * flapFreq + off;
    const activeStroke = computeAvianStroke(flapPhase, -0.24, cfg.flapAmp, 0.85, true);
    const glideDihedral = (cfg.key === 'gull' ? 0.24 : 0.18)
      + Math.sin(gt * 1.8 + off) * 0.03;
    wingStroke = {
      shoulderFlap: lerp(activeStroke.shoulderFlap, glideDihedral, glideBlend),
      shoulderSweep: lerp(activeStroke.shoulderSweep, -0.04, glideBlend),
      shoulderTwist: lerp(activeStroke.shoulderTwist, 0.04, glideBlend),
      elbowFlex: lerp(activeStroke.elbowFlex, 0.02, glideBlend),
      wristFlap: lerp(activeStroke.wristFlap,
        -0.03 + Math.sin(gt * 2.1 + off) * 0.025, glideBlend),
      wristSweep: lerp(activeStroke.wristSweep, 0.0, glideBlend),
      wristTwist: lerp(activeStroke.wristTwist, 0.0, glideBlend),
      bodyHeave: lerp(activeStroke.bodyHeave,
        Math.sin(gt * 1.3 + off) * 0.015, glideBlend),
    };
    const climbArc = Math.sin(u * Math.PI) * (cfg.key === 'pigeon' ? 0.16 : 0.22);
    refY = cruiseH + climbArc * (1 - glideBlend * 0.35);
    targetY = refY + wingStroke.bodyHeave * 1.4;
    targetBodyPitch = lerp(0.08 + Math.sin(flapPhase - 0.4) * 0.04, 0.03, glideBlend);
    targetBodyRoll = Math.sin(gt * 1.05 + off) * lerp(0.07, 0.15, glideBlend);
    if (opts.bankWave !== undefined) {
      // Banking real do jogo por cima do balanço de vida do fly.
      targetBodyRoll += opts.bankWave * 0.62;
      wingBankTilt = opts.bankWave * 0.24;
    }
    targetWingOpen = 1.0;
    tailFan = lerp(0.68, 0.86, glideBlend) + Math.sin(gt * 2.0 + off) * 0.05;
    tailPitch = lerp(0.04 + Math.sin(flapPhase + 0.5) * 0.04, 0.06, glideBlend);
    lHip = 1.52; lKnee = 0.10; lAnkle = 1.08;
    rHip = 1.52; rKnee = 0.10; rAnkle = 1.08;
    neckRotX = 0.88;
    neckZ = 0.16;
    neckY = -wingStroke.bodyHeave * 0.9 - 0.09;
    headX = -targetBodyPitch - neckRotX * 0.95;
    headY = Math.sin(gt * 1.1 + off) * 0.09;

  } else if (s === 'land') {
    const duration = 1.75;
    const u = clamp(opts.progress ?? st / duration, 0, 1);
    if (u < 0.72) {
      const d = easeInOutSine(u / 0.72);
      const flapPhase = opts.flapPhase ?? st * (flapFreq * 1.32) + off;
      wingStroke = computeAvianStroke(flapPhase, 0.34,
        lerp(cfg.flapAmp * 1.05, 0.65, d), 0.72);
      refY = lerp(cruiseH, sY, d);
      targetY = refY + wingStroke.bodyHeave * (1 - d);
      targetBodyPitch = lerp(0.06, -0.58, Math.sin(d * Math.PI * 0.85));
      targetWingOpen = 1.0;
      tailFan = lerp(0.6, 1.0, Math.sin(d * Math.PI * 0.9));
      tailPitch = lerp(0.04, 0.48, Math.sin(d * Math.PI * 0.9));
      const reach = clamp((d - 0.15) / 0.65, 0, 1);
      lHip = lerp(1.52, -0.56, reach); lKnee = lerp(0.10, 0.16, reach); lAnkle = lerp(1.08, 0.24, reach);
      rHip = lHip; rKnee = lKnee; rAnkle = lAnkle;
      neckRotX = lerp(0.84, 0.08, d);
      neckZ = lerp(0.14, 0.02, d);
      neckY = -wingStroke.bodyHeave * 0.6 - 0.05 * (1 - d);
      headX = -targetBodyPitch * 0.72 - neckRotX * 0.8;
    } else {
      const k = easeOutCubic((u - 0.72) / 0.28);
      refY = sY;
      targetY = sY - Math.sin(k * Math.PI) * 0.08;
      targetBodyPitch = lerp(-0.3, -0.05, k);
      targetWingOpen = lerp(0.85, 0.0, k);
      wingStroke.shoulderFlap = lerp(0.45, 0.0, k);
      tailFan = lerp(0.7, 0.06, k);
      tailPitch = lerp(0.2, -0.16, k);
      lHip = lerp(-0.28, 0, k); lKnee = lerp(0.45, 0, k); lAnkle = lerp(-0.18, 0, k);
      rHip = lHip; rKnee = lKnee; rAnkle = lAnkle;
    }

  } else if (s === 'sleep') {
    const breathe = Math.sin(gt * 1.5 + off);
    targetY = 0.28 + breathe * 0.007;
    refY = sY;
    targetBodyPitch = 0.04;
    neckRotX = -0.18; neckZ = -0.04; neckY = -0.05;
    headY = 0.68; headX = 0.28 + breathe * 0.025; headZ = -0.18;
    tailFan = 0.06; tailPitch = -0.08;
    legScale = 0.1;
    ZZZ_DEFS.forEach((d, i) => {
      const u = (gt * 0.48 + d.phase + off * 0.15) % 1;
      const fade = u < 0.2 ? u / 0.2 : u > 0.72 ? (1 - u) / 0.28 : 1;
      zzz[i] = {
        x: d.xOff + Math.sin(u * Math.PI * 2) * 0.055 + u * 0.14,
        y: 0.72 + u * 0.62, z: 0.24, rx: 0, ry: 0, rz: 0,
        scale: d.size * (0.75 + u * 0.45), opacity: fade * 0.92,
        visible: true,
      };
    });

  } else if (s === 'bath') {
    const t = gt + off;
    const shakeBurst = 0.55 + 0.45 * Math.sin(t * 2.4);
    const bathKnee = 0.34;
    const bathLegDrop = (0.14 + cfg.legLen - 0.005) * (1 - Math.cos(bathKnee));
    targetY = sY - bathLegDrop;
    targetBodyPitch = 0.04 + Math.sin(t * 18) * 0.035;
    targetBodyRoll = Math.sin(t * 29) * 0.24 * shakeBurst;
    targetBodyYaw = Math.sin(t * 25 + 0.5) * 0.15 * shakeBurst;
    const fluff = 1 + 0.065 * shakeBurst;
    torsoScaleX = fluff;
    torsoScaleY = 1 + 0.04 * shakeBurst;
    torsoScaleZ = 1 + 0.03 * shakeBurst;
    targetWingOpen = 0.42 + 0.12 * shakeBurst;
    wingStroke.shoulderFlap = Math.sin(-t * 32) * 0.55 + 0.12;
    wingStroke.shoulderSweep = Math.sin(-t * 16) * 0.14;
    wingStroke.shoulderTwist = Math.cos(-t * 32) * 0.22;
    wingStroke.wristFlap = Math.sin(-t * 32 - 0.6) * 0.48;
    wingStroke.elbowFlex = 0.25;
    tailFan = 0.55 + Math.sin(t * 22) * 0.22;
    tailPitch = -0.08 + Math.sin(t * 26) * 0.12;
    neckRotX = 0.10;
    headX = -0.05 + Math.sin(t * 26) * 0.08;
    headZ = Math.sin(t * 30 + 0.4) * 0.28 * shakeBurst;
    headY = Math.sin(t * 18) * 0.18;
    lHip = -bathKnee - targetBodyPitch; lKnee = bathKnee * 2; lAnkle = -bathKnee;
    rHip = lHip; rKnee = lKnee; rAnkle = lAnkle;
    DROPLET_DEFS.forEach((d, i) => {
      const u = (gt * d.speed + d.phase + off * 0.3) % 1;
      const r = 0.26 + u * 0.92;
      const y = sY + 0.05 + Math.sin(u * Math.PI) * d.height - u * u * 0.36;
      const sc = Math.sin(u * Math.PI) * (0.7 + 0.6 * shakeBurst);
      droplets[i] = {
        x: Math.cos(d.angle) * r, y: Math.max(0.03, y),
        z: Math.sin(d.angle) * r,
        rx: gt * 4 + d.phase * 5, ry: gt * 3, rz: 0,
        scale: Math.max(0.01, sc), opacity: 0.85, visible: true,
      };
    });

  } else if (s === 'sing') {
    const t = gt + off;
    const noteFreq = cfg.key === 'crow' ? 3.2 : cfg.key === 'gull' ? 2.6 : 5.8;
    const trill = Math.sin(t * noteFreq);
    const phrase = 0.5 + 0.5 * Math.sin(t * 1.45);
    const noteOpen = Math.max(0, trill) * (0.45 + 0.55 * phrase);
    targetY = sY + 0.004;
    targetBodyPitch = -0.08 - phrase * 0.02;
    const puff = 0.045 + 0.035 * phrase + 0.015 * noteOpen;
    torsoScaleX = 1 + puff;
    torsoScaleY = 1 + puff * 0.55;
    torsoScaleZ = 1 + puff * 0.65;
    neckRotX = -0.34 - noteOpen * 0.16;
    neckY = 0.055 + noteOpen * 0.018;
    neckZ = -0.025;
    headX = -0.30 - noteOpen * 0.18;
    headY = Math.sin(t * 1.4) * 0.18;
    headZ = Math.sin(t * 2.2) * 0.07;
    beakOpen = noteOpen * (cfg.key === 'crow' ? 0.50 : 0.40);
    tailFan = 0.18 + phrase * 0.08;
    tailPitch = -0.18 - noteOpen * 0.03;
    wingStroke.shoulderFlap = noteOpen * 0.04;
    NOTE_DEFS.forEach((d, i) => {
      const u = (gt * 0.72 + d.phase + off * 0.2) % 1;
      const headBaseY = sY + 0.66 + (cfg.neckHeight - 0.34) * 0.45;
      const fade = u < 0.18 ? u / 0.18 : u > 0.72 ? (1 - u) / 0.28 : 1;
      notes[i] = {
        x: d.side + Math.sin(u * Math.PI * 2.2 + d.phase * 5) * 0.11,
        y: headBaseY + u * 0.68,
        z: 0.32 + Math.cos(u * Math.PI * 2) * 0.04,
        rx: 0, ry: 0, rz: 0,
        scale: d.size * (0.78 + Math.sin(u * Math.PI) * 0.34),
        opacity: fade * 0.96, visible: true,
      };
    });

  } else if (s === 'poop') {
    const cycle = 2.0;
    const u = opts.progress ?? ((st + off * 0.25) % cycle) / cycle;
    let crouch = 0;
    if (u > 0.12 && u < 0.62) crouch = Math.sin(((u - 0.12) / 0.50) * Math.PI);
    const poopBend = crouch * 0.62;
    const poopLegDrop = (0.14 + cfg.legLen - 0.005) * (1 - Math.cos(poopBend));
    targetY = sY - poopLegDrop;
    targetBodyPitch = -0.05 + crouch * 0.20;
    tailPitch = -0.16 + crouch * 0.62;
    tailFan = 0.08 + crouch * 0.46;
    neckRotX = crouch * 0.10;
    headX = -crouch * 0.08;
    headY = Math.sin(gt * 2.0 + off) * 0.16;
    lHip = -poopBend - targetBodyPitch; lKnee = poopBend * 2; lAnkle = -poopBend;
    rHip = lHip; rKnee = lKnee; rAnkle = lAnkle;
    if (u > 0.34 && u < 0.78) {
      const du = (u - 0.34) / 0.44;
      const flatten = du > 0.82 ? 1 + (du - 0.82) * 3.2 : 1;
      poopDrop.visible = true;
      poopDrop.x = 0;
      poopDrop.y = lerp(sY - 0.24, 0.02, du * du);
      poopDrop.z = -0.44;
      poopDrop.sx = 0.85 * flatten;
      poopDrop.sy = 1.35 / flatten;
      poopDrop.sz = 0.85 * flatten;
      poopDrop.opacity = 0.92;
    }

  } else if (s === 'poopFly') {
    const flapPhase = opts.flapPhase ?? st * flapFreq + off;
    wingStroke = computeAvianStroke(flapPhase, -0.24, cfg.flapAmp, 0.85, true);
    refY = cruiseH + Math.sin(gt * 1.5 + off) * 0.08;
    targetY = refY + wingStroke.bodyHeave * 1.4;
    targetBodyPitch = 0.08 + Math.sin(flapPhase - 0.4) * 0.04;
    targetBodyRoll = Math.sin(gt * 1.05 + off) * 0.07;
    if (opts.bankWave !== undefined) targetBodyRoll += opts.bankWave * 0.62;
    targetWingOpen = 1.0;
    const cycle = 1.95;
    const u = opts.progress ?? ((st + off * 0.25) % cycle) / cycle;
    const lift = (u > 0.12 && u < 0.52)
      ? Math.sin(((u - 0.12) / 0.40) * Math.PI) : 0;
    tailFan = 0.72 + lift * 0.22;
    tailPitch = 0.04 + lift * 0.42;
    lHip = 1.52; lKnee = 0.10; lAnkle = 1.08;
    rHip = 1.52; rKnee = 0.10; rAnkle = 1.08;
    neckRotX = 0.88;
    neckZ = 0.16;
    neckY = -wingStroke.bodyHeave * 0.9 - 0.09;
    headX = -targetBodyPitch - neckRotX * 0.95;
    headY = Math.sin(gt * 1.1 + off) * 0.08;
    if (u > 0.26 && u < 0.84) {
      const du = (u - 0.26) / 0.58;
      const flatten = du > 0.86 ? 1 + (du - 0.86) * 3.5 : 1;
      poopDrop.visible = true;
      poopDrop.x = 0;
      poopDrop.y = lerp(cruiseH - 0.20, 0.02, du * du);
      poopDrop.z = -0.44 - du * 0.72;
      poopDrop.sx = 0.85 * flatten;
      poopDrop.sy = 1.35 / flatten;
      poopDrop.sz = 0.85 * flatten;
      poopDrop.opacity = 0.92;
    }

  } else if (s === 'dive') {
    const t = gt + off;
    refY = cruiseH + 0.18 + Math.sin(t * 2.2) * 0.08;
    targetY = refY;
    targetBodyPitch = 0.94 + Math.sin(t * 14) * 0.022;
    targetBodyRoll = Math.sin(t * 6.5) * 0.04;
    targetWingOpen = 0.05;
    wingStroke.shoulderSweep = -0.25;
    tailFan = 0.02;
    tailPitch = -0.04;
    neckRotX = 0.95;
    neckZ = 0.17;
    neckY = -0.10;
    headX = -0.92;
    lHip = 1.56; lKnee = 0.06; lAnkle = 1.12;
    rHip = 1.56; rKnee = 0.06; rAnkle = 1.12;

  } else if (s === 'flare') {
    // Freada: mantém o sentido ORIGINAL da batida (invert=false).
    const cycle = 2.05;
    const u = clamp(opts.progress ?? ((st + off * 0.2) % cycle) / cycle, 0, 1);
    if (u < 0.78) {
      const d = easeOutCubic(u / 0.78);
      const flapPhase = opts.flapPhase ?? st * (flapFreq * 1.55) + off;
      wingStroke = computeAvianStroke(flapPhase, 0.68, cfg.flapAmp * 1.18, 0.78, false);
      refY = lerp(cruiseH * 1.05, sY + 0.02, d);
      targetY = refY + wingStroke.bodyHeave * (1 - d) * 0.6;
      targetBodyPitch = lerp(-0.18, -0.82,
        Math.sin(clamp(d * 1.05, 0, 1) * Math.PI * 0.72));
      targetWingOpen = 1.0;
      tailFan = 1.0;
      tailPitch = lerp(0.18, 0.64, d);
      const reach = easeOutCubic(clamp(u / 0.48, 0, 1));
      lHip = lerp(1.3, -0.78, reach); lKnee = lerp(0.15, 0.14, reach); lAnkle = lerp(0.85, 0.38, reach);
      rHip = lHip; rKnee = lKnee; rAnkle = lAnkle;
      neckRotX = lerp(0.55, 0.08, d);
      neckZ = lerp(0.09, 0.01, d);
      headX = -targetBodyPitch * 0.78 - neckRotX * 0.85;
    } else {
      const rec = easeInOutSine((u - 0.78) / 0.22);
      refY = sY;
      targetY = lerp(sY - 0.08, sY, rec);
      targetBodyPitch = lerp(-0.42, -0.05, rec);
      targetWingOpen = lerp(0.75, 0.0, rec);
      wingStroke.shoulderFlap = lerp(0.35, 0.0, rec);
      tailFan = lerp(0.85, 0.10, rec);
      tailPitch = lerp(0.35, -0.16, rec);
      lHip = lerp(-0.32, 0, rec); lKnee = lerp(0.52, 0, rec); lAnkle = lerp(-0.20, 0, rec);
      rHip = lHip; rKnee = lKnee; rAnkle = lAnkle;
    }

  } else if (s === 'startle') {
    // Susto: variante da freada, sentido original, penas voando.
    const cycle = 2.15;
    const u = clamp(opts.progress ?? ((st + off * 0.15) % cycle) / cycle, 0, 1);
    const recoil = u < 0.45
      ? Math.sin((u / 0.45) * Math.PI * 0.85)
      : Math.max(0, 1 - (u - 0.45) / 0.55);
    const flapPhase = opts.flapPhase ?? st * (flapFreq * 1.85) + off;
    wingStroke = computeAvianStroke(flapPhase, 0.74, cfg.flapAmp * 1.24, 0.86, false);
    refY = cruiseH * 0.88 - recoil * 0.25;
    targetY = refY + wingStroke.bodyHeave * 0.8;
    targetBodyPitch = -0.32 - recoil * 0.58;
    targetBodyRoll = Math.sin(gt * 28 + off) * 0.19 * recoil;
    targetBodyYaw = Math.sin(gt * 20 + off) * 0.14 * recoil;
    targetWingOpen = 1.0;
    tailFan = 1.0;
    tailPitch = 0.58;
    neckRotX = 0.18 - recoil * 0.22;
    headX = 0.12 - recoil * 0.26;
    beakOpen = recoil * 0.44;
    lHip = lerp(0.9, -0.82, recoil); lKnee = 0.24; lAnkle = 0.36;
    rHip = lHip; rKnee = lKnee; rAnkle = lAnkle;
    FEATHER_DEFS.forEach((d, i) => {
      const fu = clamp((u - d.delay) / (0.95 - d.delay), 0, 1);
      if (fu <= 0) return;
      const spread = easeOutCubic(Math.min(1, fu * 1.45)) * (0.45 + d.speed * 0.95);
      const popY = Math.sin(Math.min(1, fu * 2.2) * Math.PI * 0.5)
        * (0.35 + d.elev * 0.65);
      const fade = fu > 0.7 ? 1 - (fu - 0.7) / 0.3 : 1;
      feathers[i] = {
        x: Math.cos(d.angle) * spread + Math.sin(fu * 10 + d.angle) * 0.12,
        y: Math.max(0.04, cruiseH * 0.85 + popY - fu * fu * 1.45),
        z: Math.sin(d.angle) * spread + Math.cos(fu * 9 + d.angle) * 0.10,
        rx: fu * d.spinX, ry: fu * d.spinY,
        rz: Math.sin(fu * 12 + d.angle) * 0.8,
        scale: Math.max(0.01, d.scale * fade), opacity: fade * 0.96,
        visible: true,
      };
    });

  } else if (s === 'bank') {
    const t = gt + off;
    const bankWave = opts.bankWave ?? Math.sin(t * 1.15);
    const flapPhase = opts.flapPhase ?? st * (flapFreq * 0.88) + off;
    wingStroke = computeAvianStroke(flapPhase, -0.18, cfg.flapAmp * 0.34, 0.7);
    wingBankTilt = bankWave * 0.24;
    refY = cruiseH + Math.sin(t * 2.3) * 0.14;
    targetY = refY + wingStroke.bodyHeave * 0.8;
    targetBodyRoll = bankWave * 0.62;
    targetBodyYaw = bankWave * 0.24;
    targetBodyPitch = 0.06 + Math.abs(bankWave) * 0.05;
    targetWingOpen = 1.0;
    tailFan = 0.86;
    tailPitch = 0.08;
    lHip = 1.52; lKnee = 0.10; lAnkle = 1.08;
    rHip = 1.52; rKnee = 0.10; rAnkle = 1.08;
    neckRotX = 0.85;
    neckZ = 0.15;
    neckY = -0.08;
    headX = -targetBodyPitch - neckRotX * 0.94;
    headY = bankWave * 0.26;
    headZ = -bankWave * 0.28;

  } else if (s === 'look') {
    const t = gt + off;
    const step = Math.floor(t / 1.15) % 5;
    targetY = sY;
    targetBodyPitch = -0.05;
    targetBodyRoll = 0;
    targetBodyYaw = 0;
    tailFan = 0.06;
    tailPitch = -0.16;
    neckRotX = -0.08;
    neckY = 0.015;
    if (step === 0) { headY = 0.78; headX = -0.05; headZ = -0.14; }
    else if (step === 1) { headY = 0.32; headX = -0.44; headZ = -0.18; }
    else if (step === 2) { headY = -0.78; headX = -0.08; headZ = 0.14; }
    else if (step === 3) { headY = -0.24; headX = -0.52; headZ = 0.12; }
    else { headY = 0.0; headX = -0.20; headZ = 0.08; }
  }

  return {
    state: s, targetY, refY,
    bodyPitch: targetBodyPitch, bodyRoll: targetBodyRoll,
    bodyYaw: targetBodyYaw, wingOpen: targetWingOpen,
    stroke: wingStroke, wingBankTilt,
    tailFan, tailPitch, neckRotX, neckZ, neckY,
    headX, headY, headZ, beakOpen,
    torsoScaleX, torsoScaleY, torsoScaleZ, legScale,
    lHip, lKnee, lAnkle, rHip, rKnee, rAnkle,
    sleeping, droplets, feathers, notes, zzz, poopDrop,
  };
}

// Mistura duas poses do Canvas (entrada/saída de um gesto com
// intensidade parcial: mergulho, freada, susto, canto...). As
// partículas vêm da pose de destino, com opacidade pela mistura.
export function blendProceduralFrames(
  a: ProceduralFrame, b: ProceduralFrame, kRaw: number,
): ProceduralFrame {
  const k = clamp(kRaw, 0, 1);
  if (k <= 0) return a;
  if (k >= 1) return b;
  const num = (x: number, y: number) => lerp(x, y, k);
  const particles = (xs: ParticlePose[], ys: ParticlePose[]) =>
    ys.map((y, i) => ({
      x: num(xs[i].x, y.x), y: num(xs[i].y, y.y), z: num(xs[i].z, y.z),
      rx: y.rx, ry: y.ry, rz: y.rz,
      scale: y.scale, opacity: y.opacity * k, visible: y.visible,
    }));
  return {
    state: b.state,
    targetY: num(a.targetY, b.targetY), refY: num(a.refY, b.refY),
    bodyPitch: num(a.bodyPitch, b.bodyPitch),
    bodyRoll: num(a.bodyRoll, b.bodyRoll),
    bodyYaw: num(a.bodyYaw, b.bodyYaw),
    wingOpen: num(a.wingOpen, b.wingOpen),
    stroke: {
      shoulderFlap: num(a.stroke.shoulderFlap, b.stroke.shoulderFlap),
      shoulderSweep: num(a.stroke.shoulderSweep, b.stroke.shoulderSweep),
      shoulderTwist: num(a.stroke.shoulderTwist, b.stroke.shoulderTwist),
      elbowFlex: num(a.stroke.elbowFlex, b.stroke.elbowFlex),
      wristFlap: num(a.stroke.wristFlap, b.stroke.wristFlap),
      wristSweep: num(a.stroke.wristSweep, b.stroke.wristSweep),
      wristTwist: num(a.stroke.wristTwist, b.stroke.wristTwist),
      bodyHeave: num(a.stroke.bodyHeave, b.stroke.bodyHeave),
    },
    wingBankTilt: num(a.wingBankTilt, b.wingBankTilt),
    tailFan: num(a.tailFan, b.tailFan),
    tailPitch: num(a.tailPitch, b.tailPitch),
    neckRotX: num(a.neckRotX, b.neckRotX),
    neckZ: num(a.neckZ, b.neckZ), neckY: num(a.neckY, b.neckY),
    headX: num(a.headX, b.headX), headY: num(a.headY, b.headY),
    headZ: num(a.headZ, b.headZ),
    beakOpen: num(a.beakOpen, b.beakOpen),
    torsoScaleX: num(a.torsoScaleX, b.torsoScaleX),
    torsoScaleY: num(a.torsoScaleY, b.torsoScaleY),
    torsoScaleZ: num(a.torsoScaleZ, b.torsoScaleZ),
    legScale: num(a.legScale, b.legScale),
    lHip: num(a.lHip, b.lHip), lKnee: num(a.lKnee, b.lKnee),
    lAnkle: num(a.lAnkle, b.lAnkle),
    rHip: num(a.rHip, b.rHip), rKnee: num(a.rKnee, b.rKnee),
    rAnkle: num(a.rAnkle, b.rAnkle),
    sleeping: k > 0.5 ? b.sleeping : a.sleeping,
    droplets: particles(a.droplets, b.droplets),
    feathers: particles(a.feathers, b.feathers),
    notes: particles(a.notes, b.notes),
    zzz: particles(a.zzz, b.zzz),
    poopDrop: {
      ...b.poopDrop, opacity: b.poopDrop.opacity * k,
    },
  };
}

// Piscar do Canvas: ciclo de 4,3 s, fecha em 0,18 s no fim.
// (O blinkAmount antigo do jogo tinha outro período/forma.)
export function proceduralBlink(globalTime: number, phaseOffset: number): number {
  const cycle = (globalTime + phaseOffset) % 4.3;
  return cycle > 4.12
    ? Math.sin(((cycle - 4.12) / 0.18) * Math.PI) : 0;
}

// Multiplicador da frequência da batida por estado (o Canvas
// acelera na decolagem/freada/susto e desacelera na curva).
// O modelo avança a fase contínua com isto, sem salto de fase.
export function proceduralFlapRate(state: ProceduralAnimState): number {
  switch (state) {
    case 'takeoff': return 1.48;
    case 'land': return 1.32;
    case 'flare': return 1.55;
    case 'startle': return 1.85;
    case 'bank': return 0.88;
    default: return 1;
  }
}
export function proceduralWalkFreq(key: string): number {
  return WALK_FREQ[key] ?? 7.6;
}
