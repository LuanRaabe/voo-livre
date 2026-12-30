// Catálogo do menu de debug (builds 30-32): TODOS os modelos
// usados no jogo e suas animações/variantes, numa lista só que
// alimenta a tela do viewer e os testes. Build 30 migrou todos
// os assets pro pipeline do carro (GLB + atlas de paleta + AO
// assado); build 31 inclui os GLBs LOD das aves; build 32 liga
// o kit de prédio e os props GLB no mundo (anel interno) com
// LODs próprios no anel externo — todos inspecionáveis um a um.
// Cada modelo GLB mostra as métricas antes/depois na nota. Só
// metadados — a construção usa as fábricas reais do jogo.
// Build 69 reorganiza a lista em grupos por assunto (Personagens,
// História, Cidade e props, Natureza, Comidas, Cena e efeitos e
// LODs por último) e a busca casa nome/grupo/id sem acento.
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
  stageScale?: number; // escala do palco (personagem da história)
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
// Build 87: o modelo do jogo é o procedural do Gemini
// (geminiModel.ts); o GLB do Hunyuan fica logo abaixo de cada
// ave, só pra comparar lado a lado antes de aposentar.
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
      group: 'Personagens',
      origin: 'Procedural do Gemini (HTML colado pelo Luan) + animações portadas do Canvas dele estado a estado (build 91)',
      kind: 'bird' as const,
      sourceId: sp.id,
      note: sp.tagline + ' Modelo jogável atual: corpo facetado ' +
        'com cor por face, asa de 3 segmentos com primárias/' +
        'secundárias/coberturas, cauda em leque de 11 penas e ' +
        'batida com dobra em Z a 2,3 Hz no pombo, poses/tempos do ' +
        'updateBird do Canvas (o jogo só escolhe o estado). ' +
        'Bots usam o LOD procedural.',
      animations,
      variants,
    },
    {
      id: 'ave-' + sp.id + '-hunyuan',
      name: sp.name + ' (Hunyuan, anterior)',
      group: 'Personagens',
      origin: 'GLB decimado do original (Hunyuan3D) + animação por código',
      kind: 'bird' as const,
      sourceId: sp.id,
      assetId: sp.id,
      note: 'Modelo anterior, só pra comparar com o procedural ' +
        'do Gemini nas mesmas animações. ' + metricsNote(sp.id),
      animations,
      variants,
    },
    {
      id: 'ave-' + sp.id + '-lod',
      name: sp.name + ' (LOD dos bots)',
      group: 'LODs',
      origin: 'Procedural do Gemini reduzido (menos penas) + animações do Canvas dele (build 91)',
      kind: 'bird' as const,
      sourceId: sp.id,
      lod: true,
      note: 'Versão leve que os outros pássaros usam no mundo, ' +
        'com o mesmo rig de 3 segmentos e as mesmas animações.',
      animations,
      variants,
    },
    {
      id: 'ave-' + sp.id + '-hunyuan-lod',
      name: sp.name + ' (LOD Hunyuan, anterior)',
      group: 'LODs',
      origin: 'GLB LOD decimado do original + animação por código',
      kind: 'bird' as const,
      sourceId: sp.id,
      assetId: sp.id + '-lod',
      lod: true,
      note: 'LOD anterior dos bots, só pra comparar. ' +
        metricsNote(sp.id + '-lod'),
      animations,
      variants,
    },
  ];
});

// Build 72: pombo construído por peças (mesmo jeito limpo do
// correio/prédios), SÓ no debug pra comparar com o atual lado a
// lado — o jogo segue com o pombo do Hunyuan até aprovação.
// Mesmas animações do pombo (rig de 9 ossos nos mesmos pivôs).
const pigeonNewModel: DebugModel = {
  id: 'ave-pombo-novo',
  name: 'Pombo novo (construído)',
  group: 'Personagens',
  origin: 'Construído por peças como o correio/prédios: loft ' +
    'liso + atlas de paleta e AO assado (build 72), rig próprio ' +
    'de 9 ossos nos mesmos pivôs do pombo atual',
  kind: 'bird',
  sourceId: 'pombo',
  assetId: 'pombo-novo',
  note: 'Candidato a substituir o pombo atual: corpo fofo de ' +
    'superfície lisa controlada (sem a ondulação de massinha ' +
    'do Hunyuan), faixa iridescente verde/roxa, barras escuras ' +
    'nas asas, cabeça reta e olhos simétricos. Mesmas ' +
    'animações do pombo — bater asas, fechar no chão, andar, ' +
    'ciscar, dormir. Só debug por enquanto. ' +
    metricsNote('pombo-novo'),
  animations: BIRD_ANIMATION_DEFS
    .filter(a => !a.gullOnly)
    .map(a => ({ id: a.id, name: a.name, duration: a.duration, description: a.description })),
  variants: [{ id: 'pombo', name: 'Construído (novo)', color: 0xaebfd4 }],
};

