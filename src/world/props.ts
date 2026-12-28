// Props sólidos do mundo miúdo: AABBs com base e topo, derivados dos
// mesmos dados que o chunkBuilder desenha (props do JSON + bancos
// derivados das células de praça). Lógica pura, testável sem Three.js.
// baseY permite copa de guarda-sol: anda por baixo, bate voando na
// altura da copa e pousa em cima. Copa de árvore/palmeira NÃO tem
// colisão (build 49, pedido do Luan): voa através das folhas; só o
// tronco continua sólido (e pousável no topo dele).
import { CONFIG } from '../config';
import type { ChunkData } from './cityTypes';

const CS = CONFIG.cellSize, CH = CONFIG.chunkCells; const N = () => CONFIG.cityCells;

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
  const solid = new Set(['arvore', 'palmeira', 'banco', 'poste', 'lixeira', 'barraca', 'guarda-sol']);
  const solidProps = data.props.filter(p => solid.has(p.kind));
  const cellAt = (x: number, z: number) => data.cells[z * CH + x];
  const road = (x: number, z: number) => 'VX'.includes(cellAt(x, z));
  const picked = (x: number, z: number) => {
    const gx = data.chunk[0] * CH + x, gz = data.chunk[1] * CH + z;
    const h = hash2(gx, gz, 7);
    if (h > 0.08) return false;
    // Mínimo local do hash: dois bancos derivados nunca ficam colados.
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= CH || nz >= CH) return false;
      if (hash2(gx + dx, gz + dz, 7) <= h) return false;
    }
    return true;
  };
  for (let z = 1; z < CH - 1; z++) for (let x = 1; x < CH - 1; x++) {
    if (cellAt(x, z) !== 'P') continue;
    // Canteiro central de avenida é estreito e já tem palmeiras.
    if ((road(x - 1, z) && road(x + 1, z)) ||
        (road(x, z - 1) && road(x, z + 1))) continue;
    if (!picked(x, z)) continue;
    // Não nasce em cima nem colado de prop do gerador (árvore etc.).
    const cx = x + 0.5, cz = z + 0.5;
    if (solidProps.some(p => Math.abs(p.x - cx) < 1.5 && Math.abs(p.z - cz) < 1.5)) continue;
    // Orientação: de frente pra calçada (S) vizinha, nunca pra uma
    // árvore/palmeira.
    const dirs: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const trees = solidProps.filter(p => p.kind === 'arvore' || p.kind === 'palmeira');
    const blocked = (fx: number, fz: number) => trees.some(t => {
      const dx = t.x - cx, dz = t.z - cz;
      const ahead = dx * fx + dz * fz;
      if (ahead <= 0 || ahead > 1.4) return false;
      return Math.abs(dx * -fz + dz * fx) < 0.45;
    });
    const towardS = [0, 1, 2, 3].filter(q =>
      cellAt(x + dirs[q][0], z + dirs[q][1]) === 'S');
    const q = towardS.find(d => !blocked(...dirs[d])) ??
      [0, 1, 2, 3].find(d => !blocked(...dirs[d]));
    if (q === undefined) continue;
    out.push({
      x: cx * CS,
      z: cz * CS,
      rotation: q * Math.PI / 2,
      colorIndex: Math.floor(hash2(data.chunk[0] * CH + x, data.chunk[1] * CH + z, 13) * 4),
    });
  }
  return out;
}

const box = (cx: number, cz: number, w: number, d: number,
  baseY: number, h: number, kind: string): SolidBox => ({
  minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2,
  baseY, h, surfaceY: h, kind,
});

// Rotação dos props gerados (build 14): palmeira e guarda-sol giram
// pelo seed (radianos). Builder e colisão leem daqui pra caixa casar
// com o visual (tronco curvo da palmeira pende pra -x local; haste e
// cadeira do guarda-sol ficam deslocadas do centro da copa).
export const propRotation = (seed: number) => seed;
export function rotatedOffset(seed: number, ox: number, oz: number): [number, number] {
  const c = Math.cos(seed), s = Math.sin(seed);
  return [ox * c + oz * s, -ox * s + oz * c];
}
// Direção mundial da inclinação da palmeira (local -x girado).
export function palmLeanDir(seed: number): [number, number] {
  return [-Math.cos(seed), Math.sin(seed)];
}

