// Build 84: relevo angular — um motor só pros dois modos
// (world/relief.ts), mesas de patamar plano com rampa reta nos
// ângulos predefinidos 10/20/30/45/60/90, sem easing. Rua em
// ladeira de 10°/20° com carro subindo/descendo, mais
// montanhoso longe da praia, distritos da História em morro e
// a Ilha do Ninho como montanha de terraços. O relevo faz
// parte do JSON do mapa (heights no manifest). Junta as PRs
// #41 e #42 numa branch só.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { generateCity, validateCity } from '../src/world/generator';
import { decodeManifest } from '../src/world/cityTypes';
import {
  terrainHeightAt, farGroundHeightAt, levelToHeight,
} from '../src/world/terrain';
import {
  RELIEF_ANGLES, slopeForAngle, risePerCell, mesaHeightAt,
  HISTORIA_MESAS, HISTORIA_MOUNTAIN_BOX,
} from '../src/world/relief';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (f: string) => readFileSync(f, 'utf8');
const orla = generateCity('orla', 'fortaleza-01');
const outra = generateCity('orla', 'centro-01'); // outra seed da cidade única
const historia = generateCity('historia', 'historia-01');
const cw = (c: number) => (c - 1152) * 4 + 2; // célula -> mundo (História)

function roadStats(city: ReturnType<typeof generateCity>) {
  const { cells, heights, size: N } = city.manifest;
  let maxDiff = 0, pairs10 = 0, pairs20 = 0, nonzero = 0, roadMax = 0;
  let nearBeach = 0, inland = 0;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = z * N + x;
    if (cells[i] === 'V') {
      const h = levelToHeight(heights![i]);
      roadMax = Math.max(roadMax, h);
      if (z < 110) nearBeach = Math.max(nearBeach, h);
      if (Math.hypot(x - N / 2, z - N / 2) < 70) inland = Math.max(inland, h); // miolo da ilha
    }
    for (const j of [x + 1 < N ? i + 1 : -1, z + 1 < N ? i + N : -1]) {
      if (j < 0 || cells[i] !== 'V' || cells[j] !== 'V') continue;
      const d = Math.abs(heights![i] - heights![j]);
      maxDiff = Math.max(maxDiff, d);
      if (d > 0) nonzero++;
      if (d === 3) pairs10++; // 0,75 m / 4 m ≈ 10°
      if (d === 6) pairs20++; // 1,5 m / 4 m ≈ 20°
    }
  }
  return { maxDiff, pairs10, pairs20, nonzero, roadMax, nearBeach, inland };
}

