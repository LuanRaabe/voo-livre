// Rede urbana sobre a grid explícita schema v2 (build 7): célula de
// 4 m com tipo próprio — C construção, V pista, S calçada, X faixa de
// pedestre, P parque/canteiro, A areia, I píer, M mar, E especial.
// Nada de geometria de rua derivada por fora: desenho, carros,
// pedestres, props e validador leem os tipos da grid daqui.
//
// Seções: rua comum S V V S (calçada 4 m, pista 8 m em duas faixas,
// calçada 4 m); avenida S V V P V V S (canteiro central de 4 m) e
// avenida larga S V V V P V V V S (3 faixas por sentido).
import { CONFIG } from '../config';
import type { CityManifest } from './cityTypes';

const CS = CONFIG.cellSize;
const N = () => CONFIG.cityCells;

export const STREET = {
  sidewalkWidth: 4,
  asphaltWidth: 8,
  medianWidth: 4,
  laneWidth: 4,
  curbWidth: 0.35,
  gutterWidth: 0.55,
  pierDeckHeight: 1.2,
} as const;

export type SurfaceKind =
  | 'asphalt' | 'crosswalk' | 'sidewalk' | 'promenade' | 'median'
  | 'park' | 'plaza' | 'sand' | 'pier' | 'water' | 'lot' | 'outside';

export interface Rect { minX: number; maxX: number; minZ: number; maxZ: number; }
export interface Point { x: number; z: number; }
export type Axis = 'x' | 'z';

export interface Crosswalk {
  id: number;
  kind: 'intersection' | 'midblock';
  roadAxis: Axis;            // eixo do tráfego que a zebra atravessa
  legSide: 'north' | 'south' | 'west' | 'east' | 'midblock';
  rect: Rect;                // células X inteiras (asfalto + refúgio)
  segments: Rect[];          // trechos onde vão as listras
  median: Rect | null;       // refúgio no canteiro (sem listras)
  endpoints: [Point, Point]; // calçada dos dois lados
  stopLines: { rect: Rect; dir: 1 | -1 }[];
  center: Point;
  cells: { x: number; z: number }[];
}

export interface CellInfo {
  x: number; z: number; char: string;
  colLen: number; rowLen: number; // corrida de V/X no eixo
  vertical: boolean;         // pista que atravessa no eixo Z
  horizontal: boolean;       // pista que atravessa no eixo X
  intersection: boolean;
  clusterId: number;
  crosswalkId: number;
}

export interface IntersectionCluster {
  id: number;
  minX: number; maxX: number; minZ: number; maxZ: number; // células V
  legs: Record<'north' | 'south' | 'west' | 'east', { x: number; z: number }[]>;
}

export interface PedNode {
  id: number; x: number; z: number;
  kind: 'sidewalk' | 'promenade' | 'crosswalk' | 'free' | 'pier';
  cellX: number; cellZ: number; char: string;
}
export interface PedEdge {
  a: number; b: number;
  kind: 'sidewalk' | 'corner' | 'crossing' | 'free' | 'access';
  crosswalkId: number;
}

export const cellLeft = (cx: number) => (cx - N() / 2) * CS;
export const cellTop = (cz: number) => (cz - N() / 2) * CS;
export const cellCenterX = (cx: number) => cellLeft(cx) + CS / 2;
export const cellCenterZ = (cz: number) => cellTop(cz) + CS / 2;
export const worldToCell = (w: number) => Math.floor(w / CS + N() / 2);

// Faixa central tracejada contínua entre chunks: padrão só da
// coordenada global ao longo da rua (traço 3 m, vão 3 m).
export function centerlineDashAt(coord: number): boolean {
  const m = ((coord % 6) + 6) % 6;
  return m < 3;
}

const rectContains = (r: Rect, x: number, z: number, pad = 0) =>
  x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad;

