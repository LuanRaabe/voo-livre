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
export interface CityManifest {
  schemaVersion: number;
  legend: Record<string, string>;
  id: string; pattern: string; name: string; seed: string;
  cellSize: number; size: number; chunkCells: number;
  spawn: { x: number; y: number; z: number; heading: number };
  cells: string; // grid completo (size x size) p/ minimapa, colisão e NPC
  // Relevo (build 79): nível de altura por célula (world/terrain.ts),
  // mesmo tamanho do grid. Ausente = mundo plano.
  heights?: Uint8Array;
  // Tipo de relevo sorteado pela seed no Modo Livre (build 82,
  // world/relief.ts): menu/mapa mostram o nome e a altura máxima.
  relief?: { type: string; label: string; maxHeight: number };
  pois: PoiData[];
  sky: string; fog: string; sun: string; ground: string;
}
export interface CityData {
  manifest: CityManifest;
  // Busca um chunk (fetch do JSON oficial ou memória, na cidade gerada).
  loadChunk: (cx: number, cz: number) => Promise<ChunkData>;
  source: 'json' | 'gerada';
}
// Manifest em disco (build 60): a grade vai compactada em
// dicionário de linhas + RLE por linha (cellsEncoding
// 'rows-rle-v1'), não como string crua. Na Cidade Grande a grade
// crua são 5,3 milhões de caracteres (manifest de 5,3 MB: pesado
// pro celular baixar/parsear e grande demais pro push pelo
// conector); compactada cai pra ~0,55 MB e expande em
// milissegundos. Em memória o manifest sempre tem `cells` crua —
// encode/decode moram só na borda (ferramenta que escreve, loader
// que lê).
export const CELLS_ENCODING = 'rows-rle-v1';

function rleEncodeRow(row: string): string {
  let out = '';
  let i = 0;
  while (i < row.length) {
    let j = i + 1;
    while (j < row.length && row[j] === row[i]) j++;
    out += j - i > 1 ? row[i] + (j - i) : row[i];
    i = j;
  }
  return out;
}
function rleDecodeRow(enc: string, size: number): string | null {
  let out = '';
  let i = 0;
  while (i < enc.length) {
    const char = enc[i++];
    if (!(char in CELL_LEGEND)) return null;
    let count = 0;
    while (i < enc.length && enc[i] >= '0' && enc[i] <= '9')
      count = count * 10 + (enc.charCodeAt(i++) - 48);
    out += char.repeat(count || 1);
    if (out.length > size) return null;
  }
  return out.length === size ? out : null;
}

// Alturas em disco (build 79): mesmo truque das células —
// dicionário de linhas + RLE, corrida como `nivel:quantidade`
// separada por vírgula. Linha plana vira "8:2304"; só as linhas
// do piloto (Parque do Ninho/Farol) têm corrida de verdade.
export const HEIGHTS_ENCODING = 'levels-rle-v1';
function rleEncodeLevels(heights: Uint8Array, z: number, n: number): string {
  const parts: string[] = [];
  let i = 0;
  while (i < n) {
    const level = heights[z * n + i];
    let j = i + 1;
    while (j < n && heights[z * n + j] === level) j++;
    parts.push(level + ':' + (j - i));
    i = j;
  }
  return parts.join(',');
}
function rleDecodeLevels(enc: string, n: number, out: Uint8Array, z: number): boolean {
  let x = 0;
  for (const part of enc.split(',')) {
    const sep = part.indexOf(':');
    if (sep < 0) return false;
    const level = Number(part.slice(0, sep));
    const count = Number(part.slice(sep + 1));
    if (!Number.isInteger(level) || level < 0 || level > 255 ||
        !Number.isInteger(count) || count <= 0 || x + count > n) return false;
    out.fill(level, z * n + x, z * n + x + count);
    x += count;
  }
  return x === n;
}