// ---------- kit de prédio GLB no mundo (build 32) ----------
// Layout compartilhado entre desenho (chunkBuilder) e colisão
// (collision): frente do kit (+z, varandas/loja) orientada por hash
// da célula, tiles ao longo da largura (sem distorcer janela/
// varanda), profundidade em escala única, andares empilhados de
// 3,2 m com escala Y suave pra fechar a altura h do JSON, topo
// (laje/parapeito/caixa-d'água) com a laje terminando em h.
export interface BuildingLayout {
  face: number;          // 0:+z 1:+x 2:-z 3:-x (frente do kit)
  ry: number;            // rotação Y do módulo
  fx: number; fz: number; // direção da frente no mundo
  width: number;         // largura ao longo da frente (m)
  depth: number;         // profundidade (m)
  nx: number;            // tiles ao longo da largura
  tileW: number;
  floors: number;
  terreoSy: number;      // escala Y do térreo (3,6 m nominal)
  andarSy: number;       // escala Y de cada andar (3,2 m nominal)
  sx: number;            // escala X do andar (tileW / 8,24: trim encosta no tile vizinho)
  terreoSx: number;      // escala X do térreo (tileW / 8,6)
  sz: number;            // escala Z do módulo (depth / 8,6)
  variant: number;       // coluna do atlas (0-5)
  balconyProtrude: number; // varanda além da footprint (m)
  awningProtrude: number;  // toldo da loja além da footprint (m)
}
export function buildingLayout(
  b: { x: number; z: number; w: number; d: number; h: number; palette: number },
): BuildingLayout {
  const face = Math.floor(hash2(b.x, b.z, 31) * 4);
  const ry = face * Math.PI / 2;
  const fx = Math.round(Math.sin(ry)), fz = Math.round(Math.cos(ry));
  const footW = b.w * CS - 2.4, footD = b.d * CS - 2.4;
  const width = face % 2 === 0 ? footW : footD;
  const depth = face % 2 === 0 ? footD : footW;
  const nx = Math.max(1, Math.round(width / 8.6));
  const tileW = width / nx;
  // Térreo 3,6 + andares + laje do topo terminando em h.
  const andarSpace = b.h - 0.2 - 3.6;
  let floors = 0, terreoSy = (b.h - 0.2) / 3.6, andarSy = 1;
  if (andarSpace > 2.2) {
    // Nº de andares que menos distorce a altura do andar.
    let best = Infinity;
    for (let f = 1; f <= Math.ceil(andarSpace / 2.2); f++) {
      const sy = andarSpace / (f * 3.2);
      const err = Math.abs(Math.log(sy));
      if (err < best) { best = err; floors = f; andarSy = sy; }
    }
    terreoSy = 1;
  }
  const sx = tileW / 8.24, terreoSx = tileW / 8.6, sz = depth / 8.6;
  return {
    face, ry, fx, fz, width, depth, nx, tileW, floors,
    terreoSy, andarSy, sx, terreoSx, sz,
    variant: ((b.palette % 6) + 6) % 6,
    // Geometria do kit: varanda até z=5,0 e toldo até z=5,33 do
    // centro do módulo; footprint termina em depth/2 = 4,3·sz.
    balconyProtrude: (5.0 - 4.3) * sz,
    awningProtrude: (5.33 - 4.3) * sz,
  };
}