export class StreetNetwork {
  readonly cells: string;
  readonly pattern: string;
  // Build 59: info por célula em arrays tipados, não em objetos.
  // Na Cidade Grande são 1.327.104 células: um CellInfo por célula
  // custava ~1,3M objetos e segundos de loading no celular.
  // infoAtCell() materializa o objeto só pra quem pede.
  private colLenArr = new Int16Array(0);
  private rowLenArr = new Int16Array(0);
  private intersectionArr = new Uint8Array(0);
  private clusterIdArr = new Int32Array(0);
  private crosswalkIdArr = new Int32Array(0);
  readonly clusters: IntersectionCluster[] = [];
  readonly crosswalks: Crosswalk[] = [];
  readonly pedNodes: PedNode[] = [];
  readonly pedEdges: PedEdge[] = [];
  readonly pedAdj: { edge: number; to: number }[][] = [];
  private pedBuckets = new Map<string, number[]>();

  constructor(cells: string, pattern = '', buildPedGraph = true) {
    this.cells = cells;
    this.pattern = pattern;
    this.buildInfos();
    this.buildClusters();
    this.buildCrosswalks();
    if (buildPedGraph) this.buildPedGraph();
  }

  charAtCell(cx: number, cz: number): string {
    if (cx < 0 || cz < 0 || cx >= N() || cz >= N()) return '';
    return this.cells[cz * N() + cx];
  }
  infoAtCell(cx: number, cz: number): CellInfo | null {
    if (cx < 0 || cz < 0 || cx >= N() || cz >= N()) return null;
    const i = cz * N() + cx;
    const char = this.cells[i];
    const colLen = this.colLenArr[i], rowLen = this.rowLenArr[i];
    const road = char === 'V' || char === 'X';
    return {
      x: cx, z: cz, char, colLen, rowLen,
      vertical: road && colLen >= 6,
      horizontal: road && rowLen >= 6,
      intersection: this.intersectionArr[i] === 1,
      clusterId: this.clusterIdArr[i],
      crosswalkId: this.crosswalkIdArr[i],
    };
  }
  cellAtWorld(x: number, z: number): string {
    const cx = worldToCell(x), cz = worldToCell(z);
    if (cx < 0 || cz < 0 || cx >= N() || cz >= N())
      return (this.pattern === 'orla' || this.pattern === 'historia') && z < 0 ? 'M' : 'P';
    return this.cells[cz * N() + cx];
  }

  private buildInfos() {
    const isRoad = (cx: number, cz: number) => {
      const c = this.charAtCell(cx, cz);
      return c === 'V' || c === 'X';
    };
    // Corridas de V/X por linha/coluna, calculadas uma vez.
    const colRun = new Int16Array(N() * N()), rowRun = new Int16Array(N() * N());
    for (let cz = 0; cz < N(); cz++) {
      let run = 0;
      for (let cx = 0; cx < N(); cx++) {
        run = isRoad(cx, cz) ? run + 1 : 0;
        rowRun[cz * N() + cx] = run;
      }
      run = 0;
      for (let cx = N() - 1; cx >= 0; cx--) {
        if (isRoad(cx, cz)) rowRun[cz * N() + cx] += run; else run = 0;
        if (isRoad(cx, cz)) run++;
      }
    }
    for (let cx = 0; cx < N(); cx++) {
      let run = 0;
      for (let cz = 0; cz < N(); cz++) {
        run = isRoad(cx, cz) ? run + 1 : 0;
        colRun[cz * N() + cx] = run;
      }
      run = 0;
      for (let cz = N() - 1; cz >= 0; cz--) {
        if (isRoad(cx, cz)) colRun[cz * N() + cx] += run; else run = 0;
        if (isRoad(cx, cz)) run++;
      }
    }
    this.colLenArr = colRun;
    this.rowLenArr = rowRun;
    this.intersectionArr = new Uint8Array(N() * N());
    this.clusterIdArr = new Int32Array(N() * N()).fill(-1);
    this.crosswalkIdArr = new Int32Array(N() * N()).fill(-1);
    for (let cz = 0; cz < N(); cz++) for (let cx = 0; cx < N(); cx++) {
      const i = cz * N() + cx;
      if (this.cells[i] === 'V' && colRun[i] >= 6 && rowRun[i] >= 6)
        this.intersectionArr[i] = 1;
    }
    // Célula de pista entre duas células de cruzamento (o canteiro central
    // no meio do encontro de uma avenida com uma rua) também é miolo de
    // cruzamento: a corrida curta do canteiro não a classificava como
    // interseção e a linha central da rua era desenhada dentro do encontro.
    const inter = (cx: number, cz: number) =>
      cx >= 0 && cz >= 0 && cx < N() && cz < N() && this.intersectionArr[cz * N() + cx] === 1;
    for (let pass = 0; pass < 3; pass++) {
      for (let cz = 0; cz < N(); cz++) for (let cx = 0; cx < N(); cx++) {
        const i = cz * N() + cx;
        if (this.cells[i] !== 'V' || this.intersectionArr[i]) continue;
        if ((inter(cx, cz - 1) && inter(cx, cz + 1)) ||
            (inter(cx - 1, cz) && inter(cx + 1, cz)))
          this.intersectionArr[i] = 1;
      }
    }
  }

