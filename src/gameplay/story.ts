// Modo História — "A carta pra casa" (build 67, primeira fatia
// jogável). Lógica pura da missão: etapas, pontos no mapa fixo,
// transições ao pousar perto do objetivo, memória destravada e
// cor do bairro. O main orquestra (parceiro, marcador, cartão);
// aqui só a regra, testável sem navegador.
//
// Fatia: acordar no Parque do Ninho com a carta "pra casa" na
// pata, o parceiro leva ao correio dos pombos e a primeira carta
// completa é entregue (Dona Cida -> neto, missão 2 do documento
// HISTORIA.md). Sem fome no História: entregar é o verbo, não
// sobreviver (decisão do Luan, 2026-12-28).
import type { StoryProgress } from '../core/save';

export type StoryStage =
  | 'acorda'           // Parque do Ninho: seguir o parceiro
  | 'correio'          // chegou ao correio: ouvir a notícia
  | 'pegar-carta'      // pegar a carta com a Dona Cida
  | 'entregar-carta'   // levar a carta pro neto
  | 'primeira-entregue'; // memória destravada, bairro com cor

export interface StoryPoint { x: number; z: number; name: string; }

// Pontos autorais da fatia no mapa fixo (Cidade Grande-ilha,
// build 74). Ninho e correio ficam na borda norte do Parque do
// Ninho (sudoeste verde da ilha); Dona Cida mora no bairro
// residencial logo ao norte do parque e o neto na borda do
// comercial — voos curtos um do outro (primeira rota é pra
// aprender, não cansar). Células no gerador: ninho (560,1360),
// correio (639,1292), Dona Cida (750,1091), neto (951,990).
export const STORY_POINTS: Record<string, StoryPoint> = {
  ninho: { x: -2366, z: 834, name: 'Parque do Ninho' },
  // Build 68: o correio é um prédio de verdade no Parque do
  // Ninho (storyAssets.ts); o objetivo é pousar na frente dele
  // (ou no telhado, que é pousável).
  correio: { x: -2050, z: 552, name: 'Correio dos pombos' },
  donaCida: { x: -1606, z: -242, name: 'Sobrado azul da Dona Cida' },
  neto: { x: -802, z: -646, name: 'Casa do neto (cortina amarela)' },
};

// Falas curtas dos balões (build 68), por quem fala e etapa.
export const STORY_SPEECH: Record<string, { name: string; text: string }> = {
  parceiro: { name: 'Parceiro', text: 'Segue meu voo. Tem um lugar que tu precisa ver.' },
  correio: { name: 'Correio dos pombos', text: 'Fecha no fim do mês… a menos que as cartas voltem.' },
  donaCida: { name: 'Dona Cida', text: 'Leva pro meu neto, meu filho. Janela de cortina amarela.' },
  donaCidaDepois: { name: 'Dona Cida', text: 'Vou deixar milho na janela todo dia, ouviu?' },
  neto: { name: 'Neto da Dona Cida', text: 'É da vó?! Eu sabia que o pombo voltava!' },
};

// Raio de pouso que conta como "chegou" no objetivo (metros).
export const STORY_LAND_RADIUS = 24;

export const STORY_MEMORY_FIRST_LETTER = 'primeira-carta';

export function defaultStoryProgress(): StoryProgress {
  return { stage: 'acorda', memories: [], colorLevel: 0, delivered: [] };
}

const STAGES: StoryStage[] = [
  'acorda', 'correio', 'pegar-carta', 'entregar-carta', 'primeira-entregue',
];
export function isStoryStage(v: unknown): v is StoryStage {
  return typeof v === 'string' && (STAGES as string[]).includes(v);
}

// Objetivo atual: ponto no mapa + texto curto pro chip do HUD.
// null quando a fatia acabou (voo livre no História).
export function storyObjective(stage: StoryStage | string):
  { point: StoryPoint; text: string } | null {
  switch (stage) {
    case 'acorda':
      return { point: STORY_POINTS.correio, text: 'Segue o parceiro até o correio dos pombos' };
    case 'correio':
      return { point: STORY_POINTS.correio, text: 'Pousa no correio dos pombos' };
    case 'pegar-carta':
      return { point: STORY_POINTS.donaCida, text: 'Pega a carta com a Dona Cida (sobrado azul)' };
    case 'entregar-carta':
      return { point: STORY_POINTS.neto, text: 'Entrega a carta pro neto (cortina amarela)' };
    case 'primeira-entregue':
    default:
      return null;
  }
}

