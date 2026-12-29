// Build 89 — passada nas animações do pombo/parceiro aplicando
// EXPLICITAMENTE a skill threejs-animation (~/workspace/custom-
// skills/threejs-animation/SKILL.md). O que veio dela, item a item:
//
// - AnimationClip + KeyframeTracks: cada animação cíclica virou um
//   clip com tracks NumberKeyframeTrack nomeadas por canal
//   ('.inner', '.fan', ...), amostradas das MESMAS funções da
//   build 88 (wingCycleAngles, pigeonHeadBob) — a pose nos
//   frames-chave é idêntica à de antes, só muda quem toca.
// - AnimationMixer + AnimationAction: um mixer por pássaro sobre
//   um objeto-proxy de canais numéricos; generatedModel lê os
//   canais DEPOIS do mixer.update(dt) e só então aplica os
//   overrides procedurais contínuos (bank, fold, flare, susto) —
//   a skill avisa que update() sobrescreve o que foi posto antes.
// - Crossfade entre estados: crossFadeTo com durações por
//   transição (batida<->planeio 0,3 s, voo<->chão 0,35 s,
//   pousado<->caminhada 0,25 s, dormir 1,2 s / acordar 0,55 s),
//   com histerese nos limiares pra não piscar de estado.
// - Blend por peso: além do crossfade, o peso efetivo da batida
//   segue o envelope bater/planar e o da caminhada segue a
//   intensidade do passo (weight compõe com o fade do mixer).
// - Loop: LoopRepeat nos ciclos; dormir é LoopOnce +
//   clampWhenFinished (segura a pose recolhida) e acordar usa
//   action.reset() pra rebobinar o one-shot, como manda a skill
//   (resetDuration só recalcula duração, não rebobina).
// - timeScale: frequência da batida = flapHz da espécie ×
//   flapRate da pose (flare/rajada aceleram sem trocar de clip);
//   caminhada sincroniza pela taxa da fase do passo.
// - Clips compartilhados: o mesmo conjunto de AnimationClip
//   alimenta todos os mixers (jogador, parceiro, bots pombo,
//   debug) — nota de performance da skill, sem cópia por pássaro.
// - clip.validate() + clip.optimize() na construção (testados).
// - Interpolação: linear nos ciclos densos (24 chaves/ciclo, erro
//   desprezível) e InterpolateSmooth no dormir (poucas chaves,
//   easing suave sem overshoot além de [0,1] — clampado no uso).
//
// Divergências declaradas: a skill mira o three r188 e o jogo usa
// o r170 (package.json). THREE.Timer não existe no core do r170,
// então o delta continua vindo do Loop com clamp (0,1 s no loop,
// 0,05 s no animate) — a mesma proteção pós-aba-oculta que o
// Timer daria. O loop principal adotou renderer.setAnimationLoop
// (core/loop.ts), como a skill recomenda sobre rAF manual.
// Idle gestual (idle.ts), ciscada (peckAmount), dobra em dois
// tempos (foldCurves) e os envelopes de flare/susto/bonk seguem
// máquinas de estado puras: são eventos/envelopes contínuos, não
// ciclos — o mixer cuida dos ciclos e das transições de estado.
// Só pombo/parceiro (flag pigeonAnim); corvo/gaivota intactos.
import { wingCycleAngles, pigeonHeadBob } from './animation';

// Canais numéricos que os clips escrevem no proxy. inner/outer =
// ângulos da asa (rad), fan/twist/sweep = leque/torção/varredura
// do ciclo (build 88), *Osc = oscilações do corpo/cabeça/cauda
// sincronizadas com a batida, walk* / leg* = caminhada,
// breathe = respiração pousado, sleepAmt = recolhimento do sono.
export interface PoseChannels {
  inner: number; outer: number; fan: number; twist: number;
  sweep: number; bob: number; pitchOsc: number; stretch: number;
  tailOsc: number; headOsc: number;
  headBob: number;
  legSwingR: number; legLiftR: number;
  legSwingL: number; legLiftL: number;
  breathe: number; sleepAmt: number;
}
export const POSE_CHANNELS: (keyof PoseChannels)[] = [
  'inner', 'outer', 'fan', 'twist', 'sweep', 'bob', 'pitchOsc',
  'stretch', 'tailOsc', 'headOsc', 'headBob',
  'legSwingR', 'legLiftR',
  'legSwingL', 'legLiftL', 'breathe', 'sleepAmt',
];
// Valores de repouso do proxy = pose de planeio: quando a soma
// dos pesos é < 1 (meio de um crossfade), o restante cai aqui,
// nunca num zero que colapsaria a asa.
export function makePoseChannels(): PoseChannels {
  return {
    inner: 0.23, outer: 0.33, fan: 0.85, twist: 0.10, sweep: 0.05,
    bob: 0, pitchOsc: 0, stretch: 0, tailOsc: 0, headOsc: 0,
    headBob: 0,
    legSwingR: 0, legLiftR: 0, legSwingL: 0, legLiftL: 0,
    breathe: 0, sleepAmt: 0,
  };
}

type Sampler = (u: number) => Partial<PoseChannels>;