  private buildClusters() {
    const seen = new Set<number>();
    for (let cz = 0; cz < N(); cz++) for (let cx = 0; cx < N(); cx++) {
      if (!this.intersectionArr[cz * N() + cx] || seen.has(cz * N() + cx)) continue;
      const queue = [{ x: cx, z: cz }]; seen.add(cz * N() + cx);
      const members: { x: number; z: number }[] = [];
      while (queue.length) {
        const c = queue.pop()!;
        members.push(c);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = c.x + dx, nz = c.z + dz;
          if (nx < 0 || nz < 0 || nx >= N() || nz >= N()) continue;
          if (this.intersectionArr[nz * N() + nx] && !seen.has(nz * N() + nx)) {
            seen.add(nz * N() + nx); queue.push({ x: nx, z: nz });
          }
        }
      }
      const id = this.clusters.length;
      const minX = Math.min(...members.map(m => m.x)), maxX = Math.max(...members.map(m => m.x));
      const minZ = Math.min(...members.map(m => m.z)), maxZ = Math.max(...members.map(m => m.z));
      for (const m of members) this.clusterIdArr[m.z * N() + m.x] = id;
      // Perna: células V logo depois da fileira X da boca (ou coladas
      // no cruzamento quando não há zebra naquela boca).
      const leg = (cells: { x: number; z: number }[], axis: Axis) =>
        cells.filter(c => {
          const i = this.infoAtCell(c.x, c.z);
          return !!i && i.char === 'V' && (axis === 'z' ? i.vertical : i.horizontal);
        });
      const range = (a: number, b: number) => {
        const out: number[] = [];
        for (let i = a; i <= b; i++) out.push(i);
        return out;
      };
      const northZ = this.charAtCell(minX, minZ - 1) === 'X' ? minZ - 2 : minZ - 1;
      const southZ = this.charAtCell(minX, maxZ + 1) === 'X' ? maxZ + 2 : maxZ + 1;
      const westX = this.charAtCell(minX - 1, minZ) === 'X' ? minX - 2 : minX - 1;
      const eastX = this.charAtCell(maxX + 1, minZ) === 'X' ? maxX + 2 : maxX + 1;
      this.clusters.push({
        id, minX, maxX, minZ, maxZ,
        legs: {
          north: leg(range(minX, maxX).map(x => ({ x, z: northZ })), 'z'),
          south: leg(range(minX, maxX).map(x => ({ x, z: southZ })), 'z'),
          west: leg(range(minZ, maxZ).map(z => ({ x: westX, z })), 'x'),
          east: leg(range(minZ, maxZ).map(z => ({ x: eastX, z })), 'x'),
        },
      });
    }
  }

  private buildCrosswalks() {
    const seen = new Set<number>();
    for (let cz = 0; cz < N(); cz++) for (let cx = 0; cx < N(); cx++) {
      if (this.cells[cz * N() + cx] !== 'X' || seen.has(cz * N() + cx)) continue;
      const queue = [{ x: cx, z: cz }]; seen.add(cz * N() + cx);
      const members: { x: number; z: number }[] = [];
      while (queue.length) {
        const c = queue.pop()!;
        members.push(c);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = c.x + dx, nz = c.z + dz;
          if (nx < 0 || nz < 0 || nx >= N() || nz >= N()) continue;
          if (this.cells[nz * N() + nx] === 'X' && !seen.has(nz * N() + nx)) {
            seen.add(nz * N() + nx); queue.push({ x: nx, z: nz });
          }
        }
      }
      const minCx = Math.min(...members.map(m => m.x)), maxCx = Math.max(...members.map(m => m.x));
      const minCz = Math.min(...members.map(m => m.z)), maxCz = Math.max(...members.map(m => m.z));
      const rect: Rect = {
        minX: cellLeft(minCx), maxX: cellLeft(maxCx) + CS,
        minZ: cellTop(minCz), maxZ: cellTop(maxCz) + CS,
      };
      // Componente mais largo que fundo atravessa rua vertical.
      const roadAxis: Axis = (maxCx - minCx) >= (maxCz - minCz) ? 'z' : 'x';
      const id = this.crosswalks.length;
      for (const m of members) this.crosswalkIdArr[m.z * N() + m.x] = id;
      // Refúgio: célula X sobre o canteiro (vizinhos no eixo do
      // tráfego são P), sem listras.
      // Basta um vizinho P no eixo da via: na boca do cruzamento o
      // canteiro termina no asfalto de um dos lados, mas a célula X
      // continua sendo o refúgio (sem listra e sem linha de retenção).
      const refuge = members.filter(m => roadAxis === 'z'
        ? this.charAtCell(m.x, m.z - 1) === 'P' || this.charAtCell(m.x, m.z + 1) === 'P'
        : this.charAtCell(m.x - 1, m.z) === 'P' || this.charAtCell(m.x + 1, m.z) === 'P');
      const refugeSet = new Set(refuge.map(m => m.z * N() + m.x));
      const segments: Rect[] = [];
      const stripeCells = members.filter(m => !refugeSet.has(m.z * N() + m.x))
        .sort((a, b) => roadAxis === 'z' ? a.x - b.x : a.z - b.z);
      for (const m of stripeCells) {
        const cellRect: Rect = {
          minX: cellLeft(m.x), maxX: cellLeft(m.x) + CS,
          minZ: cellTop(m.z), maxZ: cellTop(m.z) + CS,
        };
        const last = segments[segments.length - 1];
        if (last && roadAxis === 'z' && Math.abs(last.maxX - cellRect.minX) < 0.01 &&
            last.minZ === cellRect.minZ) last.maxX = cellRect.maxX;
        else if (last && roadAxis === 'x' && Math.abs(last.maxZ - cellRect.minZ) < 0.01 &&
            last.minX === cellRect.minX) last.maxZ = cellRect.maxZ;
        else segments.push(cellRect);
      }
      const median: Rect | null = refuge.length ? {
        minX: cellLeft(Math.min(...refuge.map(m => m.x))),
        maxX: cellLeft(Math.max(...refuge.map(m => m.x))) + CS,
        minZ: cellTop(Math.min(...refuge.map(m => m.z))),
        maxZ: cellTop(Math.max(...refuge.map(m => m.z))) + CS,
      } : null;
      const center = { x: (rect.minX + rect.maxX) / 2, z: (rect.minZ + rect.maxZ) / 2 };
      const endpoints: [Point, Point] = roadAxis === 'z'
        ? [{ x: rect.minX - CS / 2, z: center.z }, { x: rect.maxX + CS / 2, z: center.z }]
        : [{ x: center.x, z: rect.minZ - CS / 2 }, { x: center.x, z: rect.maxZ + CS / 2 }];
      // Boca de cruzamento ou meio de quarteirão: zebra encostada em
      // cluster de cruzamento é boca; senão, meio de quarteirão.
      let legSide: Crosswalk['legSide'] = 'midblock';
      for (const m of members) {
        for (const [dx, dz, side] of [[0, 1, 'north'], [0, -1, 'south'], [1, 0, 'west'], [-1, 0, 'east']] as const) {
          const nb = this.infoAtCell(m.x + dx, m.z + dz);
          if (nb && nb.intersection) legSide = side;
        }
      }
      this.crosswalks.push({
        id, kind: legSide === 'midblock' ? 'midblock' : 'intersection',
        roadAxis, legSide, rect, segments, median, endpoints,
        stopLines: this.stopLinesFor(rect, segments, roadAxis, legSide),
        center, cells: members.map(m => ({ x: m.x, z: m.z })),
      });
    }
  }

  private stopLinesFor(rect: Rect, segments: Rect[], axis: Axis,
    legSide: Crosswalk['legSide']): { rect: Rect; dir: 1 | -1 }[] {
    const out: { rect: Rect; dir: 1 | -1 }[] = [];
    if (!segments.length) return out;
    const g = 1.1, t = 0.55;
    const before = { dir: 1 as const, rect: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } };
    const after = { dir: -1 as const, rect: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } };
    if (axis === 'z') {
      const west = segments[0], east = segments[segments.length - 1];
      const westHalf = segments.length === 1
        ? { minX: west.minX, maxX: (west.minX + west.maxX) / 2 } : { minX: west.minX, maxX: west.maxX };
      const eastHalf = segments.length === 1
        ? { minX: (east.minX + east.maxX) / 2, maxX: east.maxX } : { minX: east.minX, maxX: east.maxX };
      before.rect = { ...westHalf, minZ: rect.minZ - g - t, maxZ: rect.minZ - g };
      after.rect = { ...eastHalf, minZ: rect.maxZ + g, maxZ: rect.maxZ + g + t };
    } else {
      const north = segments[0], south = segments[segments.length - 1];
      const southHalf = segments.length === 1
        ? { minZ: (south.minZ + south.maxZ) / 2, maxZ: south.maxZ } : { minZ: south.minZ, maxZ: south.maxZ };
      const northHalf = segments.length === 1
        ? { minZ: north.minZ, maxZ: (north.minZ + north.maxZ) / 2 } : { minZ: north.minZ, maxZ: north.maxZ };
      before.rect = { ...southHalf, minX: rect.minX - g - t, maxX: rect.minX - g };
      after.rect = { ...northHalf, minX: rect.maxX + g, maxX: rect.maxX + g + t };
    }
    // Zebra de boca de cruzamento: a linha de retenção fica só do lado
    // de fora do cruzamento. A do lado de dentro (voltada para o miolo
    // do cruzamento) não existe na vida real e riscava o asfalto dele.
    if (legSide === 'midblock') { out.push(before, after); return out; }
    const clusterOnMax = axis === 'z' ? legSide === 'north' : legSide === 'west';
    out.push(clusterOnMax ? before : after);
    return out;
  }

  crosswalkAt(x: number, z: number, pad = 0): Crosswalk | null {
    const info = this.infoAtCell(worldToCell(x), worldToCell(z));
    if (info && info.crosswalkId >= 0) return this.crosswalks[info.crosswalkId];
    if (pad > 0) {
      for (const cw of this.crosswalks)
        if (rectContains(cw.rect, x, z, pad)) return cw;
    }
    return null;
  }

  // Grupo da via no eixo perpendicular: células V/X da mesma via mais
  // o canteiro P entre as pistas. Rua simples = 2 células, avenida =
  // 5 (V V P V V), avenida larga = 9 (V V V P V V V).
  roadGroupSpan(cx: number, cz: number, axis: Axis): number[] {
    const at = (i: number) => axis === 'z' ? this.infoAtCell(i, cz) : this.infoAtCell(cx, i);
    const isLane = (i: number) => {
      const info = at(i);
      if (!info) return false;
      // Faixa de pedestre só conta como pista quando é da travessia que
      // corta a via no eixo pedido: na avenida larga as colunas X nas
      // calçadas têm corrida >= 6 e não podem virar "faixa" da rua.
      if (info.char === 'X')
        return info.crosswalkId >= 0 && this.crosswalks[info.crosswalkId].roadAxis === axis;
      return info.char === 'V' && (axis === 'z' ? info.vertical : info.horizontal);
    };
    const cur = axis === 'z' ? cx : cz;
    // Reconhece a seção de pista da via no eixo perpendicular: V V (2),
    // S V V P V V S (5) ou V V V P V V V (7, avenida larga; o canteiro
    // pode virar V/X no cruzamento/T). Largura maior primeiro.
    for (const len of [7, 5, 4, 2]) {
      for (let lo = cur - len + 1; lo <= cur; lo++) {
        const hi = lo + len - 1;
        const mid = len >= 5 ? lo + (len - 1) / 2 : -1;
        let ok = true;
        for (let i = lo; i <= hi; i++) {
          const info = at(i);
          if (!info) { ok = false; break; }
          if (i === mid) {
            if (!'VXP'.includes(info.char)) { ok = false; break; }
          } else if (!isLane(i)) { ok = false; break; }
        }
        if (ok) {
          const out: number[] = [];
          for (let i = lo; i <= hi; i++) out.push(i);
          return out;
        }
      }
    }
    return [cur];
  }
  // Compatibilidade com o nome antigo.
  parallelSpan(cx: number, cz: number, axis: Axis): number[] {
    return this.roadGroupSpan(cx, cz, axis);
  }

  // Centro da faixa da mão direita (coordenada lateral). Rua simples:
  // ±2 m do centro da pista. Avenida: faixa externa da pista do lado
  // direito. Mão direita: rumo +Z -> faixa em -X; rumo +X -> +Z.
  laneLateralAtCell(cx: number, cz: number, axis: Axis, dir: number): number {
    const span = this.roadGroupSpan(cx, cz, axis);
    const lo = span[0], hi = span[span.length - 1];
    if (axis === 'z') {
      if (span.length >= 4) return dir > 0 ? cellCenterX(lo) : cellCenterX(hi);
      const center = (cellLeft(lo) + cellLeft(hi) + CS) / 2;
      return center + (dir > 0 ? -CS / 2 : CS / 2);
    }
    if (span.length >= 4) return dir > 0 ? cellCenterZ(hi) : cellCenterZ(lo);
    const center = (cellTop(lo) + cellTop(hi) + CS) / 2;
    return center + (dir > 0 ? CS / 2 : -CS / 2);
  }
  laneLateralAtWorld(x: number, z: number, axis: Axis, dir: number): number {
    return this.laneLateralAtCell(worldToCell(x), worldToCell(z), axis, dir);
  }
  isMedianCell(cx: number, cz: number): boolean {
    if (this.charAtCell(cx, cz) !== 'P') return false;
    const road = (x: number, z: number) => 'VX'.includes(this.charAtCell(x, z));
    return (road(cx - 1, cz) && road(cx + 1, cz)) ||
      (road(cx, cz - 1) && road(cx, cz + 1));
  }
  isPromenadeCell(cx: number, cz: number): boolean {
    if (this.charAtCell(cx, cz) !== 'S') return false;
    // Calçadão: calçada encostada na areia/píer ou na avenida beira-mar.
    return this.charAtCell(cx, cz - 1) === 'A' || this.charAtCell(cx, cz + 1) === 'A' ||
      this.charAtCell(cx - 1, cz) === 'A' || this.charAtCell(cx + 1, cz) === 'A' ||
      this.charAtCell(cx, cz - 1) === 'I' || this.charAtCell(cx, cz + 1) === 'I';
  }
  // Célula de barraca (fileira do calçadão / interior do E): pedestre
  // não entra, gerador coloca a barraca aqui. Regra compartilhada.
  isStallCell(cx: number, cz: number): boolean {
    const char = this.charAtCell(cx, cz);
    if (char === 'E') return cx % 2 === 0 && cz % 3 === 0;
    if (char === 'S' && this.charAtCell(cx, cz - 1) === 'A')
      return cx % 12 === 2; // fileira de barracas do calçadão
    return false;
  }

  surfaceAt(x: number, z: number): SurfaceKind {
    const cx = worldToCell(x), cz = worldToCell(z);
    if (cx < 0 || cz < 0 || cx >= N() || cz >= N()) return 'outside';
    switch (this.charAtCell(cx, cz)) {
      case 'V': return 'asphalt';
      case 'X': return 'crosswalk';
      case 'S': return this.isPromenadeCell(cx, cz) ? 'promenade' : 'sidewalk';
      case 'P': return this.isMedianCell(cx, cz) ? 'median' : 'park';
      case 'E': return 'plaza';
      case 'A': return 'sand';
      case 'I': return 'pier';
      case 'M': return 'water';
      case 'C': return 'lot';
      default: return 'outside';
    }
  }
  isWalkable(x: number, z: number): boolean {
    const cx = worldToCell(x), cz = worldToCell(z);
    if (this.isStallCell(cx, cz)) return false;
    const s = this.surfaceAt(x, z);
    return s === 'sidewalk' || s === 'promenade' || s === 'crosswalk' ||
      s === 'park' || s === 'plaza' || s === 'sand' || s === 'pier';
  }
  isDrivable(x: number, z: number): boolean {
    const c = this.cellAtWorld(x, z);
    return c === 'V' || c === 'X';
  }

  intersectionAhead(x: number, z: number, axis: Axis, dir: number, maxDist: number):
    { cluster: IntersectionCluster; entryDist: number } | null {
    const cx = worldToCell(x), cz = worldToCell(z);
    for (let k = 0; k <= 12; k++) {
      const i = axis === 'z'
        ? this.infoAtCell(cx, cz + dir * k)
        : this.infoAtCell(cx + dir * k, cz);
      if (!i || !i.intersection) continue;
      const cl = this.clusters[i.clusterId];
      const entry = axis === 'z'
        ? (dir > 0 ? cellTop(cl.minZ) : cellTop(cl.maxZ) + CS)
        : (dir > 0 ? cellLeft(cl.minX) : cellLeft(cl.maxX) + CS);
      const entryDist = (axis === 'z' ? entry - z : entry - x) * dir;
      if (entryDist < -CS * 4 || entryDist > maxDist) return null;
      return { cluster: cl, entryDist };
    }
    return null;
  }

  // ---------- grafo de pedestres (nó por célula andável) ----------
  private buildPedGraph() {
    const nodeIdByCell = new Int32Array(N() * N()).fill(-1);
    for (let cz = 0; cz < N(); cz++) for (let cx = 0; cx < N(); cx++) {
      const char = this.cells[cz * N() + cx];
      if (!'SPAIEX'.includes(char)) continue;
      if (this.isStallCell(cx, cz)) continue;
      const kind: PedNode['kind'] = char === 'X' ? 'crosswalk'
        : char === 'I' ? 'pier'
        : char === 'S' ? (this.isPromenadeCell(cx, cz) ? 'promenade' : 'sidewalk')
        : 'free';
      const id = this.pedNodes.length;
      nodeIdByCell[cz * N() + cx] = id;
      this.pedNodes.push({
        id, x: cellCenterX(cx), z: cellCenterZ(cz), kind, cellX: cx, cellZ: cz, char,
      });
      this.pedAdj.push([]);
      const bucketKey = `${Math.floor(cellCenterX(cx) / 32)},${Math.floor(cellCenterZ(cz) / 32)}`;
      const list = this.pedBuckets.get(bucketKey);
      if (list) list.push(id); else this.pedBuckets.set(bucketKey, [id]);
    }
    const addEdge = (a: number, b: number) => {
      const na = this.pedNodes[a], nb = this.pedNodes[b];
      const crossing = na.char === 'X' || nb.char === 'X';
      const crosswalkId = crossing
        ? (this.infoAtCell(na.cellX, na.cellZ)?.crosswalkId ?? -1) >= 0
          ? this.infoAtCell(na.cellX, na.cellZ)!.crosswalkId
          : this.infoAtCell(nb.cellX, nb.cellZ)?.crosswalkId ?? -1
        : -1;
      const kind: PedEdge['kind'] = crossing ? 'crossing'
        : na.char === 'S' && nb.char === 'S' ? 'sidewalk'
        : 'PAIE'.includes(na.char) && 'PAIE'.includes(nb.char) ? 'free' : 'access';
      const id = this.pedEdges.length;
      this.pedEdges.push({ a, b, kind, crosswalkId });
      this.pedAdj[a].push({ edge: id, to: b });
      this.pedAdj[b].push({ edge: id, to: a });
    };
    for (const node of this.pedNodes) {
      for (const [dx, dz] of [[1, 0], [0, 1]]) {
        const nx = node.cellX + dx, nz = node.cellZ + dz;
        if (nx >= N() || nz >= N()) continue;
        const other = nodeIdByCell[nz * N() + nx];
        if (other >= 0) addEdge(node.id, other);
      }
    }
  }

  pedNodesNear(x: number, z: number, radius: number): PedNode[] {
    const out: PedNode[] = [];
    const b = 32;
    const x0 = Math.floor((x - radius) / b), x1 = Math.floor((x + radius) / b);
    const z0 = Math.floor((z - radius) / b), z1 = Math.floor((z + radius) / b);
    for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
      const list = this.pedBuckets.get(`${bx},${bz}`);
      if (!list) continue;
      for (const id of list) {
        const node = this.pedNodes[id];
        if (Math.hypot(node.x - x, node.z - z) <= radius) out.push(node);
      }
    }
    return out;
  }
}

const networkCache = new WeakMap<CityManifest, StreetNetwork>();
export function streetNetworkFor(manifest: CityManifest): StreetNetwork {
  let net = networkCache.get(manifest);
  if (!net) {
    net = new StreetNetwork(manifest.cells, manifest.pattern, true);
    networkCache.set(manifest, net);
  }
  return net;
}

// Listras da zebra: barras paralelas ao tráfego, só nos trechos de
// pista (a célula de refúgio no canteiro fica sem listra).
export function crosswalkStripes(cw: Crosswalk): Rect[] {
  const out: Rect[] = [];
  const bar = 0.55, gap = 0.55, margin = 0.3;
  for (const seg of cw.segments) {
    if (cw.roadAxis === 'z') {
      for (let x = seg.minX + margin; x + bar <= seg.maxX - margin + 0.01; x += bar + gap)
        out.push({ minX: x, maxX: x + bar, minZ: seg.minZ + margin, maxZ: seg.maxZ - margin });
    } else {
      for (let z = seg.minZ + margin; z + bar <= seg.maxZ - margin + 0.01; z += bar + gap)
        out.push({ minX: seg.minX + margin, maxX: seg.maxX - margin, minZ: z, maxZ: z + bar });
    }
  }
  return out;
}
