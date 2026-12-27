// Todos os números de tuning e orçamentos de performance num lugar só.
export const CONFIG = {
  cellSize: 4,           // metros por célula do grid (schema v2)
  cityCells: 384,        // cidade 384x384 células (~1,5 km)
  chunkCells: 32,        // chunk 32x32 células (128 m)
  streamRadius: 2,       // chunk entra no 3D no raio 2 (25 chunks)
  streamKeepRadius: 3,   // histerese: só desmonta além do raio 3 (máx. 49 na cena)
  buildBudgetMs: 4,      // orçamento de montagem de chunk por frame
  maxPixelRatio: 1.5,
  fixedStep: 1 / 60,
  fogNear: 200,
  fogFar: 740, // névoa fecha antes da borda do mundo (768 m do centro): sem chão vazio visível
  npcRadius: 190,
  foodRadarRange: 420,
  prefetchConcurrency: 8, // pré-leitura em paralelo; o fundo do mapa só lê em idle
};
export const WORLD_SIZE = CONFIG.cellSize * CONFIG.cityCells; // 1536
export const CHUNK_SIZE = CONFIG.cellSize * CONFIG.chunkCells; // 128
export const CHUNKS_PER_SIDE = CONFIG.cityCells / CONFIG.chunkCells; // 12
