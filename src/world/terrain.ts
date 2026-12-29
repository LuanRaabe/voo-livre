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

// Altura do terreno num ponto do mundo (metros), interpolação
// bilinear entre centros de célula — pouso, andar e desenho do
// chão leem a mesma conta, sem degrau de 4 m.
export function terrainHeightAt(
  manifest: CityManifest, x: number, z: number,
): number {
  const heights = manifest.heights;
  if (!heights) return 0;
  const N = manifest.size, CS = manifest.cellSize;
  const gx = Math.max(0, Math.min(N - 1.001, x / CS + N / 2 - 0.5));
  const gz = Math.max(0, Math.min(N - 1.001, z / CS + N / 2 - 0.5));
  const x0 = Math.floor(gx), z0 = Math.floor(gz);
  const fx = gx - x0, fz = gz - z0;
  const h = (cx: number, cz: number) =>
    levelToHeight(heights[Math.min(N - 1, cz) * N + Math.min(N - 1, cx)]);
  const top = h(x0, z0) + (h(x0 + 1, z0) - h(x0, z0)) * fx;
  const bot = h(x0, z0 + 1) + (h(x0 + 1, z0 + 1) - h(x0, z0 + 1)) * fx;
  return top + (bot - top) * fz;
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
