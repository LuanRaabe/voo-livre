// Build 59: o jogo se divide em dois modos.
//
// Modo Livre — o jogo de sempre: uma cidade só, a Orla, dinâmica
// por seed (384x384 células = 1.536 m, 144 chunks), fome,
// exploração pra relaxar. A escolha Centro/Orla saiu.
//
// Modo História (principal) — mapa FIXO e muito grande: uma
// cidade única autoral ("Cidade Grande", 2.304x2.304 células =
// 9.216 m de lado, 72x72 = 5.184 chunks, 36x a área das cidades
// do Livre; build 60 dobrou o lado da primeira versão, que o
// Luan achou pequena; build 74 redesenhou o mapa como ilha
// gigante gordinha de costa irregular + três ilhas adjacentes
// maiores — Descanso, Ninho final e Farol —, mar como
// fronteira e praia em volta), gerada uma vez pelo
// tools/generate-city.ts e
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
    tagline: 'Uma cidade ilha por seed, fome e exploração pra relaxar. O voo de sempre, sem compromisso.',
  },
  historia: {
    id: 'historia',
    name: 'Modo História',
    tagline: 'A carta pra casa: pombo-correio sem memória, ilha gigante fixa e cartas pra entregar. Sem fome.',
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
  cells: 2304,          // 2.304x2.304 células de 4 m
  sizeMeters: 9216,     // 9,2 km de lado (Livre: 1.536 m)
  chunksPerSide: 72,
  chunks: 5184,         // Livre: 144 — 36x a área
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