// Manifest em memória -> objeto JSON compacto pra escrever em disco.
export function encodeManifest(manifest: CityManifest): Record<string, unknown> {
  const { cells, heights, ...rest } = manifest;
  const n = manifest.size;
  const dict = new Map<string, number>();
  const rowDict: string[] = [];
  const rowIndex: number[] = [];
  for (let z = 0; z < n; z++) {
    const row = cells.slice(z * n, (z + 1) * n);
    let idx = dict.get(row);
    if (idx === undefined) {
      idx = rowDict.length;
      dict.set(row, idx);
      rowDict.push(rleEncodeRow(row));
    }
    rowIndex.push(idx);
  }
  const out: Record<string, unknown> =
    { ...rest, cellsEncoding: CELLS_ENCODING, rowDict, rowIndex };
  if (heights && heights.length === n * n) {
    const hDict = new Map<string, number>();
    const heightRowDict: string[] = [];
    const heightRowIndex: number[] = [];
    for (let z = 0; z < n; z++) {
      const enc = rleEncodeLevels(heights, z, n);
      let idx = hDict.get(enc);
      if (idx === undefined) {
        idx = heightRowDict.length;
        hDict.set(enc, idx);
        heightRowDict.push(enc);
      }
      heightRowIndex.push(idx);
    }
    out.heightsEncoding = HEIGHTS_ENCODING;
    out.heightRowDict = heightRowDict;
    out.heightRowIndex = heightRowIndex;
  }
  return out;
}

// JSON do disco (compacto ou, por compatibilidade, com `cells`
// crua) -> manifest em memória com a grade expandida. Null se a
// forma não bate (loader regenera a oficial em memória).
export function decodeManifest(raw: any): CityManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.cells === 'string') return raw as CityManifest;
  if (raw.cellsEncoding !== CELLS_ENCODING) return null;
  const n = raw.size;
  if (!Array.isArray(raw.rowDict) || !Array.isArray(raw.rowIndex) ||
      raw.rowIndex.length !== n) return null;
  const rows: string[] = [];
  for (const enc of raw.rowDict) {
    if (typeof enc !== 'string') return null;
    const row = rleDecodeRow(enc, n);
    if (row === null) return null;
    rows.push(row);
  }
  const parts: string[] = [];
  for (const idx of raw.rowIndex) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= rows.length) return null;
    parts.push(rows[idx]);
  }
  const { cellsEncoding, rowDict, rowIndex,
          heightsEncoding, heightRowDict, heightRowIndex, ...rest } = raw;
  const manifest = { ...rest, cells: parts.join('') } as CityManifest;
  // Relevo é opcional: manifest antigo (sem alturas) segue plano;
  // altura malformada invalida o manifest (loader regenera).
  if (heightsEncoding !== undefined) {
    if (heightsEncoding !== HEIGHTS_ENCODING ||
        !Array.isArray(heightRowDict) || !Array.isArray(heightRowIndex) ||
        heightRowIndex.length !== n) return null;
    const heights = new Uint8Array(n * n);
    const decodedRows = new Map<number, boolean>();
    for (let z = 0; z < n; z++) {
      const idx = heightRowIndex[z];
      if (!Number.isInteger(idx) || idx < 0 || idx >= heightRowDict.length)
        return null;
      if (typeof heightRowDict[idx] !== 'string') return null;
      if (!rleDecodeLevels(heightRowDict[idx], n, heights, z)) return null;
      decodedRows.set(idx, true);
    }
    manifest.heights = heights;
  }
  return manifest;
}

// Validação de schema do loader: v1 (célula 16 m, R/B/W) é recusado
// com erro claro — quem chama regenera a cidade oficial em v2.
export function manifestSchemaError(m: any): string | null {
  if (!m || typeof m !== 'object') return 'manifest inválido';
  if (m.schemaVersion !== CITY_SCHEMA_VERSION)
    return `schemaVersion ${m.schemaVersion} não suportado (esperado ${CITY_SCHEMA_VERSION})`;
  // Dois tamanhos oficiais — 384 (Modo Livre) e 2.304 (Cidade
  // Grande da História, build 60; a de 1.152 da build 59 ficou
  // pequena). Qualquer outro é recusado e o loader regenera.
  if (m.cellSize !== 4 || m.chunkCells !== 32 || (m.size !== 384 && m.size !== 2304))
    return `geometria inesperada: cellSize=${m.cellSize} size=${m.size} chunkCells=${m.chunkCells}`;
  const decoded = decodeManifest(m);
  if (!decoded || decoded.cells.length !== m.size * m.size)
    return 'grid com tamanho errado';
  if (!m.legend || typeof m.legend !== 'object') return 'manifest sem legenda de tipos';
  return null;
}
