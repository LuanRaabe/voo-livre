import { describe, expect, test } from 'bun:test';
import { generateCity, validateCity } from '../src/world/generator';
import { chunksInRadius } from '../src/world/chunkStreamer';
import { stepFlight, newFlight } from '../src/birds/flight';
import { speciesById } from '../src/birds/species';
import { Rng } from '../src/core/rng';
import { StreetNetwork } from '../src/world/street';

describe('gerador de cidade', () => {
  test('determinístico: mesma seed, mesmos arquivos', () => {
    const a = generateCity('orla', 'fortaleza-01');
    const b = generateCity('orla', 'fortaleza-01');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  test('seed diferente, cidade diferente', () => {
    const a = generateCity('centro', 'centro-01');
    const b = generateCity('centro', 'outra-99');
    expect(a.manifest.cells).not.toBe(b.manifest.cells);
  });
  test('144 chunks e cidade válida nos dois padrões', () => {
    for (const p of ['orla', 'centro']) {
      const { manifest, chunks } = generateCity(p, 'teste-01');
      expect(chunks.length).toBe(144);
      expect(validateCity(manifest, chunks)).toEqual([]);
    }
  });
  test('orla tem mar, areia e píer; centro não tem praia', () => {
    const orla = generateCity('orla', 'x').manifest.cells;
    expect(orla).toContain('M');
    expect(orla).toContain('A');
    expect(orla).toContain('I');
    const centro = generateCity('centro', 'x').manifest.cells;
    expect(centro).not.toContain('M');
    expect(centro).not.toContain('A');
    expect(centro).not.toContain('I');
  });
});
describe('ruas em níveis e costa orgânica (etapa 1)', () => {
  const blockWidths = (cells: string, N: number, z: number): Set<number> => {
    const out = new Set<number>();
    let lastEnd = -1, x = 0;
    while (x < N) {
      if ('VXP'.includes(cells[z * N + x])) {
        let x2 = x;
        while (x2 < N && 'VXP'.includes(cells[z * N + x2])) x2++;
        if (lastEnd >= 0) out.add(x - lastEnd);
        lastEnd = x2; x = x2;
      } else x++;
    }
    return out;
  };
  test('quarteirões têm larguras variadas (não é mais xadrez uniforme)', () => {
    for (const p of ['orla', 'centro']) {
      const { manifest } = generateCity(p, p === 'orla' ? 'fortaleza-01' : 'centro-01');
      const widths = new Set<number>();
      for (const z of [10, 150, 300])
        for (const w of blockWidths(manifest.cells, manifest.size, z)) widths.add(w);
      expect(widths.size).toBeGreaterThanOrEqual(3);
    }
  });
  test('costa da Orla ondula em enseadas (mar/areia, fora do píer)', () => {
    const { manifest } = generateCity('orla', 'fortaleza-01');
    const N = manifest.size, shores: number[] = [];
    for (let x = 0; x < N; x++) {
      if (x >= 188 && x <= 192) continue; // píer cruza a linha da costa
      let z = 0;
      while (z < N && manifest.cells[z * N + x] === 'M') z++;
      shores.push(z);
    }
    const min = Math.min(...shores), max = Math.max(...shores);
    expect(max - min).toBeGreaterThanOrEqual(8);
    expect(min).toBeGreaterThanOrEqual(42);
    expect(max).toBeLessThanOrEqual(54);
  });
});
describe('avenidas largas e em S, rotatórias e ruas em V (etapa 2)', () => {
  const streetsOf = (pattern: 'orla' | 'centro', seed: string) => {
    const { manifest } = generateCity(pattern, seed);
    const N = manifest.size, c = manifest.cells;
    const rows = Array.from({ length: N }, (_, z) => c.slice(z * N, (z + 1) * N));
    const cols = Array.from({ length: N }, (_, x) => Array.from({ length: N }, (_, z) => c[z * N + x]).join(''));
    return { manifest, N, c, rows, cols };
  };
  // moldura 12x12 de V com ilha (P e cantos S) dentro: a rotatória.
  const roundabouts = (c: string, N: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let z = 0; z <= N - 12; z++) for (let x = 0; x <= N - 12; x++) {
      let ring = true;
      for (let dz = 0; dz < 12 && ring; dz++) for (let dx = 0; dx < 12; dx++) {
        if ((dx < 2 || dx > 9 || dz < 2 || dz > 9) && c[(z + dz) * N + x + dx] !== 'V') { ring = false; break; }
      }
      if (ring && c[(z + 6) * N + x + 6] === 'P') out.push([x, z]);
    }
    return out;
  };
  const avenueStarts = (lines: string[]): number[][] => lines.map(line => {
    const arr: number[] = [];
    for (const pat of ['SVVPVVS', 'SVVVPVVVS']) {
      let i = line.indexOf(pat);
      while (i >= 0) { arr.push(i); i = line.indexOf(pat, i + 1); }
    }
    return arr.sort((a, b) => a - b);
  });
  // Quanto a posição da k-ésima avenida (em ordem) anda ao longo do eixo.
  const maxDrift = (starts: number[][]): number => {
    let drift = 0;
    const ranks = Math.max(...starts.map(s => s.length));
    for (let r = 0; r < ranks; r++) {
      const vals = starts.filter(s => s.length > r).map(s => s[r]);
      if (vals.length > 1) drift = Math.max(drift, Math.max(...vals) - Math.min(...vals));
    }
    return drift;
  };
  test('avenida larga: seção de 9 células SVVVPVVVS nas duas cidades', () => {
    for (const [p, seed] of [['orla', 'fortaleza-01'], ['centro', 'centro-01']] as const) {
      const { rows, cols } = streetsOf(p, seed);
      const wide = [...rows, ...cols].filter(l => l.includes('SVVVPVVVS')).length;
      expect(wide).toBeGreaterThan(0);
    }
  });
  test('avenida em S: a posição da seção desloca ao longo do eixo', () => {
    const c = streetsOf('centro', 'centro-01');
    const drift = Math.max(maxDrift(avenueStarts(c.rows)), maxDrift(avenueStarts(c.cols)));
    expect(drift).toBeGreaterThanOrEqual(3);
  });
  test('rotatórias: 1 ou 2 por seed, anel V 12x12 com ilha P e S', () => {
    for (const [p, seed] of [['orla', 'fortaleza-01'], ['centro', 'centro-01']] as const) {
      const { c, N } = streetsOf(p, seed);
      const rb = roundabouts(c, N);
      expect(rb.length).toBeGreaterThanOrEqual(1);
      expect(rb.length).toBeLessThanOrEqual(2);
      for (const [x, z] of rb) {
        let pCount = 0, sCount = 0;
        for (let dz = 2; dz < 10; dz++) for (let dx = 2; dx < 10; dx++) {
          const ch = c[(z + dz) * N + x + dx];
          if (ch === 'P') pCount++;
          if (ch === 'S') sCount++;
        }
        expect(pCount).toBeGreaterThan(10);
        expect(sCount).toBeGreaterThan(10);
      }
    }
  });
  test('ruas em V: células V em diagonal (fora dos eixos x/z)', () => {
    for (const [p, seed] of [['orla', 'fortaleza-01'], ['centro', 'centro-01']] as const) {
      const { c, N } = streetsOf(p, seed);
      const net = new StreetNetwork(c, p, false);
      let diag = 0;
      for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
        const info = net.infoAtCell(x, z);
        if (info && info.char === 'V' && !info.vertical && !info.horizontal) diag++;
      }
      expect(diag).toBeGreaterThanOrEqual(80);
    }
  });
  test('geometria suave: diagonais e rotatórias registradas no manifest', () => {
    for (const [p, seed] of [['orla', 'fortaleza-01'], ['centro', 'centro-01']] as const) {
      const { manifest } = generateCity(p, seed);
      const f = manifest.features!;
      expect(f).toBeTruthy();
      const { c, N } = streetsOf(p, seed);
      const net = new StreetNetwork(c, p, false);
      expect(f.roundabouts.length).toBe(roundabouts(c, N).length);
      expect(f.diagonals.length).toBeGreaterThanOrEqual(2);
      let diag = 0;
      for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
        const info = net.infoAtCell(x, z);
        if (!info || info.char !== 'V' || info.vertical || info.horizontal) continue;
        diag++;
        let best = Infinity;
        for (const [x0, z0, x1, z1] of f.diagonals) {
          const px = x + 0.5, pz = z + 0.5;
          const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
          best = Math.min(best, Math.hypot(px - x0 - dx * t, pz - z0 - dz * t));
        }
        expect(best).toBeLessThanOrEqual(1.16);
      }
      expect(diag).toBeGreaterThan(0);
    }
  });
  test('elementos novos são sorteados pela seed (mudam de uma seed para outra)', () => {
    for (const [p, a, b] of [['orla', 'fortaleza-01', 'fortaleza-02'], ['centro', 'centro-01', 'centro-02']] as const) {
      const A = streetsOf(p, a), B = streetsOf(p, b);
      const sig = (s: ReturnType<typeof streetsOf>) => {
        const net = new StreetNetwork(s.c, p, false);
        const diag: number[] = [];
        for (let z = 0; z < s.N; z++) for (let x = 0; x < s.N; x++) {
          const info = net.infoAtCell(x, z);
          if (info && info.char === 'V' && !info.vertical && !info.horizontal) diag.push(x * 1000 + z);
        }
        return JSON.stringify([roundabouts(s.c, s.N), diag.slice(0, 40)]);
      };
      expect(sig(A)).not.toBe(sig(B));
    }
  });
});
describe('streamer', () => {
  test('raio 2 = no máximo 25 chunks', () => {
    expect(chunksInRadius(6, 6, 2).length).toBe(25);
  });
});
describe('voo', () => {
  test('bater asa sobe mais que planar', () => {
    const sp = speciesById('pombo');
    const glide = newFlight(0, 50, 0, 0), flap = newFlight(0, 50, 0, 0);
    for (let i = 0; i < 120; i++) {
      stepFlight(glide, { turn: 0, pitch: 0, flap: false, dive: false }, sp, 1 / 60, 100);
      stepFlight(flap, { turn: 0, pitch: 0, flap: true, dive: false }, sp, 1 / 60, 100);
    }
    expect(flap.y).toBeGreaterThan(glide.y + 3);
  });
  test('gaivota plana melhor que corvo', () => {
    const run = (id: string) => {
      const sp = speciesById(id); const s = newFlight(0, 80, 0, 0); s.speed = sp.cruise;
      for (let i = 0; i < 300; i++) stepFlight(s, { turn: 0, pitch: 0, flap: false, dive: false }, sp, 1 / 60, 100);
      return s.y;
    };
    expect(run('gaivota')).toBeGreaterThan(run('corvo'));
  });
  test('virar muda o rumo', () => {
    const sp = speciesById('corvo'); const s = newFlight(0, 50, 0, 0);
    for (let i = 0; i < 60; i++) stepFlight(s, { turn: 1, pitch: 0, flap: true, dive: false }, sp, 1 / 60, 100);
    expect(Math.abs(s.heading)).toBeGreaterThan(0.4);
  });
});
describe('rng', () => {
  test('mesma seed, mesma sequência', () => {
    const a = new Rng('abc'), b = new Rng('abc');
    expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
  });
});
