// Colisão AABB simples, só dos chunks ativos. Sem motor de física.
// Prédios e props sólidos (barraca, guarda-sol, árvore, palmeira,
// poste, banco) entram no mesmo surfaceAt/resolve: bate voando,
// bloqueia andando e pousa em cima. O susto pré-parede usa só
// buildingBoxes — prop baixo não assusta. Índice espacial por
// baldes de 32 m pra surfaceAt/resolve não varrerem a cidade toda.
import { CONFIG } from '../config';
import type { CellChar, ChunkData, CityManifest } from './cityTypes';
import type { WorldQuery } from './worldQuery';
import { propBoxesForChunk, buildingLayout, SolidBox, ROOF_SLAB_TOP, roofAccessBoxes, isConstruction, constructionBoxes, seatFloor, BUILDING_BASE_MARGIN, BUILDING_BASE_LIP } from './props';
import { StreetNetwork, streetNetworkFor } from './street';
import { classifySurfaceContact, SurfaceContact, STAND_HEIGHT, SWIM_SURFACE_Y } from '../birds/ground';
import { terrainHeightAt } from './terrain';
const CS = CONFIG.cellSize, CH = CONFIG.chunkCells; const N = () => CONFIG.cityCells;
export type Box = SolidBox;
const BUCKET = 32;
// Telhado casado com o visual: build 19 casou com a laje/para-
// peito procedurais; build 32 casa com o topo do kit GLB — laje
// termina em h+0,055 (topo instanciado com base em h-0,145, laje
// de 0,2) e o parapeito do kit em h+0,665 (0,81 acima da base do
// topo). O LOD externo desenha o parapeito na mesma altura.
export { ROOF_SLAB_TOP };
export const PARAPET_TOP = 0.665;
export class Collision implements WorldQuery {
  readonly cellSize = CS;
  // Normal da última parede que empurrou (bonk, build 15).
  lastHitNormal: { nx: number; nz: number } | null = null;
  lastHitKind: string | null = null;
  buildingBoxes: Box[] = [];
  propBoxes: Box[] = [];
  parapetBoxes: Box[] = [];
  // Caixas autorais fora dos chunks (build 68: correio da
  // história). Sobrevivem ao rebuild dos chunks ativos.
  extraBoxes: Box[] = [];
  // Geometria urbana compartilhada (calçada/asfalto/zebra/grafo de
  // pedestres) — carros, pedestres e desenho leem daqui.
  readonly street: StreetNetwork;
  private index = new Map<number, Box[]>();
  // Build 86 (performance): caixas por chunk em cache — rebuild
  // só calcula chunk novo/alterado. Antes cada chunk que entrava
  // no streaming recalculava as ~8,7 mil caixas da janela (55 ms
  // medidos na floresta da História = engasgo visível).
  private chunkCache = new Map<string, {
    data: ChunkData; building: Box[]; prop: Box[]; parapet: Box[];
  }>();
  constructor(readonly manifest: CityManifest) {
    this.street = streetNetworkFor(manifest);
  }
  rebuild(chunks: Map<string, ChunkData>) {
    this.buildingBoxes = [];
    this.propBoxes = [];
    this.parapetBoxes = [];
    for (const [key, data] of chunks) {
      let entry = this.chunkCache.get(key);
      if (!entry || entry.data !== data) {
        entry = { data, ...this.chunkBoxes(data) };
        this.chunkCache.set(key, entry);
      }
      this.buildingBoxes.push(...entry.building);
      this.propBoxes.push(...entry.prop);
      this.parapetBoxes.push(...entry.parapet);
    }
    for (const key of [...this.chunkCache.keys()])
      if (!chunks.has(key)) this.chunkCache.delete(key);
    this.reindex();
  }
  private chunkBoxes(data: ChunkData) {
    const buildingBoxes: Box[] = [];
    const propBoxes: Box[] = [];
    const parapetBoxes: Box[] = [];
    const ox = (data.chunk[0] * CH - N() / 2) * CS, oz = (data.chunk[1] * CH - N() / 2) * CS;
    for (const b of data.buildings) {
      // Retângulo de células C com recuo de 1,2 m da borda do lote.
      const cx = ox + (b.x + b.w / 2) * CS, cz = oz + (b.z + b.d / 2) * CS;
      const hw = (b.w * CS) / 2 - 1.2, hd = (b.d * CS) / 2 - 1.2;
      // Base da estrutura (build 85): o prédio inteiro —
      // corpo, parapeito, varandas, toldo, acesso ao teto —
      // assenta num piso só, acima do chão mais alto da
      // pegada (+ margem da fundação), com a caixa da base
      // descendo até abaixo do chão mais baixo (muro de
      // arrimo pousável/andável na margem). Mesma conta do
      // desenho (chunkBuilder). Antes cada caixa subia pela
      // altura do centro dela e o térreo enterrava morro
      // acima / flutuava morro abaixo.
      const seat = seatFloor(this.manifest, cx, cz,
        hw + BUILDING_BASE_MARGIN, hd + BUILDING_BASE_MARGIN,
        BUILDING_BASE_LIP);
      const dy = seat.floorY;
      const shift = (boxes: Box[]) => {
        if (dy !== 0) for (const bx of boxes) {
          bx.baseY += dy; bx.h += dy; bx.surfaceY += dy;
        }
        return boxes;
      };
      if (seat.hasBase) propBoxes.push({
        minX: cx - hw - BUILDING_BASE_MARGIN,
        maxX: cx + hw + BUILDING_BASE_MARGIN,
        minZ: cz - hd - BUILDING_BASE_MARGIN,
        maxZ: cz + hd + BUILDING_BASE_MARGIN,
        baseY: seat.bottomY, h: dy, surfaceY: dy, kind: 'base-predio',
      });
      // Construção de distrito (build 75): corpo até o beiral +
      // degraus do telhado + varanda/toldo pousáveis, mesma
      // conta do desenho. O corpo entra em buildingBoxes (susto
      // pré-parede), o resto em propBoxes.
      if (isConstruction(b.type)) {
        const gx = data.chunk[0] * CH + b.x;
        const gz = data.chunk[1] * CH + b.z;
        const boxes = shift(constructionBoxes(b, cx, cz, gx, gz,
          (x, z) => x < 0 || z < 0 || x >= N() || z >= N()
            ? '' : this.manifest.cells[z * N() + x]));
        buildingBoxes.push(boxes[0]);
        propBoxes.push(...boxes.slice(1));
        continue;
      }
      buildingBoxes.push(...shift([{
        minX: cx - hw, maxX: cx + hw,
        minZ: cz - hd, maxZ: cz + hd,
        baseY: 0, h: b.h, surfaceY: b.h + ROOF_SLAB_TOP, kind: 'predio',
      }]));
      // Parapeito: 4 caixas finas nas bordas, mesma geometria do
      // desenho (chunkBuilder (kit GLB)). Pousa em cima
      // dele vindo do voo; andando na laje, ele barra (blockedAt).
      const par = (minX: number, maxX: number, minZ: number, maxZ: number) =>
        parapetBoxes.push(...shift([{
          minX, maxX, minZ, maxZ,
          baseY: b.h + ROOF_SLAB_TOP, h: b.h + PARAPET_TOP,
          surfaceY: b.h + PARAPET_TOP, kind: 'parapeito',
        }]));
      par(cx - hw - 0.15, cx + hw + 0.15, cz - hd - 0.16, cz - hd + 0.16);
      par(cx - hw - 0.15, cx + hw + 0.15, cz + hd - 0.16, cz + hd + 0.16);
      par(cx - hw - 0.16, cx - hw + 0.16, cz - hd - 0.15, cz + hd + 0.15);
      par(cx + hw - 0.16, cx + hw + 0.16, cz - hd - 0.15, cz + hd + 0.15);
      // Kit GLB (build 32): varandas e toldo da loja protrudem da
      // footprint na frente do prédio — faixa sólida pousável por
      // andar (laje da varanda) e no toldo, mesma conta do desenho
      // (buildingLayout). Sem isto o pássaro caía através da
      // varanda ao tentar pousar nela.
      const lay = buildingLayout(b);
      const strip = (protrude: number, baseY: number,
                     surfaceY: number, kind: string) => {
        const dep = protrude + 0.35;
        const scx = cx + lay.fx * (lay.depth / 2 + protrude / 2 - 0.1);
        const scz = cz + lay.fz * (lay.depth / 2 + protrude / 2 - 0.1);
        const alongX = lay.fz !== 0;
        propBoxes.push(...shift([{
          minX: scx - (alongX ? lay.width : dep) / 2,
          maxX: scx + (alongX ? lay.width : dep) / 2,
          minZ: scz - (alongX ? dep : lay.width) / 2,
          maxZ: scz + (alongX ? dep : lay.width) / 2,
          baseY, h: surfaceY, surfaceY, kind,
        }]));
      };
      strip(lay.awningProtrude, 2.5 * lay.terreoSy,
        3.18 * lay.terreoSy, 'toldo-loja');
      for (let i = 0; i < lay.floors; i++) {
        const floorY = 3.6 + i * 3.2 * lay.andarSy;
        strip(lay.balconyProtrude, floorY + 0.35 * lay.andarSy,
          floorY + 0.69 * lay.andarSy, 'varanda');
      }
      // Build 60: casinha de acesso ao teto é sólida e pousável,
      // igual ao telhado (antes o pássaro atravessava).
      propBoxes.push(...shift(roofAccessBoxes(b, cx, cz)));
    }
    // Props assentam na base deles dentro de propBoxesForChunk
    // (build 85), com o manifest.
    propBoxes.push(...propBoxesForChunk(data, this.manifest));
    return { building: buildingBoxes, prop: propBoxes, parapet: parapetBoxes };
  }
  // Altura do terreno (sem prédio/prop por cima).
  terrainAt(x: number, z: number): number {
    return terrainHeightAt(this.manifest, x, z);
  }
  setExtraBoxes(boxes: Box[]) {
    this.extraBoxes = boxes;
    this.reindex();
  }
  private reindex() {
    this.index.clear();
    for (const b of [...this.buildingBoxes, ...this.propBoxes, ...this.parapetBoxes, ...this.extraBoxes]) {
      const x0 = Math.floor(b.minX / BUCKET), x1 = Math.floor(b.maxX / BUCKET);
      const z0 = Math.floor(b.minZ / BUCKET), z1 = Math.floor(b.maxZ / BUCKET);
      for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
        const key = (bx + 512) * 1024 + (bz + 512);
        const list = this.index.get(key);
        if (list) list.push(b); else this.index.set(key, [b]);
      }
    }
  }
  private near(x: number, z: number): Box[] {
    return this.index.get((Math.floor(x / BUCKET) + 512) * 1024 + (Math.floor(z / BUCKET) + 512)) || [];
  }
  cellAt(x: number, z: number): CellChar {
    const cx = Math.floor(x / CS + N() / 2), cz = Math.floor(z / CS + N() / 2);
    if (cx < 0 || cz < 0 || cx >= N() || cz >= N()) return (this.manifest.pattern === 'orla' || this.manifest.pattern === 'historia') ? 'M' : 'P';
    return this.manifest.cells[cz * N() + cx] as CellChar;
  }
  // Altura da superfície embaixo do ponto (telhado, prop ou chão/água).
  // refY é a altura de quem pergunta: copa de árvore/guarda-sol só
  // conta pra quem está na altura dela ou acima — andando por baixo,
  // a superfície é o chão. Sem refY, devolve o topo mais alto (cocô).
  surfaceAt(x: number, z: number, refY = Infinity): number {
    const cell = this.cellAt(x, z);
    // Mar / deck do píer / terreno (relevo build 79: pouso e
    // andar seguem o morro; nadando fica na linha da água).
    const terrain = this.terrainAt(x, z);
    let best = cell === 'M'
      ? (this.manifest.heights && terrain > 0 ? terrain : SWIM_SURFACE_Y)
      : cell === 'I' ? Math.max(1.2, terrain) : terrain;
    for (const b of this.near(x, z)) {
      if (b.kind === 'parapeito' && refY < b.surfaceY - 0.25) continue;
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ &&
          b.baseY <= refY + 0.6 && b.surfaceY > best)
        best = b.surfaceY;
    }
    return best;
  }
  // Classifica onde o pássaro pousou comparando com o terreno real
  // e as caixas de prédio/prop — evita dizer 'telhado' em morro alto.
  landingKindAt(x: number, z: number, surfaceY: number): 'roof' | 'perch' | 'ground' {
    const terrain = this.terrainAt(x, z);
    if (surfaceY <= terrain + 0.35) return 'ground';
    for (const b of this.near(x, z)) {
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ &&
          Math.abs(b.surfaceY - surfaceY) < 0.35) {
        if (b.kind === 'predio' || b.kind === 'parapeito' || b.kind === 'varanda' ||
            b.kind === 'toldo-loja' || b.kind.startsWith('telhado') ||
            b.kind.startsWith('teto') || b.kind.startsWith('acesso') ||
            b.kind.startsWith('casa')) return 'roof';
        if (b.kind !== 'base-predio') return 'perch';
      }
    }
    return surfaceY > terrain + 4 ? 'roof' : 'perch';
  }
  // Parede baixa andando (build 19): parapeito barra quem anda na
  // laje (pés abaixo do topo dele), mas não quem já está pousado
  // em cima — esse pode andar pelo parapeito e descer pra laje.
  // Sem isto, o degrau de 0,37 m cabia no STEP_UP e o pássaro
  // subia no parapeito andando e caía pra fora do prédio.
  blockedAt(_x: number, _z: number, _feet: number): boolean {
    // Parapeito não bloqueia mais a caminhada na laje: permite cair da borda.
    return false;
  }
  // Contato de voo com superfície (build 12): o teste de pouso vem
  // ANTES da colisão lateral. Antes, resolve() rodava primeiro e,
  // ao descer sobre um telhado, expulsava o pássaro pra fora da
  // footprint do prédio antes do contato ser classificado — pouso
  // em telhado/prop era impossível. Vindo de cima é pouso (sem
  // empurrão); entrando pela lateral abaixo do topo é parede.
  resolveFlightSurface(
    p: { x: number; y: number; z: number }, prevY: number, radius: number,
  ): { contact: SurfaceContact; surface: number; hit: boolean; hitNormal: { nx: number; nz: number } | null; hitKind: string | null } {
    const surface = this.surfaceAt(p.x, p.z, Math.max(prevY, p.y));
    const contact = classifySurfaceContact(prevY, p.y, surface);
    if (contact === 'land')
      return { contact, surface, hit: false, hitNormal: null, hitKind: null };
    const hit = this.resolve(p, radius);
    return { contact, surface, hit, hitNormal: hit ? this.lastHitNormal : null, hitKind: hit ? this.lastHitKind : null };
  }
  // Empurra pra fora de sólido se estiver dentro (abaixo do topo e
  // acima da base — por baixo da copa não empurra).
  resolve(p: { x: number; y: number; z: number }, radius: number): boolean {
    let hit = false;
    this.lastHitNormal = null;
    this.lastHitKind = null;
    // Baldes vizinhos também: o raio pode alcançar a caixa do lado.
    const seen = new Set<Box>();
    for (const [ox, oz] of [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]]) {
      for (const b of this.near(p.x + ox, p.z + oz)) {
        if (seen.has(b)) continue;
        seen.add(b);
        // Pés acima da superfície = pouso, não parede (build 19:
        // com +0,25 sobrava uma janela de 1 cm em que quem descia
        // sobre a laje era expulso lateralmente antes do contato).
        if (p.y > b.surfaceY + STAND_HEIGHT || p.y < b.baseY - 0.25) continue;
        if (p.x > b.minX - radius && p.x < b.maxX + radius && p.z > b.minZ - radius && p.z < b.maxZ + radius) {
          const dxl = p.x - (b.minX - radius), dxr = (b.maxX + radius) - p.x;
          const dzl = p.z - (b.minZ - radius), dzr = (b.maxZ + radius) - p.z;
          const m = Math.min(dxl, dxr, dzl, dzr);
          if (m === dxl) { p.x = b.minX - radius; this.lastHitNormal = { nx: -1, nz: 0 }; }
          else if (m === dxr) { p.x = b.maxX + radius; this.lastHitNormal = { nx: 1, nz: 0 }; }
          else if (m === dzl) { p.z = b.minZ - radius; this.lastHitNormal = { nx: 0, nz: -1 }; }
          else { p.z = b.maxZ + radius; this.lastHitNormal = { nx: 0, nz: 1 }; }
          this.lastHitKind = b.kind;
          hit = true;
        }
      }
    }
    return hit;
  }
}