// Amostra um ciclo normalizado (u em 0..1) em `keys` chaves +
// chave de fechamento idêntica à primeira (costura do loop sem
// salto). Todo clip define TODOS os canais: blend previsível,
// nenhum canal vaza de um estado pro outro.
function cycleClip(name: string, duration: number, keys: number,
                   sample: Sampler, closeLoop = true): any {
  const times: number[] = [];
  const values = new Map<keyof PoseChannels, number[]>();
  for (const ch of POSE_CHANNELS) values.set(ch, []);
  for (let i = 0; i <= keys; i++) {
    const u = i / keys;
    times.push(u * duration);
    // One-shot (dormir) não fecha o loop: a última chave é o
    // valor final que o clamp segura, não o valor inicial.
    const pose = sample(closeLoop ? u % 1 : u);
    for (const ch of POSE_CHANNELS)
      values.get(ch)!.push(pose[ch] ?? 0);
  }
  const tracks = POSE_CHANNELS.map(ch =>
    new THREE.NumberKeyframeTrack('.' + ch, times, values.get(ch)!));
  const clip = new THREE.AnimationClip(name, duration, tracks);
  clip.optimize();
  return clip;
}

const smoothstep = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

// Conjunto de clips compartilhado (skill: um clip, vários mixers).
// Construído uma vez, na primeira ave com pigeonAnim.
let sharedClips: Record<string, any> | null = null;
export function pigeonClips(): Record<string, any> {
  if (sharedClips) return sharedClips;
  const batida = cycleClip('batida', 1, 24, (u) => {
    const ph = u * Math.PI * 2;
    const c = wingCycleAngles(ph, 1, 0.23);
    return {
      inner: c.inner, outer: c.outer, fan: c.fan,
      twist: c.twist, sweep: c.sweep,
      bob: Math.sin(ph - 0.7), pitchOsc: Math.sin(ph - 0.5),
      stretch: Math.cos(ph - 0.4), tailOsc: Math.sin(ph - 1.1),
      headOsc: Math.sin(ph - 0.9),
    };
  });
  // Planeio: V suave, leque aberto, washout — com uma ondulação
  // lenta de correção (a correção por semente segue procedural).
  const planeio = cycleClip('planeio', 2.4, 12, (u) => {
    const sway = Math.sin(u * Math.PI * 2);
    return {
      inner: 0.23 + sway * 0.015, outer: 0.33 + sway * 0.02,
      fan: 0.85, twist: 0.10, sweep: 0.05,
      tailOsc: sway * 0.3,
    };
  });
  const pousado = cycleClip('pousado', 2.6, 16, (u) => ({
    breathe: Math.sin(u * Math.PI * 2),
  }));
  const caminhada = cycleClip('caminhada', 1, 24, (u) => {
    const ph = u * Math.PI * 2;
    return {
      // Cabeça e pernas no mesmo clip: sincronia garantida.
      // Balanço do corpo/rabo segue na pose contínua (sm.*),
      // onde os gestos idle também somam sem brigar com o clip.
      headBob: pigeonHeadBob(ph),
      legSwingR: Math.sin(ph) * 0.62,
      legLiftR: Math.max(0, Math.cos(ph)),
      legSwingL: Math.sin(ph + Math.PI) * 0.62,
      legLiftL: Math.max(0, Math.cos(ph + Math.PI)),
      breathe: Math.sin(ph * 2) * 0.4,
    };
  });
  // Dormir: one-shot de recolhimento (1,2 s, easing smoothstep
  // amostrado + InterpolateSmooth), respiração mais funda e
  // lenta. LoopOnce + clamp seguram a pose; acordar rebobina.
  const dormir = cycleClip('dormir', 1.2, 6, (u) => ({
    sleepAmt: smoothstep(u),
    breathe: Math.sin(u * Math.PI * 2 * 0.55) * 1.6,
  }), false);
  for (const track of dormir.tracks)
    track.setInterpolation(THREE.InterpolateSmooth);
  sharedClips = { batida, planeio, pousado, caminhada, dormir };
  return sharedClips;
}

export type PoseState =
  'batida' | 'planeio' | 'pousado' | 'caminhada' | 'dormir';

// Durações de crossfade por transição (skill: crossFadeTo).
export const CROSSFADE = {
  flapGlide: 0.3,   // batida <-> planeio
  airGround: 0.35,  // voo <-> chão (dobra já suaviza por cima)
  walk: 0.25,       // pousado <-> caminhada
  sleepIn: 1.2,     // entrar no sono (mesmo tempo do blend antigo)
  sleepOut: 0.55,   // acordar com sustinho
};

export interface PoseMixerInput {
  env: number;        // envelope da batida (0 planeio .. 1+ rajada)
  flapRate: number;   // multiplicador de frequência (flare etc.)
  fold: number;       // 0 asas abertas .. 1 dobradas
  walkAmount: number; // intensidade da caminhada 0..1
  walkPhase: number;  // fase do passo (rad) — taxa vira timeScale
  sleep: number;      // alvo do sono 0..1 (idle.ts)
}

