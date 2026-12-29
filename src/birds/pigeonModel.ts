// Pombo procedural estilizado (build 81, tools/assets-pipeline/
// pombo_procedural.py) — geometria gerada por código, cores por
// vértice (COLOR_0), sem textura/UV, um material PBR e rig de 9
// ossos nos mesmos pivôs. Usa o MESMO código de animação do
// corvo/gaivota (generatedModel.ts); aqui mora só a configuração.
// O pombo antigo do Hunyuan virou histórico (referencias/).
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

// Olhos simétricos do pombo procedural (geometria própria embutida
// na malha; a config mantém os campos pra testes/compatibilidade).
export const PIGEON_EYES = [
  { center: [0.15, 0.24, 0.28], dir: [0.52, 0.22, 0.83] },
  { center: [-0.15, 0.24, 0.28], dir: [-0.52, 0.22, 0.83] },
] as const;

export const PIGEON_CONFIG: GeneratedBirdConfig = {
  kind: 'pombo-procedural', asset: 'pombo',
  pivots: { body: [0, 0, 0], head: [0, 0.23, 0.46], wingRInner: [0.3, 0.02, 0.28], wingROuter: [0.624, 0.427, 0.29], wingLInner: [-0.3, 0.02, 0.28], wingLOuter: [-0.624, 0.427, 0.29], tail: [0, -0.52, -0.22], legR: [0.13, -0.62, 0.16], legL: [-0.13, -0.62, 0.16] },
  eyePlacements: [[0.15, 0.24, 0.28], [-0.15, 0.24, 0.28]],
  meshScale: 0.68, meshOffset: [0, 0.066, -0.068], // envergadura ~0,95 m
  // A malha procedural já nasce reta e simétrica: sem endireitar.
  headPivot: [0, 0.23, 0.46], headStraighten: 0,
  headBaseX: 0, headRoll: 0, headAxisX: 0,
  legPivotY: -0.62, legTuck: 0.65, wingRestU: [0.62, 0.78, 0.02],
  // Build 87 (poses de referência): asa-remo de corda larga
  // dobra rente ao flanco — envergadura pra baixo/trás e
  // normal virada pra trás, pra concha oval deitar sobre o
  // corpo em vez de virar escudo ao lado da cabeça.
  foldInnerU: [0.06, -0.62, -0.78], foldInnerN: [0.85, -0.05, -0.52],
  foldOuterU: [0.0, -0.42, -0.91], foldOuterN: [0.92, 0.0, -0.39],
  eyes: PIGEON_EYES.map(e => ({
    center: [...e.center] as [number, number, number],
    dir: [...e.dir] as [number, number, number],
  })),
  // Olhos escuros já são geometria da própria malha (sem olhos.glb).
  bakedEyes: true,
  pigeonAnim: true, // build 88: animações refeitas (parceiro herda)
  eyeR: 0.086, eyeColor: 0x14161c, eyeVariant: 0,
  roughness: 0.72, metalness: 0.02,
  openSpan: 3.26, // medido no planeio (build 87): ~1,5x o comprimento
};

export function createPigeon(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  return createGeneratedBird(sp, PIGEON_CONFIG, opts);
}

// Parceiro da História (build 84): mesmo gerador procedural do
// Freebuff, paleta marrom/caramelo da referência do Luan —
// asset próprio (parceiro.glb), mesmo rig/pivôs/animações.
export const PARTNER_CONFIG: GeneratedBirdConfig = {
  ...PIGEON_CONFIG,
  kind: 'parceiro-procedural', asset: 'parceiro',
};

export function createPartnerPigeon(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  return createGeneratedBird(sp, PARTNER_CONFIG, opts);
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
  bakedEyes: false,
  headStraighten: 0, headBaseX: 0, headRoll: 0, headAxisX: 0,
  eyes: [
    { center: [0.15, 0.47, 0.74], dir: [0.52, 0.22, 0.83] },
    { center: [-0.15, 0.47, 0.74], dir: [-0.52, 0.22, 0.83] },
  ],
};

export function createPigeonNovo(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  return createGeneratedBird(sp, PIGEON_NEW_CONFIG, opts);
}
