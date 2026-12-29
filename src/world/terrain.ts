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
