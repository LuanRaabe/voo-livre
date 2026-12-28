// Build 59: o jogo se divide em dois modos.
//
// Modo Livre — o jogo de sempre: cidades dinâmicas por seed
// (Orla/Centro, 384x384 células = 1.536 m, 144 chunks), fome,
// exploração pra relaxar. Nada muda aqui.
//
// Modo História (principal) — mapa FIXO e muito grande: uma
// cidade única autoral ("Cidade Grande", 1.152x1.152 células =
// 4.608 m de lado, 36x36 = 1.296 chunks, 9x a área das cidades
// do Livre), gerada uma vez pelo tools/generate-city.ts e
// servida como JSON em assets/cities/historia/ (manifest +
// chunks, mesmo schema v2). Sem "nova cidade": o mapa é o mesmo
// pra todo mundo, sempre — é sobre ele que missões, ninho e
// parceiro vão ser construídos nas próximas etapas. Nesta etapa
// os lugares dessas partes já existem como pontos reservados
// marcados no mapa (POIs historia-* no manifest) e com marcador
// no mundo, sem mecânica ainda.
//
// Save é separado por modo (src/core/save.ts, versão 2): recorde,
// refeições e acertos de um modo nunca vazam pro outro.

export type GameMode = 'livre' | 'historia';

export const GAME_MODES: GameMode[] = ['livre', 'historia'];

export interface ModeInfo {
  id: GameMode;
  name: string;
  tagline: string;
}

export const MODE_INFO: Record<GameMode, ModeInfo> = {
  livre: {
    id: 'livre',
    name: 'Modo Livre',
    tagline: 'Cidades por seed, fome e exploração pra relaxar. O voo de sempre, sem compromisso.',
  },
  historia: {
    id: 'historia',
    name: 'Modo História',
    tagline: 'Uma cidade só, fixa e gigante (4,6 km de lado), com ninho, parceiro e missões a caminho.',
  },
};

export function isGameMode(v: unknown): v is GameMode {
  return v === 'livre' || v === 'historia';
}

// Mapa fixo da História: identidade única, sem seed sorteada.
export const STORY_MAP = {
  patternId: 'historia',
  name: 'Cidade Grande',
  seed: 'historia-01',
  cells: 1152,          // 1.152x1.152 células de 4 m
  sizeMeters: 4608,     // 4,6 km de lado (Livre: 1.536 m)
  chunksPerSide: 36,
  chunks: 1296,         // Livre: 144 — 9x a área
} as const;

export const STORY_CITY_KEY = `${STORY_MAP.patternId}:${STORY_MAP.seed}`;

// Lugares reservados pras partes específicas da História. Os
// POIs do manifest com kind começando em "historia-" são estes
// pontos: aparecem dourados no minimapa/mapa completo e com
// marcador no mundo, mas ainda sem mecânica (build 59 é só a
// separação e a fundação).
export const STORY_RESERVED_KINDS = [
  'historia-ninho',
  'historia-parceiro',
  'historia-missao',
] as const;

export function isStoryReservedKind(kind: string): boolean {
  return kind.startsWith('historia-');
}