describe('relevo angular (build 84)', () => {
  test('versão e junção das PRs #41 + #42', () => {
    expect(BUILD_NUMBER).toBe(108);
    expect(VERSION).toBe('1.50.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.50.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.39.0] - 2026-12-29');
    expect(changelog).toContain('Build 84 — relevo angular');
    expect(changelog).toContain('## [1.37.1] - 2026-12-29'); // PR #41 incorporada
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
  });

  test('paleta fechada de ângulos e rampa reta sem easing', () => {
    expect([...RELIEF_ANGLES]).toEqual([10, 20, 30, 45, 60, 90]);
    expect(slopeForAngle(45)).toBeCloseTo(1, 6);
    expect(risePerCell(10)).toBeCloseTo(0.705, 2);
    expect(risePerCell(20)).toBeCloseTo(1.456, 2);
    expect(risePerCell(60)).toBeCloseTo(6.928, 2);
    // Mesa: patamar plano, rampa com queda CONSTANTE por célula
    // (reta de verdade — easing teria queda variando) e quina
    // viva no encontro com o patamar e com o chão.
    const mesa = { x0: 50, z0: 50, x1: 70, z1: 70, height: 20, angle: 20 as const };
    expect(mesaHeightAt(mesa, 60, 60)).toBe(20);
    const drops: number[] = [];
    for (let x = 49; x > 38; x--)
      drops.push(mesaHeightAt(mesa, x, 60) - mesaHeightAt(mesa, x - 1, 60));
    for (const d of drops) expect(d).toBeCloseTo(risePerCell(20), 6);
    expect(mesaHeightAt(mesa, 30, 60)).toBe(0);
    // Nenhuma suavização no motor: sem borra, sem smoothstep.
    const relief = src('src/world/relief.ts');
    expect(relief).not.toContain('boxBlur');
    expect(relief).not.toContain('3 - 2 *');
    expect(relief).toContain('computeReliefHeights');
    // Mesmo motor nos dois modos, dentro do gerador do mapa.
    const generator = src('src/world/generator.ts');
    expect(generator).toContain('computeReliefHeights(cells, N, HISTORIA_MESAS');
    expect(relief).toContain('computeReliefHeights(cells, n, buildFreeMesas');
  });

  test('rua em ladeira reta de 10° e 20° nos dois modos', () => {
    for (const city of [orla, outra, historia]) {
      expect(validateCity(city.manifest, city.chunks)).toEqual([]);
      const s = roadStats(city);
      // Rua nunca passa de 20° (7 níveis com a quantização).
      expect(s.maxDiff).toBeLessThanOrEqual(7);
      // Build 86: dentro do bairro a rua é plana; a ladeira
      // mora na transição entre bairros (10°) e na periferia
      // (20°) — os dois ângulos de rua seguem existindo.
      expect(s.pairs10).toBeGreaterThan(200);
      expect(s.pairs20).toBeGreaterThan(100);
    }
    // Carro inclina com a ladeira (build 83, mantido).
    const cars = src('src/gameplay/cars.ts');
    expect(cars).toContain('Math.atan(slopeF)');
    expect(cars).toContain('Math.atan(slopeS)');
  }, 30000);

  test('longe da praia é mais montanhoso (Orla)', () => {
    const s = roadStats(orla);
    // Ilha (PR #46): a faixa norte é costa, não avenida reta;
    // rua perto da praia continua baixa (build 96: plano atrás
    // da areia larga) e o morro mora no miolo.
    expect(s.nearBeach).toBeLessThan(10);
    expect(s.inland).toBeGreaterThan(18); // periferia atenuada (build 86)
    expect(s.roadMax).toBeGreaterThan(18);
    // Calçadão encostado na areia fica no plano da praia.
    const { cells, heights } = orla.manifest;
    let promenade = Infinity;
    for (let i = 0; i < cells.length; i++)
      if (cells[i] === 'S' && cells[i - 1] === 'A')
        promenade = Math.min(promenade, levelToHeight(heights![i]));
    expect(promenade).toBeLessThanOrEqual(1);
  });

  test('História: distritos em morro, orla baixa, história no plano', () => {
    const m = historia.manifest;
    expect(terrainHeightAt(m, cw(560), cw(1360))).toBe(0);   // ninho
    expect(terrainHeightAt(m, cw(639), cw(1292))).toBe(0);   // correio
    expect(terrainHeightAt(m, cw(750), cw(1091))).toBe(0);   // Dona Cida
    expect(terrainHeightAt(m, cw(560), cw(1660))).toBeLessThan(8); // Parque = praça (build 86)
    expect(terrainHeightAt(m, cw(1240), cw(1240))).toBeCloseTo(11.3, 0); // comercial, 2 degraus
    expect(terrainHeightAt(m, cw(1430), cw(650))).toBeCloseTo(22.6, 0); // industrial, periferia
    expect(terrainHeightAt(m, cw(1240), cw(1820))).toBeCloseTo(5.6, 0); // orla baixa, 1 degrau
    expect(terrainHeightAt(m, cw(2010), cw(950))).toBe(12);  // Descanso
    expect(terrainHeightAt(m, cw(1620), cw(2090))).toBe(24); // Farol
  });

  test('Ilha do Ninho é montanha de terraços a 45°/60°', () => {
    const m = historia.manifest;
    expect(terrainHeightAt(m, cw(2020), cw(1580))).toBe(58); // topo
    expect(terrainHeightAt(m, cw(1920), cw(1580))).toBe(12); // 1º terraço
    expect(terrainHeightAt(m, cw(1945), cw(1580))).toBe(24); // 2º
    expect(terrainHeightAt(m, cw(1970), cw(1580))).toBe(36); // 3º
    expect(terrainHeightAt(m, cw(1985), cw(1580))).toBe(48); // 4º
    // Riser íngreme de verdade dentro da caixa da montanha:
    // vizinhos diferindo ~60° (mais de 20 níveis de 0,25 m).
    const { heights, size: N } = m;
    const box = HISTORIA_MOUNTAIN_BOX;
    let maxDiff = 0;
    for (let z = box.z0; z < box.z1; z++)
      for (let x = box.x0; x < box.x1; x++) {
        const i = z * N + x;
        maxDiff = Math.max(maxDiff,
          Math.abs(heights![i] - heights![i + 1]),
          Math.abs(heights![i] - heights![i + N]));
      }
    expect(maxDiff).toBeGreaterThan(20);
    expect(maxDiff).toBeLessThanOrEqual(30);
    // As mesas autorais só usam ângulos da paleta.
    for (const mesa of HISTORIA_MESAS)
      expect(RELIEF_ANGLES).toContain(mesa.angle);
    expect(Math.max(...HISTORIA_MESAS.map(mesa => mesa.height))).toBe(58);
  });

  test('patamar de lote, muro de arrimo 90° e chão facetado', () => {
    for (const city of [orla, outra, historia]) {
      const { heights, size: N } = city.manifest;
      let lots = 0;
      for (const ch of city.chunks) for (const b of ch.buildings) {
        lots++;
        const gx = ch.chunk[0] * 32 + b.x, gz = ch.chunk[1] * 32 + b.z;
        const level = heights![gz * N + gx];
        for (let z = gz; z < gz + b.d; z++)
          for (let x = gx; x < gx + b.w; x++)
            expect(heights![z * N + x]).toBe(level);
      }
      // Ilha do Livre: 449/263 prédios; História segue >1000.
      expect(lots).toBeGreaterThan(200);
    }
    const builder = src('src/world/chunkBuilder.ts');
    expect(builder).toContain('flatShading: hasRelief');
    expect(builder).toContain("'base-' + material");
    expect(builder).toContain('tiles.rock');
    expect(builder).toContain('tiles.snow');
  });

  test('relevo faz parte do JSON do mapa (manifest em disco)', () => {
    for (const id of ['orla', 'historia']) {
      const disk = decodeManifest(JSON.parse(
        readFileSync(`data/cities/${id}/manifest.json`, 'utf8')))!;
      expect(disk.heights?.length).toBe(disk.size * disk.size);
      let max = 0;
      for (const l of disk.heights!) max = Math.max(max, l);
      expect(levelToHeight(max)).toBeGreaterThan(20);
    }
    const diskHistoria = decodeManifest(JSON.parse(
      readFileSync('data/cities/historia/manifest.json', 'utf8')))!;
    expect(terrainHeightAt(diskHistoria, cw(2020), cw(1580))).toBe(58);
  });

  test('plano distante não atravessa os terraços da montanha', () => {
    const m = historia.manifest;
    const segs = 288, size = m.size * m.cellSize;
    const step = size / segs, radius = step;
    const vertex = (x: number, z: number) =>
      farGroundHeightAt(m, x, z, radius);
    // Caixa da montanha em coordenadas de mundo.
    for (let z = 1500; z < 2600; z += step)
      for (let x = 2800; x < 4200; x += step) {
        const v00 = vertex(x, z), v10 = vertex(x + step, z);
        const v01 = vertex(x, z + step), v11 = vertex(x + step, z + step);
        for (const fz of [0.25, 0.5, 0.75]) for (const fx of [0.25, 0.5, 0.75]) {
          const plane = (v00 * (1 - fx) + v10 * fx) * (1 - fz) +
            (v01 * (1 - fx) + v11 * fx) * fz;
          const ground = terrainHeightAt(
            m, x + step * fx, z + step * fz);
          expect(plane).toBeLessThanOrEqual(ground + 0.001);
        }
      }
  }, 60000);
});
