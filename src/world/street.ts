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

const PED_KINDS: PedNode['kind'][] = ['sidewalk', 'promenade', 'crosswalk', 'free', 'pier'];
const PED_EDGE_KINDS: PedEdge['kind'][] = ['sidewalk', 'corner', 'crossing', 'free', 'access'];

// Códigos ASCII dos tipos de célula pras varreduras de construção
// (build 60): indexar a string cria uma string de 1 caractere por
// acesso; em 5,3 milhões de células isso dominava a abertura.
const CODE = { C: 67, V: 86, S: 83, X: 88, P: 80, A: 65, I: 73, M: 77, E: 69 } as const;

export class StreetNetwork {
  readonly cells: string;
  readonly pattern: string;
  private codes = new Uint8Array(0);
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
  // Build 60: grafo de pedestres em arrays tipados, não em
  // objetos. Na Cidade Grande de 2.304 células são ~950 mil nós e
  // ~1,2 milhão de arestas: um objeto por nó/aresta custava
  // centenas de MB e segundos de abertura no celular. Ids e ordem
  // de adjacência são os mesmos de antes; pedNodeAt/pedEdgeAt/
  // pedAdjOf materializam o objeto só pra quem pede (pedestres
  // ativos são dezenas).
  private pedCellIdx = new Int32Array(0);   // nó -> índice linear da célula
  private pedKindArr = new Uint8Array(0);   // nó -> kind (PED_KINDS)
  private pedEdgeA = new Int32Array(0);
  private pedEdgeB = new Int32Array(0);
  private pedEdgeKind = new Uint8Array(0);  // aresta -> kind (PED_EDGE_KINDS)
  private pedEdgeCw = new Int32Array(0);    // aresta -> crosswalkId
  private pedAdjStart = new Int32Array(1);  // CSR: início da adjacência do nó
  private pedAdjEdge = new Int32Array(0);   // CSR: aresta
  private pedAdjTo = new Int32Array(0);     // CSR: nó destino
  private pedBucketStart = new Int32Array(1); // CSR dos baldes de 32 m
  private pedBucketNodes = new Int32Array(0);
  private pedBucketSide = 0; // baldes por lado (grade centrada na origem)
  // Índice espacial das zebras (baldes de 128 m): carro só olha
  // zebra perto dele, não as ~25 mil do mapa inteiro por passo.
  private cwBuckets = new Map<number, number[]>();
  private cwSeenStamp = new Int32Array(0);
  private cwQuery = 0;

  constructor(cells: string, pattern = '', buildPedGraph = true) {
    this.cells = cells;
    this.pattern = pattern;
    this.codes = new Uint8Array(cells.length);
    for (let i = 0; i < cells.length; i++) this.codes[i] = cells.charCodeAt(i);
    this.buildInfos();
    this.buildClusters();
    this.buildCrosswalks();
    this.buildCrosswalkIndex();
    if (buildPedGraph) this.buildPedGraph();
  }

