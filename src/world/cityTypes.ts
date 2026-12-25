// Tipos do grid/manifest/chunk — compartilhados entre gerador e jogo,
// pra o JSON nunca dessincronizar do que o jogo espera.
//
// Schema v2 (build 7): célula de 4 m com tipo explícito na grid.
// Rua comum é uma seção de 4 células S V V S (calçada, pista, pista,
// calçada); avenida larga é S V V P V V S com canteiro central.
export const CITY_SCHEMA_VERSION = 2;
export type CellChar = 'C' | 'V' | 'S' | 'X' | 'P' | 'A' | 'I' | 'M' | 'E';
export const CELL_LEGEND: Record<CellChar, string> = {
  C: 'construção',
  V: 'pista',
  S: 'calçada',
  X: 'faixa de pedestre',
  P: 'parque/praça verde',
  A: 'areia',
  I: 'píer',
  M: 'mar',
  E: 'especial (mercado/feira/praça de alimentação)',
};
// x/z/w/d do prédio em células de 4 m (retângulo de células C);
// h em metros. Props/comida/poleiros: x/z em células fracionárias
// dentro do chunk.
export interface BuildingData { x: number; z: number; w: number; d: number; h: number; type: string; palette: number; roof: string; }
export interface PropData { kind: string; x: number; z: number; seed: number; }
export interface FoodData { kind: string; x: number; z: number; y: number; }
export interface PerchData { x: number; z: number; y: number; }
export interface ChunkData {
  chunk: [number, number];
  cells: string; // 1024 caracteres, um por célula de 4 m
  buildings: BuildingData[];
  props: PropData[];
  food: FoodData[];
  perches: PerchData[];
}
export interface PoiData { kind: string; name: string; x: number; z: number; }
// Geometria suave das ruas especiais (coordenadas em células, x/z no
// mesmo espaço da grid): diagonais das ruas em V e centros das
// rotatórias. A grid continua mandando em colisão/carro/pedestre; isto
// só deixa o chão (e o minimapa) desenhar pista e calçada sem escada.
export interface CityFeatures {
  diagonals: [number, number, number, number][];
  roundabouts: [number, number][];
}
export interface CityManifest {
  schemaVersion: number;
  legend: Record<string, string>;
  id: string; pattern: string; name: string; seed: string;
  cellSize: number; size: number; chunkCells: number;
  spawn: { x: number; y: number; z: number; heading: number };
  cells: string; // grid completo (384x384) p/ minimapa, colisão e NPC
  pois: PoiData[];
  features?: CityFeatures;
  sky: string; fog: string; sun: string; ground: string;
}
export interface CityData {
  manifest: CityManifest;
  // Busca um chunk (fetch do JSON oficial ou memória, na cidade gerada).
  loadChunk: (cx: number, cz: number) => Promise<ChunkData>;
  source: 'json' | 'gerada';
}
// Validação de schema do loader: v1 (célula 16 m, R/B/W) é recusado
// com erro claro — quem chama regenera a cidade oficial em v2.
export function manifestSchemaError(m: any): string | null {
  if (!m || typeof m !== 'object') return 'manifest inválido';
  if (m.schemaVersion !== CITY_SCHEMA_VERSION)
    return `schemaVersion ${m.schemaVersion} não suportado (esperado ${CITY_SCHEMA_VERSION})`;
  if (m.cellSize !== 4 || m.size !== 384 || m.chunkCells !== 32)
    return `geometria inesperada: cellSize=${m.cellSize} size=${m.size} chunkCells=${m.chunkCells}`;
  if (typeof m.cells !== 'string' || m.cells.length !== 384 * 384)
    return 'grid com tamanho errado';
  if (!m.legend || typeof m.legend !== 'object') return 'manifest sem legenda de tipos';
  return null;
}