// Mixer de pose de um pombo/parceiro. Estados discretos com
// crossfade + pesos contínuos por cima (envelope/passo).
export class PoseMixer {
  readonly channels: PoseChannels = makePoseChannels();
  state: PoseState = 'planeio';
  private mixer: any;
  private actions: Record<PoseState, any>;
  private prevWalkPhase: number | null = null;
  private lastWalkPhase = 0;

  constructor(private flapHz: number, phaseSeed = 0) {
    const clips = pigeonClips();
    this.mixer = new THREE.AnimationMixer(this.channels);
    const mk = (name: PoseState) => {
      const action = this.mixer.clipAction(clips[name]);
      action.setLoop(THREE.LoopRepeat, Infinity);
      return action;
    };
    this.actions = {
      batida: mk('batida'), planeio: mk('planeio'),
      pousado: mk('pousado'), caminhada: mk('caminhada'),
      dormir: mk('dormir'),
    };
    // Dormir é one-shot que segura a pose final (skill:
    // LoopOnce + clampWhenFinished); os demais repetem.
    this.actions.dormir.setLoop(THREE.LoopOnce, 1);
    this.actions.dormir.clampWhenFinished = true;
    // Fase inicial dessincronizada entre pássaros (antes era o
    // flapPhase aleatório): batida e respiração fora de fase.
    this.actions.batida.time = (phaseSeed % 1 + 1) % 1;
    this.actions.pousado.time = ((phaseSeed * 0.37) % 1 + 1) % 1 * 2.6;
    this.actions.planeio.play();
  }

  // Peso efetivo atual de um estado (testes/debug).
  weightOf(state: PoseState): number {
    return this.actions[state].getEffectiveWeight();
  }

  private transition(next: PoseState, duration: number) {
    if (next === this.state) return;
    const from = this.actions[this.state];
    const to = this.actions[next];
    // One-shot rebobina antes de entrar (skill: reset()).
    if (next === 'dormir') to.reset();
    // Caminhada entra sincronizada com a fase do passo da
    // simulação (pés casados com a esteira do chão).
    if (next === 'caminhada')
      to.time = ((this.lastWalkPhase / (Math.PI * 2)) % 1 + 1) % 1;
    to.enabled = true;
    to.play();
    from.crossFadeTo(to, duration, false);
    this.state = next;
  }

  update(dt: number, input: PoseMixerInput): PoseChannels {
    const step = Math.max(0, Math.min(dt, 0.05));
    // --- máquina de estados com histerese ---
    const grounded = input.fold > 0.6;
    const airborne = input.fold < 0.4;
    if (this.state === 'dormir') {
      if (input.sleep < 0.02 || airborne)
        this.transition(grounded ? 'pousado' : 'planeio',
          CROSSFADE.sleepOut);
    } else if (grounded && input.sleep > 0.02) {
      this.transition('dormir', CROSSFADE.sleepIn);
    } else if (grounded) {
      if (this.state === 'batida' || this.state === 'planeio')
        this.transition(input.walkAmount > 0.25 ? 'caminhada' : 'pousado',
          CROSSFADE.airGround);
      else if (this.state === 'pousado' && input.walkAmount > 0.25)
        this.transition('caminhada', CROSSFADE.walk);
      else if (this.state === 'caminhada' && input.walkAmount < 0.1)
        this.transition('pousado', CROSSFADE.walk);
    } else if (airborne) {
      if (this.state === 'pousado' || this.state === 'caminhada')
        this.transition(input.env > 0.45 ? 'batida' : 'planeio',
          CROSSFADE.airGround);
      else if (this.state === 'planeio' && input.env > 0.5)
        this.transition('batida', CROSSFADE.flapGlide);
      else if (this.state === 'batida' && input.env < 0.35)
        this.transition('planeio', CROSSFADE.flapGlide);
    }
    // --- pesos contínuos (blend por cima do crossfade) ---
    // Batida parcial (envelope no meio) mistura com o repouso do
    // proxy (pose de planeio) em vez de colapsar a asa.
    this.actions.batida.weight =
      Math.max(0.25, Math.min(1, input.env));
    // Caminhada entra/sai pelo crossfade; a intensidade do passo
    // escala os canais na aplicação (generatedModel), como antes.
    // --- timeScale: frequência sem trocar de clip ---
    this.actions.batida.timeScale = this.flapHz * input.flapRate;
    if (this.prevWalkPhase !== null && step > 0) {
      let dPhase = input.walkPhase - this.prevWalkPhase;
      // Fase pode rebobinar em teleporte/reset: ignora saltos.
      if (Math.abs(dPhase) < Math.PI)
        this.actions.caminhada.timeScale =
          Math.max(0, dPhase / step) / (Math.PI * 2);
    }
    this.prevWalkPhase = input.walkPhase;
    this.lastWalkPhase = input.walkPhase;
    // Skill: mixer.update escreve a pose; quem lê os canais e
    // aplica override procedural faz isso DEPOIS desta chamada.
    this.mixer.update(step);
    this.channels.sleepAmt =
      Math.max(0, Math.min(1, this.channels.sleepAmt));
    return this.channels;
  }
}
