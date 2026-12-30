// Lógica pura das animações por estado: pose, flare de pouso,
// sequência de decolagem e gatilho do susto antes da parede.
// Nada aqui conhece Three.js; birdModel.ts só desenha a pose e
// main.ts só orquestra os estados. Testável sem navegador.
import type { FlightState } from './flight';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

// Estados de animação do Canvas do Gemini (build 91). Quem
// desenha a pose da ave é geminiAnimations.ts (port do
// updateBird dele); este módulo só decide em que estado a
// simulação está e com que intensidade/progresso. Os campos
// numéricos antigos da BirdPose seguem existindo porque o
// Hunyuan do debug e a galinha ainda os consomem — a ave do
// Gemini não lê nenhum deles.
export type GeminiAnimState =
  | 'idle' | 'walk' | 'peck' | 'takeoff' | 'fly' | 'land' | 'sleep'
  | 'bath' | 'sing' | 'poop' | 'poopFly' | 'dive' | 'flare'
  | 'startle' | 'bank' | 'look';

// Pose visual completa de um pássaro num instante. flapAmount é a
// amplitude (1 = batida normal que o jogador já aprovou; >1 exagera),
// flapRate multiplica a frequência sem mudar a batida normal (rate 1).
export interface BirdPose {
  flapAmount: number;  // amplitude da batida (0 parado, 1 normal, ~1.2 rajada)
  flapRate: number;    // frequência relativa (1 normal, ~2.15 no flare)
  bank: number;        // inclinação lateral do corpo
  fold: number;        // 0 asas abertas, 1 asas dobradas (pousado)
  bodyPitch: number;   // pitch visual extra do corpo (+ empina o bico)
  legs: number;        // 0 recolhidas, 1 estendidas pra frente/baixo
  tailSpread: number;  // 0 rabo fechado, 1 leque aberto
  crouch: number;      // agachamento de antecipação da decolagem
  squash: number;      // compressão do corpo no toque do pouso
  headRecoil: number;  // cabeça recuando (susto)
  headLook: number;    // cabeça olhando pra baixo (ponto de pouso / ciscada)
  legStep: number;     // passinhos de ajuste (-1..1, alterna as pernas)
  peck: number;        // ciscada ocasional no chão (idle)
  // Build 8: caminhada, idle, sono, nado e voo menos "avião".
  headYaw: number;     // cabeça virando pros lados (rad)
  headTilt: number;    // tilt curioso da cabeça (rad)
  headDrop: number;    // cabeça descendo pro peito/embaixo da asa
  headReach: number;   // cabeça avançando (+) ou recolhendo (-)
  wingLiftL: number;   // asa esquerda levantada coçando embaixo (0..1)
  wingLiftR: number;   // asa direita levantada (0..1)
  walkAmount: number;  // intensidade da caminhada (0 parado, 1 passo cheio)
  walkPhase: number;   // fase do passo (rad, avança com a velocidade)
  bodyRoll: number;    // balanço lateral do corpo (rad)
  bodyBob: number;     // sobe/desce do corpo (caminhada/ondinha)
  tailWag: number;     // abano do rabo (-1..1)
  fluff: number;       // penas afofadas (sacudida/sono, 0..1)
  shake: number;       // tremida de sacudir as penas (-1..1)
  hop: number;         // pulinho (0 no chão, 1 no topo)
  sleep: number;       // dormindo (0 acordado, 1 encolhido)
  eyeClose: number;    // olhos fechando (0 aberto, 1 fechado)
  swim: number;        // nadando (0 seco, 1 flutuando)
  sweep: number;       // varredura das asas pra trás no planeio rápido
  // Build 89: animações novas do Gemini (bath/sing/poop/dive/
  // flare/bank/look), ligadas aos estados reais do jogo.
  dive: number;        // mergulho: asas fechadas junto ao corpo (0..1)
  poop: number;        // cocô: rabinho levantando + agachadinha (0..1)
  beakOpen: number;    // bico inferior abrindo (canto/susto, 0..1)
  bath: number;        // banho: sacudida com respingos (0..1)
  sing: number;        // canto: peito estufado + notinhas (0..1)
  headUp: number;      // cabeça erguida olhando pra cima (0..1)
  tailLift: number;    // cauda levantada (cocô/flare, 0..1)
  // Build 91: estado do Canvas do Gemini + intensidade da
  // mistura (0..1) + progresso da transição (-1 = relógio do
  // modelo, nos tempos do Canvas).
  animState: GeminiAnimState;
  animAmount: number;
  animProgress: number;
}

export function makePose(partial: Partial<BirdPose> = {}): BirdPose {
  return {
    flapAmount: 0.12, flapRate: 1, bank: 0, fold: 0, bodyPitch: 0,
    legs: 0.08, tailSpread: 0.3, crouch: 0, squash: 0, headRecoil: 0,
    headLook: 0, legStep: 0, peck: 0,
    headYaw: 0, headTilt: 0, headDrop: 0, headReach: 0,
    wingLiftL: 0, wingLiftR: 0, walkAmount: 0, walkPhase: 0,
    bodyRoll: 0, bodyBob: 0, tailWag: 0, fluff: 0, shake: 0,
    hop: 0, sleep: 0, eyeClose: 0, swim: 0, sweep: 0,
    dive: 0, poop: 0, beakOpen: 0, bath: 0, sing: 0, headUp: 0,
    tailLift: 0, animState: 'fly', animAmount: 1, animProgress: -1,
    ...partial,
  };
}

