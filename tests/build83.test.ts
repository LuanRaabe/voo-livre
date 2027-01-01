// Build 83: morros e ladeiras de verdade no Modo Livre —
// amplitude de 30-40 m, rua em ladeira com declive limitado,
// platô por lote (prédio não flutua nem enterra) e carro
// inclinando nos dois eixos. Mesma v1.38.0 da build 82 (PR
// aberta, escala aumentada a pedido do Luan).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { generateCity, validateCity } from '../src/world/generator';
import { levelToHeight } from '../src/world/terrain';
import { RELIEF_TYPES, planRelief, computeFreeHeights, risePerCell } from '../src/world/relief';
import { Collision } from '../src/world/collision';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (f: string) => readFileSync(f, 'utf8');
const orla = generateCity('orla', 'fortaleza-01');
const outra = generateCity('orla', 'centro-01'); // outra seed da cidade única

function stats(city: ReturnType<typeof generateCity>) {
  const { cells, heights } = city.manifest;
  let roadMax = 0, lotMax = 0, steepRoadPairs = 0, maxRoadSlope = 0;
  for (let z = 0; z < 384; z++) for (let x = 0; x < 384; x++) {
    const i = z * 384 + x;
    const h = levelToHeight(heights![i]);
    if (cells[i] === 'V') roadMax = Math.max(roadMax, h);
    if (cells[i] === 'C') lotMax = Math.max(lotMax, h);
    for (const j of [x + 1 < 384 ? i + 1 : -1, z + 1 < 384 ? i + 384 : -1]) {
      if (j < 0 || cells[i] !== 'V' || cells[j] !== 'V') continue;
      const d = Math.abs(heights![i] - heights![j]);
      maxRoadSlope = Math.max(maxRoadSlope, d);
      if (d >= 2) steepRoadPairs++; // >= 0,5 m por célula = ladeira
    }
  }
  return { roadMax, lotMax, steepRoadPairs, maxRoadSlope };
}

