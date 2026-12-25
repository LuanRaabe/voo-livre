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
import { FOOD_LABEL } from '../gameplay/food';
import { LEAF_COLORS } from '../world/proceduralModels';
import { ASSET_METRICS } from '../assets/glbAssets';

export type DebugModelKind =
  'bird' | 'glb' | 'car' | 'pedestrian' | 'procedural' | 'food' | 'effect';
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

const birdModels: DebugModel[] = SPECIES.flatMap(sp => {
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
    note: 'Tronco curvo, copa pousável a ~6,2 m. Variantes são o tint sutil do jogo. ' +
      metricsNote('palmeira'),
    animations: staticAnim,
    variants: colorVariants([0xffffff, 0xe6f2dc, 0xfff0d8, 0xdceee6],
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
    note: 'Tronco com galhos e copa de bolhas facetadas, pousável. ' +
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
      'andar de 3,2 m com varandas e topo com caixa-d\'água. Build 32: ' +
      'é o prédio do mundo no chunk do jogador (tiles na largura, ' +
      'andares empilhados, variante por prédio, varanda/toldo ' +
      'pousáveis); anel vizinho usa o LOD e o externo, caixa com ' +
      'fachada. ' + metricsNote('predio'),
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
    origin: 'GLB decimado + rig/clips do afk.ai (build 30)',
    kind: 'pedestrian', sourceId: 'pedestre',
    note: '1,73 m, 12 roupas por coluna do atlas. Walk/Walk_Female/Jog/' +
      'Idle_A andam no jogo com a pisada corrigida da build 25 ' +
      '(dorsiflexão de 12° + grounding por fase). ' + metricsNote('pedestre'),
    animations: PED_CLIPS.map(c => ({
      id: c.name, name: c.name, duration: c.duration,
      description: c.name === 'Walk' || c.name === 'Walk_Female'
        ? 'Caminhada do jogo (metade dos pedestres cada).'
        : c.name === 'Jog' ? 'Corrida leve — pedestre assustado no jogo.'
        : c.name === 'Idle_A' ? 'Parado respirando — "levou cocô" no jogo.'
        : 'Clip do afk.ai (só debug).',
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

const proceduralModels: DebugModel[] = [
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
    id: 'lixeira', name: 'Lixeira', group: 'Procedurais do mundo',
    origin: 'Procedural (caixa + tampa)',
    kind: 'procedural', sourceId: 'lixeira',
    note: 'Nas calçadas e praças, sólida.',
    animations: staticAnim,
    variants: [{ id: '0', name: 'Padrão' }],
  },
  {
    id: 'guarda-corpo', name: 'Guarda-corpo do píer', group: 'Procedurais do mundo',
    origin: 'GLB do píer (trecho de madeira)',
    kind: 'procedural', sourceId: 'guarda-corpo',
    note: 'Trecho de 4 m da borda do píer; dá pra pousar no trilho.',
    animations: staticAnim,
    variants: [{ id: '0', name: 'Trecho de 4 m' }],
  },
];

const foodModels: DebugModel[] = Object.keys(FOOD_LABEL).map(kind => ({
  id: 'comida-' + kind,
  name: 'Comida: ' + FOOD_LABEL[kind],
  group: 'Comidas',
  origin: kind === 'pizza' || kind === 'fritas'
    ? 'GLB limpo da referência + atlas (build 30)'
    : 'Procedural (primitivas fundidas + anel de destaque)',
  kind: 'food' as const,
  sourceId: kind,
  assetId: kind === 'pizza' ? 'pizza'
    : kind === 'fritas' ? 'comida-praia' : undefined,
  note: 'Flutua e gira no mundo pra ser enxergada de longe; radar aponta pra ela. ' +
    (kind === 'pizza' ? metricsNote('pizza')
      : kind === 'fritas' ? metricsNote('comida-praia') : ''),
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
  ...birdModels, ...glbModels, ...lodModels, ...proceduralModels,
  ...foodModels, ...effectModels,
];
export const debugModelById = (id: string) =>
  DEBUG_MODELS.find(m => m.id === id) || DEBUG_MODELS[0];