// Dobra da asa em dois tempos (build 8): o ombro varre a asa pra
// trás ao longo do corpo primeiro; o cotovelo dobra a ponta por
// cima depois. Abrindo, a ordem inverte sozinha (ponta primeiro).
export function foldCurves(fold: number): { shoulder: number; elbow: number } {
  const f = clamp(fold, 0, 1);
  return {
    shoulder: smoothstep(f / 0.68),
    elbow: smoothstep((f - 0.32) / 0.68),
  };
}

// Fase do passo sincronizada com a velocidade de andar: passada
// completa (2 passos) a cada ~0,85 m; ré anda com passo mais curto
// e lento porque a velocidade já é menor. Retorna a nova fase.
export function stepWalkPhase(phase: number, speed: number, dt: number): number {
  return phase + (speed / 0.85) * Math.PI * 2 * dt;
}
export function walkAmountFor(speed: number): number {
  return clamp(Math.abs(speed) / 2.6, 0, 1);
}

// Pose dos bots e do voo comum: idêntica ao comportamento anterior
// (flapAmount 1 = batida normal, planeio abre o rabo).
export function flightPose(flapAmount: number, bank: number,
                           extra: Partial<BirdPose> = {}): BirdPose {
  const pose = makePose({
    flapAmount, bank, ...extra,
    // Rabo em leque no planeio, fechando conforme a rajada entra —
    // contínuo no envelope, sem degrau (build 15, anti-flicker).
    tailSpread: clamp(1.05 - flapAmount * 0.8, 0.25, 1),
  });
  if (!extra.animState) {
    if (pose.dive > 0.03) { pose.animState = 'dive'; pose.animAmount = pose.dive; }
    else if (Math.abs(bank) > 0.32) {
      pose.animState = 'bank';
      pose.animAmount = clamp((Math.abs(bank) - 0.32) / 0.4, 0, 1);
    } else { pose.animState = 'fly'; pose.animAmount = 1; }
  }
  return pose;
}

// Pousado de verdade (build 8): corpo ereto (peito pra cima ~34°,
// rabo pra baixo/trás), asas totalmente fechadas sobre o flanco,
// pernas visíveis sustentando. Nadando: corpo horizontal baixo,
// asas fechadas nas costas, pernas recolhidas (remada invisível).
export function landedPose(bank = 0, swimming = false): BirdPose {
  if (swimming) return makePose({
    flapAmount: 0, bank, fold: 1, bodyPitch: 0.04,
    legs: 0, tailSpread: 0.4, swim: 1, animState: 'idle',
  });
  return makePose({
    flapAmount: 0, bank, fold: 1, bodyPitch: 0.6,
    legs: 1, tailSpread: 0.42, animState: 'idle',
  });
}

// ------------------------------------------------------------------
// Pouso com flare: abaixo de ~6 m da superfície o pássaro freia com
// as asas (batida rápida e ampla, corpo empinado, pernas prontas).
// O blend é suave e leva em conta a velocidade de descida: descendo
// rápido o flare entra mais cedo/forte; subindo, quase não entra.
// ------------------------------------------------------------------
export function flareAmountFor(heightAbove: number, vy: number): number {
  if (heightAbove >= 6.5) return 0;
  const heightFactor = smoothstep((6.5 - heightAbove) / 5.5); // 0 a 6,5 m, 1 a 1 m
  const descent = clamp((-vy - 0.4) / 3.6, 0, 1);              // 1 descendo a ~4 m/s+
  const rising = vy > 1.2 ? 0.25 : 1;                          // abortando: flare some
  // Longe, a descida manda; colado no chão o flare é quase total
  // mesmo descendo devagar (é a preparação pro toque).
  const urgency = lerp(0.55 + 0.45 * descent, 0.95, heightFactor * heightFactor);
  return clamp(heightFactor * urgency * rising, 0, 1);
}

// Física leve do flare, aplicada depois do passo de voo: freio
// aerodinâmico mais forte e descida amortecida perto do toque.
// Não é piloto automático: direção continua do jogador e abortar
// (bater asa subindo) desfaz o flare pelo flareAmountFor.
export function applyLandingFlare(s: FlightState, flare: number, dt: number) {
  // Freio: quanto mais flare, mais rápido perde velocidade horizontal,
  // sem parar no ar (mínimo de ~5,5 m/s pra ainda ter governo).
  const brake = 6 + 13 * flare;
  s.speed = Math.max(5.5, s.speed - brake * dt);
  // Descida controlada: sem flare mantém o alvo histórico de -3,2 m/s;
  // com flare total amortece pra ~-1,35 m/s no toque.
  const targetVy = -3.2 + 1.85 * flare;
  if (s.vy < targetVy) {
    // Caindo rápido demais: o flare segura a descida (offset pra cima).
    s.y += (targetVy - s.vy) * dt * (0.35 + 0.65 * flare);
  } else if (flare < 0.6) {
    // Comportamento anterior: garante descida mínima no modo pouso,
    // mas some conforme o flare assume (não empurra pra baixo no toque).
    s.y += Math.min(0, targetVy - s.vy) * dt * (1 - flare / 0.6);
  }
}

// ------------------------------------------------------------------
// Decolagem com pulo: antecipação (agacha ~0,12 s) -> pulo com
// impulso vertical + rajada de batidas rápidas (~0,62 s), pernas
// recolhendo e controle voltando progressivamente. Resgate no meio
// da queda pula a antecipação: rajada direta, impulso maior.
// ------------------------------------------------------------------
export const TAKEOFF_CROUCH_TIME = 0.12;
export const TAKEOFF_BURST_TIME = 0.62;