// Galinha jogável desde a build 56, refeita na 58 (SDF liso
// fiel ao base, rig próprio), animações próprias no debug.
const creatureModels: DebugModel[] = ([{
  id: 'galinha', name: 'Galinha',
  note: 'Bem rechonchuda, asinhas curtas, crista e barbela ' +
    'vermelhas, rabo empinado em leque. Skin de 9 ossos como ' +
    'as aves; bater asinhas é esforço cômico.',
}] as { id: CreatureId; name: string; note: string }[]).flatMap(c => {
  const animations = CREATURE_ANIMS[c.id].map(a => ({ ...a }));
  const variants = CREATURE_VARIANTS[c.id].map((v, i) => ({
    id: String(i), name: v.name, color: v.color,
  }));
  const origin = 'GLB base Hunyuan3D refeito pelo método das ' +
    'aves (remesh SDF liso sem pontas + QEM, build 58), ' +
    'textura pintada nítida por texel (tile 1024) embutida ' +
    'no GLB, skin própria (9 ossos) e animação por código';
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
      group: 'LODs',
      origin, kind: 'creature' as const, sourceId: c.id,
      assetId: c.id + '-lod', lod: true,
      note: 'Versão leve do mesmo modelo, mesma skin e ' +
        'animações. ' + metricsNote(c.id + '-lod'),
      animations, variants,
    },
  ];
});

// Dragão jogável: Dragãozinho procedural do Gemini (build
// 90/91), asa de membrana em 3 segmentos dobrando em Z como o
// Luan desenhou; animações são as do Canvas dele mapeadas dos
// estados do jogo. Hunyuan anterior só pra comparar.
const dragonAnimations = BIRD_ANIMATION_DEFS
  .filter(a => !a.gullOnly)
  .map(a => ({ id: a.id, name: a.name, duration: a.duration, description: a.description }));
const dragonVariants = SPECIES.map(s => ({
  id: s.id, name: s.name, color: s.colors.body,
}));
const dragonModels: DebugModel[] = [
  {
    id: 'dragao', name: 'Dragãozinho (Gemini)',
    group: 'Personagens',
    origin: 'Procedural do Gemini (HTML colado pelo Luan, build 90/91) + animações do Canvas dele',
    kind: 'bird', sourceId: 'dragao',
    note: 'Modelo jogável atual: corpo verde facetado, cabeça ' +
      'larga de gato, orelhas varridas, cauda de lagarto e asa ' +
      'de membrana em 3 segmentos articulados dobrando em Z ' +
      '(o HTML tinha 2 dobras; o Luan pediu 3).',
    animations: dragonAnimations, variants: dragonVariants,
  },
  {
    id: 'dragao-hunyuan', name: 'Dragãozinho (Hunyuan, anterior)',
    group: 'Personagens',
    origin: 'GLB base Hunyuan3D refeito (build 58) + animação por código',
    kind: 'bird', sourceId: 'dragao', assetId: 'dragao',
    note: 'Modelo anterior, só pra comparar. ' + metricsNote('dragao'),
    animations: dragonAnimations, variants: dragonVariants,
  },
  {
    id: 'dragao-lod', name: 'Dragãozinho (LOD dos bots)',
    group: 'LODs',
    origin: 'Procedural do Gemini reduzido + animações do Canvas dele',
    kind: 'bird', sourceId: 'dragao', lod: true,
    note: 'Versão leve que os bots usam no mundo.',
    animations: dragonAnimations, variants: dragonVariants,
  },
  {
    id: 'dragao-hunyuan-lod', name: 'Dragãozinho (LOD Hunyuan, anterior)',
    group: 'LODs',
    origin: 'GLB LOD Hunyuan (build 58) + animação por código',
    kind: 'bird', sourceId: 'dragao', assetId: 'dragao-lod', lod: true,
    note: 'LOD anterior, só pra comparar. ' + metricsNote('dragao-lod'),
    animations: dragonAnimations, variants: dragonVariants,
  },
];

