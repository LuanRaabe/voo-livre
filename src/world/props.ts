// Props sólidos do mundo miúdo: AABBs com base e topo, derivados dos
// mesmos dados que o chunkBuilder desenha (props do JSON + bancos
// derivados das células de praça). Lógica pura, testável sem Three.js.
// baseY permite copa de árvore/guarda-sol: anda por baixo, bate
// voando na altura da copa e pousa em cima.
import { CONFIG } from '../config';
import type { ChunkData } from './cityTypes';

const CS = CONFIG.cellSize, CH = CONFIG.chunkCells, N = CONFIG.cityCells;

export interface SolidBox {
  minX: number; maxX: number; minZ: number; maxZ: number;
  baseY: number;   // altura onde o sólido começa (0 = desde o chão)
  h: number;       // topo físico (parede)
  surfaceY: number; // altura de pouso em cima
  kind: string;
}

// Hash determinístico por célula global: variação estável entre
// chunks (compartilhado com o chunkBuilder pros bancos).
export function hash2(x: number, z: number, salt = 0): number {
  let h = (x * 374761393 + z * 668265263 + salt * 974634211) >>> 0;
  h = (h ^ (h >> 13)) * 1274126177 >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export interface BenchPlacement { x: number; z: number; rotation: number; colorIndex: number; }
// Bancos extras nos parques: derivados das células P (esparsos, a
// célula agora tem 4 m). O builder desenha exatamente estas posições
// e a colisão usa as mesmas; bancos de calçada vêm como prop do JSON.
export function benchPlacements(data: ChunkData): BenchPlacement[] {
  const out: BenchPlacement[] = [];
  for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++) {
    if (data.cells[z * CH + x] !== 'P') continue;
    const gx = data.chunk[0] * CH + x, gz = data.chunk[1] * CH + z;
    if (hash2(gx, gz, 7) > 0.08) continue;
    out.push({
      x: (x + 0.5) * CS,
      z: (z + 0.5) * CS,
      rotation: Math.floor(hash2(gx, gz, 12) * 4) * Math.PI / 2,
      colorIndex: Math.floor(hash2(gx, gz, 13) * 4),
    });
  }
  return out;
}

const box = (cx: number, cz: number, w: number, d: number,
  baseY: number, h: number, kind: string): SolidBox => ({
  minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2,
  baseY, h, surfaceY: h, kind,
});

// Caixas sólidas de um chunk, em coordenadas de mundo.
export function propBoxesForChunk(data: ChunkData): SolidBox[] {
  const ox = (data.chunk[0] * CH - N / 2) * CS;
  const oz = (data.chunk[1] * CH - N / 2) * CS;
  const out: SolidBox[] = [];
  for (const p of data.props) {
    const x = ox + p.x * CS, z = oz + p.z * CS;
    switch (p.kind) {
      case 'barraca': {
        // Caixa 3,7x3,1 (h 2,7) + teto piramidal até ~3,5, cabendo
        // na célula de 4 m; rotação em múltiplos de 90° troca os eixos.
        const swapped = (p.seed % 4) % 2 === 1;
        out.push(box(x, z, swapped ? 3.7 : 4.3, swapped ? 4.3 : 3.7, 0, 3.5, 'barraca'));
        break;
      }
      case 'banco': {
        const swapped = (p.seed % 4) % 2 === 1;
        out.push(box(x, z, swapped ? 0.8 : 2.0, swapped ? 2.0 : 0.8, 0, 1.05, 'banco'));
        break;
      }
      case 'lixeira':
        out.push(box(x, z, 0.7, 0.7, 0, 0.9, 'lixeira'));
        break;
      case 'guarda-corpo': {
        // seed 1 = trecho ao longo de Z (borda leste/oeste do píer).
        const alongZ = p.seed % 2 === 1;
        out.push(box(x, z, alongZ ? 0.25 : 4.0, alongZ ? 4.0 : 0.25, 1.2, 2.3, 'guarda-corpo'));
        break;
      }
      case 'guarda-sol':
        out.push(box(x, z, 0.4, 0.4, 0, 2.5, 'guarda-sol-haste'));
        out.push(box(x, z, 4.6, 4.6, 2.05, 2.78, 'guarda-sol'));
        break;
      case 'arvore': {
        const s = 2.0 + (p.seed % 10) / 7; // mesmo s do builder
        out.push(box(x, z, 0.6, 0.6, 0, 3.8, 'arvore-tronco'));
        out.push(box(x, z, s * 1.9, s * 1.9, 3.3, 4.9 + s * 0.8, 'arvore-copa'));
        break;
      }
      case 'palmeira': {
        const lean = 0.1 + (p.seed % 7) * 0.02, dir = p.seed % 6.28;
        out.push(box(x, z, 0.55, 0.55, 0, 7.0, 'palmeira-tronco'));
        out.push(box(x + Math.cos(dir) * lean * 4.4, z + Math.sin(dir) * lean * 4.4,
          4.4, 4.4, 6.1, 7.7, 'palmeira-copa'));
        break;
      }
      case 'poste': {
        const onPier = data.cells[Math.floor(p.z) * CH + Math.floor(p.x)] === 'I';
        const base = onPier ? 1.2 : 0;
        out.push(box(x, z, 0.5, 0.5, base, base + 6.4, 'poste'));
        break;
      }
    }
  }
  for (const b of benchPlacements(data))
    out.push(box(ox + b.x, oz + b.z, 2.0, 2.0, 0, 1.05, 'banco'));
  return out;
}
