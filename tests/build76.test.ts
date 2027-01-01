// Build 74: o mapa da História vira ilha — Cidade Grande
// gordinha de costa irregular assimétrica (contorno v5 aprovado
// pelo Luan em 2026-12-28), praia e calçadão em volta, mar como
// fronteira, distritos (Parque do Ninho+Correio, residencial,
// comercial/feira, industrial do gato, orla/píer) e três ilhas
// adjacentes maiores (Descanso, Ninho final, Farol). Lugares
// reservados e a fatia jogável reposicionados; Livre intacto.
import { describe, expect, test } from 'bun:test';
import {
  generateCity, validateCity, historiaLandAt, historiaDistrictAt,
  HISTORIA_ISLAND_CENTERS,
} from '../src/world/generator';
import { STORY_POINTS } from '../src/gameplay/story';
import { CORREIO } from '../src/gameplay/storyAssets';

// Gera uma vez pra suíte (mapa grande).
const historia = generateCity('historia', 'historia-01');
const N = historia.manifest.size;
const cellAt = (x: number, z: number) => historia.manifest.cells[z * N + x];
const worldToCell = (w: number) => Math.floor(w / 4 + N / 2);

describe('ilha da História (build 74)', () => {
  test('contorno: mar nos cantos/bordas, terra é minoria gordinha', () => {
    for (const [x, z] of [[0, 0], [N - 1, 0], [0, N - 1], [N - 1, N - 1],
      [1152, 10], [10, 1152], [2290, 1152], [1152, 2290]] as const)
      expect(cellAt(x, z)).toBe('M');
    let land = 0;
    for (const c of historia.manifest.cells) if (c !== 'M') land++;
    const frac = land / (N * N);
    // Ilha + adjacentes ocupam bem menos que o quadrado antigo,
    // mas continuam cidade grande (não é ilhotinha).
    expect(frac).toBeGreaterThan(0.3);
    expect(frac).toBeLessThan(0.55);
    // Máscara autoral determinística bate com o grid gerado.
    expect(historiaLandAt(880, 1150)).toBe(true);
    expect(historiaLandAt(100, 100)).toBe(false);
  });

  test('praia em volta: terra encostada no mar é areia, pista nunca encosta', () => {
    let beach = 0;
    for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
      const c = cellAt(x, z);
      if (c === 'A') beach++;
      const nearSea = cellAt(x - 1, z) === 'M' || cellAt(x + 1, z) === 'M' ||
        cellAt(x, z - 1) === 'M' || cellAt(x, z + 1) === 'M';
      if (nearSea && c !== 'M') expect('AI').toContain(c); // areia ou deck do píer
      if (c === 'V') {
        const nearSand = cellAt(x - 1, z) === 'A' || cellAt(x + 1, z) === 'A' ||
          cellAt(x, z - 1) === 'A' || cellAt(x, z + 1) === 'A';
        expect(nearSand).toBe(false);
      }
    }
    expect(beach).toBeGreaterThan(30000); // costa longa de verdade
  });

  test('três ilhas adjacentes maiores, separadas pelo mar', () => {
    expect(HISTORIA_ISLAND_CENTERS).toHaveLength(3);
    for (const [cx, cz] of HISTORIA_ISLAND_CENTERS) {
      expect(historiaLandAt(cx, cz)).toBe(true);
      expect(historiaDistrictAt(cx, cz)).toBe('ilha');
      expect('SP').toContain(cellAt(cx, cz)); // caminho/verde, sem rua
    }
    // Entre a ilha principal e a Ilha do Ninho só tem mar.
    expect(cellAt(1700, 1500)).toBe("M");
    expect(cellAt(2020, 1247)).toBe("M"); // entre Descanso e Ninho
    const names = historia.manifest.pois.map(p => p.name);
    expect(names).toContain('Ninho final (reservado)');
    expect(names).toContain('Farol'); // build 75: farol construído
    expect(names).toContain('Ilha do Descanso (reservado)');
  });

  test('distritos nos lugares da proposta v5', () => {
    expect(historiaDistrictAt(560, 1650)).toBe('parque');
    expect(historiaDistrictAt(500, 700)).toBe('residencial');
    expect(historiaDistrictAt(1250, 1250)).toBe('comercial');
    expect(historiaDistrictAt(1400, 500)).toBe('industrial');
    expect(historiaDistrictAt(1300, 1850)).toBe('orla');
    // O gato mora no industrial da ilha principal, não numa ilha.
    const gato = historia.manifest.pois.find(p => p.name.includes('gato'))!;
    expect(historiaDistrictAt(worldToCell(gato.x), worldToCell(gato.z)))
      .toBe('industrial');
    // Parque e ilhas não têm pista nem prédio.
    for (let z = 0; z < N; z += 7) for (let x = 0; x < N; x += 7) {
      const d = historiaDistrictAt(x, z);
      if (d === 'parque' || d === 'ilha') expect(cellAt(x, z)).not.toBe('V');
    }
    for (const chunk of historia.chunks)
      for (const b of chunk.buildings) {
        const gx = chunk.chunk[0] * 32 + b.x + b.w / 2;
        const gz = chunk.chunk[1] * 32 + b.z + b.d / 2;
        expect(['parque', 'ilha']).not.toContain(
          historiaDistrictAt(Math.floor(gx), Math.floor(gz)));
      }
  });

  test('fatia jogável reposicionada em célula andável do distrito certo', () => {
    const at = (p: { x: number; z: number }) =>
      cellAt(worldToCell(p.x), worldToCell(p.z));
    expect(at(STORY_POINTS.ninho)).toBe('P');
    expect(historiaDistrictAt(worldToCell(STORY_POINTS.ninho.x),
      worldToCell(STORY_POINTS.ninho.z))).toBe('parque');
    expect(at(CORREIO)).toBe('P');
    expect(at(STORY_POINTS.donaCida)).toBe('S');
    expect(historiaDistrictAt(worldToCell(STORY_POINTS.donaCida.x),
      worldToCell(STORY_POINTS.donaCida.z))).toBe('residencial');
    expect(at(STORY_POINTS.neto)).toBe('S');
    // Rota curta de primeira missão: nenhum voo passa de 1,2 km.
    const dist = (a: { x: number; z: number }, b: { x: number; z: number }) =>
      Math.hypot(a.x - b.x, a.z - b.z);
    expect(dist(STORY_POINTS.ninho, STORY_POINTS.correio)).toBeLessThan(700);
    expect(dist(STORY_POINTS.correio, STORY_POINTS.donaCida)).toBeLessThan(1200);
    expect(dist(STORY_POINTS.donaCida, STORY_POINTS.neto)).toBeLessThan(1200);
    // Spawn do manifest é o ninho (pré-leitura ao redor dele).
    expect(historia.manifest.spawn.x).toBe(STORY_POINTS.ninho.x);
    expect(historia.manifest.spawn.z).toBe(STORY_POINTS.ninho.z);
  });

  test('cidade válida no schema v2 e píer na orla sul', () => {
    expect(validateCity(historia.manifest, historia.chunks)).toEqual([]);
    const pier = historia.manifest.pois.find(p => p.kind === 'pier')!;
    expect(pier.z).toBeGreaterThan(2500); // sul da ilha, sobre o mar
    expect(cellAt(worldToCell(pier.x), worldToCell(pier.z))).toBe('I');
  }, 30000);

  test('Modo Livre intacto: Orla continua com mar reto ao norte', () => {
    const orla = generateCity('orla', 'fortaleza-01');
    const n = orla.manifest.size;
    expect(orla.manifest.cells.slice(0, n)).toBe('M'.repeat(n));
    expect(validateCity(orla.manifest, orla.chunks)).toEqual([]);
  }, 30000);
});
