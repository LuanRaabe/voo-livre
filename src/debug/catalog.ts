// Catálogo do menu de debug (build 17): TODOS os modelos usados
// no jogo e suas animações/variantes, numa lista só que alimenta
// a tela do viewer e os testes (modelo novo no jogo entra aqui e
// o teste cobra animação/variante coerentes). Só metadados — a
// construção usa as fábricas reais (createBirdModel, propMesh,
// createCarModel, createPedestrianModel, createFoodModel e os
// procedurais de world/proceduralModels.ts).
import { SPECIES } from '../birds/species';
import { BIRD_ANIMATION_DEFS } from './birdAnimations';
import {
  BARRACA_STRIPE_VARIANTS, GUARDA_SOL_STRIPE_VARIANTS,
} from '../world/propModels';
import { CAR_COLORS } from '../gameplay/cars';
import { PEDESTRIAN_VARIANTS } from '../gameplay/pedestrians';
import { FOOD_LABEL } from '../gameplay/food';
import {
  LEAF_COLORS, PALM_TINTS, BENCH_COLORS,
} from '../world/proceduralModels';

export type DebugModelKind =
  'bird' | 'prop' | 'car' | 'pedestrian' | 'procedural' | 'food' | 'effect';
export interface DebugAnimation {
  id: string; name: string; duration: number; description: string;
}
export interface DebugVariant { id: string; name: string; color?: number; }
export interface DebugModel {
  id: string; name: string; group: string; origin: string;
  kind: DebugModelKind;
  sourceId: string; // espécie / prop / comida / procedural de origem
  note: string;
  animations: DebugAnimation[];
  variants: DebugVariant[];
}

const staticAnim: DebugAnimation[] = [{
  id: 'parado', name: 'Parado (pose do jogo)', duration: 1,
  description: 'Modelo estático no mundo: sem animação própria, só variantes de cor/tamanho.',
}];
const colorVariants = (colors: number[], names: string[]): DebugVariant[] =>
  colors.map((color, i) => ({ id: String(i), name: names[i] || ('Variante ' + (i + 1)), color }));

const birdModels: DebugModel[] = SPECIES.map(sp => ({
  id: 'ave-' + sp.id,
  name: sp.name,
  group: 'Aves',
  origin: 'Gerado (Hunyuan3D) + animação por código',
  kind: 'bird' as const,
  sourceId: sp.id,
  note: sp.tagline + ' Mesmo modelo do jogador e dos bots.',
  animations: BIRD_ANIMATION_DEFS
    .filter(a => !a.gullOnly || sp.waterLanding)
    .map(a => ({ id: a.id, name: a.name, duration: a.duration, description: a.description })),
  variants: SPECIES.map(s => ({ id: s.id, name: s.name, color: s.colors.body })),
}));

