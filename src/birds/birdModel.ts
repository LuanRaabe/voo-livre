// Roteador espécie -> modelo (build 13): as três aves são os
// modelos gerados no Hunyuan3D a partir de referências próprias —
// pombo (build 11, corrigido na 12) em pigeonModel.ts, corvo e
// gaivota (build 13) em generatedModel.ts. O modelo procedural
// antigo foi removido: nenhum pedaço dele aparece em estado ou
// transição alguma, jogador e bots inclusos.
import type { Species } from './species';
import type { BirdPose } from './animation';
import type { Rng } from '../core/rng';
import { createPigeon } from './pigeonModel';
import { createGeneratedBird, GENERATED_CONFIGS } from './generatedModel';

export interface BirdModel {
  group: any; wingL: any; wingR: any; head: any; body: any;
  animate: (t: number, pose: BirdPose, dt?: number) => void;
  kind: string; // 'pombo-hunyuan' | 'corvo-hunyuan' | 'gaivota-hunyuan'
}
export interface BirdModelOptions {
  shadow?: boolean; // bots voando longe não precisam projetar sombra
  rng?: Rng;        // RNG com seed da ave (fase de batida/seed individual)
}

// Rota espécie -> modelo, testável sem navegador.
export function birdModelKindForSpecies(id: string): string {
  if (id === 'pombo') return 'pombo-hunyuan';
  return GENERATED_CONFIGS[id]?.kind ?? 'pombo-hunyuan';
}

export function createBird(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  const cfg = GENERATED_CONFIGS[sp.id];
  if (cfg) return createGeneratedBird(sp, cfg, opts);
  return createPigeon(sp, opts);
}
export const createBirdModel = createBird;