describe('morros e ladeiras (build 83)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(109);
    expect(VERSION).toBe('1.51.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('Build 83 — morros e ladeiras');
    expect(src('docs/RELEVO-LIVRE.md')).toContain('ângulos predefinidos');
  });

  test('tipos de morro com amplitude de verdade', () => {
    // Build 86: amplitude atenuada pela urbanização — morro
    // forte (~22 m) só na periferia, miolo em degraus baixos.
    expect(RELIEF_TYPES['colinas-suaves'].maxHeight).toBeGreaterThanOrEqual(22);
    expect(RELIEF_TYPES['encosta'].maxHeight).toBeGreaterThanOrEqual(18);
    expect(RELIEF_TYPES['vale'].maxHeight).toBeGreaterThanOrEqual(16);
    expect(RELIEF_TYPES['morro-parque'].maxHeight).toBeGreaterThanOrEqual(22);
    // Plano costeiro segue sendo o contraste baixo.
    expect(RELIEF_TYPES['plano-costeiro'].maxHeight).toBeLessThanOrEqual(8);
    // Rua em ladeira forte é 20°: 1,46 m por célula de 4 m.
    expect(risePerCell(20)).toBeCloseTo(1.456, 2);
  });

  test('cidades oficiais: morro de periferia e rua em ladeira', () => {
    for (const city of [orla, outra]) {
      expect(validateCity(city.manifest, city.chunks)).toEqual([]);
      expect(city.manifest.relief!.maxHeight).toBeGreaterThanOrEqual(22);
      const s = stats(city);
      // Bairro de periferia no topo: rua e lote acima de 20 m.
      expect(s.roadMax).toBeGreaterThan(20);
      expect(s.lotMax).toBeGreaterThan(20);
      // Ladeira nas transições entre bairros, sem penhasco.
      expect(s.steepRoadPairs).toBeGreaterThan(800);
      expect(s.maxRoadSlope).toBeLessThanOrEqual(7); // teto de 20° na rua
    }
  });

  test('platô por lote: footprint plano, prédio num Y só', () => {
    for (const city of [orla, outra]) {
      const { heights } = city.manifest;
      let lots = 0;
      for (const ch of city.chunks) for (const b of ch.buildings) {
        lots++;
        const gx = ch.chunk[0] * 32 + b.x, gz = ch.chunk[1] * 32 + b.z;
        const level = heights![gz * 384 + gx];
        for (let z = gz; z < gz + b.d; z++)
          for (let x = gx; x < gx + b.w; x++)
            expect(heights![z * 384 + x]).toBe(level);
      }
      // Ilha do Modo Livre (PR #46): terra é ~31% do mapa,
      // prédios caem de >1000 pra ~449 (Orla) / 263 (Centro).
      expect(lots).toBeGreaterThan(200);
    }
  });

  test('qualquer seed: declive limitado e teto de altura', () => {
    for (const city of [orla, outra]) {
      const pat = 'orla';
      const cells = city.manifest.cells.split('');
      const lots = city.chunks.flatMap(ch => ch.buildings.map(b => ({
        x: ch.chunk[0] * 32 + b.x, z: ch.chunk[1] * 32 + b.z, w: b.w, d: b.d,
      })));
      for (let i = 0; i < 4; i++) {
        const plan = planRelief(pat, 'seed-' + i);
        const { heights, maxHeight } =
          computeFreeHeights(cells, 384, pat, plan, lots);
        expect(maxHeight).toBeLessThanOrEqual(60);
        if (plan.type.id !== 'plano-costeiro')
          expect(maxHeight).toBeGreaterThan(15); // atenuado (build 86)
        let worst = 0;
        for (let z = 0; z < 384; z++) for (let x = 0; x < 384; x++) {
          const a = z * 384 + x;
          for (const b of [x + 1 < 384 ? a + 1 : -1, z + 1 < 384 ? a + 384 : -1]) {
            if (b < 0 || 'MA'.includes(cells[a]) || 'MA'.includes(cells[b]))
              continue;
            const cap = 'VX'.includes(cells[a]) && 'VX'.includes(cells[b]) ? 7
              : cells[a] === 'C' || cells[b] === 'C' ? 80 : 30;
            worst = Math.max(worst,
              Math.abs(heights[a] - heights[b]) - cap);
          }
        }
        expect(worst).toBeLessThanOrEqual(0);
      }
    }
  });

  test('pouso no topo do morro segue o terreno', () => {
    const collision = new Collision(outra.manifest);
    let bestI = 0;
    outra.manifest.heights!.forEach((l, i) => {
      if (l > outra.manifest.heights![bestI]) bestI = i;
    });
    const wx = (bestI % 384 - 192 + 0.5) * 4;
    const wz = (Math.floor(bestI / 384) - 192 + 0.5) * 4;
    expect(collision.terrainAt(wx, wz)).toBeGreaterThan(20);
    expect(collision.surfaceAt(wx, wz))
      .toBeGreaterThanOrEqual(collision.terrainAt(wx, wz));
  });

  test('carro inclina nos dois eixos e roda segue a ladeira', () => {
    const cars = src('src/gameplay/cars.ts');
    expect(cars).toContain('slopeF');
    expect(cars).toContain('slopeS');
    expect(cars).toContain('Math.atan(slopeS)');
    expect(cars).toContain('c.group.rotation.set(-Math.atan(slopeF), s.heading, Math.atan(slopeS) + c.turnRoll)');
    expect(cars).toContain('updateCarVisuals(c.group, c.spin, braking, blinker, t, nightFactor)');
    expect(src('src/gameplay/carModels.ts')).toContain('for (const w of u.wheels) w.rotation.x = spin;');
  });

  test('História no mesmo motor angular (build 84)', () => {
    const disk = JSON.parse(
      readFileSync('data/cities/historia/manifest.json', 'utf8'));
    expect(disk.relief).toBeUndefined();
  });
});
