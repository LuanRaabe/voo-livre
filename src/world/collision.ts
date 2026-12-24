// Colisão AABB simples, só dos chunks ativos. Sem motor de física.
// Prédios e props sólidos (barraca, guarda-sol, árvore, palmeira,
// poste, banco) entram no mesmo surfaceAt/resolve: bate voando,
// bloqueia andando e pousa em cima. O susto pré-parede usa só
// buildingBoxes — prop baixo não assusta. Índice espacial por
// baldes de 32 m pra surfaceAt/resolve não varrerem a cidade toda.
import { CONFIG } from '../config';
import type { ChunkData, CityManifest } from './cityTypes';
import { propBoxesForChunk, SolidBox } from './props';
import { StreetNetwork, streetNetworkFor } from './street';
import { classifySurfaceContact, SurfaceContact } from '../birds/ground';
const CS = CONFIG.cellSize, CH = CONFIG.chunkCells, N = CONFIG.cityCells;
export type Box = SolidBox;
const BUCKET = 32;
export class Collision {
  // Normal da última parede que empurrou (bonk, build 15).
  lastHitNormal: { nx: number; nz: number } | null = null;
  buildingBoxes: Box[] = [];
  propBoxes: Box[] = [];
  // Geometria urbana compartilhada (calçada/asfalto/zebra/grafo de
  // pedestres) — carros, pedestres e desenho leem daqui.
  readonly street: StreetNetwork;
  private index = new Map<string, Box[]>();
  constructor(readonly manifest: CityManifest) {
    this.street = streetNetworkFor(manifest);
  }
  rebuild(chunks: Map<string, ChunkData>) {
    this.buildingBoxes = [];
    this.propBoxes = [];
    for (const data of chunks.values()) {
      const ox = (data.chunk[0] * CH - N / 2) * CS, oz = (data.chunk[1] * CH - N / 2) * CS;
      for (const b of data.buildings) {
        // Retângulo de células C com recuo de 1,2 m da borda do lote.
        const cx = ox + (b.x + b.w / 2) * CS, cz = oz + (b.z + b.d / 2) * CS;
        const hw = (b.w * CS) / 2 - 1.2, hd = (b.d * CS) / 2 - 1.2;
        this.buildingBoxes.push({
          minX: cx - hw, maxX: cx + hw,
          minZ: cz - hd, maxZ: cz + hd,
          baseY: 0, h: b.h, surfaceY: b.h + 0.5, kind: 'predio',
        });
      }
      this.propBoxes.push(...propBoxesForChunk(data));
    }
    this.index.clear();
    for (const b of [...this.buildingBoxes, ...this.propBoxes]) {
      const x0 = Math.floor(b.minX / BUCKET), x1 = Math.floor(b.maxX / BUCKET);
      const z0 = Math.floor(b.minZ / BUCKET), z1 = Math.floor(b.maxZ / BUCKET);
      for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
        const key = bx + ',' + bz;
        const list = this.index.get(key);
        if (list) list.push(b); else this.index.set(key, [b]);
      }
    }
  }
  private near(x: number, z: number): Box[] {
    return this.index.get(Math.floor(x / BUCKET) + ',' + Math.floor(z / BUCKET)) || [];
  }
  cellAt(x: number, z: number): string {
    const cx = Math.floor(x / CS + N / 2), cz = Math.floor(z / CS + N / 2);
    if (cx < 0 || cz < 0 || cx >= N || cz >= N) return this.manifest.pattern === 'orla' && z < 0 ? 'M' : 'P';
    return this.manifest.cells[cz * N + cx];
  }
  // Altura da superfície embaixo do ponto (telhado, prop ou chão/água).
  // refY é a altura de quem pergunta: copa de árvore/guarda-sol só
  // conta pra quem está na altura dela ou acima — andando por baixo,
  // a superfície é o chão. Sem refY, devolve o topo mais alto (cocô).
  surfaceAt(x: number, z: number, refY = Infinity): number {
    const cell = this.cellAt(x, z);
    let best = cell === 'M' ? -0.35 : cell === 'I' ? 1.2 : 0; // mar / deck do píer / chão
    for (const b of this.near(x, z))
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ &&
          b.baseY <= refY + 0.6 && b.surfaceY > best)
        best = b.surfaceY;
    return best;
  }
  // Contato de voo com superfície (build 12): o teste de pouso vem
  // ANTES da colisão lateral. Antes, resolve() rodava primeiro e,
  // ao descer sobre um telhado, expulsava o pássaro pra fora da
  // footprint do prédio antes do contato ser classificado — pouso
  // em telhado/prop era impossível. Vindo de cima é pouso (sem
  // empurrão); entrando pela lateral abaixo do topo é parede.
  resolveFlightSurface(
    p: { x: number; y: number; z: number }, prevY: number, radius: number,
  ): { contact: SurfaceContact; surface: number; hit: boolean } {
    const surface = this.surfaceAt(p.x, p.z, Math.max(prevY, p.y));
    const contact = classifySurfaceContact(prevY, p.y, surface);
    if (contact === 'land')
      return { contact, surface, hit: false, hitNormal: null as { nx: number; nz: number } | null };
    const hit = this.resolve(p, radius);
    return { contact, surface, hit, hitNormal: hit ? this.lastHitNormal : null };
  }
  // Empurra pra fora de sólido se estiver dentro (abaixo do topo e
  // acima da base — por baixo da copa não empurra).
  resolve(p: { x: number; y: number; z: number }, radius: number): boolean {
    let hit = false;
    this.lastHitNormal = null;
    // Baldes vizinhos também: o raio pode alcançar a caixa do lado.
    const seen = new Set<Box>();
    for (const [ox, oz] of [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]]) {
      for (const b of this.near(p.x + ox, p.z + oz)) {
        if (seen.has(b)) continue;
        seen.add(b);
        if (p.y > b.surfaceY + 0.25 || p.y < b.baseY - 0.25) continue;
        if (p.x > b.minX - radius && p.x < b.maxX + radius && p.z > b.minZ - radius && p.z < b.maxZ + radius) {
          const dxl = p.x - (b.minX - radius), dxr = (b.maxX + radius) - p.x;
          const dzl = p.z - (b.minZ - radius), dzr = (b.maxZ + radius) - p.z;
          const m = Math.min(dxl, dxr, dzl, dzr);
          if (m === dxl) { p.x = b.minX - radius; this.lastHitNormal = { nx: -1, nz: 0 }; }
          else if (m === dxr) { p.x = b.maxX + radius; this.lastHitNormal = { nx: 1, nz: 0 }; }
          else if (m === dzl) { p.z = b.minZ - radius; this.lastHitNormal = { nx: 0, nz: -1 }; }
          else { p.z = b.maxZ + radius; this.lastHitNormal = { nx: 0, nz: 1 }; }
          hit = true;
        }
      }
    }
    return hit;
  }
}