// Build 60: topo do kit GLB no mundo (mesma conta do chunkBuilder).
export const ROOF_SLAB_TOP = 0.055;
export const ROOF_TOP_Y = -0.145; // base do nó topo em relação a b.h
export const ROOF_ACCESS_TOP = 1.725; // topo da casinha acima de b.h, no kit
export interface RoofTankPlacement { x: number; y: number; z: number; s: number; ry: number; }
// Caixa-d'água separada do topo e sempre redonda: o topo do kit é
// esticado em X/Z (sx, sz) pra fechar a footprint, o que deixava o
// cilindro oval em prédio largo. A caixa usa escala uniforme
// s = min(sx, sz) e fica no mesmo ponto do tile do topo.
export function roofTankPlacements(
  b: { x: number; z: number; w: number; d: number; h: number; palette: number },
  cx: number, cz: number,
): RoofTankPlacement[] {
  const lay = buildingLayout(b);
  const sx = lay.tileW / 8.34, sz = lay.depth / 8.34;
  const s = Math.min(sx, sz);
  const cos = Math.cos(lay.ry), sin = Math.sin(lay.ry);
  const out: RoofTankPlacement[] = [];
  for (let t = 0; t < lay.nx; t++) {
    const off = (t - (lay.nx - 1) / 2) * lay.tileW;
    const tx = cx + off * cos, tz = cz - off * sin;
    // A geometria da caixa fica em (-2,2, -1,6) local: a escala
    // uniforme anda (-2,2·s, -1,6·s); o offset devolve o ponto
    // escalado do tile (-2,2·sx, -1,6·sz).
    const dx = -2.2 * sx + 2.2 * s, dz = -1.6 * sz + 1.6 * s;
    out.push({
      x: tx + dx * cos + dz * sin, y: b.h + ROOF_TOP_Y,
      z: tz - dx * sin + dz * cos, s, ry: lay.ry,
    });
  }
  return out;
}
// Caixas de colisão da casinha de acesso ao teto (mesma posição e
// escala do nó topo), uma por tile. Igual ao telhado: sólida, barra
// quem anda na laje e dá pra pousar em cima vindo do voo.
export function roofAccessBoxes(
  b: { x: number; z: number; w: number; d: number; h: number; palette: number },
  cx: number, cz: number,
): SolidBox[] {
  const lay = buildingLayout(b);
  const sx = lay.tileW / 8.34, sz = lay.depth / 8.34;
  const cos = Math.cos(lay.ry), sin = Math.sin(lay.ry);
  const out: SolidBox[] = [];
  for (let t = 0; t < lay.nx; t++) {
    const off = (t - (lay.nx - 1) / 2) * lay.tileW;
    const tx = cx + off * cos, tz = cz - off * sin;
    const lx = 2.0 * sx, lz = -1.8 * sz;
    const wx = tx + lx * cos + lz * sin, wz = tz - lx * sin + lz * cos;
    // Telhado da casinha no kit: 2,85 × 2,45 locais, topo local 1,87.
    const hx = 1.425 * sx, hz = 1.225 * sz;
    const ex = Math.abs(hx * cos) + Math.abs(hz * sin);
    const ez = Math.abs(hx * sin) + Math.abs(hz * cos);
    out.push({
      minX: wx - ex, maxX: wx + ex, minZ: wz - ez, maxZ: wz + ez,
      baseY: b.h + ROOF_SLAB_TOP, h: b.h + ROOF_ACCESS_TOP,
      surfaceY: b.h + ROOF_ACCESS_TOP, kind: 'acesso-teto',
    });
  }
  return out;
}

// Caixas sólidas de um chunk, em coordenadas de mundo.
export function propBoxesForChunk(data: ChunkData): SolidBox[] {
  const ox = (data.chunk[0] * CH - N() / 2) * CS;
  const oz = (data.chunk[1] * CH - N() / 2) * CS;
  const out: SolidBox[] = [];
  for (const p of data.props) {
    const x = ox + p.x * CS, z = oz + p.z * CS;
    switch (p.kind) {
      case 'barraca': {
        // Modelo gerado 4,03x3,58 m, altura 3,40 m (banquinhos na
        // frente inclusos); caixa com margem pequena, rotação em
        // múltiplos de 90° troca os eixos.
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
      case 'guarda-sol': {
        // Modelo gerado: copa Ø~3,2 m (borda ~1,6 m, topo 3,11 m) em
        // dois degraus pra pouso não flutuar na borda, haste inclinada
        // e cadeira ao lado (offsets locais girados pelo seed).
        const [px, pz] = rotatedOffset(p.seed, 0.25, 0.14);
        const [cx, cz] = rotatedOffset(p.seed, 1.35, 0.74);
        out.push(box(x + px, z + pz, 0.45, 0.45, 0, 2.4, 'guarda-sol-haste'));
        out.push(box(x, z, 3.4, 3.4, 1.45, 2.15, 'guarda-sol'));
        out.push(box(x, z, 1.9, 1.9, 2.15, 3.11, 'guarda-sol-topo'));
        out.push(box(x + cx, z + cz, 1.3, 1.2, 0, 0.85, 'guarda-sol-cadeira'));
        break;
      }
      case 'arvore': {
        // Só o tronco (build 49): a copa é atravessável voando.
        out.push(box(x, z, 0.6, 0.6, 0, 3.8, 'arvore-tronco'));
        break;
      }
      case 'palmeira': {
        // Modelo gerado (build 24: proporção da referência): tronco
        // grosso curvo, copa Ø~5 m a 4,55 m, topo ~6,2 m. Duas caixas
        // de tronco seguem a curva; a copa não colide (build 49).
        const [lx, lz] = palmLeanDir(p.seed);
        out.push(box(x, z, 1.0, 1.0, 0, 2.0, 'palmeira-tronco'));
        out.push(box(x + lx * 0.5, z + lz * 0.5, 0.8, 0.8, 1.7, 4.5, 'palmeira-tronco'));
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
