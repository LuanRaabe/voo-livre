// Roteador espécie -> modelo (build 92: só os modelos
// principais, sem Hunyuan/LOD de comparação — pedido do Luan).
// Pombo, corvo e gaivota são os procedurais do Gemini
// (geminiModel.ts) com as animações do Canvas dele
// (geminiAnimations.ts); dragão é o Dragãozinho procedural do
// Gemini (dragonGeminiModel.ts, asa de 3 segmentos); galinha
// segue pelo adaptador de criaturas (creatureModel.ts) até a
// versão dela do Gemini chegar. Jogador, parceiro, bots, menu
// e debug usam exatamente o mesmo modelo.
import type { Species } from './species';
import type { BirdPose } from './animation';
import { createCreatureBird } from './creatureModel';
import { createGeminiBird, GEMINI_CONFIGS } from './geminiModel';
import { createDragonGemini } from './dragonGeminiModel';
import { createChickenGemini } from './chickenGeminiModel';
import { createBatModel } from './batModel';
import { createCatBird } from './catBirdAdapter';

export interface BirdModel {
  group: any; wingL: any; wingR: any; head: any; body: any;
  animate: (t: number, pose: BirdPose, dt?: number) => void;
  setShadowVisible?: (visible: boolean) => void;
  kind: string; // 'pombo-gemini' | 'corvo-gemini' | 'gaivota-gemini'
  // | 'galinha' | 'dragao-gemini'
}
export interface BirdModelOptions {
  shadow?: boolean; // bots voando longe não precisam projetar sombra
  // Dessincroniza a fase da batida/passo (bots do bando não
  // batem todos juntos); não muda modelo nem animação.
  phaseOffset?: number;
}

// Rota espécie -> modelo, testável sem navegador.
export function birdModelKindForSpecies(id: string): string {
  if (id === 'morcego') return 'morcego-gemini';
  if (id === 'gato') return 'gato-gemini';
  if (id === 'galinha') return 'galinha';
  if (id === 'dragao') return 'dragao-gemini';
  if (GEMINI_CONFIGS[id]) return `${id}-gemini`;
  return 'pombo-gemini';
}

export function createBird(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  if (sp.id === 'dragao') return createDragonGemini(sp, opts);
  if (sp.id === 'morcego') return createBatModel(sp, opts);
  if (sp.id === 'gato') return createCatBird(sp, opts);
  if (sp.id === 'galinha') return createChickenGemini(sp, opts);
  if (sp.kind === 'criatura') return createCreatureBird(sp, opts);
  return createGeminiBird(sp, opts);
}
export const createBirdModel = createBird;
