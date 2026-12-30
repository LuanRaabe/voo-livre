// Relevo (build 79, piloto): altura do terreno por célula do
// grid, gerada fora do runtime pelo gerador (world/generator.ts)
// e guardada no manifest junto do grid de tipos — o jogo só lê.
// Piloto no Parque do Ninho e na Ilha do Farol: morro em parque/
// mata/costa, distrito construído achatado (rua/prédio em 0).
// Sem `heights` no manifest (Modo Livre), o mundo segue plano.
//
// Nível quantizado de 0,25 m a partir de -2 m (fundo do mar na
// costa do piloto) num Uint8Array do tamanho do grid; em disco
// vai RLE por linha com dicionário, igual às células
// (cityTypes.ts), porque quase tudo é plano.
import type { CityManifest } from './cityTypes';

export const HEIGHT_MIN = -2;
export const HEIGHT_STEP = 0.25;
export const HEIGHT_FLAT_LEVEL = Math.round((0 - HEIGHT_MIN) / HEIGHT_STEP); // 8

export function heightToLevel(h: number): number {
  return Math.max(0, Math.min(255,
    Math.round((h - HEIGHT_MIN) / HEIGHT_STEP)));
}
export function levelToHeight(level: number): number {
  return HEIGHT_MIN + level * HEIGHT_STEP;
}

// Altura do terreno num ponto do mundo (metros): EXATAMENTE a
// superfície da malha do chão (build 85). A malha do chunk tem
// vértice a cada 4 m nas fronteiras de célula, com a altura
// bilinear entre centros de célula naquele ponto, e triângulo
// linear entre vértices (diagonal do PlaneGeometry). Antes a
// colisão lia a bilinear pura e a malha desenhada ficava até
// 2,4 m ACIMA dela na borda do patamar do lote — o pássaro
// andando na ladeira entrava no chão desenhado. Agora pouso,
// andar, carro, pedestre e desenho leem a mesma superfície:
// canto do quad = média dos 4 centros vizinhos (a bilinear na
// fronteira), interior = interpolação do triângulo.
export function terrainHeightAt(
  manifest: CityManifest, x: number, z: number,
): number {
  const heights = manifest.heights;
  if (!heights) return 0;
  const N = manifest.size, CS = manifest.cellSize;
  const qx = Math.max(0, Math.min(N - 0.001, x / CS + N / 2));
  const qz = Math.max(0, Math.min(N - 0.001, z / CS + N / 2));
  const ix = Math.floor(qx), iz = Math.floor(qz);
  const fx = qx - ix, fz = qz - iz;
  // Altura do vértice da malha no canto (cx, cz) da grade de
  // fronteiras: média dos centros das 4 células em volta.
  const corner = (cx: number, cz: number) => {
    const x0 = Math.max(0, Math.min(N - 1, cx - 1));
    const x1 = Math.max(0, Math.min(N - 1, cx));
    const z0 = Math.max(0, Math.min(N - 1, cz - 1));
    const z1 = Math.max(0, Math.min(N - 1, cz));
    return (levelToHeight(heights[z0 * N + x0]) +
      levelToHeight(heights[z0 * N + x1]) +
      levelToHeight(heights[z1 * N + x0]) +
      levelToHeight(heights[z1 * N + x1])) / 4;
  };
  const hb = corner(ix, iz), hc = corner(ix + 1, iz);
  const ha = corner(ix, iz + 1), hd = corner(ix + 1, iz + 1);
  // Diagonal b-d do PlaneGeometry (chunkBuilder): triângulo de
  // baixo (fz <= fx) e o de cima, interpolação baricêntrica.
  return fx >= fz
    ? hb + (hc - hb) * fx + (hd - hc) * fz
    : hb + (hd - ha) * fx + (ha - hb) * fz;
}

// Assentamento de estrutura no relevo (build 85): toda
// estrutura ganha uma BASE — caixa de fundação/muro de arrimo
// cuja face de cima (o piso da estrutura) fica acima do ponto
// mais alto do chão na pegada dela, e a caixa desce até abaixo
// do ponto mais baixo. Nada enterrado do lado de cima da
// ladeira, nada flutuando do lado de baixo. Desenho
// (chunkBuilder) e colisão (collision/props) leem esta mesma
// conta, então o piso visual e o pousável são o mesmo Y.
export interface SeatRect { top: number; bottom: number }
export function seatRectHeight(
  manifest: CityManifest,
  minX: number, maxX: number, minZ: number, maxZ: number,
): SeatRect {
  if (!manifest.heights) return { top: 0, bottom: 0 };
  const nx = Math.max(1, Math.min(24, Math.ceil((maxX - minX) / 2)));
  const nz = Math.max(1, Math.min(24, Math.ceil((maxZ - minZ) / 2)));
  let top = -Infinity, bottom = Infinity;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const h = terrainHeightAt(manifest,
      minX + (maxX - minX) * i / nx, minZ + (maxZ - minZ) * j / nz);
    if (h > top) top = h;
    if (h < bottom) bottom = h;
  }
  return { top, bottom };
}

// Alguma célula do retângulo fora do nível plano? Chunk costeiro
// do piloto só desce (areia/mar abaixo de 0, sem morro): pela
// maior altura ele lia "plano" e desenhava 1 quad a y=0 cortando
// a encosta do vizinho segmentado (build 81).
export function terrainVariesInCells(
  manifest: CityManifest, x0: number, z0: number, w: number, d: number,
): boolean {
  const heights = manifest.heights;
  if (!heights) return false;
  const N = manifest.size;
  for (let z = Math.max(0, z0); z < Math.min(N, z0 + d); z++)
    for (let x = Math.max(0, x0); x < Math.min(N, x0 + w); x++)
      if (heights[z * N + x] !== HEIGHT_FLAT_LEVEL) return true;
  return false;
}

// Altura do chão DISTANTE (silhueta) num vértice: o mínimo do
// terreno num raio de `radius` metros, menos uma margem. O plano
// distante é grosso (build 79: vértice a cada 72 m amostrado no
// ponto) e a corda entre vértices atravessava o morro do Parque
// do Ninho — placas cinzas triangulares cortando o parque por
// cima do chão de verdade. Com o mínimo da vizinhança, nenhum
// ponto do plano distante fica acima do terreno real: ele some
// embaixo dos chunks 3D e só aparece onde o 3D ainda não chegou.
export function farGroundHeightAt(
  manifest: CityManifest, x: number, z: number, radius: number,
): number {
  if (!manifest.heights) return 0;
  let min = Infinity;
  const step = Math.max(4, radius / 2);
  for (let dz = -radius; dz <= radius; dz += step)
    for (let dx = -radius; dx <= radius; dx += step)
      min = Math.min(min, terrainHeightAt(manifest, x + dx, z + dz));
  return min - 0.35;
}

// Maior altura num retângulo de células (chunk decide se o chão
// precisa de segmentos ou segue plano de 1 quad).
export function terrainMaxInCells(
  manifest: CityManifest, x0: number, z0: number, w: number, d: number,
): number {
  const heights = manifest.heights;
  if (!heights) return 0;
  const N = manifest.size;
  let max = HEIGHT_FLAT_LEVEL;
  for (let z = Math.max(0, z0); z < Math.min(N, z0 + d); z++)
    for (let x = Math.max(0, x0); x < Math.min(N, x0 + w); x++) {
      const l = heights[z * N + x];
      if (l > max) max = l;
    }
  return levelToHeight(max);
}