export interface TakeoffState {
  phase: 'idle' | 'crouch' | 'burst';
  t: number;
  fromGround: boolean;
  initialVy: number;
}
export function createTakeoffState(): TakeoffState {
  return { phase: 'idle', t: 0, fromGround: true, initialVy: 0 };
}
export function startTakeoff(state: TakeoffState, fromGround: boolean) {
  state.fromGround = fromGround;
  state.t = 0;
  state.initialVy = fromGround ? 7.6 : 8.8;
  state.phase = fromGround ? 'crouch' : 'burst';
}
export interface TakeoffStep {
  justJumped: boolean;      // neste frame saiu do chão (aplicar impulso)
  crouch: number;           // 0..1 pra pose
  burst: number;            // envelope da rajada 0..1 pra pose
  progress: number;         // progresso da rajada 0..1
  verticalVelocity: number; // impulso vertical restante (m/s)
  controlScale: number;     // quanto do input do jogador vale agora
}
export function stepTakeoff(state: TakeoffState, dt: number): TakeoffStep {
  const idle: TakeoffStep = {
    justJumped: false, crouch: 0, burst: 0, progress: 0,
    verticalVelocity: 0, controlScale: 1,
  };
  if (state.phase === 'idle') return idle;
  state.t += dt;
  if (state.phase === 'crouch') {
    if (state.t < TAKEOFF_CROUCH_TIME) {
      return {
        ...idle,
        crouch: smoothstep(state.t / TAKEOFF_CROUCH_TIME),
        controlScale: 0.25,
      };
    }
    state.phase = 'burst';
    state.t = 0;
    return {
      justJumped: true, crouch: 1, burst: 1, progress: 0,
      verticalVelocity: state.initialVy, controlScale: 0.3,
    };
  }
  // burst
  const progress = clamp(state.t / TAKEOFF_BURST_TIME, 0, 1);
  const step: TakeoffStep = {
    justJumped: false,
    // Só quem agachou no chão desdobra o agachamento; resgate em
    // queda entra direto na rajada, sem crouch.
    crouch: state.fromGround ? Math.max(0, 1 - progress * 3.2) : 0,
    burst: Math.pow(1 - progress, 0.65),
    progress,
    verticalVelocity: state.initialVy * Math.exp(-3.1 * state.t),
    controlScale: 0.3 + 0.7 * progress,
  };
  if (progress >= 1) { state.phase = 'idle'; state.t = 0; }
  return step;
}

// ------------------------------------------------------------------
// Susto antes de bater no prédio: raio ao longo da velocidade
// horizontal contra as AABBs ativas. Só dispara indo de frente e
// rápido pra uma parede abaixo do telhado — nunca em aproximação
// lenta, voo paralelo à fachada, pouso em telhado (mode landing)
// ou quando a trajetória limpa o telhado / toca o chão antes.
// ------------------------------------------------------------------
export interface WallBox { minX: number; maxX: number; minZ: number; maxZ: number; h: number; }
export interface StartleThreat {
  box: WallBox;
  distance: number;      // metros até a parede
  approachSpeed: number; // componente da velocidade contra a parede
  alignment: number;     // approachSpeed / velocidade horizontal (1 = de frente)
  normalX: number; normalZ: number;
  timeToImpact: number;
}
export const STARTLE_MIN_APPROACH = 9.5; // m/s contra a parede (build 15: era 11,5 e o Luan não via o susto)
export const STARTLE_MIN_ALIGNMENT = 0.5; // build 15: era 0,62
export const STARTLE_TIME = 0.62; // build 15: era 0,45 e a suavização comia a pose
export const STARTLE_COOLDOWN = 1.0;
export const STARTLE_REARM_DISTANCE = 12;

export function detectStartleThreat(
  s: FlightState, boxes: WallBox[], mode: string,
): StartleThreat | null {
  if (mode !== 'flying') return null; // pousando/pousado/caindo: sem susto
  const vx = Math.sin(s.heading) * Math.cos(s.pitch) * s.speed;
  const vz = Math.cos(s.heading) * Math.cos(s.pitch) * s.speed;
  const speedH = Math.hypot(vx, vz);
  if (speedH < STARTLE_MIN_APPROACH) return null; // aproximação lenta
  const lookahead = clamp(speedH * 0.55, 5, 13.5); // ~0,55 s de reação (build 15)
  const radius = 0.8; // mesmo raio da colisão lateral
  let best: StartleThreat | null = null;
  for (const b of boxes) {
    // Ray-AABB (slab method) na caixa expandida pelo raio do corpo.
    let tMin = 0, tMax = Infinity, entryAxis: 'x' | 'z' = 'x';
    const axes: Array<[number, number, number, number, 'x' | 'z']> = [
      [s.x, vx, b.minX - radius, b.maxX + radius, 'x'],
      [s.z, vz, b.minZ - radius, b.maxZ + radius, 'z'],
    ];
    let miss = false;
    for (const [origin, vel, lo, hi, axis] of axes) {
      if (Math.abs(vel) < 1e-6) {
        if (origin < lo || origin > hi) { miss = true; break; }
        continue;
      }
      let t1 = (lo - origin) / vel, t2 = (hi - origin) / vel;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tMin) { tMin = t1; entryAxis = axis; }
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) { miss = true; break; }
    }
    if (miss || tMin <= 0) continue; // fora do caminho ou já dentro (colisão resolve)
    const distance = speedH * tMin;
    if (distance < 0.6 || distance > lookahead) continue;
    const normalX = entryAxis === 'x' ? (vx > 0 ? -1 : 1) : 0;
    const normalZ = entryAxis === 'z' ? (vz > 0 ? -1 : 1) : 0;
    const approachSpeed = -(vx * normalX + vz * normalZ);
    const alignment = approachSpeed / speedH;
    if (approachSpeed < STARTLE_MIN_APPROACH || alignment < STARTLE_MIN_ALIGNMENT) continue;
    // Vai limpar o telhado antes de chegar? Sem susto (é voo por cima).
    const predictedY = s.y + s.vy * tMin;
    if (predictedY > b.h + 0.55) continue;
    // Vai tocar o chão antes da parede? O pouso/impacto no chão vem primeiro.
    if (s.vy < -0.5 && (s.y - 0.55) / -s.vy < tMin) continue;
    if (!best || distance < best.distance)
      best = { box: b, distance, approachSpeed, alignment, normalX, normalZ, timeToImpact: tMin };
  }
  return best;
}