  get pedNodeCount() { return this.pedCellIdx.length; }
  get pedEdgeCount() { return this.pedEdgeA.length; }
  pedDegree(id: number): number {
    return id >= 0 && id < this.pedNodeCount
      ? this.pedAdjStart[id + 1] - this.pedAdjStart[id] : 0;
  }
  pedNodeAt(id: number): PedNode {
    const cellIdx = this.pedCellIdx[id];
    const cellX = cellIdx % N(), cellZ = Math.floor(cellIdx / N());
    return {
      id, x: cellCenterX(cellX), z: cellCenterZ(cellZ),
      kind: PED_KINDS[this.pedKindArr[id]], cellX, cellZ,
      char: this.cells[cellIdx],
    };
  }
  pedEdgeAt(id: number): PedEdge {
    return {
      a: this.pedEdgeA[id], b: this.pedEdgeB[id],
      kind: PED_EDGE_KINDS[this.pedEdgeKind[id]],
      crosswalkId: this.pedEdgeCw[id],
    };
  }
  pedAdjOf(id: number): { edge: number; to: number }[] {
    const out: { edge: number; to: number }[] = [];
    if (id < 0 || id >= this.pedNodeCount) return out;
    for (let i = this.pedAdjStart[id]; i < this.pedAdjStart[id + 1]; i++)
      out.push({ edge: this.pedAdjEdge[i], to: this.pedAdjTo[i] });
    return out;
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
    // Build 60: passes diretos sobre a string/array, sem closure
    // com checagem de borda por célula. Na Cidade Grande são
    // 5,3 milhões de células; a versão anterior fazia ~8 varreduras
    // completas com charAtCell e dominava a abertura do mapa.
    const n = N(), codes = this.codes;
    const colRun = new Int16Array(n * n), rowRun = new Int16Array(n * n);
    const isRoadAt = (i: number) => codes[i] === CODE.V || codes[i] === CODE.X;
    // Corridas de V/X por linha (ida e volta na mesma linha).
    for (let cz = 0; cz < n; cz++) {
      const base = cz * n;
      let run = 0;
      for (let cx = 0; cx < n; cx++) {
        run = isRoadAt(base + cx) ? run + 1 : 0;
        rowRun[base + cx] = run;
      }
      run = 0;
      for (let cx = n - 1; cx >= 0; cx--) {
        if (isRoadAt(base + cx)) { rowRun[base + cx] += run; run++; }
        else run = 0;
      }
    }
    // Corridas por coluna em ordem de linha (cache amigável):
    // estado por coluna, ida de cima pra baixo e volta de baixo
    // pra cima.
    const colState = new Int16Array(n);
    for (let cz = 0; cz < n; cz++) {
      const base = cz * n;
      for (let cx = 0; cx < n; cx++) {
        colState[cx] = isRoadAt(base + cx) ? colState[cx] + 1 : 0;
        colRun[base + cx] = colState[cx];
      }
    }
    colState.fill(0);
    for (let cz = n - 1; cz >= 0; cz--) {
      const base = cz * n;
      for (let cx = 0; cx < n; cx++) {
        if (isRoadAt(base + cx)) { colRun[base + cx] += colState[cx]; colState[cx]++; }
        else colState[cx] = 0;
      }
    }
    this.colLenArr = colRun;
    this.rowLenArr = rowRun;
    this.intersectionArr = new Uint8Array(n * n);
    this.clusterIdArr = new Int32Array(n * n).fill(-1);
    this.crosswalkIdArr = new Int32Array(n * n).fill(-1);
    // Células V candidatas a miolo: a dilatação abaixo só olha
    // pra elas, não pra grade inteira três vezes.
    const vCells: number[] = [];
    for (let i = 0; i < n * n; i++) {
      if (codes[i] !== CODE.V) continue;
      vCells.push(i);
      if (colRun[i] >= 6 && rowRun[i] >= 6) this.intersectionArr[i] = 1;
    }
    // Célula de pista entre duas células de cruzamento (o canteiro central
    // no meio do encontro de uma avenida com uma rua) também é miolo de
    // cruzamento: a corrida curta do canteiro não a classificava como
    // interseção e a linha central da rua era desenhada dentro do encontro.
    const inter = this.intersectionArr;
    for (let pass = 0; pass < 3; pass++) {
      for (const i of vCells) {
        if (inter[i]) continue;
        const cx = i % n;
        // Entre duas células de cruzamento (canteiro) ou na
        // quina do miolo (2+ vizinhos de cruzamento): é miolo.
        let nb = 0;
        if (i >= n && inter[i - n]) nb++;
        if (i + n < n * n && inter[i + n]) nb++;
        if (cx > 0 && inter[i - 1]) nb++;
        if (cx < n - 1 && inter[i + 1]) nb++;
        if (nb >= 2) inter[i] = 1;
      }
    }
  }

