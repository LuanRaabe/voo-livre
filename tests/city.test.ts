import { describe, expect, test } from 'bun:test';
import { generateCity, validateCity } from '../src/world/generator';
import { chunksInRadius } from '../src/world/chunkStreamer';
import { stepFlight, newFlight } from '../src/birds/flight';
import { speciesById } from '../src/birds/species';
import { Rng } from '../src/core/rng';
import { benchPlacements } from '../src/world/props';

describe('gerador de cidade', () => {
  test('determinístico: mesma seed, mesmos arquivos', () => {
    const a = generateCity('orla', 'fortaleza-01');
    const b = generateCity('orla', 'fortaleza-01');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  test('seed diferente, cidade diferente', () => {
    const a = generateCity('orla', 'centro-01');
    const b = generateCity('orla', 'outra-99');
    expect(a.manifest.cells).not.toBe(b.manifest.cells);
  });
  test('144 chunks e cidade válida nas seeds da cidade única', () => {
    for (const seed of ['fortaleza-01', 'teste-01']) {
      const { manifest, chunks } = generateCity('orla', seed);
      expect(chunks.length).toBe(144);
      expect(validateCity(manifest, chunks)).toEqual([]);
    }
  });
  test('Modo Livre é ilha: cidade única tem mar, areia e píer', () => {
    // PR #46: a cidade virou ilha cercada de mar; padrão antigo
    // (centro) cai nela com a seed pedida.
    const orla = generateCity('orla', 'x').manifest;
    expect(orla.cells).toContain('M');
    expect(orla.cells).toContain('A');
    expect(orla.cells).toContain('I');
    const antiga = generateCity('centro', 'x').manifest;
    expect(antiga.pattern).toBe('orla');
    expect(antiga.cells).toBe(orla.cells);
  });
});
describe('avenidas largas e rotatórias quadradas', () => {
  const streetsOf = (pattern: 'orla', seed: string) => {
    const { manifest } = generateCity(pattern, seed);
    const N = manifest.size, c = manifest.cells;
    const rows = Array.from({ length: N }, (_, z) => c.slice(z * N, (z + 1) * N));
    const cols = Array.from({ length: N }, (_, x) => Array.from({ length: N }, (_, z) => c[z * N + x]).join(''));
    return { manifest, N, c, rows, cols };
  };
  // moldura 12x12 de V com ilha (P e cantos S) dentro: a rotatória quadrada.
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
  const wideAvenues = (lines: string[]): number[] => {
    const out: number[] = [];
    lines.forEach((line, i) => { if (line.includes('SVVVPVVVS')) out.push(i); });
    return out;
  };
  test('avenida larga: seção de 9 células SVVVPVVVS nas duas seeds', () => {
    for (const [p, seed] of [['orla', 'fortaleza-01'], ['orla', 'centro-01']] as const) {
      const { rows, cols } = streetsOf(p, seed);
      const wide = [...wideAvenues(rows), ...wideAvenues(cols)];
      expect(wide.length).toBeGreaterThan(0);
    }
  });
  test('rotatórias: 1 ou 2 por seed, anel V quadrado 12x12 com ilha P e S', () => {
    for (const [p, seed] of [['orla', 'fortaleza-01'], ['orla', 'centro-01']] as const) {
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
  test('avenidas largas e rotatórias são sorteadas pela seed', () => {
    for (const [p, a, b] of [['orla', 'fortaleza-01', 'fortaleza-02'], ['orla', 'centro-01', 'centro-02']] as const) {
      const A = streetsOf(p, a), B = streetsOf(p, b);
      const sig = (s: ReturnType<typeof streetsOf>) => JSON.stringify([
        roundabouts(s.c, s.N), wideAvenues(s.rows), wideAvenues(s.cols),
      ]);
      expect(sig(A)).not.toBe(sig(B));
    }
  });
});
describe('props sem sobreposição', () => {
  test('bancos, árvores e palmeiras não nascem um em cima do outro', () => {
    for (const [p, seed] of [['orla', 'fortaleza-01'], ['orla', 'centro-01']] as const) {
      const { chunks } = generateCity(p, seed);
      const pts: { x: number; z: number }[] = [];
      for (const ch of chunks) {
        const ox = ch.chunk[0] * 32, oz = ch.chunk[1] * 32;
        for (const pr of ch.props) {
          if (pr.kind !== 'arvore' && pr.kind !== 'banco' && pr.kind !== 'palmeira') continue;
          pts.push({ x: (ox + pr.x) * 4, z: (oz + pr.z) * 4 });
        }
        for (const b of benchPlacements(ch)) pts.push({ x: ox * 4 + b.x, z: oz * 4 + b.z });
      }
      let min = Infinity;
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z);
        if (d < min) min = d;
      }
      expect(min).toBeGreaterThan(2.5);
    }
  });
});
describe('streamer', () => {
  test('raio 2 = no máximo 25 chunks', () => {
    expect(chunksInRadius(6, 6, 2).length).toBe(25);
  });
});
describe('voo', () => {
  test('bater asa em nível acelera sem subir junto (build 48)', () => {
    const sp = speciesById('pombo');
    const glide = newFlight(0, 50, 0, 0), flap = newFlight(0, 50, 0, 0);
    glide.speed = flap.speed = sp.cruise;
    for (let i = 0; i < 120; i++) {
      stepFlight(glide, { turn: 0, pitch: 0, flap: false, dive: false }, sp, 1 / 60, 100);
      stepFlight(flap, { turn: 0, pitch: 0, flap: true, dive: false }, sp, 1 / 60, 100);
    }
    expect(flap.speed).toBeGreaterThan(glide.speed + 3); // empuxo pra frente
    expect(Math.abs(flap.y - 50)).toBeLessThan(1.5);     // não vira elevador
    expect(flap.y).toBeGreaterThan(glide.y);             // só segura a altitude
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
