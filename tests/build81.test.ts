// Build 81: correções dos prints do aparelho (2026-12-29) —
// plano distante atravessando o morro do parque, parceiro como
// cubo placeholder e prédios distantes sem cor.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { generateCity } from '../src/world/generator';
import {
  terrainHeightAt, farGroundHeightAt, terrainVariesInCells,
} from '../src/world/terrain';
import { farBoxColor, farBoxes } from '../src/world/farCity';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (f: string) => readFileSync(f, 'utf8');
const historia = generateCity('historia', 'historia-01');
const manifest = historia.manifest;

describe('build 81 — relevo/parceiro/silhueta', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(81);
    expect(VERSION).toBe('1.37.1');
    expect(JSON.parse(src('package.json')).version).toBe('1.37.1');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.37.1] - 2026-12-29');
    expect(changelog).toContain('Build 81 — relevo, parceiro e silhueta corrigidos');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.37.1...HEAD');
  });

  test('plano distante nunca fica acima do terreno (morro do parque)', () => {
    // Grade de vértices do plano distante (32 m) sobre o Parque
    // do Ninho e a Ilha do Farol: em todo ponto amostrado do
    // quad, a interpolação bilinear dos vértices (mínimo da
    // vizinhança) fica abaixo do terreno real — sem placa
    // triangular cortando o parque.
    const segs = 288, size = manifest.size * manifest.cellSize;
    const step = size / segs, radius = step / 2;
    const vertex = (x: number, z: number) =>
      farGroundHeightAt(manifest, x, z, radius);
    const areas: [number, number, number, number][] = [
      [-3200, 400, -1400, 2600],   // Parque do Ninho + costa
      [1200, 3000, 2600, 4400],    // Ilha do Farol
    ];
    for (const [x0, z0, x1, z1] of areas) {
      for (let z = z0; z < z1; z += step) for (let x = x0; x < x1; x += step) {
        const v00 = vertex(x, z), v10 = vertex(x + step, z);
        const v01 = vertex(x, z + step), v11 = vertex(x + step, z + step);
        for (const fz of [0.25, 0.5, 0.75]) for (const fx of [0.25, 0.5, 0.75]) {
          const plane = (v00 * (1 - fx) + v10 * fx) * (1 - fz) +
            (v01 * (1 - fx) + v11 * fx) * fz;
          const ground = terrainHeightAt(
            manifest, x + step * fx, z + step * fz);
          expect(plane).toBeLessThanOrEqual(ground + 0.001);
        }
      }
    }
  }, 60000);

  test('chunk costeiro que só desce conta como relevo', () => {
    // Sul da Ilha do Farol: areia/mar abaixo de 0, sem morro —
    // terrainVariesInCells enxerga, a maior altura não.
    expect(terrainVariesInCells(manifest, 1600, 2240, 32, 32)).toBe(true);
    // Distrito construído segue plano.
    expect(terrainVariesInCells(manifest, 736, 1077, 32, 32)).toBe(false);
    expect(src('src/world/chunkBuilder.ts'))
      .toContain('terrainVariesInCells(manifest');
  });

  test('parceiro nasce depois do preload, com tint próprio', () => {
    const partner = src('src/gameplay/partner.ts');
    // Modelo preguiçoso: construtor não monta (era o cubo).
    expect(partner).toContain("if (!assetLoaded('pombo')) return false;");
    expect(partner).toContain('PARTNER_TINT');
    expect(partner).toContain('o.material = o.material.clone();');
    expect(partner).not.toContain('constructor(private scene: any) {\n    this.model');
  });

  test('silhueta distante tem cor por tipo de construção', () => {
    for (const type of ['casa', 'sobrado', 'loja', 'mercado', 'galpao', 'fabrica', 'predio'])
      for (let palette = 0; palette < 6; palette++) {
        const hex = farBoxColor(type, palette);
        expect(/^#[0-9a-f]{6}$/.test(hex)).toBe(true);
        const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
        // Cor de verdade, não cinza neutro.
        expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeGreaterThan(12);
      }
    const chunk = historia.chunks.find(c => c.buildings.length > 0)!;
    const boxes = farBoxes(chunk);
    boxes.forEach((box, i) => expect(box.color).toBe(
      farBoxColor(chunk.buildings[i].type, chunk.buildings[i].palette)));
    expect(src('src/world/farCity.ts')).toContain('mesh.setColorAt(i,');
  });
});
