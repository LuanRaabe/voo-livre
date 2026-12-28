// Pombo Hunyuan (build 11, segmentação corrigida na 12). Desde a
// build 15 ele usa o MESMO código de animação do corvo/gaivota
// (generatedModel.ts) — aqui mora só a configuração dele. Antes
// havia uma cópia inteira do animate() que divergia a cada build.
import type { Species } from './species';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { createGeneratedBird, GeneratedBirdConfig } from './generatedModel';

// A referência tem a cabeça virada ~35° pra esquerda do corpo
// (bico em x=-0,31); endireitar gira a cabeça inteira no pivô do
// pescoço, o deslocamento em x recentra cabeça/bico/olhos e o
// roll compensa a inclinação da cabeça na referência (build 15:
// o pescoço ainda parecia torto no aparelho).
export const HEAD_STRAIGHTEN = 0.63; // medido: bico a -36,3° do eixo
export const HEAD_BASE_X = 0.065; // bico centrado no eixo do corpo

// Olhos simétricos no MUNDO depois de endireitar (build 19:
// centros resolvidos por Newton na pose pousada sobre a malha
// SDF nova — antes x +0,057/-0,040, alturas diferentes).
// Embutidos na
// malha (build 15: centros recuados pra dentro da cabeça e raio
// menor — antes ficavam pra fora da silhueta). Depois de
// endireitar, mesma altura e equidistantes do bico.
export const PIGEON_EYES = [
  { center: [-0.126, 0.259, 0.219], dir: [-0.060, 0.097, 0.993] },
  // Esquerdo um pouco mais pra fora: a malha tem uma crista sobre
  // ele que o enterrava de frente (build 15).
  { center: [-0.324, 0.231, 0.073], dir: [-0.937, -0.053, 0.346] },
] as const;

export const PIGEON_CONFIG: GeneratedBirdConfig = {
  kind: 'pombo-hunyuan', asset: 'pombo',
  pivots: { body: [0, 0, 0], head: [0, 0.23, 0.46], wingRInner: [0.3, 0.02, 0.28], wingROuter: [0.624, 0.427, 0.29], wingLInner: [-0.3, 0.02, 0.28], wingLOuter: [-0.624, 0.427, 0.29], tail: [0, -0.52, -0.22], legR: [0.13, -0.62, 0.16], legL: [-0.13, -0.62, 0.16] },
  eyePlacements: [[-0.1227, 0.2547, 0.1694], [-0.3082, 0.2309, 0.0676]],
  meshScale: 0.68, meshOffset: [0, 0.066, -0.068], // envergadura ~0,95 m
  headPivot: [0, 0.23, 0.46], headStraighten: HEAD_STRAIGHTEN,
  headBaseX: HEAD_BASE_X, headRoll: -0.13, headAxisX: -0.065,
  legPivotY: -0.62, legTuck: 0.65, wingRestU: [0.62, 0.78, 0.02],
  eyes: PIGEON_EYES.map(e => ({
    center: [...e.center] as [number, number, number],
    dir: [...e.dir] as [number, number, number],
  })),
  eyeR: 0.086, eyeColor: 0xf06a12, eyeVariant: 0, // olho laranja do pombo
  roughness: 0.72, metalness: 0.02,
  openSpan: 2.57,
};

export function createPigeon(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  return createGeneratedBird(sp, PIGEON_CONFIG, opts);
}

// Pombo construído por peças (build 72, tools/assets-pipeline/
// pombo.py) — SÓ no debug, pra comparar com o atual lado a lado
// antes de qualquer troca no jogo. Mesmo referencial de malha,
// mesmos pivôs e mesmo rig de 9 ossos do pombo atual, então a
// animação é a mesma sem ajuste; a cabeça já nasce reta e
// simétrica (nada de endireitar referência virada) e os olhos
// são equidistantes do bico, na mesma altura, embutidos na
// calota da cabeça construída.
export const PIGEON_NEW_CONFIG: GeneratedBirdConfig = {
  ...PIGEON_CONFIG,
  kind: 'pombo-construido', asset: 'pombo-novo',
  eyePlacements: [[0.15, 0.24, 0.28], [-0.15, 0.24, 0.28]],
  headStraighten: 0, headBaseX: 0, headRoll: 0, headAxisX: 0,
  eyes: [
    { center: [0.15, 0.47, 0.74], dir: [0.52, 0.22, 0.83] },
    { center: [-0.15, 0.47, 0.74], dir: [-0.52, 0.22, 0.83] },
  ],
};

export function createPigeonNovo(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  return createGeneratedBird(sp, PIGEON_NEW_CONFIG, opts);
}
