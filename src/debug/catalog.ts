// Catálogo do menu de debug (builds 30-32): TODOS os modelos
// usados no jogo e suas animações/variantes, numa lista só que
// alimenta a tela do viewer e os testes. Build 30 migrou todos
// os assets pro pipeline do carro (GLB + atlas de paleta + AO
// assado); build 31 inclui os GLBs LOD das aves; build 32 liga
// o kit de prédio e os props GLB no mundo (anel interno) com
// LODs próprios no anel externo — todos inspecionáveis um a um.
// Cada modelo GLB mostra as métricas antes/depois na nota. Só
// metadados — a construção usa as fábricas reais do jogo.
import { SPECIES } from '../birds/species';
import { BIRD_ANIMATION_DEFS } from './birdAnimations';
import { CAR_COLORS } from '../gameplay/cars';
import { PEDESTRIAN_VARIANTS } from '../gameplay/pedestrians';
import { PED_CLIPS } from '../gameplay/pedestrianModel';
import { FOOD_LABEL, FOOD_ASSET } from '../gameplay/food';
// Tons de folha (variantes do atlas de arvore/arbusto GLB).
const LEAF_COLORS = [0x4e8f52, 0x5da05e, 0x3f7f4c, 0x6fae63, 0x7fae57, 0x35704a];
import { ASSET_METRICS } from '../assets/glbAssets';
import {
  CREATURE_ANIMS, CREATURE_VARIANTS, CreatureId,
} from '../birds/creatureModel';

export type DebugModelKind =
  'bird' | 'creature' | 'glb' | 'car' | 'pedestrian' | 'food' | 'effect';