export function distanceToBox(x: number, z: number, b: WallBox): number {
  const dx = Math.max(b.minX - x, 0, x - b.maxX);
  const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
  return Math.hypot(dx, dz);
}
export const boxKey = (b: WallBox) =>
  `${b.minX.toFixed(1)},${b.maxX.toFixed(1)},${b.minZ.toFixed(1)},${b.maxZ.toFixed(1)},${b.h.toFixed(1)}`;

export interface StartleState {
  active: number;    // tempo restante do recuo
  cooldown: number;  // tempo restante sem poder disparar de novo
  armed: boolean;    // só rearma ao se afastar da parede do susto
  lastBoxKey: string | null;
  recoilX: number; recoilZ: number; // velocidade de recuo atual
}
export function createStartleState(): StartleState {
  return { active: 0, cooldown: 0, armed: true, lastBoxKey: null, recoilX: 0, recoilZ: 0 };
}
export function startleReady(state: StartleState): boolean {
  return state.armed && state.cooldown <= 0 && state.active <= 0;
}
// Dispara o susto: freia forte, empina e joga o corpo pra trás
// (contra o heading, sem virar o rumo). O recuo decai no step.
export function triggerStartle(state: StartleState, threat: StartleThreat, s: FlightState) {
  state.active = STARTLE_TIME;
  state.cooldown = STARTLE_COOLDOWN;
  state.armed = false;
  state.lastBoxKey = boxKey(threat.box);
  const recoil = clamp(threat.approachSpeed * 1.25, 18, 28);
  state.recoilX = -Math.sin(s.heading) * recoil;
  state.recoilZ = -Math.cos(s.heading) * recoil;
  s.speed *= threat.approachSpeed > 28 ? 0.3 : 0.36;
  s.pitch = Math.max(s.pitch, 0.58);
}
export interface StartleStep { factor: number; controlScale: number; }
export function stepStartle(state: StartleState, dt: number): StartleStep {
  state.cooldown = Math.max(0, state.cooldown - dt);
  if (state.active <= 0) { state.recoilX = 0; state.recoilZ = 0; return { factor: 0, controlScale: 1 }; }
  state.active = Math.max(0, state.active - dt);
  const progress = 1 - state.active / STARTLE_TIME;
  const decay = Math.exp(-2.4 * dt);
  state.recoilX *= decay; state.recoilZ *= decay;
  // Envelope legível: entra em ~75 ms, segura perto do topo até
  // ~45% e só então decai — antes decaía desde o primeiro frame e
  // a suavização do modelo apagava a reação (build 15).
  const attack = smoothstep(progress / 0.12);
  const release = 1 - smoothstep((progress - 0.45) / 0.55);
  return {
    factor: attack * release,
    controlScale: 0.25 + 0.75 * smoothstep(progress),
  };
}
// Rearma só depois do cooldown E afastado da parede que assustou
// (ou se ela saiu dos chunks ativos, o que implica distância).
export function rearmStartle(state: StartleState, boxes: WallBox[], x: number, z: number) {
  if (state.armed || state.cooldown > 0 || state.active > 0) return;
  const box = boxes.find(b => boxKey(b) === state.lastBoxKey);
  if (!box || distanceToBox(x, z, box) > STARTLE_REARM_DISTANCE) state.armed = true;
}

// Toque do pouso: squash curto com overshoot (estica um pouquinho
// ao recuperar) + passinhos enquanto sobra velocidade.
export function touchdownSettle(remaining: number, duration: number, speed: number, t: number) {
  if (remaining <= 0 || duration <= 0) return { squash: 0, legStep: 0 };
  const progress = clamp(1 - remaining / duration, 0, 1);
  const strength = clamp(0.45 + speed / 14, 0.45, 1);
  const squash = Math.sin(Math.PI * Math.min(1, progress * 1.35)) * strength;
  const overshoot = progress > 0.64
    ? -0.17 * Math.sin(Math.PI * (progress - 0.64) / 0.36) * strength : 0;
  return {
    squash: squash + overshoot,
    legStep: Math.sin(t * 17) * clamp(speed / 9, 0, 1) * (1 - progress),
  };
}

// Piscar ocasional (build 10): envelope curto a cada ~2,6-4,8 s,
// período e fase derivados da semente de cada pássaro pra não
// piscarem todos juntos. 0 = olho aberto, 1 = fechado.
export function blinkAmount(t: number, seed: number): number {
  const frac = (x: number) => x - Math.floor(x);
  const period = 2.6 + frac(seed * 0.6180339887) * 2.2;
  const phase = (t + frac(seed * 0.7548776662) * period) % period;
  const dur = 0.16;
  if (phase >= dur) return 0;
  const x = Math.sin(Math.PI * phase / dur);
  return Math.pow(x, 1.5);
}

// Idle no chão: uma ciscada ocasional (ciclo determinístico pelo tempo).
export function peckAmount(t: number): number {
  const cycle = t % 5.1;
  if (cycle > 0.62) return 0;
  const x = Math.sin(Math.PI * cycle / 0.62);
  return x * x;
}

