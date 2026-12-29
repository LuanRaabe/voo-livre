// Roteador espécie -> modelo (build 13): as três aves são os
// modelos gerados no Hunyuan3D a partir de referências próprias —
// pombo (build 11, corrigido na 12) em pigeonModel.ts, corvo e
// gaivota (build 13) em generatedModel.ts. O modelo procedural
// antigo foi removido: nenhum pedaço dele aparece em estado ou
// transição alguma, jogador e bots inclusos.
import type { Species } from './species';
import type { BirdPose } from './animation';
import { createPigeon, createPigeonNovo, createPartnerPigeon } from './pigeonModel';
import { createGeneratedBird, GENERATED_CONFIGS } from './generatedModel';
import { createCreatureBird } from './creatureModel';

export interface BirdModel {
  group: any; wingL: any; wingR: any; head: any; body: any;
  animate: (t: number, pose: BirdPose, dt?: number) => void;
  kind: string; // 'pombo-procedural' | 'corvo-hunyuan' | 'gaivota-hunyuan'
  // | 'galinha-hunyuan' | 'dragao-hunyuan' (builds 56/58)
}
export interface BirdModelOptions {
  shadow?: boolean; // bots voando longe não precisam projetar sombra
  lod?: boolean; // build 30: GLB LOD (~900 tri) pros bots
  // Build 72: pombo construído por peças, só no debug pra
  // aprovação — o jogo nunca passa isto (segue o Hunyuan).
  pomboNovo?: boolean;
  // Build 84: parceiro caramelo da História (asset próprio).
  parceiro?: boolean;
}

// Rota espécie -> modelo, testável sem navegador.
export function birdModelKindForSpecies(id: string): string {
  if (id === 'pombo') return 'pombo-procedural';
  if (id === 'galinha') return 'galinha-hunyuan';
  if (id === 'dragao') return 'dragao-hunyuan';
  return GENERATED_CONFIGS[id]?.kind ?? 'pombo-hunyuan';
}

export function createBird(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  // Build 56: galinha/dragão jogáveis pelo adaptador de
  // criaturas (mesma BirdPose, animações próprias).
  if (sp.kind === 'criatura') return createCreatureBird(sp, opts);
  const cfg = GENERATED_CONFIGS[sp.id];
  if (cfg) return createGeneratedBird(sp, cfg, opts);
  if (opts.parceiro) return createPartnerPigeon(sp, opts);
  if (opts.pomboNovo) return createPigeonNovo(sp, opts);
  return createPigeon(sp, opts);
}
export const createBirdModel = createBird;