const propModels: DebugModel[] = [
  {
    id: 'barraca', name: 'Barraca de feira', group: 'Estruturas geradas',
    origin: 'Gerado (Hunyuan3D), pintado por face',
    kind: 'prop', sourceId: 'barraca',
    note: 'Balcão, banquinhos e mercadoria numa malha só; fileira da orla/feira.',
    animations: staticAnim,
    variants: colorVariants(BARRACA_STRIPE_VARIANTS,
      ['Verde-azulado', 'Vermelho', 'Amarelo', 'Azul']),
  },
  {
    id: 'palmeira', name: 'Palmeira', group: 'Estruturas geradas',
    origin: 'Gerado (Hunyuan3D), pintado por face',
    kind: 'prop', sourceId: 'palmeira',
    note: 'Tronco curvo, copa pousável a ~6,3 m. Variantes são o tint sutil do jogo.',
    animations: staticAnim,
    variants: colorVariants(PALM_TINTS,
      ['Natural', 'Verde-claro', 'Ensolarado', 'Azulado']),
  },
  {
    id: 'guarda-sol', name: 'Guarda-sol + cadeira', group: 'Estruturas geradas',
    origin: 'Gerado (Hunyuan3D), pintado por face',
    kind: 'prop', sourceId: 'guarda-sol',
    note: 'Copa, haste inclinada, cadeira e areia numa malha só; dá pra pousar na copa.',
    animations: staticAnim,
    variants: colorVariants(GUARDA_SOL_STRIPE_VARIANTS,
      ['Coral', 'Verde-azulado', 'Amarelo', 'Rosa']),
  },
  {
    id: 'carro', name: 'Carro', group: 'Veículos e pessoas',
    origin: 'Gerado (Hunyuan3D) + rodas segmentadas',
    kind: 'car', sourceId: 'carro',
    note: 'Hatch de 4,3 m; no jogo as rodas são instanciadas e giram pela distância.',
    animations: [
      { id: 'rodas', name: 'Andando (rodas girando)', duration: 2,
        description: 'Rodas girando pela distância percorrida, esteira do chão andando.' },
      { id: 'parado', name: 'Parado', duration: 1,
        description: 'Carro estacionado/freado, rodas quietas.' },
    ],
    variants: colorVariants(CAR_COLORS,
      ['Vermelho', 'Branco', 'Azul', 'Amarelo', 'Verde-azulado', 'Cinza', 'Preto', 'Laranja']),
  },
  {
    id: 'pedestre', name: 'Pedestre', group: 'Veículos e pessoas',
    origin: 'Gerado (Hunyuan3D) + balanço por código',
    kind: 'pedestrian', sourceId: 'pedestre',
    note: '1,73 m, modelo estático animado por balanço/quique (sem segmentar braços/pernas).',
    animations: [
      { id: 'andando', name: 'Andando', duration: 2,
        description: 'Balanço lateral + quique + inclinação sincronizados ao passo.' },
      { id: 'assustado', name: 'Assustado', duration: 2,
        description: 'Pássaro encostou: passo rápido e balanço exagerado.' },
      { id: 'coco', name: 'Levou cocô', duration: 2,
        description: 'Para e pula balançando, com squash.' },
      { id: 'parado', name: 'Parado', duration: 1,
        description: 'Pose base do modelo, sem balanço.' },
    ],
    variants: PEDESTRIAN_VARIANTS.map((v, i) => ({
      id: String(i), name: 'Roupa ' + (i + 1), color: v.shirt,
    })),
  },
];

const proceduralModels: DebugModel[] = [
  {
    id: 'arvore', name: 'Árvore', group: 'Procedurais do mundo',
    origin: 'Procedural (tronco + copas facetadas instanciadas)',
    kind: 'procedural', sourceId: 'arvore',
    note: 'Copa sólida e pousável; seed muda tamanho e tom do verde.',
    animations: staticAnim,
    variants: colorVariants(LEAF_COLORS,
      ['Verde 1', 'Verde 2', 'Verde 3', 'Verde 4', 'Verde 5', 'Verde 6']),
  },
  {
    id: 'arbusto', name: 'Arbusto', group: 'Procedurais do mundo',
    origin: 'Procedural (copa facetada instanciada)',
    kind: 'procedural', sourceId: 'arbusto',
    note: 'Espalhado nos parques, sem colisão.',
    animations: staticAnim,
    variants: colorVariants(LEAF_COLORS,
      ['Verde 1', 'Verde 2', 'Verde 3', 'Verde 4', 'Verde 5', 'Verde 6']),
  },
  {
    id: 'banco', name: 'Banco', group: 'Procedurais do mundo',
    origin: 'Procedural (réguas fundidas numa geometria)',
    kind: 'procedural', sourceId: 'banco',
    note: 'Assento em réguas, encosto vazado, braços e pernas; pousável.',
    animations: staticAnim,
    variants: colorVariants(BENCH_COLORS, ['Madeira', 'Verde-azulado', 'Laranja', 'Azul']),
  },
  {
    id: 'poste', name: 'Poste de luz', group: 'Procedurais do mundo',
    origin: 'Procedural (poste + braço + luminária)',
    kind: 'procedural', sourceId: 'poste',
    note: 'Na rua e sobre o deck do píer; braço aponta pra pista.',
    animations: staticAnim,
    variants: [
      { id: '0', name: 'Braço pra frente' }, { id: '1', name: 'Braço pra direita' },
      { id: '2', name: 'Braço pra trás' }, { id: '3', name: 'Braço pra esquerda' },
    ],
  },
  {
    id: 'lixeira', name: 'Lixeira', group: 'Procedurais do mundo',
    origin: 'Procedural (caixa + tampa)',
    kind: 'procedural', sourceId: 'lixeira',
    note: 'Nas calçadas e praças, sólida.',
    animations: staticAnim,
    variants: [{ id: '0', name: 'Padrão' }],
  },
  {
    id: 'guarda-corpo', name: 'Guarda-corpo do píer', group: 'Procedurais do mundo',
    origin: 'Procedural (dois trilhos + montantes)',
    kind: 'procedural', sourceId: 'guarda-corpo',
    note: 'Trecho de 4 m da borda do píer; dá pra pousar no trilho.',
    animations: staticAnim,
    variants: [{ id: '0', name: 'Trecho de 4 m' }],
  },
  {
    id: 'predio', name: 'Prédio / fachada', group: 'Procedurais do mundo',
    origin: 'Procedural (caixa + textura de fachada + detalhe instanciado)',
    kind: 'procedural', sourceId: 'predio',
    note: 'Lote representativo 4×3 células: térreo comercial, varandas, AC, toldo, laje com parapeito.',
    animations: staticAnim,
    variants: [
      { id: 'baixo-caixa', name: "Baixo · caixa-d'água" },
      { id: 'medio-antena', name: 'Médio · antena' },
      { id: 'alto', name: "Alto · caixa-d'água" },
      { id: 'alto-fachada-b', name: 'Alto · fachada B' },
    ],
  },
  {
    id: 'pier', name: 'Píer', group: 'Procedurais do mundo',
    origin: 'Procedural (deck de tábuas + estacas + guarda-corpo)',
    kind: 'procedural', sourceId: 'pier',
    note: 'Trecho do deck (1,2 m sobre a água no jogo), andável e pousável.',
    animations: staticAnim,
    variants: [
      { id: 'reto', name: 'Trecho reto' },
      { id: 'ponta', name: 'Ponta larga' },
    ],
  },
];