// Compõe a pose do jogador a partir dos estados da simulação.
// A batida normal (flapping, sem flare/rajada/susto) é exatamente a
// de antes: flapAmount 1, flapRate 1.
export interface PlayerPoseInput {
  mode: 'flying' | 'landing' | 'landed' | 'falling';
  flapping: boolean;
  bank: number;
  flare: number;
  crouch: number;
  burst: number;
  burstProgress: number;
  startle: number;
  squash: number;
  legStep: number;
  peck: number;
  // Build 8 (opcionais pra não quebrar chamadas antigas/testes):
  flapAmount?: number;               // envelope do ciclo bater/planar (0 planeio, 1 rajada)
  bonk?: number;                     // reação de impacto na parede (0..1)
  speed?: number;                    // velocidade de voo (varredura)
  groundSpeed?: number;              // velocidade de andar/nadar (m/s, com sinal)
  walkPhase?: number;
  swimming?: boolean;
  idlePose?: Partial<BirdPose>;      // gesto idle/sono (birds/idle.ts)
  dive?: number;                     // mergulho (build 89, 0..1)
  poop?: number;                     // envelope do cocô no F (build 89)
}
export function playerPose(p: PlayerPoseInput): BirdPose {
  if (p.mode === 'landed') {
    const swimming = !!p.swimming;
    const pose = landedPose(p.bank, swimming);
    pose.squash = p.squash;
    pose.legStep = p.legStep;
    pose.peck = swimming ? 0 : p.peck;
    pose.headLook = pose.peck * 0.85;
    // Caminhada/nado: passo (ou remada) sincronizado com a velocidade.
    const gs = p.groundSpeed ?? 0;
    pose.walkAmount = walkAmountFor(gs);
    pose.walkPhase = p.walkPhase ?? 0;
    if (pose.walkAmount > 0.02) {
      const ph = pose.walkPhase;
      if (swimming) { // remada invisível: corpo avança com vai-e-vem
        pose.bodyBob = Math.sin(ph) * 0.5 * pose.walkAmount;
        pose.bodyPitch += Math.sin(ph + 0.7) * 0.05 * pose.walkAmount;
        pose.tailWag = Math.sin(ph) * 0.35 * pose.walkAmount;
      } else {
        pose.bodyRoll = Math.sin(ph) * 0.1 * pose.walkAmount;
        pose.bodyBob = Math.abs(Math.cos(ph)) * pose.walkAmount;
        pose.tailWag = Math.sin(ph) * 0.45 * pose.walkAmount;
        pose.bodyPitch += Math.sin(ph * 2) * 0.03 * pose.walkAmount;
      }
    }
    // Gesto idle/sono por cima da base (só parado: andando ele some).
    if (p.idlePose && pose.walkAmount < 0.25) {
      const ip = p.idlePose;
      for (const k of Object.keys(ip) as (keyof BirdPose)[]) {
        const v = ip[k];
        if (k === 'animState') { pose.animState = v as GeminiAnimState; continue; }
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        // Campos aditivos somam na base; o resto substitui.
        if (k === 'bodyPitch' || k === 'bodyRoll' || k === 'headDrop' ||
            k === 'headReach' || k === 'headYaw' || k === 'fluff')
          (pose[k] as number) += v;
        else if (k === 'fold') pose.fold = Math.min(pose.fold, v);
        else (pose[k] as number) = v;
      }
      if (swimming) { pose.peck = 0; pose.hop = 0; }
    }
    const poopGround = clamp(p.poop ?? 0, 0, 1);
    if (poopGround > 0 && !swimming) { // cocô no chão: agacha e levanta o rabinho
      pose.poop = poopGround;
      pose.crouch = Math.max(pose.crouch, poopGround * 0.62);
      pose.tailLift = poopGround;
      pose.tailSpread = Math.max(pose.tailSpread, 0.08 + poopGround * 0.46);
      pose.bodyPitch += poopGround * 0.2;
    }
    if (p.crouch > 0) { // antecipação: agacha, abre as asas, inclina pra frente
      pose.crouch = p.crouch;
      pose.fold = lerp(1, 0.25, p.crouch);
      pose.flapAmount = 0.3 * p.crouch;
      pose.flapRate = 1.5;
      pose.bodyPitch = lerp(swimming ? 0.04 : 0.6, -0.18, p.crouch);
      pose.tailSpread = lerp(0.45, 0.9, p.crouch);
      pose.headLook = 0;
      pose.headDrop = 0.07 * p.crouch;   // antecipação: cabeça abaixa
      pose.headReach = 0.05 * p.crouch;  // e avança antes do pulo
      pose.peck = 0;
      pose.walkAmount = 0;
      pose.sleep = 0; pose.eyeClose = 0;
    }
    // Estado do Canvas (build 91), por prioridade: decolagem >
    // cocô > sono/gesto idle > ciscada > toque do pouso >
    // caminhada > parado. O gesto idle já trouxe animState/
    // animAmount de idle.ts; aqui só sobrescreve quem manda mais.
    if (p.crouch > 0) {
      pose.animState = 'takeoff';
      pose.animAmount = 1;
      pose.animProgress = clamp(p.crouch, 0, 1) * 0.24;
    } else if (poopGround > 0 && !swimming) {
      pose.animState = 'poop';
      pose.animAmount = clamp(poopGround * 1.6, 0, 1);
      pose.animProgress = -1;
    } else if (pose.sleep > 0.03) {
      pose.animState = 'sleep';
      pose.animAmount = clamp(pose.sleep, 0, 1);
      pose.animProgress = -1;
    } else if (pose.animState !== 'idle' && pose.walkAmount < 0.25) {
      // gesto idle (look/sing/bath/peck) já definido
    } else if (pose.peck > 0.04) {
      pose.animState = 'peck';
      pose.animAmount = clamp(pose.peck * 1.8, 0, 1);
      pose.animProgress = -1;
    } else if (Math.abs(p.squash) > 0.05) {
      // Toque do pouso: a fase final do land do Canvas (asa
      // fechando, corpo assentando), não o squash antigo.
      pose.animState = 'land';
      pose.animAmount = clamp(Math.abs(p.squash) * 1.6, 0, 1);
      pose.animProgress = 0.86;
    } else if (pose.walkAmount > 0.08 && !swimming) {
      pose.animState = 'walk';
      pose.animAmount = clamp(pose.walkAmount * 1.6, 0, 1);
      pose.animProgress = -1;
    } else {
      pose.animState = 'idle';
      pose.animAmount = 1;
      pose.animProgress = -1;
    }
    return pose;
  }
  if (p.mode === 'falling') {
    return makePose({
      flapAmount: 0.78, flapRate: 1.35, bank: p.bank,
      bodyPitch: 0.28, legs: 0.65, tailSpread: 0.95,
      animState: 'land', animAmount: 0.85, animProgress: 0.4,
    });
  }
  // flying / landing — envelope contínuo do ciclo bater/planar
  // (build 15); sem ele, cai no binário antigo dos testes.
  const envelope = p.flapAmount ?? (p.flapping ? 1 : 0);
  const pose = flightPose(envelope, p.bank);
  // Planeio rápido varre as asas pra trás (menos "avião"); batendo
  // asa a varredura some. Corpo acompanha o pitch via grupo no main.
  const spd = p.speed ?? 16;
  pose.sweep = clamp((spd - 17) / 22, 0, 1) * lerp(1, 0.25, clamp(envelope, 0, 1)) * 0.42;
  const diveAmt = clamp(p.dive ?? 0, 0, 1);
  if (diveAmt > 0) { // mergulho do Gemini: asa fechada junto ao corpo,
    // cauda fechada, cabeça alinhada pra frente, tremidinha de velocidade.
    // Botão segurado continua batendo (regra build 16): quem chama só
    // manda dive sem botão, e o envelope aqui nunca zera a batida pedida.
    pose.dive = diveAmt;
    pose.fold = Math.max(pose.fold, diveAmt * 0.95);
    pose.flapAmount = lerp(pose.flapAmount, 0, diveAmt * 0.9);
    pose.tailSpread = lerp(pose.tailSpread, 0.02, diveAmt);
    pose.sweep = Math.max(pose.sweep, diveAmt * 0.42);
    pose.legs = lerp(pose.legs, 0, diveAmt);
    pose.headUp = 0; pose.headLook = 0;
  }
  const poopAmt = clamp(p.poop ?? 0, 0, 1);
  if (poopAmt > 0) { // cocô em voo: rabinho levanta, leque abre um pouco
    pose.poop = poopAmt;
    pose.tailLift = Math.max(pose.tailLift, poopAmt);
    pose.tailSpread = Math.max(pose.tailSpread, 0.72 + poopAmt * 0.22);
  }
  if (p.flare > 0) { // freada/flare do Gemini: batida ampla e rápida
    // (1,18x, tilt pra frente no solver), corpo bem empinado, pernas
    // estendidas pra frente pra frear e pegar o chão, cauda em leque
    // levantada. O flare cancela o mergulho (frear > mergulhar).
    pose.dive = pose.dive * (1 - p.flare);
    pose.fold = pose.fold * (1 - p.flare);
    pose.flapAmount = lerp(pose.flapAmount, 1.18, p.flare);
    pose.flapRate = lerp(1, 2.15, p.flare);
    pose.bodyPitch = 0.82 * p.flare;
    pose.legs = lerp(pose.legs, 1, p.flare);
    pose.tailSpread = lerp(pose.tailSpread, 1, p.flare);
    pose.tailLift = Math.max(pose.tailLift, p.flare * 0.85);
    pose.headLook = 0.5 * p.flare;
    pose.sweep = pose.sweep * (1 - p.flare) - 0.3 * p.flare; // asas pra frente
  }
  if (p.burst > 0) { // rajada da decolagem: pulo + batidas rápidas, pernas recolhendo
    pose.flapAmount = lerp(pose.flapAmount, 1.2, p.burst);
    pose.flapRate = lerp(pose.flapRate, 2.05, p.burst);
    pose.bodyPitch = Math.max(pose.bodyPitch, 0.52 * p.burst);
    pose.legs = lerp(1, 0.06, clamp(p.burstProgress * 1.6, 0, 1));
    pose.tailSpread = Math.max(pose.tailSpread, 0.85 * p.burst);
    pose.crouch = p.crouch;
  }
  if (p.startle > 0) { // susto: rajada, empinado, cabeça recuando, pernas pra frente
    pose.flapAmount = lerp(pose.flapAmount, 1.3, p.startle);
    pose.flapRate = lerp(pose.flapRate, 2.4, p.startle);
    pose.bodyPitch = Math.max(pose.bodyPitch, 0.72 * p.startle);
    pose.headRecoil = p.startle;
    pose.beakOpen = Math.max(pose.beakOpen, p.startle * 0.44);
    pose.legs = Math.max(pose.legs, 0.9 * p.startle);
    pose.tailSpread = 1;
    pose.bank = p.bank * (1 - 0.6 * p.startle);
  }
  const bonk = p.bonk ?? 0;
  if (bonk > 0) { // impacto: cabeça recua, corpo amassa, asa bate pra recuperar
    pose.flapAmount = lerp(pose.flapAmount, 1.25, bonk);
    pose.flapRate = lerp(pose.flapRate, 2.3, bonk);
    pose.bodyPitch = Math.max(pose.bodyPitch, 0.55 * bonk);
    pose.headRecoil = Math.max(pose.headRecoil, bonk);
    pose.squash = Math.max(pose.squash, 0.55 * bonk);
    pose.legs = Math.max(pose.legs, 0.85 * bonk);
    pose.tailSpread = 1;
    pose.bank = p.bank * (1 - 0.7 * bonk);
  }
  // Estado do Canvas (build 91), por prioridade: susto/bonk >
  // decolagem > freada > mergulho > cocô > curva > voo. O
  // progresso das transições vem da simulação; o resto roda
  // nos tempos do Canvas (animProgress -1).
  const startleAmt = Math.max(p.startle, bonk);
  if (startleAmt > 0.03) {
    pose.animState = 'startle';
    pose.animAmount = clamp(startleAmt * 1.5, 0, 1);
    pose.animProgress = -1;
  } else if (p.burst > 0.02) {
    pose.animState = 'takeoff';
    pose.animAmount = 1;
    pose.animProgress = 0.24 + clamp(p.burstProgress, 0, 1) * 0.76;
  } else if (p.flare > 0.03) {
    pose.animState = 'flare';
    pose.animAmount = clamp(p.flare * 1.4, 0, 1);
    pose.animProgress = clamp(p.flare, 0, 1) * 0.78;
  } else if (pose.dive > 0.03) {
    pose.animState = 'dive';
    pose.animAmount = clamp(pose.dive, 0, 1);
    pose.animProgress = -1;
  } else if (poopAmt > 0.03) {
    pose.animState = 'poopFly';
    pose.animAmount = clamp(poopAmt * 1.6, 0, 1);
    pose.animProgress = -1;
  } else if (Math.abs(p.bank) > 0.32) {
    pose.animState = 'bank';
    pose.animAmount = clamp((Math.abs(p.bank) - 0.32) / 0.4, 0, 1);
    pose.animProgress = -1;
  } else {
    pose.animState = 'fly';
    pose.animAmount = 1;
    pose.animProgress = -1;
  }
  return pose;
}