// Transição ao pousar perto do objetivo. Devolve o progresso novo
// (ou o mesmo, sem mudança) e o evento que aconteceu, pro main
// mostrar cartão/toast e salvar.
export type StoryEvent =
  | 'chegou-correio' | 'pegou-carta' | 'entregou-carta' | null;

export function storyOnLanded(
  progress: StoryProgress, x: number, z: number,
): { progress: StoryProgress; event: StoryEvent } {
  const obj = storyObjective(isStoryStage(progress.stage) ? progress.stage : 'acorda');
  if (!obj) return { progress, event: null };
  const d = Math.hypot(obj.point.x - x, obj.point.z - z);
  if (d > STORY_LAND_RADIUS) return { progress, event: null };
  switch (isStoryStage(progress.stage) ? progress.stage : 'acorda') {
    case 'acorda':
    case 'correio':
      return { progress: { ...progress, stage: 'pegar-carta' }, event: 'chegou-correio' };
    case 'pegar-carta':
      return { progress: { ...progress, stage: 'entregar-carta' }, event: 'pegou-carta' };
    case 'entregar-carta':
      return {
        progress: {
          stage: 'primeira-entregue',
          memories: progress.memories.includes(STORY_MEMORY_FIRST_LETTER)
            ? progress.memories
            : [...progress.memories, STORY_MEMORY_FIRST_LETTER],
          // O bairro ganha um pouco de cor (0 = lavado, 1 = vivo).
          colorLevel: Math.max(progress.colorLevel, 0.45),
          delivered: progress.delivered.includes('dona-cida-neto')
            ? progress.delivered
            : [...progress.delivered, 'dona-cida-neto'],
        },
        event: 'entregou-carta',
      };
    default:
      return { progress, event: null };
  }
}

// Saturação do mundo no História: começa lavado (a cidade como
// ele lembra dela) e ganha cor a cada entrega. Livre não usa.
export function storySaturation(colorLevel: number): number {
  const c = Math.max(0, Math.min(1, colorLevel));
  return 0.55 + c * 0.55;
}

// Textos dos cartões de história (diálogo/memória), um por evento
// e o de abertura. Tom do documento: fofo, sem pesar.
export const STORY_CARDS: Record<string, { title: string; text: string; button: string }> = {
  abertura: {
    title: 'A carta pra casa',
    text: 'Tu acordou no Parque do Ninho sem lembrar quem é. Só sabe voar — e que tem uma carta amarrada na pata, sem remetente, endereçada apenas: "pra casa". Um pombo que te conhece de antes pousou do teu lado. Ele quer te mostrar um lugar.',
    button: 'Seguir o parceiro',
  },
  'chegou-correio': {
    title: 'O correio dos pombos',
    text: 'Era aqui que tu trabalhava: o melhor entregador da cidade. Mas o correio vai fechar no fim do mês — todo mundo usa celular agora. A menos que tu prove que ainda serve, entregando as cartas que importam. A primeira já está esperando: a Dona Cida, do sobrado azul, tem uma carta pro neto.',
    button: 'Buscar a primeira carta',
  },
  'pegou-carta': {
    title: 'Carta na pata',
    text: '"Leva pro meu neto, meu filho. Duas ruas adiante, janela de cortina amarela. Ele vai saber." O peso da carta na pata é familiar. Tu já fez isso mil vezes.',
    button: 'Voar até o neto',
  },
  'entregou-carta': {
    title: 'Memória: o peso de uma carta',
    text: 'O neto leu, sorriu e acenou da janela. E tu lembrou: entregar carta era o teu trabalho — e tu era bom nisso. A Dona Cida prometeu deixar milho na janela todo dia. Ao redor, o bairro parece um pouco mais colorido do que quando tu acordou.',
    button: 'Continuar voando',
  },
};
