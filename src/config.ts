// Todos os números de tuning e orçamentos de performance num lugar só.
export const CONFIG = {
  cellSize: 4,           // metros por célula do grid (schema v2)
  // Tamanho da cidade carregada, em células. Modo Livre: 384
  // (1.536 m, 12x12 chunks). Modo História: 2.304 (9.216 m,
  // 72x72 chunks) — ver src/core/modes.ts. Quem troca de cidade
  // chama setCityCells(manifest.size) ANTES de montar colisão,
  // streaming e silhueta; os módulos leem CONFIG.cityCells na
  // hora do uso, nunca guardam cópia em constante de módulo.
  cityCells: 384,
  chunkCells: 32,        // chunk 32x32 células (128 m)
  streamRadius: 2,       // chunk entra no 3D no raio 2 (25 chunks)
  streamKeepRadius: 3,   // histerese: só desmonta além do raio 3 (máx. 49 na cena)
  buildBudgetMs: 4,      // orçamento de montagem de chunk por frame
  maxPixelRatio: 1.5,
  fixedStep: 1 / 60,
  // Build 86: névoa começa mais longe (240) pra cor da fachada/
  // silhueta sobreviver na faixa onde ela aparece (300-500 m);
  // fecha antes da borda do mundo livre (768 m do centro).
  fogNear: 240,
  fogFar: 760,
  npcRadius: 190,
  foodRadarRange: 420,
  prefetchConcurrency: 8, // pré-leitura em paralelo; o fundo do mapa só lê em idle
  // Build 59/60: no mapa grande da História a pré-leitura vira
  // janela rolante ao redor do jogador (raio em chunks), em vez de
  // baixar os 5.184 chunks de uma vez. 8 chunks = 1.024 m > névoa
  // (740 m), então a silhueta sempre cobre o que dá pra enxergar.
  // Chunk que fica pra trás além da janela + margem é despejado
  // do cache (build 60): voar os 9,2 km não acumula o mapa todo
  // na memória.
  prefetchWindowChunks: 8,
  // Margem além da janela antes de despejar chunk do cache: voltar
  // um pouco pra trás não relê da rede; seguir em frente não
  // acumula. Janela 8 + margem 3 = no máximo 23x23 chunks em
  // memória, dos 5.184 do mapa.
  prefetchEvictMarginChunks: 3,
};
export function setCityCells(cells: number): void {
  CONFIG.cityCells = cells;
}
export const worldSize = () => CONFIG.cellSize * CONFIG.cityCells; // livre 1536, história 9216
export const CHUNK_SIZE = CONFIG.cellSize * CONFIG.chunkCells; // 128
export const chunksPerSide = () => CONFIG.cityCells / CONFIG.chunkCells; // livre 12, história 72
