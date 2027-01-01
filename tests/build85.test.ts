// Build 85: base em toda estrutura + chão sem afundar. Prints
// do Luan na build 84: prédio com a ladeira entrando pelo
// térreo, poste/árvore assentados no ponto do outra e o
// pássaro entrando no chão andando na ladeira. Causas: patamar
// do lote na altura média, cada peça assentando pela altura do
// outra dela e colisão bilinear até 2,4 m abaixo da malha do
// chão desenhada na borda do patamar.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { generateCity, validateCity } from '../src/world/generator';
import {
  terrainHeightAt, levelToHeight, heightToLevel,
} from '../src/world/terrain';
import { computeReliefHeights, mesaHeightAt } from '../src/world/relief';
import {
  seatFloor, propBoxesForChunk, PROP_BASES,
  BUILDING_BASE_MARGIN, BUILDING_BASE_LIP,
} from '../src/world/props';
import { Collision, PARAPET_TOP } from '../src/world/collision';
import { farBoxes } from '../src/world/farCity';
import { stepGround, STAND_HEIGHT } from '../src/birds/ground';
import { newFlight } from '../src/birds/flight';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (f: string) => readFileSync(f, 'utf8');
const orla = generateCity('orla', 'fortaleza-01');
const outra = generateCity('orla', 'centro-01'); // outra seed da cidade única

// Amostra densa do chão desenhado num retângulo do mundo.
function groundRange(manifest: any, minX: number, maxX: number,
                     minZ: number, maxZ: number) {
  let hi = -Infinity, lo = Infinity;
  for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
    const h = terrainHeightAt(manifest,
      minX + (maxX - minX) * i / 8, minZ + (maxZ - minZ) * j / 8);
    hi = Math.max(hi, h); lo = Math.min(lo, h);
  }
  return { hi, lo };
}