  private buildClusters() {
    const n = N(), inter = this.intersectionArr;
    const seen = new Uint8Array(n * n);
    const stack: number[] = [];
    for (let start = 0; start < n * n; start++) {
      if (!inter[start] || seen[start]) continue;
      stack.length = 0;
      stack.push(start); seen[start] = 1;
      let minX = n, maxX = -1, minZ = n, maxZ = -1;
      const id = this.clusters.length;
      while (stack.length) {
        const i = stack.pop()!;
        const cx = i % n, cz = Math.floor(i / n);
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cz < minZ) minZ = cz;
        if (cz > maxZ) maxZ = cz;
        this.clusterIdArr[i] = id;
        if (cx + 1 < n && inter[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
        if (cx > 0 && inter[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
        if (cz + 1 < n && inter[i + n] && !seen[i + n]) { seen[i + n] = 1; stack.push(i + n); }
        if (cz > 0 && inter[i - n] && !seen[i - n]) { seen[i - n] = 1; stack.push(i - n); }
      }
      // Perna: células V logo depois da fileira X da boca (ou coladas
      // no cruzamento quando não há zebra naquela boca).
      const leg = (cells: { x: number; z: number }[], axis: Axis) =>
        cells.filter(c => {
          if (c.x < 0 || c.z < 0 || c.x >= n || c.z >= n) return false;
          const i = c.z * n + c.x;
          return this.codes[i] === CODE.V &&
            (axis === 'z' ? this.colLenArr[i] >= 6 : this.rowLenArr[i] >= 6);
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
    const n = N();
    const seen = new Uint8Array(n * n);
    for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++) {
      if (this.codes[cz * n + cx] !== CODE.X || seen[cz * n + cx]) continue;
      const queue = [{ x: cx, z: cz }]; seen[cz * n + cx] = 1;
      const members: { x: number; z: number }[] = [];
      let minCx = n, maxCx = -1, minCz = n, maxCz = -1;
      while (queue.length) {
        const c = queue.pop()!;
        members.push(c);
        if (c.x < minCx) minCx = c.x;
        if (c.x > maxCx) maxCx = c.x;
        if (c.z < minCz) minCz = c.z;
        if (c.z > maxCz) maxCz = c.z;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = c.x + dx, nz = c.z + dz;
          if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
          if (this.codes[nz * n + nx] === CODE.X && !seen[nz * n + nx]) {
            seen[nz * n + nx] = 1; queue.push({ x: nx, z: nz });
          }
        }
      }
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
          const nx = m.x + dx, nz = m.z + dz;
          if (nx >= 0 && nz >= 0 && nx < n && nz < n && this.intersectionArr[nz * n + nx])
            legSide = side;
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

  // ---------- índice espacial das zebras (build 60) ----------
  // Baldes de 128 m sobre o retângulo da zebra. Carro consulta só
  // o entorno (crosswalksNear) em vez de varrer todas as zebras
  // do mapa a cada passo — no mapa de 9,2 km são ~25 mil.
  private buildCrosswalkIndex() {
    const B = 128;
    this.cwSeenStamp = new Int32Array(this.crosswalks.length);
    for (const cw of this.crosswalks) {
      const x0 = Math.floor((cw.rect.minX - 1) / B), x1 = Math.floor((cw.rect.maxX + 1) / B);
      const z0 = Math.floor((cw.rect.minZ - 1) / B), z1 = Math.floor((cw.rect.maxZ + 1) / B);
      for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
        const key = (bx + 512) * 1024 + (bz + 512);
        const list = this.cwBuckets.get(key);
        if (list) list.push(cw.id); else this.cwBuckets.set(key, [cw.id]);
      }
    }
  }

  // Zebras cujo retângulo pode estar a até `radius` m do ponto
  // (superconjunto: quem chama aplica o filtro fino de sempre).
  crosswalksNear(x: number, z: number, radius: number): Crosswalk[] {
    const B = 128;
    const out: Crosswalk[] = [];
    const query = ++this.cwQuery;
    const x0 = Math.floor((x - radius) / B), x1 = Math.floor((x + radius) / B);
    const z0 = Math.floor((z - radius) / B), z1 = Math.floor((z + radius) / B);
    for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
      const list = this.cwBuckets.get((bx + 512) * 1024 + (bz + 512));
      if (!list) continue;
      for (const id of list) {
        if (this.cwSeenStamp[id] === query) continue;
        this.cwSeenStamp[id] = query;
        out.push(this.crosswalks[id]);
      }
    }
    return out;
  }

  // ---------- grafo de pedestres (nó por célula andável) ----------
  // Build 60: arrays tipados + adjacência CSR (ver campos da
  // classe). Ids de nó/aresta e ordem de adjacência idênticos ao
  // formato em objetos: nó nasce em ordem de leitura da grade,
  // aresta nasce do nó menor pros vizinhos +x/+z.
  private buildPedGraph() {
    const n = N(), codes = this.codes;
    const nodeIdByCell = new Int32Array(n * n).fill(-1);
    const cellIdxAll = new Int32Array(n * n);
    const kindAll = new Uint8Array(n * n);
    let nodeCount = 0;
    // Baldes de 32 m em grade centrada: bx/bz em [-side/2, side/2).
    const side = Math.ceil((n * CS) / 32) + 2;
    this.pedBucketSide = side;
    const bucketCount = new Int32Array(side * side);
    const bucketOf = (cx: number, cz: number) =>
      (Math.floor(cellCenterZ(cz) / 32) + (side >> 1)) * side +
      (Math.floor(cellCenterX(cx) / 32) + (side >> 1));
    for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++) {
      const i = cz * n + cx;
      const char = codes[i];
      if (char !== CODE.S && char !== CODE.P && char !== CODE.A && char !== CODE.I &&
          char !== CODE.E && char !== CODE.X) continue;
      // isStallCell inline (mesma regra compartilhada).
      if (char === CODE.E ? (cx % 2 === 0 && cz % 3 === 0)
        : char === CODE.S && cz > 0 && codes[i - n] === CODE.A && cx % 12 === 2) continue;
      // isPromenadeCell inline pra calçada.
      const kind = char === CODE.X ? 2 // crosswalk
        : char === CODE.I ? 4 // pier
        : char === CODE.S
          ? ((cz > 0 && (codes[i - n] === CODE.A || codes[i - n] === CODE.I)) ||
             (cz < n - 1 && (codes[i + n] === CODE.A || codes[i + n] === CODE.I)) ||
             (cx > 0 && codes[i - 1] === CODE.A) ||
             (cx < n - 1 && codes[i + 1] === CODE.A) ? 1 : 0) // promenade/sidewalk
        : 3; // free
      nodeIdByCell[i] = nodeCount;
      cellIdxAll[nodeCount] = i;
      kindAll[nodeCount] = kind;
      nodeCount++;
      bucketCount[bucketOf(cx, cz)]++;
    }
    this.pedCellIdx = cellIdxAll.slice(0, nodeCount);
    this.pedKindArr = kindAll.slice(0, nodeCount);
    // Baldes CSR: nós em ordem de id dentro de cada balde (a
    // mesma ordem dos push do formato antigo).
    this.pedBucketStart = new Int32Array(side * side + 1);
    for (let b = 0; b < side * side; b++)
      this.pedBucketStart[b + 1] = this.pedBucketStart[b] + bucketCount[b];
    this.pedBucketNodes = new Int32Array(nodeCount);
    const bucketCursor = Int32Array.from(this.pedBucketStart.subarray(0, side * side));
    for (let id = 0; id < nodeCount; id++) {
      const i = this.pedCellIdx[id];
      const b = bucketOf(i % n, Math.floor(i / n));
      this.pedBucketNodes[bucketCursor[b]++] = id;
    }

    const edgeAAll = new Int32Array(nodeCount * 2);
    const edgeBAll = new Int32Array(nodeCount * 2);
    const edgeKindAll = new Uint8Array(nodeCount * 2);
    const edgeCwAll = new Int32Array(nodeCount * 2);
    let edgeCount = 0;
    const freeChar = (c: number) => c === CODE.P || c === CODE.A || c === CODE.I || c === CODE.E;
    for (let id = 0; id < nodeCount; id++) {
      const i = this.pedCellIdx[id];
      const cx = i % n, cz = Math.floor(i / n);
      const charA = codes[i];
      for (let dir = 0; dir < 2; dir++) {
        const j = dir === 0 ? i + 1 : i + n;
        if (dir === 0 ? cx + 1 >= n : cz + 1 >= n) continue;
        const other = nodeIdByCell[j];
        if (other < 0) continue;
        const charB = codes[j];
        const crossing = charA === CODE.X || charB === CODE.X;
        edgeAAll[edgeCount] = id; edgeBAll[edgeCount] = other;
        edgeKindAll[edgeCount] = crossing ? 2 // crossing
          : charA === CODE.S && charB === CODE.S ? 0 // sidewalk
          : freeChar(charA) && freeChar(charB) ? 3 // free
          : 4; // access
        edgeCwAll[edgeCount] = crossing
          ? (this.crosswalkIdArr[i] >= 0 ? this.crosswalkIdArr[i] : this.crosswalkIdArr[j])
          : -1;
        edgeCount++;
      }
    }
    this.pedEdgeA = edgeAAll.slice(0, edgeCount);
    this.pedEdgeB = edgeBAll.slice(0, edgeCount);
    this.pedEdgeKind = edgeKindAll.slice(0, edgeCount);
    this.pedEdgeCw = edgeCwAll.slice(0, edgeCount);

    // CSR preservando a ordem de inserção por nó: arestas em
    // ordem de criação, cada uma anexada ao fim da lista dos dois
    // extremos (como os push do formato antigo).
    const degree = new Int32Array(nodeCount);
    for (let e = 0; e < edgeCount; e++) { degree[this.pedEdgeA[e]]++; degree[this.pedEdgeB[e]]++; }
    this.pedAdjStart = new Int32Array(nodeCount + 1);
    for (let id = 0; id < nodeCount; id++)
      this.pedAdjStart[id + 1] = this.pedAdjStart[id] + degree[id];
    this.pedAdjEdge = new Int32Array(edgeCount * 2);
    this.pedAdjTo = new Int32Array(edgeCount * 2);
    const cursor = Int32Array.from(this.pedAdjStart.subarray(0, nodeCount));
    for (let e = 0; e < edgeCount; e++) {
      const a = this.pedEdgeA[e], b = this.pedEdgeB[e];
      this.pedAdjEdge[cursor[a]] = e; this.pedAdjTo[cursor[a]++] = b;
      this.pedAdjEdge[cursor[b]] = e; this.pedAdjTo[cursor[b]++] = a;
    }
  }

  pedNodesNear(x: number, z: number, radius: number): PedNode[] {
    const out: PedNode[] = [];
    const side = this.pedBucketSide, half = side >> 1;
    if (!side) return out;
    const b = 32;
    const x0 = Math.max(-half, Math.floor((x - radius) / b));
    const x1 = Math.min(half - 1, Math.floor((x + radius) / b));
    const z0 = Math.max(-half, Math.floor((z - radius) / b));
    const z1 = Math.min(half - 1, Math.floor((z + radius) / b));
    for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
      const bucket = (bz + half) * side + (bx + half);
      for (let k = this.pedBucketStart[bucket]; k < this.pedBucketStart[bucket + 1]; k++) {
        const node = this.pedNodeAt(this.pedBucketNodes[k]);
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
