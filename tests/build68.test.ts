// Build 68: comida por área do mapa — telhado com comida processada
// mais comum, barraca com comida mais densa e praia com mais fruta e
// comida leve.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { Rng } from '../src/core/rng';
import {
  PATTERNS, PROCESSED_FOODS, BEACH_FOOD_WEIGHTS,
  ROOF_FOOD_CHANCE, STALL_FOOD_CHANCE, BEACH_FOOD_CHANCE,
  beachFoodKind, roofFoodKind, generateCity, validateCity,
} from '../src/world/generator';

const src = (f: string) => readFileSync(f, 'utf8');
const isProcessed = (kind: string) => PROCESSED_FOODS.includes(kind);

interface CityStats {
  manifest: ReturnType<typeof generateCity>['manifest'];
  chunks: ReturnType<typeof generateCity>['chunks'];
  errors: string[];
  roof: { kind: string; total: number; processed: number };
  beach: { kind: string; total: number; fruta: number };
  stallDensity: { nextToStall: number; elsewhere: number };
}

const cache = new Map<string, CityStats>();
function cityStats(pattern: 'orla' | 'centro'): CityStats {
  const hit = cache.get(pattern);
  if (hit) return hit;
  const seed = PATTERNS[pattern].officialSeed;
  const { manifest, chunks } = generateCity(pattern, seed);
  const errors = validateCity(manifest, chunks);
  const N = manifest.size;
  const cellAt = (gx: number, gz: number) => manifest.cells[gz * N + gx];

  // Células com barraca de verdade (props gravados no chunk).
  const stall = new Set<string>();
  for (const ch of chunks) {
    const ox = ch.chunk[0] * 32, oz = ch.chunk[1] * 32;
    for (const p of ch.props)
      if (p.kind === 'barraca') stall.add(`${ox + Math.floor(p.x)},${oz + Math.floor(p.z)}`);
  }
  const nextToStallCell = (cx: number, cz: number) =>
    stall.has(`${cx - 1},${cz}`) || stall.has(`${cx + 1},${cz}`) ||
    stall.has(`${cx},${cz - 1}`) || stall.has(`${cx},${cz + 1}`);

  const foodCount = new Map<string, number>();
  let roofTotal = 0, roofProcessed = 0, beachTotal = 0, beachFruta = 0;
  const roofKinds: Record<string, number> = {};
  const beachKinds: Record<string, number> = {};
  for (const ch of chunks) {
    const ox = ch.chunk[0] * 32, oz = ch.chunk[1] * 32;
    for (const f of ch.food) {
      const cx = ox + Math.floor(f.x), cz = oz + Math.floor(f.z);
      const key = `${cx},${cz}`;
      foodCount.set(key, (foodCount.get(key) || 0) + 1);
      const cell = cellAt(cx, cz);
      if (cell === 'C') {
        roofTotal++;
        if (isProcessed(f.kind)) roofProcessed++;
        roofKinds[f.kind] = (roofKinds[f.kind] || 0) + 1;
      } else if (cell === 'A') {
        beachTotal++;
        if (f.kind === 'fruta') beachFruta++;
        beachKinds[f.kind] = (beachKinds[f.kind] || 0) + 1;
      }
    }
  }

  // Densidade de comida por célula andável (S/E): vizinha de barraca
  // contra o resto da calçada/área especial.
  let nextCells = 0, nextFood = 0, otherCells = 0, otherFood = 0;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const cell = cellAt(x, z);
    if (cell !== 'S' && cell !== 'E') continue;
    if (stall.has(`${x},${z}`)) continue;
    const count = foodCount.get(`${x},${z}`) || 0;
    if (nextToStallCell(x, z)) { nextCells++; nextFood += count; }
    else { otherCells++; otherFood += count; }
  }

  const stats: CityStats = {
    manifest, chunks, errors,
    roof: { kind: JSON.stringify(roofKinds), total: roofTotal, processed: roofProcessed },
    beach: { kind: JSON.stringify(beachKinds), total: beachTotal, fruta: beachFruta },
    stallDensity: {
      nextToStall: nextFood / nextCells,
      elsewhere: otherFood / otherCells,
    },
  };
  cache.set(pattern, stats);
  return stats;
}

