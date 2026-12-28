// Todos os números de tuning e orçamentos de performance num lugar só.
export const CONFIG = {
  cellSize: 4,           // metros por célula do grid (schema v2)
  // Tamanho da cidade carregada, em células. Modo Livre: 384
  // (1.536 m, 12x12 chunks). Modo História: 1.152 (4.608 m,
  // 36x36 chunks) — ver src/core/modes.ts. Quem troca de cidade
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
  fogNear: 200,
  fogFar: 740, // névoa fecha antes da borda do mundo livre (768 m do centro): sem chão vazio visível
  npcRadius: 190,
  foodRadarRange: 420,
  prefetchConcurrency: 8, // pré-leitura em paralelo; o fundo do mapa só lê em idle
  // Build 59: no mapa grande da História a pré-leitura vira janela
  // rolante ao redor do jogador (raio em chunks), em vez de baixar
  // os 1.296 chunks de uma vez. 8 chunks = 1.024 m > névoa (740 m),
  // então a silhueta sempre cobre o que dá pra enxergar.
  prefetchWindowChunks: 8,
};
export function setCityCells(cells: number): void {
  CONFIG.cityCells = cells;
}
export const worldSize = () => CONFIG.cellSize * CONFIG.cityCells; // livre 1536, história 4608
export const CHUNK_SIZE = CONFIG.cellSize * CONFIG.chunkCells; // 128
export const chunksPerSide = () => CONFIG.cityCells / CONFIG.chunkCells; // livre 12, história 36