const foodModels: DebugModel[] = Object.keys(FOOD_LABEL).map(kind => ({
  id: 'comida-' + kind,
  name: 'Comida: ' + FOOD_LABEL[kind],
  group: 'Comidas',
  origin: 'Procedural (primitivas fundidas + anel de destaque)',
  kind: 'food' as const,
  sourceId: kind,
  note: 'Flutua e gira no mundo pra ser enxergada de longe; radar aponta pra ela.',
  animations: [
    { id: 'girando', name: 'Flutuando e girando', duration: 4,
      description: 'A animação real da comida no mundo (sobe-desce + giro).' },
    { id: 'parado', name: 'Parado', duration: 1,
      description: 'Pose base, sem flutuar.' },
  ],
  variants: [{ id: '0', name: 'Padrão' }],
}));

const effectModels: DebugModel[] = [
  {
    id: 'nuvem', name: 'Nuvem', group: 'Cena e efeitos',
    origin: 'Procedural (3 puffs facetados instanciados)',
    kind: 'effect', sourceId: 'nuvem',
    note: 'Um grupo de puffs em escala de palco; no jogo são 64 grupos derivando (base 20–50 m).',
    animations: [
      { id: 'derivando', name: 'Derivando', duration: 6,
        description: 'Deriva devagar com o vento, como no céu do jogo.' },
      { id: 'parado', name: 'Parado', duration: 1, description: 'Pose base.' },
    ],
    variants: [{ id: '0', name: 'Padrão' }],
  },
  {
    id: 'coco', name: 'Cocô (gota + splash)', group: 'Cena e efeitos',
    origin: 'Procedural (esfera alongada + disco)',
    kind: 'effect', sourceId: 'coco',
    note: 'A alma do jogo: cai com gravidade e espirra no alvo/chão.',
    animations: [
      { id: 'queda', name: 'Queda e splash', duration: 2,
        description: 'Gota caindo e splash abrindo no chão, em loop.' },
      { id: 'parado', name: 'Parado (splash)', duration: 1,
        description: 'Só a mancha no chão.' },
    ],
    variants: [{ id: '0', name: 'Padrão' }],
  },
];

export const DEBUG_MODELS: DebugModel[] = [
  ...birdModels, ...propModels, ...proceduralModels, ...foodModels, ...effectModels,
];
export const debugModelById = (id: string) =>
  DEBUG_MODELS.find(m => m.id === id) || DEBUG_MODELS[0];