describe('comida por área do mapa (build 68)', () => {
  test('no telhado a comida processada é mais comum', () => {
    const rng = new Rng('telhado-teste');
    const foods = ['pizza', 'fritas', 'pipoca', 'fruta'];
    let processed = 0;
    for (let i = 0; i < 2000; i++) {
      const kind = roofFoodKind(rng, foods);
      expect(foods).toContain(kind);
      if (isProcessed(kind)) processed++;
    }
    expect(processed).toBeGreaterThan(1400); // ~75%
    // Cardápio sem processado não quebra: cai no que existe.
    const lightOnly = new Rng('telhado-leve');
    expect(roofFoodKind(lightOnly, ['fruta', 'peixe'])).toBe('fruta');
  });

  test('na praia só sai comida leve, com fruta na frente', () => {
    expect(BEACH_FOOD_WEIGHTS.fruta).toBeGreaterThan(BEACH_FOOD_WEIGHTS.peixe);
    expect(BEACH_FOOD_WEIGHTS.peixe).toBeGreaterThan(BEACH_FOOD_WEIGHTS.resto);
    expect(BEACH_FOOD_WEIGHTS.fritas).toBeUndefined();
    const rng = new Rng('praia-teste');
    const counts: Record<string, number> = {};
    for (let i = 0; i < 3000; i++) {
      const kind = beachFoodKind(rng);
      counts[kind] = (counts[kind] || 0) + 1;
    }
    expect(Object.keys(counts).sort()).toEqual(['fruta', 'peixe', 'resto']);
    expect(counts.fruta).toBeGreaterThan(1700); // ~6/9
    expect(counts.fruta).toBeGreaterThan(counts.peixe + counts.resto);
  });

  test('as cidades oficiais continuam válidas com as três áreas', () => {
    for (const pattern of ['orla', 'centro'] as const) {
      const s = cityStats(pattern);
      expect(s.errors).toEqual([]);
      // Telhado: comida na laje, acima do prédio, processada em maioria.
      expect(s.roof.total).toBeGreaterThan(20); // ilha: menos prédio
      expect(s.roof.processed).toBeGreaterThan(s.roof.total / 2);
      // Barraca: muito mais comida por célula andável que o resto.
      expect(s.stallDensity.nextToStall).toBeGreaterThan(s.stallDensity.elsewhere * 10);
    }
  });

  test('na Orla a praia tem mais fruta e comida leve, sem fritura', () => {
    const s = cityStats('orla');
    expect(s.beach.total).toBeGreaterThan(50);
    expect(s.beach.fruta).toBeGreaterThan(s.beach.total / 2);
    const kinds = JSON.parse(s.beach.kind) as Record<string, number>;
    for (const kind of Object.keys(kinds)) {
      expect(['fruta', 'peixe', 'resto']).toContain(kind);
      expect(isProcessed(kind)).toBe(false);
    }
    // Centro também é ilha (PR #46): praia com comida leve.
    expect(cityStats('centro').beach.total).toBeGreaterThan(50);
  });

  test('constantes e integração do gerador estão no lugar', () => {
    expect(PROCESSED_FOODS).toEqual(['pizza', 'fritas', 'pipoca']);
    expect(ROOF_FOOD_CHANCE).toBeGreaterThan(0);
    expect(STALL_FOOD_CHANCE).toBeGreaterThan(0.12); // acima da calçada comum
    expect(BEACH_FOOD_CHANCE).toBeGreaterThan(0.004); // acima da praia antiga
    const gen = src('src/world/generator.ts');
    // RNGs próprios pras comidas novas: o rng principal não muda de
    // sequência e os props existentes não se deslocam.
    expect(gen).toContain("new Rng(patternId + ':' + seed + ':roof-food')");
    expect(gen).toContain("new Rng(patternId + ':' + seed + ':stall-food')");
    expect(gen).toContain("new Rng(patternId + ':' + seed + ':beach-food')");
    expect(gen).toContain('food(roofFoodKind(roofFoodRng, pat.foods), b.x + b.w / 2, b.z + b.d / 2, b.h + 0.4);');
    expect(gen).toContain('if (beachFoodRng.chance(BEACH_FOOD_CHANCE)) food(beachFoodKind(beachFoodRng), gx, gz);');
    expect(gen).toContain('if (!stallCells.has(idx(cx, cz)) && nextToStall(cx, cz) && stallFoodRng.chance(STALL_FOOD_CHANCE))');
    expect(gen).not.toContain('rng.chance(ROOF_FOOD_CHANCE)');
    expect(gen).not.toContain('rng.chance(STALL_FOOD_CHANCE)');
    expect(gen).not.toContain('rng.chance(BEACH_FOOD_CHANCE)');
    expect(gen).toContain('const roof = cell === \'C\' && f.y > 2');
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.44.3'");
    expect(version).toContain('BUILD_NUMBER = 94');
    expect(JSON.parse(src('package.json')).version).toBe('1.44.3');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.30.0] - 2026-12-28');
    expect(changelog).toContain('| 68 | minor | v1.30.0 | Comida por área do mapa (telhado, barraca, praia');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
    expect(changelog).toContain('[1.30.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.30.0');
  });
});
