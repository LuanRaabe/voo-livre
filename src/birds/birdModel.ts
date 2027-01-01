// Roteador espécie -> modelo (build 92: só os modelos
// principais, sem Hunyuan/LOD de comparação — pedido do Luan).
// Pombo, corvo e gaivota são os procedurais do Procedural
// (proceduralModel.ts) com as animações do Canvas dele
// (proceduralAnimations.ts); dragão é o Dragãozinho procedural do
// Procedural (dragonModel.ts, asa de 3 segmentos); galinha
// segue pelo adaptador de criaturas (creatureModel.ts) até a
// versão dela do Procedural chegar. Jogador, parceiro, bots, menu
// e debug usam exatamente o mesmo modelo.
import type { Species } from './species';
import type { BirdPose } from './animation';
import { createCreatureBird } from './creatureModel';
import { createProceduralBird, PROCEDURAL_CONFIGS } from './proceduralModel';
import { createDragonProcedural } from './dragonModel';
import { createChickenProcedural } from './chickenModel';
import { createBatModel } from './batModel';
import { createCatBird } from './catBirdAdapter';

export interface BirdModel {
  group: any; wingL: any; wingR: any; head: any; body: any;
  animate: (t: number, pose: BirdPose, dt?: number) => void;
  setShadowVisible?: (visible: boolean) => void;
  kind: string; // 'pombo-procedural' | 'corvo-procedural' | 'gaivota-procedural'
  // | 'galinha' | 'dragao-procedural'
}
export interface BirdModelOptions {
  shadow?: boolean; // bots voando longe não precisam projetar sombra
  // Dessincroniza a fase da batida/passo (bots do bando não
  // batem todos juntos); não muda modelo nem animação.
  phaseOffset?: number;
}

// Rota espécie -> modelo, testável sem navegador.
export function birdModelKindForSpecies(id: string): string {
  if (id === 'morcego') return 'morcego-procedural';
  if (id === 'gato') return 'gato-procedural';
  if (id === 'galinha') return 'galinha';
  if (id === 'dragao') return 'dragao-procedural';
  if (PROCEDURAL_CONFIGS[id]) return `${id}-procedural`;
  return 'pombo-procedural';
}

export function createBird(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  if (sp.id === 'dragao') return createDragonProcedural(sp, opts);
  if (sp.id === 'morcego') return createBatModel(sp, opts);
  if (sp.id === 'gato') return createCatBird(sp, opts);
  if (sp.id === 'galinha') return createChickenProcedural(sp, opts);
  if (sp.kind === 'criatura') return createCreatureBird(sp, opts);
  return createProceduralBird(sp, opts);
}
export const createBirdModel = createBird;