// ------------------------------------------------------------------
// Botão manda na asa (build 16, regra do Luan): segurar o botão de
// bater asas = bater SEMPRE e continuamente, em qualquer atitude,
// com sustentação/empurrão correspondentes — o ciclo automático
// nunca interrompe o botão pra planar. Sem apertar, o alternar
// bater/planar (flap-and-glide da build 15) continua só como
// animação de vida visual: ele parece vivo voando sozinho, mas não
// comanda a física (physicsEnvelope = 0, planeio de verdade) nem
// tira o controle. Bots vivem nesse ciclo visual. Decolagem,
// flare, susto e bonk forçam rajada visual + física (reação).
// Sem energia o botão continua batendo (visual cheio), só a força
// cai pra ~45% até soltar e recuperar — nunca para de bater.
// ------------------------------------------------------------------
export interface FlapRhythm {
  flapHz: number; burstBeats: [number, number]; glideTime: [number, number];
}
export interface FlapGlideState {
  phase: 'burst' | 'glide';
  t: number;        // tempo na fase atual
  duration: number; // duração sorteada da fase atual
  envelope: number; // envelope VISUAL: 0 planeio .. 1 batendo (suavizado)
  prevWantFlap: boolean;
  rngState: number;
}
export function createFlapGlide(seed = 1): FlapGlideState {
  return {
    phase: 'burst', t: 0, duration: 1, envelope: 1, prevWantFlap: false,
    rngState: (seed * 2654435761) >>> 0 || 1,
  };
}
function nextRandom(st: FlapGlideState): number {
  // mulberry32: determinístico por pássaro (testável, sem Math.random)
  st.rngState = (st.rngState + 0x6d2b79f5) >>> 0;
  let x = st.rngState;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}
