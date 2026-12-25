import { describe, expect, test } from 'bun:test';
import { generateCity, validateCity } from '../src/world/generator';
import { chunksInRadius } from '../src/world/chunkStreamer';
import { stepFlight, newFlight } from '../src/birds/flight';
import { speciesById } from '../src/birds/species';
import { Rng } from '../src/core/rng';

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