describe('base em toda estrutura (build 85)', () => {
  test('versão e changelog', () => {
    expect(BUILD_NUMBER).toBe(107);
    expect(VERSION).toBe('1.49.2');
    expect(JSON.parse(src('package.json')).version).toBe('1.49.2');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.39.1] - 2026-12-29');
    expect(changelog).toContain('Build 85 — base em toda estrutura');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
    expect(validateCity(orla.manifest, orla.chunks)).toEqual([]);
    expect(validateCity(outra.manifest, outra.chunks)).toEqual([]);
  });

  test('terrainHeightAt é a superfície exata da malha do chão', () => {
    // Manifest sintético com degrau de patamar (o caso dos
    // prints): metade alta, metade baixa, quina viva.
    const N = 32;
    const heights = new Uint8Array(N * N);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++)
      heights[z * N + x] = heightToLevel(x < 16 ? 10 : 2);
    const manifest: any = {
      size: N, cellSize: 4, heights, cells: 'P'.repeat(N * N),
    };
    // Malha independente: vértice nas fronteiras de célula com
    // a bilinear entre centros, triângulo linear (diagonal do
    // PlaneGeometry), altura por baricêntrica.
    const bilinear = (x: number, z: number) => {
      const gx = Math.max(0, Math.min(N - 1.001, x / 4 + N / 2 - 0.5));
      const gz = Math.max(0, Math.min(N - 1.001, z / 4 + N / 2 - 0.5));
      const x0 = Math.floor(gx), z0 = Math.floor(gz);
      const fx = gx - x0, fz = gz - z0;
      const h = (cx: number, cz: number) =>
        levelToHeight(heights[Math.min(N - 1, cz) * N + Math.min(N - 1, cx)]);
      return (h(x0, z0) * (1 - fx) + h(x0 + 1, z0) * fx) * (1 - fz) +
        (h(x0, z0 + 1) * (1 - fx) + h(x0 + 1, z0 + 1) * fx) * fz;
    };
    const meshAt = (x: number, z: number) => {
      const ix = Math.floor(x / 4 + N / 2), iz = Math.floor(z / 4 + N / 2);
      const x0 = (ix - N / 2) * 4, z0 = (iz - N / 2) * 4;
      // Cantos do quad: b=(x0,z0) c=(x0+4,z0) a=(x0,z0+4) d=(x0+4,z0+4)
      const tri = (pts: [number, number, number][]) => {
        const [[ax, az, ah], [bx, bz, bh], [cx, cz, ch]] = pts;
        const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den;
        const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den;
        const l3 = 1 - l1 - l2;
        return l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9
          ? l1 * ah + l2 * bh + l3 * ch : null;
      };
      const b: [number, number, number] = [x0, z0, bilinear(x0, z0)];
      const c: [number, number, number] = [x0 + 4, z0, bilinear(x0 + 4, z0)];
      const a: [number, number, number] = [x0, z0 + 4, bilinear(x0, z0 + 4)];
      const d: [number, number, number] = [x0 + 4, z0 + 4, bilinear(x0 + 4, z0 + 4)];
      return tri([a, b, d]) ?? tri([b, c, d])!;
    };
    let maxDiff = 0, maxSinkOld = 0;
    for (let z = -60; z < 60; z += 0.7) for (let x = -60; x < 60; x += 0.7) {
      maxDiff = Math.max(maxDiff,
        Math.abs(terrainHeightAt(manifest, x, z) - meshAt(x, z)));
      // A conta antiga (bilinear pura) afundava em relação à malha.
      maxSinkOld = Math.max(maxSinkOld, meshAt(x, z) - bilinear(x, z));
    }
    expect(maxDiff).toBeLessThan(1e-6);
    expect(maxSinkOld).toBeGreaterThan(1); // o bug era real
  });

  test('patamar do lote no ponto mais alto, não na média', () => {
    const n = 64;
    const cells = Array(n * n).fill('C');
    const mesa = { x0: 40, z0: 0, x1: 64, z1: 64, height: 20, angle: 20 as const };
    const lot = { x: 24, z: 28, w: 8, d: 8 }; // atravessa a rampa
    const { heights } = computeReliefHeights(cells, n, [mesa], { lots: [lot] });
    let peak = 0;
    for (let z = lot.z; z < lot.z + lot.d; z++)
      for (let x = lot.x; x < lot.x + lot.w; x++)
        peak = Math.max(peak, mesaHeightAt(mesa, x, z));
    const plateau = Math.ceil(peak / 0.25) * 0.25;
    for (let z = lot.z; z < lot.z + lot.d; z++)
      for (let x = lot.x; x < lot.x + lot.w; x++)
        expect(levelToHeight(heights[z * n + x])).toBe(plateau);
  });

  test('todo prédio assenta acima do chão da pegada, com base', () => {
    for (const city of [orla, outra]) {
      const { manifest, chunks } = city;
      const N = manifest.size, CS = 4, CH = 32;
      let sloped = 0, total = 0;
      for (const data of chunks) {
        const ox = (data.chunk[0] * CH - N / 2) * CS;
        const oz = (data.chunk[1] * CH - N / 2) * CS;
        for (const b of data.buildings) {
          total++;
          const cx = ox + (b.x + b.w / 2) * CS;
          const cz = oz + (b.z + b.d / 2) * CS;
          const hw = b.w * CS / 2 - 1.2 + BUILDING_BASE_MARGIN;
          const hd = b.d * CS / 2 - 1.2 + BUILDING_BASE_MARGIN;
          const seat = seatFloor(manifest, cx, cz, hw, hd,
            BUILDING_BASE_LIP);
          const g = groundRange(manifest, cx - hw, cx + hw, cz - hd, cz + hd);
          // Piso acima do chão mais alto (nada enterrado) e
          // fundação abaixo do mais baixo (nada flutuando).
          expect(seat.floorY).toBeGreaterThanOrEqual(g.hi);
          expect(seat.bottomY).toBeLessThanOrEqual(g.lo);
          if (seat.floorY - seat.bottomY > 2) sloped++;
        }
        // Silhueta distante assenta igual: topo = piso + h,
        // caixa descendo abaixo do chão mais baixo.
        for (const fb of farBoxes(data, manifest)) {
          const g = groundRange(manifest,
            fb.x - fb.w / 2, fb.x + fb.w / 2, fb.z - fb.d / 2, fb.z + fb.d / 2);
          expect(fb.y).toBeLessThanOrEqual(g.lo);
          expect(fb.y + fb.h).toBeGreaterThanOrEqual(g.hi);
        }
      }
      expect(total).toBeGreaterThan(200); // ilha do Livre: 449/263
      expect(sloped).toBeGreaterThan(100); // base de verdade na ladeira
    }
  }, 60000);

  test('todo prop tem base e assenta no topo dela', () => {
    let bases = 0, sloped = 0;
    for (const data of orla.chunks) {
      const boxes = propBoxesForChunk(data, orla.manifest);
      const baseBoxes = boxes.filter(b => b.kind === 'base');
      const propsWithBase = data.props.filter(p =>
        p.kind in PROP_BASES &&
        !(p.kind === 'poste' &&
          data.cells[Math.floor(p.z) * 32 + Math.floor(p.x)] === 'I'));
      // Uma base por prop assentado (+ bancos derivados do parque).
      expect(baseBoxes.length).toBeGreaterThanOrEqual(propsWithBase.length);
      for (const b of baseBoxes) {
        bases++;
        const g = groundRange(orla.manifest, b.minX, b.maxX, b.minZ, b.maxZ);
        expect(b.surfaceY).toBeGreaterThanOrEqual(g.hi);
        expect(b.baseY).toBeLessThanOrEqual(g.lo);
        if (b.surfaceY - b.baseY > 1.2) sloped++;
      }
    }
    expect(bases).toBeGreaterThan(1000);
    expect(sloped).toBeGreaterThan(50);
  }, 60000);

  test('colisão: prédio, parapeito e base no mesmo piso', () => {
    const collision = new Collision(orla.manifest);
    const map = new Map(orla.chunks.map(
      c => [c.chunk[0] + ',' + c.chunk[1], c]));
    collision.rebuild(map);
    const bases = collision.propBoxes.filter(b => b.kind === 'base-predio');
    expect(bases.length).toBe(collision.buildingBoxes.length);
    // Cada prédio nasce exatamente no topo da base dele.
    const keyOf = (b: any, y: number) =>
      `${((b.minX + b.maxX) / 2).toFixed(3)},` +
      `${((b.minZ + b.maxZ) / 2).toFixed(3)},${y.toFixed(3)}`;
    const baseTops = new Set(bases.map(b => keyOf(b, b.surfaceY)));
    for (const b of collision.buildingBoxes) {
      const key = keyOf(b, b.baseY);
      expect(baseTops.has(key)).toBe(true);
      // Pouso no telhado acima do piso da base.
      expect(b.surfaceY).toBeGreaterThan(b.baseY);
    }
    // Parapeito acompanha o piso (não a altura do outra dele).
    for (const p of collision.parapetBoxes)
      expect(p.surfaceY - p.baseY).toBeCloseTo(
        PARAPET_TOP - 0.055, 6);
    // Desenho usa a mesma conta.
    const builder = src('src/world/chunkBuilder.ts');
    expect(builder).toContain('seatStructure');
    expect(builder).toContain('flushBases()');
    expect(builder).not.toContain('p.y += groundY');
  }, 60000);

  test('andando na ladeira nunca entra no chão', () => {
    const slope = Math.tan(20 * Math.PI / 180);
    const surf = { surfaceAt: (x: number, z: number) => z * slope };
    // Subindo (rumo +z): pés sempre na superfície ou acima.
    const up = newFlight(0, STAND_HEIGHT, 0, 0);
    let mode: 'landed' | 'falling' = 'landed';
    for (let i = 0; i < 240; i++) {
      mode = stepGround(up, mode, 0, 1, surf, 1 / 60);
      expect(mode).toBe('landed');
      expect(up.y - STAND_HEIGHT).toBeGreaterThanOrEqual(
        surf.surfaceAt(up.x, up.z) - 1e-9);
    }
    expect(up.z).toBeGreaterThan(8); // subiu de verdade
    // Descendo (rumo -z): sem flutuar acima da rampa.
    const down = newFlight(0, 40 * slope + STAND_HEIGHT, 40, Math.PI);
    mode = 'landed';
    for (let i = 0; i < 240; i++) {
      mode = stepGround(down, mode, 0, 1, surf, 1 / 60);
      const gap = down.y - STAND_HEIGHT - surf.surfaceAt(down.x, down.z);
      expect(gap).toBeGreaterThanOrEqual(-1e-9);
      expect(gap).toBeLessThan(0.09);
    }
  });
});