export interface DebugAnimation {
  id: string; name: string; duration: number; description: string;
}
export interface DebugVariant { id: string; name: string; color?: number; }
export interface DebugModel {
  id: string; name: string; group: string; origin: string;
  kind: DebugModelKind;
  sourceId: string; // espécie / asset / comida / procedural de origem
  assetId?: string; // GLB exato quando difere da fonte (LOD, fritas)
  lod?: boolean;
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

// Nota de métricas antes/depois do asset migrado (builds 30-31).
// tris/drawCalls são os renderizados; uniqueTris/uniquePrimitives
// são os gravados no arquivo. Só diferem quando uma malha é
// reutilizada por vários nós (roda do carro ×4).
export function metricsNote(asset: string): string {
  const m = ASSET_METRICS[asset];
  if (!m) return '';
  const kb = (m.bytes / 1024).toFixed(0);
  const before = m.beforeTris
    ? ` Antes: ${m.beforeTris.toLocaleString('pt-BR')} tri` +
      (m.beforeChars
        ? ` e ${Math.round(m.beforeChars / 1024)} KB de base64 no bundle.`
        : ' embutidos.')
    : '';
  const unique = m.uniqueTris !== m.tris
    ? ` No arquivo são ${m.uniqueTris.toLocaleString('pt-BR')} tri ` +
      `únicos em ${m.uniquePrimitives} primitivas (malha reutilizada).`
    : '';
  return `GLB renderizado: ${m.tris.toLocaleString('pt-BR')} tri, ` +
    `${m.drawCalls} draw call${m.drawCalls > 1 ? 's' : ''}, ` +
    `${kb} KB fora do bundle, 1 material, AO assado.${unique}${before}`;
}

// Aves do elenco (galinha/dragão têm entradas próprias de
// criatura abaixo, com as animações deles — build 56).
const birdModels: DebugModel[] = SPECIES
  .filter(sp => sp.kind === 'ave').flatMap(sp => {
  const animations = BIRD_ANIMATION_DEFS
    .filter(a => !a.gullOnly || sp.waterLanding)
    .map(a => ({ id: a.id, name: a.name, duration: a.duration, description: a.description }));
  const variants = SPECIES.map(s => ({ id: s.id, name: s.name, color: s.colors.body }));
  return [
    {
      id: 'ave-' + sp.id,
      name: sp.name,
      group: 'Aves',
      origin: 'GLB decimado do original (Hunyuan3D) + animação por código',
      kind: 'bird' as const,
      sourceId: sp.id,
      assetId: sp.id,
      note: sp.tagline + ' Mesmo modelo do jogador; bots usam o LOD. ' +
        metricsNote(sp.id),
      animations,
      variants,
    },
    {
      id: 'ave-' + sp.id + '-lod',
      name: sp.name + ' (LOD dos bots)',
      group: 'Aves',
      origin: 'GLB LOD decimado do original + animação por código',
      kind: 'bird' as const,
      sourceId: sp.id,
      assetId: sp.id + '-lod',
      lod: true,
      note: 'Versão leve que os outros pássaros usam no mundo, com ' +
        'a mesma skin de 9 ossos e as mesmas animações. ' +
        metricsNote(sp.id + '-lod'),
      animations,
      variants,
    },
  ];
});

// Galinha e dragãozinho — jogáveis desde a build 56 (escolha
// de personagens), refeitos do começo na build 58 (SDF liso
// fiel ao base, rig próprio, asa normal), com as animações
// próprias inspecionáveis aqui (mesmo modelo do jogo, olhos
// inclusos).
const creatureModels: DebugModel[] = ([
  {
    id: 'galinha', name: 'Galinha',
    note: 'Bem rechonchuda, asinhas curtas, crista e barbela ' +
      'vermelhas, rabo empinado em leque. Skin de 9 ossos como ' +
      'as aves; bater asinhas é esforço cômico.',
  },
  {
    id: 'dragao', name: 'Dragãozinho',
    note: 'Quadrúpede fofo de asas largas de membrana em ' +
      'tamanho normal (~1,95 m planando), chifrinhos, barriga ' +
      'de placas e rabo com ponta de seta. Rig original de ' +
      '11 ossos e animação por código: asa fecha junto ao ' +
      'corpo no chão como as aves, bate no plano horizontal ' +
      'e plana em V leve.',
  },
] as { id: CreatureId; name: string; note: string }[]).flatMap(c => {
  const animations = CREATURE_ANIMS[c.id].map(a => ({ ...a }));
  const variants = CREATURE_VARIANTS[c.id].map((v, i) => ({
    id: String(i), name: v.name, color: v.color,
  }));
  const origin = 'GLB base Hunyuan3D refeito pelo método das ' +
    'aves (remesh SDF liso sem pontas + QEM, build 58), ' +
    'textura pintada nítida por texel (tile 1024) embutida ' +
    'no GLB, skin própria (' +
    (c.id === 'dragao' ? '11 ossos quadrúpede' : '9 ossos') +
    ') e animação por código';
  return [
    {
      id: c.id, name: c.name, group: 'Personagens',
      origin, kind: 'creature' as const, sourceId: c.id,
      assetId: c.id,
      note: c.note + ' Jogável na escolha de personagens. ' +
        metricsNote(c.id),
      animations, variants,
    },
    {
      id: c.id + '-lod', name: c.name + ' (LOD)',
      group: 'Personagens',
      origin, kind: 'creature' as const, sourceId: c.id,
      assetId: c.id + '-lod', lod: true,
      note: 'Versão leve do mesmo modelo, mesma skin e ' +
        'animações. ' + metricsNote(c.id + '-lod'),
      animations, variants,
    },
  ];
});

const glbModels: DebugModel[] = [
  {
    id: 'barraca', name: 'Barraca de feira', group: 'Estruturas (GLB)',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'barraca',
    note: 'Balcão, banquinhos, cocos e mercadoria; fileira da orla/feira. ' +
      metricsNote('barraca'),
    animations: staticAnim,
    variants: colorVariants([0x25a79b, 0xd95f4b, 0xe3b34c, 0x5b7fa6],
      ['Verde-azulado', 'Vermelho', 'Amarelo', 'Azul']),
  },
  {
    id: 'palmeira', name: 'Palmeira', group: 'Estruturas (GLB)',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'palmeira',
    note: 'Tronco curvo sólido; copa sem colisão (build 49), voa através das folhas. Variantes são os tons de folha do atlas. ' +
      metricsNote('palmeira'),
    animations: staticAnim,
    variants: colorVariants([0x3f9e4d, 0x4fae57, 0x55a83f, 0x379e63],
      ['Natural', 'Verde-claro', 'Ensolarado', 'Azulado']),
  },
  {
    id: 'guarda-sol', name: 'Guarda-sol + cadeira', group: 'Estruturas (GLB)',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'guarda-sol',
    note: 'Copa listrada, haste inclinada, cadeira e areia; dá pra pousar na copa. ' +
      metricsNote('guarda-sol'),
    animations: staticAnim,
    variants: colorVariants([0xf27059, 0x25a79b, 0xe3b34c, 0xc96f8a],
      ['Coral', 'Verde-azulado', 'Amarelo', 'Rosa']),
  },
  {
    id: 'arvore', name: 'Árvore', group: 'Estruturas (GLB)',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'arvore',
    note: 'Tronco com galhos sólido; copa de bolhas facetadas sem colisão (build 49). ' +
      metricsNote('arvore'),
    animations: staticAnim,
    variants: colorVariants(LEAF_COLORS,
      ['Verde 1', 'Verde 2', 'Verde 3', 'Verde 4', 'Verde 5', 'Verde 6']),
  },
  {
    id: 'banco', name: 'Banco', group: 'Estruturas (GLB)',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'banco',
    note: 'Réguas de madeira, laterais de ferro verde, pousável. ' +
      metricsNote('banco'),
    animations: staticAnim,
    variants: colorVariants([0xd98e4a, 0x3f8f83, 0xdd7a52, 0x5b7fa6],
      ['Madeira', 'Verde-azulado', 'Laranja', 'Azul']),
  },
  {
    id: 'poste', name: 'Poste de luz', group: 'Estruturas (GLB)',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'poste',
    note: 'Poste verde de dois globos; na rua e sobre o deck do píer. ' +
      metricsNote('poste'),
    animations: staticAnim,
    variants: [
      { id: '0', name: 'Braços em X' }, { id: '1', name: 'Braços em Z' },
      { id: '2', name: 'Braços em X (180°)' }, { id: '3', name: 'Braços em Z (270°)' },
    ],
  },
  {
    id: 'predio', name: 'Prédio / kit da orla', group: 'Estruturas (GLB)',
    origin: 'Kit GLB (térreo + andar repetível + topo) (build 30)',
    kind: 'glb', sourceId: 'predio',
    note: 'Kit empilhável sem distorcer a fachada: térreo comercial, ' +
      'andar de 3,2 m com varandas e topo com caixa-d\'água. É o ' +
      'prédio do mundo em todos os anéis (tiles na largura, andares ' +
      'empilhados, variante por prédio, varanda/toldo pousáveis); ' +
      'fora do chunk do jogador entra o kit LOD do mesmo builder. ' +
      metricsNote('predio'),
    animations: staticAnim,
    variants: colorVariants(
      [0xf6d9c3, 0xcfe3dd, 0xf3e5b8, 0xd8e2f0, 0xf6cdd3, 0xe2d8f0],
      ['Pêssego', 'Verde-água', 'Areia', 'Azul-claro', 'Rosa', 'Lavanda']),
  },
  {
    id: 'pier', name: 'Píer (módulo)', group: 'Estruturas (GLB)',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'pier',
    note: 'Módulo 4×4 de tábuas sobre estacas (topo 1,2 m) + ' +
      'guarda-corpo de madeira; o jogo instancia por célula do deck. ' +
      metricsNote('pier'),
    animations: staticAnim,
    variants: [{ id: '0', name: 'Módulo com guarda-corpo' }],
  },
  {
    id: 'carro', name: 'Carro', group: 'Veículos e pessoas',
    origin: 'GLB loft arredondado + atlas de paleta (builds 27-30)',
    kind: 'car', sourceId: 'carro',
    note: 'Hatch de 4,3 m aprovado como piloto e agora oficial no jogo; ' +
      'rodas separadas girando, variante troca a coluna do atlas. ' +
      metricsNote('carro'),
    animations: [
      { id: 'rodas', name: 'Andando (rodas girando)', duration: 2,
        description: 'Rodas separadas girando pela distância, esteira do chão andando.' },
      { id: 'parado', name: 'Parado', duration: 1,
        description: 'Carro estacionado/freado, rodas quietas.' },
    ],
    variants: colorVariants(CAR_COLORS,
      ['Vermelho vivo', 'Branco', 'Azul', 'Amarelo', 'Verde-azulado', 'Cinza', 'Preto', 'Laranja']),
  },
  {
    id: 'pedestre', name: 'Pedestre', group: 'Veículos e pessoas',
    origin: 'Base Hunyuan refeito: textura pintada + rig/clips próprios (builds 39-40)',
    kind: 'pedestrian', sourceId: 'pedestre',
    note: '1,73 m, textura pintada sobre a superfície (rosto, ' +
      'cabelo, emblema), 12 roupas em tiles 512². Marcha humana ' +
      'autoral: sola plana em contato, tronco ereto, grounding ' +
      'assado; no jogo a cadência casa com a velocidade da rua. ' +
      metricsNote('pedestre'),
    animations: PED_CLIPS.map(c => ({
      id: c.name, name: c.name, duration: c.duration,
      description: c.name === 'Walk' || c.name === 'Walk_Female'
        ? 'Caminhada do jogo (metade dos pedestres cada).'
        : c.name === 'Jog' ? 'Corrida leve — pedestre assustado no jogo.'
        : c.name === 'Idle_A' ? 'Parado respirando — "levou cocô" no jogo.'
        : 'Clip autoral (só debug).',
    })),
    variants: PEDESTRIAN_VARIANTS.map((v, i) => ({
      id: String(i), name: 'Roupa ' + (i + 1), color: v.shirt,
    })),
  },
];

// Build 32: LODs do mundo (anel vizinho/externo dos chunks),
// mesmo builder/atlas/variantes do modelo completo.
const lodModels: DebugModel[] = [
  'barraca', 'palmeira', 'guarda-sol', 'arvore', 'banco', 'poste',
  'predio',
].map(baseId => {
  const base = glbModels.find(m => m.id === baseId)!;
  return {
    ...base,
    id: baseId + '-lod',
    name: base.name + ' (LOD do mundo)',
    origin: 'GLB LOD do mesmo builder (build 32, lod=True)',
    sourceId: baseId,
    assetId: baseId + '-lod',
    lod: true,
    note: 'Versão leve que o mundo usa fora do chunk do jogador ' +
      '(anel vizinho; silhuetas também no externo), mesma ' +
      'silhueta, atlas e variantes. ' + metricsNote(baseId + '-lod'),
  };
});

// Build 34: arbusto, lixeira e guarda-corpo também são GLB —
// não resta modelo procedural no catálogo (só cocô, efeito).
const extraGlbModels: DebugModel[] = [
  {
    id: 'arbusto', name: 'Arbusto', group: 'Estruturas (GLB)',
    origin: 'GLB limpo + atlas de paleta (build 34)',
    kind: 'glb', sourceId: 'arbusto',
    note: 'Espalhado nos parques, sem colisão; variante = verde do atlas. ' +
      metricsNote('arbusto'),
    animations: staticAnim,
    variants: colorVariants(LEAF_COLORS,
      ['Verde 1', 'Verde 2', 'Verde 3', 'Verde 4', 'Verde 5', 'Verde 6']),
  },
  {
    id: 'lixeira', name: 'Lixeira', group: 'Estruturas (GLB)',
    origin: 'GLB limpo + atlas de paleta (build 34)',
    kind: 'glb', sourceId: 'lixeira',
    note: 'Nas calçadas e praças, sólida. ' + metricsNote('lixeira'),
    animations: staticAnim,
    variants: [{ id: '0', name: 'Padrão' }],
  },
  {
    id: 'guarda-corpo', name: 'Guarda-corpo do píer', group: 'Estruturas (GLB)',
    origin: 'GLB do píer (trecho de madeira)',
    kind: 'glb', sourceId: 'guarda-corpo', assetId: 'pier',
    note: 'Trecho de 4 m da borda do píer; dá pra pousar no trilho.',
    animations: staticAnim,
    variants: [{ id: '0', name: 'Trecho de 4 m' }],
  },
  {
    id: 'olhos', name: 'Olhos das aves', group: 'Aves',
    origin: 'GLB limpo + atlas de paleta (build 34)',
    kind: 'glb', sourceId: 'olhos',
    note: 'Calota + pupila + brilho presos no osso da cabeça; ' +
      'variante = íris de cada espécie. ' + metricsNote('olhos'),
    animations: staticAnim,
    variants: colorVariants([0xf06a12, 0x14100c, 0x241611],
      ['Pombo (laranja)', 'Corvo (escuro)', 'Gaivota (marrom)']),
  },
  {
    id: 'correio', name: 'Correio dos pombos', group: 'História',
    origin: 'GLB Hunyuan3D limpo (QEM, peso na frente) + textura ' +
      'contínua assada no GLB (build 68)',
    kind: 'glb', sourceId: 'correio',
    note: 'Prédio da história no Parque do Ninho: placa do ' +
      'envelope, toldo listrado, caixas azuis, pombal no topo. ' +
      'Telhado pousável. ' + metricsNote('correio'),
    animations: staticAnim,
    variants: [{ id: '0', name: 'Padrão' }],
  },
  {
    id: 'carta', name: 'Carta / envelope', group: 'História',
    origin: 'Construída da referência + textura assada (build 68)',
    kind: 'glb', sourceId: 'carta',
    note: 'Envelope fofinho com lacre vermelho e barbante: na ' +
      'mão da Dona Cida, amarrada na pata do jogador e na mão ' +
      'do neto depois da entrega. ' + metricsNote('carta'),
    animations: staticAnim,
    variants: [{ id: '0', name: 'Padrão' }],
  },
];

const foodModels: DebugModel[] = Object.keys(FOOD_LABEL).map(kind => ({
  id: 'comida-' + kind,
  name: 'Comida: ' + FOOD_LABEL[kind],
  group: 'Comidas',
  origin: 'GLB limpo + atlas de paleta (builds 30/34)',
  kind: 'food' as const,
  sourceId: kind,
  assetId: FOOD_ASSET[kind],
  note: 'Flutua e gira no mundo pra ser enxergada de longe; radar aponta pra ela. ' +
    metricsNote(FOOD_ASSET[kind]),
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
    origin: 'GLB limpo + atlas de paleta (build 34)',
    kind: 'effect', sourceId: 'nuvem', assetId: 'nuvem',
    note: 'Grupo de 3 puffs; no jogo são 64 instâncias do mesmo GLB derivando (base 20–50 m). ' +
      metricsNote('nuvem'),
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
  ...birdModels, ...creatureModels, ...glbModels, ...lodModels,
  ...extraGlbModels,
  ...foodModels, ...effectModels,
];
export const debugModelById = (id: string) =>
  DEBUG_MODELS.find(m => m.id === id) || DEBUG_MODELS[0];