const glbModels: DebugModel[] = [
  {
    id: 'barraca', name: 'Barraca de feira', group: 'Cidade e props',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'barraca',
    note: 'Balcão, banquinhos, cocos e mercadoria; fileira da orla/feira. ' +
      metricsNote('barraca'),
    animations: staticAnim,
    variants: colorVariants([0x25a79b, 0xd95f4b, 0xe3b34c, 0x5b7fa6],
      ['Verde-azulado', 'Vermelho', 'Amarelo', 'Azul']),
  },
  {
    id: 'palmeira', name: 'Palmeira', group: 'Natureza',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'palmeira',
    note: 'Tronco curvo sólido; copa sem colisão (build 49), voa através das folhas. Variantes são os tons de folha do atlas. ' +
      metricsNote('palmeira'),
    animations: staticAnim,
    variants: colorVariants([0x3f9e4d, 0x4fae57, 0x55a83f, 0x379e63],
      ['Natural', 'Verde-claro', 'Ensolarado', 'Azulado']),
  },
  {
    id: 'guarda-sol', name: 'Guarda-sol + cadeira', group: 'Cidade e props',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'guarda-sol',
    note: 'Copa listrada, haste inclinada, cadeira e areia; dá pra pousar na copa. ' +
      metricsNote('guarda-sol'),
    animations: staticAnim,
    variants: colorVariants([0xf27059, 0x25a79b, 0xe3b34c, 0xc96f8a],
      ['Coral', 'Verde-azulado', 'Amarelo', 'Rosa']),
  },
  {
    id: 'arvore', name: 'Árvore', group: 'Natureza',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'arvore',
    note: 'Tronco com galhos sólido; copa de bolhas facetadas sem colisão (build 49). ' +
      metricsNote('arvore'),
    animations: staticAnim,
    variants: colorVariants(LEAF_COLORS,
      ['Verde 1', 'Verde 2', 'Verde 3', 'Verde 4', 'Verde 5', 'Verde 6']),
  },
  {
    id: 'banco', name: 'Banco', group: 'Cidade e props',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'banco',
    note: 'Réguas de madeira, laterais de ferro verde, pousável. ' +
      metricsNote('banco'),
    animations: staticAnim,
    variants: colorVariants([0xd98e4a, 0x3f8f83, 0xdd7a52, 0x5b7fa6],
      ['Madeira', 'Verde-azulado', 'Laranja', 'Azul']),
  },
  {
    id: 'poste', name: 'Poste de luz', group: 'Cidade e props',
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
    id: 'predio', name: 'Prédio / kit da orla', group: 'Cidade e props',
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
  // Build 75: construções dos distritos da ilha, por peças como
  // o correio — variante troca parede + telhado + detalhe.
  {
    id: 'casa', name: 'Casa', group: 'Cidade e props',
    origin: 'Construída por peças + atlas de paleta (build 75)',
    kind: 'glb', sourceId: 'casa',
    note: 'Casa térrea do bairro residencial: varanda com rede, ' +
      'venezianas, telha de duas águas, caixa-d\'água e antena. ' +
      'Frente virada pra calçada, telhado pousável em degraus. ' +
      metricsNote('casa'),
    animations: staticAnim,
    variants: colorVariants(
      [0x5b9bd5, 0xf2c14e, 0xf0a6b8, 0x7fc9b4, 0xf6e3c0, 0xb8a6dd],
      ['Azul', 'Amarela', 'Rosa', 'Verde-água', 'Creme', 'Lavanda']),
  },
  {
    id: 'sobrado', name: 'Sobrado', group: 'Cidade e props',
    origin: 'Construído por peças + atlas de paleta (build 75)',
    kind: 'glb', sourceId: 'sobrado',
    note: 'Sobrado de dois andares do residencial: garagem, ' +
      'varanda no andar de cima e telha. O azul é o da Dona Cida. ' +
      metricsNote('sobrado'),
    animations: staticAnim,
    variants: colorVariants(
      [0x5b9bd5, 0xf2c14e, 0xf0a6b8, 0x7fc9b4, 0xf6e3c0, 0xb8a6dd],
      ['Azul (Dona Cida)', 'Amarelo', 'Rosa', 'Verde-água',
       'Creme', 'Lavanda']),
  },
  {
    id: 'loja', name: 'Loja', group: 'Cidade e props',
    origin: 'Construída por peças + atlas de paleta (build 75)',
    kind: 'glb', sourceId: 'loja',
    note: 'Loja do comercial: vitrine com mercadoria, toldo ' +
      'listrado pousável, placa com sacola e andar de cima. ' +
      metricsNote('loja'),
    animations: staticAnim,
    variants: colorVariants(
      [0xd64541, 0x128291, 0xe08a2e, 0x2a6f9e, 0xc94f7c, 0x4e9e57],
      ['Vermelha', 'Verde-azulada', 'Laranja', 'Azul', 'Rosa',
       'Verde']),
  },
  {
    id: 'mercado', name: 'Mercado', group: 'Cidade e props',
    origin: 'Construído por peças + atlas de paleta (build 75)',
    kind: 'glb', sourceId: 'mercado',
    note: 'Mercado do comercial/feira: entrada larga, bancas de ' +
      'fruta, placa com peixe, toldo comprido e lanternim. ' +
      metricsNote('mercado'),
    animations: staticAnim,
    variants: colorVariants(
      [0xf2c14e, 0xf6e3c0, 0xdff0e8, 0xfbe3e8, 0xeaf3d8, 0xfdeec9],
      ['Amarelo', 'Creme', 'Verde-água', 'Rosa', 'Verde', 'Areia']),
  },
  {
    id: 'galpao', name: 'Galpão', group: 'Cidade e props',
    origin: 'Construído por peças + atlas de paleta (build 75)',
    kind: 'glb', sourceId: 'galpao',
    note: 'Galpão do industrial: portão de enrolar, janelas ' +
      'altas, ventiladores no telhado — onde o gato mora. ' +
      metricsNote('galpao'),
    animations: staticAnim,
    variants: colorVariants(
      [0xb8c4c9, 0xc9bfa8, 0xaebfb4, 0xc4b8c9, 0xbcc9d4, 0xd0c4b0],
      ['Cinza-azulado', 'Areia', 'Verde-cinza', 'Lilás-cinza',
       'Azul-cinza', 'Bege']),
  },
  {
    id: 'fabrica', name: 'Fábrica', group: 'Cidade e props',
    origin: 'Construída por peças + atlas de paleta (build 75)',
    kind: 'glb', sourceId: 'fabrica',
    note: 'Fábrica do industrial: janelas em arco, relógio na ' +
      'fachada, chaminé com fumacinha e silo nos fundos. ' +
      metricsNote('fabrica'),
    animations: staticAnim,
    variants: colorVariants(
      [0xc46a4a, 0xd8cdbc, 0xb85c48, 0xe0d0b0, 0xc98a6a, 0xa8b0b4],
      ['Tijolo', 'Concreto', 'Tijolo escuro', 'Areia',
       'Terracota claro', 'Cinza industrial']),
  },
  {
    id: 'pier', name: 'Píer (módulo)', group: 'Cidade e props',
    origin: 'GLB limpo da referência + atlas de paleta (build 30)',
    kind: 'glb', sourceId: 'pier',
    note: 'Módulo 4×4 de tábuas sobre estacas (topo 1,2 m) + ' +
      'guarda-corpo de madeira; o jogo instancia por célula do deck. ' +
      metricsNote('pier'),
    animations: staticAnim,
    variants: [{ id: '0', name: 'Módulo com guarda-corpo' }],
  },
  {
    id: 'carro', name: 'Carro', group: 'Cidade e props',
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
    id: 'pedestre', name: 'Pedestre', group: 'Personagens',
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
  // Build 75: LODs das construções dos distritos.
  'casa', 'sobrado', 'loja', 'mercado', 'galpao', 'fabrica',
].map(baseId => {
  const base = glbModels.find(m => m.id === baseId)!;
  return {
    ...base,
    id: baseId + '-lod',
    name: base.name + ' (LOD do mundo)',
    group: 'LODs',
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
    id: 'arbusto', name: 'Arbusto', group: 'Natureza',
    origin: 'GLB limpo + atlas de paleta (build 34)',
    kind: 'glb', sourceId: 'arbusto',
    note: 'Espalhado nos parques, sem colisão; variante = verde do atlas. ' +
      metricsNote('arbusto'),
    animations: staticAnim,
    variants: colorVariants(LEAF_COLORS,
      ['Verde 1', 'Verde 2', 'Verde 3', 'Verde 4', 'Verde 5', 'Verde 6']),
  },
  {
    id: 'lixeira', name: 'Lixeira', group: 'Cidade e props',
    origin: 'GLB limpo + atlas de paleta (build 34)',
    kind: 'glb', sourceId: 'lixeira',
    note: 'Nas calçadas e praças, sólida. ' + metricsNote('lixeira'),
    animations: staticAnim,
    variants: [{ id: '0', name: 'Padrão' }],
  },
  {
    id: 'guarda-corpo', name: 'Guarda-corpo do píer', group: 'Cidade e props',
    origin: 'GLB do píer (trecho de madeira)',
    kind: 'glb', sourceId: 'guarda-corpo', assetId: 'pier',
    note: 'Trecho de 4 m da borda do píer; dá pra pousar no trilho.',
    animations: staticAnim,
    variants: [{ id: '0', name: 'Trecho de 4 m' }],
  },
  {
    id: 'olhos', name: 'Olhos das aves', group: 'Personagens',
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
    origin: 'Construído por peças retas como os prédios + atlas ' +
      'de paleta e AO assado (build 71)',
    kind: 'glb', sourceId: 'correio',
    note: 'Prédio da história no Parque do Ninho: placa do ' +
      'envelope, toldo listrado, caixas azuis, faixa de ' +
      'buraquinhos, pombal no terraço pousável. ' +
      metricsNote('correio'),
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

// Build 75: farol autoral da Ilha do Farol (grupo História).
const farolModel: DebugModel = {
  id: 'farol', name: 'Farol', group: 'História',
  origin: 'Construído por peças + atlas de paleta (build 75)',
  kind: 'glb', sourceId: 'farol',
  note: 'Torre listrada vermelho/branco na Ilha do Farol: ' +
    'galeria pousável em volta da sala da lâmpada acesa, cúpula ' +
    'e casinha do faroleiro ao lado. ' + metricsNote('farol'),
  animations: staticAnim,
  variants: [{ id: '0', name: 'Vermelho e branco' }],
};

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

// Build 69: Dona Cida e neto ganham entrada própria no grupo
// História. No mundo eles são o modelo do pedestre em roupa e
// escala próprias (storyAssets.ts, fonte única) até os GLBs
// deles saírem do Hunyuan — o palco mostra exatamente isso:
// mesma roupa, mesma escala, clip que eles usam na cena.
const storyPeopleModels: DebugModel[] = [
  {
    id: 'dona-cida', name: 'Dona Cida', group: 'História',
    origin: 'Modelo do pedestre em roupa/escala próprias ' +
      '(build 68); GLB próprio pendente do Hunyuan',
    kind: 'pedestrian', sourceId: 'pedestre', stageScale: 0.94,
    note: 'Remetente da primeira carta, na calçada do sobrado ' +
      'azul com o envelope na mão até o jogador pegar. Roupa ' +
      'verde-azulada (a mais perto do cardigã da referência), ' +
      'escala 0,94 e clip Idle_Subtle, como no mundo. ' +
      metricsNote('pedestre'),
    animations: PED_CLIPS.map(c => ({
      id: c.name, name: c.name, duration: c.duration,
      description: c.name === 'Idle_Subtle'
        ? 'Parada esperando na calçada — o clip dela no jogo.'
        : 'Clip autoral do pedestre (só debug).',
    })),
    variants: [{
      id: '4', name: 'Cardigã verde-azulado (roupa do jogo)',
      color: PEDESTRIAN_VARIANTS[4].shirt,
    }],
  },
  {
    id: 'neto', name: 'Neto da Dona Cida', group: 'História',
    origin: 'Modelo do pedestre em roupa/escala próprias ' +
      '(build 68); GLB próprio pendente do Hunyuan',
    kind: 'pedestrian', sourceId: 'pedestre', stageScale: 0.68,
    note: 'Destinatário da primeira carta, na calçada da casa ' +
      'da cortina amarela; a carta aparece na mão dele depois ' +
      'da entrega. Camiseta amarela, escala 0,68 (menorzinho) ' +
      'e clip Idle_A, como no mundo. ' + metricsNote('pedestre'),
    animations: PED_CLIPS.map(c => ({
      id: c.name, name: c.name, duration: c.duration,
      description: c.name === 'Idle_A'
        ? 'Parado esperando na calçada — o clip dele no jogo.'
        : 'Clip autoral do pedestre (só debug).',
    })),
    variants: [{
      id: '3', name: 'Camiseta amarela (roupa do jogo)',
      color: PEDESTRIAN_VARIANTS[3].shirt,
    }],
  },
];

// Build 69: ordem dos grupos na lista do debug — quem joga e
// quem conta a história primeiro, cenário depois, LODs por
// último (são as versões leves dos de cima). A ordem dentro de
// cada grupo é a desta tabela; modelo novo fora dela entra no
// fim (e o teste da build cobra a entrada na tabela).
export const DEBUG_GROUPS = [
  'Personagens', 'História', 'Cidade e props', 'Natureza',
  'Comidas', 'Cena e efeitos', 'LODs',
] as const;
const DEBUG_ORDER: string[] = [
  // Personagens
  'ave-pombo', 'ave-pombo-hunyuan', 'ave-pombo-novo',
  'ave-corvo', 'ave-corvo-hunyuan',
  'ave-gaivota', 'ave-gaivota-hunyuan',
  'galinha', 'dragao', 'dragao-hunyuan',
  'pedestre', 'olhos',
  // História
  'correio', 'carta', 'farol', 'dona-cida', 'neto',
  // Cidade e props
  'predio', 'casa', 'sobrado', 'loja', 'mercado', 'galpao',
  'fabrica', 'barraca', 'guarda-sol', 'banco', 'poste', 'lixeira',
  'pier', 'guarda-corpo', 'carro',
  // Natureza
  'arvore', 'palmeira', 'arbusto',
  // Comidas
  'comida-pizza', 'comida-fritas', 'comida-fruta', 'comida-peixe',
  'comida-resto', 'comida-pipoca',
  // Cena e efeitos
  'nuvem', 'coco',
  // LODs
  'ave-pombo-lod', 'ave-pombo-hunyuan-lod',
  'ave-corvo-lod', 'ave-corvo-hunyuan-lod',
  'ave-gaivota-lod', 'ave-gaivota-hunyuan-lod',
  'galinha-lod', 'dragao-lod', 'dragao-hunyuan-lod',
  'predio-lod', 'casa-lod', 'sobrado-lod', 'loja-lod',
  'mercado-lod', 'galpao-lod', 'fabrica-lod',
  'barraca-lod', 'guarda-sol-lod', 'banco-lod',
  'poste-lod', 'arvore-lod', 'palmeira-lod',
];
const allModels: DebugModel[] = [
  ...birdModels, pigeonNewModel, ...creatureModels, ...dragonModels,
  ...glbModels,
  ...lodModels,
  ...extraGlbModels, farolModel, ...storyPeopleModels,
  ...foodModels, ...effectModels,
];
export const DEBUG_MODELS: DebugModel[] = [
  ...DEBUG_ORDER
    .map(id => allModels.find(m => m.id === id))
    .filter((m): m is DebugModel => !!m),
  ...allModels.filter(m => !DEBUG_ORDER.includes(m.id)),
];

// Busca da lista (build 69): casa nome, grupo e id, ignorando
// acento e caixa — "historia" acha o grupo História inteiro,
// "arvore" acha a Árvore, "ave-pombo-lod" acha pelo id.
export const normalizeSearch = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim();
export const modelSearchText = (m: DebugModel): string =>
  normalizeSearch(`${m.name} ${m.group} ${m.id}`);
export const modelMatchesSearch = (m: DebugModel, query: string): boolean => {
  const q = normalizeSearch(query);
  return !q || modelSearchText(m).includes(q);
};
export const debugModelById = (id: string) =>
  DEBUG_MODELS.find(m => m.id === id) || DEBUG_MODELS[0];
