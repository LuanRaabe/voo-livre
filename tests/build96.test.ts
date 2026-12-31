// Build 96: orla dos prints do Luan, portada pra ilha desta
// PR — areia bem maior e plana no nível do mar, tudo plano por
// vários metros atrás da praia, árvore/palmeira fora da água e
// da areia molhada, e nado com metade do corpo fora (dragão
// incluído).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { generateCity, validateCity } from '../src/world/generator';
import { levelToHeight } from '../src/world/terrain';
import { HISTORIA_MOUNTAIN_BOX } from '../src/world/relief';
import { Collision } from '../src/world/collision';
import { SWIM_SURFACE_Y, WATER_Y, STAND_HEIGHT } from '../src/birds/ground';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (f: string) => readFileSync(f, 'utf8');
const orla = generateCity('orla', 'fortaleza-01');
const historia = generateCity('historia', 'historia-01');

// Distância (em células) até o mar, BFS a partir das células M.
function distToSea(cells: string, N: number) {
  const dist = new Int32Array(N * N).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < N * N; i++)
    if (cells[i] === 'M') { dist[i] = 0; queue.push(i); }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head], x = i % N, z = (i / N) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const ni = nz * N + nx;
      if (dist[ni] === -1) { dist[ni] = dist[i] + 1; queue.push(ni); }
    }
  }
  return dist;
}

function treeCells(city: ReturnType<typeof generateCity>) {
  const { cells, size: N } = city.manifest;
  const bad: string[] = [];
  let trees = 0;
  for (const chunk of city.chunks)
    for (const p of chunk.props) {
      if (p.kind !== 'arvore' && p.kind !== 'palmeira') continue;
      trees++;
      const gx = chunk.chunk[0] * 32 + p.x, gz = chunk.chunk[1] * 32 + p.z;
      const cell = cells[Math.floor(gz) * N + Math.floor(gx)];
      if (cell === 'M') bad.push(`${p.kind} no mar em ${gx},${gz}`);
      if (p.kind === 'arvore' && cell === 'A')
        bad.push(`arvore na areia em ${gx},${gz}`);
    }
  return { trees, bad };
}

describe('orla plana e nado (build 96)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(102);
    expect(VERSION).toBe('1.46.1');
    expect(JSON.parse(src('package.json')).version).toBe('1.46.1');
    expect(src('CHANGELOG.md')).toContain('Build 96 — orla plana');
  });

  test('Livre (ilha): anel de areia de 48 m plano, plano atrás', () => {
    const { cells, heights, size: N } = orla.manifest;
    const dist = distToSea(cells, N);
    let sand = 0;
    for (let i = 0; i < cells.length; i++) {
      const h = levelToHeight(heights![i]);
      if (cells[i] === 'A') { sand++; expect(h).toBeLessThanOrEqual(0.25); }
      // Tudo a nível do mar perto da praia: areia, calçadão e
      // primeiros quarteirões planos até ~110 m da água.
      if (dist[i] > 0 && dist[i] <= 28 && cells[i] !== 'I')
        expect(Math.abs(h)).toBeLessThanOrEqual(0.25);
    }
    expect(sand).toBeGreaterThan(6000); // anel de 12 células em volta da ilha
    expect(validateCity(orla.manifest, orla.chunks)).toEqual([]);
  }, 60000);

  test('História: anel de areia de 48 m plano, plano atrás da praia', () => {
    const { cells, heights, size: N } = historia.manifest;
    const dist = distToSea(cells, N);
    const box = HISTORIA_MOUNTAIN_BOX;
    let sand = 0, sandHigh = 0, flatBad = 0;
    for (let i = 0; i < cells.length; i++) {
      const h = levelToHeight(heights![i]);
      if (cells[i] === 'A') {
        sand++;
        if (h > 0.25) sandHigh++;
      }
      const x = i % N, z = (i / N) | 0;
      const mountain = x >= box.x0 && x < box.x1 && z >= box.z0 && z < box.z1;
      if (!mountain && dist[i] > 0 && dist[i] <= 40 && cells[i] !== 'I' &&
          Math.abs(h) > 0.25)
        flatBad++;
    }
    expect(sand).toBeGreaterThan(60000); // anel largo em volta da ilha
    expect(sandHigh).toBe(0);
    expect(flatBad).toBe(0);
    expect(validateCity(historia.manifest, historia.chunks)).toEqual([]);
  }, 120000);

  test('árvore/palmeira nunca dentro da água (dois modos)', () => {
    for (const city of [orla, historia]) {
      const { trees, bad } = treeCells(city);
      expect(trees).toBeGreaterThan(500);
      expect(bad).toEqual([]);
    }
    // Guarda na célula final do prop + guarda-sol na areia seca.
    const gen = src('src/world/generator.ts');
    expect(gen).toContain("kind === 'arvore' && !'SPE'.includes(cell)");
    expect(gen).toContain('const drySand');
  });

  test('nado com metade do corpo fora da água', () => {
    // Superfície de nado logo abaixo da água visual: pés a
    // -0,12, corpo (pés + STAND) acima da linha d'água.
    expect(SWIM_SURFACE_Y).toBe(-0.12);
    expect(SWIM_SURFACE_Y + STAND_HEIGHT).toBeGreaterThan(WATER_Y);
    const seaManifest: any = {
      ...orla.manifest, heights: undefined,
      cells: 'M'.repeat(orla.manifest.size * orla.manifest.size),
    };
    const sea = new Collision(seaManifest);
    sea.rebuild(new Map());
    expect(sea.surfaceAt(0, 0)).toBe(SWIM_SURFACE_Y);
    // Dragão lê o nado; ave afunda menos que antes.
    expect(src('src/birds/dragonGeminiModel.ts')).toContain('pose.swim');
    expect(src('src/birds/geminiModel.ts')).toContain('swimSm * 0.09');
  });
});
