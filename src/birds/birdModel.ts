// Roteador espécie -> modelo. Build 87: pombo, corvo e gaivota
// são os modelos procedurais do Gemini (geminiModel.ts), dirigidos
// pela mesma BirdPose do jogo; os GLBs do Hunyuan (builds 11-13,
// generatedModel.ts/pigeonModel.ts) seguem acessíveis só no debug
// pra comparar lado a lado (opts.hunyuan). Galinha segue pelo
// adaptador de criaturas (build 56); dragão é o Dragãozinho
// procedural do Gemini (build 90/91, asa de 3 segmentos), com
// o Hunyuan dele só no debug (opts.hunyuan).
import type { Species } from './species';
import type { BirdPose } from './animation';
import { createPigeon, createPigeonNovo } from './pigeonModel';
import { createGeneratedBird, GENERATED_CONFIGS } from './generatedModel';
import { createCreatureBird } from './creatureModel';
import { createGeminiBird, GEMINI_CONFIGS } from './geminiModel';
import { createDragonGemini } from './dragonGeminiModel';

export interface BirdModel {
  group: any; wingL: any; wingR: any; head: any; body: any;
  animate: (t: number, pose: BirdPose, dt?: number) => void;
  kind: string; // 'pombo-gemini' | 'corvo-gemini' | 'gaivota-gemini'
  // | 'pombo-hunyuan' | ... (debug) | 'galinha-hunyuan' | 'dragao-hunyuan'
}
export interface BirdModelOptions {
  shadow?: boolean; // bots voando longe não precisam projetar sombra
  lod?: boolean; // versão leve pros bots (procedural reduzido)
  // Build 72: pombo construído por peças, só no debug pra
  // aprovação — o jogo nunca passa isto.
  pomboNovo?: boolean;
  // Build 87: modelo antigo do Hunyuan, só no debug pra comparar
  // com o procedural do Gemini — o jogo nunca passa isto.
  hunyuan?: boolean;
}

// Rota espécie -> modelo, testável sem navegador.
export function birdModelKindForSpecies(id: string): string {
  if (id === 'galinha') return 'galinha-hunyuan';
  if (id === 'dragao') return 'dragao-novo';
  if (GEMINI_CONFIGS[id]) return `${id}-gemini`;
  return 'pombo-gemini';
}

export function createBird(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  // Build 90/91: dragão jogável é o do Gemini; Hunyuan só debug.
  if (sp.id === 'dragao' && !opts.hunyuan)
    return createDragonGemini(sp, opts);
  // Build 56: galinha (e dragão Hunyuan) pelo adaptador de
  // criaturas (mesma BirdPose, animações próprias).
  if (sp.kind === 'criatura') return createCreatureBird(sp, opts);
  if (opts.pomboNovo) return createPigeonNovo(sp, opts);
  if (opts.hunyuan) {
    const cfg = GENERATED_CONFIGS[sp.id];
    if (cfg) return createGeneratedBird(sp, cfg, opts);
    return createPigeon(sp, opts);
  }
  return createGeminiBird(sp, opts);
}
export const createBirdModel = createBird;
