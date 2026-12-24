// Pombo Hunyuan (build 11, segmentação corrigida na 12). Desde a
// build 15 ele usa o MESMO código de animação do corvo/gaivota
// (generatedModel.ts) — aqui mora só a configuração dele. Antes
// havia uma cópia inteira do animate() que divergia a cada build.
import type { Species } from './species';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { createGeneratedBird, GeneratedBirdConfig } from './generatedModel';
import { PIGEON_VERTS_B64, PIGEON_COLORS_B64, PIGEON_VERT_SCALE, PIGEON_PARTS } from './pigeonData';

// A referência tem a cabeça virada ~35° pra esquerda do corpo
// (bico em x=-0,31); endireitar gira a cabeça inteira no pivô do
// pescoço, o deslocamento em x recentra cabeça/bico/olhos e o
// roll compensa a inclinação da cabeça na referência (build 15:
// o pescoço ainda parecia torto no aparelho).
export const HEAD_STRAIGHTEN = 0.63; // medido: bico a -36,3° do eixo
export const HEAD_BASE_X = 0.065; // bico centrado no eixo do corpo

// Olhos simétricos no referencial da cabeça virada e embutidos na
// malha (build 15: centros recuados pra dentro da cabeça e raio
// menor — antes ficavam pra fora da silhueta). Depois de
// endireitar, mesma altura e equidistantes do bico.
export const PIGEON_EYES = [
  { center: [-0.055, 0.263, 0.142], dir: [0.06, 0.08, 0.99] },
  // Esquerdo um pouco mais pra fora: a malha tem uma crista sobre
  // ele que o enterrava de frente (build 15).
  { center: [-0.271, 0.261, 0.038], dir: [-0.95, 0.08, 0.28] },
] as const;

export const PIGEON_CONFIG: GeneratedBirdConfig = {
  kind: 'pombo-hunyuan',
  vertsB64: PIGEON_VERTS_B64, colorsB64: PIGEON_COLORS_B64,
  vertScale: PIGEON_VERT_SCALE, parts: PIGEON_PARTS,
  meshScale: 0.68, meshOffset: [0, 0.068, -0.068], // envergadura ~0,95 m
  headPivot: [0, 0.23, 0.46], headStraighten: HEAD_STRAIGHTEN,
  headBaseX: HEAD_BASE_X, headRoll: -0.13, headAxisX: -0.065,
  legPivotY: -0.62, legTuck: 0.65, wingRestU: [0.62, 0.78, 0.02],
  eyes: PIGEON_EYES.map(e => ({
    center: [...e.center] as [number, number, number],
    dir: [...e.dir] as [number, number, number],
  })),
  eyeR: 0.078, eyeColor: 0xf06a12, // olho laranja do pombo
  roughness: 0.72, metalness: 0.02,
  openSpan: 2.57,
};

export function createPigeon(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  return createGeneratedBird(sp, PIGEON_CONFIG, opts);
}