export interface FlapGlideContext {
  wantFlap: boolean;   // botão de bater asas segurado (Espaço/toque)
  climbing?: boolean;  // ignorado desde a build 16 (botão já manda)
  diving: boolean;     // mergulho: sem botão, visual plana; com botão, bate
  forced: boolean;     // decolagem/flare/susto/bonk: rajada já
  speed: number; cruise: number; minSpeed: number;
  energy: number;
}
export interface FlapGlideStep {
  envelope: number;        // visual (pose/som): ciclo de vida ou botão
  physicsEnvelope: number; // física/energia: só botão ou reação forçada
  phase: 'burst' | 'glide';
  justStartedBurst: boolean;
}
export function stepFlapGlide(
  st: FlapGlideState, rhythm: FlapRhythm, ctx: FlapGlideContext, dt: number,
): FlapGlideStep {
  const prevPhase = st.phase;
  st.t += dt;
  const startBurst = () => {
    const [lo, hi] = rhythm.burstBeats;
    const beats = lo + nextRandom(st) * (hi - lo);
    st.phase = 'burst'; st.t = 0;
    st.duration = beats / rhythm.flapHz;
  };
  const startGlide = () => {
    const [lo, hi] = rhythm.glideTime;
    // Mais rápido = planeio mais longo; devagar, volta a bater logo.
    const speedScale = clamp(ctx.speed / Math.max(6, ctx.cruise), 0.7, 1.55);
    st.phase = 'glide'; st.t = 0;
    st.duration = (lo + nextRandom(st) * (hi - lo)) * speedScale;
  };
  if (ctx.forced || ctx.wantFlap) {
    // Botão segurado (ou reação forçada): bate sempre, sem o ciclo
    // interromper pra planar — nem em cruzeiro, nem mergulhando,
    // nem sem energia. Apertar no meio do planeio retoma já.
    if (st.phase !== 'burst') startBurst();
    st.t = Math.min(st.t, st.duration * 0.5); // não expira com botão segurado
  } else if (ctx.diving) {
    // Mergulho sem botão: visual de planeio varrido, sem bater.
    if (st.phase !== 'glide') startGlide();
    st.t = Math.min(st.t, st.duration * 0.5);
  } else {
    // Voando sozinho: ciclo bater/planar só como animação de vida.
    // Soltar o botão entra em planeio visual antes da próxima
    // rajada automática (resposta imediata ao soltar).
    if (st.prevWantFlap) startGlide();
    else if (st.t >= st.duration) {
      if (st.phase === 'burst') startGlide(); else startBurst();
    }
  }
  st.prevWantFlap = ctx.wantFlap;
  const target = st.phase === 'burst' ? 1 : 0;
  // Easing exponencial — a asa nunca salta entre bater e planar.
  // Ataque do botão é mais rápido (resposta imediata ao apertar).
  const rate = target > st.envelope ? (ctx.wantFlap || ctx.forced ? 11 : 6.5) : 4.5;
  st.envelope += (target - st.envelope) * (1 - Math.exp(-rate * dt));
  if (Math.abs(st.envelope - target) < 0.002) st.envelope = target;
  // Física só obedece botão/reação; o ciclo automático é visual.
  // Cansado (energia 0) o botão bate com força reduzida, sem parar.
  const physicsEnvelope = ctx.forced ? st.envelope
    : ctx.wantFlap ? st.envelope * (ctx.energy > 0 ? 1 : 0.45)
    : 0;
  return {
    envelope: st.envelope, physicsEnvelope, phase: st.phase,
    justStartedBurst: prevPhase === 'glide' && st.phase === 'burst',
  };
}

// Ângulos da asa (rad, + = ponta pra cima) a partir da fase da
// batida e do envelope. A fase avança sempre na frequência da
// espécie; quem liga/desliga é a amplitude via envelope com
// smoothstep — no planeio a asa assenta no V leve sem tremida e
// sem depender de onde a fase parou (build 15, anti-flicker).
export function wingFlapAngles(phase: number, envelope: number, glideV = 0.16):
  { inner: number; outer: number } {
  const env = clamp(envelope, 0, 1.3);
  const blend = smoothstep(clamp(env, 0, 1));
  const wave = Math.sin(phase) + 0.10 * Math.sin(phase * 2 - 0.6);
  const waveLag = Math.sin(phase - 0.8) + 0.08 * Math.sin(phase * 2 - 1.3);
  const amp = 0.78 * env;
  return {
    inner: lerp(glideV, wave * amp, blend),
    outer: lerp(glideV + 0.07, wave * amp + waveLag * 0.34 * env, blend),
  };
}

// ------------------------------------------------------------------
// Impacto na parede (bonk, build 15): quando o susto preventivo
// não disparou (pousando, lento demais pro susto, ângulo raso) e
// ele bate mesmo assim, o pássaro reage — cabeça recua, corpo
// amassa, penas soltam (main), velocidade cai proporcional ao
// impacto, recuo pra longe da parede e breve perda de controle
// recuperando na batida de asa. Sem dano/morte, sem teleporte:
// a colisão só empurra pra fora como antes.
// ------------------------------------------------------------------
export const BONK_MIN_IMPACT = 6;   // m/s contra a parede
export const BONK_TIME = 0.75;
export interface BonkState {
  active: number; duration: number; cooldown: number;
  strength: number; recoilX: number; recoilZ: number;
}
export function createBonkState(): BonkState {
  return { active: 0, duration: BONK_TIME, cooldown: 0, strength: 0, recoilX: 0, recoilZ: 0 };
}
// impactSpeed = componente da velocidade contra a parede (m/s);
// (nx, nz) = normal da parede apontando pra fora (pro pássaro).
// Retorna a força do impacto (0 = raspão, sem reação).
export function triggerBonk(
  state: BonkState, impactSpeed: number, nx: number, nz: number, s: FlightState,
): number {
  if (impactSpeed < BONK_MIN_IMPACT || state.cooldown > 0) return 0;
  const strength = clamp(0.18 + (impactSpeed - BONK_MIN_IMPACT) / 17, 0.18, 1);
  state.strength = strength;
  state.duration = BONK_TIME * (0.65 + 0.35 * strength);
  state.active = state.duration;
  state.cooldown = 0.9;
  const recoil = 7 + 15 * strength;
  state.recoilX = nx * recoil;
  state.recoilZ = nz * recoil;
  s.speed *= 1 - (0.32 + 0.42 * strength); // freada proporcional
  s.speed = Math.max(s.speed, 4.5);
  s.pitch = Math.max(s.pitch, 0.4 * strength); // empina no baque
  return strength;
}
export interface BonkStep { factor: number; controlScale: number; }
export function stepBonk(state: BonkState, dt: number): BonkStep {
  state.cooldown = Math.max(0, state.cooldown - dt);
  if (state.active <= 0) { state.recoilX = 0; state.recoilZ = 0; return { factor: 0, controlScale: 1 }; }
  state.active = Math.max(0, state.active - dt);
  const progress = 1 - state.active / state.duration;
  const decay = Math.exp(-3 * dt);
  state.recoilX *= decay; state.recoilZ *= decay;
  const attack = smoothstep(progress / 0.1);
  const release = 1 - smoothstep((progress - 0.4) / 0.6);
  return {
    factor: attack * release * (0.45 + 0.55 * state.strength),
    controlScale: 0.3 + 0.7 * smoothstep(progress),
  };
}
